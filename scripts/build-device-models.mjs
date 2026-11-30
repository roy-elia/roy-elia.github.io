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
  MeshStandardMaterial,
  Scene,
  Shape,
  ShapeGeometry,
} from 'three';
import { createRequire } from 'node:module';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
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

// Space-black anodised aluminium: dark, with enough sheen for the lights to find the edges
const aluminium = material('Aluminium', 0x2a2b30, { metalness: 0.45, roughness: 0.42 });
// The rounded edge band, a shade lighter, so the silhouette reads against a dark page
const edge = material('Edge', 0x3a3b41, { metalness: 0.6, roughness: 0.32 });
// Black cover glass around the display
const glass = material('Glass', 0x050506, { metalness: 0.1, roughness: 0.12 });
// The display itself; model.jsx swaps in an unlit material and the screenshot
const screen = material('Screen', 0x1f2025, { roughness: 0.7 });
// Camera notch, island, lenses
const ink = material('Ink', 0x020203, { metalness: 0.2, roughness: 0.2 });
const lens = material('Lens', 0x0b0d14, { metalness: 0.5, roughness: 0.08 });
// The status bar and menu bar the island and notch sit in: lit, but near black
const statusBar = material('StatusBar', 0x111114, { roughness: 0.5 });
const keys = material('Keys', 0x0c0c0e, { roughness: 0.75 });
const well = material('Well', 0x1b1c20, { metalness: 0.3, roughness: 0.55 });

// Geometry helpers -------------------------------------------------------------------------

/** A rounded rectangle centred on the origin; radii per corner [tl, tr, br, bl]. */
function roundedRect(width, height, radius) {
  const [tl, tr, br, bl] = Array.isArray(radius) ? radius : [radius, radius, radius, radius];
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

/** A continuous-curvature corner (closer to Apple's squircle than a circular arc). */
function squircleRect(width, height, radius, segments = 12) {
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
      const px = cx + r * Math.sign(c) * Math.abs(c) ** (2 / 5);
      const py = cy + r * Math.sign(sn) * Math.abs(sn) ** (2 / 5);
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

// Phone ------------------------------------------------------------------------------------
// Millimetres from a 6.9" Pro Max (163.4 x 78.0 x 8.75), scaled so it stands as tall as the
// old model (4.236 units).

function buildPhone() {
  const mm = 4.236 / 163.4;
  const W = 78.0 * mm;
  const H = 163.4 * mm;
  const T = 8.75 * mm;
  const R = 12.8 * mm; // outer corner
  const front = T / 2;
  const back = -T / 2;

  // Display: 1320 x 2868 at 460 ppi, 1.15 mm of black glass around it (even on all sides)
  const sw = 72.9 * mm;
  const sh = 158.4 * mm;
  const sr = 10.6 * mm;

  const scene = new Scene();

  // The aluminium band: flat sides, softly rounded front and back edges
  const band = slab(squircleRect(W, H, R), back, front, 1.3 * mm, 5, 12);
  scene.add(mesh('Body', edge, band));

  // Front cover glass, flush with the band, slightly inset at the rounded edge
  const glassShape = squircleRect(W - 1.1 * mm, H - 1.1 * mm, R - 0.55 * mm);
  scene.add(mesh('Glass', glass, face(glassShape, front + 0.0005, 12)));

  // Back glass panel (matte) and the full-width camera plateau
  const backPanel = face(squircleRect(W - 1.1 * mm, H - 1.1 * mm, R - 0.55 * mm), 0, 12);
  backPanel.rotateY(Math.PI);
  backPanel.translate(0, 0, back - 0.0005);
  const plateauH = 40 * mm;
  const plateauY = H / 2 - 1.4 * mm - plateauH / 2;
  const plateau = slab(roundedRect(W - 2.6 * mm, plateauH, [R - 1.4 * mm, R - 1.4 * mm, 6 * mm, 6 * mm]), -1.6 * mm, 0, 0.6 * mm, 2, 8);
  plateau.translate(0, plateauY, back);
  scene.add(mesh('Back', aluminium, [backPanel, plateau]));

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
  scene.add(mesh('LensRings', edge, lensRing));
  scene.add(mesh('Lenses', lens, lensParts));

  // Buttons: action and volume on the left, side button and camera control on the right
  const button = (x, y, len, w = 2.4 * mm, d = 0.7 * mm) => {
    const g = slab(roundedRect(d * 2, len, d * 0.9), -w / 2, w / 2, 0.3 * mm, 1, 4);
    g.translate(x, y, 0);
    return g;
  };
  const side = W / 2 - 0.25 * mm;
  scene.add(
    mesh('Buttons', edge, [
      button(-side, H / 2 - 31 * mm, 6.5 * mm),
      button(-side, H / 2 - 47 * mm, 10 * mm),
      button(-side, H / 2 - 61 * mm, 10 * mm),
      button(side, H / 2 - 47 * mm, 17 * mm),
      button(side, H / 2 - 95 * mm, 15 * mm, 2.0 * mm, 0.45 * mm),
    ])
  );

  // The display. Like iOS, content starts under a status bar (59 of 956 pt); the band is
  // the same dark strip the laptop's notch sits in, so the island reads on it, and the
  // screenshot (390:844, taller than what is left) fills the rest, cropped at the bottom.
  const statusH = sh * (59 / 956);
  const contentH = sh - statusH;
  const vSpan = contentH / sw / (844 / 390);
  scene.add(mesh('StatusBar', statusBar, face(squircleRect(sw, sh, sr), front + 0.0009, 12)));
  const content = face(roundedRect(sw, contentH, [0, 0, sr * 0.92, sr * 0.92]), front + 0.0012, 12, vSpan);
  content.translate(0, -statusH / 2, 0);
  scene.add(mesh('Screen', screen, content));

  // Dynamic island: 20.9 x 6.1 mm pill, 1.9 mm under the top of the display
  const ih = 6.1 * mm;
  const island = face(roundedRect(20.9 * mm, ih, ih / 2), front + 0.0035, 24);
  island.translate(0, sh / 2 - 1.9 * mm - ih / 2, 0);
  scene.add(mesh('Island', ink, island));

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
  const top = baseTop + 0.0006;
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
  const pad = flat(roundedRect(160 * mm, 100 * mm, 6 * mm), baseBack + D - 12 * mm - 50 * mm, top + 0.0004);
  baseGroup.add(mesh('Trackpad', material('Trackpad', 0x24252a, { metalness: 0.3, roughness: 0.3 }), pad));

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
    const g = face(roundedRect(W - 2 * lip, lidH - 2 * lip, lidR - lip), 0.0005, 24);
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

  const strip = face(roundedRect(dw, stripH, [9 * mm, 9 * mm, 0, 0]), 0.0012, 16);
  strip.translate(0, stripCy, 0);
  lid.add(mesh('MenuBar', statusBar, strip));

  const notchW = 52 * mm;
  const notch = face(roundedRect(notchW, stripH + 0.5 * mm, [0, 0, 2.6 * mm, 2.6 * mm]), 0.0018, 12);
  notch.translate(0, displayTop - stripH / 2 + 0.25 * mm, 0);
  const camera = new CylinderGeometry(1.1 * mm, 1.1 * mm, 0.2 * mm, 20);
  camera.rotateX(Math.PI / 2);
  camera.translate(0, displayTop - stripH / 2, 0.0024);
  lid.add(mesh('Notch', ink, notch));
  lid.add(mesh('Camera', lens, camera));

  const display = face(roundedRect(dw, dh, 0), 0.0012, 4);
  display.translate(0, screenCy, 0);
  lid.add(mesh('Screen', screen, display));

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
