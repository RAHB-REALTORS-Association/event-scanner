import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openScans } from '../scans.js';

const OPERATOR_PIN = '013729';
const ADMIN_PIN = '94602817';
const scannedAt = '2026-11-20T16:00:00.000Z';
const kioskImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRq8AAAAASUVORK5CYII=', 'base64');

function scan(number, eventId = 'TEST-A', ticketId = '0001', station = 'a') {
  return { id: number.toString(16).padStart(32, '0'), ticketId, eventId, stationId: station.repeat(32), scannedAt };
}

async function start(t, kioskContent = '') {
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
  if (kioskContent === 'agenda.png') await writeFile(join(dir, kioskContent), kioskImage);

  child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir,
      OPERATOR_PIN, ADMIN_PIN, EVENT_IDS: 'TEST-A, TEST-B', DEFAULT_EVENT_ID: 'TEST-A', DEFAULT_SCAN_SUFFIX: 'Tab',
      KIOSK_CONTENT: kioskContent },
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

test('kiosk content serves a configured image and supports cache revalidation', async (t) => {
  const request = await start(t, 'agenda.png');
  const image = await request('/kiosk-content');
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), kioskImage);
  const etag = image.headers.get('etag');
  assert.ok(etag);
  assert.equal((await request('/kiosk-content', { headers: { 'If-None-Match': etag } })).status, 304);
});

test('kiosk content rejects non-image data from the persistent volume', async (t) => {
  const request = await start(t, 'scans.sqlite');
  const result = await request('/kiosk-content');
  assert.equal(result.status, 503);
  assert.equal(await result.text(), '');
});

test('admin stats filter accepted check-ins across the full log and reconcile stations with time buckets', async (t) => {
  const request = await start(t);
  const unlock = async (role, pin) => (await request(`/api/session/${role}`, { method: 'POST', body: { pin } }))
    .headers.get('set-cookie').split(';')[0];
  const operator = await unlock('operator', OPERATOR_PIN);
  const admin = await unlock('admin', ADMIN_PIN);
  assert.equal((await request('/api/admin/stats')).status, 401);
  assert.equal((await request('/api/admin/stats', { cookie: operator })).status, 401);
  assert.equal((await request('/api/admin/stats?event=invalid%20id', { cookie: admin })).status, 400);

  const firstBatch = Array.from({ length: 50 }, (_, i) => scan(i + 10, 'TEST-A', `A-${i}`, 'b'));
  const later = { ...scan(60, 'TEST-A', 'LATER', 'c'), scannedAt: '2026-11-20T16:10:00.000Z' };
  const secondEvent = { ...scan(61, 'TEST-B', 'B-1', 'c'), scannedAt: '2026-12-09T16:00:00.000Z' };
  const dupe = scan(62, 'TEST-A', 'A-0', 'c');
  const invalid = scan(63, 'WRONG', 'BAD', 'd');
  for (const batch of [firstBatch, [later, secondEvent, dupe, invalid]]) {
    assert.equal((await request('/api/scans', { method: 'POST', body: { scans: batch }, cookie: operator })).status, 200);
  }

  const selected = await (await request('/api/admin/stats?event=TEST-A', { cookie: admin })).json();
  assert.deepEqual(selected, {
    eventIds: ['TEST-A', 'TEST-B'], total: 52, intervalSeconds: 300,
    buckets: [51, 0, 1].map((count, i) => ({ count, start: Date.parse(scannedAt) / 1000 + i * 300 })),
    stations: [['b', 50], ['a', 1], ['c', 1]].map(([id, count]) => ({ stationId: id.repeat(32), count })),
  });
  const all = await (await request('/api/admin/stats', { cookie: admin })).json();
  assert.equal(all.total, 53);
  assert.ok(all.buckets.length <= 60);
  assert.equal(all.buckets.reduce((sum, { count }) => sum + count, 0), 53);
  assert.equal(all.stations.reduce((sum, { count }) => sum + count, 0), 53);
  const empty = await (await request('/api/admin/stats?event=NOT-FOUND', { cookie: admin })).json();
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.buckets, []);
  assert.deepEqual(empty.stations, []);
});

test('PIN boundaries, stable duplicate outcomes, legacy migration and clean CSV', { timeout: 15000 }, async (t) => {
  const request = await start(t);
  assert.equal((await request('/kiosk')).status,200);
  const kioskModule=await request('/kiosk-assets/app.js').then(r=>r.text());
  for(const [,file] of kioskModule.matchAll(/from ['"]\.\/([^'"]+)['"]/g))assert.equal((await request('/kiosk-assets/'+file)).status,200,`Missing kiosk dependency ${file}`);
  const unlock = (role, pin, headers) => request(`/api/session/${role}`, { method: 'POST', body: { pin }, headers });
  const submit = (scans, cookie) => request('/api/scans', { method: 'POST', body: { scans }, cookie });
  const first = scan(3, 'TEST-A', '0002');
  const secondStation = scan(4, 'TEST-A', '0002', 'b');
  assert.equal((await request('/kiosk-content')).status, 204);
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
  assert.equal((await request('/api/attendance/status',{method:'POST',body:{ids:[]},cookie:operatorCookie})).status,401);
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
  const attendance=await request('/api/attendance/status',{method:'POST',body:{ids:[first.id]},cookie:adminCookie}).then(r=>r.json());
  assert.equal(attendance.writesEnabled,false);assert.equal(attendance.results[0].status,'off');
  assert.equal((await request('/api/attendance/status',{method:'POST',body:{ids:['bad']},cookie:adminCookie})).status,400);
  assert.equal(central.entries.filter((row) => row.outcome === 'duplicate').length, 3);
  assert.equal(central.entries.filter((row) => row.outcome === 'invalid_event').length, 1);
  const filtered = await request('/api/admin/scans?hideDuplicates=1&event=TEST-B&sort=ticketId&direction=asc',
    { cookie: adminCookie }).then((result) => result.json());
  assert.deepEqual(filtered.entries.map(({ scanId, stationId }) => ({ scanId, stationId })), [
    { scanId: otherEvent.id, stationId: otherEvent.stationId },
  ]);
  assert.equal(filtered.matching, 1);
  assert.equal(filtered.summary.total, 7);
  assert.equal((await request('/api/admin/scans?sort=missing', { cookie: adminCookie })).status, 400);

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

test('clearing requires fresh confirmation and preserves newer and unsynced scans', { timeout: 15000 }, async (t) => {
  const request = await start(t);
  async function unlock(role, pin) {
    const response = await request(`/api/session/${role}`, { method: 'POST', body: { pin } });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const admin = await unlock('admin', ADMIN_PIN);
  const operator = await unlock('operator', OPERATOR_PIN);
  const readLog = async () => {
    const response = await request('/api/admin/scans', { cookie: admin });
    assert.equal(response.status, 200);
    return response.json();
  };
  const clear = (cookie, body) => request('/api/admin/scans', { method: 'DELETE', cookie, body });
  const submit = (scans) => request('/api/scans', { method: 'POST', body: { scans }, cookie: operator });
  const initial = await readLog();
  assert.deepEqual(initial.summary, { total: 2, latestId: scan(2).id });
  const confirmation = { confirmation: 'CLEAR ALL SCANS', pin: ADMIN_PIN, latestId: initial.summary.latestId };
  assert.equal((await clear(undefined, confirmation)).status, 401);
  assert.equal((await clear(operator, confirmation)).status, 401);
  assert.equal((await clear(admin, { ...confirmation, confirmation: 'CLEAR' })).status, 400);
  assert.equal((await clear(admin, { ...confirmation, pin: OPERATOR_PIN })).status, 403);
  assert.equal((await readLog()).summary.total, 2);

  const synced = scan(3, 'TEST-A', '0002');
  assert.equal((await submit([synced])).status, 200);
  assert.equal((await clear(admin, confirmation)).status, 409);
  assert.equal((await readLog()).summary.total, 3);

  const current = { ...confirmation, latestId: synced.id };
  const cleared = await clear(admin, current);
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), { deleted: 3 });
  assert.deepEqual((await readLog()).summary, { total: 0, latestId: null });
  const csv = await request('/api/scans.csv', { cookie: admin }).then((response) => response.text());
  assert.equal(csv.trimEnd().split('\r\n').length, 1);

  const newScan = scan(4, 'TEST-A', '0001');
  const pending = scan(5, 'TEST-A', '0003');
  const response = await submit([synced, newScan, pending]);
  assert.deepEqual((await response.json()).results.map(({ outcome }) => outcome), ['cleared', 'accepted', 'accepted']);
  assert.equal((await clear(admin, current)).status, 409);
  assert.equal((await readLog()).summary.total, 2);
});

test('an export already reading the log keeps its snapshot across a clear', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'scanner-clear-export-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = openScans(join(dir, 'scans.sqlite'), new Set(['TEST-A']));
  store.saveBatch([scan(1), scan(2, 'TEST-A', '0002')]);
  const exportRows = store.csv();
  assert.match(exportRows.next().value, /^scan_id,/);
  assert.match(exportRows.next().value, /,TEST-A,0001,/);
  assert.deepEqual(store.clear(scan(2).id), { deleted: 2 });
  store.saveBatch([scan(3, 'TEST-A', '0003')]);
  assert.match(exportRows.next().value, /,TEST-A,0002,/);
  assert.equal(exportRows.next().done, true);
  assert.match([...store.csv()].at(-1), /,TEST-A,0003,/);
});

test('admin query filters and sorts before paging and keeps the same snapshot', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'scanner-log-query-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = openScans(join(dir, 'scans.sqlite'), new Set(['TEST-A', 'TEST-B']));
  const accepted = Array.from({ length: 54 }, (_, i) => scan(i + 1, 'TEST-A', String(54 - i).padStart(4, '0')));
  store.saveBatch(accepted.slice(0, 50));
  store.saveBatch([...accepted.slice(50), scan(55, 'TEST-B'), scan(56, 'TEST-A'), scan(57, null)]);
  const query = new URLSearchParams('event=TEST-A&hideDuplicates=1&sort=ticketId&direction=asc');
  const page = store.page(query);
  assert.equal(page.matching, 54);
  assert.equal(page.summary.total, 57);
  assert.deepEqual(page.eventIds, ['TEST-A', 'TEST-B', null]);
  assert.equal(page.entries.length, 50);
  assert.equal(page.entries[0].ticketId, '0001');
  assert.equal(page.entries.at(-1).ticketId, '0050');

  store.saveBatch([scan(58, 'TEST-A', '0055')]);
  query.set('before', page.before);
  query.set('snapshot', page.snapshot);
  const following = store.page(query);
  assert.deepEqual(following.entries.map(({ ticketId }) => ticketId), ['0051', '0052', '0053', '0054']);
  assert.equal(following.matching, 54);
  assert.equal(following.before, null);
  assert.equal(following.summary.total, 58);

  const mixed = store.page(new URLSearchParams('event=TEST-B&event=&sort=eventId&direction=asc'));
  assert.deepEqual(mixed.entries.map(({ eventId }) => eventId), [null, 'TEST-B']);
  const tied = new URLSearchParams('event=TEST-A&hideDuplicates=1&sort=scannedAt&direction=desc');
  const firstTied = store.page(tied);
  tied.set('before', firstTied.before);
  tied.set('snapshot', firstTied.snapshot);
  assert.equal(new Set([...firstTied.entries, ...store.page(tied).entries].map(({ scanId }) => scanId)).size, 55);

  store.clear(following.summary.latestId);
  assert.throws(() => store.page(query), { status: 409 });
});
