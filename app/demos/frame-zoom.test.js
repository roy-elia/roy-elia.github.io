import { describe, expect, it } from 'vitest';
import { frameWidthWrong, isWebKit } from './frame-zoom';

const UA = {
  iosSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  macChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:133.0) Gecko/20100101 Firefox/133.0',
};

describe('isWebKit', () => {
  it('flags Safari and every iOS browser', () => {
    expect(isWebKit(UA.iosSafari)).toBe(true);
    expect(isWebKit(UA.iosChrome)).toBe(true);
    expect(isWebKit(UA.macSafari)).toBe(true);
  });
  it('leaves Chromium and Firefox on zoom', () => {
    expect(isWebKit(UA.macChrome)).toBe(false);
    expect(isWebKit(UA.androidChrome)).toBe(false);
    expect(isWebKit(UA.firefox)).toBe(false);
  });
});

describe('frameWidthWrong', () => {
  const doc = (inner, client) => ({
    defaultView: { innerWidth: inner },
    documentElement: { clientWidth: client },
  });
  it('catches a page laid out at the zoomed width', () => {
    // WebKit: innerWidth keeps 390, the layout is 206
    expect(frameWidthWrong(doc(390, 206), 390)).toBe(true);
  });
  it('accepts a page at its own width', () => {
    expect(frameWidthWrong(doc(390, 390), 390)).toBe(false);
    expect(frameWidthWrong(doc(1440, 1439), 1440)).toBe(false);
  });
});
