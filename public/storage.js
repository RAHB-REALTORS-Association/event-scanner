import { BATCH_SIZE } from './ticket.js';

let opening;

export function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('event-scanner', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const scans = db.createObjectStore('scans', { keyPath: 'sequence', autoIncrement: true });
      scans.createIndex('pending', 'pending');
      db.createObjectStore('settings');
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
  station.onsuccess = () => {
    const stationId = station.result ?? randomId();
    if (!station.result) settings.put(stationId, 'stationId');
    for (const scan of scans) store.add({ ...scan, stationId, pending: 1 });
  };
  await completed;
}

export async function pendingScans() {
  const db = await database();
  const transaction = db.transaction('scans');
  const result = transaction.objectStore('scans').index('pending').getAll(1, BATCH_SIZE);
  await committed(transaction);
  return result.result;
}

export async function acknowledgeScans(scans) {
  const db = await database();
  const transaction = db.transaction('scans', 'readwrite');
  const completed = committed(transaction);
  const store = transaction.objectStore('scans');
  for (const { sequence } of scans) {
    const request = store.get(sequence);
    request.onsuccess = () => {
      if (request.result?.pending) store.put({ ...request.result, pending: 0 });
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
