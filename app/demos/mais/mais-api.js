const ENDPOINT = 'https://maisproject.onrender.com/predict';
const MAX_LENGTH = 2000;
// The free host sleeps when idle: its first answer can take about a minute
export const TIMEOUT_MS = 60_000;
// Between asks while it wakes
const RETRY_MS = 5000;

export async function predictYear(text, { signal, timeout = TIMEOUT_MS } = {}) {
  if (text.length > MAX_LENGTH) throw new Error('too-long');

  // Combine the caller's signal with a timeout by hand: AbortSignal.any is
  // missing on Safari before 17.4.
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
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

// Ask until the model answers. A host that is waking may refuse at first, so a refusal is
// asked again after a pause, up to about a minute in all; then 'waking' is thrown.
export async function waitForYear(text, { signal } = {}) {
  const giveUp = Date.now() + TIMEOUT_MS;
  for (;;) {
    try {
      return await predictYear(text, { signal, timeout: giveUp - Date.now() });
    } catch (error) {
      if (signal?.aborted || error.message !== 'waking') throw error;
      if (Date.now() + RETRY_MS >= giveUp) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, RETRY_MS));
    if (signal?.aborted) throw new Error('waking');
  }
}
