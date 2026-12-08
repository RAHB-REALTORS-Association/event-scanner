import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openScans } from '../scans.js';
import { createAttendance, attendanceMode, runInspection } from '../attendance.js';

const record=(id,ticketId='0001')=>({id:id.repeat(32),eventId:'E',ticketId,stationId:'a'.repeat(32),scannedAt:'2026-11-20T16:00:00.000Z'});
function setup(t,mode='inspect',runner=async()=>({status:'inspected',message:'Exact modal; NOT submitted',timings:{total_ms:10}})) {
 const dir=mkdtempSync(join(tmpdir(),'attendance-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const scans=openScans(join(dir,'scans.sqlite'),new Set(['E']),mode);
 const worker=createAttendance(scans,{mode,runner});
 return {scans,worker};
}
test('live mode is rejected even with legacy write opt-in',()=>{
 assert.throws(()=>attendanceMode({AGENTBOOK_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes'}),/disabled/);
 assert.equal(attendanceMode({}),'off');
});
test('one canonical inspection across duplicate scans and request replays',async t=>{
 let calls=0;const {scans,worker}=setup(t,'inspect',async()=>{calls++;return {status:'already_present',persistedVerified:true,message:'Independently verified present',timings:{verification_ms:8}}});
 scans.saveBatch([record('1'),record('2')]);scans.saveBatch([record('1')]);
 await worker.tick();await worker.tick();
 assert.equal(calls,1);
 const results=scans.attendanceStatus(['1'.repeat(32),'2'.repeat(32)]);
 assert.equal(results[0].status,'already_present');assert.equal(results[1].status,'already_present');
});
test('capture-only mode never invokes AgentBook',async t=>{
 let calls=0;const {scans,worker}=setup(t,'off',async()=>{calls++;});
 scans.saveBatch([record('1')]);await worker.tick();assert.equal(calls,0);
 assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'off');
});
test('session expiry durably pauses inspection jobs',async t=>{
 const {scans,worker}=setup(t,'inspect',async()=>({status:'session_expired',message:'AgentBook session expired — login required'}));
 scans.saveBatch([record('1'),record('2','0002')]);await worker.tick();
 assert.equal(scans.attendanceStatus(['2'.repeat(32)])[0].status,'paused');
 scans.saveBatch([record('3','0003')]);assert.equal(scans.attendanceStatus(['3'.repeat(32)])[0].status,'paused');
});
test('crashes become review and are never automatically replayed',async t=>{
 let calls=0;const {scans,worker}=setup(t,'inspect',async()=>{calls++;throw Error('private ticket URL');});
 scans.saveBatch([record('1')]);await worker.tick();await worker.tick();
 assert.equal(calls,1);const [result]=scans.attendanceStatus(['1'.repeat(32)]);
 assert.equal(result.status,'review');assert.ok(!result.message.includes('private'));
});
test('invalid and legacy nonnumeric tickets never reach the adapter',async t=>{
 let calls=0;const {scans,worker}=setup(t,'inspect',async()=>{calls++;});
 scans.saveBatch([record('1','alpha')]);await worker.tick();assert.equal(calls,0);
 assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'unsupported');
});

test('migration from v1 preserves receipts and never enqueues historical scans',t=>{
 const dir=mkdtempSync(join(tmpdir(),'attendance-migration-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'scans.sqlite');const db=new DatabaseSync(path);
 db.exec(`CREATE TABLE scans(id TEXT PRIMARY KEY NOT NULL,event_id TEXT,ticket_id TEXT NOT NULL,station_id TEXT NOT NULL,scanned_at TEXT NOT NULL,received_at TEXT NOT NULL,outcome TEXT NOT NULL DEFAULT 'accepted') STRICT;
 CREATE UNIQUE INDEX scans_accepted_ticket ON scans(event_id,ticket_id) WHERE outcome='accepted'; PRAGMA user_version=1;`);
 const old=record('1');db.prepare('INSERT INTO scans VALUES(?,?,?,?,?,?,?)').run(old.id,old.eventId,old.ticketId,old.stationId,old.scannedAt,old.scannedAt,'accepted');db.close();
 const scans=openScans(path,new Set(['E']),'inspect');
 assert.equal(scans.page().entries.length,1);assert.equal(scans.claimAttendance(),undefined);
 assert.equal(scans.attendanceStatus([old.id])[0].status,'off');
 const check=new DatabaseSync(path);assert.equal(check.prepare('PRAGMA user_version').get().user_version,5);check.close();
});
test('interrupted processing becomes review without replay',async t=>{
 let calls=0;const {scans}=setup(t);scans.saveBatch([record('1')]);assert.ok(scans.claimAttendance());
 const worker=createAttendance(scans,{mode:'inspect',runner:async()=>{calls++;}});
 await worker.tick();assert.equal(calls,0);assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'review');
});
test('inspection cannot manufacture a new confirmed check-in',async t=>{
 const {scans,worker}=setup(t,'inspect',async()=>({status:'success',message:'unsafe',timings:{token:'private',total_ms:12}}));
 scans.saveBatch([record('1')]);await worker.tick();const [result]=scans.attendanceStatus(['1'.repeat(32)]);
 assert.equal(result.status,'review');assert.equal(result.timings.token,undefined);
});

test('verified session recovery resumes only paused inspections, never review jobs',async t=>{
 const {scans}=setup(t);scans.saveBatch([record('1'),record('2','0002')]);
 let job=scans.claimAttendance();scans.finishAttendance(job,{status:'review',message:'uncertain',timings:{}});
 job=scans.claimAttendance();scans.finishAttendance(job,{status:'session_expired',message:'expired',timings:{}});
 scans.saveBatch([record('3','0003')]);
 const failed=createAttendance(scans,{mode:'inspect',probe:async()=>({status:'review'})});
 await failed.resume();assert.equal(scans.attendanceStatus(['3'.repeat(32)])[0].status,'paused');
 const verified=createAttendance(scans,{mode:'inspect',probe:async()=>({status:'session_ready'})});
 await verified.resume();assert.equal(scans.attendanceStatus(['3'.repeat(32)])[0].status,'queued');
 assert.equal(scans.attendanceStatus(['1'.repeat(32)])[0].status,'review');
});

test('subprocess deadline kills its descendant process group before returning',{skip:process.platform==='win32',timeout:5000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'adapter-process-'));const pidfile=join(dir,'child.pid');const executable=join(dir,'fake-python');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(executable,`#!/usr/bin/env node
const {spawn}=require('node:child_process');const {writeFileSync}=require('node:fs');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});writeFileSync(${JSON.stringify(pidfile)},String(c.pid));setInterval(()=>{},1000);`);
 chmodSync(executable,0o755);
 const result=await runInspection({eventId:'E',ticketId:'0001'},{...process.env,AGENTBOOK_PYTHON:executable},{timeoutMs:700});
 assert.equal(result.status,'review');const pid=Number(readFileSync(pidfile,'utf8'));
 const alive=()=>{try{process.kill(pid,0);return true;}catch{return false;}};
 for(let i=0;i<20&&alive();i++)await new Promise(resolve=>setTimeout(resolve,25));
 if(alive()){try{process.kill(pid,'SIGKILL');}catch{}assert.fail('adapter descendant survived timeout');}
});

test('bridge does not give operator or admin PINs to the Python process',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'adapter-env-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const executable=join(dir,'fake-python');
 writeFileSync(executable,"#!/usr/bin/env node\nconsole.log(JSON.stringify({status:'inspected',hasPin:Boolean(process.env.OPERATOR_PIN||process.env.ADMIN_PIN),mode:process.env.CHECKIN_MODE,writes:process.env.AGENTBOOK_CONFIRM_WRITES}));");chmodSync(executable,0o755);
 const result=await runInspection({eventId:'E',ticketId:'0001'},{...process.env,AGENTBOOK_PYTHON:executable,OPERATOR_PIN:'synthetic',ADMIN_PIN:'synthetic',CHECKIN_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes'});
 assert.equal(result.hasPin,false);assert.equal(result.mode,'inspect');assert.equal(result.writes,'no');
});

for (const history of ['main','integration']) test(`schema v2 ${history} history upgrades without losing safety state`,t=>{
 const dir=mkdtempSync(join(tmpdir(),'merge-schema-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'scans.sqlite');
 const prior=openScans(path,new Set(['E']),'inspect');const old=record('1');prior.saveBatch([old]);
 if(history==='main')prior.clear(old.id);
 else {const job=prior.claimAttendance();prior.finishAttendance(job,{status:'review',message:'uncertain',timings:{}});}
 const db=new DatabaseSync(path);db.exec(`DROP TABLE attendance_batch_items;DROP TABLE attendance_batches;DROP TABLE ${history==='main'?'attendance_jobs':'cleared_scan_ids'}; PRAGMA user_version=2;`);db.close();
 const merged=openScans(path,new Set(['E']),'inspect');
 if(history==='main')assert.equal(merged.saveBatch([old])[0].outcome,'cleared');
 else {assert.equal(merged.attendanceStatus([old.id])[0].status,'review');assert.equal(merged.claimAttendance(),undefined);}
 const check=new DatabaseSync(path);assert.equal(check.prepare('PRAGMA user_version').get().user_version,5);
 assert.equal(check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('attendance_jobs','cleared_scan_ids')").get().n,2);check.close();
});
test('clearing capture cannot replay retained attendance jobs',async t=>{
 let calls=0;const {scans,worker}=setup(t,'inspect',async()=>{calls++;});const old=record('1');scans.saveBatch([old]);
 scans.clear(old.id);await worker.tick();assert.equal(calls,0);
 assert.equal(scans.saveBatch([old])[0].outcome,'cleared');
 const fresh=record('2');scans.saveBatch([fresh]);await worker.tick();assert.equal(calls,0);
 assert.equal(scans.attendanceStatus([fresh.id])[0].status,'review');
});
test('password secrets are passed only to login, never probes or ticket adapters',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'adapter-password-env-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const executable=join(dir,'fake-python');
 writeFileSync(executable,"#!/usr/bin/env node\nconsole.log(JSON.stringify({status:'inspected',hasCredentials:Boolean(process.env.AGENTBOOK_USERNAME||process.env.AGENTBOOK_PASSWORD),writes:process.env.AGENTBOOK_CONFIRM_WRITES}));");chmodSync(executable,0o755);
 const env={...process.env,AGENTBOOK_PYTHON:executable,AGENTBOOK_USERNAME:'synthetic-user',AGENTBOOK_PASSWORD:'synthetic-secret'};
 const {runPasswordLogin,runSessionProbe}=await import('../attendance.js');
 assert.equal((await runInspection({eventId:'E',ticketId:'001'},env)).hasCredentials,false);
 assert.equal((await runSessionProbe(env)).hasCredentials,false);
 const result=await runPasswordLogin(env);assert.equal(result.hasCredentials,true);assert.equal(result.writes,'no');
});
