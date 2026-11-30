const ENDPOINT = 'https://maisproject.onrender.com/predict';
const MAX_LENGTH = 2000;
const TIMEOUT_MS = 9000;

export async function predictYear(text, { signal } = {}) {
  if (text.length > MAX_LENGTH) throw new Error('too-long');

  // Combine the caller's signal with a timeout by hand: AbortSignal.any is
  // missing on Safari before 17.4.
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const cleanUp = () => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  };

  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
  } catch {
    cleanUp();
    throw new Error('waking');
  }

  if (!response.ok) {
    cleanUp();
    throw new Error('waking');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('waking');
  } finally {
    cleanUp();
  }
  if (!Number.isFinite(data?.predicted_year)) throw new Error('waking');
  return { year: data.predicted_year };
}

export const LIVE_URL = 'https://mais-frontend-psi.vercel.app';

// The live site's own health route proxies to the model on Render, which sleeps on the free
// tier. One opaque GET (no-cors: no preflight, nothing read back) starts it waking while the
// visitor is still on the way to the demo. Once per page load.
let warmed = false;
export function warmMais() {
  if (warmed || typeof fetch !== 'function') return;
  warmed = true;
  fetch(`${LIVE_URL}/api/health`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
}

// A cross-origin iframe fires `load` even for the browser's own error page, so `load` alone
// cannot tell a working site from a dead one. This resolves true when the site answers at
// all (an opaque response is enough) and false on a network failure or after `timeoutMs`.
export async function probeLiveSite({ timeoutMs = 8000, signal } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  try {
    await fetch(`${LIVE_URL}/mcgill-logo.png`, {
      mode: 'no-cors',
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function resetWarmForTests() {
  warmed = false;
}
