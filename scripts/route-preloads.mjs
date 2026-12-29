// Post-build helpers: a route's chunks are only discovered after the entry script runs.
// Preloading them from the page's HTML lets them download in parallel with it.
import { readFileSync, readdirSync } from 'node:fs';

export const buildDir = new URL('../build/client/', import.meta.url);

// Marks the links one route added, so a page made from the same shell can drop them
const START = '<!--route-preloads-->';
const END = '<!--/route-preloads-->';

export function readManifest() {
  const file = readdirSync(new URL('assets/', buildDir)).find(f => /^manifest-.*\.js$/.test(f));
  return JSON.parse(
    readFileSync(new URL(`assets/${file}`, buildDir), 'utf8')
      .replace(/^window\.__remixManifest=/, '')
      .replace(/;\s*$/, '')
  );
}

/** The shell with no route's preloads: what the build wrote before any were added. */
export const stripRoutePreloads = html =>
  html.replace(new RegExp(`${START}[\\s\\S]*?${END}`, 'g'), '');

/** Adds the route's modules and stylesheets to the head, skipping ones already linked. */
export function addRoutePreloads(html, route) {
  const seen = new Set(
    [...html.matchAll(/<link rel="(?:modulepreload|stylesheet)" href="([^"]+)"/g)].map(m => m[1])
  );
  const links = [
    ...[route.module, ...(route.imports ?? [])].map(
      href => !seen.has(href) && `<link rel="modulepreload" href="${href}"/>`
    ),
    ...(route.css ?? []).map(href => !seen.has(href) && `<link rel="stylesheet" href="${href}"/>`),
  ].filter(Boolean);
  return {
    html: html.replace('</head>', `${START}${links.join('')}${END}</head>`),
    count: links.length,
  };
}
