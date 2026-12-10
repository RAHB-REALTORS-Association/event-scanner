import {RequestError} from './http.js';
import {runSessionProbe,runPasswordLogin} from './attendance.js';
import {automaticBatchMode} from './automatic-batches.js';

export function createBatchAdmin(scans, attendance, {mode='off',env=process.env,probe=()=>runSessionProbe(env),login=()=>runPasswordLogin(env)}={}) {
  let busy=false;
  let session='unknown';
  let lastPasswordAttempt=0;
  let message='Verify AgentBook login and Cornerstone before starting a batch.';
  const credentialsConfigured=Boolean(env.AGENTBOOK_USERNAME&&env.AGENTBOOK_PASSWORD&&env.AGENTBOOK_STORAGE_STATE);
  function available() {
    if(mode==='off')throw new RequestError(409,'AgentBook is disabled. Previews are available; processing is off.');
    if(busy||attendance.state().busy)throw new RequestError(409,'AgentBook is busy. Wait for the current operation.');
  }
  async function verify() {
    let result=await probe();
    if(result?.status!=='session_ready'&&credentialsConfigured&&Date.now()-lastPasswordAttempt>=60000) {
      lastPasswordAttempt=Date.now();
      result=await login();
      if(result?.status==='session_ready')result=await probe();
    }
    const ready=result?.status==='session_ready';
    session=ready?'ready':'login_required';
    message=ready?'AgentBook login and Cornerstone verified.':'AgentBook session expired — login required. Check configured credentials or complete authorized login if 2FA or a challenge is required.';
    return ready;
  }
  function perform(operation) {
    busy=true;session='checking';message='Verifying AgentBook login and Cornerstone…';
    void operation().catch(()=>{
      session='login_required';message='AgentBook login/Cornerstone verification failed. No new submissions started.';
    }).finally(()=>{busy=false;});
  }
  function connect() {
    available();perform(verify);
  }
  function start(id,confirmation) {
    available();
    if(mode==='live'&&confirmation!=='MARK PRESENT')throw new RequestError(400,'Type MARK PRESENT to authorize this batch.');
    scans.beginAttendanceBatch(id);
    perform(async()=>{
      try {
        if(await verify())scans.activateAttendanceBatch(id);
        else scans.rejectAttendanceBatch(id,message);
      } catch(error) {scans.rejectAttendanceBatch(id);throw error;}
    });
  }
  async function startScheduled(id) {
    available();
    if(automaticBatchMode(env)!==mode||mode==='off')throw new RequestError(409,'Automatic processing is not authorized.');
    if(scans.attendanceBatch(id).actor!=='scheduler')throw new RequestError(409,'Only an immutable scheduled snapshot can start automatically.');
    scans.beginAttendanceBatch(id);
    busy=true;session='checking';message='Verifying AgentBook login and Cornerstone…';
    try {
      if(await verify()){scans.activateAttendanceBatch(id);return true;}
      scans.rejectAttendanceBatch(id,message);return false;
    } catch {
      scans.rejectAttendanceBatch(id);
      session='login_required';message='Automatic batch stopped; verify login and review its reserved tickets.';
      return false;
    } finally {busy=false;}
  }
  return {connect,start,startScheduled,state:()=>({mode,writesEnabled:mode==='live',busy,session,message,credentialsConfigured})};
}
