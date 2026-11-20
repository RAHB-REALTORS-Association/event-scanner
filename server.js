import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { BATCH_SIZE, isIdentifier } from './public/ticket.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(resolve(dataDir, 'scans.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS scans (
    id TEXT PRIMARY KEY NOT NULL,
    event_id TEXT,
    ticket_id TEXT NOT NULL,
    station_id TEXT NOT NULL,
    scanned_at TEXT NOT NULL,
    received_at TEXT NOT NULL
  ) STRICT;
`);

const insert = db.prepare(`
  INSERT INTO scans (id, event_id, ticket_id, station_id, scanned_at, received_at)
  VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
`);
const find = db.prepare('SELECT event_id, ticket_id, station_id, scanned_at FROM scans WHERE id = ?');
const lastRow = db.prepare('SELECT COALESCE(MAX(rowid), 0) AS last FROM scans');

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/camera.js', ['camera.js', 'text/javascript; charset=utf-8']],
  ['/qr-worker.js', ['qr-worker.js', 'text/javascript; charset=utf-8']],
  ['/vendor/jsqr.js', ['../node_modules/jsqr/dist/jsQR.js', 'text/javascript; charset=utf-8']],
  ['/storage.js', ['storage.js', 'text/javascript; charset=utf-8']],
  ['/ticket.js', ['ticket.js', 'text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
].map(([url, [file, type]]) => [url, { type, body: readFileSync(new URL(`./public/${file}`, import.meta.url)) }]));

const assetHash = createHash('sha256');
for (const asset of assets.values()) assetHash.update(asset.body);
const cacheName = `event-scanner-${assetHash.digest('hex').slice(0, 16)}`;
const worker = assets.get('/sw.js');
worker.body = Buffer.concat([Buffer.from(`const CACHE_NAME = ${JSON.stringify(cacheName)};\n`), worker.body]);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function readBatch(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Expected application/json.');
  }

  const limit = 64 * 1024;
  const body = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'Scan batch is too large.');
    body.push(chunk);
  }

  let scans;
  try {
    scans = JSON.parse(Buffer.concat(body).toString('utf8'))?.scans;
  } catch {
    throw new RequestError(400, 'Invalid JSON.');
  }
  if (!Array.isArray(scans) || scans.length === 0 || scans.length > BATCH_SIZE || !scans.every(validScan)) {
    throw new RequestError(400, 'Invalid scan batch.');
  }
  return scans;
}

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

function saveBatch(scans) {
  const receivedAt = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { id, eventId, ticketId, stationId, scannedAt } of scans) {
      if (insert.run(id, eventId, ticketId, stationId, scannedAt, receivedAt).changes) continue;
      const prior = find.get(id);
      if (prior.event_id !== eventId || prior.ticket_id !== ticketId ||
          prior.station_id !== stationId || prior.scanned_at !== scannedAt) {
        throw new RequestError(409, 'A scan ID is already assigned to different data.');
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function* generateCsv() {
  const { last } = lastRow.get();
  const csvRows = db.prepare(`
    SELECT id, event_id, ticket_id, station_id, scanned_at, received_at
    FROM scans WHERE rowid <= ? ORDER BY rowid
  `);
  yield 'scan_id,event_id,ticket_id,station_id,scanned_at_utc,received_at_utc\r\n';
  // The fields are validated identifiers or ISO timestamps before they reach SQLite.
  for (const row of csvRows.iterate(last)) {
    yield [row.id, row.event_id, row.ticket_id, row.station_id, row.scanned_at, row.received_at].join(',') + '\r\n';
  }
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Permissions-Policy', 'camera=(self), microphone=()');
  response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'");

  try {
    const path = (request.url ?? '/').split('?')[0];
    if (request.method === 'POST' && path === '/api/scans') {
      const scans = await readBatch(request);
      saveBatch(scans);
      return json(response, 200, { acknowledged: scans.map((scan) => scan.id) });
    }
    if (request.method === 'GET' && path === '/api/status') {
      return json(response, 200, { ok: true });
    }
    if (request.method === 'GET' && path === '/api/scans.csv') {
      response.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="ticket-scans.csv"',
      });
      await pipeline(Readable.from(generateCsv()), response);
      return;
    }

    const asset = assets.get(path);
    if (asset && ['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': asset.body.length });
      return response.end(request.method === 'HEAD' ? undefined : asset.body);
    }
    json(response, 404, { error: 'Not found.' });
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    if (response.headersSent || response.destroyed) return response.destroy();
    json(response, error.status ?? 500, { error: error.status ? error.message : 'Server error.' });
  }
});

server.listen(port, host, () => {
  const address = server.address();
  const displayHost = address.address.includes(':') ? `[${address.address}]` : address.address;
  console.log(`Event Scanner is running at http://${displayHost}:${address.port}`);
});
