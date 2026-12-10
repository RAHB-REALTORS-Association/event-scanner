import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openScans} from '../scans.js';
import {createAttendance} from '../attendance.js';
import {createBatchAdmin} from '../batch-admin.js';
import {automaticBatchMode,createAutomaticBatches,AUTOMATIC_INTERVAL_MS} from '../automatic-batches.js';
const scan=(n,ticket=String(n),eventId='E')=>({id:n.toString(16).padStart(32,'0'),stationId:'a'.repeat(32),ticketId:ticket,eventId,scannedAt:'2026-01-01T00:00:00.000Z'});
function fixture(t,{mode='inspect',probe,env={}}={}){
 const dir=mkdtempSync(join(tmpdir(),'auto-batch-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'scans.sqlite');
 const store=openScans(path,new Set(['E','F']),mode,{adminOnly:true});let now=Date.now();const calls=[];
 const worker=createAttendance(store,{mode,runner:async job=>{calls.push(job);return {status:mode==='live'?'success':'inspected',persistedVerified:mode==='live',submissionAttempted:mode==='live'};}});
 const config={AGENTBOOK_MODE:mode,AGENTBOOK_AUTO_BATCHES:mode,...(mode==='live'?{AGENTBOOK_CONFIRM_WRITES:'yes',AGENTBOOK_STORAGE_STATE:'synthetic',AGENTBOOK_AUTO_CONFIRM_WRITES:'yes'}:{}),...env};
 const admin=createBatchAdmin(store,worker,{mode,env:config,probe:probe??(async()=>({status:'session_ready'}))});
 const enable=()=>createAutomaticBatches(store,admin,worker,{env:config,clock:()=>now});
 return {path,store,worker,admin,calls,config,enable,advance:ms=>{now+=ms;}};
}
test('automatic processing defaults off and live requires separate trusted opt-in',()=>{
 assert.equal(AUTOMATIC_INTERVAL_MS,300000);assert.equal(automaticBatchMode({}),'off');
 assert.throws(()=>automaticBatchMode({AGENTBOOK_MODE:'off',AGENTBOOK_AUTO_BATCHES:'inspect'}));
 assert.throws(()=>automaticBatchMode({AGENTBOOK_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes',AGENTBOOK_STORAGE_STATE:'s',AGENTBOOK_AUTO_BATCHES:'live'}));
 assert.equal(automaticBatchMode({AGENTBOOK_MODE:'inspect',AGENTBOOK_AUTO_BATCHES:'inspect'}),'inspect');
});
test('five-minute snapshots include only newly accepted tickets and freeze membership',async t=>{
 const f=fixture(t);f.store.saveBatch([scan(1)]);const scheduler=f.enable();
 f.store.saveBatch([scan(2),scan(3,'2'),scan(4,'4','INVALID'),scan(5,'word')]);
 await scheduler.tick();assert.equal(f.store.attendanceBatches().length,0);assert.equal(f.store.claimAttendance('inspect'),undefined);
 f.advance(299999);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,0);
 f.advance(1);await scheduler.tick();const b=f.store.attendanceBatches();assert.equal(b.length,1);assert.equal(f.store.attendanceBatch(b[0].id).total,1);
 f.store.saveBatch([scan(6)]);assert.equal(f.store.attendanceBatch(b[0].id).total,1);
 await f.worker.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.ticketId),['2']);
 f.advance(300000);await scheduler.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.ticketId),['2','6']);
});
test('automatic batches are event scoped and share one verified preflight lock',async t=>{
 let release,probes=0;const f=fixture(t,{probe:()=>++probes===1?new Promise(r=>{release=r;}):Promise.resolve({status:'session_ready'})});const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2,'2','F')]);f.advance(300000);
 const pending=scheduler.tick();await new Promise(r=>setImmediate(r));assert.equal(f.admin.state().busy,true);
 await scheduler.tick();assert.throws(()=>f.admin.connect(),{status:409});release({status:'session_ready'});await pending;
 assert.equal(f.store.attendanceBatches().length,2);await f.worker.tick();await scheduler.tick();await f.worker.tick();assert.deepEqual(new Set(f.calls.map(j=>j.eventId)),new Set(['E','F']));
});
test('uncertain canonical jobs are never re-enrolled or retried across intervals and restarts',async t=>{
 const f=fixture(t,{mode:'live'});const scheduler=f.enable();f.store.saveBatch([scan(1)]);f.advance(300000);await scheduler.tick();
 const j=f.store.claimAttendance('live');f.store.finishAttendance(j,{status:'review',message:'uncertain',submissionAttempted:true,timings:{}});
 f.advance(300000);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,1);assert.equal(f.store.claimAttendance('live'),undefined);
 const db=new DatabaseSync(f.path);const before=db.prepare('SELECT * FROM attendance_jobs').all();db.close();
 const reopened=openScans(f.path,new Set(['E','F']),'live',{adminOnly:true});reopened.recoverAttendance();assert.equal(reopened.claimAttendance('live'),undefined);
 assert.equal(reopened.automaticBatchState().mode,'live');const check=new DatabaseSync(f.path);assert.deepEqual(check.prepare('SELECT * FROM attendance_jobs').all(),before);check.close();
});
test('failed login pauses scheduling durably without replaying its reserved tickets',async t=>{
 const f=fixture(t,{probe:async()=>({status:'session_expired'})});const scheduler=f.enable();f.store.saveBatch([scan(1)]);f.advance(300000);await scheduler.tick();
 assert.equal(scheduler.state().paused,true);assert.equal(f.store.claimAttendance('inspect'),undefined);
 f.store.saveBatch([scan(2)]);f.advance(600000);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,1);
 const reopened=openScans(f.path,new Set(['E','F']),'inspect',{adminOnly:true});assert.equal(reopened.automaticBatchState().paused,true);
});
test('clear preserves reservations and cannot reenroll a ticket using a new scan ID',async t=>{
 const f=fixture(t);const scheduler=f.enable();f.store.saveBatch([scan(1)]);f.advance(300000);await scheduler.tick();await f.worker.tick();
 f.store.clear(scan(1).id);f.store.saveBatch([scan(2,'1')]);f.advance(300000);await scheduler.tick();await f.worker.tick();assert.equal(f.calls.length,1);
});
test('manual membership and any-mode job history exclude automatic scheduling',async t=>{
 const f=fixture(t);const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2)]);const manual=f.store.previewAttendanceBatch('E');
 f.advance(300000);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,1);assert.equal(f.store.attendanceBatch(manual.id).status,'preview');assert.equal(f.store.claimAttendance('inspect'),undefined);
});
test('disabled mode performs no preflight and creates no automatic jobs',async t=>{
 let probes=0;const f=fixture(t,{mode:'off',probe:async()=>{probes++;return {status:'session_ready'};}});const scheduler=f.enable();f.store.saveBatch([scan(1)]);f.advance(600000);await scheduler.tick();assert.equal(probes,0);assert.equal(f.store.attendanceBatches().length,0);
});
test('v5 migration preserves scans and canonical locks without enrolling historical captures',t=>{
 const f=fixture(t);f.store.saveBatch([scan(1)]);const db=new DatabaseSync(f.path);db.exec("INSERT INTO attendance_jobs(event_id,ticket_id,mode,attempted,status,message,created_at) VALUES('E','locked','live',1,'review','uncertain','2026-01-01');DROP TABLE IF EXISTS attendance_automatic_receipts;DROP TABLE IF EXISTS attendance_automatic_state;PRAGMA user_version=5;");db.close();
 const migrated=openScans(f.path,new Set(['E']),'inspect',{adminOnly:true});assert.equal(migrated.page().entries.length,1);assert.equal(migrated.automaticBatchState().mode,'off');
 const check=new DatabaseSync(f.path);assert.equal(check.prepare("SELECT attempted FROM attendance_jobs WHERE ticket_id='locked'").get().attempted,1);assert.equal(check.prepare('PRAGMA user_version').get().user_version,6);assert.equal(check.prepare('SELECT COUNT(*) AS n FROM attendance_automatic_receipts').get().n,0);check.close();
});


test('large collections split into bounded frozen batches and keep collecting during a slow worker',async t=>{
 const f=fixture(t,{env:{AGENTBOOK_AUTO_BATCH_SIZE:'2'}});const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2),scan(3),scan(4),scan(5)]);f.advance(300000);await scheduler.tick();
 assert.equal(f.store.attendanceBatches().length,3);assert.ok(f.store.attendanceBatches().every(b=>f.store.attendanceBatch(b.id).total<=2));
 const processing=f.store.claimAttendance('inspect');f.store.saveBatch([scan(6)]);f.advance(300000);await scheduler.tick();
 assert.equal(f.store.attendanceBatches().length,4);assert.equal(f.store.attendanceBatch(f.store.attendanceBatches().find(b=>f.store.attendanceBatch(b.id).items.some(i=>i.ticketId==='6')).id).status,'preview');
 f.store.finishAttendance(processing,{status:'inspected',submissionAttempted:false,message:'fixture',timings:{}});
 for(let n=0;n<8;n++){await f.worker.tick();await scheduler.tick();}
 assert.equal(f.calls.length+1,6);assert.equal(new Set([processing.ticketId,...f.calls.map(j=>j.ticketId)]).size,6);
});

test('next-day and per-event start times hold accumulated receipts then drain without historical sweep',async t=>{
 const start=Date.now()+86400000;
 const f=fixture(t,{env:{AGENTBOOK_AUTO_START_AT:new Date(start).toISOString()}});f.store.saveBatch([scan(1)]);const scheduler=f.enable();f.store.saveBatch([scan(2)]);
 f.advance(300000);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,0);assert.equal(scheduler.state().pendingReceipts,1);
 f.advance(86400000);await scheduler.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.ticketId),['2']);
 f.store.saveBatch([scan(3)]);f.advance(300000);await scheduler.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.ticketId),['2','3']);
});

test('per-event start times let one day run while another day is held',async t=>{
 const future=new Date(Date.now()+86400000).toISOString();const f=fixture(t,{env:{AGENTBOOK_AUTO_EVENT_STARTS:JSON.stringify({F:future})}});const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2,'2','F')]);f.advance(300000);await scheduler.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.eventId),['E']);
 f.advance(86400000);await scheduler.tick();await f.worker.tick();assert.deepEqual(f.calls.map(j=>j.eventId),['E','F']);
});

test('inspect enrollment cannot be promoted to automatic live after mode change',t=>{
 const f=fixture(t);f.enable();f.store.saveBatch([scan(1)]);
 const live=openScans(f.path,new Set(['E']),'live',{adminOnly:true});live.configureAutomaticBatches('live',Date.now());
 assert.deepEqual(live.collectAutomaticBatches(Date.now()+300001,{batchSize:100,startAt:0,starts:new Map()}),[]);
});

test('scheduled pathway cannot bypass opt-in or start a manual preview',async t=>{
 const f=fixture(t);f.enable();f.store.saveBatch([scan(1)]);const manual=f.store.previewAttendanceBatch('E');await assert.rejects(f.admin.startScheduled(manual.id),{status:409});
 const unauthorized=createBatchAdmin(f.store,f.worker,{mode:'inspect',env:{},probe:async()=>({status:'session_ready'})});await assert.rejects(unauthorized.startScheduled(manual.id),{status:409});
});

test('scans accepted during a login pause stay durable and rearm processes only new held work',async t=>{
 let healthy=false;const f=fixture(t,{probe:async()=>({status:healthy?'session_ready':'session_expired'})});let scheduler=f.enable();f.store.saveBatch([scan(1)]);f.advance(300000);await scheduler.tick();
 assert.equal(scheduler.state().paused,true);f.store.saveBatch([scan(2)]);assert.equal(scheduler.state().pendingReceipts,1);
 createAutomaticBatches(f.store,f.admin,f.worker,{env:{...f.config,AGENTBOOK_AUTO_BATCHES:'off'}});
 healthy=true;scheduler=f.enable();f.advance(300000);await scheduler.tick();await f.worker.tick();await scheduler.tick();await f.worker.tick();
 assert.deepEqual(f.calls.map(j=>j.ticketId),['2']);assert.equal(f.store.attendanceBatches().length,2);
});

test('cleared waiting batches are interrupted rather than blocking fresh automatic work forever',async t=>{
 const f=fixture(t,{env:{AGENTBOOK_AUTO_BATCH_SIZE:'1'}});const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2)]);f.advance(300000);await scheduler.tick();
 f.store.clear(scan(2).id);f.store.saveBatch([scan(3)]);f.advance(300000);await scheduler.tick();await f.worker.tick();
 assert.deepEqual(f.calls.map(j=>j.ticketId),['3']);assert.equal(scheduler.state().paused,false);
});

test('restart preserves waiting unstarted receipts and due time without replaying started work',async t=>{
 const f=fixture(t,{env:{AGENTBOOK_AUTO_BATCH_SIZE:'1'}});const scheduler=f.enable();f.store.saveBatch([scan(1),scan(2)]);f.advance(300000);await scheduler.tick();
 const reopened=openScans(f.path,new Set(['E','F']),'inspect',{adminOnly:true});const calls=[];
 const worker=createAttendance(reopened,{mode:'inspect',runner:async j=>{calls.push(j.ticketId);return {status:'inspected',submissionAttempted:false};}});
 const admin=createBatchAdmin(reopened,worker,{mode:'inspect',env:f.config,probe:async()=>({status:'session_ready'})});
 const again=createAutomaticBatches(reopened,admin,worker,{env:f.config});await again.tick();await worker.tick();await again.tick();await worker.tick();
 assert.deepEqual(calls,['2']);assert.equal(reopened.attendanceBatches().some(b=>b.status==='interrupted'),true);
});

test('invalid schedule settings fail closed before enrollment',t=>{
 const f=fixture(t);
 for(const extra of [{AGENTBOOK_AUTO_BATCH_SIZE:'0'},{AGENTBOOK_AUTO_BATCH_SIZE:'5001'},{AGENTBOOK_AUTO_START_AT:'tomorrow'},{AGENTBOOK_AUTO_EVENT_STARTS:'[]'}])assert.throws(()=>createAutomaticBatches(f.store,f.admin,f.worker,{env:{...f.config,...extra}}));
});

test('a 1000-ticket collection drains in bounded batches with exactly one inspection per ticket',async t=>{
 const f=fixture(t);const scheduler=f.enable();
 for(let offset=0;offset<1000;offset+=50)f.store.saveBatch(Array.from({length:50},(_,i)=>scan(offset+i+1)));
 f.advance(300000);await scheduler.tick();assert.equal(f.store.attendanceBatches().length,10);
 for(let group=0;group<10;group++){if(group)await scheduler.tick();for(let i=0;i<100;i++)await f.worker.tick();}
 assert.equal(f.calls.length,1000);assert.equal(new Set(f.calls.map(j=>j.ticketId)).size,1000);
 assert.ok(f.calls.every(j=>j.mode==='inspect'));f.advance(300000);await scheduler.tick();await f.worker.tick();assert.equal(f.calls.length,1000);
});
