import { describe, expect, it } from 'vitest';
import { mergeRealIds } from './real-clips.mjs';

const order = ['iris', 'clipper', 'roy-flow'];

describe('mergeRealIds', () => {
  it('keeps clips encoded on another machine while their mp4 exists', () => {
    const exists = id => id === 'iris';
    expect(mergeRealIds(order, ['iris'], ['clipper'], exists)).toEqual(['iris', 'clipper']);
  });

  it('drops a listed clip whose mp4 is gone', () => {
    expect(mergeRealIds(order, ['iris', 'roy-flow'], [], id => id === 'iris')).toEqual(['iris']);
  });

  it('ignores unknown ids', () => {
    expect(mergeRealIds(order, ['casa'], [], () => true)).toEqual([]);
  });
});
