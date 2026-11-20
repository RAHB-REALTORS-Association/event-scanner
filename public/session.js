export async function requestJson(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(body?.error ?? 'The scanner server could not complete the request.');
      error.status = response.status;
      throw error;
    }
    if (!body) throw new Error('The scanner server returned an unexpected response.');
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

export function sendJson(method, body) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function bindUnlock(form, message, role, onUnlock) {
  const pin = form.querySelector('input');
  const button = form.querySelector('button');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    message.textContent = '';
    try {
      const session = await requestJson(`/api/session/${role}`, sendJson('POST', { pin: pin.value }));
      form.reset();
      onUnlock(session);
    } catch (error) {
      message.textContent = error.status ? error.message : 'Connect to the server and try again.';
      pin.select();
    } finally {
      button.disabled = false;
    }
  });
}
