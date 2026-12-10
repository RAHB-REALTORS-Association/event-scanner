// The server prepends a cache name derived from the deployed application files.
const SHELL = ['/', '/kiosk', '/styles.css', '/app.js', '/storage.js', '/ticket.js', '/camera.js', '/kiosk-content.js', '/scan-feedback.js', '/wake-lock.js', '/qr-worker.js', '/vendor/jsqr.js', '/session.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('event-scanner-') && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const path = url.pathname.replace(/^\/kiosk-assets\//, '/');
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(path) ?? fetch(event.request);
  })());
});
