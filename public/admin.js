import { bindUnlock, requestJson, sendJson } from './session.js';
import { CLEAR_LOG_CONFIRMATION, SCAN_OUTCOMES } from './ticket.js';

const gate = document.querySelector('#admin-gate');
const gateMessage = document.querySelector('#admin-pin-message');
const log = document.querySelector('#admin-log');
const logMessage = document.querySelector('#admin-log-message');
const rows = document.querySelector('#central-scans');
const older = document.querySelector('#older-scans');
const lock = document.querySelector('#admin-lock');
const refresh = document.querySelector('#refresh-log');
const clearButton = document.querySelector('#clear-log');
const clearDialog = document.querySelector('#clear-dialog');
const clearForm = document.querySelector('#clear-form');
const clearPhrase = document.querySelector('#clear-phrase');
const clearPin = document.querySelector('#clear-pin');
const clearDescription = document.querySelector('#clear-description');
const clearMessage = document.querySelector('#clear-message');
const cancelClear = document.querySelector('#cancel-clear');
const confirmClear = document.querySelector('#confirm-clear');
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const numberFormat = new Intl.NumberFormat();
let session;
let before;
let summary;
let clearTarget;
let loading = false;
let clearing = false;

document.querySelector('#clear-confirmation').textContent = CLEAR_LOG_CONFIRMATION;

function entryCount(total) {
  return `${numberFormat.format(total)} ${total === 1 ? 'entry' : 'entries'}`;
}

function showGate(message = '') {
  session = undefined;
  before = null;
  summary = undefined;
  clearButton.disabled = true;
  clearDialog.close();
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

async function load(cursor = null, notice = '') {
  if (!session || loading) return;
  const active = session;
  loading = true;
  refresh.disabled = true;
  older.disabled = true;
  clearButton.disabled = true;
  logMessage.textContent = 'Loading scans…';
  try {
    const page = await requestJson('/api/admin/scans' + (cursor === null ? '' : `?before=${cursor}`));
    if (session !== active) return;
    if (cursor === null) {
      rows.replaceChildren();
      summary = page.summary;
    }
    for (const scan of page.entries) append(scan);
    before = page.before;
    older.hidden = before === null;
    logMessage.textContent = notice || (rows.rows.length ? '' : 'No scans yet.');
  } catch (error) {
    if (session !== active) return;
    if (error.status === 401 || error.status === 503) showGate(error.message);
    else logMessage.textContent = 'Could not load scans. Try refreshing the log.';
  } finally {
    loading = false;
    refresh.disabled = false;
    older.disabled = false;
    clearButton.disabled = !session || !summary?.total;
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

function updateConfirmation() {
  confirmClear.disabled = clearing || clearPhrase.value !== CLEAR_LOG_CONFIRMATION || !clearPin.validity.valid;
}

clearButton.addEventListener('click', () => {
  if (!session || !summary?.total) return;
  clearTarget = summary;
  clearForm.reset();
  clearMessage.textContent = '';
  clearDescription.textContent = `This permanently removes ${entryCount(clearTarget.total)} across all events. You can export accepted scans before clearing the log.`;
  updateConfirmation();
  clearDialog.showModal();
});
cancelClear.addEventListener('click', () => clearDialog.close());
clearDialog.addEventListener('cancel', (event) => { if (clearing) event.preventDefault(); });
clearDialog.addEventListener('close', () => clearForm.reset());
clearForm.addEventListener('input', updateConfirmation);
clearForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!session || !clearTarget || confirmClear.disabled) return;
  const active = session;
  clearing = true;
  cancelClear.disabled = true;
  updateConfirmation();
  clearMessage.textContent = '';
  try {
    const { deleted } = await requestJson('/api/admin/scans', sendJson('DELETE', {
      latestId: clearTarget.latestId, confirmation: clearPhrase.value, pin: clearPin.value,
    }));
    if (session !== active) return;
    clearDialog.close();
    summary = undefined;
    void load(null, `Cleared ${entryCount(deleted)}.`);
  } catch (error) {
    if (session !== active) return;
    if (error.status === 401 || error.status === 503) showGate(error.message);
    else if (error.status === 409) {
      clearDialog.close();
      summary = undefined;
      void load(null, error.message);
    } else {
      clearMessage.textContent = error.status ? error.message : 'Could not confirm whether the log was cleared. Check your connection and refresh the log.';
      clearPin.value = '';
      clearPin.focus();
    }
  } finally {
    clearing = false;
    cancelClear.disabled = false;
    updateConfirmation();
  }
});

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
