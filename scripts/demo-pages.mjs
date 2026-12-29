// Post-build: a real page at /demo/<id>/ for every project. GitHub Pages has no SPA
// rewrite, so these deep links used to be served by 404.html: the page worked, but with
// an HTTP 404 status (link previews and crawlers saw a missing page). Each is a copy of
// the SPA shell, which routes on the client exactly as 404.html did.
//
// The shell index.html carries the home route's preloads (scripts/preload-home.mjs): its
// CSS is render-blocking and none of it applies to a demo. Each demo page, and 404.html,
// gets the shell without them; a demo page preloads the demo route's own chunks instead.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { projects } from '../app/content.js';
import { addRoutePreloads, buildDir, readManifest, stripRoutePreloads } from './route-preloads.mjs';

const shell = stripRoutePreloads(readFileSync(new URL('index.html', buildDir), 'utf8'));
writeFileSync(new URL('404.html', buildDir), shell);

const { html } = addRoutePreloads(shell, readManifest().routes['routes/demo.$id']);
for (const { id } of projects) {
  const page = new URL(`demo/${id}/`, buildDir);
  mkdirSync(page, { recursive: true });
  writeFileSync(new URL('index.html', page), html);
}
console.log(`wrote ${projects.length} demo pages`);
