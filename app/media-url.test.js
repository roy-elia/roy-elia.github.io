import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaVersions } from '../scripts/media-versions.mjs';

const appDir = fileURLToPath(new URL('.', import.meta.url));

describe('media versions', () => {
  let dir;
  const write = (path, text) => writeFileSync(join(dir, path), text);
  beforeEach(() => {
    dir = `${mkdtempSync(join(tmpdir(), 'media-'))}/`;
    mkdirSync(join(dir, 'casa/tiles'), { recursive: true });
    write('iris.mp4', 'one');
    write('iris-small.webm', 'one');
    write('mais.mp4', 'two');
    write('casa/tiles/lamp-desktop-0-720.webp', 'a');
    write('casa/tiles/lamp-desktop-1-720.webp', 'b');
    write('casa/tiles/lamp-mobile-0-390.webp', 'c');
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it('changes the version of a changed clip only, and of files made together', () => {
    const before = mediaVersions(dir);
    expect(Object.keys(before).sort()).toEqual([
      'casa/tiles/lamp-desktop',
      'casa/tiles/lamp-mobile',
      'iris',
      'mais',
    ]);
    expect(mediaVersions(dir)).toEqual(before);
    write('iris-small.webm', 'new');
    write('casa/tiles/lamp-desktop-1-720.webp', 'new');
    const after = mediaVersions(dir);
    expect(after.iris).not.toBe(before.iris);
    expect(after['casa/tiles/lamp-desktop']).not.toBe(before['casa/tiles/lamp-desktop']);
    expect(after.mais).toBe(before.mais);
    expect(after['casa/tiles/lamp-mobile']).toBe(before['casa/tiles/lamp-mobile']);
  });
});

describe('the site’s media addresses', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('virtual:media-versions', () => ({ default: mediaVersions() }));
  });
  afterEach(() => {
    vi.doUnmock('virtual:media-versions');
    vi.resetModules();
  });

  it('all carry their file’s version', async () => {
    const modules = await Promise.all([
      import('./media'),
      import('./demos/iris/footage'),
      import('./demos/pipeline/channel-data'),
    ]);
    const found = JSON.stringify(modules.map(module => ({ ...module }))).match(/\/media\/[^"]+/g);
    expect(found.length).toBeGreaterThan(300);
    expect(found.filter(url => !/\?v=[0-9a-f]{8}$/.test(url))).toEqual([]);
  });

  it('are never written without mediaUrl', () => {
    const bare = readdirSync(appDir, { recursive: true })
      .filter(file => /\.(jsx?|css)$/.test(file) && !/\.test\.js$/.test(file))
      .flatMap(file =>
        readFileSync(join(appDir, file), 'utf8')
          .split('\n')
          .filter(line => /['"`(]\/media\//.test(line) && !/^\s*(\/\/|\*)/.test(line))
          .filter(line => !/(mediaUrl|video|small)\(['"`]\/media\//.test(line))
          .map(line => `${file}: ${line.trim()}`)
      );
    expect(bare.filter(line => !line.startsWith('media-url.js'))).toEqual([
      // Passed to video() and small() on the next line
      'media.js: const path = `/media/casa-home/${handle}-${device}`;',
    ]);
  });
});
