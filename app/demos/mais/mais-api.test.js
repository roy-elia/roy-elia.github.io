import { afterEach, describe, expect, it, vi } from 'vitest';
import { predictYear } from './mais-api';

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
