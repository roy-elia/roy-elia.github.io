import { afterEach, describe, expect, it, vi } from 'vitest';
import { predictYear, waitForYear } from './mais-api';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

describe('waitForYear', () => {
  const answers = year => ({ ok: true, status: 200, json: async () => ({ predicted_year: year }) });
  // A server that takes the request and never answers, until it is aborted
  const silent = (url, { signal }) =>
    new Promise((resolve, reject) =>
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    );

  it('asks again while the server wakes, and gives its answer', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce(answers(2009));
    vi.stubGlobal('fetch', fetchMock);
    const year = waitForYear('hello');
    await vi.advanceTimersByTimeAsync(5000);
    await expect(year).resolves.toEqual({ year: 2009 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is still waiting at 50 seconds and gives up at about a minute', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(silent));
    const settled = vi.fn();
    const year = waitForYear('hello');
    year.then(settled, settled);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(11_000);
    await expect(year).rejects.toThrow('waking');
  });

  it('stops at once, and asks no more, when it is cancelled', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const year = waitForYear('hello', { signal: controller.signal });
    year.catch(() => {});
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(year).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
