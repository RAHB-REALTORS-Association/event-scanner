import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,chmodSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

for(const ticketCount of [1,2])test(`admin API authorizes ${ticketCount} historical tickets while operator capture cannot write`,{timeout:10000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'live-api-fixture-'));const executable=join(dir,'fake-python');const calls=join(dir,'calls');
 writeFileSync(executable,`#!/usr/bin/env node
const fs=require('node:fs');if(process.argv.includes('agentbook.probe')){console.log(JSON.stringify({status:'session_ready'}));process.exit(0);}if(process.env.AGENTBOOK_MODE!=='live'||process.env.AGENTBOOK_CONFIRM_WRITES!=='yes'||process.env.AGENTBOOK_ALLOWED_EVENTS!=='E')process.exit(2);require('node:readline').createInterface({input:process.stdin}).on('line',line=>{const request=JSON.parse(line);fs.appendFileSync(${JSON.stringify(calls)},'fixture\\n');console.log(JSON.stringify({id:request.id,status:'success',persistedVerified:true,submissionAttempted:true,timings:{verification_ms:5,total_ms:10}}));});`);
 chmodSync(executable,0o755);writeFileSync(join(dir,'state.json'),'{}');
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',DATA_DIR:dir,OPERATOR_PIN:'013729',ADMIN_PIN:'94602817',EVENT_IDS:'E',AGENTBOOK_MODE:'live',AGENTBOOK_CONFIRM_WRITES:'yes',AGENTBOOK_STORAGE_STATE:join(dir,'state.json'),AGENTBOOK_PYTHON:executable},stdio:['ignore','pipe','ignore']});
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill();await exit;}rmSync(dir,{recursive:true,force:true});});
 const [output]=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('fixture server failed startup');})]);
 const base=output.toString().trim().split(' ').at(-1);
 const request=(path,body,cookie)=>fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(3000)});
 const login=await request('/api/session/operator',{pin:'013729'});const cookie=login.headers.get('set-cookie').split(';')[0];assert.equal((await login.json()).attendanceMode,undefined);
 const scan={id:'1'.repeat(32),stationId:'a'.repeat(32),eventId:'E',ticketId:'001',scannedAt:'2026-01-01T00:00:00.000Z'};
 await request('/api/scans',{scans:[scan]},cookie);
 await request('/api/scans',{scans:[{...scan,id:'2'.repeat(32)}]},cookie);
 if(ticketCount===2)await request('/api/scans',{scans:[{...scan,id:'3'.repeat(32),ticketId:'002'}]},cookie);
 const adminLogin=await request('/api/session/admin',{pin:'94602817'});const adminCookie=adminLogin.headers.get('set-cookie').split(';')[0];
 for(const path of ['/api/admin/agentbook','/api/admin/agentbook/batches'])assert.equal((await request(path,undefined,cookie)).status,401);
 assert.equal((await request('/api/admin/agentbook/preview',{eventId:'E'},cookie)).status,401);
 assert.equal((await request('/api/admin/agentbook/connect',{},cookie)).status,401);
 const batch=await request('/api/admin/agentbook/preview',{eventId:'E',mode:'live'},adminCookie).then(r=>r.json());assert.equal(batch.total,ticketCount);
 assert.equal((await request('/api/admin/agentbook/batches/'+batch.id+'/start',{confirmation:'MARK PRESENT'},cookie)).status,401);
 assert.equal((await request('/api/admin/agentbook/batches/'+batch.id+'/start',{},adminCookie)).status,400);
 assert.equal((await request('/api/admin/agentbook/preview',{eventId:'BAD'},adminCookie)).status,400);
 await new Promise(r=>setTimeout(r,1100));assert.throws(()=>readFileSync(calls));
 assert.equal((await request('/api/admin/agentbook/batches/'+batch.id+'/start',{confirmation:'MARK PRESENT'},adminCookie)).status,202);
 let result;
 for(let i=0;i<100;i++) {result=await request('/api/admin/agentbook/batches/'+batch.id,undefined,adminCookie).then(r=>r.json());if(result.status==='completed')break;await new Promise(r=>setTimeout(r,30));}
 assert.ok(result.items.every(item=>item.status==='success'));assert.equal(result.items.length,ticketCount);assert.equal(result.status,'completed');
 assert.ok(Number.isFinite(result.items[0].timings.confirmed_ms));assert.equal(result.performance.confirmed,ticketCount);
 t.diagnostic('Synthetic batch queue-to-confirmed: '+result.items[0].timings.confirmed_ms+' ms. This is not a vendor attendance measurement.');
 assert.equal(readFileSync(calls,'utf8'),'fixture\n'.repeat(ticketCount));
});
