const CONTENT_PATH = '/kiosk-content';
const CONTENT_CACHE = 'event-scanner:kiosk-content';
const REFRESH_MS = 60_000;

export function setupKioskContent(panel) {
  const image = panel.querySelector('img');
  const placeholder = panel.querySelector('.kiosk-content-placeholder');
  let active = false;
  let refreshing = false;
  let displayedUrl;
  let etag;

  async function display(response) {
    const url = URL.createObjectURL(await response.blob());
    const candidate = new Image();
    candidate.src = url;
    try {
      await candidate.decode();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    if (displayedUrl) URL.revokeObjectURL(displayedUrl);
    displayedUrl = url;
    etag = response.headers.get('ETag');
    image.src = url;
    image.hidden = false;
    placeholder.hidden = true;
  }

  async function refresh() {
    if (!active || refreshing || document.hidden) return;
    refreshing = true;
    try {
      const cache = await globalThis.caches?.open(CONTENT_CACHE).catch(() => null);
      if (!displayedUrl) {
        const cached = await cache?.match(CONTENT_PATH).catch(() => null);
        if (cached) await display(cached).catch(() => {});
      }
      const response = await fetch(CONTENT_PATH, {
        cache: 'no-store',
        headers: etag ? { 'If-None-Match': etag } : {},
        signal: AbortSignal.timeout(8000),
      });
      if (response.status === 204) {
        if (displayedUrl) URL.revokeObjectURL(displayedUrl);
        displayedUrl = etag = undefined;
        image.hidden = true;
        image.removeAttribute('src');
        placeholder.hidden = false;
        await cache?.delete(CONTENT_PATH);
      } else if (response.status === 200) {
        const copy = cache && response.clone();
        await display(response);
        if (copy) await cache.put(CONTENT_PATH, copy);
      }
    } catch {
      // Keep displaying the last image if the network, source, or browser cache fails.
    } finally {
      refreshing = false;
    }
  }

  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, REFRESH_MS);
  return (enabled) => {
    active = enabled;
    void refresh();
  };
}
