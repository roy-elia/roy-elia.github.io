import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chapters as clipperChapters, captions as clipperCaptions } from '../clipper/clipper-demo';
import { clipperClip, irisClip } from './footage';
import { activeIndex, formatTime } from './footage-player';
import { captions as irisCaptions, chapters as irisChapters } from './iris-demo';

const LIMIT = 1_572_864;
const publicFile = path => new URL(`../../../public${path}`, import.meta.url);

describe('footage player', () => {
  it('finds the chapter playing at a time', () => {
    expect(activeIndex(irisChapters, 0)).toBe(0);
    expect(activeIndex(irisChapters, irisChapters[1].start)).toBe(1);
    expect(activeIndex(irisChapters, 99)).toBe(irisChapters.length - 1);
    expect(formatTime(7.9)).toBe('0:07');
    expect(formatTime(70.8)).toBe('1:10');
  });

  for (const [name, clip, chapters, captions, count] of [
    ['iris', irisClip, irisChapters, irisCaptions, 6],
    ['clipper', clipperClip, clipperChapters, clipperCaptions, 7],
  ]) {
    it(`${name}: ${count} chapters and captions inside the clip, in order`, () => {
      expect(chapters).toHaveLength(count);
      for (const list of [chapters, captions]) {
        expect(list[0].start).toBe(0);
        list.forEach((entry, i) => {
          expect(entry.start).toBeLessThan(clip.duration);
          if (i) expect(entry.start).toBeGreaterThan(list[i - 1].start);
        });
      }
    });

    it(`${name}: parts run back to back, break at every chapter, and stay short`, () => {
      expect(clip.parts[0].start).toBe(0);
      clip.parts.forEach((part, i) => {
        expect(part.duration).toBeGreaterThan(0);
        expect(part.duration).toBeLessThanOrEqual(10.5);
        if (i) expect(part.start).toBeCloseTo(clip.parts[i - 1].start + clip.parts[i - 1].duration, 5);
      });
      const starts = clip.parts.map(part => part.start);
      for (const c of chapters) expect(starts).toContain(c.start);
    });

    it(`${name}: clip files exist and stay under 1.5 MB`, () => {
      for (const path of [clip.poster, ...clip.parts.flatMap(part => [part.webm, part.mp4])]) {
        const file = publicFile(path);
        expect(existsSync(file), path).toBe(true);
        expect(statSync(file).size, path).toBeLessThan(LIMIT);
      }
    });
  }
});
