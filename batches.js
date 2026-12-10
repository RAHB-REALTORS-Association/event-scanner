import { randomUUID } from 'node:crypto';
import { RequestError } from './http.js';

const MAX_TICKETS = 5000;
const PREVIEW_TTL = 10 * 60 * 1000;
export function migrateBatches(db) {
  db.exec(`CREATE TABLE attendance_batches (
    id TEXT PRIMARY KEY NOT NULL, event_id TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('off','inspect','live')),
    status TEXT NOT NULL CHECK(status IN ('preview','checking','running','completed','interrupted')),
    created_at TEXT NOT NULL, started_at TEXT, completed_at TEXT,
    actor TEXT NOT NULL DEFAULT 'admin', message TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE TABLE attendance_batch_items (
    batch_id TEXT NOT NULL REFERENCES attendance_batches(id), scan_id TEXT NOT NULL,
    event_id TEXT NOT NULL, ticket_id TEXT NOT NULL, eligible INTEGER NOT NULL CHECK(eligible IN (0,1)),
    owns_job INTEGER NOT NULL DEFAULT 0 CHECK(owns_job IN (0,1)),
    PRIMARY KEY(batch_id,event_id,ticket_id)
  ) STRICT;
  CREATE INDEX attendance_batch_job ON attendance_batch_items(event_id,ticket_id,batch_id);
  PRAGMA user_version=5;`);
}

export function createBatchStore(db, allowedEvents, mode) {
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); db.exec('COMMIT'); return result; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  function batchRow(id) {
    if (typeof id!=='string' || !/^[a-f0-9-]{36}$/.test(id)) throw new RequestError(400,'Invalid attendance batch.');
    const row=db.prepare('SELECT * FROM attendance_batches WHERE id=?').get(id);
    if (!row) throw new RequestError(404,'Attendance batch not found.');
    return row;
  }
  function authorized(row) {
    if (!allowedEvents.has(row.event_id) || row.mode!==mode) throw new RequestError(409,'Event authorization or AgentBook mode changed. Create a new preview.');
  }
  function items(row) {
    return db.prepare(`SELECT i.scan_id AS scanId,i.ticket_id AS ticketId,i.eligible,i.owns_job AS ownsJob,
      CASE WHEN i.eligible=0 THEN 'unsupported' WHEN j.eligibility_rejected=1 AND j.attempted=0 THEN 'ready' ELSE COALESCE(j.status,'ready') END AS status,
      j.message,j.timings,j.completed_at AS completedAt
      FROM attendance_batch_items i LEFT JOIN attendance_jobs j
        ON j.event_id=i.event_id AND j.ticket_id=i.ticket_id AND j.mode=?
      WHERE i.batch_id=? ORDER BY i.ticket_id`).all(row.mode,row.id).map(item=>({...item,timings:JSON.parse(item.timings??'{}')}));
  }
  function attendanceBatch(id) {
    let row=batchRow(id);
    const all=items(row);
    const counts={};for(const item of all)counts[item.status]=(counts[item.status]??0)+1;
    const pending=all.some(item=>['queued','processing','paused','session_expired'].includes(item.status));
    if(row.status==='running'&&!pending) {
      db.prepare("UPDATE attendance_batches SET status='completed',completed_at=? WHERE id=? AND status='running'").run(new Date().toISOString(),id);
      row=batchRow(id);
    }
    const confirmed=all.filter(item=>item.ownsJob===1&&item.status==='success'&&Number.isFinite(item.timings.confirmed_ms)).map(item=>item.timings.confirmed_ms).sort((a,b)=>a-b);
    const percentile=p=>confirmed.length?confirmed[Math.ceil(confirmed.length*p)-1]:null;
    return {id:row.id,actor:row.actor,eventId:row.event_id,mode:row.mode,status:row.status,message:row.message,
      createdAt:row.created_at,startedAt:row.started_at,completedAt:row.completed_at,
      total:all.length,eligible:all.filter(item=>item.eligible&&(item.status==='ready')).length,
      counts,performance:{confirmed:confirmed.length,p50_ms:percentile(.5),p95_ms:percentile(.95),p99_ms:percentile(.99)},
      items:all.slice(0,200),truncated:all.length>200};
  }
  function previewAttendanceBatch(eventId) {
    if(typeof eventId!=='string'||!allowedEvents.has(eventId))throw new RequestError(400,'Select an authorized event.');
    return transaction(()=>{
      const rows=db.prepare("SELECT id,event_id,ticket_id FROM scans WHERE outcome='accepted' AND event_id=? ORDER BY rowid LIMIT ?").all(eventId,MAX_TICKETS+1);
      if(rows.length>MAX_TICKETS)throw new RequestError(400,'This event exceeds the 5000-ticket batch limit. Contact the administrator.');
      const id=randomUUID();
      db.prepare("INSERT INTO attendance_batches(id,event_id,mode,status,created_at) VALUES(?,?,?,'preview',?)").run(id,eventId,mode,new Date().toISOString());
      const insert=db.prepare('INSERT INTO attendance_batch_items(batch_id,scan_id,event_id,ticket_id,eligible) VALUES(?,?,?,?,?)');
      for(const scan of rows)insert.run(id,scan.id,eventId,scan.ticket_id,/^[0-9]{1,24}$/.test(scan.ticket_id)?1:0);
      return attendanceBatch(id);
    });
  }
  function beginAttendanceBatch(id) {
    const row=batchRow(id);authorized(row);
    if(row.status!=='preview')throw new RequestError(409,'Batch has already started or needs review.');
    // Scheduled snapshots can wait behind a backlog; manual previews still expire.
    if(row.actor!=='scheduler'&&Date.now()-Date.parse(row.created_at)>PREVIEW_TTL)throw new RequestError(409,'Preview expired. Create a new preview.');
    const missing=db.prepare(`SELECT 1 FROM attendance_batch_items i LEFT JOIN scans s ON s.id=i.scan_id AND s.outcome='accepted' AND s.event_id=i.event_id AND s.ticket_id=i.ticket_id WHERE i.batch_id=? AND s.id IS NULL LIMIT 1`).get(id);
    if(missing)throw new RequestError(409,'The capture log changed. Create a new preview.');
    db.prepare("UPDATE attendance_batches SET status='checking',message='Verifying AgentBook login and Cornerstone' WHERE id=?").run(id);
  }
  function rejectAttendanceBatch(id,message='AgentBook login/Cornerstone verification failed. No jobs started.') {
    db.prepare("UPDATE attendance_batches SET status='preview',message=? WHERE id=? AND status='checking'").run(message,id);
  }
  function activateAttendanceBatch(id) {
    return transaction(()=>{
      const row=batchRow(id);authorized(row);
      if(row.status!=='checking')throw new RequestError(409,'Verify the batch session first.');
      if(mode==='off')throw new RequestError(409,'AgentBook is disabled.');
      const missing=db.prepare(`SELECT 1 FROM attendance_batch_items i LEFT JOIN scans s ON s.id=i.scan_id AND s.outcome='accepted' AND s.event_id=i.event_id AND s.ticket_id=i.ticket_id WHERE i.batch_id=? AND s.id IS NULL LIMIT 1`).get(id);
      if(missing)throw new RequestError(409,'The capture log changed. Create a new preview.');
      if(row.actor==='scheduler'&&db.prepare(`SELECT 1 FROM attendance_batch_items i JOIN attendance_jobs j ON j.event_id=i.event_id AND j.ticket_id=i.ticket_id WHERE i.batch_id=? LIMIT 1`).get(id))throw new RequestError(409,'Automatic batch conflicts with existing canonical history; manual review required.');
      const now=new Date().toISOString();
      const paused=db.prepare("SELECT 1 FROM attendance_jobs WHERE mode=? AND status IN ('paused','session_expired') LIMIT 1").get(mode);
      const insert=db.prepare(`INSERT INTO attendance_jobs(event_id,ticket_id,mode,status,message,created_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(event_id,ticket_id,mode) DO UPDATE SET status=excluded.status,message=excluded.message,created_at=excluded.created_at,eligibility_rejected=0,completed_at=NULL,timings='{}'
        WHERE attendance_jobs.eligibility_rejected=1 AND attendance_jobs.attempted=0`);
      for(const item of items(row))if(item.eligible) {
        const result=insert.run(row.event_id,item.ticketId,mode,paused?'paused':'queued',paused?'AgentBook session expired — login required':'Waiting for approved admin batch',now);
        if(result.changes)db.prepare('UPDATE attendance_batch_items SET owns_job=1 WHERE batch_id=? AND ticket_id=?').run(id,item.ticketId);
      }
      db.prepare("UPDATE attendance_batches SET status='running',started_at=?,message='' WHERE id=?").run(now,id);
      return attendanceBatch(id);
    });
  }
  function recover() {
    transaction(()=>{
      db.exec(`UPDATE attendance_jobs SET status='review',message='Admin batch interrupted; no automatic replay' WHERE status IN ('queued','processing','paused','session_expired') AND EXISTS(SELECT 1 FROM attendance_batch_items i JOIN attendance_batches b ON b.id=i.batch_id WHERE i.event_id=attendance_jobs.event_id AND i.ticket_id=attendance_jobs.ticket_id AND b.mode=attendance_jobs.mode AND b.status IN ('running','checking'));
        UPDATE attendance_batches SET status='interrupted',message='Server restarted; inspect results before creating another batch' WHERE status IN ('running','checking');`);
    });
  }
  return {recover,api:{previewAttendanceBatch,attendanceBatch,beginAttendanceBatch,activateAttendanceBatch,rejectAttendanceBatch,
    attendanceBatches:()=>db.prepare('SELECT id,event_id AS eventId,mode,status,created_at AS createdAt FROM attendance_batches ORDER BY created_at DESC LIMIT 30').all()}};
}
