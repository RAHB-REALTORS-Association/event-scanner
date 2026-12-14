import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {openScans} from '../scans.js';
import {createAttendance} from '../attendance.js';
const make=(n,ticketId='001',eventId='E')=>({id:n.toString(16).padStart(32,'0'),stationId:'a'.repeat(32),eventId,ticketId,scannedAt:'2026-01-01T00:00:00.000Z'});
function setup(t,mode='live') {const dir=mkdtempSync(join(tmpdir(),'admin-batches-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'db');return {path,store:openScans(path,new Set(['E','F']),mode,{adminOnly:true})};}
test('scanner assets remain byte-identical to updated upstream main',()=>{
 for(const file of ['app.js','index.html','kiosk.html','storage.js','ticket.js','sw.js','styles.css','camera.js','scan-feedback.js','wake-lock.js','session.js','qr-worker.js'])assert.equal(readFileSync('public/'+file,'utf8'),execFileSync('git',['show','main:public/'+file],{encoding:'utf8'}),file);
});
test('admin-only capture never schedules attendance, including valid full QR',t=>{
 const {store}=setup(t);store.saveBatch([{...make(1),scannedAt:new Date().toISOString(),qrUrl:'https://agentbook.com/app/events/E?mark_present=001'}]);assert.equal(store.claimAttendance('live'),undefined);
});
test('preview snapshots accepted historical tickets for one allowed event, never duplicate or rejected scans',t=>{
 const {store}=setup(t);store.saveBatch([make(1),make(2),make(3,'002'),make(4,'003','F'),make(5,'004','INVALID'),make(6,'word')]);
 const batch=store.previewAttendanceBatch('E');assert.equal(batch.status,'preview');assert.equal(batch.total,3);assert.equal(batch.eligible,2);assert.equal(batch.items.find(x=>x.ticketId==='word').status,'unsupported');
 store.saveBatch([make(7,'005')]);assert.equal(store.attendanceBatch(batch.id).total,3);assert.throws(()=>store.previewAttendanceBatch('INVALID'),{status:400});
 store.beginAttendanceBatch(batch.id);store.activateAttendanceBatch(batch.id);
 assert.equal(store.claimAttendance('live').ticketId,'001');
});
test('overlapping batches keep one canonical attempt and uncertain locks cannot be replayed',async t=>{
 const {store}=setup(t);let calls=0;const worker=createAttendance(store,{mode:'live',runner:async()=>{calls++;return {status:'review',submissionAttempted:true};}});store.saveBatch([make(1)]);const a=store.previewAttendanceBatch('E');const b=store.previewAttendanceBatch('E');
 store.beginAttendanceBatch(a.id);store.activateAttendanceBatch(a.id);store.beginAttendanceBatch(b.id);store.activateAttendanceBatch(b.id);
 await worker.tick();await worker.tick();assert.equal(calls,1);assert.equal(store.attendanceBatch(a.id).items[0].status,'review');
 const c=store.previewAttendanceBatch('E');assert.equal(c.eligible,0);store.beginAttendanceBatch(c.id);store.activateAttendanceBatch(c.id);await worker.tick();assert.equal(calls,1);
});
test('restart freezes started batches, including paused unattempted jobs',t=>{
 const {store,path}=setup(t);store.saveBatch([make(1),make(2,'002')]);const b=store.previewAttendanceBatch('E');store.beginAttendanceBatch(b.id);store.activateAttendanceBatch(b.id);
 const job=store.claimAttendance('live');store.finishAttendance(job,{status:'session_expired',message:'expired',timings:{},submissionAttempted:false,sessionExpired:true});
 const reopened=openScans(path,new Set(['E']),'live',{adminOnly:true});reopened.recoverAttendance();reopened.resumeAttendance('live');assert.equal(reopened.claimAttendance('live'),undefined);assert.equal(reopened.attendanceBatch(b.id).status,'interrupted');
});
test('clear invalidates preview and keeps attempted history without replay',t=>{
 const {store}=setup(t);store.saveBatch([make(1)]);const b=store.previewAttendanceBatch('E');store.clear(make(1).id);assert.throws(()=>{store.beginAttendanceBatch(b.id);store.activateAttendanceBatch(b.id);},{status:409});
});
test('schema4 upgrades preserve receipts and live review locks',t=>{
 const {path,store}=setup(t);store.saveBatch([make(1)]);const db=new DatabaseSync(path);db.exec("INSERT INTO attendance_jobs(event_id,ticket_id,mode,attempted,status,message,created_at) VALUES('E','001','live',1,'review','uncertain','2026-01-01');DROP TABLE attendance_batch_items;DROP TABLE attendance_batches;PRAGMA user_version=4;");db.close();
 const migrated=openScans(path,new Set(['E']),'live',{adminOnly:true});const b=migrated.previewAttendanceBatch('E');assert.equal(b.eligible,0);assert.equal(b.items[0].status,'review');assert.equal(migrated.page().entries.length,1);
});
test('expired preview cannot activate; confirmation never queues tickets without preflight',t=>{
 const {store,path}=setup(t);store.saveBatch([make(1)]);const b=store.previewAttendanceBatch('E');assert.throws(()=>store.activateAttendanceBatch(b.id),{status:409});
 const db=new DatabaseSync(path);db.prepare("UPDATE attendance_batches SET created_at='2026-01-01T00:00:00.000Z' WHERE id=?").run(b.id);db.close();assert.throws(()=>store.beginAttendanceBatch(b.id),{status:409});assert.equal(store.claimAttendance('live'),undefined);
});
test('new batch does not claim previous or overlapping batch successes as its own speed',t=>{
 const {store}=setup(t);store.saveBatch([make(1)]);const a=store.previewAttendanceBatch('E');store.beginAttendanceBatch(a.id);store.activateAttendanceBatch(a.id);
 const b=store.previewAttendanceBatch('E');store.beginAttendanceBatch(b.id);store.activateAttendanceBatch(b.id);
 const job=store.claimAttendance('live');store.finishAttendance(job,{status:'success',submissionAttempted:true,message:'verified',timings:{confirmed_ms:17}});
 assert.equal(store.attendanceBatch(a.id).performance.confirmed,1);assert.equal(store.attendanceBatch(b.id).performance.confirmed,0);
 const c=store.previewAttendanceBatch('E');assert.equal(c.performance.confirmed,0);assert.equal(c.items[0].status,'success');assert.equal(c.eligible,0);
});
test('batch confirmed timing percentiles use owned independently confirmed jobs only',t=>{
 const {store}=setup(t);for(let offset=0;offset<100;offset+=50)store.saveBatch(Array.from({length:50},(_,i)=>make(offset+i+1,String(offset+i+1))));
 const b=store.previewAttendanceBatch('E');store.beginAttendanceBatch(b.id);store.activateAttendanceBatch(b.id);
 for(let i=1;i<=100;i++){const job=store.claimAttendance('live');store.finishAttendance(job,{status:'success',submissionAttempted:true,message:'verified fixture',timings:{confirmed_ms:i*10}});}
 assert.deepEqual(store.attendanceBatch(b.id).performance,{confirmed:100,p50_ms:500,p95_ms:950,p99_ms:990});
});
