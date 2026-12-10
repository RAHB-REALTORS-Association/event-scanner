import {randomUUID} from 'node:crypto';
import {attendanceMode} from './attendance.js';
export const AUTOMATIC_INTERVAL_MS=300000;
const MAX_COLLECTION=5000;

export function automaticBatchMode(env=process.env) {
 const mode=env.AGENTBOOK_AUTO_BATCHES??'off';
 if(!['off','inspect','live'].includes(mode))throw Error('AGENTBOOK_AUTO_BATCHES must be off, inspect or live.');
 if(mode!=='off'&&attendanceMode(env)!==mode)throw Error('Automatic batch mode must match AgentBook mode.');
 if(mode==='live'&&env.AGENTBOOK_AUTO_CONFIRM_WRITES!=='yes')throw Error('Automatic writes require separate explicit opt-in.');
 return mode;
}
function configuration(env) {
 const mode=automaticBatchMode(env),batchSize=Number(env.AGENTBOOK_AUTO_BATCH_SIZE??100);
 if(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>5000)throw Error('Automatic batch size must be 1–5000.');
 const parseTime=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw Error('Automatic start times must be canonical UTC ISO timestamps.');
  return Date.parse(value);
 };
 const startAt=env.AGENTBOOK_AUTO_START_AT?parseTime(env.AGENTBOOK_AUTO_START_AT):0;
 let eventStarts={};
 try{eventStarts=JSON.parse(env.AGENTBOOK_AUTO_EVENT_STARTS??'{}');}catch{throw Error('Invalid automatic event start configuration.');}
 if(!eventStarts||typeof eventStarts!=='object'||Array.isArray(eventStarts))throw Error('Invalid automatic event start configuration.');
 const starts=new Map(Object.entries(eventStarts).map(([event,time])=>[event,parseTime(time)]));
 return {mode,batchSize,startAt,starts};
}
export function migrateAutomaticBatches(db) {
 db.exec(`CREATE TABLE IF NOT EXISTS attendance_automatic_state (
  id INTEGER PRIMARY KEY CHECK(id=1), mode TEXT NOT NULL CHECK(mode IN ('off','inspect','live')),
  next_due_at INTEGER, paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)), message TEXT NOT NULL DEFAULT ''
 ) STRICT;
 INSERT OR IGNORE INTO attendance_automatic_state(id,mode) VALUES(1,'off');
 CREATE TABLE IF NOT EXISTS attendance_automatic_receipts (
  event_id TEXT NOT NULL, ticket_id TEXT NOT NULL, scan_id TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK(mode IN ('inspect','live')), batch_id TEXT REFERENCES attendance_batches(id),
  PRIMARY KEY(event_id,ticket_id)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS automatic_receipts_pending ON attendance_automatic_receipts(mode,batch_id,event_id);
 PRAGMA user_version=6;`);
}
export function createAutomaticStore(db,allowedEvents,mode) {
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const automaticBatchState=()=>{
  const row=db.prepare('SELECT * FROM attendance_automatic_state WHERE id=1').get();
  return {mode:row.mode,paused:row.paused===1,nextRunAt:row.next_due_at===null?null:new Date(row.next_due_at).toISOString(),message:row.message,
   pendingReceipts:db.prepare(`SELECT COUNT(*) AS n FROM attendance_automatic_receipts r JOIN scans s ON s.id=r.scan_id AND s.outcome='accepted' WHERE r.mode=? AND r.batch_id IS NULL`).get(row.mode).n,
   pendingJobs:db.prepare("SELECT COUNT(*) AS n FROM attendance_jobs WHERE mode=? AND status IN ('queued','processing','paused','session_expired')").get(row.mode).n,
   waitingBatches:db.prepare("SELECT COUNT(*) AS n FROM attendance_batches WHERE actor='scheduler' AND mode=? AND status='preview' AND message=''").get(row.mode).n};
 };
 function configureAutomaticBatches(selected,now) {
  if(!['off',mode].includes(selected))throw Error('Automatic mode does not match the store.');
  db.prepare("UPDATE attendance_automatic_state SET mode=?,next_due_at=?,paused=0,message='' WHERE id=1 AND mode<>?").run(selected,selected==='off'?null:now+AUTOMATIC_INTERVAL_MS,selected);
 }
 // Intake stays active during login pause; only collection/activation stop.
 // Otherwise accepted scans arriving during recovery would lose automatic work.
 function enrollAutomatic(scan) {
  if(mode==='off'||!allowedEvents.has(scan.eventId)||!/^\d{1,24}$/.test(scan.ticketId))return;
  db.prepare(`INSERT INTO attendance_automatic_receipts(event_id,ticket_id,scan_id,mode)
   SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM attendance_automatic_state WHERE id=1 AND mode=?)
   AND NOT EXISTS(SELECT 1 FROM attendance_jobs WHERE event_id=? AND ticket_id=?)
   AND NOT EXISTS(SELECT 1 FROM attendance_batch_items WHERE event_id=? AND ticket_id=?)
   ON CONFLICT DO NOTHING`).run(scan.eventId,scan.ticketId,scan.id,mode,mode,scan.eventId,scan.ticketId,scan.eventId,scan.ticketId);
 }
 function collectAutomaticBatches(now,{batchSize,startAt,starts}) {
  return transaction(()=>{
   const state=db.prepare('SELECT * FROM attendance_automatic_state WHERE id=1').get();
   if(mode==='off'||state.mode!==mode||state.paused||state.next_due_at===null||now<state.next_due_at)return [];
   const ready=[...allowedEvents].filter(event=>now>=(starts.get(event)??startAt));
   db.prepare('UPDATE attendance_automatic_state SET next_due_at=? WHERE id=1').run(now+AUTOMATIC_INTERVAL_MS);
   if(!ready.length)return [];
   const rows=db.prepare(`SELECT r.* FROM attendance_automatic_receipts r JOIN scans s
    ON s.id=r.scan_id AND s.event_id=r.event_id AND s.ticket_id=r.ticket_id AND s.outcome='accepted'
    WHERE r.mode=? AND r.batch_id IS NULL AND r.event_id IN (${ready.map(()=>'?').join(',')})
    AND NOT EXISTS(SELECT 1 FROM attendance_jobs j WHERE j.event_id=r.event_id AND j.ticket_id=r.ticket_id)
    AND NOT EXISTS(SELECT 1 FROM attendance_batch_items i WHERE i.event_id=r.event_id AND i.ticket_id=r.ticket_id)
    ORDER BY s.rowid LIMIT ?`).all(mode,...ready,MAX_COLLECTION);
   const groups=new Map();for(const r of rows){if(!groups.has(r.event_id))groups.set(r.event_id,[]);groups.get(r.event_id).push(r);}
   const ids=[];
   for(const [event,records] of groups)for(let offset=0;offset<records.length;offset+=batchSize){
    const id=randomUUID();ids.push(id);
    db.prepare("INSERT INTO attendance_batches(id,event_id,mode,status,created_at,actor) VALUES(?,?,?,'preview',?,'scheduler')").run(id,event,mode,new Date(now).toISOString());
    for(const r of records.slice(offset,offset+batchSize)){
     db.prepare('INSERT INTO attendance_batch_items(batch_id,scan_id,event_id,ticket_id,eligible) VALUES(?,?,?,?,1)').run(id,r.scan_id,event,r.ticket_id);
     db.prepare('UPDATE attendance_automatic_receipts SET batch_id=? WHERE event_id=? AND ticket_id=? AND batch_id IS NULL').run(id,event,r.ticket_id);
    }
   }
   return ids;
  });
 }
 function nextAutomaticBatch(now,{startAt,starts}) {
  const state=automaticBatchState();if(state.paused||state.mode!==mode||mode==='off')return;
  const rows=db.prepare("SELECT id,event_id FROM attendance_batches WHERE actor='scheduler' AND mode=? AND status='preview' AND message='' ORDER BY created_at,rowid").all(mode);
  for(const row of rows) {
   if(!allowedEvents.has(row.event_id)||now<(starts.get(row.event_id)??startAt))continue;
   const missing=db.prepare(`SELECT 1 FROM attendance_batch_items i LEFT JOIN scans s ON s.id=i.scan_id AND s.event_id=i.event_id AND s.ticket_id=i.ticket_id AND s.outcome='accepted' WHERE i.batch_id=? AND s.id IS NULL LIMIT 1`).get(row.id);
   if(missing){db.prepare("UPDATE attendance_batches SET status='interrupted',message='Capture log changed; automatic snapshot will not replay' WHERE id=? AND status='preview'").run(row.id);continue;}
   return row.id;
  }
 }
 function pauseAutomaticBatches(){db.prepare("UPDATE attendance_automatic_state SET paused=1,message='Automatic batches paused; verify login and review held batches before rearming.' WHERE id=1").run();}
 return {enrollAutomatic,api:{configureAutomaticBatches,automaticBatchState,collectAutomaticBatches,nextAutomaticBatch,pauseAutomaticBatches}};
}
export function createAutomaticBatches(scans,admin,attendance,{env=process.env,clock=Date.now}={}) {
 const config=configuration(env);let busy=false;
 scans.configureAutomaticBatches(config.mode,clock());
 async function tick(){
  if(config.mode==='off'||busy)return;busy=true;
  try{
   // Slow tickets must not block collection; immutable snapshots queue durably.
   scans.collectAutomaticBatches(clock(),config);
   if(admin.state().busy||attendance.state().busy||scans.automaticBatchState().pendingJobs>0)return;
   const id=scans.nextAutomaticBatch(clock(),config);
   if(id&&!(await admin.startScheduled(id)))scans.pauseAutomaticBatches();
  }catch{scans.pauseAutomaticBatches();}finally{busy=false;}
 }
 return {tick,state:()=>({...scans.automaticBatchState(),enabled:config.mode!=='off',intervalMs:AUTOMATIC_INTERVAL_MS,batchSize:config.batchSize,busy,startAt:config.startAt?new Date(config.startAt).toISOString():null,eventStartTimes:Object.fromEntries([...config.starts].map(([event,time])=>[event,new Date(time).toISOString()]))})};
}
