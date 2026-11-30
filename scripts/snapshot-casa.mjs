// Saves the five Casa Di Lumo product pages as live, runnable HTML under public/casa-live/.
// The store sends `frame-ancestors 'none'`, so the pages can't be framed from casadilumo.com.
// A same-origin copy of the HTML can: a <base> points every relative URL back at the store,
// and the theme's scripts, styles and images load from Shopify's CDN (served with
// `Access-Control-Allow-Origin: *`), so the real animations, galleries and Apollo zones run.
// Analytics, chat, loyalty and checkout preloads are stripped: they track or pop up, and
// none of them is part of the page a visitor came to see. Run again after a theme change.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { casaHandles } from '../app/media-pages.js';

const STORE = 'https://casadilumo.com';
const outDir = fileURLToPath(new URL('../public/casa-live/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// External <script src> hosts and paths that only track, chat or pop up
const blockedSrc = [
  'klaviyo.com',
  'checkouts/internal/preloads',
  'shop-js/modules',
  'smile-loader',
  'web-pixels',
  'trekkie',
  'shopify_pay',
  'portable-wallets',
  'origin_trials',
  'standard-actions',
  'shop.app',
];

// Inline scripts that set up analytics
const blockedInline = [
  'trekkie',
  'ShopifyAnalytics',
  'webPixelsManager',
  'web-pixels',
  'monorail',
  'klaviyo',
  'gtag(',
  'fbq(',
  'ttq.',
];

// Runs first inside the copy: keeps navigation out of the frame (the store refuses to be
// framed, so a link followed in place would show an error) and quiets cart calls
const guard = `<script>
(() => {
  const store = ${JSON.stringify(STORE)};
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    event.preventDefault();
    window.open(new URL(href, store + '/').href, '_blank', 'noopener');
  }, true);
  document.addEventListener('submit', event => {
    event.preventDefault();
    window.open('__PRODUCT__', '_blank', 'noopener');
  }, true);
})();
</script>`;

const guardFor = handle => guard.replace('__PRODUCT__', `${STORE}/products/${handle}`);

function clean(html, handle) {
  let out = html;
  // Drop blocked external scripts
  out = out.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/gi, (tag, src) =>
    blockedSrc.some(part => src.includes(part)) ? '' : tag
  );
  // Drop analytics inline scripts (JSON data blocks are kept)
  out = out.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs, body) => {
    if (/\bsrc=/.test(attrs)) return tag;
    if (/type="application\/(ld\+)?json"/.test(attrs) || /type="importmap"/.test(attrs)) {
      return tag;
    }
    return blockedInline.some(part => body.includes(part)) ? '' : tag;
  });
  // Prefetch / preconnect hints for the stripped hosts
  out = out.replace(/<link\b[^>]*(klaviyo|shop\.app|monorail)[^>]*>/gi, '');
  // Protocol-relative and root-relative URLs resolve against the store
  const base = `<base href="${STORE}/products/${handle}">`;
  out = out.replace(/<head([^>]*)>/i, `<head$1>${base}<meta name="robots" content="noindex">${guardFor(handle)}`);
  return out;
}

for (const [handle, name] of casaHandles) {
  const url = `${STORE}/products/${handle}`;
  // Shopify's bot screen turns Node's fetch away (429/403) but serves plain curl
  let body = null;
  for (let attempt = 0; attempt < 4 && body == null; attempt++) {
    try {
      body = execFileSync('curl', ['-sfL', '--compressed', url], {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      });
    } catch {
      await pause(5000 * (attempt + 1));
    }
  }
  if (body == null) throw new Error(`${url}: could not fetch`);
  const html = clean(body, handle);
  writeFileSync(`${outDir}${handle}.html`, html);
  console.log(`${name}: ${(html.length / 1024).toFixed(0)} KB`);
  await pause(800);
}
