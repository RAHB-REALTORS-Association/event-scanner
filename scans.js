import { DatabaseSync } from 'node:sqlite';
import { RequestError } from './http.js';
import { BATCH_SIZE, isIdentifier } from './public/ticket.js';

const PAGE_SIZE = 50;

function validScan(scan) {
  if (!scan || typeof scan !== 'object') return false;
  const { id, stationId, scannedAt, eventId, ticketId } = scan;
  const validKey = (value) => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
  const validTime = typeof scannedAt === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(scannedAt) &&
    Number.isFinite(Date.parse(scannedAt)) && new Date(scannedAt).toISOString() === scannedAt;
  return validKey(id) && validKey(stationId) && validTime && isIdentifier(ticketId) &&
    (eventId === null || isIdentifier(eventId));
}

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version === 1) return;
  if (version !== 0) throw new Error('Unsupported scanner database version.');
  db.exec(`
    BEGIN IMMEDIATE;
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
    PRAGMA user_version = 1;
    COMMIT;
  `);
}

export function openScans(path, allowedEvents) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 3000;');
  migrate(db);

  const insert = db.prepare(`
    INSERT INTO scans (id, event_id, ticket_id, station_id, scanned_at, received_at, outcome)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const find = db.prepare('SELECT event_id, ticket_id, station_id, scanned_at, outcome FROM scans WHERE id = ?');
  const claimed = db.prepare("SELECT 1 FROM scans WHERE event_id = ? AND ticket_id = ? AND outcome = 'accepted'");
  const lastRow = db.prepare('SELECT COALESCE(MAX(rowid), 0) AS last FROM scans');
  const selectPage = db.prepare(`
    SELECT rowid AS sequence, event_id AS eventId, ticket_id AS ticketId, station_id AS stationId,
      scanned_at AS scannedAt, received_at AS receivedAt, outcome
    FROM scans WHERE rowid < ? ORDER BY rowid DESC LIMIT ?
  `);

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
        let outcome = 'accepted';
        if (!allowedEvents.has(eventId)) outcome = 'invalid_event';
        else if (claimed.get(eventId, ticketId)) outcome = 'duplicate';
        insert.run(id, eventId, ticketId, stationId, scannedAt, receivedAt, outcome);
        return { id, outcome };
      });
      db.exec('COMMIT');
      return results;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function page(before) {
    if (before !== null && (!/^\d+$/.test(before) || !Number.isSafeInteger(Number(before)) || Number(before) < 1)) {
      throw new RequestError(400, 'Invalid scan cursor.');
    }
    const rows = selectPage.all(before === null ? Number.MAX_SAFE_INTEGER : Number(before), PAGE_SIZE + 1);
    const more = rows.length > PAGE_SIZE;
    const entries = rows.slice(0, PAGE_SIZE);
    return { entries, before: more ? entries.at(-1).sequence : null };
  }

  function* csv() {
    const { last } = lastRow.get();
    const rows = db.prepare(`
      SELECT id, event_id, ticket_id, station_id, scanned_at, received_at
      FROM scans WHERE rowid <= ? AND outcome = 'accepted' ORDER BY rowid
    `);
    yield 'scan_id,event_id,ticket_id,station_id,scanned_at_utc,received_at_utc\r\n';
    for (const row of rows.iterate(last)) {
      yield [row.id, row.event_id, row.ticket_id, row.station_id, row.scanned_at, row.received_at].join(',') + '\r\n';
    }
  }

  return { saveBatch, page, csv };
}
