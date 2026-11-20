import { BATCH_SIZE } from './ticket.js';

let opening;

export function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('event-scanner', 2);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        const scans = db.createObjectStore('scans', { keyPath: 'sequence', autoIncrement: true });
        scans.createIndex('pending', 'pending');
        db.createObjectStore('settings');
      }
      request.transaction.objectStore('scans').createIndex('queuedTicket', ['pending', 'eventId', 'ticketId']);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      db.onclose = () => { opening = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

function committed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error ?? new Error('Storage transaction aborted.'));
  });
}

export async function saveScans(scans) {
  const db = await database();
  const transaction = db.transaction(['scans', 'settings'], 'readwrite', { durability: 'strict' });
  const completed = committed(transaction);
  const settings = transaction.objectStore('settings');
  const store = transaction.objectStore('scans');
  const station = settings.get('stationId');
  const duplicates = [];
  station.onsuccess = () => {
    const stationId = station.result ?? randomId();
    if (!station.result) settings.put(stationId, 'stationId');
    const queue = store.index('queuedTicket');
    const added = new Set();
    for (const scan of scans) {
      const lookup = queue.getKey([1, scan.eventId, scan.ticketId]);
      lookup.onsuccess = () => {
        const key = `${scan.eventId}/${scan.ticketId}`;
        if (lookup.result !== undefined || added.has(key)) {
          duplicates.push(scan);
        } else {
          added.add(key);
          store.add({ ...scan, stationId, pending: 1 });
        }
      };
    }
  };
  await completed;
  return duplicates;
}

export async function pendingScans() {
  const db = await database();
  const transaction = db.transaction('scans');
  const result = transaction.objectStore('scans').index('pending').getAll(1, BATCH_SIZE);
  await committed(transaction);
  return result.result;
}

export async function acknowledgeScans(scans, results) {
  const db = await database();
  const transaction = db.transaction('scans', 'readwrite');
  const completed = committed(transaction);
  const store = transaction.objectStore('scans');
  for (const [index, { sequence }] of scans.entries()) {
    const request = store.get(sequence);
    request.onsuccess = () => {
      if (request.result?.pending) {
        const {qrUrl,...receipt}=request.result;
        store.put({ ...receipt, pending: 0, outcome: results[index].outcome });
      }
    };
  }
  await completed;

  // Keep recent receipts for feedback. Queued scans stay until the server acknowledges them.
  const prune = db.transaction('scans', 'readwrite');
  const finished = committed(prune);
  const history = prune.objectStore('scans');
  const old = history.index('pending').openKeyCursor(IDBKeyRange.only(0), 'prev');
  let skippedRecent = false;
  old.onsuccess = () => {
    const cursor = old.result;
    if (!cursor) return;
    if (!skippedRecent) {
      skippedRecent = true;
      cursor.advance(30);
      return;
    }
    history.delete(cursor.primaryKey);
    cursor.continue();
  };
  await finished;
}

export async function scanHistory() {
  const db = await database();
  const transaction = db.transaction('scans');
  const completed = committed(transaction);
  const store = transaction.objectStore('scans');
  const pending = store.index('pending').count(1);
  const cursor = store.openCursor(null, 'prev');
  const recent = [];
  cursor.onsuccess = () => {
    if (!cursor.result) return;
    recent.push(cursor.result.value);
    if (recent.length < 6) cursor.result.continue();
  };
  await completed;
  return { pending: pending.result, recent };
}
