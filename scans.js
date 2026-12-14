import { DatabaseSync } from 'node:sqlite';
import { RequestError } from './http.js';
import { BATCH_SIZE, isIdentifier } from './public/ticket.js';

import { approvedAttendanceQr } from './attendance-qr.js';
import { migrateBatches, createBatchStore } from './batches.js';
import {migrateAutomaticBatches,createAutomaticStore} from './automatic-batches.js';

const PAGE_SIZE = 50;
const STATS_BUCKET_LIMIT = 60;
const STATS_INTERVALS = [300, 900, 1800, 3600, 10_800, 21_600, 43_200, 86_400, 604_800, 2_592_000];
const SORT_COLUMNS = new Map([
  ['sequence', 'rowid'],
  ['ticketId', 'ticket_id'],
  ['eventId', "COALESCE(event_id, '')"],
  ['scannedAt', 'scanned_at'],
  ['receivedAt', 'received_at'],
  ['stationId', 'station_id'],
  ['scanId', 'id'],
  ['outcome', "CASE outcome WHEN 'duplicate' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END"],
]);

function isScanId(value) {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

function validScan(scan) {
  if (!scan || typeof scan !== 'object') return false;
  const { id, stationId, scannedAt, eventId, ticketId } = scan;
  const validTime = typeof scannedAt === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(scannedAt) &&
    Number.isFinite(Date.parse(scannedAt)) && new Date(scannedAt).toISOString() === scannedAt;
  return isScanId(id) && isScanId(stationId) && validTime && isIdentifier(ticketId) &&
    (eventId === null || isIdentifier(eventId));
}

function migrate(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const { user_version: version } = db.prepare('PRAGMA user_version').get();
    if (version < 0 || version > 6) throw new Error('Unsupported scanner database version.');
    if (version === 0) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scans (
          id TEXT PRIMARY KEY NOT NULL,
          event_id TEXT,
          ticket_id TEXT NOT NULL,
          station_id TEXT NOT NULL,
          scanned_at TEXT NOT NULL,
          received_at TEXT NOT NULL
        ) STRICT;
        ALTER TABLE scans ADD COLUMN outcome TEXT NOT NULL DEFAULT 'accepted'
          CHECK (outcome IN ('accepted', 'duplicate', 'invalid_event'));
        UPDATE scans SET outcome = 'duplicate' WHERE event_id IS NOT NULL AND rowid NOT IN (
          SELECT MIN(rowid) FROM scans WHERE event_id IS NOT NULL GROUP BY event_id, ticket_id
        );
        CREATE UNIQUE INDEX scans_accepted_ticket ON scans (event_id, ticket_id) WHERE outcome = 'accepted';
      `);
    }
    if (version < 3) {
      // Both main and the integration branch previously used version 2.
      // Preserve either history and add only the missing tables atomically.
      db.exec(`
        CREATE TABLE IF NOT EXISTS cleared_scan_ids (id TEXT PRIMARY KEY NOT NULL) STRICT, WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS attendance_jobs (
          event_id TEXT NOT NULL, ticket_id TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('queued','processing','inspected','already_present','review','session_expired','paused','unsupported')),
          message TEXT NOT NULL, timings TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, completed_at TEXT,
          PRIMARY KEY(event_id,ticket_id)
        ) STRICT;
        PRAGMA user_version = 3;
      `);
    }
    if (version < 4) {
      db.exec(`
        ALTER TABLE attendance_jobs RENAME TO attendance_jobs_v3;
        CREATE TABLE attendance_jobs (
          event_id TEXT NOT NULL, ticket_id TEXT NOT NULL,
          mode TEXT NOT NULL CHECK(mode IN ('inspect','live')),
          attempted INTEGER NOT NULL DEFAULT 0 CHECK(attempted IN (0,1)),
          eligibility_rejected INTEGER NOT NULL DEFAULT 0 CHECK(eligibility_rejected IN (0,1)),
          status TEXT NOT NULL CHECK(status IN ('queued','processing','inspected','already_present','success','review','session_expired','paused','unsupported')),
          message TEXT NOT NULL, timings TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, completed_at TEXT,
          PRIMARY KEY(event_id,ticket_id,mode)
        ) STRICT;
        INSERT INTO attendance_jobs(event_id,ticket_id,mode,status,message,timings,created_at,completed_at)
          SELECT event_id,ticket_id,'inspect',status,message,timings,created_at,completed_at FROM attendance_jobs_v3;
        DROP TABLE attendance_jobs_v3;
        PRAGMA user_version=4;
      `);
    }
    if (version < 5) migrateBatches(db);
    if (version < 6) migrateAutomaticBatches(db);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openScans(path, allowedEvents, attendanceMode = 'off', { liveEnabledAt = new Date().toISOString(), adminOnly = false } = {}) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 3000;');
  migrate(db);

  const batches = createBatchStore(db, allowedEvents, attendanceMode);
  const automatic=createAutomaticStore(db,allowedEvents,attendanceMode);

  const insert = db.prepare(`
    INSERT INTO scans (id, event_id, ticket_id, station_id, scanned_at, received_at, outcome)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const find = db.prepare('SELECT event_id, ticket_id, station_id, scanned_at, outcome FROM scans WHERE id = ?');
  const claimed = db.prepare("SELECT 1 FROM scans WHERE event_id = ? AND ticket_id = ? AND outcome = 'accepted'");
  const clearedId = db.prepare('SELECT 1 FROM cleared_scan_ids WHERE id = ?');
  const logSummary = db.prepare(`SELECT (SELECT COUNT(*) FROM scans) AS total,
    (SELECT id FROM scans ORDER BY rowid DESC LIMIT 1) AS latestId`);
  const rememberClearedIds = db.prepare('INSERT INTO cleared_scan_ids SELECT id FROM scans');
  const deleteLog = db.prepare('DELETE FROM scans');
  const locateScan = db.prepare('SELECT rowid AS sequence FROM scans WHERE id = ?');
  const listEvents = db.prepare('SELECT DISTINCT event_id AS id FROM scans ORDER BY event_id IS NULL, event_id');
  const listAcceptedEvents = db.prepare("SELECT DISTINCT event_id AS id FROM scans WHERE outcome = 'accepted'");

  function saveBatch(scans) {
    if (!Array.isArray(scans) || scans.length === 0 || scans.length > BATCH_SIZE || !scans.every(validScan)) {
      throw new RequestError(400, 'Invalid scan batch.');
    }
    const receivedAt = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const results = scans.map(({ id, eventId, ticketId, stationId, scannedAt, qrUrl }) => {
        const prior = find.get(id);
        if (prior) {
          if (prior.event_id !== eventId || prior.ticket_id !== ticketId ||
              prior.station_id !== stationId || prior.scanned_at !== scannedAt) {
            throw new RequestError(409, 'A scan ID is already assigned to different data.');
          }
          return { id, outcome: prior.outcome };
        }
        if (clearedId.get(id)) return { id, outcome: 'cleared' };
        let outcome = 'accepted';
        if (!allowedEvents.has(eventId)) outcome = 'invalid_event';
        else if (claimed.get(eventId, ticketId)) outcome = 'duplicate';
        insert.run(id, eventId, ticketId, stationId, scannedAt, receivedAt, outcome);
        if(adminOnly&&outcome==='accepted')automatic.enrollAutomatic({id,eventId,ticketId});
        if (!adminOnly && (outcome === 'accepted' || (outcome === 'duplicate' && attendanceMode==='live')) && ['inspect','live'].includes(attendanceMode)) {
          const paused=Boolean(db.prepare("SELECT 1 FROM attendance_jobs WHERE status IN ('session_expired','paused') AND mode=? LIMIT 1").get(attendanceMode));
          const numeric=/^[0-9]{1,24}$/.test(ticketId);
          const validQr=approvedAttendanceQr(qrUrl,eventId,ticketId);
          const fresh=scannedAt>=liveEnabledAt && Date.parse(scannedAt)<=Date.now()+60000;
          let status=paused?'paused':'queued';
          let message=paused?'AgentBook session expired — login required':'Waiting for AgentBook '+attendanceMode;
          if(!numeric || (attendanceMode==='live'&&!validQr)) {status='unsupported';message='Approved full AgentBook QR required for live attendance';}
          else if(attendanceMode==='live'&&!fresh) {status='review';message='Old offline scan requires manual review; no automatic submission';}
          db.prepare(`INSERT INTO attendance_jobs (event_id,ticket_id,mode,status,message,created_at,eligibility_rejected) VALUES (?,?,?,?,?,?,?)
            ON CONFLICT(event_id,ticket_id,mode) DO UPDATE SET status=excluded.status,message=excluded.message,created_at=excluded.created_at,eligibility_rejected=0
            WHERE attendance_jobs.mode='live' AND attendance_jobs.attempted=0 AND attendance_jobs.eligibility_rejected=1 AND excluded.status IN ('queued','paused')`).run(
            eventId,ticketId,attendanceMode,status,message,receivedAt,attendanceMode==='live'&&(!validQr||!fresh||!numeric)?1:0);
        }
        return { id, outcome };
      });
      db.exec('COMMIT');
      return results;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function page(params = new URLSearchParams()) {
    const before = params.get('before');
    const cursor = Number(before);
    if (before !== null && (!/^\d+$/.test(before) || !Number.isSafeInteger(cursor) || cursor < 1)) {
      throw new RequestError(400, 'Invalid scan cursor.');
    }
    const sortColumn = SORT_COLUMNS.get(params.get('sort') ?? 'sequence');
    const direction = params.get('direction') ?? 'desc';
    if (!sortColumn || !['asc', 'desc'].includes(direction)) throw new RequestError(400, 'Invalid scan sort.');
    const selectedEvents = [...new Set(params.getAll('event'))];
    if (selectedEvents.some((id) => id !== '' && !isIdentifier(id))) throw new RequestError(400, 'Invalid event ID filter.');
    const hideDuplicates = params.get('hideDuplicates');
    if (hideDuplicates !== null && !['0', '1'].includes(hideDuplicates)) throw new RequestError(400, 'Invalid duplicate filter.');

    const summary = logSummary.get();
    const requestedSnapshot = params.get('snapshot');
    if (requestedSnapshot !== null && !isScanId(requestedSnapshot)) throw new RequestError(400, 'Invalid scan snapshot.');
    const snapshot = requestedSnapshot ?? summary.latestId;
    const lastSequence = snapshot ? locateScan.get(snapshot)?.sequence : 0;
    if (lastSequence === undefined) throw new RequestError(409, 'The log was cleared. Refresh to see the current entries.');
    const conditions = ['rowid <= ?'];
    const values = [lastSequence];
    if (hideDuplicates === '1') conditions.push("outcome <> 'duplicate'");
    if (selectedEvents.length) {
      const eventConditions = [];
      const ids = selectedEvents.filter(Boolean);
      if (ids.length) {
        eventConditions.push(`event_id IN (${ids.map(() => '?').join(', ')})`);
        values.push(...ids);
      }
      if (selectedEvents.includes('')) eventConditions.push('event_id IS NULL');
      conditions.push(`(${eventConditions.join(' OR ')})`);
    }
    const predicate = conditions.join(' AND ');
    const { matching } = db.prepare(`SELECT COUNT(*) AS matching FROM scans WHERE ${predicate}`).get(...values);

    let pagePredicate = predicate;
    if (before !== null) {
      const edge = db.prepare(`SELECT ${sortColumn} AS value FROM scans WHERE rowid = ? AND ${predicate}`).get(cursor, ...values);
      if (!edge) throw new RequestError(409, 'The scan list changed. Refresh to see the current entries.');
      const compare = direction === 'asc' ? '>' : '<';
      pagePredicate += ` AND (${sortColumn}, rowid) ${compare} (?, ?)`;
      values.push(edge.value, cursor);
    }
    const rows = db.prepare(`
      SELECT rowid AS sequence, id AS scanId, event_id AS eventId, ticket_id AS ticketId,
        station_id AS stationId, scanned_at AS scannedAt, received_at AS receivedAt, outcome,
        COALESCE((SELECT status FROM attendance_jobs j WHERE j.event_id=scans.event_id AND j.ticket_id=scans.ticket_id AND j.mode=?),'off') AS attendanceStatus,
        COALESCE((SELECT message FROM attendance_jobs j WHERE j.event_id=scans.event_id AND j.ticket_id=scans.ticket_id AND j.mode=?),'AgentBook not checked') AS attendanceMessage
      FROM scans WHERE ${pagePredicate}
      ORDER BY ${sortColumn} ${direction}, rowid ${direction} LIMIT ?
    `).all(attendanceMode,attendanceMode,...values, PAGE_SIZE + 1);
    const entries = rows.slice(0, PAGE_SIZE);
    return {
      entries, matching, snapshot, summary,
      before: rows.length > PAGE_SIZE ? entries.at(-1).sequence : null,
      eventIds: listEvents.all().map(({ id }) => id),
    };
  }

  function clear(expectedLatestId) {
    if (!isScanId(expectedLatestId)) throw new RequestError(400, 'Review the current log before clearing it.');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (logSummary.get().latestId !== expectedLatestId) {
        throw new RequestError(409, 'The log changed. Review the current entries and confirm again.');
      }
      // Keep scan IDs alone so retries of already recorded scans cannot repopulate the cleared log.
      rememberClearedIds.run();
      const { changes } = deleteLog.run();
      // Preserve canonical review locks; clearing capture must not replay inspections.
      db.prepare("UPDATE attendance_jobs SET status='review',message='Capture log cleared; manual review required' WHERE status IN ('queued','processing','session_expired','paused')").run();
      db.exec('COMMIT');
      return { deleted: changes };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function stats(params = new URLSearchParams()) {
    const event = params.get('event');
    if (event !== null && event !== '' && !isIdentifier(event)) throw new RequestError(400, 'Invalid event ID filter.');
    const where = `WHERE outcome = 'accepted'${event === null ? '' : ' AND event_id IS ?'}`;
    const args = event === null ? [] : [event || null];

    db.exec('BEGIN');
    try {
      const events = new Set([...allowedEvents, ...listAcceptedEvents.all().map(({ id }) => id)]);
      const eventIds = [...events].filter((id) => id !== null).sort();
      if (events.has(null)) eventIds.push(null);
      const stations = db.prepare(`
        SELECT station_id AS stationId, COUNT(*) AS count FROM scans ${where}
        GROUP BY station_id ORDER BY count DESC, station_id
      `).all(...args);
      const total = stations.reduce((sum, station) => sum + station.count, 0);
      const { first, last } = db.prepare(`
        SELECT MIN(unixepoch(scanned_at)) AS first, MAX(unixepoch(scanned_at)) AS last FROM scans ${where}
      `).get(...args);
      let intervalSeconds = STATS_INTERVALS[0];
      const buckets = [];
      if (first !== null) {
        intervalSeconds = STATS_INTERVALS.find((size) =>
          Math.floor(last / size) - Math.floor(first / size) < STATS_BUCKET_LIMIT
        ) ?? Math.ceil((last - first) / ((STATS_BUCKET_LIMIT - 1) * 86_400)) * 86_400;
        const counted = db.prepare(`
          WITH checkins AS (SELECT unixepoch(scanned_at) AS timestamp FROM scans ${where})
          SELECT timestamp - ((timestamp % ? + ?) % ?) AS start, COUNT(*) AS count
          FROM checkins WHERE timestamp IS NOT NULL GROUP BY start
        `).all(...args, intervalSeconds, intervalSeconds, intervalSeconds);
        const counts = new Map(counted.map(({ start, count }) => [start, count]));
        for (let start = Math.floor(first / intervalSeconds) * intervalSeconds; start <= last; start += intervalSeconds) {
          buckets.push({ start, count: counts.get(start) ?? 0 });
        }
      }
      db.exec('COMMIT');
      return { eventIds, total, intervalSeconds, buckets, stations };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function* csv() {
    const reader = new DatabaseSync(path, { readOnly: true });
    try {
      const rows = reader.prepare(`
        SELECT id, event_id, ticket_id, station_id, scanned_at, received_at
        FROM scans WHERE outcome = 'accepted' ORDER BY rowid
      `);
      yield 'scan_id,event_id,ticket_id,station_id,scanned_at_utc,received_at_utc\r\n';
      for (const row of rows.iterate()) {
        yield [row.id, row.event_id, row.ticket_id, row.station_id, row.scanned_at, row.received_at].join(',') + '\r\n';
      }
    } finally {
      reader.close();
    }
  }

  function attendanceStatus(ids) {
    if(!Array.isArray(ids)||ids.length>50||!ids.every(id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)))throw new RequestError(400,'Invalid scan IDs.');
    return ids.map(id=>db.prepare(`SELECT s.id,COALESCE(j.status,'off') AS status,
      COALESCE(j.message,'AgentBook not checked') AS message,j.timings,j.completed_at AS completedAt
      FROM scans s LEFT JOIN attendance_jobs j ON j.event_id=s.event_id AND j.ticket_id=s.ticket_id AND j.mode=? WHERE s.id=?`).get(attendanceMode,id)).filter(Boolean)
      .map(row=>({...row,timings:JSON.parse(row.timings??'{}')}));
  }
  function recoverAttendance() {
    if (adminOnly) batches.recover();
    db.prepare("UPDATE attendance_jobs SET status='review',message='Job interrupted or predates live startup; manual review required' WHERE status='processing' OR (mode='live' AND status IN ('queued','paused','session_expired') AND created_at < ?)").run(liveEnabledAt);
  }
  function claimAttendance(mode = attendanceMode) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const paused=db.prepare("SELECT 1 FROM attendance_jobs WHERE status IN ('session_expired','paused') AND mode=? LIMIT 1").get(mode);
      const eligible=[...allowedEvents];
      const job=paused||!eligible.length?undefined:db.prepare(`SELECT event_id AS eventId,ticket_id AS ticketId,mode,created_at AS createdAt,(SELECT b.id FROM attendance_batch_items i JOIN attendance_batches b ON b.id=i.batch_id WHERE i.event_id=attendance_jobs.event_id AND i.ticket_id=attendance_jobs.ticket_id AND b.mode=attendance_jobs.mode AND b.status='running' AND i.eligible=1 ORDER BY i.owns_job DESC,b.created_at LIMIT 1) AS batchId FROM attendance_jobs WHERE status='queued' AND mode=? ${adminOnly ? `AND EXISTS(SELECT 1 FROM attendance_batch_items i JOIN attendance_batches b ON b.id=i.batch_id WHERE i.event_id=attendance_jobs.event_id AND i.ticket_id=attendance_jobs.ticket_id AND b.mode=attendance_jobs.mode AND b.status='running' AND i.eligible=1)` : ''} AND event_id IN (${eligible.map(()=>'?').join(',')}) ORDER BY created_at LIMIT 1`).get(mode,...eligible);
      if(job)db.prepare("UPDATE attendance_jobs SET status='processing',attempted=CASE mode WHEN 'live' THEN 1 ELSE 0 END,message='Checking AgentBook ticket' WHERE event_id=? AND ticket_id=? AND mode=?").run(job.eventId,job.ticketId,job.mode);
      db.exec('COMMIT');return job;
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  function finishAttendance(job,result) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE attendance_jobs SET status=?,message=?,timings=?,completed_at=?,attempted=? WHERE event_id=? AND ticket_id=? AND mode=? AND status=\'processing\'').run(
        result.status,result.message,JSON.stringify(result.timings),new Date().toISOString(),result.submissionAttempted?1:0,job.eventId,job.ticketId,job.mode);
      if(result.sessionExpired||result.status==='session_expired')db.prepare("UPDATE attendance_jobs SET status='paused',message='AgentBook session expired — login required' WHERE status='queued' AND mode=?").run(job.mode);
      db.exec('COMMIT');
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  function resumeAttendance(mode = attendanceMode) {
    // Called only after an authenticated admin request and verified fresh session.
    // review jobs are deliberately excluded from replay.
    db.prepare("UPDATE attendance_jobs SET status='queued',message='Waiting for AgentBook job after verified login' WHERE status IN ('session_expired','paused') AND attempted=0 AND mode=?").run(mode);
  }
  return { saveBatch, page, stats, clear, csv, attendanceStatus, recoverAttendance, claimAttendance, finishAttendance, resumeAttendance, ...batches.api, ...automatic.api };
}
