import { afterEach, describe, expect, it, vi } from 'vitest';
import { predictYear, probeLiveSite, resetWarmForTests, warmMais } from './mais-api';

afterEach(() => vi.unstubAllGlobals());

describe('predictYear', () => {
  it('returns the predicted year', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ predicted_year: 2012 }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(predictYear('hello')).resolves.toEqual({ year: 2012 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://maisproject.onrender.com/predict');
    expect(JSON.parse(init.body)).toEqual({ text: 'hello' });
  });

  it('rejects with waking on 503', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(predictYear('hello')).rejects.toThrow('waking');
  });

  it('rejects with waking when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    await expect(predictYear('hello')).rejects.toThrow('waking');
  });

  it('rejects text over 2000 characters without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(predictYear('a'.repeat(2001))).rejects.toThrow('too-long');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('warmMais', () => {
  it('pings the live health route once, without CORS', () => {
    resetWarmForTests();
    const fetchMock = vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch', fetchMock);
    warmMais();
    warmMais();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://mais-frontend-psi.vercel.app/api/health');
    expect(init.mode).toBe('no-cors');
  });
});

describe('probeLiveSite', () => {
  it('is true when the site answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ type: 'opaque' }));
    await expect(probeLiveSite()).resolves.toBe(true);
  });

  it('is false on a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('blocked')));
    await expect(probeLiveSite()).resolves.toBe(false);
  });

  it('is false after the timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url, { signal }) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(new Error('abort')))
          )
      )
    );
    const result = probeLiveSite({ timeoutMs: 100 });
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toBe(false);
    vi.useRealTimers();
  });
});
