// Shared by the manifest (app/media.js) and the media scripts (plain ESM, no JSON).

// The five Casa product pages
export const casaHandles = [
  ['phoenix-floor-lamp', 'Phoenix Floor Lamp'],
  ['apollo-floor-lamp', 'Apōllō Floor Lamp'],
  ['infinity-cube', 'Infinity Cube'],
  ['infinity-octamirror', 'Infinity OctaMirror'],
  ['calini-coffee-table', 'Calini Coffee Table'],
];

// The phone copies of the home page's laptop loops (app/media.js, small): about the size a
// phone draws the 3D laptop's screen (~680 device px wide), so the GPU samples them nearly 1:1
export const SMALL_LOOP_SIZE = [960, 600];
// Each copy weighs at most this share of its full loop's file (per format)
export const SMALL_LOOP_SHARE = 0.6;
// Every laptop loop that has one, as a path under public/media/ without its extension
export const smallLoopBases = [
  'casa-laptop',
  ...casaHandles.slice(1).map(([handle]) => `casa-home/${handle}-laptop`),
  'pipeline-laptop',
  'mais',
  'iris',
  'clipper',
];
export const smallLoopPath = base => `${base}-small`;
// Luma unsharp (ffmpeg unsharp, 5x5) after the scale, by loop. Chronolex's thin grey text
// on white still came out softer than an ideal downscale of the 1920 px frame (0.93 of its
// Laplacian on a 390 px phone at 3x); 0.5 brings it to ~1.1 without halos. The app
// recordings' hard-edged UI is already crisper than ideal and stays unsharpened.
export const smallLoopSharpen = { mais: 0.5 };
