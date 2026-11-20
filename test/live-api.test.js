import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,chmodSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('local API runs one opted-in live add-on job with a synthetic adapter',{timeout:10000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-api-fixture-'));const executable=join(dir,'fake-python');const calls=join(dir,'calls');
 writeFileSync(executable,`#!/usr/bin/env node
const fs=require('node:fs');if(process.env.AGENTBOOK_MODE!=='live'||process.env.AGENTBOOK_CONFIRM_WRITES!=='yes'||process.env.AGENTBOOK_ALLOWED_EVENTS!=='E')process.exit(2);fs.appendFileSync(${JSON.stringify(calls)},'fixture\\n');console.log(JSON.stringify({status:'success',persistedVerified:true,submissionAttempted:true,timings:{verification_ms:5,total_ms:10}}));`);
 chmodSync(executable,0o755);writeFileSync(join(dir,'state.json'),'{}');
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',DATA_DIR:dir,OPERATOR_PIN:'013729',ADMIN_PIN:'94602817',EVENT_IDS:'E',AGENTBOOK_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes',AGENTBOOK_STORAGE_STATE:join(dir,'state.json'),AGENTBOOK_PYTHON:executable},stdio:['ignore','pipe','ignore']});
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill();await exit;}rmSync(dir,{recursive:true,force:true});});
 const [output]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('fixture server failed startup');})]);
 const base=output.toString().trim().split(' ').at(-1);
 const request=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(3000)});
 const login=await request('/api/session/operator',{pin:'013729'});const cookie=login.headers.get('set-cookie').split(';')[0];assert.equal((await login.json()).attendanceMode,'live');
 const scan={id:'1'.repeat(32),stationId:'a'.repeat(32),eventId:'E',ticketId:'001',scannedAt:new Date().toISOString(),qrUrl:'https://agentbook.com/app/events/E?mark_present=001'};
 await request('/api/scans',{scans:[scan]},cookie);
 await request('/api/scans',{scans:[{...scan,id:'2'.repeat(32)}]},cookie);
 let result;
 for(let i=0;i<80;i++) {result=await request('/api/attendance/status',{ids:[scan.id]},cookie).then(r=>r.json());if(result.results[0]?.status==='success')break;await new Promise(r=>setTimeout(r,30));}
 assert.equal(result.writesEnabled,true);assert.equal(result.results[0].status,'success');
 assert.ok(Number.isFinite(result.results[0].timings.confirmed_ms));
 assert.equal(readFileSync(calls,'utf8'),'fixture\n');
});
