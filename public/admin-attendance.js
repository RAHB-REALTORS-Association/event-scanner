import {requestJson,sendJson} from './session.js';
import {attendanceLabel} from './attendance-ui.js';

export function setupAttendance() {
  const el=id=>document.getElementById(id);
  let active=false,generation=0,batchRevision=0,state,batch,polling=false,acting=false;
  const errorMessage=error=>error.status?error.message:'Could not confirm the request outcome. Refresh attendance before taking another action.';
  function render() {
    const disabled=!active||acting||state?.busy||state?.worker?.busy;
    el('connect-agentbook').disabled=disabled||state?.mode==='off';
    el('resume-agentbook').disabled=disabled||state?.mode==='off';
    el('preview-attendance').disabled=!active||acting||!el('attendance-event').value;
    el('attendance-history').disabled=!active||acting;
    el('attendance-batch').hidden=!batch;
    if(!batch)return;
    const live=batch.mode==='live';
    el('attendance-confirm-label').hidden=!live;
    el('start-attendance').textContent=live?'Mark batch present': 'Inspect batch — no attendance writes';
    el('attendance-start-form').hidden=batch.status!=='preview';
    el('start-attendance').disabled=disabled||batch.mode==='off'||batch.mode!==state?.mode||!batch.eligible||(live&&el('attendance-confirm').value!=='MARK PRESENT');
    el('attendance-batch-title').textContent=`Event ${batch.eventId} · ${batch.mode} · ${batch.status}`;
    el('attendance-batch-summary').textContent=`${batch.total} accepted tickets · ${batch.eligible} eligible for a new job. ${Object.entries(batch.counts).map(([key,n])=>`${n} ${key}`).join(' · ')}${batch.message?' — '+batch.message:''}${batch.truncated?' · First 200 tickets shown.':''}`;
    const p=batch.performance;
    el('attendance-performance').textContent=p.confirmed?`${p.confirmed} independently confirmed submissions · queue-to-confirmed P50 ${p.p50_ms} ms · P95 ${p.p95_ms} ms · P99 ${p.p99_ms} ms`:'Confirmed check-in timing appears after independently verified new submissions.';
    const rows=el('attendance-results');rows.replaceChildren();
    for(const item of batch.items) {
      const row=rows.insertRow();row.insertCell().textContent=item.ticketId;
      row.insertCell().textContent=item.status==='ready'?'Ready for authorized batch':attendanceLabel(item.status)+(item.status==='success'&&!item.ownsJob?' (previous batch)':'');
      row.insertCell().textContent=Number.isFinite(item.timings.confirmed_ms)?`${item.timings.confirmed_ms} ms`:'—';
    }
  }
  async function refresh() {
    if(!active||polling)return;
    polling=true;const id=generation,revision=batchRevision,selectedId=batch?.id;
    try {
      const current=await requestJson('/api/admin/agentbook');
      const history=await requestJson('/api/admin/agentbook/batches');
      const selected=selectedId?await requestJson('/api/admin/agentbook/batches/'+selectedId):undefined;
      if(!active||id!==generation)return;
      state=current;if(selected&&revision===batchRevision&&batch?.id===selectedId)batch=selected;
      el('agentbook-state').textContent=`Mode: ${state.mode}. ${state.mode==='live'?'Explicit live writes enabled for approved batches.':'Attendance writes disabled.'} ${state.message} ${state.credentialsConfigured?'Headless login credentials configured.':'No password credentials configured; a saved authorized session is required.'}`;
      const event=el('attendance-event'),prior=event.value;
      event.replaceChildren(...state.eventIds.map(value=>new Option(value,value)));if(state.eventIds.includes(prior))event.value=prior;
      const menu=el('attendance-history');menu.replaceChildren(new Option('Select a batch',''),...history.batches.map(b=>new Option(`${b.eventId} · ${b.mode} · ${b.status} · ${new Date(b.createdAt).toLocaleString()}`,b.id)));if(batch)menu.value=batch.id;
      render();
    } catch(error) {if(active&&id===generation)el('attendance-message').textContent=errorMessage(error);}
    finally {polling=false;}
  }
  async function action(fn) {
    if(!active||acting)return;
    acting=true;batchRevision++;const id=generation;el('attendance-message').textContent='Working…';render();
    try {await fn(id);if(active&&id===generation)el('attendance-message').textContent='Request recorded. Status updates below.';}
    catch(error){if(active&&id===generation)el('attendance-message').textContent=errorMessage(error);}
    finally {acting=false;if(active&&id===generation){render();void refresh();}}
  }
  el('connect-agentbook').addEventListener('click',()=>void action(()=>requestJson('/api/admin/agentbook/connect',sendJson('POST',{}))));
  el('resume-agentbook').addEventListener('click',()=>void action(()=>requestJson('/api/admin/attendance/resume',sendJson('POST',{}))));
  el('refresh-attendance').addEventListener('click',()=>void refresh());
  el('attendance-preview-form').addEventListener('submit',event=>{
    event.preventDefault();void action(async id=>{
      const result=await requestJson('/api/admin/agentbook/preview',sendJson('POST',{eventId:el('attendance-event').value}));
      if(active&&id===generation){batch=result;el('attendance-confirm').value='';}
    });
  });
  el('attendance-start-form').addEventListener('submit',event=>{
    event.preventDefault();if(el('start-attendance').disabled)return;
    void action(async id=>{
      const result=await requestJson('/api/admin/agentbook/batches/'+batch.id+'/start',sendJson('POST',{confirmation:el('attendance-confirm').value}));
      if(active&&id===generation){batch=result;el('attendance-confirm').value='';}
    });
  });
  el('attendance-confirm').addEventListener('input',render);
  el('attendance-history').addEventListener('change',()=>void action(async id=>{
    const value=el('attendance-history').value;
    const result=value?await requestJson('/api/admin/agentbook/batches/'+value):undefined;
    if(active&&id===generation){batch=result;el('attendance-confirm').value='';}
  }));
  setInterval(()=>void refresh(),4000);
  return {setActive(value){active=value;generation++;batch=undefined;state=undefined;el('attendance-results').replaceChildren();el('attendance-history').replaceChildren(new Option('Select a batch',''));el('attendance-event').replaceChildren();el('attendance-message').textContent='';el('attendance-confirm').value='';render();if(active)void refresh();}};
}
