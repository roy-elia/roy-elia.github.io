// "Chronolex": the dial. A heavy ring of the years 2006 to 2024 turns under a red hand. A comment gives it its words, the
// words set it spinning, and it ratchets down onto the year. Storyboard and facts: media-src/films/BRIEF.md, "mais".
import * as THREE from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { clamp, inOut, into, keys, lerp, linear, mix3, out, pill, random, seg, shards, slab, speak, spring, texture } from '../kit.js';
import { HIDDEN, createStage } from '../stage.js';

const INK = '#170d0c';
const RED = '#e3000f';
const PALE = '#fff4f1';
const TAU = Math.PI * 2;

// ---- Time -----------------------------------------------------------------------------------------------------------------
const YEARS = Array.from({ length: 19 }, (_, i) => 2006 + i);
const STEP = TAU / YEARS.length;
const END = 24;
const BLINKS = [
  { at: 3, night: 1, spot: [1.65, 0, 0.2], cover: '#0c0203', glow: '#ff2a1c' },
  { at: 8, night: 0, spot: [0, 0.2, 0], cover: RED, glow: '#ff6a4c' },
  { at: 11, night: 1, spot: [0, 0, 0], cover: '#0c0203', glow: '#ff2a1c' },
  { at: 12, night: 0, spot: [0, 0, 0], cover: '#f6dcda', glow: RED },
  { at: 13, night: 1, spot: [0, 0, 0], cover: '#0c0203', glow: '#ff2a1c' },
  { at: 16.5, night: 0, spot: [0, 0.1, 0], cover: RED, glow: '#ff6a4c' },
];

// The ring's turns. Each is a list of the moments one year clicks past the hand: it gathers speed, runs, then the clicks
// come slower and slower until the last one locks. `slow` is the pauses before each of the last clicks, last one first
function turning(start, lock, from, year, slow, quick, pace) {
  const need = (((YEARS.indexOf(year) - from) % 19) + 19) % 19;
  const sum = list => list.reduce((a, b) => a + b, 0);
  const left = lock - start - sum(slow) - sum(quick);
  let count = Math.max(1, Math.round(left / pace));
  while ((count + slow.length + quick.length) % 19 !== need) count += 1;
  const gaps = [...quick, ...Array(count).fill(left / count), ...[...slow].reverse()];
  const ticks = [];
  gaps.reduce((t, gap) => (ticks.push({ at: t + gap, gap }), t + gap), start);
  return { start, lock, from, ticks };
}
const TURNS = [
  turning(5.5, 7.5, 13, 2020, [0.25, 0.25, 0.125, 0.125, 0.0625, 0.0625, 0.0625, 0.0625, 0.045, 0.035, 0.028], [0.09, 0.06, 0.045, 0.035, 0.028, 0.022], 0.016),
  turning(9.5, 10, 14, 2021, [0.125, 0.0625, 0.045, 0.032], [0.04, 0.028], 0.014),
  turning(11.5, 12, 15, 2007, [0.125, 0.0625, 0.045, 0.032], [0.04, 0.028], 0.014),
];
// One click for each word that goes in, before the first turn
const FED = Array.from({ length: 11 }, (_, i) => 4.5 + i * 0.085);
// Which year is under the hand (0 is 2006), clicks and all
function yearAt(t) {
  if (t >= 13) return 14;
  const turn = TURNS.filter(({ start }) => t >= start).pop();
  // It draws back a little before each turn
  const back = 0.4 * TURNS.reduce((k, { start }) => (t < start ? Math.max(k, seg(t, start - 0.2, 0.2, out)) : k), 0);
  if (!turn) return 2 - back + FED.reduce((n, at) => n + spring(t, at, 0.13, 0.5), 0);
  const { ticks, from } = turn;
  if (t >= turn.lock) return from - back + ticks.length - 1 + spring(t, turn.lock, 0.15, 0.42);
  const i = ticks.findIndex(({ at }) => at > t);
  const { gap } = ticks[i];
  const since = t - (i ? ticks[i - 1].at : turn.start);
  // Quick clicks run together; a slow one jumps at its start, then waits for the next
  if (i === 0) return from - 0.4 * (1 - since / gap);
  const before = ticks[i - 1].gap;
  return from + i - 1 + (before < 0.06 ? since / gap : spring(t, ticks[i - 1].at, 0.12, 0.5));
}
const ticking = t => TURNS.reduce((k, { start, lock, ticks }) => (t < start || t > lock + 0.3 ? k : ticks.reduce((m, { at, gap }) => (t >= at && gap > 0.05 ? Math.max(m, Math.exp(-(t - at) * 26)) : m), k)), 0);

export async function createFilm(options) {
  const s = await createStage(options, {
    look: { ink: INK, accent: RED, day: '#fef7f5', edge: '#f0cdcd', warm: '#ffd2ca', cool: '#f7e6ea', dark: '#2b0607', deep: '#080102', strips: { left: '#ffe0d6', right: '#ff2416', floor: '#ff2c1c', room: '#120203' }, metal: '#b9a9a8' },
    blinks: BLINKS,
    wipe: 'clock',
    hits: [[0.5, 1], [2.5, 0.8], [3, 0.9], [7, 0.12], [7.25, 0.2], [7.5, 0.9], [8, 1.1], [9, 0.7], [10, 0.8], [11, 0.7], [12, 0.8], [13, 0.9], [16.5, 0.6], [17, 0.3], [18.5, 0.4], [19, 0.4], [19.5, 0.5], [20.42, 0.9], [21, 0.8]],
    drums: [[0.5, 2.5], [5.5, 7], [8, 12.75], [16.5, 23.75]],
    end: END,
    still: '/public/media/mais-live-full.jpg',
  });
  const { add, solid, plastic, white, place, panel, words, shock, nightAt, settle, thump, lightFrom, scene } = s;

  // ---- Solid type --------------------------------------------------------------------------------------------------------
  const ttf = new TTFLoader();
  const [bold, heavy] = await Promise.all([700, 800].map(async weight => new Font(ttf.parse(await (await fetch(`/node_modules/@fontsource/montserrat/files/montserrat-latin-${weight}-normal.woff`)).arrayBuffer()))));
  const advance = (font, letter, size) => ((font.data.glyphs[letter]?.ha ?? 0) * size) / font.data.resolution;
  // Thick letters, their left edge at 0 and their baseline at 0; centred puts their middle at 0
  function type(font, text, size, depth, { bevel = depth * 0.14, centred = true, curves = 8 } = {}) {
    const g = new THREE.ExtrudeGeometry(font.generateShapes(text, size), { depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 3, curveSegments: curves });
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    g.translate(centred ? -(min.x + max.x) / 2 : 0, centred ? -size * 0.35 : 0, bevel);
    g.userData.width = max.x - min.x;
    return g;
  }

  // ---- The dial ----------------------------------------------------------------------------------------------------------
  // Metal turned on a lathe catches the light in fans from its middle. The fans stay put while the ring turns
  const fans = (inner, outer, strong) =>
    texture(1024, 1024, c => {
      const g = c.createConicGradient(0.4, 512, 512);
      const stops = [[0, inner], [0.09, outer], [0.17, inner], [0.3, strong], [0.36, inner], [0.5, inner], [0.6, outer], [0.68, inner], [0.8, strong], [0.87, inner], [1, inner]];
      for (const [at, color] of stops) g.addColorStop(at, color);
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 1024);
      // The tool's own fine grooves
      const next = random(5);
      for (let r = 6; r < 730; r += 2.6) {
        c.strokeStyle = `rgba(${next() > 0.5 ? '255,235,230' : '0,0,0'},${next() * 0.1})`;
        c.lineWidth = 1.4;
        c.beginPath();
        c.arc(512, 512, r, 0, TAU);
        c.stroke();
      }
    });
  // A turned solid from its section, [radius, height] pairs; its axis is z. Its front is mapped flat, as the fans need
  const turned = (section, radius) => {
    const g = new THREE.LatheGeometry(section.map(p => new THREE.Vector2(...p)), 192);
    g.rotateX(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, 0.5 + p.getX(i) / radius / 2, 0.5 + p.getY(i) / radius / 2);
    return g;
  };
  const steel = new THREE.MeshPhysicalMaterial({ color: '#ffe4d4', metalness: 1, roughness: 0.2, envMapIntensity: 0.95 });
  const dark = new THREE.MeshPhysicalMaterial({ map: fans('#1d1413', '#4b3a37', '#8a716c'), metalness: 0.85, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.9 });
  const face_ = new THREE.MeshPhysicalMaterial({ map: fans('#120c0c', '#2c1f1d', '#6d5752'), metalness: 0.9, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.9 });
  // Red that stays red under the room's pale light
  const gloss = (color = RED) => plastic(color, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.45, emissive: new THREE.Color(color), emissiveIntensity: 0.22 });
  const lacquer = gloss();
  const ember = new THREE.MeshBasicMaterial({ color: RED, toneMapped: false });
  const R = 1.33;

  const dial = add(new THREE.Group());
  // Bezel: a polished channel with a coin edge
  add(solid(turned([[1.55, -0.16], [1.7, -0.16], [1.74, -0.12], [1.74, 0.1], [1.7, 0.155], [1.655, 0.17], [1.6, 0.16], [1.56, 0.1], [1.55, 0.02], [1.55, -0.16]], 1.74), steel), dial);
  const coin = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.021, 0.021, 0.2, 10).rotateX(Math.PI / 2), steel, 190), dial);
  coin.castShadow = true;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 190; i++) coin.setMatrixAt(i, matrix.makeTranslation(Math.cos((i / 190) * TAU) * 1.742, Math.sin((i / 190) * TAU) * 1.742, -0.01));
  // The ring of years, a shallow cone, and the glowing seams either side of it
  add(solid(turned([[1.08, -0.1], [1.08, 0.1], [1.095, 0.115], [1.53, 0.07], [1.54, 0.055], [1.54, -0.1]], 1.6), dark), dial);
  for (const r of [1.546, 1.068]) add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.011, 10, 200), ember), dial).position.z = 0.072;
  add(solid(new THREE.CylinderGeometry(1.72, 1.72, 0.08, 128).rotateX(Math.PI / 2), dark), dial).position.z = -0.17;
  // The middle, sunk, with one fine red circle
  add(solid(turned([[1.0, -0.1], [0.94, -0.03], [0.6, -0.02], [0.59, 0.0], [0.32, 0.01], [HIDDEN, 0.01]], 1.0), face_), dial);
  add(new THREE.Mesh(new THREE.TorusGeometry(0.595, 0.006, 8, 160), ember), dial).position.z = 0.004;

  const pips = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 10, 6), steel, 76), dial);
  for (let i = 0; i < 76; i++) pips.setMatrixAt(i, matrix.makeTranslation(Math.cos((i / 76) * TAU) * 0.72, Math.sin((i / 76) * TAU) * 0.72, -0.018));
  // The pawl that rides the ratchet wheel and drops at each click
  const pawl = add(new THREE.Group(), dial);
  pawl.position.set(0.66, 0.44, 0.05);
  add(solid(slab(0.27, 0.075, 0.04, 0.03, 0.01), lacquer), pawl).position.x = 0.1;
  add(solid(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 32).rotateX(Math.PI / 2), steel), pawl);

  const ring = add(new THREE.Group(), dial);
  // The ratchet wheel: two saw teeth to a year
  const saw = new THREE.Shape();
  for (let i = 0; i < 38; i++) {
    const a = Math.PI / 2 + (i / 38) * TAU;
    const b = a + TAU / 38;
    if (i === 0) saw.moveTo(Math.cos(a) * 1.055, Math.sin(a) * 1.055);
    saw.lineTo(Math.cos(a) * 0.985, Math.sin(a) * 0.985);
    saw.lineTo(Math.cos(b) * 1.055, Math.sin(b) * 1.055);
  }
  saw.holes.push(new THREE.Path().absarc(0, 0, 0.94, 0, TAU, true));
  add(solid(new THREE.ExtrudeGeometry(saw, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2, curveSegments: 90 }), steel), ring).position.z = -0.03;
  const numerals = YEARS.map((year, i) => {
    const slot = add(new THREE.Group(), ring);
    slot.rotation.z = -i * STEP;
    const g = type(heavy, `${year}`, 0.152, 0.024, { bevel: 0.0025 });
    const mesh = add(solid(g, new THREE.MeshStandardMaterial({ color: PALE, roughness: 0.4, emissive: new THREE.Color('#ff2a14') })), slot);
    mesh.position.set(0, R - 0.02, 0.088);
    mesh.scale.x = 0.385 / g.userData.width;
    const mark = add(solid(slab(0.026, 0.1, 0.03, 0.01, 0.005), mesh.material), slot);
    mark.position.set(0, 1.478, 0.09);
    return { mesh, material: mesh.material };
  });
  const minor = add(new THREE.InstancedMesh(new THREE.BoxGeometry(0.009, 0.045, 0.012), new THREE.MeshStandardMaterial({ color: '#c9a9a4', roughness: 0.5, emissive: new THREE.Color('#ff2a14') }), 95), ring);
  for (let i = 0; i < 95; i++) minor.setMatrixAt(i, matrix.makeRotationZ((-i / 95) * TAU).multiply(new THREE.Matrix4().makeTranslation(0, i % 5 ? 1.5 : 20, 0.078)));

  // The hand: a long blade from a counterweight, ending in a window that frames the year
  const hand = add(new THREE.Group(), dial);
  const blade = new THREE.Shape();
  blade.moveTo(-0.075, 0);
  blade.lineTo(-0.03, R - 0.15);
  blade.lineTo(0.03, R - 0.15);
  blade.lineTo(0.075, 0);
  blade.lineTo(0.05, -0.42);
  blade.absarc(0, -0.5, 0.13, 0.65, Math.PI - 0.65, true);
  blade.lineTo(-0.05, -0.42);
  const lifted = { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 24 };
  add(solid(new THREE.ExtrudeGeometry(blade, lifted), lacquer), hand).position.z = 0.135;
  const round = (w, h, r, Kind) => {
    const p = new Kind();
    p.moveTo(-w / 2 + r, -h / 2);
    p.lineTo(w / 2 - r, -h / 2);
    p.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0);
    p.lineTo(w / 2, h / 2 - r);
    p.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
    p.lineTo(-w / 2 + r, h / 2);
    p.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI);
    p.lineTo(-w / 2, -h / 2 + r);
    p.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5);
    return p;
  };
  const frame = round(0.5, 0.27, 0.07, THREE.Shape);
  frame.holes.push(round(0.44, 0.205, 0.045, THREE.Path));
  add(solid(new THREE.ExtrudeGeometry(frame, lifted), lacquer), hand).position.set(0, R - 0.02, 0.085);
  // The light the window throws on its year
  const beam = add(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ map: texture(256, 192, (c, w, h) => {
    c.setTransform(1, 0, 0, h / w, 0, 0);
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
  }), color: '#ff2a14', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), hand);
  beam.position.set(0, R - 0.02, 0.13);
  add(solid(turned([[0.2, 0.0], [0.2, 0.24], [0.17, 0.27], [0.12, 0.275], [0.11, 0.3], [HIDDEN, 0.31]], 0.2), steel), dial);
  const hub = add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 32, 16).scale(1, 1, 0.5), new THREE.MeshBasicMaterial({ color: RED, toneMapped: false })), dial);
  hub.position.z = 0.305;
  // How near the guess comes: three years either side, lit on the ring
  const near = add(new THREE.Mesh(new THREE.RingGeometry(1.11, 1.525, 96, 1, Math.PI / 2 - 1, 2), new THREE.MeshBasicMaterial({ color: '#ff2214', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), dial);
  near.position.z = 0.12;

  // Puts the dial at a place, with `year` under twelve o'clock and its hand at `lean` clockwise. heat: how hot it runs
  function setDial(at, rotation, scale, year, { lean = 0, heat = 0, night = 0, roll = 0, span = [0, 0], day = 0, tick = 0 } = {}) {
    place(dial, at, rotation, scale);
    dial.rotation.z += roll;
    if (!dial.visible) return;
    ring.rotation.z = year * STEP;
    hand.rotation.z = -lean;
    pawl.rotation.z = 0.95 - tick * 0.32;
    const under = year + lean / STEP;
    numerals.forEach(({ mesh, material }, i) => {
      const off = Math.abs((((i - under) % 19) + 28.5) % 19 - 9.5);
      const lit = Math.exp(-((off / 0.36) ** 2));
      const side = (((i - year) % 19) + 28.5) % 19 - 9.5;
      const inside = side > -0.4 - span[0] && side < 0.4 + span[1] && span[0] + span[1] > 0 ? 1 : 0;
      material.color.set(night ? '#ffd8cf' : PALE);
      material.emissive.set(lit > 0.5 || inside ? '#ff9c78' : '#ff2a14');
      material.emissiveIntensity = night ? 0.3 + heat * 0.35 + lit * 1.3 + inside * 0.8 : day + lit * 0.25;
      mesh.scale.y = 1 + lit * 0.1;
    });
    minor.material.emissiveIntensity = night * (0.5 + heat);
    lacquer.emissiveIntensity = night ? 0.5 + heat * 0.6 : 0.25;
    ember.color.set('#ff2412').multiplyScalar(night ? 0.95 + heat * 1.5 : 0.8);
    hub.material.color.set(night ? '#ff4a30' : RED).multiplyScalar(night ? 1 + heat * 2.5 : 1);
    beam.material.opacity = night * (0.16 + heat * 0.25);
    near.visible = span[0] + span[1] > 0;
    if (near.visible) {
      near.geometry.dispose();
      const [a, b] = [Math.PI / 2 - (span[1] + 0.5) * STEP, (span[0] + span[1] + 1) * STEP];
      near.geometry = new THREE.RingGeometry(1.11, 1.525, 96, 1, a, b);
      near.material.opacity = 0.2 + heat * 0.2;
    }
    dial.updateMatrixWorld(true);
  }
  const onDial = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(dial.matrixWorld);

  // ---- Comments, their words solid letters that can leave -----------------------------------------------------------------
  const glyphs = {};
  const embers = add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3a1c').multiplyScalar(3), toneMapped: false }), 260));
  embers.frustumCulled = false;
  const dummy = new THREE.Object3D();
  function comment(lines, { w, h, size: most, year }) {
    const wide = text => [...text].reduce((x, letter) => x + (letter === ' ' ? 0.27 : advance(bold, letter, 1) * 0.985), 0);
    const size = Math.min(most, (w - 0.56) / Math.max(...lines.map(wide)));
    const group = panel(w, h, (c, cw) => {
      const u = cw / w;
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, cw, cw);
      c.fillStyle = RED;
      c.beginPath();
      c.arc(0.36 * u, 0.3 * u, 0.13 * u, 0, TAU);
      c.fill();
      c.fillStyle = '#e9d9d7';
      pill(c, 0.6 * u, 0.24 * u, 0.95 * u, 0.12 * u);
      c.fill();
      // The two arrows any comment has
      c.lineWidth = 0.035 * u;
      c.lineCap = c.lineJoin = 'round';
      c.strokeStyle = '#d9c2bf';
      for (const [x, k] of [[w - 0.68, 1], [w - 0.36, -1]]) {
        c.beginPath();
        c.moveTo((x - 0.08) * u, (0.3 + 0.035 * k) * u);
        c.lineTo(x * u, (0.3 - 0.045 * k) * u);
        c.lineTo((x + 0.08) * u, (0.3 + 0.035 * k) * u);
        c.stroke();
      }
    }, { depth: 0.16, radius: 0.16, px: 300, body: plastic('#ffffff') });
    const letters = [];
    let word = -1;
    lines.forEach((text, row) => {
      let x = -w / 2 + 0.26;
      const y = h / 2 - 0.86 - row * size * 1.32 + size * 0.1;
      text.split(' ').forEach(part => {
        word += 1;
        const middle = x + (wide(part) * size) / 2;
        [...part].forEach((letter, i) => {
          const g = (glyphs[letter + size] ??= type(bold, letter, size, 0.045, { centred: false, curves: 6 }));
          const mesh = add(solid(g, new THREE.MeshStandardMaterial({ color: INK, roughness: 0.45, emissive: new THREE.Color('#ff8a5c'), emissiveIntensity: 0 })));
          letters.push({ mesh, word, ranks: [part.length - 1 - i, i], middle, home: [x, y, 0.083] });
          x += advance(bold, letter, size) * 0.985;
        });
        x += size * 0.27;
      });
    });
    group.letters = letters;
    if (year) {
      // What is on its other side
      const back = add(new THREE.Group(), group);
      back.rotation.y = Math.PI;
      add(solid(slab(w, h, 0.06, 0.16), gloss()), back).position.z = 0.09;
      group.year = add(solid(type(heavy, year, 0.87, 0.26, { bevel: 0.03, curves: 16 }), plastic('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.14 })), back);
      group.year.position.z = 0.11;
    }
    return group;
  }
  // Where each letter is: on its slab until its word's turn, then up, alight, and round into the dial's middle
  const spin = new THREE.Quaternion();
  const twist = new THREE.Quaternion();
  const Z = new THREE.Vector3(0, 0, 1);
  const hotNight = new THREE.Color('#ffe0d6');
  const hotDay = new THREE.Color(RED);
  const hotGlow = new THREE.Color('#ff8a5c');
  function pour(slabbed, t, start, gap, { rise = 0.24, takes = 0.95, trail = 0.026, turns = 0.85, bend = -1, mirror = 0 } = {}) {
    slabbed.updateMatrixWorld(true);
    const night = nightAt(t);
    const shown = slabbed.visible;
    // At night the comment is in the site's dark mode, so its words can be seen to light
    slabbed.face.material.color.set(night ? '#5a1c18' : '#ffffff');
    slabbed.body.material.color.set(night ? '#2a0a09' : '#ffffff');
    slabbed.body.material.emissive.set(night ? '#1c0504' : '#292424');
    for (const { mesh, word, ranks, middle, home } of slabbed.letters) {
      const from = start + word * gap;
      const up = seg(t, from, rise, out);
      const k = seg(t, from + rise * 0.75 + ranks[mirror] * trail, takes, x => 0.25 * x + 0.75 * x * x);
      mesh.visible = shown && k < 1;
      if (!mesh.visible) continue;
      const rest = new THREE.Vector3(middle + (home[0] - middle) * (1 + up * 0.14), home[1], home[2] + up * 0.42).applyMatrix4(slabbed.matrixWorld);
      const scale = slabbed.scale.x;
      spin.copy(slabbed.quaternion);
      if (k > 0) {
        // Round the hub in the dial's own plane, closing in
        const own = dial.worldToLocal(rest.clone());
        const r0 = Math.hypot(own.x, own.y);
        const a0 = Math.atan2(own.y, own.x);
        const spiral = q => {
          const r = r0 * (1 - q) ** 1.15 + 0.02;
          const a = a0 - bend * q * q * turns * TAU;
          return onDial(Math.cos(a) * r, Math.sin(a) * r * (Math.sin(a) < 0 ? lerp(1, 0.72, inOut(Math.min(1, q * 2.5))) : 1), lerp(own.z, 0.36, q) + Math.sin(q * Math.PI) * 0.95);
        };
        rest.copy(spiral(k));
        const ahead = spiral(Math.min(1, k + 0.02));
        const turn = Math.atan2(ahead.y - rest.y, ahead.x - rest.x) + mirror * Math.PI;
        twist.setFromAxisAngle(Z, k > 0.98 ? 0 : turn);
        spin.slerp(twist, seg(k, 0, 0.3));
      }
      mesh.position.copy(rest);
      mesh.quaternion.copy(spin);
      mesh.scale.setScalar(Math.max(HIDDEN, scale * lerp(1 + up * 0.14, 0.42, k ** 2.4)));
      mesh.material.color.set(night ? '#ffe2da' : INK).lerp(night ? hotNight : hotDay, up);
      mesh.material.emissive.set('#ffc4b2').lerp(hotGlow, up);
      mesh.material.emissiveIntensity = night ? lerp(0.5, 1.5 + k, up) : up * 0.2;
    }
  }
  const hideLetters = slabbed => slabbed.letters.forEach(({ mesh }) => (mesh.visible = false));

  const quarantine = comment(['Anyone else stuck', 'at home in quarantine?', 'Zoom calls all day'], { w: 3.9, h: 1.76, size: 0.3 });
  const rounds = [
    { slab: comment(['This meme is fire', 'fr fr no cap'], { w: 3.5, h: 1.72, size: 0.33, year: '2021' }), at: 9, lock: 10, until: 11, side: -1 },
    { slab: comment(['Ron Paul 2008!', 'The digg front page', 'is all about it'], { w: 3.5, h: 1.86, size: 0.3, year: '2007' }), at: 11, lock: 12, until: 13, side: 1 },
  ];

  // ---- The year, enormous ------------------------------------------------------------------------------------------------
  const huge = gloss();
  const digits = (() => {
    const size = 1.38;
    let x = 0;
    const list = [...'2020.'].map(letter => {
      const mesh = add(solid(type(heavy, letter, size, 0.5, { bevel: 0.045, curves: 24 }), huge));
      const wide = advance(heavy, letter, size) * 0.965;
      const seat = x + wide / 2;
      x += wide;
      return { mesh, seat };
    });
    // The full stop is centred on its middle like the rest, its height kept
    return list.map(({ mesh, seat }) => ({ mesh, x: seat - x / 2 }));
  })();

  // ---- The team -----------------------------------------------------------------------------------------------------------
  const discs = [0, 1, 2, 3].map(i => {
    const group = add(new THREE.Group());
    add(solid(turned([[HIDDEN, -0.1], [0.56, -0.1], [0.6, -0.06], [0.6, 0.06], [0.565, 0.1], [0.5, 0.1], [0.485, 0.075], [HIDDEN, 0.075]], 0.6), steel), group);
    const inlay = add(solid(new THREE.CylinderGeometry(0.485, 0.485, 0.2, 96).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 })), group);
    inlay.position.z = -0.013;
    const shoulders = new THREE.Shape().absarc(0, 0, 0.25, 0, Math.PI, false);
    const person = add(new THREE.Group(), group);
    person.position.z = 0.09;
    const bone = plastic('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.15 });
    add(solid(new THREE.ExtrudeGeometry(shoulders, { ...lifted, depth: 0.03 }), bone), person).position.y = -0.25;
    add(solid(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 48).rotateX(Math.PI / 2), bone), person).position.set(0, 0.15, 0.02);
    return { group, inlay, i };
  });
  const stack = ['Text pipeline', 'Backend', 'Website'].map((text, i) => {
    const group = add(new THREE.Group());
    const color = [INK, '#8f0b12', RED][i];
    add(solid(slab(3.3, 0.72, 0.66, 0.1, 0.03), gloss(color)), group);
    const letters = add(solid(type(heavy, text, 0.3, 0.06, { curves: 10 }), white), group);
    letters.position.z = 0.33;
    return { group, at: 18.5 + i * 0.5, y: -0.9 + i * 0.735 };
  });

  // ---- The mark, as app/assets/logos/mais.svg draws it (its 64 is 1.5 here) ------------------------------------------------
  const mark = add(new THREE.Group());
  const u = 1.5 / 64;
  add(solid(slab(1.5, 1.5, 0.24, 14 * u, 0.03), gloss('#df000d')), mark);
  const chalk = plastic('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.22 });
  const capped = (length, thick) => new THREE.CapsuleGeometry(thick / 2, length, 8, 24).translate(0, length / 2, 0);
  const gape = Math.atan2(10.93, 13.02);
  const letterC = add(new THREE.Group(), mark);
  letterC.position.z = 0.13;
  add(solid(new THREE.TorusGeometry(17 * u, 3 * u, 20, 120, TAU - gape * 2), chalk), letterC).rotation.z = gape;
  for (const a of [gape, -gape]) add(solid(new THREE.SphereGeometry(3 * u, 24, 16), chalk), letterC).position.set(Math.cos(a) * 17 * u, Math.sin(a) * 17 * u, 0);
  const [minute, hour] = [9.5, 7].map(length => {
    const mesh = add(solid(capped(length * u, 4 * u), chalk), mark);
    mesh.position.z = 0.15;
    return mesh;
  });
  add(solid(new THREE.SphereGeometry(2.6 * u, 24, 16), chalk), mark).position.z = 0.16;

  // ---- Words --------------------------------------------------------------------------------------------------------------
  const say = words({
    when: ['When was', { size: 0.86, centred: true }], written: ['this written?', { size: 0.86, centred: true }],
    read: ['Read', { size: 0.56 }], theWords: ['the words.', { size: 0.56 }],
    close: ['How close?', { size: 0.9, centred: true }],
    about: ['About 3 years off,', { size: 0.58, centred: true }], average: ['on average.', { size: 0.58, centred: true }],
    team: ['Team of four.', { size: 0.8, centred: true }],
    iBuilt: ['I built', { size: 0.86 }],
    chrono: ['Chrono', { size: 0.98 }], lex: ['lex', { size: 0.98 }],
    best: ['Best for dating a comment', { size: 0.4, centred: true, weight: 700 }], alone: ['by its words alone.', { size: 0.4, centred: true, weight: 700 }],
  });
  const nameWide = say.chrono.userData.width + say.lex.userData.width - 0.03;

  // ---- What flies off -----------------------------------------------------------------------------------------------------
  const HOT = ['#e3000f', '#ff4a30', '#170d0c', '#ffb09c', '#ffffff'];
  const bits = { slab: add(shards(70, ['#ffffff', '#f3d6d3', RED], 11, 0.07)), year: add(shards(150, HOT, 23)), a: add(shards(80, HOT, 31, 0.07)), b: add(shards(80, HOT, 41, 0.07)), crash: add(shards(90, HOT, 61)), mark: add(shards(110, HOT, 53)) };
  // Sparks off the hand while the ring runs, and embers that follow the words in
  const next = random(77);
  const sparks = Array.from({ length: 150 }, () => ({ at: 5.62 + next() ** 1.25 * 1.75, life: 0.25 + next() * 0.4, speed: 1.6 + next() * 2.6, up: next() * 1.5 - 0.3, z: next() * 1.6, size: 0.006 + next() * 0.009 }));
  const motes = Array.from({ length: 110 }, () => ({ at: 3.5 + next() * 1.75, a: next() * 0.9 - 0.45, r: 1.9 + next() * 1.5, turn: 0.5 + next() * 0.5, z: next() * 0.9, size: 0.008 + next() * 0.016, takes: 0.6 + next() * 0.4 }));
  function fire(t) {
    let n = 0;
    const put = (p, size, long = 1, angle = 0) => {
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, angle);
      dummy.scale.set(size * long, size, size);
      dummy.updateMatrix();
      embers.setMatrixAt(n++, dummy.matrix);
    };
    if (t > 3.4 && t < 8) {
      for (const { at, life, speed, up, z, size } of sparks) {
        const k = (t - at) / life;
        if (k <= 0 || k >= 1) continue;
        const dt = t - at;
        put(onDial(-0.26 - speed * dt, R + up * dt - 2.2 * dt * dt, 0.2 + z * dt), size * (1 - k), 5, Math.atan2(-(up - 4.4 * dt), speed));
      }
      for (const { at, a, r, turn, z, size, takes } of motes) {
        const k = (t - at) / takes;
        if (k <= 0 || k >= 1) continue;
        const angle = Math.PI + a - k * k * turn * TAU;
        put(onDial(Math.cos(angle) * r * (1 - k), Math.sin(angle) * r * (1 - k), 0.35 + z * Math.sin(k * Math.PI)), size * Math.min(1, k * 6));
      }
    }
    embers.count = n;
    embers.visible = n > 0;
    embers.instanceMatrix.needsUpdate = true;
  }

  // ---- Direction ------------------------------------------------------------------------------------------------------------
  // The hand goes round with the wipe it draws: once to bring the dark, once more to clear it
  const sweep = (t, at) => (t <= at - 0.2 || t >= at + 0.4 ? 0 : TAU * (t < at ? into((t - at + 0.2) / 0.2) : out((t - at) / 0.4)));

  const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

  function direct(t) {
    const night = nightAt(t);
    const year = yearAt(t);
    const beat = thump(t);
    const click = ticking(t);
    const push = seg(t, 0.9, 1.3, linear) * (1 - seg(t, 2.1, 0.5));
    let shot = [push * 0.12, 0.05, 8 - push * 0.45, 0, 0, 0, 0.03];

    // ---- The dial, wherever it is
    if (t < 8) {
      // It rolls in like the wheel it is, rocks, and stands
      const roll = seg(t, 1.98, 0.52, x => 1 - (1 - x) ** 2);
      const rock = Math.sin((t - 2.5) * 13) * settle(t, 2.5, 6);
      const x = lerp(7.2, 1.65, roll) - rock * 0.05;
      const fed = FED.reduce((k, at) => Math.max(k, settle(t, at, 9)), 0) * (t < 5.6 ? 1 : 0);
      const run = seg(t, 5.5, 0.5) * (1 - seg(t, 6.7, 0.8));
      const near8 = seg(t, 5.3, 1.5);
      setDial([x, 0, 0], [lerp(-0.12, -0.3, near8), lerp(-0.2, 0, near8) + Math.sin(t * 1.1) * 0.03, 0], t < 1.98 ? 0 : 1 + fed * 0.018, year, {
        night, tick: click, roll: (1 - roll) * -3.2 + rock * 0.03, lean: sweep(t, 3) - 0.62 * seg(t, 2.52, 0.24, out) * (1 - seg(t, 2.8, 0.05, linear)) + click * 0.05 - run * 0.05 * Math.sin(t * 160),
        heat: fed * 0.35 + run * 0.8 + settle(t, 7.5, 5) * 1.2,
      });
    } else if (t < 13) {
      const aside = seg(t, 8.92, 0.32);
      const right = t < 11;
      const seat = right ? mix3([0, -1.42, -1.3], [1.76, 0, 0], aside) : [-1.76, 0, 0];
      const run = Math.max(...TURNS.slice(1).map(({ start, lock }) => seg(t, start, 0.15) * (1 - seg(t, lock - 0.15, 0.15))));
      setDial(seat, [lerp(-0.1, -0.12, aside), (right ? -0.2 : 0.2) * aside + Math.sin(t * 1.1) * 0.03, 0], lerp(1.86, 0.95, right ? aside : 1) * (1 + 0.012 * beat), year, { night, tick: click, lean: click * 0.05, heat: run + settle(t, 11, 4) * 0.6 });
    } else if (t < 16.5) {
      // Laid down like a floor, its far side the horizon. The hand cannot keep still
      const tremble = (Math.sin(t * 31) * 0.05 + Math.sin(t * 47) * 0.032) * (0.6 + 0.4 * Math.sin(t * 5));
      const reach = keys(t, [[14, 0], [14.5, -3], [14.75, -3], [15.25, 3], [15.6, 3], [16.1, 0]], x => inOut(x));
      const span = [3 * seg(t, 14, 0.5), 3 * seg(t, 14.85, 0.4)];
      setDial([0, -2.12, 0.9], [-0.86 + seg(t, 13, 3.4, linear) * 0.06, 0, 0], 2.05, 14, { night, lean: reach * STEP + sweep(t, 13) + tremble * (1 - seg(t, 16, 0.3)), heat: 0.15 + settle(t, 14.5, 4) * 0.8 + settle(t, 15.25, 4) * 0.8 + seg(t, 16.2, 0.3, into) * 1.5, span });
    } else if (t > 20.05 && t < 20.92) {
      // It rolls back in, straight through what was built, and shrinks into the mark
      const x = lerp(-6.4, 0, seg(t, 20.08, 0.54, q => 1 - (1 - q) ** 1.7));
      const shrink = seg(t, 20.56, 0.36, q => q ** 1.8);
      setDial([x, lerp(0.05, 1.0, shrink), 0.3 + Math.sin(shrink * Math.PI) * 0.8], [-0.1, (shrink * Math.PI) / 2, 0], lerp(1.02, 0.46, shrink), 14 + shrink * 24, { roll: -x / 1.74 });
    } else place(dial, [0, 0, 0], [0, 0, 0], 0);

    // ---- 1. When was this written?
    if (t < 5.7) {
      const land = seg(t, -0.5, 1, x => x ** 2.4);
      const lower = seg(t, 0.7, 0.36);
      const aside = seg(t, 2.16, 0.44);
      const gone = seg(t, 5.2, 0.42, into);
      const jolt = Math.sin((t - 0.5) * 30) * settle(t, 0.5, 8);
      const nudge = Math.sin((t - 2.5) * 20) * settle(t, 2.5, 7);
      const p = mix3(mix3(mix3([0.5, 0.4, 4.7], [0, 0.1, 0.7], land), [0, -0.82, 0.1], lower), [-1.78, -0.5, 0.1], aside);
      place(quarantine, [p[0] - gone * 4 - nudge * 0.06, p[1] + Math.sin(t * 1.9) * 0.03 - gone * 0.6, p[2] + Math.sin(aside * Math.PI) * 0.5 + gone * 3],
        [lerp(0.9, -0.08, land) + jolt * 0.06 - Math.sin(lower * Math.PI) * 0.25, lerp(-1.3, -0.1, land) + jolt * 0.05 + aside * 0.3 + Math.sin(t * 1.4) * 0.04 - gone * 1.6, lerp(0.7, -0.03, land) + jolt * 0.03 + aside * 0.05 + gone * 0.5],
        gone === 1 ? 0 : lerp(lerp(1.28, 0.8, lower), 0.7, aside));
      pour(quarantine, t, 3.4, 0.085);
    } else {
      place(quarantine, [0, 0, 0], [0, 0, 0], 0);
      hideLetters(quarantine);
    }
    bits.slab.burst(t, 0.5, [0, 0, 0.4], { reach: 1.4, fall: 1.4, spread: [1.6, 0.7] });
    speak(say.when, t, 0.78, 2.1, [0, 1.08, 0.2], { color: INK, step: 0.014, away: [-1, 0] });
    speak(say.written, t, 0.92, 2.08, [0, 0.28, 0.2], { color: RED, step: 0.014, away: [-1, 0] });

    // ---- 2. The words go in
    speak(say.read, t, 3.12, 4.42, [-3.12, 1.12, 0.1], { color: PALE, away: [-1, 0] });
    speak(say.theWords, t, 3.2, 4.44, [-3.12, 0.5, 0.1], { color: '#ff5b45', step: 0.014, away: [-1, 0] });
    fire(t);
    if (t >= 3 && t < 8) {
      const follow = seg(t, 4.3, 0.7);
      const centre = seg(t, 5.12, 0.6);
      const top = seg(t, 5.7, 1.5);
      shot = mix(mix([0, 0.05, 8, 0, 0, 0, 0.03], [-0.7, -1.3, 6.1, 0.35, -0.34, 0.2, 0.03], follow), [1.65, -0.5, 6.9, 1.65, 0.1, 0, 0.03], centre);
      shot = mix(shot, [1.65 + Math.sin(t * 0.9) * 0.12, 1.62, 2.75, 1.65, 1.08, -0.42, 0.012], top);
      shot[2] -= seg(t, 7.4, 0.6, linear) * 0.25;
      lightFrom([dial.position.x, lerp(0, 0.9, top), 0], '#ff2c1c', 0.9 + settle(t, 7.5, 4) * 0.8);
      if (top > 0) s.room.pool.value.set(0.5, 0.6, 0.7);
    }

    // ---- 3. 2020
    digits.forEach(({ mesh, x }, i) => {
      const k = spring(t, 7.98 + i * 0.03, 0.36, 0.55);
      const knocked = seg(t, 8.96 + i * 0.018, 0.5, linear);
      const idle = Math.sin(t * 2.3 + i * 0.8) * 0.03;
      place(mesh, [lerp(0, x, k) + knocked * (3.2 + i * 0.7), lerp(1.1, -0.3, k) + idle + knocked * (1.4 + (i % 2) * 1.1) - knocked * knocked * 5, lerp(-0.6, 0.35, k) + knocked * 3.4], [lerp(-1.4, 0, k) + knocked * 3 * (i % 2 ? 1 : -1), idle * 1.6 + Math.sin(t * 1.2) * 0.1 + knocked * 4, knocked * (i % 2 ? -4 : 3)], t < 7.98 || knocked === 1 ? 0 : Math.max(0.05, k) * (1 + 0.025 * beat));
    });
    bits.year.burst(t, 8, [0, 0, 0.5], { reach: 1.7, fall: 2, spread: [1.6, 0.4] });

    // ---- 4. Two more, quickly
    rounds.forEach(({ slab: card, at, lock, until, side }, i) => {
      bits[i ? 'b' : 'a'].burst(t < until ? t : 0, lock, [side * 1.68, 0, 0.7], { reach: 1.1, fall: 1.6, spread: [1.2, 0.5] });
      if (t < at - 0.3 || t >= until) {
        place(card, [0, 0, 0], [0, 0, 0], 0);
        hideLetters(card);
        return;
      }
      const come = seg(t, at - 0.3, 0.3, into);
      const flip = spring(t, lock - 0.14, 0.42, 0.6);
      const jolt = Math.sin((t - at) * 30) * settle(t, at, 9);
      const swell = Math.sin(clamp(flip) * Math.PI);
      const p = mix3([side * 5.2, 0.9, 5.4], [side * 1.56, 0, 0.1], come);
      place(card, [p[0] - side * swell * 0.3, p[1] + Math.sin(t * 2.1) * 0.03, p[2] + swell * 1.3], [lerp(0.8, -0.06, come) + jolt * 0.07, side * (1 - come) * 1.5 - side * 0.14 + jolt * 0.05 - side * Math.PI * flip, side * (1 - come) * -0.6 + 0.02], 0.9);
      card.year.scale.set(1, 1, Math.max(0.05, spring(t, lock, 0.36, 0.45)));
      pour(card, t, at + 0.42, 0.012, { rise: 0.14, takes: 0.36, trail: 0.01, turns: 0.6, bend: i ? 1 : -1, mirror: i });
      if (night) lightFrom([-side * 1.72, 0, 0], '#ff2c1c', 1);
    });
    if (t >= 8 && t < 13) {
      // Closing in on each year while it is there to read
      const close = rounds.reduce((k, { lock, side }) => k + side * seg(t, lock, 0.9, linear) * (1 - seg(t, lock + 0.8, 0.2)), 0);
      shot = [Math.sin(t * 0.7) * 0.22 + close * 0.5, 0.1, 8 - (t < 9 ? seg(t, 8, 1, linear) * 0.35 : 0) - Math.abs(close) * 0.35, close * 0.12, 0, 0, 0.03];
    }

    // ---- 5. How close?
    speak(say.close, t, 13.06, 14.24, [0, 0.96, 0.3], { color: PALE, step: 0.014 });
    speak(say.about, t, 14.42, 16.1, [0, 1.2, 0.3], { color: PALE });
    speak(say.average, t, 14.86, 16.12, [0, 0.64, 0.3], { color: '#ff5b45', step: 0.016 });
    if (t >= 13 && t < 16.5) {
      const dive = seg(t, 16.12, 0.38, into);
      shot = [Math.sin((t - 13) * 0.6) * 0.3, lerp(0.35, 0.05, seg(t, 13, 3, linear)), 8 - dive * 3.6, 0, lerp(0, -0.4, dive), 0, 0.03];
      lightFrom([0, -0.3, 0.6], '#ff2c1c', 1.1);
    }

    // ---- 6. Team of four. One of them lights
    const struck = (p, r, since, away, spun) => {
      const dt = Math.max(0, since);
      return [p.map((v, i) => v + away[i] * dt - (i === 1 ? 5 * dt * dt : 0)), r.map((v, i) => v + spun[i] * dt)];
    };
    discs.forEach(({ group, inlay, i }) => {
      const mine = i === 3;
      const come = spring(t, 16.46 + i * 0.125, 0.4, 0.56);
      const leave = seg(t, 17.72 + i * 0.05, 0.36, into);
      const lift = seg(t, 17.74, 0.46);
      const seat = [-2.25 + i * 1.5, 0.5, 0.2];
      const lit = mine ? seg(t, 17.5, 0.12) : 0;
      inlay.material.color.set(INK).lerp(new THREE.Color(RED), lit);
      let p = mix3([0, 0.1, -3], seat, come);
      let r = [Math.sin(t * 1.7 + i) * 0.08 - 0.05, (1 - come) * -4 + Math.sin(t * 1.3 + i * 0.9) * 0.16, 0];
      let size = 1.12 * clamp(come, 0.01, 1.2) * (1 + (mine ? 0.16 * (lit - lift) + 0.06 * settle(t, 17.5, 5) : 0));
      if (mine) {
        p = mix3(p, [-2.5, -0.42, 0.3], lift);
        p[2] += Math.sin(lift * Math.PI) * 1.4;
        // It hops as each part lands
        for (const { at } of stack) p[1] += Math.max(0, Math.sin((t - at) * 11)) * settle(t, at, 6) * 0.34;
        r[1] += lift * TAU;
        size = lerp(size, 1.12, lift);
        [p, r] = struck(p, r, t - 20.27, [7, 4.6, 4], [5, 9, -6]);
      } else {
        p = [p[0] - leave * 1.2, p[1] - leave * 4.2, p[2] + leave * 2];
        r[0] += leave * 3;
        size *= leave === 1 ? 0 : 1;
      }
      place(group, p, r, t < 16.46 || t > 21.2 ? 0 : size);
    });
    speak(say.team, t, 16.6, 17.8, [0, -0.78, 0.4], { color: INK, step: 0.014 });
    speak(say.iBuilt, t, 17.9, 20.1, [-3.1, 0.72, 0.2], { color: INK, away: [-1, 0] });
    stack.forEach(({ group, at, y }, i) => {
      const fall = seg(t, at - 0.26, 0.26, into);
      const later = stack.slice(i + 1).reduce((k, other) => k + settle(t, other.at, 12) * 0.05, 0);
      const squash = settle(t, at, 12) * 0.14 + later;
      const [p, r] = struck([1.42 + (i - 1) * 0.05, y + (1 - fall) * 3.4 - squash * 0.35, (1 - fall) * 1.6], [0.1 + (1 - fall) * 0.6, -0.24 + (i - 1) * 0.05 + Math.sin(t * 1.1) * 0.02, (1 - fall) * (i % 2 ? 0.4 : -0.4)], t - 20.4 - i * 0.012, [9 + i * 2, 1.5 + i * 2.6, 3 - i], [2 - i, 3, -2.5 - i * 2]);
      place(group, p, r, t < at - 0.26 || t > 21.2 ? 0 : 1);
      group.scale.set(1 + squash * 0.35, 1 - squash, 1 + squash * 0.35);
    });

    // ---- 7. The mark
    if (t > 20.9 && t < END + 0.3) {
      const k = spring(t, 20.88, 0.4, 0.5);
      const leave = seg(t, END - 0.12, 0.4, into);
      const wind = 1 - seg(t, 20.88, 1.1, out);
      place(mark, [0, 1.0 + Math.sin(t * 1.6) * 0.03 - leave * 2.2, 0.2 - leave * 1.5], [-0.05 + Math.sin(t * 1.2) * 0.05, (1 - clamp(k)) * -Math.PI * 0.5 + Math.sin((t - 21) * 1.7) * 0.32, 0], 0.88 * Math.max(0.62, k) * (1 - leave) * (1 + 0.02 * beat));
      minute.rotation.z = wind * TAU * 3;
      hour.rotation.z = -Math.PI / 2 + wind * TAU;
    } else place(mark, [0, 0, 0], [0, 0, 0], 0);
    bits.crash.burst(t, 20.4, [0.4, -0.2, 0.6], { reach: 1.5, fall: 2.4, spread: [0.4, 0.6] });
    bits.mark.burst(t, 21, [0, 0.9, 0.3], { reach: 1.5, fall: 1.6, spread: [0.5, 0.4] });
    speak(say.chrono, t, 21, 23.72, [-nameWide / 2, -0.08, 0.3], { color: INK });
    speak(say.lex, t, 21.13, 23.75, [-nameWide / 2 + say.chrono.userData.width - 0.03, -0.08, 0.3], { color: RED });
    speak(say.best, t, 21.92, 23.78, [0, -0.68, 0.3], { color: INK, step: 0.014 });
    speak(say.alone, t, 22.42, 23.8, [0, -1.09, 0.3], { color: RED, step: 0.014 });
    if (t >= 16.5) shot = [Math.sin(t * 0.7) * 0.25, 0.12, 8 - seg(t, 21, 3, linear) * 0.3, 0, 0, 0, 0.03];

    // ---- Rings a landing sends out
    shock(t, 0.5, [0, 0.1, 0.4], RED, 3.4);
    shock(t, 7.5, [1.65, 1.25, -0.3], '#ff3a24', 1.6, [-0.3, 0, 0]);
    shock(t, 8, [0, -0.2, -0.2], RED, 4.2);
    for (const { lock, side } of rounds) shock(t, lock, [side * 1.68, 0, 0.3], RED, 2.6);
    shock(t, 17.5, [2.25, 0.5, 0.4], RED, 1.7);
    shock(t, 21, [0, 0.9, 0], RED, 3);
    return shot;
  }

  scene.updateMatrixWorld(true);
  return s.film({ direct });
}
