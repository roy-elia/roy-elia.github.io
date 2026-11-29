// Post-build: the home route's chunks are only discovered after the entry
// script runs. Preload them from index.html so they download in parallel.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const dir = new URL('../build/client/', import.meta.url);
const manifestFile = readdirSync(new URL('assets/', dir)).find(f => /^manifest-.*\.js$/.test(f));
const manifest = JSON.parse(
  readFileSync(new URL(`assets/${manifestFile}`, dir), 'utf8').replace(/^window\.__remixManifest=/, '').replace(/;\s*$/, '')
);
const home = manifest.routes['routes/home'];
const scripts = [home.module, ...home.imports];
const links = [
  ...scripts.map(href => `<link rel="modulepreload" href="${href}"/>`),
  ...home.css.map(href => `<link rel="stylesheet" href="${href}"/>`),
].join('');

const file = new URL('index.html', dir);
const html = readFileSync(file, 'utf8');
const seen = new Set([...html.matchAll(/<link rel="(?:modulepreload|stylesheet)" href="([^"]+)"/g)].map(m => m[1]));
const fresh = links
  .split('/>')
  .filter(Boolean)
  .map(l => l + '/>')
  .filter(l => !seen.has(l.match(/href="([^"]+)"/)[1]))
  .join('');
writeFileSync(file, html.replace('</head>', `${fresh}</head>`));
console.log(`preloaded ${fresh.split('/>').length - 1} home-route assets`);
