import { describe, expect, it } from 'vitest';
import { encodeBmp, encodeIco, encodeTga, encodeTiff } from './encode';

// One red and one half-clear blue pixel
const image = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 128]) };

describe('encoders', () => {
  it('writes a BMP with BGRA rows from the top', () => {
    const out = encodeBmp(image);
    expect([out[0], out[1]]).toEqual([0x42, 0x4d]);
    expect(new DataView(out.buffer).getInt32(22, true)).toBe(-1);
    expect([...out.slice(54)]).toEqual([0, 0, 255, 255, 255, 0, 0, 128]);
  });

  it('writes a true-colour TGA', () => {
    const out = encodeTga(image);
    expect(out[2]).toBe(2);
    expect(out[12]).toBe(2);
    expect([...out.slice(18, 22)]).toEqual([0, 0, 255, 255]);
  });

  it('writes a TIFF whose strip holds the pixels', () => {
    const out = encodeTiff(image);
    expect([...out.slice(0, 4)]).toEqual([0x49, 0x49, 42, 0]);
    expect([...out.slice(-8)]).toEqual([...image.data]);
  });

  it('wraps a PNG in an ICO', () => {
    const out = encodeIco(new Uint8Array([137, 80, 78, 71]), 256, 32);
    expect([out[2], out[4], out[6], out[7]]).toEqual([1, 1, 0, 32]);
    expect([...out.slice(22)]).toEqual([137, 80, 78, 71]);
  });
});
