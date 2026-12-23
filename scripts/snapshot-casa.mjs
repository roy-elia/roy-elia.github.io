// Saves the five Casa Di Lumo product pages as live, runnable HTML under public/casa-live/.
// The store sends `frame-ancestors 'none'`, so the pages can't be framed from casadilumo.com.
// A same-origin copy of the HTML can: a <base> points every relative URL back at the store,
// and the theme's scripts, styles and images load from Shopify's CDN (served with
// `Access-Control-Allow-Origin: *`), so the real animations, galleries and Apollo zones run.
// Analytics, chat, loyalty and checkout preloads are stripped: they track or pop up, and
// none of them is part of the page a visitor came to see. Run again after a theme change.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { casaHandles } from '../app/media-pages.js';

const STORE = 'https://casadilumo.com';
const outDir = fileURLToPath(new URL('../public/casa-live/', import.meta.url));
mkdirSync(outDir, { recursive: true });

// Jan 1, 2027, noon ET
const NO_SALE_TIME = 1798822800;

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const curl = url =>
  execFileSync('curl', ['-sfL', '--compressed', url], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });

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
  // Session recording (Microsoft Clarity): ~1 s of main-thread work per few seconds of
  // scrolling, which the demo's own frames share with the frame running it
  'clarity.ms',
  // Shopify's performance beacons and consent banner: nothing a visitor sees
  'perf-kit',
  'privacy-banner',
  // Vitals: draws nothing on these pages, and its scroll watchers cost frames
  'vitals.app',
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
  'clarity',
];

// Inline scripts dropped by their attributes: Shopify's "leaving the store" interstitial and
// the contact-form captcha (neither can run in a copy: links open the store in a new tab)
const blockedInlineAttrs = ['shopify.exit_interstitial', 'captcha-bootstrap'];

// Hosts that only count visits or look up the visitor's location (the delivery app's
// country lookups: geojs, then ipapi, which rate-limits with 429s); calls to them are
// answered empty inside the copy, and the delivery card keeps the dates saved in the page
const beaconHosts = [
  'monorail-edge.shopifysvc.com',
  'otlp-http-production.shopifysvc.com',
  'error-analytics-sessions-production.shopifysvc.com',
  'get.geojs.io',
  'ipapi.co',
  'tracking.aws.judge.me',
  'www.shopify.com',
  'clarity.ms',
];

// Runs first inside the copy: keeps navigation out of the frame (the store refuses to be
// framed, so a link followed in place would show an error) and answers the store's JSON calls
const guard = `<script data-casa-demo>
(() => {
  const store = ${JSON.stringify(STORE)};
  // Keep the console to the page's own messages: Chrome refuses unload handlers in a
  // frame (a policy violation per handler), and Shop's sign-in frame refuses to be framed
  const addListener = window.addEventListener;
  window.addEventListener = function (type, ...rest) {
    if (type === 'unload') return;
    return addListener.call(this, type, ...rest);
  };
  const frameSrc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
    configurable: true,
    get() { return frameSrc.get.call(this); },
    set(value) { if (!String(value).startsWith('https://shop.app/')) frameSrc.set.call(this, value); },
  });
  // Until Shopify's consent API is in (it may never load in a copy), apps that ask it
  // get "no consent" instead of a TypeError; once it assigns its own object, that wins
  window.Shopify = window.Shopify || {};
  const denied = () => false;
  const noConsent = {
    marketingAllowed: denied,
    analyticsProcessingAllowed: denied,
    preferencesProcessingAllowed: denied,
    saleOfDataAllowed: denied,
    userCanBeTracked: denied,
    shouldShowBanner: denied,
    currentVisitorConsent: () => ({}),
    setTrackingConsent: (_consent, callback) => callback?.(),
  };
  let privacy = null;
  Object.defineProperty(window.Shopify, 'customerPrivacy', {
    configurable: true,
    enumerable: true,
    get() { return privacy ?? noConsent; },
    set(value) { privacy = value; },
  });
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
  // Esc inside the page reaches the demo around it, so the keyboard can always close it
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || window.parent === window) return;
    try {
      const target = window.frameElement || window.parent.document.body;
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } catch {}
  }, true); // capture: the theme's menus stop Esc from bubbling
  // The store's JSON endpoints refuse cross-origin calls: the product data and the
  // recommendations were saved next to this page, and the cart answers empty
  const own = name => new URL('__HANDLE__.' + name, location.href).href;
  const emptyCart = { token: '', note: null, attributes: {}, items: [], item_count: 0,
    total_price: 0, original_total_price: 0, total_discount: 0, requires_shipping: false,
    currency: 'USD', items_subtotal_price: 0, cart_level_discount_applications: [] };
  const json = body => new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' } });
  const nativeFetch = window.fetch.bind(window);
  // Visit counters and telemetry: nothing to count in a demo, and each call costs the frame
  const beacons = __BEACONS__;
  const isBeacon = value => {
    try {
      const host = new URL(String(value), document.baseURI).hostname;
      return beacons.some(part => host === part || host.endsWith('.' + part));
    } catch {
      return false;
    }
  };
  if (navigator.sendBeacon) {
    const beacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => (isBeacon(url) ? true : beacon(url, data));
  }
  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__casaBeacon = isBeacon(url);
    return xhrOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (this.__casaBeacon) return;
    return xhrSend.apply(this, args);
  };
  window.fetch = (input, init) => {
    let url;
    try {
      url = new URL(typeof input === 'string' ? input : input.url, document.baseURI);
    } catch {
      return nativeFetch(input, init);
    }
    if (isBeacon(url.href)) return Promise.resolve(new Response(null, { status: 204 }));
    const path = url.pathname;
    // The theme asks for its own path + '.js'; some static hosts drop the .html
    if (path.endsWith('.html.js') || path === location.pathname + '.js' ||
        path === '/products/__HANDLE__.js') {
      return nativeFetch(own('product.json'));
    }
    if (path.startsWith('/recommendations/products')) return nativeFetch(own('recs.html'));
    // Analytics: the store refuses it cross-origin, and a demo has nothing to count
    if (path === '/api/collect') return Promise.resolve(new Response(null, { status: 204 }));
    // The delivery-date feed is refused cross-origin too: answer empty, as that failure did,
    // and the card keeps the dates saved in the page
    if (url.searchParams.get('view') === 'casa-edd') {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    // The search's empty state is a section the page asks its own URL for; a static copy
    // answers with the whole page, which has none, and the theme throws
    // Search results (and "recently viewed" under the empty state) come from the store's
    // /search, which a copy cannot reach: answer with no results, the theme shows none
    if (path === '/search' && url.searchParams.get('section_id') === 'predictive-search') {
      return Promise.resolve(new Response('<div id="predictive-search-results"></div>',
        { headers: { 'Content-Type': 'text/html' } }));
    }
    if (url.searchParams.get('section_id') === 'predictive-search-empty') {
      return Promise.resolve(new Response(
        '<div class="predictive-search-empty-section"></div>',
        { headers: { 'Content-Type': 'text/html' } }));
    }
    if (path === '/cart.js' || path === '/cart' || path.startsWith('/cart/')) {
      return Promise.resolve(json(emptyCart));
    }
    return nativeFetch(input, init);
  };
})();
</script>`;

// Same rules as the captures (scripts/capture-casa.mjs): the sale banner, the "25% off"
// teaser and the footer promo are seasonal, and Shopify's own wallet buttons are hidden
const hideCss =
  '<style data-casa-demo>.casa-announcement-section, .casa-announcement, [class*="kl-teaser-"], ' +
  '.casa-footer__newsletter, shopify-accelerated-checkout, shopify-accelerated-checkout-cart, ' +
  'shop-pay-wallet-button, shopify-payment-terms, shop-follow-button { display: none !important; } ' +
  'html, body { overflow-x: clip !important; }</style>';

const guardFor = handle =>
  guard
    .replace('__PRODUCT__', `${STORE}/products/${handle}`)
    .replace('__BEACONS__', JSON.stringify(beaconHosts))
    .replaceAll('__HANDLE__', handle);

function clean(html, handle) {
  let out = html;
  // Drop blocked external scripts
  out = out.replace(/<script\b[^>]*\bsrc=(["'])([^"']+)\1[^>]*>\s*<\/script>/gi, (tag, _q, src) =>
    blockedSrc.some(part => src.includes(part)) ? '' : tag
  );
  // Drop analytics inline scripts (JSON data blocks are kept)
  out = out.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs, body) => {
    if (/\bsrc=/.test(attrs)) return tag;
    if (/type="application\/(ld\+)?json"/.test(attrs) || /type="importmap"/.test(attrs)) {
      return tag;
    }
    if (blockedInlineAttrs.some(part => attrs.includes(part))) return '';
    return blockedInline.some(part => body.includes(part)) ? '' : tag;
  });
  // Prefetch / preconnect hints for the stripped hosts
  // The page keeps the server's time from the day it was saved, so a sale running then showed
  // for good ("Cyber Monday, ends tonight" in late December). Set it past the theme's last
  // sale window (Dec 31, 2026): the everyday page, which does not go out of date.
  out = out.replace(/(CASA_SALE_CFG = \{\s*serverNow: )\d+/, (_, start) => `${start}${NO_SALE_TIME}`);
  out = out.replace(/<link\b[^>]*(klaviyo|shop\.app|monorail)[^>]*>/gi, '');
  // The theme preloads overflow-list.css but never uses it on a product page: Chrome warns
  out = out.replace(/[ \t]*<link\b[^>]*overflow-list\.css[^>]*>\n?/gi, '');
  // Protocol-relative and root-relative URLs resolve against the store
  const base = `<base href="${STORE}/products/${handle}">`;
  out = out.replace(/<head([^>]*)>/i, `<head$1>${base}<meta name="robots" content="noindex">${hideCss}${guardFor(handle)}`);
  return out;
}

// What clean() put in <head>: the old guard had no marker, the new one has data-casa-demo
const injected =
  /<base href="https:\/\/casadilumo\.com\/products\/[^"]+"><meta name="robots" content="noindex"><style data-casa-demo>[\s\S]*?<\/style><script(?: data-casa-demo)?>[\s\S]*?<\/script>/;

// --reclean: apply the current rules to the saved pages, without fetching them again
if (process.argv.includes('--reclean')) {
  for (const [handle, name] of casaHandles) {
    const file = `${outDir}${handle}.html`;
    const saved = readFileSync(file, 'utf8');
    if (!injected.test(saved)) throw new Error(`${file}: no injected block found`);
    const html = clean(saved.replace(injected, ''), handle);
    writeFileSync(file, html);
    console.log(`${name}: re-cleaned, ${(html.length / 1024).toFixed(0)} KB`);
  }
  process.exit(0);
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
  // The product data the theme fetches for variants, and its "You may also like" section
  writeFileSync(`${outDir}${handle}.product.json`, curl(`${url}.js`));
  const recs = body.match(/<product-recommendations\b[^>]*>/)?.[0];
  if (recs) {
    const attr = name => recs.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? '';
    const query = new URLSearchParams({
      product_id: attr('data-product-id'),
      section_id: attr('data-section-id'),
      intent: attr('data-intent') || 'related',
    });
    writeFileSync(`${outDir}${handle}.recs.html`, curl(`${STORE}${attr('data-url')}&${query}`));
  }
  const html = clean(body, handle);
  writeFileSync(`${outDir}${handle}.html`, html);
  console.log(`${name}: ${(html.length / 1024).toFixed(0)} KB`);
  await pause(800);
}
