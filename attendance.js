import { spawn } from 'node:child_process';

const activeChildren = new Set();
const unavailable = { status: 'review', message: 'AgentBook inspection unavailable; manual review required', timings: {} };
const runtimeKeys = new Set(['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'LANG', 'LC_ALL', 'DISPLAY', 'XAUTHORITY', 'PLAYWRIGHT_BROWSERS_PATH', 'AGENTBOOK_STORAGE_STATE', 'AGENTBOOK_HEADLESS', 'AGENTBOOK_AUTO_MODAL_WAIT_MS', 'CHECKIN_DIAGNOSTICS_DIR']);

export function attendanceMode(env = process.env) {
  const mode = env.AGENTBOOK_MODE ?? 'off';
  if (!['off', 'inspect', 'live'].includes(mode)) throw new Error('AGENTBOOK_MODE must be off, inspect or live.');
  if(mode==='live'&&(env.AGENTBOOK_CONFIRM_WRITES!=='yes'||!env.AGENTBOOK_STORAGE_STATE))throw new Error('Live writes are disabled until explicit opt-in and private state are configured.');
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

export function adapterEnvironment(env,mode,module) {
  return {...Object.fromEntries(Object.entries(env).filter(([key])=>runtimeKeys.has(key))),
    ...(module==='agentbook.login'?{AGENTBOOK_USERNAME:env.AGENTBOOK_USERNAME,AGENTBOOK_PASSWORD:env.AGENTBOOK_PASSWORD}:{}),
    CHECKIN_MODE:mode,AGENTBOOK_MODE:mode,AGENTBOOK_ALLOWED_EVENTS:env.EVENT_IDS??'',AGENTBOOK_CONFIRM_WRITES:mode==='live'?'yes':'no'};
}
export function spawnAdapter(module,env,mode,batchEvent) {
  const child=spawn(env.AGENTBOOK_PYTHON||'python3',['-m',module],{
    cwd:new URL('.',import.meta.url),detached:process.platform!=='win32',
    env:{...adapterEnvironment(env,mode,module),...(batchEvent?{AGENTBOOK_BATCH_EVENT:batchEvent}:{})},stdio:['pipe','pipe','ignore']});
  activeChildren.add(child);child.once('close',()=>activeChildren.delete(child));return child;
}
export {terminate as terminateAdapter};

function runPython(module, job, env, { timeoutMs = 150000, mode = 'inspect' } = {}) {
  if(mode==='live'&&attendanceMode(env)!=='live')return Promise.resolve(unavailable);
  return new Promise((resolve) => {
    const child = spawnAdapter(module,env,mode);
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

export function runAttendance(job, env = process.env) {
  return runPython('agentbook.inspect',{eventId:job.eventId,ticketId:job.ticketId},env,{mode:job.mode});
}

export function runPasswordLogin(env = process.env) {
  return runPython('agentbook.login', {}, env);
}

export function runSessionProbe(env = process.env) {
  return runPython('agentbook.probe', {}, env);
}

export function createAttendance(scans, { mode = 'off', runner = runAttendance, probe = runSessionProbe } = {}) {
  if (!['off', 'inspect', 'live'].includes(mode)) throw new Error('AgentBook live writes are disabled.');
  scans.recoverAttendance();
  let busy = false;
  let recovery = 'idle';
  async function tick() {
    if (mode === 'off' || busy) return;
    busy = true;
    try {
      const job = scans.claimAttendance(mode);
      if (!job) { await runner.close?.(); return; }
      const started=Date.now();
      let result;
      try { result = await runner(job); } catch { result = { status: 'review' }; }
      const verifiedSuccess=mode==='live'&&job.mode==='live'&&result?.status==='success'&&result?.persistedVerified===true;
      const sessionExpired=result?.status==='session_expired';
      const submissionAttempted=mode==='live'&&result?.submissionAttempted!==false;
      const status=verifiedSuccess?'success':result?.status==='already_present'&&result?.persistedVerified!==true?'review':sessionExpired&&submissionAttempted?'review':
        ['inspected','already_present','session_expired','review'].includes(result?.status)?result.status:'review';
      const messages = {
        success: 'Attendance independently confirmed in AgentBook.',
        inspected: 'Exact ticket modal inspected; attendance was NOT submitted.',
        already_present: 'Independently verified already present in AgentBook.',
        session_expired: 'AgentBook session expired — login required',
        review: 'AgentBook needs manual review; no automatic retry.',
      };
      const timings = {};
      for (const [key, value] of Object.entries(result?.timings ?? {})) {
        if (/^[a-z_]+_ms$/.test(key) && Number.isFinite(value) && value >= 0) timings[key] = value;
      }
      if(job.createdAt) {
        timings.queue_ms=Math.max(0,started-Date.parse(job.createdAt));
        if(verifiedSuccess)timings.confirmed_ms=Math.max(0,Date.now()-Date.parse(job.createdAt));
      }
      const stages={browser_start:'browser startup',search_prepare:'instance verification or event loading',ticket_search:'ticket search',qr_open:'QR modal lookup',verify_before:'independent attendance read',modal_validation:'ticket modal validation',submit_trial:'confirmation actionability check',submit_confirmation:'attendance confirmation'};
      const kinds=new Set(['timeout','guard','session_expired','error','blocked','uncertain']);
      const diagnostic=result?.diagnostic;
      let message=messages[status];
      if(status==='review'&&typeof diagnostic?.stage==='string'&&typeof diagnostic?.kind==='string'&&Object.hasOwn(stages,diagnostic.stage)&&kinds.has(diagnostic.kind)) {
        const prefix=submissionAttempted?'AgentBook needs manual review':'AgentBook stopped before submission';
        message=`${prefix} during ${stages[diagnostic.stage]} (${diagnostic.kind}); no automatic retry.`;
      }
      scans.finishAttendance(job, { status, message, timings, submissionAttempted, sessionExpired });
    } finally { busy = false; }
  }
  async function resume() {
    if (mode === 'off' || busy) return;
    busy = true;
    recovery = 'checking';
    try {
      const result = await probe();
      if (result?.status === 'session_ready') {
        scans.resumeAttendance(mode);
        recovery = 'ready';
      } else recovery = 'failed';
    } catch { recovery = 'failed'; }
    finally { busy = false; }
  }
  return { tick, resume, state: () => ({ mode, writesEnabled: mode==='live', busy, recovery }) };
}
