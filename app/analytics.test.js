import { describe, expect, it } from 'vitest';
import { analyticsScript, clickEvent, trackingSwitch } from './analytics';

describe('clickEvent', () => {
  it('names the clicks worth counting', () => {
    expect(clickEvent('/roy-elia-resume.pdf')).toBe('resume-download');
    expect(clickEvent('mailto:someone@example.com')).toBe('email-click');
    expect(clickEvent('https://www.linkedin.com/in/royelia')).toBe('linkedin-click');
    expect(clickEvent('https://github.com/roy-elia')).toBe('github-click');
  });

  it('ignores other links', () => {
    expect(clickEvent('/demo/casa')).toBe(null);
    expect(clickEvent('')).toBe(null);
    expect(clickEvent(undefined)).toBe(null);
  });
});

describe('analyticsScript', () => {
  it('is empty without a website id', () => {
    expect(analyticsScript('')).toBe('');
    expect(analyticsScript(undefined)).toBe('');
  });

  it('is valid JavaScript that carries the id and stays off for automation', () => {
    const script = analyticsScript('abc-123');
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain('"abc-123"');
    expect(script).toContain('navigator.webdriver');
    expect(script).toContain('cloud.umami.is/script.js');
  });
});

describe('trackingSwitch', () => {
  it('reads the owner switch from the query string', () => {
    expect(trackingSwitch('?notrack')).toBe('off');
    expect(trackingSwitch('?notrack=1&x=2')).toBe('off');
    expect(trackingSwitch('?track')).toBe('on');
    expect(trackingSwitch('?ref=linkedin')).toBe(null);
    expect(trackingSwitch('')).toBe(null);
  });
});
