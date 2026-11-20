import { DatabaseSync } from 'node:sqlite';
import { RequestError } from './http.js';
import { BATCH_SIZE, isIdentifier } from './public/ticket.js';

const PAGE_SIZE = 50;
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
    if (version < 0 || version > 3) throw new Error('Unsupported scanner database version.');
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
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openScans(path, allowedEvents, attendanceMode = 'off') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 3000;');
  migrate(db);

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

  function saveBatch(scans) {
    if (!Array.isArray(scans) || scans.length === 0 || scans.length > BATCH_SIZE || !scans.every(validScan)) {
      throw new RequestError(400, 'Invalid scan batch.');
    }
    const receivedAt = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const results = scans.map(({ id, eventId, ticketId, stationId, scannedAt }) => {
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
        if (outcome === 'accepted' && attendanceMode === 'inspect') {
          const paused=Boolean(db.prepare("SELECT 1 FROM attendance_jobs WHERE status IN ('session_expired','paused') LIMIT 1").get());
          const supported=/^[0-9]{1,24}$/.test(ticketId);
          db.prepare('INSERT OR IGNORE INTO attendance_jobs (event_id,ticket_id,status,message,created_at) VALUES (?,?,?,?,?)').run(
            eventId,ticketId,!supported?'unsupported':paused?'paused':'queued',!supported?'Numeric AgentBook ticket required':paused?'AgentBook session expired — login required':'Waiting for read-only AgentBook inspection',receivedAt);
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
        COALESCE((SELECT status FROM attendance_jobs j WHERE j.event_id=scans.event_id AND j.ticket_id=scans.ticket_id),'off') AS attendanceStatus,
        COALESCE((SELECT message FROM attendance_jobs j WHERE j.event_id=scans.event_id AND j.ticket_id=scans.ticket_id),'AgentBook not checked') AS attendanceMessage
      FROM scans WHERE ${pagePredicate}
      ORDER BY ${sortColumn} ${direction}, rowid ${direction} LIMIT ?
    `).all(...values, PAGE_SIZE + 1);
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
      FROM scans s LEFT JOIN attendance_jobs j ON j.event_id=s.event_id AND j.ticket_id=s.ticket_id WHERE s.id=?`).get(id)).filter(Boolean)
      .map(row=>({...row,timings:JSON.parse(row.timings??'{}')}));
  }
  function recoverAttendance() {
    db.prepare("UPDATE attendance_jobs SET status='review',message='Inspection interrupted by restart; manual review required' WHERE status='processing'").run();
  }
  function claimAttendance() {
    db.exec('BEGIN IMMEDIATE');
    try {
      const paused=db.prepare("SELECT 1 FROM attendance_jobs WHERE status IN ('session_expired','paused') LIMIT 1").get();
      const job=paused?undefined:db.prepare("SELECT event_id AS eventId,ticket_id AS ticketId FROM attendance_jobs WHERE status='queued' ORDER BY created_at LIMIT 1").get();
      if(job)db.prepare("UPDATE attendance_jobs SET status='processing',message='Inspecting AgentBook; no submission' WHERE event_id=? AND ticket_id=?").run(job.eventId,job.ticketId);
      db.exec('COMMIT');return job;
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  function finishAttendance(job,result) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE attendance_jobs SET status=?,message=?,timings=?,completed_at=? WHERE event_id=? AND ticket_id=? AND status=\'processing\'').run(
        result.status,result.message,JSON.stringify(result.timings),new Date().toISOString(),job.eventId,job.ticketId);
      if(result.status==='session_expired')db.prepare("UPDATE attendance_jobs SET status='paused',message='AgentBook session expired — login required' WHERE status='queued'").run();
      db.exec('COMMIT');
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  function resumeAttendance() {
    // Called only after an authenticated admin request and verified fresh session.
    // review jobs are deliberately excluded from replay.
    db.prepare("UPDATE attendance_jobs SET status='queued',message='Waiting for read-only AgentBook inspection' WHERE status IN ('session_expired','paused')").run();
  }
  return { saveBatch, page, clear, csv, attendanceStatus, recoverAttendance, claimAttendance, finishAttendance, resumeAttendance };
}
