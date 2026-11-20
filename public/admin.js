import { bindUnlock, requestJson, sendJson } from './session.js';
import { SCAN_OUTCOMES } from './ticket.js';

const gate = document.querySelector('#admin-gate');
const gateMessage = document.querySelector('#admin-pin-message');
const log = document.querySelector('#admin-log');
const logMessage = document.querySelector('#admin-log-message');
const rows = document.querySelector('#central-scans');
const older = document.querySelector('#older-scans');
const lock = document.querySelector('#admin-lock');
const refresh = document.querySelector('#refresh-log');
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let session;
let before;
let loading = false;

function showGate(message = '') {
  session = undefined;
  before = null;
  rows.replaceChildren();
  log.hidden = true;
  lock.hidden = true;
  gate.hidden = false;
  gateMessage.textContent = message;
}

function append({ ticketId, eventId, scannedAt, outcome }) {
  const row = rows.insertRow();
  row.insertCell().textContent = ticketId;
  row.cells[0].className = 'ticket-value';
  row.insertCell().textContent = eventId ?? 'Unassigned';
  row.insertCell().textContent = dateTime.format(new Date(scannedAt));
  const badge = document.createElement('span');
  badge.className = 'row-state';
  badge.dataset.outcome = outcome;
  badge.textContent = SCAN_OUTCOMES[outcome];
  row.insertCell().append(badge);
}

async function load(cursor = null) {
  if (!session || loading) return;
  const active = session;
  loading = true;
  refresh.disabled = true;
  older.disabled = true;
  logMessage.textContent = 'Loading scans…';
  try {
    const page = await requestJson('/api/admin/scans' + (cursor === null ? '' : `?before=${cursor}`));
    if (session !== active) return;
    if (cursor === null) rows.replaceChildren();
    for (const scan of page.entries) append(scan);
    before = page.before;
    older.hidden = before === null;
    logMessage.textContent = rows.rows.length ? '' : 'No scans yet.';
  } catch (error) {
    if (session !== active) return;
    if (error.status === 401 || error.status === 503) showGate(error.message);
    else logMessage.textContent = 'Could not load scans. Try refreshing the log.';
  } finally {
    loading = false;
    refresh.disabled = false;
    older.disabled = false;
    if (session && session !== active) void load();
  }
}

function showLog(access) {
  session = access;
  gate.hidden = true;
  log.hidden = false;
  lock.hidden = false;
  void load();
}

bindUnlock(document.querySelector('#admin-pin-form'), gateMessage, 'admin', showLog);
refresh.addEventListener('click', () => void load());
older.addEventListener('click', () => void load(before));
lock.addEventListener('click', async () => {
  lock.disabled = true;
  try {
    await requestJson('/api/session/admin', sendJson('DELETE', {}));
    showGate();
  } catch {
    logMessage.textContent = 'Could not lock the admin session. Check your connection and try again.';
  } finally {
    lock.disabled = false;
  }
});
function checkExpiry() {
  if (session && session.expiresAt <= Date.now()) showGate('The admin session expired.');
}
setInterval(checkExpiry, 1000);
window.addEventListener('pageshow', checkExpiry);
requestJson('/api/session/admin').then(showLog).catch((error) => {
  if (error.status === 503) gateMessage.textContent = error.message;
});
