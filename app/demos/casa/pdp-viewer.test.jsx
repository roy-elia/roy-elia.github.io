import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PdpViewer } from './pdp-viewer';

const ids = html => [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);

describe('PdpViewer ids', () => {
  it('two mounted viewers never share an id', () => {
    const html = renderToString(
      <>
        <PdpViewer />
        <PdpViewer />
      </>
    );
    const all = ids(html);
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all).size).toBe(all.length);
  });

  it('the tabpanel and the selected tab point at each other', () => {
    const html = renderToString(<PdpViewer />);
    const panel = html.match(/<div[^>]*role="tabpanel"[^>]*>/)[0];
    const panelId = panel.match(/\sid="([^"]+)"/)[1];
    const labelledBy = panel.match(/aria-labelledby="([^"]+)"/)[1];
    const tab = html.match(/<button[^>]*aria-selected="true"[^>]*>/)[0];
    expect(tab).toContain(`id="${labelledBy}"`);
    expect(tab).toContain(`aria-controls="${panelId}"`);
  });

  it('links the store pages beyond the five, outside the tabs', () => {
    const html = renderToString(<PdpViewer />);
    const tablist = html.match(/<div[^>]*role="tablist"[^>]*>[\s\S]*?<\/div>/)[0];
    expect(tablist).not.toContain('<a');
    const link = html.match(/<a[^>]*href="https:\/\/casadilumo\.com\/collections\/all"[^>]*>([\s\S]*?)<\/a>/);
    expect(link[1].replace(/<!-- -->/g, '')).toBe('+126 more product pages on the store');
    expect(link[0]).toContain('rel="noopener noreferrer"');
  });
});
