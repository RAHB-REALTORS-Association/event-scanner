import { setupAttendance } from './admin-attendance.js';
import { bindUnlock, requestJson, sendJson } from './session.js';
import { CLEAR_LOG_CONFIRMATION } from './ticket.js';
import { setupLogTable } from './log-table.js';
import { setupAdminStats } from './admin-stats.js';

const gate = document.querySelector('#admin-gate');
const gateMessage = document.querySelector('#admin-pin-message');
const log = document.querySelector('#admin-log');
const statsPanel = document.querySelector('#admin-stats');
const tabs = document.querySelector('#admin-tabs');
const logTab = document.querySelector('#log-tab');
const statsTab = document.querySelector('#stats-tab');
const logMessage = document.querySelector('#admin-log-message');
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
const statsMessage = document.querySelector('#stats-message');
const numberFormat = new Intl.NumberFormat();
const attendancePanel=setupAttendance();
let session;
let before;
let snapshot;
let summary;
let clearTarget;
let loading = false;
let clearing = false;
let requestId = 0;
const table = setupLogTable(() => {
  before = null;
  snapshot = null;
  summary = undefined;
  older.hidden = true;
  table.clear();
  void load();
});
const stats = setupAdminStats(showGate);

document.querySelector('#clear-confirmation').textContent = CLEAR_LOG_CONFIRMATION;

function entryCount(total) {
  return `${numberFormat.format(total)} ${total === 1 ? 'entry' : 'entries'}`;
}

function showGate(message = '') {
  attendancePanel.setActive(false);
  session = undefined;
  before = null;
  snapshot = null;
  summary = undefined;
  requestId++;
  loading = false;
  clearButton.disabled = true;
  clearDialog.close();
  table.clear(true);
  stats.reset();
  tabs.hidden = true;
  log.hidden = true;
  statsPanel.hidden = true;
  lock.hidden = true;
  gate.hidden = false;
  gateMessage.textContent = message;
}

async function load(cursor = null, notice = '') {
  if (!session || (loading && cursor !== null)) return;
  const active = session;
  const id = ++requestId;
  const isCurrent = () => session === active && requestId === id;
  const query = table.query();
  if (cursor !== null) {
    query.set('before', cursor);
    query.set('snapshot', snapshot);
  }
  loading = true;
  refresh.disabled = true;
  older.disabled = true;
  clearButton.disabled = true;
  logMessage.textContent = 'Loading scans…';
  try {
    const page = await requestJson(`/api/admin/scans?${query}`);
    if (!isCurrent()) return;
    if (cursor === null) {
      summary = page.summary;
      snapshot = page.snapshot;
    }
    table.show(page, cursor !== null);
    before = page.before;
    older.hidden = before === null;
    logMessage.textContent = notice || (page.matching ? '' : (page.summary.total ? 'No scans match these filters.' : 'No scans yet.'));
  } catch (error) {
    if (!isCurrent()) return;
    if (error.status === 401 || error.status === 503) showGate(error.message);
    else if (error.status === 409 && cursor !== null) void load(null, error.message);
    else logMessage.textContent = 'Could not load scans. Try refreshing the log.';
  } finally {
    if (isCurrent()) {
      loading = false;
      refresh.disabled = false;
      older.disabled = false;
      clearButton.disabled = !summary?.total;
    }
  }
}

function showTab(tab) {
  if (!session) return;
  const viewingStats = tab === statsTab;
  logTab.setAttribute('aria-selected', String(!viewingStats));
  statsTab.setAttribute('aria-selected', String(viewingStats));
  logTab.tabIndex = viewingStats ? -1 : 0;
  statsTab.tabIndex = viewingStats ? 0 : -1;
  log.hidden = viewingStats;
  statsPanel.hidden = !viewingStats;
  if (viewingStats) void stats.load();
}

logTab.addEventListener('click', () => showTab(logTab));
statsTab.addEventListener('click', () => showTab(statsTab));
tabs.addEventListener('keydown', (event) => {
  let target;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') target = event.target === logTab ? statsTab : logTab;
  else if (event.key === 'Home') target = logTab;
  else if (event.key === 'End') target = statsTab;
  if (!target) return;
  event.preventDefault();
  showTab(target);
  target.focus();
});

function showAdmin(access) {
  attendancePanel.setActive(true);
  session = access;
  gate.hidden = true;
  tabs.hidden = false;
  lock.hidden = false;
  showTab(logTab);
  void load();
}

bindUnlock(document.querySelector('#admin-pin-form'), gateMessage, 'admin', showAdmin);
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
  clearDescription.textContent = `This permanently removes ${entryCount(clearTarget.total)} across all events. You can export accepted scans before clearing the log. AgentBook verification history and review locks are retained; attendance is not changed.`;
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
    const message = log.hidden ? statsMessage : logMessage;
    message.textContent = 'Could not lock the admin session. Check your connection and try again.';
  } finally {
    lock.disabled = false;
  }
});
function checkExpiry() {
  if (session && session.expiresAt <= Date.now()) showGate('The admin session expired.');
}
setInterval(checkExpiry, 1000);
window.addEventListener('pageshow', checkExpiry);
requestJson('/api/session/admin').then(showAdmin).catch((error) => {
  if (error.status === 503) gateMessage.textContent = error.message;
});
