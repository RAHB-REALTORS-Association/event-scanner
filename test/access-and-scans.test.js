import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const OPERATOR_PIN = '013729';
const ADMIN_PIN = '94602817';
const scannedAt = '2026-11-20T16:00:00.000Z';

function scan(number, eventId = 'TEST-A', ticketId = '0001', station = 'a') {
  return { id: number.toString(16).padStart(32, '0'), ticketId, eventId, stationId: station.repeat(32), scannedAt };
}

async function start(t) {
  const dir = await mkdtemp(join(tmpdir(), 'scanner-access-test-'));
  let child;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }
    await rm(dir, { recursive: true, force: true });
  });
  const legacy = new DatabaseSync(join(dir, 'scans.sqlite'));
  legacy.exec(`CREATE TABLE scans (id TEXT PRIMARY KEY NOT NULL, event_id TEXT, ticket_id TEXT NOT NULL,
    station_id TEXT NOT NULL, scanned_at TEXT NOT NULL, received_at TEXT NOT NULL) STRICT`);
  const insert = legacy.prepare('INSERT INTO scans VALUES (?, ?, ?, ?, ?, ?)');
  for (const prior of [scan(1), scan(2)]) {
    insert.run(prior.id, prior.eventId, prior.ticketId, prior.stationId, prior.scannedAt, scannedAt);
  }
  legacy.close();

  child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir,
      OPERATOR_PIN, ADMIN_PIN, EVENT_IDS: 'TEST-A, TEST-B', DEFAULT_EVENT_ID: 'TEST-A', DEFAULT_SCAN_SUFFIX: 'Tab' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [stdout] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(([code]) => { throw new Error(`Scanner exited before starting (${code}).`); }),
  ]);
  const server = stdout.toString().trim().split(' ').at(-1);
  return (path, { cookie, method = 'GET', body, headers = {} } = {}) => fetch(server + path, {
    method,
    headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  });
}

test('PIN boundaries, stable duplicate outcomes, legacy migration and clean CSV', { timeout: 15000 }, async (t) => {
  const request = await start(t);
  const unlock = (role, pin, headers) => request(`/api/session/${role}`, { method: 'POST', body: { pin }, headers });
  const submit = (scans, cookie) => request('/api/scans', { method: 'POST', body: { scans }, cookie });
  const first = scan(3, 'TEST-A', '0002');
  const secondStation = scan(4, 'TEST-A', '0002', 'b');
  assert.equal((await submit([first])).status, 401);
  assert.equal((await request('/api/admin/scans')).status, 401);
  assert.equal((await request('/api/admin/attendance')).status,401);
  assert.equal((await request('/api/admin/attendance/resume',{method:'POST',body:{}})).status,401);
  assert.equal((await request('/api/scans.csv')).status, 401);
  assert.equal((await request('/api/attendance/status',{method:'POST',body:{ids:[]}})).status,401);
  assert.equal((await unlock('admin', OPERATOR_PIN)).status, 401);
  assert.equal((await unlock('operator', OPERATOR_PIN, { 'Sec-Fetch-Site': 'same-site' })).status, 403);

  const operator = await unlock('operator', OPERATOR_PIN);
  assert.equal(operator.status, 200);
  const operatorHeader = operator.headers.get('set-cookie');
  assert.match(operatorHeader, /^__Host-scanner-operator=[a-f0-9]{64};.*HttpOnly; SameSite=Strict; Secure$/);
  const operatorCookie = operatorHeader.split(';')[0];
  const operatorSession = await operator.json();
  assert.deepEqual(operatorSession.eventIds, ['TEST-A', 'TEST-B']);
  assert.equal(operatorSession.defaultEventId, 'TEST-A');
  assert.equal(operatorSession.defaultSuffix, 'Tab');
  assert.equal((await request('/api/scans.csv', { cookie: operatorCookie })).status, 401);

  assert.equal((await request('/api/admin/attendance/resume',{method:'POST',body:{},cookie:operatorCookie})).status,401);
  const admin = await unlock('admin', ADMIN_PIN);
  assert.equal(admin.status, 200);
  const adminCookie = admin.headers.get('set-cookie').split(';')[0];
  const recovery=await request('/api/admin/attendance',{cookie:adminCookie}).then(r=>r.json());
  assert.equal(recovery.writesEnabled,false);
  assert.equal((await request('/api/admin/attendance/resume',{method:'POST',body:{},cookie:adminCookie})).status,409);
  assert.equal((await submit([first], adminCookie)).status, 401);
  assert.equal((await request('/api/attendance/status',{method:'POST',body:{ids:[]},cookie:adminCookie})).status,401);
  const simultaneous = await Promise.all([first, secondStation].map(async (record) => {
    const response = await submit([record], operatorCookie);
    assert.equal(response.status, 200);
    return (await response.json()).results[0];
  }));
  assert.deepEqual(simultaneous.map(({ outcome }) => outcome).sort(), ['accepted', 'duplicate']);
  const replay = await submit([first, secondStation], operatorCookie);
  assert.deepEqual((await replay.json()).results, simultaneous);

  const otherEvent = scan(5, 'TEST-B', '0002');
  const invalid = scan(6, 'NOT-ALLOWED', '0003');
  const legacyRepeat = scan(7);
  const mixed = await submit([otherEvent, invalid, legacyRepeat], operatorCookie);
  assert.deepEqual((await mixed.json()).results.map(({ outcome }) => outcome), ['accepted', 'invalid_event', 'duplicate']);
  const conflict = await submit([scan(8), { ...first, ticketId: '9999' }], operatorCookie);
  assert.equal(conflict.status, 409);

  const csv = await request('/api/scans.csv', { cookie: adminCookie }).then((result) => result.text());
  assert.deepEqual(csv.trim().split('\r\n').slice(1).map((row) => row.split(',').slice(1, 3)), [
    ['TEST-A', '0001'], ['TEST-A', '0002'], ['TEST-B', '0002'],
  ]);
  const central = await request('/api/admin/scans', { cookie: adminCookie }).then((result) => result.json());
  assert.equal(central.entries.length, 7);
  assert.ok(central.entries.every(row=>row.attendanceStatus==='off'));
  const attendance=await request('/api/attendance/status',{method:'POST',body:{ids:[first.id]},cookie:operatorCookie}).then(r=>r.json());
  assert.equal(attendance.writesEnabled,false);assert.equal(attendance.results[0].status,'off');
  assert.equal((await request('/api/attendance/status',{method:'POST',body:{ids:['bad']},cookie:operatorCookie})).status,400);
  assert.equal(central.entries.filter((row) => row.outcome === 'duplicate').length, 3);
  assert.equal(central.entries.filter((row) => row.outcome === 'invalid_event').length, 1);

  const more = Array.from({ length: 50 }, (_, index) => scan(index + 20, 'TEST-A', String(index + 100)));
  assert.equal((await submit(more, operatorCookie)).status, 200);
  const latest = await request('/api/admin/scans', { cookie: adminCookie }).then((result) => result.json());
  const older = await request(`/api/admin/scans?before=${latest.before}`, { cookie: adminCookie }).then((result) => result.json());
  assert.equal(latest.entries.length, 50);
  assert.equal(older.entries.length, 7);
  assert.ok(older.entries[0].sequence < latest.before);
  assert.equal(older.before, null);

  const lock = await request('/api/session/admin', { method: 'DELETE', body: {}, cookie: adminCookie });
  assert.match(lock.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await request('/api/scans.csv', { cookie: adminCookie })).status, 401);

  for (let index = 0; index < 11; index++) assert.equal((await unlock('admin', OPERATOR_PIN)).status, 401);
  assert.equal((await unlock('admin', ADMIN_PIN)).status, 429);
  assert.equal((await request('/api/session/operator', { cookie: operatorCookie })).status, 200);
});
