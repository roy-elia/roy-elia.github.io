import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PipelineViewer, SHORT, ShortPlayer, embedSrc } from './pipeline-viewer';

const clip = { mp4: '/media/pipeline-telegram-real.mp4', webm: '/media/pipeline-telegram-real.webm' };
const pressed = html =>
  [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</g)].map(match => match[1]);

describe('PipelineViewer modes', () => {
  it('opens on the top Short, with only the thumbnail loaded', () => {
    const html = renderToString(<PipelineViewer telegramClip={null} />);
    expect(pressed(html)).toEqual(['Top Short']);
    expect(html).toContain('aria-label="View"');
    expect(html).toContain(SHORT.poster);
    expect(html).not.toContain('<iframe');
    expect(html).toContain(SHORT.title);
    expect(html).toContain('Open on YouTube');
  });

  it('captions the Short accurately', () => {
    const html = renderToString(<PipelineViewer telegramClip={null} />);
    expect(SHORT.caption).toBe(
      'Most-viewed Short on @AlcarazAttack, the channel this pipeline runs · 1.5M views'
    );
    expect(html).toContain('Most-viewed Short on @AlcarazAttack, the channel this pipeline runs');
    expect(html).not.toMatch(/5\.4M|290\+/);
  });

  it('falls back to the scripted chat until the Telegram recording exists', () => {
    const html = renderToString(<PipelineViewer initialMode="telegram" telegramClip={null} />);
    expect(pressed(html)).toEqual(['Telegram approval']);
    expect(html).toContain('Approve');
    expect(html).toContain('Scripted replay');
    expect(html).not.toContain('<video');
  });

  it('plays the Telegram recording once it is encoded', () => {
    const html = renderToString(<PipelineViewer initialMode="telegram" telegramClip={clip} />);
    expect(html).toContain('<video');
    expect(html).toContain(clip.mp4);
    expect(html).toContain(clip.webm);
    expect(html).not.toContain('Approve');
    expect(html).not.toContain('Scripted replay');
  });
});

describe('ShortPlayer', () => {
  it('embeds the privacy-enhanced player inline', () => {
    const src = new URL(embedSrc(SHORT.id));
    expect(src.origin).toBe('https://www.youtube-nocookie.com');
    expect(src.pathname).toBe('/embed/E2w-7TV9j4E');
    expect(src.searchParams.get('playsinline')).toBe('1');
    expect(src.searchParams.get('rel')).toBe('0');
    expect(src.searchParams.get('modestbranding')).toBe('1');
  });

  it('loads the player once asked to play', () => {
    const html = renderToString(<ShortPlayer initialStatus="loading" />);
    expect(html).toContain('<iframe');
    expect(html).toContain('youtube-nocookie.com/embed/E2w-7TV9j4E');
    expect(html).not.toContain('Open on YouTube');
  });

  it('links out to YouTube when the player cannot load', () => {
    const html = renderToString(<ShortPlayer initialStatus="failed" />);
    expect(html).not.toContain('<iframe');
    expect(html).toContain(`href="${SHORT.url}"`);
    expect(html).toContain('Open on YouTube');
    expect(html).toContain(SHORT.poster);
  });
});
