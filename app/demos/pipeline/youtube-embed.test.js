import { describe, expect, it } from 'vitest';
import { readPlayerMessage } from './youtube-embed';

describe('readPlayerMessage', () => {
  it('hears a player start, in either form YouTube sends', () => {
    expect(readPlayerMessage('{"event":"onStateChange","info":1}')).toEqual('playing');
    expect(
      readPlayerMessage({ event: 'infoDelivery', info: { playerState: 1 } })
    ).toEqual('playing');
  });

  it('hears that the owner keeps a video on YouTube', () => {
    expect(readPlayerMessage('{"event":"onError","info":150}')).toEqual('blocked');
    expect(readPlayerMessage('{"event":"onError","info":101}')).toEqual('blocked');
  });

  it('tells a loading player from one waiting for a click', () => {
    expect(readPlayerMessage('{"event":"onStateChange","info":3}')).toBe('buffering');
    expect(readPlayerMessage('{"event":"onStateChange","info":-1}')).toBe('idle');
    expect(
      readPlayerMessage('{"event":"initialDelivery","info":{"playerState":5}}')
    ).toBe('idle');
  });

  it('ignores everything else', () => {
    for (const raw of [
      '',
      'hello',
      '{"event":"onReady"}',
      '{"event":"onError","info":5}',
      null,
    ])
      expect(readPlayerMessage(raw)).toBeNull();
  });
});
