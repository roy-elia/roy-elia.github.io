import { describe, expect, it } from 'vitest';
import * as args from './media-args';

describe('converter commands', () => {
  it('chains atempo past 2x', () => {
    expect(args.tempo(4)).toBe('atempo=2,atempo=2');
    expect(args.tempo(0.5)).toBe('atempo=0.5');
  });

  it('keeps crop sizes even and boxes as shares of the frame', () => {
    expect(args.cropFilter({ x: 0.1, y: 0, w: 0.5, h: 1 })).toBe('crop=trunc(iw*0.5000/2)*2:trunc(ih*1.0000/2)*2:iw*0.1000:ih*0.0000');
    expect(args.redactFilter([{ x: 0, y: 0, w: 0.2, h: 0.2 }])).toContain('drawbox=x=iw*0.0000');
  });

  it('bleeps only the chosen stretch', () => {
    expect(args.bleepFilter(1, 2, 8)).toContain("volume=0:enable='between(t,1.00,2.00)'");
    expect(args.bleepFilter(1, 2, 8)).toContain('duration=8.00');
  });

  it('picks codecs by petal', () => {
    expect(args.videoArgs('to-webm')).toContain('libvpx');
    expect(args.videoArgs('to-mov')).toContain('libx264');
  });
});
