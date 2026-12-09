// Shared by the manifest (app/media.js) and the media scripts (plain ESM, no JSON).

// The five Casa product pages
export const casaHandles = [
  ['phoenix-floor-lamp', 'Phoenix Floor Lamp'],
  ['apollo-floor-lamp', 'Apōllō Floor Lamp'],
  ['infinity-cube', 'Infinity Cube'],
  ['infinity-octamirror', 'Infinity OctaMirror'],
  ['calini-coffee-table', 'Calini Coffee Table'],
];
// Product pages on the store in all (the "131 product pages" in app/content.js): the demo
// says how many more there are beyond the five above
export const CASA_PRODUCT_PAGES = 131;

// The phone copies of the home page's laptop loops (app/media.js, small): about the size a
// phone draws the 3D laptop's screen (~680 device px wide), so the GPU samples them nearly 1:1
export const SMALL_LOOP_SIZE = [960, 600];
// Each copy weighs at most this share of its full loop's file (per format)
export const SMALL_LOOP_SHARE = 0.6;
// The phone copies of the Casa phone loops. A phone-sized viewport draws the 3D phone's
// screen only ~55 CSS px wide (~165 device px at 3x), so its 780 px loop was ~4x the pixels
// it needs and cost ~4 MB per page. 480 px keeps ~3x the drawn width for a sharp picture.
export const SMALL_PHONE_LOOP_SIZE = [480, 1038];
export const smallPhoneLoopBases = [
  'casa-phone',
  ...casaHandles.slice(1).map(([handle]) => `casa-home/${handle}-phone`),
];
// These pages are already compact whole-page scrolls: at a CRF that still matches the full
// loop where a phone draws it, their copies land at 53-71% of the full file
export const SMALL_PHONE_LOOP_SHARE = 0.75;
// The share of its full loop a base's phone copy may weigh
export const smallLoopShare = base =>
  smallPhoneLoopBases.includes(base) ? SMALL_PHONE_LOOP_SHARE : SMALL_LOOP_SHARE;
// The size of a base's phone copy
export const smallLoopSize = base =>
  smallPhoneLoopBases.includes(base) ? SMALL_PHONE_LOOP_SIZE : SMALL_LOOP_SIZE;
// Every loop that has one, as a path under public/media/ without its extension
export const smallLoopBases = [
  'casa-laptop',
  ...casaHandles.slice(1).map(([handle]) => `casa-home/${handle}-laptop`),
  'pipeline-laptop',
  'mais',
  'iris',
  'clipper',
  ...smallPhoneLoopBases,
];
export const smallLoopPath = base => `${base}-small`;
// Luma unsharp (ffmpeg unsharp, 5x5) after the scale, by loop. Chronolex's thin grey text
// on white still came out softer than an ideal downscale of the 1920 px frame (0.93 of its
// Laplacian on a 390 px phone at 3x); 0.5 brings it to ~1.1 without halos. The app
// recordings' hard-edged UI is already crisper than ideal and stays unsharpened.
export const smallLoopSharpen = { mais: 0.5 };
