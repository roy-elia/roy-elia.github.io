// Builds the two device models the home page shows, from three.js geometry:
//   app/assets/iphone-pro-max.glb   a current Pro Max phone: thin even bezels, an island,
//                                   flat aluminium sides and a full-width camera plateau
//   app/assets/macbook-pro-16.glb   a current 16" laptop: thin bezels with a camera notch,
//                                   a flat lid, a full-height keyboard and a wide trackpad
//
// Run it with `node scripts/build-device-models.mjs` after changing a dimension below.
//
// The models keep the contract model.jsx reads:
//   - a mesh named `Screen`, a flat plane facing +Z, UVs with v = 0 at the top (textures
//     load with flipY off)
//   - the laptop's lid is a top-level node named `Frame`, pivoting about X at the hinge
//     (rotation.x = 90deg is closed, 0 is open)
//   - the overall sizes and the laptop's hinge match the old models, so camera framing,
//     the scroll positions and the dive land where they did
// Materials carry `extras.authored`, so model.jsx keeps their colours instead of
// painting every surface one charcoal.

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BoxGeometry,
  BufferAttribute,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  Shape,
  ShapeGeometry,
} from 'three';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const { createEncoderModule } = createRequire(import.meta.url)('draco3d');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// GLTFExporter reads its binary output back through FileReader, which Node lacks
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(buffer => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

// Materials ------------------------------------------------------------------------------

const material = (name, color, { metalness = 0, roughness = 0.6 } = {}) => {
  const m = new MeshStandardMaterial({ name, color, metalness, roughness });
  m.userData.authored = true;
  return m;
};

// Unlit (KHR_materials_unlit): parts of the display keep their exact colour at every tilt.
// Lit, the black island and bars caught the key light and turned grey or white.
const emissive = (name, color) => {
  const m = new MeshBasicMaterial({ name, color });
  m.userData.authored = true;
  return m;
};

// Space-black anodised aluminium: dark, with enough sheen for the lights to find the edges
const aluminium = material('Aluminium', 0x2a2b30, { metalness: 0.45, roughness: 0.42 });
// The rounded edge band, a shade lighter, so the silhouette reads against a dark page
const edge = material('Edge', 0x3a3b41, { metalness: 0.6, roughness: 0.32 });
// Black cover glass around the display: a soft sheen, never a hard white highlight
const glass = material('Glass', 0x050506, { metalness: 0, roughness: 0.32 });
// The display itself; model.jsx swaps in an unlit material and the screenshot
const screen = material('Screen', 0x1f2025, { roughness: 0.7 });
// The status bar and menu bar (dark mode), the island and notch (true black) cut into
// them, and the white glyphs drawn on them
const bar = emissive('Bar', 0x1c1c1f);
const ink = emissive('Ink', 0x000000);
const glyph = emissive('Glyph', 0xf2f2f4);
const glyphDim = emissive('GlyphDim', 0x6c6c72);
const pupil = emissive('Pupil', 0x121626);
const lens = material('Lens', 0x0b0d14, { metalness: 0.5, roughness: 0.08 });
const keys = material('Keys', 0x0c0c0e, { roughness: 0.75 });
const well = material('Well', 0x1b1c20, { metalness: 0.3, roughness: 0.55 });
// Openings in the aluminium: ports, speaker holes, the earpiece slit
const hole = material('Hole', 0x060607, { roughness: 0.9 });
// Antenna bands in the phone's frame
const antenna = material('Antenna', 0x4a4c53, { metalness: 0.2, roughness: 0.6 });
// The phone's natural-titanium frame and buttons, and its frosted back glass
const titanium = material('Titanium', 0xb4b5b9, { metalness: 0.35, roughness: 0.3 });
const titaniumBack = material('TitaniumBack', 0x9c9ea3, { metalness: 0.2, roughness: 0.6 });
const hinge = material('Hinge', 0x111113, { metalness: 0.3, roughness: 0.5 });

// Layers in front of the cover glass, far enough apart that no GPU's depth buffer mixes
// them up (0.07 mm apart, they z-fought into jagged edges)
const layer = { glass: 0.0005, bar: 0.0016, screen: 0.0028, glyph: 0.0048, cutout: 0.0058, pupil: 0.0068 };

// Glyph outlines for the status-bar clock: Helvetiker Bold, from three.js (MAGENTA Ltd.,
// free licence in node_modules/three/examples/fonts/LICENSE)
const font = new FontLoader().parse(
  JSON.parse(readFileSync(new URL('../node_modules/three/examples/fonts/helvetiker_bold.typeface.json', import.meta.url)))
);
const fontRegular = new FontLoader().parse(
  JSON.parse(readFileSync(new URL('../node_modules/three/examples/fonts/helvetiker_regular.typeface.json', import.meta.url)))
);

// Geometry helpers -------------------------------------------------------------------------

/** A rounded rectangle centred on the origin; radii per corner [tl, tr, br, bl]. */
function roundedRect(width, height, radius) {
  const max = Math.min(width, height) / 2;
  const [tl, tr, br, bl] = (Array.isArray(radius) ? radius : [radius, radius, radius, radius]).map(r =>
    Math.min(r, max)
  );
  const x = -width / 2;
  const y = -height / 2;
  const s = new Shape();
  s.moveTo(x + bl, y);
  s.lineTo(x + width - br, y);
  if (br) s.quadraticCurveTo(x + width, y, x + width, y + br);
  s.lineTo(x + width, y + height - tr);
  if (tr) s.quadraticCurveTo(x + width, y + height, x + width - tr, y + height);
  s.lineTo(x + tl, y + height);
  if (tl) s.quadraticCurveTo(x, y + height, x, y + height - tl);
  s.lineTo(x, y + bl);
  if (bl) s.quadraticCurveTo(x, y, x + bl, y);
  return s;
}

/** A continuous-curvature corner (closer to Apple's squircle than a circular arc). n is
 *  the superellipse exponent: 2 is a circular arc, higher is squarer. */
function squircleRect(width, height, radius, segments = 12, n = 5) {
  const s = new Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const corner = (cx, cy, start) => {
    for (let i = 0; i <= segments; i++) {
      const t = start + (i / segments) * (Math.PI / 2);
      // Superellipse exponent 5 softens the tangent points like the real devices
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const px = cx + r * Math.sign(c) * Math.abs(c) ** (2 / n);
      const py = cy + r * Math.sign(sn) * Math.abs(sn) ** (2 / n);
      if (i === 0 && start === 0) s.moveTo(px, py);
      else s.lineTo(px, py);
    }
  };
  corner(hw - r, hh - r, 0);
  corner(-hw + r, hh - r, Math.PI / 2);
  corner(-hw + r, -hh + r, Math.PI);
  corner(hw - r, -hh + r, (3 * Math.PI) / 2);
  s.closePath();
  return s;
}

/** Extrude a shape along Z from z0 to z1 with a rounded bevel. */
function slab(shape, z0, z1, bevel = 0, bevelSegments = 4, curveSegments = 12) {
  const depth = z1 - z0 - 2 * bevel;
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(depth, 0.0001),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments,
    curveSegments,
  });
  g.translate(0, 0, z0 + bevel);
  return g;
}

/** A flat face at z, facing +Z, with UVs spanning its bounds (v = 0 at the top). A vSpan
 *  under 1 shows only the top of the image, so a shorter face crops instead of squashing. */
function face(shape, z, curveSegments = 24, vSpan = 1) {
  const g = new ShapeGeometry(shape, curveSegments);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - min.x) / (max.x - min.x);
    uv[i * 2 + 1] = ((max.y - pos.getY(i)) / (max.y - min.y)) * vSpan;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.translate(0, 0, z);
  return g;
}

/** Merge geometries that share a material into one mesh. */
function mesh(name, mat, geometries) {
  const list = (Array.isArray(geometries) ? geometries : [geometries]).map(g => {
    const ng = g.index ? g.toNonIndexed() : g;
    // Every part needs the same attributes to merge
    if (!ng.attributes.uv) ng.setAttribute('uv', new BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    if (!ng.attributes.normal) ng.computeVertexNormals();
    for (const key of Object.keys(ng.attributes)) {
      if (!['position', 'normal', 'uv'].includes(key)) ng.deleteAttribute(key);
    }
    return ng;
  });
  const merged = mergeVertices(mergeGeometries(list), 1e-5);
  const m = new Mesh(merged, mat);
  m.name = name;
  return m;
}

// Status glyphs ---------------------------------------------------------------------------
// Drawn flat at z, facing +Z, in "pt" units of the device's own display. Each returns
// { geos, dim, width } with its left edge at x and its vertical centre at y.

function text(str, x, y, z, size, f = font) {
  const g = new ShapeGeometry(f.generateShapes(str, size), 3);
  g.computeBoundingBox();
  const b = g.boundingBox;
  // Centre on the cap height of a digit, not the bounding box, so "9:41" sits level
  g.translate(x - b.min.x, y - size * 0.36, z);
  return { geos: [g], dim: [], width: b.max.x - b.min.x };
}

function signal(x, y, z, pt) {
  const geos = [];
  const heights = [4.2, 6.4, 8.6, 10.8];
  heights.forEach((h, i) => {
    const g = new ShapeGeometry(roundedRect(3 * pt, h * pt, 0.9 * pt), 3);
    g.translate(x + (1.5 + i * 4.6) * pt, y - (10.8 - h) * pt / 2, z);
    geos.push(g);
  });
  return { geos, dim: [], width: 16.8 * pt };
}

function wifi(x, y, z, pt) {
  const geos = [];
  const cx = x + 7.7 * pt;
  const cy = y - 5.2 * pt;
  const a0 = Math.PI / 4;
  const a1 = (3 * Math.PI) / 4;
  const band = (r0, r1) => {
    const s = new Shape();
    s.absarc(cx, cy, r1, a0, a1, false);
    s.absarc(cx, cy, r0, a1, a0, true);
    return s;
  };
  const dot = new Shape();
  dot.moveTo(cx, cy);
  dot.absarc(cx, cy, 3.4 * pt, a0, a1, false);
  dot.lineTo(cx, cy);
  for (const s of [dot, band(5.1 * pt, 7.5 * pt), band(9.2 * pt, 11.6 * pt)]) {
    const g = new ShapeGeometry(s, 12);
    g.translate(0, 0, z);
    geos.push(g);
  }
  return { geos, dim: [], width: 15.4 * pt };
}

function battery(x, y, z, pt, level = 0.8) {
  const w = 24.5 * pt;
  const h = 11.5 * pt;
  const outline = roundedRect(w, h, 3.6 * pt);
  outline.holes.push(roundedRect(w - 2 * pt, h - 2 * pt, 2.7 * pt));
  const body = new ShapeGeometry(outline, 6);
  body.translate(x + w / 2, y, z);
  const nub = new ShapeGeometry(roundedRect(1.6 * pt, 4 * pt, [0, 0.8 * pt, 0.8 * pt, 0]), 3);
  nub.translate(x + w + 1.6 * pt, y, z);
  const fw = (w - 4 * pt) * level;
  const fill = new ShapeGeometry(roundedRect(fw, h - 4 * pt, 1.8 * pt), 4);
  fill.translate(x + 2 * pt + fw / 2, y, z);
  return { geos: [fill], dim: [body, nub], width: w + 2.4 * pt };
}

/** Lay glyph groups out left to right from x, with gaps (pt) between them. */
function row(x, y, z, pt, parts, gap) {
  const geos = [];
  const dim = [];
  let cursor = x;
  for (const part of parts) {
    const g = part(cursor);
    geos.push(...g.geos);
    dim.push(...g.dim);
    cursor += g.width + gap * pt;
  }
  return { geos, dim, width: cursor - gap * pt - x };
}

// Phone ------------------------------------------------------------------------------------
// Millimetres from a 6.9" Pro Max (163.4 x 78.0 x 8.75), scaled so it stands as tall as the
// old model (4.236 units).

function buildPhone() {
  const mm = 4.236 / 163.4;
  const W = 78.0 * mm;
  const H = 163.4 * mm;
  const T = 8.75 * mm;
  const R = 15.5 * mm; // outer corner: rounder than the squircle's radius suggests
  // iPhone corners are continuous curves, softer than Android's squarer ones
  const corner = 3.4;
  const front = T / 2;
  const back = -T / 2;

  // Display: 1320 x 2868 at 460 ppi, 1.15 mm of black glass around it (even on all sides)
  const sw = 72.9 * mm;
  const sh = 158.4 * mm;
  const sr = 13.4 * mm;

  const scene = new Scene();

  // The aluminium band: flat sides, softly rounded front and back edges
  const band = slab(squircleRect(W, H, R, 16, corner), back, front, 1.3 * mm, 5, 12);
  scene.add(mesh('Body', titanium, band));

  // Front cover glass, flush with the band, slightly inset at the rounded edge
  const glassShape = squircleRect(W - 1.1 * mm, H - 1.1 * mm, R - 0.55 * mm, 16, corner);
  scene.add(mesh('Glass', glass, face(glassShape, front + layer.glass, 12)));

  // Back glass panel (matte) and the full-width camera plateau
  const backPanel = face(squircleRect(W - 1.1 * mm, H - 1.1 * mm, R - 0.55 * mm, 16, corner), 0, 12);
  backPanel.rotateY(Math.PI);
  backPanel.translate(0, 0, back - 0.0005);
  const plateauH = 40 * mm;
  const plateauY = H / 2 - 1.4 * mm - plateauH / 2;
  const plateau = slab(roundedRect(W - 2.6 * mm, plateauH, [R - 1.4 * mm, R - 1.4 * mm, 6 * mm, 6 * mm]), -1.6 * mm, 0, 0.6 * mm, 2, 8);
  plateau.translate(0, plateauY, back);
  scene.add(mesh('Back', titaniumBack, [backPanel, plateau]));

  // Three lenses in a triangle on the left of the plateau, flash and sensor on the right
  const lensParts = [];
  const lensRing = [];
  const lensR = 6.6 * mm;
  const cam = (x, y) => {
    const ring = new CylinderGeometry(lensR, lensR, 1.4 * mm, 40);
    ring.rotateX(Math.PI / 2);
    ring.translate(x, y, back - 1.6 * mm - 0.7 * mm);
    lensRing.push(ring);
    const glassDisc = new CylinderGeometry(lensR * 0.62, lensR * 0.62, 0.2 * mm, 32);
    glassDisc.rotateX(Math.PI / 2);
    glassDisc.translate(x, y, back - 1.6 * mm - 1.45 * mm);
    lensParts.push(glassDisc);
  };
  // Seen from the back, so +x here is the phone's left
  const px = W / 2 - 1.3 * mm - 16 * mm;
  cam(px, plateauY + 9 * mm);
  cam(px - 7 * mm, plateauY - 6 * mm);
  cam(px + 7 * mm, plateauY - 6 * mm);
  for (const [dx, dy, r] of [[-W / 2 + 13 * mm, 8 * mm, 2.6 * mm], [-W / 2 + 13 * mm, -6 * mm, 2.2 * mm]]) {
    const dot = new CylinderGeometry(r, r, 0.4 * mm, 24);
    dot.rotateX(Math.PI / 2);
    dot.translate(dx, plateauY + dy, back - 1.6 * mm - 0.2 * mm);
    lensParts.push(dot);
  }
  scene.add(mesh('LensRings', titanium, lensRing));
  scene.add(mesh('Lenses', lens, lensParts));

  // Buttons: action and volume on the left, side button and camera control on the right
  const button = (x, y, len, w = 2.4 * mm, d = 0.7 * mm) => {
    const g = slab(roundedRect(d * 2, len, d * 0.9), -w / 2, w / 2, 0.3 * mm, 1, 4);
    g.translate(x, y, 0);
    return g;
  };
  const side = W / 2 - 0.25 * mm;
  scene.add(
    mesh('Buttons', titanium, [
      button(-side, H / 2 - 31 * mm, 6.5 * mm),
      button(-side, H / 2 - 47 * mm, 10 * mm),
      button(-side, H / 2 - 61 * mm, 10 * mm),
      button(side, H / 2 - 47 * mm, 17 * mm),
      button(side, H / 2 - 95 * mm, 15 * mm, 2.0 * mm, 0.45 * mm),
    ])
  );

  // The display. Like iOS, content starts under a 59 pt status bar that takes the colour
  // of the top of the page below it (as Safari tints it), so there is no band: the
  // island floats over one continuous screen. `StatusTint` samples only the screenshot's
  // top row (model.jsx gives it the screen's texture); it runs under the whole screen,
  // so its rounded top corners need no shape of their own. The screenshot (390:844,
  // taller than what is left) fills the rest, cropped at the bottom.
  const pt = sh / 956;
  const statusH = 59 * pt;
  const contentH = sh - statusH;
  const vSpan = contentH / sw / (844 / 390);
  const tint = face(squircleRect(sw, sh, sr, 16, corner), front + layer.bar, 12);
  const tintUv = tint.attributes.uv;
  for (let i = 0; i < tintUv.count; i++) tintUv.setY(i, 0.004);
  scene.add(mesh('StatusTint', bar, tint));
  const content = face(roundedRect(sw, contentH, [0, 0, sr * 0.8, sr * 0.8]), front + layer.screen, 12, vSpan);
  content.translate(0, -statusH / 2, 0);
  scene.add(mesh('Screen', screen, content));

  // Dynamic Island, the 18 Pro's narrower one: 13.5 x 5.4 mm, 11 pt under the top, with
  // its front camera at the right end
  const iw = 13.5 * mm;
  const ih = 5.4 * mm;
  const iy = sh / 2 - 11 * pt - ih / 2;
  const island = face(roundedRect(iw, ih, ih / 2), front + layer.cutout, 24);
  island.translate(0, iy, 0);
  scene.add(mesh('Island', ink, island));
  const pupilR = ih * 0.3;
  const eye = new CylinderGeometry(pupilR, pupilR, 0.0001, 28);
  eye.rotateX(Math.PI / 2);
  eye.translate(iw / 2 - ih / 2, iy, front + layer.pupil);
  const glint = new CylinderGeometry(pupilR * 0.28, pupilR * 0.28, 0.0001, 16);
  glint.rotateX(Math.PI / 2);
  glint.translate(iw / 2 - ih / 2 - pupilR * 0.3, iy + pupilR * 0.3, front + layer.pupil + 0.0004);
  scene.add(mesh('IslandCamera', pupil, eye));
  scene.add(mesh('IslandGlint', emissive('IslandGlint', 0x2c3350), glint));

  // Status glyphs, centred in each ear of the bar, a size down from iOS's so they read
  // as detail, not as text competing with the page
  const z = front + layer.glyph;
  const gpt = pt * 0.82;
  const earL = (-sw / 2 + -iw / 2) / 2;
  const earR = (sw / 2 + iw / 2) / 2;
  const clock = text('9:41', 0, iy, z, 14 * pt);
  clock.geos.forEach(g => g.translate(earL - clock.width / 2 + 4 * pt, 0, 0));
  const icons = row(0, iy, z, gpt, [x => signal(x, iy, z, gpt), x => wifi(x, iy, z, gpt), x => battery(x, iy, z, gpt)], 5.5);
  [...icons.geos, ...icons.dim].forEach(g => g.translate(earR - icons.width / 2 - 3 * pt, 0, 0));
  scene.add(mesh('StatusGlyphs', glyph, [...clock.geos, ...icons.geos]));
  scene.add(mesh('StatusGlyphsDim', glyphDim, icons.dim));

  // Earpiece: a slit in the black border above the display
  const earY = (sh / 2 + (H / 2 - 0.55 * mm)) / 2;
  const slit = face(roundedRect(11 * mm, 0.45 * mm, 0.22 * mm), front + layer.bar, 6);
  slit.translate(0, earY, 0);

  // Bottom edge: USB-C between two rows of speaker holes
  const bottom = [];
  const onBottom = (shape, x) => {
    const g = face(shape, 0, 8);
    g.rotateX(Math.PI / 2); // faces -Y
    g.translate(x, -H / 2 - 0.0004, 0);
    bottom.push(g);
  };
  onBottom(roundedRect(8.6 * mm, 2.9 * mm, 1.45 * mm), 0);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const c = new Shape();
      c.absarc(0, 0, 0.55 * mm, 0, Math.PI * 2, false);
      onBottom(c, sign * (9 * mm + i * 2.1 * mm));
    }
  }
  scene.add(mesh('Openings', hole, [slit, ...bottom]));

  // Antenna bands: short breaks in the frame, on each side and across top and bottom
  const bandLen = T - 2 * 1.3 * mm;
  const bands = [];
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const side = new BoxGeometry(0.06 * mm, 1.0 * mm, bandLen);
      side.translate(sx * (W / 2 + 0.01 * mm), sy * (H / 2 - 21 * mm), 0);
      const cap = new BoxGeometry(1.0 * mm, 0.06 * mm, bandLen);
      cap.translate(sx * (W / 2 - 17 * mm), sy * (H / 2 + 0.01 * mm), 0);
      bands.push(side, cap);
    }
  }
  scene.add(mesh('Antennas', antenna, bands));

  return scene;
}

// Laptop -----------------------------------------------------------------------------------
// Millimetres from a 16" laptop (355.7 x 248.1 x 16.8), scaled to the old model's width
// (3.462 units). The lid pivots at the back of the base, at the old hinge.

function buildLaptop() {
  const mm = 3.462 / 355.7;
  const W = 355.7 * mm;
  const D = 248.1 * mm;
  const baseTop = -0.58;
  const baseH = 10.6 * mm;
  const baseBack = 0.015;
  const baseR = 10 * mm;

  const scene = new Scene();

  // Base: a flat aluminium slab, laid flat (extruded along Y)
  const baseGroup = new Group();
  baseGroup.name = 'Base';
  const bodyShape = roundedRect(W, D, baseR);
  const body = slab(bodyShape, 0, baseH, 1.4 * mm, 4, 16);
  body.rotateX(-Math.PI / 2); // shape Y -> -Z, extrusion -> +Y
  body.translate(0, baseTop - baseH, baseBack + D / 2);
  baseGroup.add(mesh('Body', aluminium, body));

  // Front thumb notch, a shallow scoop in the front lip
  const scoop = new BoxGeometry(70 * mm, 2.4 * mm, 3.2 * mm);
  scoop.translate(0, baseTop - 1.0 * mm, baseBack + D - 1.4 * mm);
  baseGroup.add(mesh('Scoop', well, scoop));

  // Keyboard well, keys and speaker grilles on the top face
  const top = baseTop + 0.001;
  const flat = (shape, z, y = top) => {
    const g = face(shape, 0, 24);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, z);
    return g;
  };

  const pitch = 18.9 * mm;
  const gap = 2.6 * mm;
  const kbW = 14.5 * pitch;
  const fnH = 0.62 * pitch;
  const kbD = fnH + 5 * pitch;
  const kbBack = baseBack + 13 * mm;
  baseGroup.add(mesh('KeyboardWell', well, flat(roundedRect(kbW + 4 * mm, kbD + 4 * mm, 3 * mm), kbBack + kbD / 2)));

  const rows = [
    { h: fnH, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
    { h: pitch, keys: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
    { h: pitch, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
    { h: pitch, keys: [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75] },
    { h: pitch, keys: [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25] },
    { h: pitch, keys: [1, 1, 1, 1.25, 5, 1.25, 1, 'arrows'] },
  ];
  const keyParts = [];
  const keyCap = (x, z, w, d) => {
    const g = slab(roundedRect(w, d, 1.6 * mm), 0, 0.5 * mm, 0, 1, 2);
    g.rotateX(-Math.PI / 2);
    g.translate(x, top, z);
    keyParts.push(g);
  };
  let z = kbBack + 2 * mm;
  for (const row of rows) {
    let x = -kbW / 2;
    for (const k of row.keys) {
      if (k === 'arrows') {
        const u = pitch;
        const half = (row.h - gap) / 2 - gap / 4;
        keyCap(x + u * 0.5, z + row.h - gap / 2 - half / 2 - 0.5 * mm, u - gap, half);
        keyCap(x + u * 1.5, z + gap / 2 + half / 2 + 0.5 * mm, u - gap, half);
        keyCap(x + u * 1.5, z + row.h - gap / 2 - half / 2 - 0.5 * mm, u - gap, half);
        keyCap(x + u * 2.5, z + row.h - gap / 2 - half / 2 - 0.5 * mm, u - gap, half);
        x += 3 * u;
        continue;
      }
      const w = k * pitch;
      keyCap(x + w / 2, z + row.h / 2, w - gap, row.h - gap);
      x += w;
    }
    z += row.h;
  }
  baseGroup.add(mesh('Keys', keys, keyParts));

  // Speaker grilles either side of the keyboard
  const grilleW = (W - kbW) / 2 - 22 * mm;
  const grilleX = kbW / 2 + 2 * mm + 9 * mm + grilleW / 2;
  const grilles = [-1, 1].map(sign => {
    const g = flat(roundedRect(grilleW, kbD, 2 * mm), kbBack + kbD / 2);
    g.translate(sign * grilleX, 0, 0);
    return g;
  });
  baseGroup.add(mesh('Grilles', well, grilles));

  // Trackpad: 160 x 100 mm glass, a hair proud of the deck
  const pad = flat(roundedRect(160 * mm, 100 * mm, 6 * mm), baseBack + D - 12 * mm - 50 * mm, top + 0.001);
  baseGroup.add(mesh('Trackpad', material('Trackpad', 0x24252a, { metalness: 0.3, roughness: 0.3 }), pad));

  // Hinge: the black barrel behind the deck that the lid turns on
  const barrel = new CylinderGeometry(3.4 * mm, 3.4 * mm, W - 2 * 30 * mm, 24);
  barrel.rotateZ(Math.PI / 2);
  barrel.translate(0, baseTop - 1.2 * mm, baseBack + 3.2 * mm);
  baseGroup.add(mesh('Hinge', hinge, barrel));

  // Ports along the sides, as on the 16": MagSafe, two Thunderbolt and the headphone jack
  // on the left; HDMI, Thunderbolt and the SD slot on the right
  const portY = baseTop - baseH / 2 + 0.3 * mm;
  const ports = [];
  const onSide = (sign, shape, zc) => {
    const g = face(shape, 0, 8);
    g.rotateY(sign * Math.PI / 2); // faces +X on the right, -X on the left
    g.translate(sign * (W / 2 + 0.0004), portY, baseBack + zc);
    ports.push(g);
  };
  const jack = new Shape();
  jack.absarc(0, 0, 1.75 * mm, 0, Math.PI * 2, false);
  onSide(-1, roundedRect(12.5 * mm, 2.6 * mm, 1.3 * mm), 52 * mm);
  onSide(-1, roundedRect(8.6 * mm, 2.9 * mm, 1.45 * mm), 72 * mm);
  onSide(-1, roundedRect(8.6 * mm, 2.9 * mm, 1.45 * mm), 86 * mm);
  onSide(-1, jack, 160 * mm);
  onSide(1, roundedRect(14 * mm, 4.4 * mm, 0.9 * mm), 52 * mm);
  onSide(1, roundedRect(8.6 * mm, 2.9 * mm, 1.45 * mm), 74 * mm);
  onSide(1, roundedRect(24 * mm, 1.5 * mm, 0.5 * mm), 102 * mm);
  baseGroup.add(mesh('Ports', hole, ports));

  scene.add(baseGroup);

  // Lid ------------------------------------------------------------------------------------
  const lid = new Group();
  lid.name = 'Frame';
  lid.position.set(0, baseTop, baseBack + 3.6 * mm);

  const lidT = 6 * mm;
  const lidBottom = -2.2 * mm; // drops a little behind the hinge, like the real one
  const lidH = 242 * mm;
  const lidCy = lidBottom + lidH / 2;
  const lidR = 11 * mm;

  // Shell: aluminium back, front face at z = 0
  const shell = slab(roundedRect(W, lidH, lidR), -lidT, 0, 1.2 * mm, 4, 16);
  shell.translate(0, lidCy, 0);
  lid.add(mesh('Lid', aluminium, shell));

  // Black glass across the whole front, inset from the edge by the aluminium lip
  const lip = 1.6 * mm;
  lid.add(mesh('Glass', glass, (() => {
    const g = face(roundedRect(W - 2 * lip, lidH - 2 * lip, lidR - lip), layer.glass, 24);
    g.translate(0, lidCy, 0);
    return g;
  })()));

  // Display: 3456 x 2234 at 254 ppi = 345.6 x 223.4 mm. The bottom 345.6 x 216 is 16:10
  // (the screenshot); the 7.4 mm strip above holds the menu bar and the camera notch.
  const dw = 345.6 * mm;
  const dh = 216 * mm;
  const stripH = 7.4 * mm;
  const sideBezel = (W - dw) / 2;
  const displayTop = lidBottom + lidH - sideBezel;
  const stripCy = displayTop - stripH / 2;
  const screenCy = displayTop - stripH - dh / 2;

  // The menu bar's panel runs behind the whole display, so its 9 mm top corners (taller
  // than the 7.4 mm strip) need no shape of their own; the screenshot covers the rest
  const panel = face(roundedRect(dw, dh + stripH, [9 * mm, 9 * mm, 0, 0]), layer.bar, 16);
  panel.translate(0, displayTop - (dh + stripH) / 2, 0);
  lid.add(mesh('MenuBar', bar, panel));

  const display = face(roundedRect(dw, dh, 0), layer.screen, 4);
  display.translate(0, screenCy, 0);
  lid.add(mesh('Screen', screen, display));

  // Camera notch: true black, with the lens in it
  const notchW = 52 * mm;
  const notch = face(roundedRect(notchW, stripH + 0.4 * mm, [0, 0, 2.6 * mm, 2.6 * mm]), layer.cutout, 12);
  notch.translate(0, displayTop - stripH / 2 + 0.2 * mm, 0);
  lid.add(mesh('Notch', ink, notch));
  const eye = new CylinderGeometry(1.15 * mm, 1.15 * mm, 0.0001, 24);
  eye.rotateX(Math.PI / 2);
  eye.translate(0, stripCy, layer.pupil);
  lid.add(mesh('Camera', pupil, eye));

  // Menu bar contents (dark mode): app menus on the left, status items and the clock on
  // the right. 1 pt = 0.2 mm on this display (1728 pt across).
  const pt = dw / 1728;
  const gz = layer.glyph;
  const menuY = stripCy;
  const left = -dw / 2 + 20 * pt;
  const menus = row(left, menuY, gz, pt, [
    x => text('Finder', x, menuY, gz, 10.5 * pt),
    ...['File', 'Edit', 'View', 'Go', 'Window', 'Help'].map(word => x => text(word, x, menuY, gz, 10.5 * pt, fontRegular)),
  ], 17);
  const clock = text('Mon Dec 1  9:41', 0, menuY, gz, 10.5 * pt, fontRegular);
  const tpt = pt * 0.85;
  const tray = row(0, menuY, gz, tpt, [x => wifi(x, menuY, gz, tpt), x => battery(x, menuY, gz, tpt)], 14);
  const right = dw / 2 - 20 * pt;
  clock.geos.forEach(g => g.translate(right - clock.width, 0, 0));
  [...tray.geos, ...tray.dim].forEach(g => g.translate(right - clock.width - 18 * pt - tray.width, 0, 0));
  lid.add(mesh('MenuGlyphs', glyph, [...menus.geos, ...clock.geos, ...tray.geos]));
  lid.add(mesh('MenuGlyphsDim', glyphDim, tray.dim));

  scene.add(lid);
  return scene;
}

// Export -----------------------------------------------------------------------------------

// Draco-compress every primitive (draco3d ships with three-stdlib; the site already loads
// its decoder from /draco/), so each model weighs tens of kilobytes, not hundreds.
const draco = await createEncoderModule({});

function dracoCompress(glb) {
  const buf = Buffer.from(glb);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart);

  const read = (index, Type) => {
    const acc = json.accessors[index];
    const view = json.bufferViews[acc.bufferView];
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[acc.type];
    const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const src = new Type(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + acc.count * comps * Type.BYTES_PER_ELEMENT));
    return { acc, comps, data: src };
  };

  const chunks = [];
  let offset = 0;
  const views = [];
  const push = bytes => {
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    chunks.push(Buffer.from(bytes), Buffer.alloc(pad));
    offset += bytes.length + pad;
    return views.length - 1;
  };

  const semantics = { POSITION: draco.POSITION, NORMAL: draco.NORMAL, TEXCOORD_0: draco.TEX_COORD };
  const bits = { POSITION: 14, NORMAL: 10, TEXCOORD_0: 12 };
  const accessors = [];

  for (const m of json.meshes) {
    for (const prim of m.primitives) {
      const builder = new draco.MeshBuilder();
      const dm = new draco.Mesh();
      const encoder = new draco.Encoder();
      const idx = read(prim.indices, json.accessors[prim.indices].componentType === 5125 ? Uint32Array : Uint16Array);
      builder.AddFacesToMesh(dm, idx.acc.count / 3, Uint32Array.from(idx.data));
      const ids = {};
      for (const [name, sem] of Object.entries(semantics)) {
        if (prim.attributes[name] == null) continue;
        const a = read(prim.attributes[name], Float32Array);
        ids[name] = builder.AddFloatAttributeToMesh(dm, sem, a.acc.count, a.comps, a.data);
        encoder.SetAttributeQuantization(sem, bits[name]);
      }
      encoder.SetSpeedOptions(5, 5);
      encoder.SetEncodingMethod(draco.MESH_EDGEBREAKER_ENCODING);
      const out = new draco.DracoInt8Array();
      const length = encoder.EncodeMeshToDracoBuffer(dm, out);
      const bytes = new Uint8Array(length);
      for (let i = 0; i < length; i++) bytes[i] = out.GetValue(i);
      const points = encoder.GetNumberOfEncodedPoints();
      const faces = encoder.GetNumberOfEncodedFaces();
      [out, encoder, dm, builder].forEach(o => draco.destroy(o));

      const view = push(bytes);
      const attributes = {};
      for (const name of Object.keys(ids)) {
        const old = json.accessors[prim.attributes[name]];
        accessors.push({ componentType: 5126, count: points, type: old.type, ...(old.min && { min: old.min, max: old.max }) });
        attributes[name] = accessors.length - 1;
      }
      accessors.push({ componentType: 5125, count: faces * 3, type: 'SCALAR' });
      prim.indices = accessors.length - 1;
      prim.attributes = attributes;
      prim.extensions = { KHR_draco_mesh_compression: { bufferView: view, attributes: ids } };
    }
  }

  json.accessors = accessors;
  json.bufferViews = views;
  json.buffers = [{ byteLength: offset }];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_draco_mesh_compression'])];
  json.extensionsRequired = ['KHR_draco_mesh_compression'];

  let jsonBytes = Buffer.from(JSON.stringify(json));
  jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
  const binBytes = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBytes.length + 8 + binBytes.length, 8);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([header, chunk(0x4e4f534a, jsonBytes), chunk(0x004e4942, binBytes)]);
}

async function write(scene, file) {
  const exporter = new GLTFExporter();
  const raw = await exporter.parseAsync(scene, { binary: true });
  const glb = process.env.NODRACO ? Buffer.from(raw) : dracoCompress(raw);
  writeFileSync(resolve(root, file), glb);
  console.log(`${file}: ${(glb.length / 1024).toFixed(0)} KB`);
}

await write(buildPhone(), 'app/assets/iphone-pro-max.glb');
await write(buildLaptop(), 'app/assets/macbook-pro-16.glb');
