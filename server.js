import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createBatchRunner } from './batch-runner.js';
import { createBatchAdmin } from './batch-admin.js';
import {automaticBatchMode,createAutomaticBatches} from './automatic-batches.js';
import { attendanceMode, createAttendance, stopAdapters } from './attendance.js';
import { createAccess } from './access.js';
import { RequestError, readJson } from './http.js';
import { createKioskContent } from './kiosk-content.js';
import { openScans } from './scans.js';
import { CLEAR_LOG_CONFIRMATION } from './public/ticket.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });

const access = createAccess();
const agentbookMode=attendanceMode();
automaticBatchMode();
const scans = openScans(resolve(dataDir, 'scans.sqlite'), access.allowedEvents,agentbookMode,{adminOnly:true});
const sendKioskContent = createKioskContent(dataDir, process.env.KIOSK_CONTENT);
const attendance=createAttendance(scans,{mode:agentbookMode,runner:createBatchRunner()});
const batchAdmin=createBatchAdmin(scans,attendance,{mode:agentbookMode});
const automatic=createAutomaticBatches(scans,batchAdmin,attendance);
setInterval(()=>{void automatic.tick().then(()=>{if(!batchAdmin.state().busy)return attendance.tick();}).catch(()=>{});},1000).unref();

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/kiosk', ['kiosk.html', 'text/html; charset=utf-8']],
  ['/admin', ['admin.html', 'text/html; charset=utf-8']],
  ['/admin-attendance.js', ['admin-attendance.js', 'text/javascript; charset=utf-8']],
  ['/admin-attendance.css', ['admin-attendance.css', 'text/css; charset=utf-8']],
  ['/admin.js', ['admin.js', 'text/javascript; charset=utf-8']],
  ['/admin-stats.js', ['admin-stats.js', 'text/javascript; charset=utf-8']],
  ['/log-table.js', ['log-table.js', 'text/javascript; charset=utf-8']],
  ['/session.js', ['session.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/kiosk-content.js', ['kiosk-content.js', 'text/javascript; charset=utf-8']],
  ['/scan-feedback.js', ['scan-feedback.js', 'text/javascript; charset=utf-8']],
  ['/camera.js', ['camera.js', 'text/javascript; charset=utf-8']],
  ['/wake-lock.js', ['wake-lock.js', 'text/javascript; charset=utf-8']],
  ['/qr-worker.js', ['qr-worker.js', 'text/javascript; charset=utf-8']],
  ['/vendor/jsqr.js', ['../node_modules/jsqr/dist/jsQR.js', 'text/javascript; charset=utf-8']],
  ['/storage.js', ['storage.js', 'text/javascript; charset=utf-8']],
  ['/attendance-ui.js', ['attendance-ui.js', 'text/javascript; charset=utf-8']],
  ['/ticket.js', ['ticket.js', 'text/javascript; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
].map(([url, [file, type]]) => [url, { type, body: readFileSync(new URL(`./public/${file}`, import.meta.url)) }]));

// Keep kiosk startup compatible with devices still controlled by the previous service worker.
for (const path of ['/styles.css', '/app.js', '/camera.js', '/kiosk-content.js', '/scan-feedback.js', '/session.js', '/storage.js', '/ticket.js', '/wake-lock.js']) {
  assets.set(`/kiosk-assets${path}`, assets.get(path));
}

const assetHash = createHash('sha256');
for (const asset of assets.values()) assetHash.update(asset.body);
const cacheName = `event-scanner-${assetHash.digest('hex').slice(0, 16)}`;
const worker = assets.get('/sw.js');
worker.body = Buffer.concat([Buffer.from(`const CACHE_NAME = ${JSON.stringify(cacheName)};\n`), worker.body]);

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

const server = createServer(async (request, response) => {
  const [path, query] = (request.url ?? '/').split('?');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Permissions-Policy', 'camera=(self), microphone=(), screen-wake-lock=(self)');
  const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
  response.setHeader('Content-Security-Policy', path === '/kiosk' ? `${policy}; img-src 'self' blob:` : policy);

  try {
    if (path === '/kiosk-content' && ['GET', 'HEAD'].includes(request.method)) {
      return await sendKioskContent(request, response);
    }
    const role = /^\/api\/session\/(operator|admin)$/.exec(path)?.[1];
    if (role && request.method === 'GET') {
      return json(response, 200, access.requireSession(request, role));
    }
    if (role && request.method === 'POST') {
      const body = await readJson(request, 1024);
      return json(response, 200, access.unlock(request, response, role, body?.pin));
    }
    if (role && request.method === 'DELETE') {
      await readJson(request, 1024);
      access.lock(request, response, role);
      return json(response, 200, { ok: true });
    }
    if(path.startsWith('/api/admin/agentbook')) {
      access.requireSession(request,'admin');
      if(path==='/api/admin/agentbook' && request.method==='GET')
        return json(response,200,{...batchAdmin.state(),worker:attendance.state(),automatic:automatic.state(),eventIds:[...access.allowedEvents]});
      if(path==='/api/admin/agentbook/batches' && request.method==='GET')
        return json(response,200,{batches:scans.attendanceBatches()});
      if(path==='/api/admin/agentbook/preview' && request.method==='POST') {
        const body=await readJson(request,1024);
        return json(response,201,scans.previewAttendanceBatch(body?.eventId));
      }
      if(path==='/api/admin/agentbook/connect' && request.method==='POST') {
        await readJson(request,1024);batchAdmin.connect();
        return json(response,202,batchAdmin.state());
      }
      const batchRoute=/^\/api\/admin\/agentbook\/batches\/([a-f0-9-]{36})(\/start)?$/.exec(path);
      if(batchRoute && !batchRoute[2] && request.method==='GET')
        return json(response,200,scans.attendanceBatch(batchRoute[1]));
      if(batchRoute?.[2] && request.method==='POST') {
        const body=await readJson(request,1024);batchAdmin.start(batchRoute[1],body?.confirmation);
        return json(response,202,scans.attendanceBatch(batchRoute[1]));
      }
    }
    if(path==='/api/admin/attendance' && request.method==='GET') {
      access.requireSession(request,'admin');
      return json(response,200,attendance.state());
    }
    if(path==='/api/admin/attendance/resume' && request.method==='POST') {
      access.requireSession(request,'admin');
      await readJson(request,1024);
      const state=attendance.state();
      if(state.mode==='off'||state.busy||batchAdmin.state().busy)return json(response,409,{error:'AgentBook is disabled or busy.'});
      void attendance.resume();
      return json(response,202,attendance.state());
    }
    if(request.method==='POST' && path==='/api/attendance/status') {
      access.requireSession(request,'admin');
      const body=await readJson(request,4096);
      return json(response,200,{mode:agentbookMode,writesEnabled:agentbookMode==='live',results:scans.attendanceStatus(body?.ids)});
    }
    if (request.method === 'POST' && path === '/api/scans') {
      access.requireSession(request, 'operator');
      const body = await readJson(request, 64 * 1024);
      return json(response, 200, { results: scans.saveBatch(body?.scans) });
    }
    if (request.method === 'GET' && path === '/api/admin/scans') {
      access.requireSession(request, 'admin');
      return json(response, 200, scans.page(new URLSearchParams(query)));
    }
    if (request.method === 'GET' && path === '/api/admin/stats') {
      access.requireSession(request, 'admin');
      return json(response, 200, scans.stats(new URLSearchParams(query)));
    }
    if (request.method === 'DELETE' && path === '/api/admin/scans') {
      access.requireSession(request, 'admin');
      const body = await readJson(request, 1024);
      access.requireSession(request, 'admin');
      if (body?.confirmation !== CLEAR_LOG_CONFIRMATION) {
        throw new RequestError(400, `Type ${CLEAR_LOG_CONFIRMATION} to confirm.`);
      }
      access.verifyPin(response, 'admin', body.pin, 403);
      return json(response, 200, scans.clear(body.latestId));
    }
    if (request.method === 'GET' && path === '/api/status') {
      return json(response, 200, { ok: true });
    }
    if (request.method === 'GET' && path === '/api/scans.csv') {
      access.requireSession(request, 'admin');
      response.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="ticket-scans.csv"',
      });
      await pipeline(Readable.from(scans.csv()), response);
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

for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{
  stopAdapters();
  server.close();
  process.exit(0);
});
