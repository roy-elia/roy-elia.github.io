import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuickTry } from './mais-demo';
import MaisDemo from './mais-demo';
import { LIVE_URL, MaisViewer, liveStatus } from './mais-viewer';

const pressed = html =>
  [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</g)].map(m => m[1]);

describe('MaisViewer modes', () => {
  it('opens on Live, with no iframe until the browser measures the screen', () => {
    const html = renderToString(<MaisDemo />);
    expect(pressed(html)).toEqual(['Live']);
    expect(html).toContain('Loading the live site');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('Guess the year');
  });

  it('links the live site in a new tab', () => {
    const html = renderToString(<MaisDemo />);
    expect(html).toMatch(new RegExp(`href="${LIVE_URL}"[^>]*target="_blank"`));
    expect(html).toContain('Open in new tab');
  });

  it('warns that the model may be asleep', () => {
    expect(renderToString(<MaisDemo />)).toMatch(/sleeps on a free host/);
  });

  it('Quick try shows the in-page form', () => {
    const html = renderToString(<MaisViewer initialMode="quick" QuickTry={QuickTry} />);
    expect(pressed(html)).toEqual(['Quick try']);
    expect(html).toContain('Guess the year');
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

  it('an error fails a loading frame but not a loaded one', () => {
    expect(liveStatus('loading', 'error')).toBe('failed');
    expect(liveStatus('slow', 'error')).toBe('failed');
    expect(liveStatus('ready', 'error')).toBe('ready');
    expect(liveStatus('failed', 'load')).toBe('failed');
  });
});
