import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openScans} from '../scans.js';
import {createAttendance} from '../attendance.js';
import {createBatchAdmin} from '../batch-admin.js';
const scan={id:'1'.repeat(32),stationId:'a'.repeat(32),eventId:'E',ticketId:'001',scannedAt:'2026-01-01T00:00:00.000Z'};
function setup(t,mode='live') {const dir=mkdtempSync(join(tmpdir(),'batch-admin-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const store=openScans(join(dir,'db'),new Set(['E']),mode,{adminOnly:true});const worker=createAttendance(store,{mode,runner:async()=>({status:'success',persistedVerified:true,submissionAttempted:true})});store.saveBatch([scan]);return {store,worker};}
async function idle(admin) {for(let i=0;i<200&&admin.state().busy;i++)await new Promise(r=>setTimeout(r,2));assert.equal(admin.state().busy,false);}
test('batch start requires typed live confirmation and a fresh verified session',async t=>{
 const {store,worker}=setup(t);let probes=0;const admin=createBatchAdmin(store,worker,{mode:'live',probe:async()=>{probes++;return {status:'session_ready'};}});const b=store.previewAttendanceBatch('E');
 assert.throws(()=>admin.start(b.id,'wrong'),{status:400});assert.equal(probes,0);assert.equal(store.claimAttendance('live'),undefined);
 admin.start(b.id,'MARK PRESENT');await idle(admin);assert.equal(probes,1);await worker.tick();assert.equal(store.attendanceBatch(b.id).items[0].status,'success');assert.equal(store.attendanceBatch(b.id).performance.confirmed,1);
 assert.throws(()=>admin.start(b.id,'MARK PRESENT'),{status:409});
});
test('failed preflight never queues a write and reports login requirement',async t=>{
 const {store,worker}=setup(t);const admin=createBatchAdmin(store,worker,{mode:'live',probe:async()=>({status:'session_expired'}),env:{}});const b=store.previewAttendanceBatch('E');admin.start(b.id,'MARK PRESENT');await idle(admin);assert.equal(store.claimAttendance('live'),undefined);assert.equal(admin.state().session,'login_required');assert.equal(store.attendanceBatch(b.id).status,'preview');
});
test('configured password login is attempted once, followed by fresh probe; credentials remain private',async t=>{
 const {store,worker}=setup(t);let probes=0,logins=0;const admin=createBatchAdmin(store,worker,{mode:'live',env:{AGENTBOOK_USERNAME:'private-user',AGENTBOOK_PASSWORD:'private-secret',AGENTBOOK_STORAGE_STATE:'private-state'},probe:async()=>({status:++probes===1?'session_expired':'session_ready'}),login:async()=>{logins++;return {status:'session_ready'};}});
 admin.connect();await idle(admin);assert.equal(logins,1);assert.equal(probes,2);assert.equal(admin.state().session,'ready');assert.ok(!JSON.stringify(admin.state()).includes('private-'));
});
test('off allows previews but cannot connect or submit; inspect cannot become live',t=>{
 const {store,worker}=setup(t,'off');const admin=createBatchAdmin(store,worker,{mode:'off'});const b=store.previewAttendanceBatch('E');assert.throws(()=>admin.start(b.id,'MARK PRESENT'),{status:409});assert.throws(()=>admin.connect(),{status:409});
});
test('failed password login is not automatically retried on later start attempts',async t=>{
 const {store,worker}=setup(t);let logins=0;const admin=createBatchAdmin(store,worker,{mode:'live',env:{AGENTBOOK_USERNAME:'u',AGENTBOOK_PASSWORD:'p',AGENTBOOK_STORAGE_STATE:'s'},probe:async()=>({status:'session_expired'}),login:async()=>{logins++;return {status:'login_required'};}});
 admin.connect();await idle(admin);admin.connect();await idle(admin);assert.equal(logins,1);assert.equal(admin.state().session,'login_required');
});
