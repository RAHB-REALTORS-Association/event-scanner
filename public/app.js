import { attendanceLabel, createKioskFeedbackTimer } from './attendance-ui.js';
import { BATCH_SIZE, MAX_SCAN_LENGTH, SCAN_OUTCOMES, SUFFIXES, approvedAttendanceQr, parseTicket, splitScans } from './ticket.js';
import { acknowledgeScans, pendingScans, randomId, saveScans, scanHistory } from './storage.js';
import { setupCamera } from './camera.js';
import { setupScanFeedback } from './scan-feedback.js';
import { bindUnlock, requestJson, sendJson } from './session.js';
import { setupWakeLock } from './wake-lock.js';

const kiosk = document.body.classList.contains('kiosk');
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
const gate = document.querySelector('#operator-gate');
const gateMessage = document.querySelector('#operator-pin-message');
const workspace = document.querySelector('#operator-workspace');
const offlineSessionKey = 'scanner-offline-session';
const readyTitle = title.textContent;
const readyDetail = detail.textContent;
const scanFeedback = setupScanFeedback(document.querySelector('#scan-sound'));
const kioskFeedback = {
  queued: ['Ticket received', 'Attendance is not yet verified. Ask an attendant if needed.'],
  saved: ['Attendance verified', 'AgentBook confirms this ticket is present.'],
  duplicate: ['Ticket already scanned', 'Ask an attendant if you need help.'],
  error: ['Check-in needs help', 'Try your event ticket again or ask an attendant.'],
};
const cameraOptions = kiosk ? {
  resumeOnVisible: true,
  onActiveChange: setupWakeLock(document.querySelector('#wake-lock-status')),
} : undefined;
const stopCamera = setupCamera((raw) => submit(raw, true), cameraOptions);

if (drawer) {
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
}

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
let access;
let stationSuffix;
let glow;
let attendanceByScan=new Map();
const kioskTimer = createKioskFeedbackTimer(shownScan => {
  if (latestId !== shownScan) return;
  latestId = undefined;
  feedback('ready', readyTitle, readyDetail);
});

try {
  const saved = localStorage.getItem('scan-suffix');
  if (SUFFIXES.has(saved)) stationSuffix = saved;
} catch {
  // Capture remains available when preferences cannot be stored.
}

suffix?.addEventListener('change', () => {
  stationSuffix = suffix.value;
  try {
    localStorage.setItem('scan-suffix', suffix.value);
  } catch {
    // The current selection still applies for the session.
  }
});

function feedback(state, headline, message) {
  if (kiosk) {
    if (state !== 'ready') [headline, message] = kioskFeedback[state];
    kioskTimer.update({ scanId: latestId, state, headline, message });
  }
  const changed = stage.dataset.result !== state || title.textContent !== headline || detail.textContent !== message;
  if (stage.dataset.result !== state) stage.dataset.result = state;
  if (title.textContent !== headline) title.textContent = headline;
  if (detail.textContent !== message) detail.textContent = message;
  if (changed) glow?.cancel();
  if (['saved', 'duplicate', 'error'].includes(state) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    glow?.cancel();
    glow = stage.animate([
      { boxShadow: '0 0 0 5px var(--scan-glow), 0 0 22px var(--scan-glow)' },
      { boxShadow: '0 0 0 0 transparent, 0 0 0 transparent' },
    ], { duration: 560, easing: 'ease-out' });
  }
}

function rememberSession(session) {
  try {
    if (session) localStorage.setItem(offlineSessionKey, JSON.stringify(session));
    else localStorage.removeItem(offlineSessionKey);
  } catch {
    // The current page can still operate offline.
  }
}

function grantAccess(session) {
  const wasLocked = !access;
  access = session;
  const modeLabel=document.querySelector('#attendance-mode');
  if(modeLabel)modeLabel.textContent=session.attendanceMode==='live'?'Live attendance check-in is enabled for new approved QR scans.':session.attendanceMode==='inspect'?'AgentBook inspection only — attendance is not changed.':'Capture only — AgentBook attendance is not changed.';
  rememberSession(session);
  if (!wasLocked) return;
  if (suffix) suffix.value = stationSuffix ?? session.defaultSuffix;
  gate.hidden = true;
  workspace.hidden = false;
  gateMessage.textContent = '';
  renderConnection('waiting', 'Connecting');
  reconcile();
}

function lockAccess(message) {
  access = undefined;
  rememberSession();
  stopCamera();
  scanFeedback.clear();
  latestId = undefined;
  if (capture) capture.value = '';
  discarding = false;
  composing = false;
  workspace.hidden = true;
  gate.hidden = false;
  gateMessage.textContent = message;
  renderConnection('waiting', 'Locked');
  feedback('ready', readyTitle, readyDetail);
}

function canScan() {
  if (access && access.expiresAt <= Date.now()) lockAccess('The operator session expired. Enter the PIN to resume.');
  return Boolean(access);
}

async function resumeAccess() {
  try {
    const session = await requestJson('/api/session/operator');
    if (!access) grantAccess(session);
  } catch (error) {
    if (access) return;
    if (error.status === 401 || error.status === 503) {
      lockAccess(error.status === 503 ? error.message : '');
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(offlineSessionKey));
      if (saved?.expiresAt > Date.now() && Array.isArray(saved.eventIds) && SUFFIXES.has(saved.defaultSuffix)) {
        grantAccess(saved);
        return;
      }
    } catch {
      // A browser with unavailable device storage needs a new online unlock.
    }
    gateMessage.textContent = 'Connect to the server to unlock this station.';
    renderConnection('offline', 'Offline');
  }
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
    if (scan.pending) feedback('queued', 'Scan queued', message);
    else if (scan.outcome === 'invalid_event') feedback('error', 'Event not allowed', message);
    else if (scan.outcome === 'cleared') feedback('error', 'Scan was cleared from the log', message);
    else {
      const attendance=attendanceByScan.get(scan.id);
      const verified=['success','already_present'].includes(attendance?.status);
      const problem=['review','session_expired','paused','unsupported'].includes(attendance?.status);
      feedback(verified?'saved':problem?'error':'queued',verified?'Attendance verified':scan.outcome==='duplicate'?'Ticket already logged':'Ticket logged',`${message} · ${attendanceLabel(attendance?.status)}`);
    }
    break;
  }
  const count = `${pending} queued`;
  if (pendingCount.textContent !== count) pendingCount.textContent = count;
  pendingCount.dataset.pending = String(pending > 0);
  offlineNote.hidden = connection.dataset.state !== 'offline' || pending === 0;
  if (kiosk) pendingCount.hidden = pending === 0;
  if (!list) return;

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
    status.dataset.outcome = scan.pending ? 'queued' : scan.outcome ?? 'accepted';
    status.textContent = scan.pending ? 'Queued' : SCAN_OUTCOMES[status.dataset.outcome];
    const attendance=document.createElement('small');
    attendance.className='scan-meta';
    attendance.textContent=scan.pending?'Awaiting sync — AgentBook not checked':attendanceLabel(attendanceByScan.get(scan.id)?.status);
    info.append(attendance);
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
      const duplicates = await saveScans(batch);
      unsaved.splice(0, batch.length);
      writeFailed = false;
      if (access) {
        const duplicateIds = new Set(duplicates.map(({ id }) => id));
        for (const { id } of batch) {
          if (duplicateIds.has(id)) scanFeedback.play('duplicate');
          else scanFeedback.queue(id);
        }
        await refresh();
        const alreadyQueued = duplicates.find((scan) => scan.id === latestId);
        if (alreadyQueued) feedback('duplicate', 'Ticket already queued', `${alreadyQueued.ticketId} · Event ${alreadyQueued.eventId}`);
      }
      void sync();
    }
  } catch {
    writeFailed = true;
    renderStorage();
  } finally {
    writing = false;
  }
}

async function sync() {
  if (syncing || !canScan()) return;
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
      grantAccess(await requestJson('/api/session/operator'));
    }
    while (batch.length) {
      const scans = batch.map(({ id, stationId, scannedAt, ticketId, eventId, qrUrl }) => ({ id, stationId, scannedAt, ticketId, eventId, qrUrl }));
      const { results } = await requestJson('/api/scans', sendJson('POST', { scans }));
      if (!Array.isArray(results) || results.length !== scans.length ||
          !scans.every((scan, index) => scan.id === results[index]?.id && Object.hasOwn(SCAN_OUTCOMES, results[index].outcome))) {
        throw new Error('Invalid scan acknowledgment.');
      }
      await acknowledgeScans(batch, results);
      for (const { id, outcome } of results) {
        scanFeedback.settle(id, ['accepted', 'duplicate'].includes(outcome) ? outcome : 'error');
      }
      await refresh();
      batch = await pendingScans();
    }
    const ids=recent.filter(scan=>!scan.pending).map(scan=>scan.id);
    if(ids.length) {
      const result=await requestJson('/api/attendance/status',sendJson('POST',{ids}));
      attendanceByScan=new Map(result.results.map(item=>[item.id,item]));
      renderRecent();
    }
    renderConnection('connected', 'Connected');
  } catch (error) {
    if (error.status === 401 || error.status === 503) lockAccess(error.message);
    else renderConnection('offline', navigator.onLine ? 'Sync unavailable' : 'Offline');
  } finally {
    syncing = false;
  }
}

function rejectScan(headline, message) {
  latestId = undefined;
  feedback('error', headline, message);
  scanFeedback.play('error');
}

function submit(raw, requireEvent = false) {
  if (!canScan() || !raw.trim()) return;
  const ticket = parseTicket(raw);
  if (!ticket || (requireEvent && !ticket.eventId)) {
    rejectScan('Ticket not recognized', 'Scan an AgentBook event QR code.');
    return;
  }
  const eventId = ticket.eventId ?? access.defaultEventId;
  if (!eventId || !access.eventIds.includes(eventId)) {
    rejectScan('Event not allowed', eventId ? `Event ${eventId} is outside this station’s configured events.` : 'Scan the full event QR code to identify its event.');
    return;
  }
  latestId = randomId();
  const qrUrl=approvedAttendanceQr(raw.trim(),eventId,ticket.ticketId)?raw.trim():undefined;
  unsaved.push({ ...ticket, eventId, qrUrl, id: latestId, scannedAt: new Date().toISOString() });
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
    capture.value = '';
    rejectScan('Scan is too long', 'Finish or clear this scan, then try again.');
  } else if (capture.value !== remainder) {
    capture.value = remainder;
  }
}

// Hardware readers send ordinary key events. Capture them even if a page control has focus.
function onHardwareKey(event) {
  if (!canScan() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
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
}

if (capture) {
  window.addEventListener('keydown', onHardwareKey, true);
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
    if (!canScan() || event.target === capture || !event.clipboardData) return;
    event.preventDefault();
    consume(capture.value + event.clipboardData.getData('text/plain'));
  });

  logButton.addEventListener('click', () => consume(capture.value + '\n'));
  document.addEventListener('pointerdown', (event) => {
    if (document.activeElement === capture && !event.target.closest('textarea, select, label, a')) event.preventDefault();
  });
}
window.addEventListener('beforeunload', (event) => {
  if (!unsaved.length) return;
  event.preventDefault();
  event.returnValue = '';
});

function reconcile() {
  void saveLocally();
  if (!canScan()) return;
  void refresh();
  void sync();
}

window.addEventListener('online', reconcile);
window.addEventListener('offline', () => renderConnection('offline', 'Offline'));
window.addEventListener('focus', reconcile);
document.addEventListener('visibilitychange', () => { if (!document.hidden) reconcile(); });
setInterval(reconcile, 4000);
bindUnlock(document.querySelector('#operator-pin-form'), gateMessage, 'operator', grantAccess);
void resumeAccess();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Offline page caching is unavailable.', error));
}
