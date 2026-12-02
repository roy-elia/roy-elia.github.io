// Post-build: a real page at /demo/<id>/ for every project. GitHub Pages has no SPA
// rewrite, so these deep links used to be served by 404.html: the page worked, but with
// an HTTP 404 status (link previews and crawlers saw a missing page). Each is a copy of
// the SPA shell, which routes on the client exactly as 404.html did.
import { copyFileSync, mkdirSync } from 'node:fs';
import { projects } from '../app/content.js';

const dir = new URL('../build/client/', import.meta.url);
const shell = new URL('index.html', dir);
for (const { id } of projects) {
  const page = new URL(`demo/${id}/`, dir);
  mkdirSync(page, { recursive: true });
  copyFileSync(shell, new URL('index.html', page));
}
console.log(`wrote ${projects.length} demo pages`);
