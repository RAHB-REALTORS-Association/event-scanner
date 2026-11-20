import { BATCH_SIZE, MAX_SCAN_LENGTH, SUFFIXES, parseTicket, splitScans } from './ticket.js';
import { acknowledgeScans, pendingScans, randomId, saveScans, scanHistory } from './storage.js';
import { setupCamera } from './camera.js';

const capture = document.querySelector('#capture');
const suffix = document.querySelector('#suffix');
const logButton = document.querySelector('#log-button');
const connection = document.querySelector('#connection');
const pendingCount = document.querySelector('#pending-count');
const stage = document.querySelector('#scan-stage');
const title = document.querySelector('#scan-title');
const detail = document.querySelector('#scan-detail');
const list = document.querySelector('#recent-scans');
const empty = document.querySelector('#empty');
const offlineNote = document.querySelector('#offline-note');
const storageError = document.querySelector('#storage-error');
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const drawer = document.querySelector('#navigation-drawer');
const openMenu = document.querySelector('#open-menu');

openMenu.addEventListener('click', () => {
  drawer.showModal();
  openMenu.setAttribute('aria-expanded', 'true');
});
document.querySelector('#close-menu').addEventListener('click', () => drawer.close());
drawer.addEventListener('click', (event) => {
  const clickedBackdrop = event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right;
  if (clickedBackdrop || event.target.closest('a')) drawer.close();
});
drawer.addEventListener('close', () => openMenu.setAttribute('aria-expanded', 'false'));
window.matchMedia('(max-width: 900px)').addEventListener('change', (event) => {
  if (!event.matches) drawer.close();
});

const unsaved = [];
let writing = false;
let syncing = false;
let discarding = false;
let composing = false;
let writeFailed = false;
let readFailed = false;
let pending = 0;
let recent = [];
let latestId;

try {
  const saved = localStorage.getItem('scan-suffix');
  if (SUFFIXES.has(saved)) suffix.value = saved;
} catch {
  // Capture remains available when preferences cannot be stored.
}

suffix.addEventListener('change', () => {
  try {
    localStorage.setItem('scan-suffix', suffix.value);
  } catch {
    // The current selection still applies for the session.
  }
});

function feedback(state, headline, message) {
  if (stage.dataset.result !== state) stage.dataset.result = state;
  if (title.textContent !== headline) title.textContent = headline;
  if (detail.textContent !== message) detail.textContent = message;
}

function renderStorage() {
  storageError.hidden = !writeFailed && !readFailed;
  if (writeFailed) {
    storageError.textContent = `${unsaved.length} ${unsaved.length === 1 ? 'scan is' : 'scans are'} waiting for device storage. Keep this page open while saving is retried.`;
  } else if (readFailed) {
    storageError.textContent = 'Device storage is unavailable. The app will retry automatically.';
  }
}

function renderConnection(state, label) {
  connection.dataset.state = state;
  if (connection.textContent !== label) connection.textContent = label;
  offlineNote.hidden = state !== 'offline' || pending === 0;
}

function renderRecent() {
  for (const scan of recent) {
    if (scan.id !== latestId) continue;
    const message = scan.eventId ? `${scan.ticketId} · Event ${scan.eventId}` : scan.ticketId;
    feedback('saved', scan.pending ? 'Scan saved on device' : 'Ticket logged', message);
    break;
  }
  const count = `${pending} queued`;
  if (pendingCount.textContent !== count) pendingCount.textContent = count;
  pendingCount.dataset.pending = String(pending > 0);
  offlineNote.hidden = connection.dataset.state !== 'offline' || pending === 0;

  const rows = recent.map((scan) => {
    const row = document.createElement('li');
    const info = document.createElement('div');
    const ticket = document.createElement('div');
    ticket.className = 'ticket-value';
    ticket.textContent = scan.ticketId;
    const meta = document.createElement('div');
    meta.className = 'scan-meta';
    const time = timeFormat.format(new Date(scan.scannedAt));
    meta.textContent = scan.eventId ? `${time} · Event ${scan.eventId}` : time;
    info.append(ticket, meta);
    const status = document.createElement('span');
    status.className = 'row-state';
    status.dataset.pending = String(Boolean(scan.pending));
    status.textContent = scan.pending ? 'Queued' : 'Logged';
    row.append(info, status);
    return row;
  });
  list.replaceChildren(...rows);
  empty.hidden = recent.length > 0;
}

async function refresh() {
  try {
    const history = await scanHistory();
    const changed = pending !== history.pending || recent.length !== history.recent.length ||
      recent.some((scan, index) => scan.id !== history.recent[index]?.id || scan.pending !== history.recent[index].pending);
    ({ pending, recent } = history);
    if (changed) renderRecent();
    readFailed = false;
  } catch {
    readFailed = true;
  }
  renderStorage();
}

async function saveLocally() {
  if (writing || !unsaved.length) return;
  writing = true;
  try {
    while (unsaved.length) {
      const batch = unsaved.slice(0, BATCH_SIZE);
      await saveScans(batch);
      unsaved.splice(0, batch.length);
      writeFailed = false;
      await refresh();
      void sync();
    }
  } catch {
    writeFailed = true;
    renderStorage();
  } finally {
    writing = false;
  }
}

async function requestJson(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`Sync request returned ${response.status}.`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function sync() {
  if (syncing) return;
  if (!navigator.onLine) {
    renderConnection('offline', 'Offline');
    return;
  }
  syncing = true;
  try {
    let batch;
    try {
      batch = await pendingScans();
    } catch {
      await refresh();
      batch = [];
    }
    if (!batch.length) {
      const status = await requestJson('/api/status');
      if (status.ok !== true) throw new Error('Invalid server status.');
    }
    while (batch.length) {
      const scans = batch.map(({ id, stationId, scannedAt, ticketId, eventId }) => ({ id, stationId, scannedAt, ticketId, eventId }));
      const { acknowledged } = await requestJson('/api/scans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scans }),
      });
      if (!Array.isArray(acknowledged) || acknowledged.length !== scans.length ||
          !scans.every((scan, index) => scan.id === acknowledged[index])) {
        throw new Error('Invalid scan acknowledgment.');
      }
      await acknowledgeScans(batch);
      await refresh();
      batch = await pendingScans();
    }
    renderConnection('connected', 'Connected');
  } catch {
    renderConnection('offline', navigator.onLine ? 'Sync unavailable' : 'Offline');
  } finally {
    syncing = false;
  }
}

function submit(raw) {
  if (!raw.trim()) return;
  const ticket = parseTicket(raw);
  if (!ticket) {
    latestId = undefined;
    feedback('error', 'Ticket not recognized', 'Scan an AgentBook event QR code or enter a ticket ID.');
    return;
  }
  latestId = randomId();
  unsaved.push({ ...ticket, id: latestId, scannedAt: new Date().toISOString() });
  if (writeFailed) renderStorage();
  void saveLocally();
}

function consume(text) {
  const { scans, remainder } = splitScans(text, suffix.value);
  if (discarding) {
    if (!scans.length) {
      capture.value = '';
      return;
    }
    scans.shift();
    discarding = false;
  }
  for (const scan of scans) submit(scan);
  if (remainder.length > MAX_SCAN_LENGTH) {
    discarding = true;
    latestId = undefined;
    capture.value = '';
    feedback('error', 'Scan is too long', 'Finish or clear this scan, then try again.');
  } else if (capture.value !== remainder) {
    capture.value = remainder;
  }
}

// Hardware readers send ordinary key events. Capture them even if a page control has focus.
window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      event.isComposing || composing || event.keyCode === 229) return;
  const { key } = event;
  if (key === 'Enter' || (key === 'Tab' && suffix.value === 'Tab' && !event.shiftKey)) {
    if (!capture.value && !discarding && event.target !== capture) return;
    if (key === 'Tab' && !capture.value && !discarding) return;
    event.preventDefault();
    consume(capture.value + '\n');
  } else if (key === 'Escape' && !drawer.open && (capture.value || discarding)) {
    event.preventDefault();
    capture.value = '';
    discarding = false;
  } else if (event.target !== capture && key === 'Backspace' && capture.value) {
    event.preventDefault();
    capture.value = capture.value.slice(0, -1);
  } else if (event.target !== capture && key.length === 1) {
    if (key === ' ' && !capture.value && event.target instanceof HTMLElement && event.target.closest('button, select, a')) return;
    event.preventDefault();
    consume(capture.value + key);
  }
}, true);

// Phone keyboards and assistive input can commit a whole value without per-character key events.
capture.addEventListener('compositionstart', () => { composing = true; });
capture.addEventListener('compositionend', () => {
  composing = false;
  consume(capture.value);
});
capture.addEventListener('input', (event) => {
  if (!event.isComposing && !composing) consume(capture.value);
});
window.addEventListener('paste', (event) => {
  if (event.target === capture || !event.clipboardData) return;
  event.preventDefault();
  consume(capture.value + event.clipboardData.getData('text/plain'));
});

logButton.addEventListener('click', () => consume(capture.value + '\n'));
document.addEventListener('pointerdown', (event) => {
  if (document.activeElement === capture && !event.target.closest('textarea, select, label, a')) event.preventDefault();
});
window.addEventListener('beforeunload', (event) => {
  if (!unsaved.length) return;
  event.preventDefault();
  event.returnValue = '';
});

function reconcile() {
  void saveLocally();
  void refresh();
  void sync();
}

window.addEventListener('online', reconcile);
window.addEventListener('offline', () => renderConnection('offline', 'Offline'));
window.addEventListener('focus', reconcile);
document.addEventListener('visibilitychange', () => { if (!document.hidden) reconcile(); });
setInterval(reconcile, 4000);
setupCamera(submit);
reconcile();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Offline page caching is unavailable.', error));
}
