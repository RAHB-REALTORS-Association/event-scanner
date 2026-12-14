import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openScans } from '../scans.js';
import { attendanceMode,createAttendance } from '../attendance.js';
const stamp=new Date().toISOString();
const make=(id,ticket='001')=>({id:id.repeat(32),stationId:'a'.repeat(32),eventId:'E',ticketId:ticket,scannedAt:stamp,qrUrl:`https://agentbook.com/app/events/E?mark_present=${ticket}`});
function store(t,mode='live') {
 const dir=mkdtempSync(join(tmpdir(),'live-addon-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return openScans(join(dir,'test.sqlite'),new Set(['E']),mode,{liveEnabledAt:stamp});
}
test('live configuration requires explicit opt-in and private state',()=>{
 assert.throws(()=>attendanceMode({AGENTBOOK_MODE:'live'}));
 assert.equal(attendanceMode({AGENTBOOK_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes',AGENTBOOK_STORAGE_STATE:'/private/state.json'}),'live');
 assert.equal(attendanceMode({}),'off');
});
test('live job is immutable, canonical, and runs once with verified success',async t=>{
 const scans=store(t);scans.saveBatch([make('1'),make('2')]);let calls=0;
 const worker=createAttendance(scans,{mode:'live',runner:async job=>{calls++;assert.equal(job.mode,'live');return {status:'success',persistedVerified:true,submissionAttempted:true,timings:{verification_ms:20,total_ms:30}};}});
 await worker.tick();await worker.tick();assert.equal(calls,1);
 assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'success');
});
test('queued inspect job is never promoted to live by switching mode',async t=>{
 const scans=store(t,'inspect');scans.saveBatch([make('1')]);let calls=0;
 const worker=createAttendance(scans,{mode:'live',runner:async()=>{calls++;}});
 await worker.tick();assert.equal(calls,0);
});
test('missing QR, stale offline scan and mismatched QR cannot auto-write',async t=>{
 const scans=store(t);const a=make('1');delete a.qrUrl;
 const b={...make('2','002'),scannedAt:new Date(Date.parse(stamp)-1000).toISOString()};
 const c={...make('3','003'),qrUrl:'https://agentbook.com/app/events/OTHER?mark_present=003'};
 scans.saveBatch([a,b,c]);let calls=0;const worker=createAttendance(scans,{mode:'live',runner:async()=>{calls++;}});
 await worker.tick();assert.equal(calls,0);
 assert.ok(scans.attendanceStatus([a.id,b.id,c.id]).every(row=>['review','unsupported'].includes(row.status)));
});
test('post-submit expired outcome is locked for review and cannot resume',async t=>{
 const scans=store(t);scans.saveBatch([make('1'),make('2','002')]);
 const worker=createAttendance(scans,{mode:'live',runner:async()=>({status:'session_expired',submissionAttempted:true}),probe:async()=>({status:'session_ready'})});
 await worker.tick();assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'review');
 assert.equal(scans.attendanceStatus(['2'.repeat(32)])[0].status,'paused');
 await worker.resume();assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'review');
});
test('a fabricated success without persistence proof stays review',async t=>{
 const scans=store(t);scans.saveBatch([make('1')]);
 const worker=createAttendance(scans,{mode:'live',runner:async()=>({status:'success'})});
 await worker.tick();assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'review');
});

test('a fresh explicit QR can check in a previously inspected ticket without promoting its old job',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-transition-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'test.sqlite');
 const inspect=openScans(path,new Set(['E']),'inspect');inspect.saveBatch([make('1')]);
 await createAttendance(inspect,{mode:'inspect',runner:async()=>({status:'inspected'})}).tick();
 const live=openScans(path,new Set(['E']),'live',{liveEnabledAt:stamp});
 assert.equal(live.saveBatch([make('2')])[0].outcome,'duplicate');let calls=0;
 await createAttendance(live,{mode:'live',runner:async()=>{calls++;return {status:'success',persistedVerified:true,submissionAttempted:true};}}).tick();
 assert.equal(calls,1);assert.equal(live.attendanceStatus(['2'.repeat(32)])[0].status,'success');
 assert.equal(inspect.attendanceStatus(['1'.repeat(32)])[0].status,'inspected');
});

test('paused live backlog from before restart stays review after login recovery',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-stale-pause-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'test.sqlite');
 const original=openScans(path,new Set(['E']),'live',{liveEnabledAt:stamp});original.saveBatch([make('1'),make('2','002')]);
 const first=original.claimAttendance('live');original.finishAttendance(first,{status:'session_expired',submissionAttempted:false,message:'expired',timings:{}});
 const reopened=openScans(path,new Set(['E']),'live',{liveEnabledAt:new Date(Date.now()+1000).toISOString()});let calls=0;
 const worker=createAttendance(reopened,{mode:'live',runner:async()=>{calls++;},probe:async()=>({status:'session_ready'})});
 await worker.resume();await worker.tick();assert.equal(calls,0);
 assert.ok(reopened.attendanceStatus(['1'.repeat(32),'2'.repeat(32)]).every(row=>row.status==='review'));
});

test('ineligible bare capture does not poison a later fresh approved QR',async t=>{
 const scans=store(t);const bare=make('1');delete bare.qrUrl;scans.saveBatch([bare]);
 assert.equal(scans.attendanceStatus([bare.id])[0].status,'unsupported');
 scans.saveBatch([make('2')]);let calls=0;
 await createAttendance(scans,{mode:'live',runner:async()=>{calls++;return {status:'success',persistedVerified:true,submissionAttempted:true};}}).tick();
 assert.equal(calls,1);assert.equal(scans.attendanceStatus([bare.id])[0].status,'success');
});
test('a fresh QR cannot replace a review lock for an uncertain attempt',async t=>{
 const scans=store(t);scans.saveBatch([make('1')]);let calls=0;
 const worker=createAttendance(scans,{mode:'live',runner:async()=>{calls++;throw Error('unknown outcome');}});
 await worker.tick();scans.saveBatch([make('2')]);await worker.tick();
 assert.equal(calls,1);assert.equal(scans.attendanceStatus(['2'.repeat(32)])[0].status,'review');
});

test('schema3 migration preserves old review job as inspect, never live',t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-migration-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'test.sqlite');
 const before=openScans(path,new Set(['E']),'inspect');before.saveBatch([make('1')]);const job=before.claimAttendance();before.finishAttendance(job,{status:'review',message:'historical review',timings:{}});
 const db=new DatabaseSync(path);db.exec(`DROP TABLE attendance_batch_items;DROP TABLE attendance_batches;CREATE TABLE old_jobs AS SELECT event_id,ticket_id,status,message,timings,created_at,completed_at FROM attendance_jobs;DROP TABLE attendance_jobs;ALTER TABLE old_jobs RENAME TO attendance_jobs;PRAGMA user_version=3;`);db.close();
 const after=openScans(path,new Set(['E']),'live',{liveEnabledAt:stamp});assert.equal(after.claimAttendance('live'),undefined);
 const check=new DatabaseSync(path);const row=check.prepare('SELECT mode,status,attempted FROM attendance_jobs').get();assert.equal(row.mode,'inspect');assert.equal(row.status,'review');assert.equal(row.attempted,0);assert.equal(check.prepare('PRAGMA user_version').get().user_version,6);check.close();
});
test('event removed from server allowlist cannot reach the live runner',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-events-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'test.sqlite');
 const original=openScans(path,new Set(['E']),'live',{liveEnabledAt:stamp});original.saveBatch([make('1')]);
 const restricted=openScans(path,new Set(['OTHER']),'live',{liveEnabledAt:stamp});let calls=0;
 await createAttendance(restricted,{mode:'live',runner:async()=>{calls++;}}).tick();assert.equal(calls,0);
});


test('review retains safe failure stage but never exposes arbitrary adapter text',async t=>{
 const scans=store(t);scans.saveBatch([make('1'),make('2','002')]);
 const results=[
  {status:'review',submissionAttempted:false,diagnostic:{stage:'ticket_search',kind:'timeout'},message:'private password and attendee'},
  {status:'review',submissionAttempted:false,diagnostic:{stage:{toString:'private token'},kind:'timeout'},message:'private password and attendee'}
 ];
 const worker=createAttendance(scans,{mode:'live',runner:async()=>results.shift()});
 await worker.tick();await worker.tick();
 const messages=scans.attendanceStatus(['1'.repeat(32),'2'.repeat(32)]).map(r=>r.message);
 assert.match(messages[0],/ticket search.*timeout/i);
 assert.ok(messages.every(m=>!m.includes('private')));
 assert.equal(messages[1],'AgentBook needs manual review; no automatic retry.');
});
