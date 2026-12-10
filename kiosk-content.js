import { createHash } from 'node:crypto';
import { open, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const MAX_BYTES = 8 * 1024 * 1024;
const REFRESH_MS = 30_000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function imageType(body) {
  if (body.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (body.toString('ascii', 0, 4) === 'RIFF' && body.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw new Error('Kiosk content must be a PNG, JPEG, or WebP image.');
}

async function readMountedImage(dataDir, source) {
  const root = await realpath(dataDir);
  const path = await realpath(resolve(dataDir, source));
  const location = relative(root, path);
  if (isAbsolute(location) || location === '..' || location.startsWith(`..${sep}`)) {
    throw new Error('Kiosk content files must be inside DATA_DIR.');
  }
  const file = await open(path, 'r');
  try {
    const stats = await file.stat();
    const { size } = stats;
    if (!stats.isFile() || !size || size > MAX_BYTES) throw new Error('Invalid kiosk image file.');
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await file.read(buffer);
    if (bytesRead !== size) throw new Error('Kiosk image changed during read.');
    return buffer;
  } finally {
    await file.close();
  }
}

async function readHostedImage(url) {
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Kiosk image URLs must use HTTPS.');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok || !response.body) throw new Error('Kiosk image request failed.');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('Kiosk image exceeds the size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export function createKioskContent(dataDir, source) {
  const location = source?.trim();
  const url = location ? URL.parse(location) : null;
  let current;
  let expiresAt = 0;

  async function load() {
    const body = await (url ? readHostedImage(url) : readMountedImage(dataDir, location));
    return { body, type: imageType(body), etag: `"${createHash('sha256').update(body).digest('hex')}"` };
  }

  return async (request, response) => {
    if (!location) {
      response.writeHead(204).end();
      return;
    }
    if (Date.now() >= expiresAt) {
      // Share one refresh across all kiosks, including when the source is unavailable.
      expiresAt = Date.now() + REFRESH_MS;
      current = load().catch(() => null);
    }
    const asset = await current;
    if (!asset) {
      response.writeHead(503).end();
      return;
    }
    if (request.headers['if-none-match'] === asset.etag) {
      response.writeHead(304, { ETag: asset.etag }).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.body.length,
      ETag: asset.etag,
    }).end(request.method === 'HEAD' ? undefined : asset.body);
  };
}
