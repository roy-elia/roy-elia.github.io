// Post-build: the home route's chunks are only discovered after the entry script runs.
// Preload them from index.html so they download in parallel. Only index.html: the demo
// pages and 404.html are made from the shell without them (scripts/demo-pages.mjs), so a
// demo page no longer waits on the home page's render-blocking CSS.
import { readFileSync, writeFileSync } from 'node:fs';
import { addRoutePreloads, buildDir, readManifest, stripRoutePreloads } from './route-preloads.mjs';

const file = new URL('index.html', buildDir);
const shell = stripRoutePreloads(readFileSync(file, 'utf8'));
const { html, count } = addRoutePreloads(shell, readManifest().routes['routes/home']);
writeFileSync(file, html);
console.log(`preloaded ${count} home-route assets`);
