// Visitor analytics: Umami Cloud (free tier, no cookies, so no consent banner).
// Dashboard: https://cloud.umami.is — live visitors, country/region/city, referrer,
// UTM, device, browser, OS, pages, and the click events below.
//
// The tag loads only on the live domain, only for real browsers (navigator.webdriver
// is true under Playwright, so e2e runs and most bots are never counted), and only
// once the page is loaded and idle, so it costs the intro and the first scene nothing.
// Umami follows client-side route changes itself, so each demo route counts as a page.

export const UMAMI_SRC = 'https://cloud.umami.is/script.js';
export const LIVE_HOSTS = ['roy-elia.com', 'www.roy-elia.com'];

// Clicks worth counting: name of the event for a link's href, or null
export function clickEvent(href) {
  if (!href) return null;
  if (/\.pdf($|[?#])/i.test(href)) return 'resume-download';
  if (href.startsWith('mailto:')) return 'email-click';
  if (/linkedin\.com/i.test(href)) return 'linkedin-click';
  if (/github\.com/i.test(href)) return 'github-click';
  return null;
}

// The inline script for <head>; empty when no website id is set
export function analyticsScript(websiteId) {
  if (!websiteId) return '';
  return `
  (function () {
    var hosts = ${JSON.stringify(LIVE_HOSTS)};
    if (hosts.indexOf(location.hostname) < 0 || navigator.webdriver) return;
    var clickEvent = ${clickEvent.toString()};
    function load() {
      var s = document.createElement('script');
      s.defer = true;
      s.src = ${JSON.stringify(UMAMI_SRC)};
      s.setAttribute('data-website-id', ${JSON.stringify(websiteId)});
      s.setAttribute('data-domains', hosts.join(','));
      document.head.appendChild(s);
    }
    function idle() {
      (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(load, { timeout: 5000 });
    }
    if (document.readyState === 'complete') idle();
    else addEventListener('load', idle, { once: true });
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      var name = a && clickEvent(a.getAttribute('href'));
      if (name && window.umami) window.umami.track(name);
    }, true);
  })();
`;
}
