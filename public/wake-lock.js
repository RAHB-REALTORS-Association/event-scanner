const RETRY_DELAY = 15_000;

export function setupWakeLock(status) {
  let active = false;
  let requesting = false;
  let sentinel;
  let retry;

  function report(message) {
    status.hidden = !active;
    if (status.textContent !== message) status.textContent = message;
  }

  function retryWhenVisible() {
    if (!active || document.hidden || retry) return;
    retry = setTimeout(() => {
      retry = undefined;
      void request();
    }, RETRY_DELAY);
  }

  async function request() {
    if (!active || document.hidden || requesting || (sentinel && !sentinel.released)) return;
    if (!navigator.wakeLock?.request) {
      report('Keep-awake unavailable');
      return;
    }
    clearTimeout(retry);
    retry = undefined;
    requesting = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!active || document.hidden) {
        await lock.release();
        return;
      }
      sentinel = lock;
      if (lock.released) {
        report('Keep-awake paused');
        retryWhenVisible();
        return;
      }
      report('Screen kept awake');
      lock.addEventListener('release', () => {
        if (sentinel !== lock) return;
        sentinel = undefined;
        report('Keep-awake paused');
        retryWhenVisible();
      }, { once: true });
    } catch {
      if (active) report('Keep-awake unavailable');
      retryWhenVisible();
    } finally {
      requesting = false;
    }
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) void request(); });

  return (enabled) => {
    active = enabled;
    if (active) {
      report('Requesting keep-awake…');
      void request();
    } else {
      clearTimeout(retry);
      retry = undefined;
      const lock = sentinel;
      sentinel = undefined;
      if (lock && !lock.released) void lock.release().catch(() => {});
      report('');
    }
  };
}
