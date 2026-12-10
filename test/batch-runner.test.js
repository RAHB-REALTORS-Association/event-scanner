import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,chmodSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBatchRunner} from '../batch-runner.js';
const job=(ticketId='001',batchId='batch-a')=>({eventId:'E',ticketId,mode:'inspect',batchId});
function fixture(t,body,options={}) {
 const dir=mkdtempSync(join(tmpdir(),'batch-child-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const executable=join(dir,'python');
 writeFileSync(executable,'#!/usr/bin/env node\n'+(typeof body==='function'?body(dir):body));chmodSync(executable,0o755);
 const runner=createBatchRunner({...process.env,AGENTBOOK_PYTHON:executable,EVENT_IDS:'E',AGENTBOOK_MODE:'inspect',AGENTBOOK_USERNAME:'private-user',AGENTBOOK_PASSWORD:'private-password',ADMIN_PIN:'private-admin'},options);
 t.after(()=>runner.close());return {dir,runner};
}
const echo=`const readline=require('node:readline');readline.createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,status:'inspected',pid:process.pid,hasSecret:Boolean(process.env.AGENTBOOK_PASSWORD||process.env.AGENTBOOK_USERNAME||process.env.ADMIN_PIN),event:process.env.AGENTBOOK_BATCH_EVENT,mode:process.env.AGENTBOOK_MODE}));});`;
test('same batch/event/mode reuses serial child without login or PIN secrets',async t=>{
 const {runner}=fixture(t,echo);const a=await runner(job());const b=await runner(job('002'));assert.equal(a.status,'inspected');assert.equal(a.pid,b.pid);assert.equal(a.hasSecret,false);assert.equal(a.event,'E');assert.equal(a.mode,'inspect');
});
test('new batch scope closes old child before reusing a browser',async t=>{
 const {runner}=fixture(t,echo);const a=await runner(job());const b=await runner(job('002','batch-b'));assert.notEqual(a.pid,b.pid);
});
test('cross-request reply is rejected rather than attributed to the current ticket',async t=>{
 const {runner}=fixture(t,`process.stdin.once('data',()=>console.log(JSON.stringify({id:'wrong',status:'success',persistedVerified:true})));`);assert.equal((await runner(job())).status,'review');
});
test('timeout is uncertain and never automatically resends the ticket',async t=>{
 const {runner,dir}=fixture(t,dir=>`const fs=require('node:fs'),readline=require('node:readline');readline.createInterface({input:process.stdin}).on('line',()=>fs.appendFileSync(${JSON.stringify(join(dir,'calls'))},'called\\n'));setInterval(()=>{},1000);`,{timeoutMs:500});
 const result=await runner(job());assert.equal(result.status,'review');assert.equal(readFileSync(join(dir,'calls'),'utf8'),'called\n');
});
test('unconfigured live mode fails closed before spawning',async t=>{
 const {runner}=fixture(t,echo);assert.equal((await runner({...job(),mode:'live'})).status,'review');
});
test('concurrent admission cannot overwrite another pending ticket',{timeout:3000},async t=>{
 const {runner}=fixture(t,echo);const [a,b]=await Promise.all([runner(job()),runner(job('002'))]);assert.equal(a.status,'inspected');assert.equal(b.status,'review');
});
test('a timed-out batch child loses its descendant process group before returning',{skip:process.platform==='win32',timeout:5000},async t=>{
 const {runner,dir}=fixture(t,dir=>`const {spawn}=require('node:child_process'),fs=require('node:fs');const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});fs.writeFileSync(${JSON.stringify(join(dir,'pid'))},String(child.pid));process.stdin.resume();setInterval(()=>{},1000);`,{timeoutMs:700});
 assert.equal((await runner(job())).status,'review');const pid=Number(readFileSync(join(dir,'pid'),'utf8'));const alive=()=>{try{process.kill(pid,0);return true;}catch{return false;}};
 for(let i=0;i<20&&alive();i++)await new Promise(r=>setTimeout(r,25));assert.equal(alive(),false);
});
test('review closes the session before a different ticket can start',async t=>{
 const {runner}=fixture(t,`require('node:readline').createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,status:r.ticketId==='001'?'review':'inspected',pid:process.pid,submissionAttempted:false}));});`);
 const a=await runner(job());const b=await runner(job('002'));assert.equal(a.status,'review');assert.equal(b.status,'inspected');assert.notEqual(a.pid,b.pid);
});
test('oversized protocol output is uncertain and stops the adapter',async t=>{
 const {runner}=fixture(t,`process.stdin.once('data',()=>process.stdout.write('x'.repeat(70000)));setInterval(()=>{},1000);`,{timeoutMs:1000});assert.equal((await runner(job())).status,'review');
});
test('normal batch closure lets Python release its browser before forced termination',async t=>{
 const {runner,dir}=fixture(t,dir=>`const fs=require('node:fs');require('node:readline').createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,status:'inspected'}));});process.stdin.on('end',()=>fs.writeFileSync(${JSON.stringify(join(dir,'closed'))},'closed'));`);
 await runner(job());await runner.close();assert.equal(readFileSync(join(dir,'closed'),'utf8'),'closed');
});
