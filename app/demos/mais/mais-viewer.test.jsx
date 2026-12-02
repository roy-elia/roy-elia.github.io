import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuickTry } from './mais-demo';
import MaisDemo from './mais-demo';
import { DEMO_URL, LIVE_URL, MaisViewer, isFrameEscape, liveStatus } from './mais-viewer';

// The pressed mode button (the quick try's example chips use aria-pressed too)
const pressed = html =>
  [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</g)]
    .map(m => m[1])
    .filter(label => ['Live', 'Quick try'].includes(label));

describe('MaisViewer modes', () => {
  it('opens on Live, with no iframe until the browser measures the screen', () => {
    const html = renderToString(<MaisDemo />);
    expect(pressed(html)).toEqual(['Live']);
    expect(html).toContain('Loading the live site');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('Enter a Reddit-style comment');
  });

  it('links the live site in a new tab', () => {
    const html = renderToString(<MaisDemo />);
    expect(html).toMatch(new RegExp(`href="${LIVE_URL}"[^>]*target="_blank"`));
    expect(html).toContain('Open in new tab');
  });

  it('tells the visitor where the sample goes, and copying it scrolls the site to the demo box', () => {
    const html = renderToString(<MaisDemo />);
    expect(html).toContain('demo box');
    expect(html).toContain('Copy &amp; go to the demo box ↑');
    expect(DEMO_URL).toBe(`${LIVE_URL}/#demo`);
  });

  it('warns that the model may be asleep', () => {
    expect(renderToString(<MaisDemo />)).toMatch(/sleeps on a free host/);
  });

  it('Quick try shows the in-page form', () => {
    const html = renderToString(<MaisViewer initialMode="quick" QuickTry={QuickTry} />);
    expect(pressed(html)).toEqual(['Quick try']);
    expect(html).toContain('Enter a Reddit-style comment');
    expect(html).toContain('Predict Year');
    expect(html).not.toContain('Loading the live site');
  });
});

describe('liveStatus', () => {
  it('a load makes the site ready', () => {
    expect(liveStatus('loading', 'load')).toBe('ready');
  });

  it('no load in time offers the fallback, and a late load still wins', () => {
    const slow = liveStatus('loading', 'timeout');
    expect(slow).toBe('slow');
    expect(liveStatus(slow, 'load')).toBe('ready');
  });

  it('the timer firing after a load changes nothing', () => {
    expect(liveStatus('ready', 'timeout')).toBe('ready');
  });

  it('an unreachable server fails even a frame that fired load (the browser error page)', () => {
    expect(liveStatus('ready', 'unreachable')).toBe('failed');
    expect(liveStatus('loading', 'unreachable')).toBe('failed');
    expect(liveStatus('slow', 'unreachable')).toBe('failed');
  });

  it('an error fails a loading frame but not a loaded one', () => {
    expect(liveStatus('loading', 'error')).toBe('failed');
    expect(liveStatus('slow', 'error')).toBe('failed');
    expect(liveStatus('ready', 'error')).toBe('ready');
    expect(liveStatus('failed', 'load')).toBe('failed');
  });
});

describe('isFrameEscape', () => {
  const frame = {};
  const origin = new URL(LIVE_URL).origin;
  const message = { type: 'chronolex:escape' };

  it('accepts the live site frame telling us Esc was pressed', () => {
    expect(isFrameEscape({ source: frame, origin, data: message }, frame)).toBe(true);
  });

  it('ignores another window, another origin, another message, or no frame', () => {
    expect(isFrameEscape({ source: {}, origin, data: message }, frame)).toBe(false);
    expect(isFrameEscape({ source: frame, origin: 'https://evil.example', data: message }, frame)).toBe(false);
    expect(isFrameEscape({ source: frame, origin, data: { type: 'other' } }, frame)).toBe(false);
    expect(isFrameEscape({ source: frame, origin, data: null }, frame)).toBe(false);
    expect(isFrameEscape({ source: undefined, origin, data: message }, undefined)).toBe(false);
  });
});
