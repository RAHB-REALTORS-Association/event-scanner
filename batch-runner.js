import {randomBytes} from 'node:crypto';
import {attendanceMode,spawnAdapter,terminateAdapter} from './attendance.js';
const unavailable=()=>({status:'review',timings:{}});

export function createBatchRunner(env=process.env,{timeoutMs=150000,idleMs=10000}={}) {
  let running=false,stopping=false;
  let child,scope,pending,buffer='',idle,closeTimer,closing=Promise.resolve(),finishClose;
  function stop(result=unavailable(),graceful=false) {
    clearTimeout(idle);
    if(!child)return closing;
    if(stopping)return closing;
    stopping=true;
    if(pending&&!pending.stopResult)pending.stopResult=result;
    if(graceful){child.stdin.end();closeTimer=setTimeout(()=>{if(child)terminateAdapter(child);},5000);closeTimer.unref?.();}
    else terminateAdapter(child);
    return closing;
  }
  function launch(job,key) {
    buffer='';scope=key;stopping=false;closing=new Promise(resolve=>{finishClose=resolve;});
    const current=spawnAdapter('agentbook.batch',env,job.mode,job.eventId);child=current;
    current.stdin.on('error',()=>{void stop();});
    current.once('error',()=>{void stop();});
    current.stdout.on('data',chunk=>{
      if(child!==current)return;
      buffer+=chunk;
      if(buffer.length>65536){void stop();return;}
      while(buffer.includes('\n')) {
        const edge=buffer.indexOf('\n'),line=buffer.slice(0,edge);buffer=buffer.slice(edge+1);
        let value;try{value=JSON.parse(line);}catch{void stop();return;}
        if(!pending||pending.stopResult||value?.id!==pending.id){void stop();return;}
        if(['review','session_expired','failed'].includes(value.status)){void stop(value,true);return;}
        const active=pending;pending=undefined;clearTimeout(active.timer);active.resolve(value);
        idle=setTimeout(()=>{void stop(unavailable(),true);},idleMs);idle.unref?.();
      }
    });
    current.once('close',()=>{
      terminateAdapter(current);clearTimeout(idle);clearTimeout(closeTimer);
      if(child===current){child=undefined;scope=undefined;buffer='';}
      if(pending){const active=pending;pending=undefined;clearTimeout(active.timer);active.resolve(active.stopResult??unavailable());}
      finishClose?.();
    });
  }
  async function run(job) {
    if(running)return unavailable();
    running=true;
    try {
    if(!job||!['inspect','live'].includes(job.mode)||typeof job.batchId!=='string'||!job.batchId||
       !/^[A-Za-z0-9_-]{1,128}$/.test(job.eventId??'')||!/^\d{1,24}$/.test(job.ticketId??''))return unavailable();
    if(!(env.EVENT_IDS??'').split(',').map(v=>v.trim()).includes(job.eventId))return unavailable();
    if(job.mode==='live'){try{if(attendanceMode(env)!=='live')return unavailable();}catch{return unavailable();}}
    const key=JSON.stringify([job.batchId,job.eventId,job.mode]);
    if(child&&(scope!==key||stopping))await stop(unavailable(),true);
    if(!child)await closing;
    if(!child)launch(job,key);
    clearTimeout(idle);
    return await new Promise(resolve=>{
      const id=randomBytes(16).toString('hex');
      pending={id,resolve,timer:setTimeout(()=>{void stop();},timeoutMs)};
      child.stdin.write(JSON.stringify({id,eventId:job.eventId,ticketId:job.ticketId})+'\n',error=>{if(error)void stop();});
    });
    } finally {running=false;}
  }
  run.close=()=>stop(unavailable(),true);
  return run;
}
