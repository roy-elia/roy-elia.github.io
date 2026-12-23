// Gives every file under public/media/ an address that changes with its content
// (/media/iris.mp4?v=1a2b3c4d). Cloudflare keeps /media/ for a month and browsers for a day,
// both by full address, so a changed clip is a new one to them: no cache purge.
// app/media-url.js adds the versions, from the module this Vite plugin writes at build time.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { versionKey } from '../app/media-version-key.js';

const mediaDir = fileURLToPath(new URL('../public/media/', import.meta.url));
const ID = 'virtual:media-versions';

// { iris: '1a2b3c4d', ... }: each key (app/media-version-key.js) to a hash of all its files.
export function mediaVersions(dir = mediaDir) {
  const hashes = new Map();
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
    .map(entry => `${entry.parentPath ?? entry.path}/${entry.name}`.replace(/\/+/g, '/'))
    .map(file => file.slice(dir.length))
    .sort();
  for (const file of files) {
    const key = versionKey(file);
    if (!hashes.has(key)) hashes.set(key, createHash('sha256'));
    hashes.get(key).update(file).update(readFileSync(dir + file));
  }
  return Object.fromEntries([...hashes].map(([key, hash]) => [key, hash.digest('hex').slice(0, 8)]));
}

// plain: no versions, for tools and unit tests that map an address to its file
export default function mediaVersionsPlugin({ plain = false } = {}) {
  let code;
  return {
    name: 'media-versions',
    resolveId: id => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) return undefined;
      code ??= `export default ${JSON.stringify(plain ? {} : mediaVersions())};`;
      return code;
    },
  };
}
