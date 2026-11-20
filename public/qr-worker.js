importScripts('/vendor/jsqr.js');

self.addEventListener('message', ({ data: { data, width, height } }) => {
  const code = self.jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  self.postMessage(code?.data ?? null);
});
