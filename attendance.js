import { spawn } from 'node:child_process';

const activeChildren = new Set();
const unavailable = { status: 'review', message: 'AgentBook inspection unavailable; manual review required', timings: {} };
const runtimeKeys = new Set(['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'LANG', 'LC_ALL', 'DISPLAY', 'XAUTHORITY', 'PLAYWRIGHT_BROWSERS_PATH', 'AGENTBOOK_STORAGE_STATE', 'AGENTBOOK_HEADLESS', 'AGENTBOOK_AUTO_MODAL_WAIT_MS', 'CHECKIN_DIAGNOSTICS_DIR']);

export function attendanceMode(env = process.env) {
  const mode = env.AGENTBOOK_MODE ?? 'off';
  if (!['off', 'inspect'].includes(mode)) throw new Error('AgentBook live writes are disabled; AGENTBOOK_MODE must be off or inspect.');
  return mode;
}

function terminate(child) {
  if (!child.pid) return;
  try {
    if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  } catch {
    try { child.kill('SIGKILL'); } catch { /* Already exited. */ }
  }
}

export function stopAdapters() {
  for (const child of activeChildren) terminate(child);
}

function runPython(module, job, env, { timeoutMs = 150000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(env.AGENTBOOK_PYTHON || 'python3', ['-m', module], {
      cwd: new URL('.', import.meta.url),
      detached: process.platform !== 'win32',
      env: { ...Object.fromEntries(Object.entries(env).filter(([key]) => runtimeKeys.has(key))), CHECKIN_MODE: 'inspect', AGENTBOOK_CONFIRM_WRITES: 'no' },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    activeChildren.add(child);
    let output = '';
    let stopped = false;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      activeChildren.delete(child);
      resolve(result);
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      terminate(child); // Kill the isolated Unix process group, including Chromium.
    };
    const timer = setTimeout(stop, timeoutMs);
    child.on('error', () => { terminate(child); finish(unavailable); });
    child.stdout.on('data', (chunk) => {
      if (stopped) return;
      output += chunk;
      if (output.length > 65536) stop();
    });
    // Do not start the next job until the child has closed after termination.
    child.on('close', (code) => {
      terminate(child); // Also clean up any descendants left after an early exit.
      if (stopped || code !== 0) return finish(unavailable);
      try { finish(JSON.parse(output)); } catch { finish(unavailable); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(job));
  });
}

export function runInspection(job, env = process.env, options) {
  return runPython('agentbook.inspect', { eventId: job.eventId, ticketId: job.ticketId }, env, options);
}

export function runSessionProbe(env = process.env) {
  return runPython('agentbook.probe', {}, env);
}

export function createAttendance(scans, { mode = 'off', runner = runInspection, probe = runSessionProbe } = {}) {
  if (!['off', 'inspect'].includes(mode)) throw new Error('AgentBook live writes are disabled.');
  scans.recoverAttendance();
  let busy = false;
  let recovery = 'idle';
  async function tick() {
    if (mode !== 'inspect' || busy) return;
    busy = true;
    try {
      const job = scans.claimAttendance();
      if (!job) return;
      let result;
      try { result = await runner(job); } catch { result = { status: 'review' }; }
      const status = ['inspected', 'already_present', 'session_expired', 'review'].includes(result?.status) ? result.status : 'review';
      const messages = {
        inspected: 'Exact ticket modal inspected; attendance was NOT submitted.',
        already_present: 'Independently verified already present in AgentBook.',
        session_expired: 'AgentBook session expired — login required',
        review: 'AgentBook needs manual review; no automatic retry.',
      };
      const timings = {};
      for (const [key, value] of Object.entries(result?.timings ?? {})) {
        if (/^[a-z_]+_ms$/.test(key) && Number.isFinite(value) && value >= 0) timings[key] = value;
      }
      scans.finishAttendance(job, { status, message: messages[status], timings });
    } finally { busy = false; }
  }
  async function resume() {
    if (mode !== 'inspect' || busy) return;
    busy = true;
    recovery = 'checking';
    try {
      const result = await probe();
      if (result?.status === 'session_ready') {
        scans.resumeAttendance();
        recovery = 'ready';
      } else recovery = 'failed';
    } catch { recovery = 'failed'; }
    finally { busy = false; }
  }
  return { tick, resume, state: () => ({ mode, writesEnabled: false, busy, recovery }) };
}
