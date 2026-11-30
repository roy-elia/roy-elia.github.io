// Whether a live demo's <iframe> can be scaled with CSS zoom. Chromium and Firefox zoom the
// framed page as they draw it, so it keeps its own viewport and paints sharp at the final
// size. WebKit (Safari, and every browser on iPhone and iPad) instead lays the framed page
// out at the zoomed size: a 390 px phone page in a 206 px screen comes out 206 px wide, so
// it switches layout and leaves an empty strip beside it. WebKit gets transform: scale().
export function isWebKit(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  // Chrome, Edge and Opera on iOS (CriOS, EdgiOS, OPiOS) are WebKit too: none says "Chrome/"
  return /AppleWebKit/.test(ua) && !/(Chrome|Chromium|Edg|OPR)\//.test(ua);
}

export function frameZoomSupported() {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('zoom', '0.5') &&
    !isWebKit()
  );
}

// The page inside a same-origin frame laid out at a width other than the one it was given
export function frameWidthWrong(doc, width) {
  const win = doc?.defaultView;
  const layoutWidth = doc?.documentElement?.clientWidth || win?.innerWidth || width;
  const viewWidth = win?.innerWidth ?? width;
  return Math.abs(layoutWidth - width) > 2 || Math.abs(viewWidth - width) > 2;
}
