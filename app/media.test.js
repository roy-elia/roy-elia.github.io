import { describe, expect, it } from 'vitest';
import { casaPages, loops, real } from './media';

describe('media manifest', () => {
  it('casaPages has the five pages in order with exact URLs', () => {
    expect(casaPages.map(p => p.url)).toEqual([
      'https://casadilumo.com/products/phoenix-floor-lamp',
      'https://casadilumo.com/products/apollo-floor-lamp',
      'https://casadilumo.com/products/infinity-cube',
      'https://casadilumo.com/products/infinity-octamirror',
      'https://casadilumo.com/products/calini-coffee-table',
    ]);
    expect(casaPages.map(p => p.name)).toEqual([
      'Phoenix Floor Lamp',
      'Apōllō Floor Lamp',
      'Infinity Cube',
      'Infinity OctaMirror',
      'Calini Coffee Table',
    ]);
    for (const p of casaPages) {
      expect(p.note).toBeNull();
      expect(p.desktop.captureHeight).toBeGreaterThan(0);
      expect(p.mobile.captureHeight).toBeGreaterThan(0);
      // Phones and narrow frames decode a 720 px copy of the 1440 px desktop capture
      expect(p.desktop.captureSmall).toBe(`/media/casa/${p.handle}-desktop-capture-720.jpg`);
      expect(p.mobile.captureSmall).toBeNull();
    }
  });

  it('loops only use known keys', () => {
    const allowed = ['casa-laptop', 'casa-phone', 'pipeline-laptop', 'pipeline-phone', 'mais', 'iris', 'clipper'];
    for (const key of Object.keys(loops)) expect(allowed).toContain(key);
    expect(Object.keys(loops).sort()).toEqual([...allowed].sort());
    for (const key of Object.keys(real)) expect(['iris', 'clipper', 'pipeline-telegram']).toContain(key);
  });

  it('every laptop loop, and every page of the Casa laptop playlist, has a small copy', () => {
    for (const key of ['casa-laptop', 'pipeline-laptop', 'mais', 'iris', 'clipper']) {
      const { mp4, webm, small } = loops[key];
      expect(small).toEqual({
        mp4: mp4.replace(/\.mp4$/, '-small.mp4'),
        webm: webm.replace(/\.webm$/, '-small.webm'),
      });
    }
    for (const item of loops['casa-laptop'].playlist) {
      expect(item.small.mp4).toBe(item.mp4.replace(/\.mp4$/, '-small.mp4'));
    }
    // Phone screens play their own phone-sized clips
    for (const key of ['casa-phone', 'pipeline-phone']) expect(loops[key].small).toBeUndefined();
    for (const item of loops['casa-phone'].playlist) expect(item.small).toBeUndefined();
  });
});
