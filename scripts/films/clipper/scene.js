// The Clipper demo film. One lost link, start to finish: the usual clipboard has room for one copy, so the next one
// smashes it; Clipper keeps them all, finds the link again, hides what looks like a password, and lets Claude look too.
// The cards, the shelf, the document and the Claude panel are pictures of the demo itself in use (media-src/films/clipper/ui).
import * as THREE from 'three';
import { HIDDEN, createStage, loadImage } from '../stage.js';
import { SYSTEM, arc, clamp, face, into, keys, lerp, linear, mix3, out, pill, random, roundedBox, roundedShape, seg, shards, slab, speak, spring, texture } from '../kit.js';

// The whole film is one family of colour: navy, Clipper's blue with a light and a deep one, and white
const INK = '#101a3a';
const BLUE = '#3d7bff';
const PALE = '#ffffff';
const SKY = '#7fb0ff';
const DEEP = '#1d4bd2';
const S = 1.5; // a card's side
const D = 0.2; // and how thick it is
const END = 27.5;

// ---- What is drawn on the cards, 600 x 600 --------------------------------------------------------------------------
const write = (c, lines, x, y, { size = 80, weight = 700, color = INK, font = SYSTEM, gap = 1.16, align = 'left' } = {}) => {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  lines.forEach((text, i) => c.fillText(text, x, y + i * size * gap));
};
const headed = (title, hue, body, paint) => (c, w, h) => {
  c.fillStyle = body;
  c.fillRect(0, 0, w, h);
  c.fillStyle = hue;
  c.fillRect(0, 0, w, 150);
  c.fillStyle = 'rgb(255 255 255 / 0.18)';
  c.fillRect(0, 0, w, 6);
  write(c, [title], 44, 80, { size: 68, weight: 800, color: '#ffffff' });
  paint(c, w, h);
};
const drawKey = (c, color) => {
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 34;
  c.beginPath();
  c.arc(168, 340, 72, 0, 7);
  c.stroke();
  for (const [x, y, w, h] of [[240, 322, 290, 36], [430, 340, 34, 86], [496, 340, 34, 70]]) {
    pill(c, x, y, w, h, 12);
    c.fill();
  }
};
const DRAW = {
  // A drawing of a key, never anything typed
  secret: headed('Secret', DEEP, '#ffffff', c => drawKey(c, DEEP)),
};

export async function createFilm(options) {
  const s = await createStage(options, {
    look: {
      ink: INK, accent: BLUE, key: '#16235a', metal: '#a3add0',
      day: [0.985, 0.992, 1.0], edge: [0.82, 0.865, 1.0], warm: [0.87, 0.91, 1.0], cool: [0.84, 0.92, 1.0], dark: [0.06, 0.1, 0.27], deep: [0.018, 0.032, 0.11],
      strips: { left: '#8fc0ff', right: '#3d7bff', floor: '#2f55ff', room: '#050a20' },
    },
    blinks: [
      { at: 4, night: 1, cover: '#0c1c5c', glow: '#5fa0ff' }, { at: 8.5, night: 0, cover: BLUE, glow: '#cfe0ff' },
      { at: 16, night: 1, cover: '#0c1c5c', glow: '#5fa0ff' }, { at: 19.5, night: 0, cover: BLUE, glow: '#cfe0ff' },
      { at: 23.5, night: 0, cover: BLUE, glow: '#cfe0ff' },
    ],
    wipe: 'panel',
    hits: [
      [0.5, 0.9], [2, 1.8], [4, 1.6], [4.5, 0.8], [5, 0.8], [5.5, 0.8], [6, 0.8], [6.5, 1], [8.5, 1.5], [13, 0.6], [14, 1.3],
      [16.5, 0.7], [17.5, 1.9], [18, 0.6], [20.5, 0.4], [21.5, 1], [24.5, 1.2],
    ],
    drums: [[0, 1.75], [2, 3.75], [4.5, 8.25], [8.5, 15.75], [19.5, 23.25], [23.5, END]],
    end: END,
    invite: 'Try it yourself.',
    still: '/media-src/films/clipper/first-laptop.png',
  });
  const { add, solid, plastic, place, settle, shock, lightFrom, nightAt, strike, scene } = s;
  const ui = Object.fromEntries(
    await Promise.all(
      ['shelf-all', 'shelf-1', 'shelf-2', 'shelf-3', 'shelf-4', 'shelf-5', 'windows-before', 'windows-after', 'claude-answer', 'shelf-secret'].map(async name => [name, await loadImage(`/media-src/films/clipper/ui/${name}.png`)])
    )
  );

  // ---- Cards ---------------------------------------------------------------------------------------------------------
  // The print is lit from within as much as from the room, so it stays readable at night, under a clear gloss
  const prints = [];
  const print = map => {
    const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map, emissive: '#ffffff', emissiveMap: map, roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.4 });
    prints.push(material);
    return material;
  };
  const shapes = { body: slab(S, S, D, 0.17, 0.028), front: face(S - 0.05, S - 0.05, 0.15) };
  const gloss = color => plastic(color, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1 });
  function makeCard(draw, color) {
    const group = add(new THREE.Group());
    add(solid(shapes.body, gloss(color)), group);
    const front = add(solid(shapes.front, print(texture(600, 600, draw)), { cast: false }), group);
    front.position.z = D / 2 + 0.004;
    return group;
  }
  // The demo's own pictures keep their light and shade, with every colour in them turned to the film's blue
  const blued = draw => (c, w, h) => {
    draw(c, w, h);
    c.globalCompositeOperation = 'hue';
    c.fillStyle = BLUE;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
  };
  // The demo's own cards, cut from its shelf: 442 px wide, one every 507.5
  const CUT = { text: 0, link: 1, colour: 2, code: 3, image: 4 };
  const cutCard = kind => blued((c, w, h) => c.drawImage(ui['shelf-all'], 67 + CUT[kind] * 507.6, 169, 440, 440, 0, 0, w, h));
  const card = Object.fromEntries(Object.keys(CUT).map(kind => [kind, makeCard(cutCard(kind), BLUE)]));
  card.secret = makeCard(DRAW.secret, DEEP);
  const secretFaces = [card.secret.children[1].material, print(texture(600, 600, blued((c, w, h) => c.drawImage(ui['shelf-secret'], 67, 169, 440, 440, 0, 0, w, h))))];
  const row = ['link', 'text', 'colour', 'code', 'image'].map(kind => card[kind]);

  // The first card in pieces: its print cut along a crooked grid
  const pieces = [];
  {
    const N = 6;
    const next = random(11);
    const grid = Array.from({ length: N + 1 }, (_, j) =>
      Array.from({ length: N + 1 }, (_, i) => [i, j].map((v, axis) => ((v + (v % N && [i, j][1 - axis] % N ? next() * 0.8 - 0.4 : 0)) / N - 0.5) * S))
    );
    const side = gloss(BLUE);
    const front = print(texture(600, 600, cutCard('link')));
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const corners = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
        // Every other cell breaks again, along a diagonal
        for (const points of (i + j) % 2 ? [corners] : [corners.slice(0, 3), [corners[0], corners[2], corners[3]]]) {
          const [cx, cy] = [0, 1].map(axis => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
          const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x - cx, y - cy))), { depth: D, bevelEnabled: false });
          geometry.translate(0, 0, -D / 2);
          const { position, uv } = geometry.attributes;
          for (let v = 0; v < position.count; v++) uv.setXY(v, (position.getX(v) + cx) / S + 0.5, (position.getY(v) + cy) / S + 0.5);
          const mesh = add(solid(geometry, [front, side]));
          mesh.userData = { cx, cy, out: 1.6 + next() * 3.2, lift: next() * 2 - 0.4, near: 0.6 + next() * next() * 7, spin: [next() * 14 - 7, next() * 14 - 7, next() * 10 - 5], life: 0.8 + next() * 0.5 };
          pieces.push(mesh);
        }
      }
  }

  // ---- The tray with room for one, and the document that takes three ----------------------------------------------------
  const rim = (w, h, d, r, thick) => {
    const shape = roundedShape(w, h, r);
    shape.holes.push(roundedShape(w - thick * 2, h - thick * 2, r - thick * 0.6));
    return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 16 });
  };
  const porcelain = plastic('#ffffff', { roughness: 0.25, clearcoat: 1, emissive: new THREE.Color('#dfe8ff'), emissiveIntensity: 0.2 });
  const SEAT = D / 2 + 0.06;
  const tray = add(new THREE.Group());
  add(solid(slab(2.02, 2.02, 0.1, 0.3, 0.02), plastic('#dfe7ff')), tray);
  add(solid(rim(2.02, 2.02, 0.16, 0.3, 0.17), porcelain), tray).position.z = 0.04;

  // ---- The real thing: the shelf, the document it pastes into, and Claude's panel ------------------------------------------
  const WIDE = 6.1; // the shelf, 2628 x 666 px
  const PX = WIDE / 2628;
  // Its cards are the solid ones above, standing on it, so the picture under them is cleared
  const shelfArt = name => blued((c, w, h) => {
    const k = w / 2628;
    c.drawImage(ui[name], 0, 0, w, h);
    c.drawImage(ui['shelf-5'], 560, 140, 2040, 526, 30 * k, 140 * k, 2580 * k, 526 * k);
  });
  const glass = s.panel(WIDE, 666 * PX, shelfArt('shelf-all'), { depth: 0.16, radius: 0.12, body: gloss('#dfe6ff') });
  const typed = ['shelf-all', 'shelf-1', 'shelf-2', 'shelf-3', 'shelf-4', 'shelf-5'].map(name => texture(2628, 666, shelfArt(name)));
  const slotOf = i => [(67 + i * 507.6 + 220 - 1314) * PX, (333 - 389) * PX, 0.08 + (D * 0.66) / 2];
  const SLOT = (440 * PX) / S;

  const paste = name => (c, w, h) => {
    const k = w / 1153;
    c.drawImage(ui[name], 1256, 0, 1153, 640, 0, 0, w, h);
    // Its three buttons, grey as in the window beside it
    c.drawImage(ui[name], 30, 18, 150, 46, 25 * k, 18 * k, 150 * k, 46 * k);
  };
  const PAGE = { w: 4.5, h: (4.5 * 640) / 1153 };
  const page = s.panel(PAGE.w, PAGE.h, paste('windows-before'), { depth: 0.16, radius: 0.13, body: porcelain });
  const pages = ['windows-before', 'windows-after'].map(name => texture(1730, 960, paste(name)));

  // Claude's panel, down to its answer; each part shows when it is its turn
  const CHAT = { w: 3.3, h: (3.3 * 640) / 930 };
  const chatTo = parts => (c, w, h) => {
    const k = w / 930;
    blued(chatIn(parts))(c, w, h);
    // Claude's own mark stays its own colour
    c.drawImage(ui['claude-answer'], 36, 42, 56, 56, 36 * k, 42 * k, 56 * k, 56 * k);
  };
  const chatIn = parts => (c, w, h) => {
    const k = w / 930;
    c.fillStyle = '#fafaf9';
    c.fillRect(0, 0, w, h);
    for (const [y, tall] of [[0, 140], [150, 150], [310, 90], [410, 230]].slice(0, parts)) c.drawImage(ui['claude-answer'], 0, y, 930, tall, 0, y * k, w, tall * k);
  };
  const chat = s.panel(CHAT.w, CHAT.h, chatTo(1), { depth: 0.2, radius: 0.16, body: gloss('#e6edff') });
  const chats = [1, 2, 3, 4].map(parts => texture(1860, 1280, chatTo(parts)));

  // ---- The shelf -----------------------------------------------------------------------------------------------------------
  const ledge = (long, color) => {
    const group = add(new THREE.Group());
    add(solid(roundedBox(long, 0.15, 1.1, 0.06), plastic(color, { roughness: 0.25, clearcoat: 1 })), group);
    group.edge = add(new THREE.Mesh(new THREE.BoxGeometry(long - 0.2, 0.035, 0.01), new THREE.MeshBasicMaterial({ color: BLUE, toneMapped: false })), group);
    group.edge.position.set(0, 0, 0.552);
    return group;
  };
  const shelf = ledge(17, '#1b2a6b');

  // ---- Bar and padlock ----------------------------------------------------------------------------------------------------
  const bar = add(new THREE.Group());
  add(solid(slab(2.24, 0.7, 0.34, 0.14, 0.04), plastic('#1c2856', { roughness: 0.2, metalness: 0.35, clearcoat: 1 })), bar);
  const dots = Array.from({ length: 8 }, (_, i) => {
    const dot = add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshBasicMaterial({ toneMapped: false })), bar);
    dot.position.set((i - 3.5) * 0.24, 0, 0.18);
    return dot;
  });
  const lock = add(new THREE.Group());
  add(solid(roundedBox(0.62, 0.5, 0.26, 0.09), plastic('#ffffff', { roughness: 0.22, clearcoat: 1, emissive: new THREE.Color(SKY), emissiveIntensity: 0.4 })), lock);
  add(solid(new THREE.CircleGeometry(0.075, 24), new THREE.MeshBasicMaterial({ color: INK })), lock).position.set(0, 0, 0.134);
  const steel = plastic('#dfe6ff', { metalness: 0.7, roughness: 0.2 });
  const shackle = add(new THREE.Group(), lock);
  add(solid(new THREE.TorusGeometry(0.19, 0.05, 16, 40, Math.PI), steel), shackle).position.y = 0.17;
  for (const x of [-0.19, 0.19]) add(solid(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 20), steel), shackle).position.set(x, 0.08, 0);

  // ---- The mark: three paperclips fanned on a white tile (app/assets/logos/clipper.webp) ------------------------------------
  const mark = add(new THREE.Group());
  add(solid(slab(1.6, 1.6, 0.26, 0.4, 0.04), porcelain), mark);
  const clips = ['#9dbbff', '#3d7bff', '#1d4bd2'].map((color, i) => {
    const g = 0.135;
    const [top, low] = [0.26, -0.3];
    const points = [];
    const bend = (cx, cy, r, from, to) => {
      for (let k = 0; k <= 14; k++) points.push(new THREE.Vector3(cx + r * Math.cos(lerp(from, to, k / 14)), cy + r * Math.sin(lerp(from, to, k / 14)), 0));
    };
    points.push(new THREE.Vector3(1.5 * g, -0.2, 0));
    bend(0, top, 1.5 * g, 0, Math.PI);
    bend(-0.5 * g, low, g, Math.PI, 2 * Math.PI);
    bend(0, top - 0.04, 0.5 * g, 0, Math.PI);
    points.push(new THREE.Vector3(-0.5 * g, -0.2, 0));
    // Straight between the bends, so the curve through the points cannot bulge
    const path = new THREE.CurvePath();
    for (let k = 1; k < points.length; k++) path.add(new THREE.LineCurve3(points[k - 1], points[k]));
    const clip = add(new THREE.Group(), mark);
    const wire = add(solid(new THREE.TubeGeometry(path, 300, 0.044, 14), gloss(color)), clip);
    wire.position.y = 0.3;
    for (const end of [points[0], points[points.length - 1]]) add(solid(new THREE.SphereGeometry(0.044, 16, 12), wire.material), wire).position.copy(end);
    clip.position.set([-0.06, 0, 0.06][i], -0.32, 0.17 + i * 0.09);
    return clip;
  });

  const keycap = {
    command: s.makeKey('⌘', 'command'), c: s.makeKey('C', ''), shift: s.makeKey('⇧', 'shift'), v: s.makeKey('V', ''), enter: s.makeKey('↩', 'return', { wide: 1.5 }),
  };
  const left = { size: 0.42 };
  const over = { size: 0.42, centred: true };
  const say = s.words({
    ever1: ['Ever copied', left], ever2: ['a link,', left], ever3: ['then copied', left], ever4: ['something else', left], ever5: ['over it?', left],
    is1: ['Clipper is a Mac app', { size: 0.44, centred: true }], is2: ['that keeps everything you copy.', { size: 0.33, centred: true }],
    press1: ['Press ⇧⌘V', over], press2: ['and type what you remember.', { size: 0.34, centred: true }], paste: ['Press Return to paste it.', { size: 0.32, centred: true }],
    hide1: ['It hides', left], hide2: ['anything that', left], hide3: ['looks like', left], hide4: ['a password.', left],
    ask1: ['Claude can find', { size: 0.36 }], ask2: ['the link too,', { size: 0.36 }], ask3: ['through MCP.', { size: 0.36 }],
    name: ['Clipper', { size: 0.74, centred: true }], best1: ['Best for people who', { size: 0.42, weight: 700, centred: true }], best2: ['keep losing links.', { size: 0.42, weight: 700, centred: true }],
  });
  const dust = [
    ['smash', 90, [BLUE, '#ffffff', SKY, INK], 5, 0.07], ['paste', 70, [BLUE, '#ffffff', SKY], 9, 0.07], ['bar', 60, [BLUE, SKY, '#ffffff'], 13, 0.06],
    ['mark', 110, [BLUE, SKY, DEEP, '#ffffff', INK], 31, 0.08],
  ].reduce((all, [id, count, colors, seed, size]) => ({ ...all, [id]: add(shards(count, colors, seed, size)) }), {});

  // ---- Moves ------------------------------------------------------------------------------------------------------------------
  const props = [...Object.values(card), ...pieces, ...Object.values(keycap), tray, page, shelf, glass, chat, bar, lock, mark];
  // Where a point on a tilted thing is in the room
  const on = (object, at) => {
    object.updateMatrixWorld(true);
    return object.localToWorld(new THREE.Vector3(...at)).toArray();
  };
  const turned = (rotation, spin, k) => rotation.map((v, i) => v + spin[i] * k);
  // A card thrown from the lens that hits its place at `at`: it speeds up all the way, squashes and rattles to rest
  function slap(object, t, at, home, rotation, { from = [0.4, 3.2, 6], spin = [-1.5, 0.7, 0.6], takes = 0.4, size = 1, lift = [0, 0.7, 0] } = {}) {
    if (t < at - takes) return;
    const k = seg(t, at - takes, takes, x => x * x * (0.4 + 0.6 * x));
    const ring = Math.sin((t - at) * 40) * settle(t, at, 8);
    place(object, arc(from, home, k, lift), turned(turned(rotation, spin, 1 - k), [0.09, 0.05, 0.05], ring), size);
    const flatter = settle(t, at, 13);
    object.scale.set(size * (1 + 0.1 * flatter), size * (1 + 0.1 * flatter), size * (1 - 0.55 * flatter));
  }
  const press = (list, t, times) => list.forEach(key => key.press(Math.max(...times.map(at => (t > at - 0.05 ? seg(t, at - 0.05, 0.05, out) * (1 - seg(t, at + 0.08, 0.22)) : 0)))));
  const TRAY = { at: [1.75, -0.02, 0], turn: [-0.24, -0.3, 0.05], size: 1.16 };
  // Lines of words, one under the other from the top, each with its own start
  const stack = (t, lines, until, [x, y], { gap = 0.5, z = 0.1, ...style } = {}) =>
    lines.forEach(([word, at, color], i) => speak(say[word], t, at, until, [x, y - i * gap, z], { step: 0.014, ...style, color }));

  // ---- 1. The clipboard has room for one
  const FIRST = 0.5;
  const NEXT = 2;
  function lost(t) {
    stack(t, [['ever1', 0.1, INK], ['ever2', 0.35, BLUE], ['ever3', 1.62, INK], ['ever4', 1.84, INK], ['ever5', 2.1, BLUE]], 3.76, [-3.0, 1.0], { away: [-1, 0] });
    const kick = settle(t, FIRST, 6) * Math.sin((t - FIRST) * 24) * 0.05 + settle(t, NEXT, 5) * Math.sin((t - NEXT) * 24) * 0.12;
    place(tray, [TRAY.at[0], TRAY.at[1] + Math.sin(t * 2) * 0.03, TRAY.at[2] - Math.abs(kick) * 2], [TRAY.turn[0] + kick, TRAY.turn[1] + Math.sin(t * 1.7) * 0.05, TRAY.turn[2] + kick * 0.6], TRAY.size);
    const home = on(tray, [0, 0, SEAT]);
    const lean = tray.rotation.toArray().slice(0, 3);
    if (t < NEXT) slap(card.link, t, FIRST, home, lean, { from: [0.35, 0.55, 5.2], spin: [-0.7, 0.9, 0.55], takes: 0.62, size: TRAY.size, lift: [0.5, 1.1, 0.6] });
    slap(card.text, t, NEXT, home, lean, { from: [1.2, 3.4, 6.4], spin: [-1.5, 0.8, 0.9], takes: 0.46, size: TRAY.size });
    const dt = t - NEXT;
    if (dt > 0)
      pieces.forEach(piece => {
        const { cx, cy, out: far, lift, near, spin, life } = piece.userData;
        const go = 1 - Math.exp(-dt * 3.4);
        const reach = 1 + (far * go) / Math.max(0.35, Math.hypot(cx, cy)) * 0.75;
        // Few go left, where the words are
        const p = on(tray, [cx * (cx < 0 ? 1 + (reach - 1) * 0.12 : reach), cy * reach + lift * go - dt * dt * 1.9, SEAT + near * go * (cx < 0 ? 0.2 : 0.62)]);
        place(piece, p, turned(lean, spin, go * 1.1), dt > 1.4 ? 0 : TRAY.size * (1 - seg(t, NEXT + life * 0.75, life * 0.5, into)));
      });
    dust.smash.burst(t, NEXT, on(tray, [0, 0, 0.4]), { reach: 1.3, fall: 2.4, spread: [0.4, 0.4] });
    shock(t, FIRST, home, BLUE, 2.1, lean);
    shock(t, NEXT, home, BLUE, 3.2, lean);
    return keys(t, [[0, [0.5, 0.3, 7.5, 0.1, 0.05, 0.4, 0.03]], [0.5, [0.2, 0.15, 8.2, 0, 0, 0.2, 0.03]], [1.96, [-0.3, 0.05, 7.8, 0, 0, 0.2, 0.03]], [2.12, [-0.1, 0, 7.75, 0, 0, 0.3, 0.03]], [4, [0.35, 0.15, 8.1, 0, 0, 0.3, 0.03]]]);
  }

  // ---- 2. Clipper keeps them: one card a beat, the camera steps along, then falls back to see them all
  const STEP = 1.8;
  const TALL = 1.06;
  const LANDS = [4.5, 5, 5.5, 6, 6.5];
  function kept(t) {
    const x = keys(t, [[4.1, 0.2], ...LANDS.slice(1).flatMap((at, i) => [[at - 0.36, i * STEP + 0.2], [at - 0.04, (i + 1) * STEP]]), [6.56, 4 * STEP], [7, 2 * STEP]]);
    const far = keys(t, [[4, 7.8], [4.5, 8.4], [6.56, 8.2], [7, 11.2], [8.5, 10.6]]);
    const swing = keys(t, [[4, 0.9], [6.5, -0.7], [8.5, 0.6]], linear);
    const k = far / 8;
    // Fixed to the picture, whatever the camera does
    const pin = (u, v, z = 0.3) => [x + u * k, v * k, z];
    const dip = LANDS.reduce((sum, at) => sum + (t > at ? Math.sin((t - at) * 26) * settle(t, at, 7) * 0.1 : 0), 0);
    const floor = lerp(-0.42, -0.62, seg(t, 6.56, 0.44));
    place(shelf, [2 * STEP, floor - 0.88 - dip, -0.05], [0, 0, 0], 1);
    shelf.edge.material.color.set(BLUE).multiplyScalar(1.6 + 2.4 * LANDS.reduce((sum, at) => sum + settle(t, at, 6), 0));
    LANDS.forEach((at, i) => {
      // The ones already there hop as the next lands, then each in turn on the beat
      const hop = LANDS.slice(i + 1).reduce((sum, next, n) => (t > next ? sum + Math.abs(Math.sin((t - next) * 11)) * settle(t, next, 6) * (0.16 / (n + 1)) : sum), 0) + Math.sin(clamp((t - 7.4 - i * 0.09) / 0.26) * Math.PI) * 0.16;
      slap(row[i], t, at, [i * STEP, floor - dip + hop, 0], [-0.07, 0, i % 2 ? 0.02 : -0.02], { size: TALL, from: [i * STEP + 1.4, 3.4, 5.4], spin: [-1.7, 0.9, i % 2 ? -0.8 : 0.8], takes: 0.36, lift: [0, 0.4, 0] });
      shock(t, at, [i * STEP, floor + 0.05, 0.12], SKY, 1.15);
    });
    lightFrom([t > 6.6 ? 0 : 0.1, 0.2, 0.7], '#4f8dff', 0.9);
    s.lamp.position.x += x;
    speak(say.is1, t, 4.12, 8.2, pin(0, 1.17), { color: SKY, scale: k, step: 0.014, tilt: swing / far });
    speak(say.is2, t, 4.6, 8.24, pin(0, 0.7), { color: PALE, scale: k, step: 0.012, tilt: swing / far });
    strike(keycap.command, t, 4, 6.6, { from: [-2.6, -3.2, 6], big: [-0.55, -0.35, 2.5], corner: pin(-2.45, -0.72, 0.9), small: 0.62, size: 1.1 });
    strike(keycap.c, t, 4, 6.6, { from: [3.4, -3.2, 6], big: [0.95, -0.35, 2.5], corner: pin(2.35, -0.72, 0.9), small: 0.62, size: 1.1 });
    press([keycap.command, keycap.c], t, [4, ...LANDS]);
    shock(t, 4, [0.2, -0.4, 2], SKY, 3.4);
    return [x + swing, 0.1, far, x, 0, 0.2, 0.03];
  }

  // ---- 3. The real shelf: type, and only the link is left; Return, and it is in the document
  const LETTERS = [11, 11.25, 11.5, 11.75, 12];
  const PASTED = 14;
  function found(t) {
    speak(say.press1, t, 8.6, 10.72, [0, 1.15, 0.4], { color: BLUE, step: 0.02 });
    const up = spring(t, 8.62, 0.52, 0.62);
    const near = seg(t, 10.7, 0.5); // the words go and the shelf takes their room
    const sink = seg(t, 13.02, 0.45, into);
    speak(say.press2, t, 9, 12.3, mix3([0, 0.69, 0.4], [lerp(-1.12, -1.38, seg(t, 11.2, 1.1)), 0.89, 0.5], near), { color: INK, step: 0.012, scale: lerp(1, 0.7, near) });
    speak(say.paste, t, 12.6, 15.66, [0, 1.02, 0.4], { color: BLUE, step: 0.014 });
    place(glass, [0, lerp(-0.42, -0.22, near) - (1 - up) * 3.6 - sink * 3.6, near * 0.5 + 0.1], [-0.3 + near * 0.18 - (1 - up) * 0.6, Math.sin(t * 1.3) * 0.05, 0], sink === 1 ? 0 : 1);
    const typedSoFar = LETTERS.filter(at => t >= at).length;
    glass.face.material.map = typed[typedSoFar];
    const lean = glass.rotation.toArray().slice(0, 3);
    // Only the link has "apple" in it; the demo drops the rest as soon as they stop matching
    ['text', 'link', 'colour', 'code', 'image'].forEach((kind, i) => {
      const hop = spring(t, 8.84 + i * 0.07, 0.36, 0.45);
      if (kind === 'link') return;
      const drop = seg(t, 11.25 + i * 0.04, 0.4, into);
      const p = on(glass, slotOf(i));
      place(card[kind], [p[0] + (i - 1.5) * drop * 0.5, p[1] - drop * 3.2, p[2] + (1 - hop) * 1.2 + drop * 1.6], [lean[0] - drop * 2, lean[1], lean[2] + drop * (i % 2 ? 0.9 : -0.9)], drop === 1 || t < 8.84 + i * 0.07 ? 0 : SLOT);
    });
    const slide = seg(t, 11.48, 0.36);
    const lift = seg(t, 12.5, 0.5, out);
    const hop = spring(t, 8.91, 0.36, 0.45);
    const seat = on(glass, mix3(slotOf(1), slotOf(0), slide));
    const bump = settle(t, 12, 6) * Math.sin((t - 12) * 22) * 0.06;
    // The document comes up behind it
    const rise = spring(t, 13.1, 0.5, 0.66);
    const thud = settle(t, PASTED, 8);
    const read = seg(t, 14.3, 0.7);
    if (t > 13.1) place(page, [0, -0.46 - read * 0.04 - (1 - rise) * 4 - thud * 0.1, -0.2 - thud * 0.2 + read * 0.7], [-0.3 + read * 0.22 + Math.sin((t - PASTED) * 26) * thud * 0.07, Math.sin(t * 1.2) * 0.06, 0.01], 1);
    page.face.material.map = pages[t < PASTED ? 0 : 1];
    const line = t > 13.1 ? on(page, [((500 / 1153) - 0.5) * PAGE.w, (0.5 - 322 / 640) * PAGE.h, 0.2]) : [0, 0, 0];
    const fly = seg(t, 13.66, PASTED - 13.66, x => x * x * (0.5 + 0.5 * x));
    const melt = seg(t, PASTED, 0.1, out);
    if (t > 8.91 && melt < 1) {
      const raised = [0.1 + Math.sin(t * 2.2) * 0.04, -0.2, 1.9];
      const p = arc(mix3([seat[0], seat[1] + bump, seat[2] + (1 - hop) * 1.2], raised, lift), line, fly, [0.6, 0.9, 0.5]);
      place(card.link, p, [lerp(lean[0], -0.08, lift) - fly * 0.3, lerp(lean[1], 0, lift) + lift * (1 - fly) * Math.sin(t * 2) * 0.12 + Math.sin(fly * Math.PI) * 0.6, Math.sin(fly * Math.PI) * -0.25], lerp(lerp(SLOT, 0.98, lift), 0.5, fly) * (1 - melt));
    }
    shock(t, 12, seat, BLUE, 1.6, lean);
    dust.paste.burst(t, PASTED, line, { reach: 1.4, fall: 1.6, spread: [1.0, 0.1] });
    shock(t, PASTED, line, BLUE, 2.8, [-0.3, 0, 0]);
    const chord = { from: [0, -3.4, 6], small: 0.5, size: 0.86 };
    if (t < 9.6) [keycap.shift, keycap.command, keycap.v].forEach((key, i) => strike(key, t, 8.5, 9.15, { ...chord, big: [(i - 1) * 1.05, -0.5, 2.6], corner: [(i - 1) * 0.62, -0.98, 2.2] }));
    if (t > 12.3) strike(keycap.enter, t, 13, 13.7, { from: [4, -3, 5.5], big: [1.5, -0.72, 2.3], corner: [1.9, -0.62, 1.6], small: 0.6, size: 0.8 });
    return keys(t, [
      [8.5, [0.2, -0.4, 6.8, 0, -0.1, 0.4, 0.03]], [9.2, [-0.5, 0.4, 8.2, 0, 0, 0.3, 0.02]], [10.7, [0.4, 0.3, 8.0, 0, 0, 0.3, 0.02]],
      [11.2, [-0.8, 0.35, 5.9, -1.05, 0.14, 0.7, 0.01]], [12.3, [-1.2, 0.3, 5.7, -1.4, 0.08, 0.7, 0.01]], [12.9, [0.1, 0.1, 7.6, 0, 0, 0.9, 0.03]], [13.9, [-0.4, 0.3, 8.0, 0, 0, 0.2, 0.03]],
      [14.3, [-0.3, 0.2, 7.6, 0, 0, 0.1, 0.03]], [15.1, [-0.15, 0.1, 6.9, 0, 0.02, 0.6, 0.01]], [16, [0.1, 0.05, 6.75, 0, 0.02, 0.6, 0.01]],
    ]);
  }

  // ---- 4. What looks like a password is covered
  function hidden(t) {
    const heave = settle(t, 17.5, 6);
    // At 18.5 it rattles against the lock, which holds
    const fight = t > 18.4 ? Math.sin((t - 18.4) * 46) * Math.sin(clamp((t - 18.4) / 0.36) * Math.PI) : 0;
    const lean = [-0.08 + Math.sin((t - 17.5) * 30) * heave * 0.16, -0.34 + Math.sin(t * 1.6) * 0.07, 0.04 - Math.sin((t - 17.5) * 25) * heave * 0.07 + fight * 0.075];
    const home = [1.62, 0.05 - heave * 0.16, -heave * 0.5 + 0.1];
    slap(card.secret, t, 16.5, home, lean, { from: [3.6, 2.6, 5.6], spin: [-0.8, 3.6, -0.9], takes: 0.5, size: 1.5, lift: [0.3, 0.2, 0.5] });
    card.secret.children[1].material = secretFaces[t < 17.5 ? 0 : 1];
    const seat = on(card.secret, [0, -0.1, D / 2 + 0.17]);
    slap(bar, t, 17.5, seat, lean, { from: [0.6, 4.2, 5.2], spin: [-1.3, 0.4, -0.9], takes: 0.32, size: 1.12, lift: [0, 0.5, 0] });
    dots.forEach((dot, i) => {
      const k = spring(t, 17.56 + i * 0.03, 0.26, 0.5);
      dot.scale.setScalar(Math.max(HIDDEN, k));
      dot.material.color.set(SKY).multiplyScalar(1.1 + 2.2 * settle(t, 18 + i * 0.04, 6) + 2.2 * settle(t, 18.5 + i * 0.04, 6));
    });
    if (t > 17.62) {
      const hang = on(card.secret, [0.46, 0.56, D / 2 + 0.16]);
      slap(lock, t, 18, hang, [lean[0], lean[1], 0.12], { from: [2.6, 3.0, 5], spin: [-1.2, -2.4, 1.4], takes: 0.36, size: 1.25, lift: [0, 0, 0.4] });
      // The shackle stands open until it lands
      shackle.position.y = 0.2 + 0.16 * (1 - seg(t, 17.98, 0.07, into));
    }
    dust.bar.burst(t, 17.5, on(card.secret, [0, -0.1, 0.3]), { reach: 1.5, fall: 1.4, spread: [1.1, 0.2] });
    shock(t, 16.5, home, SKY, 2.2, lean);
    shock(t, 17.5, seat, '#ffffff', 2.1, lean);
    shock(t, 18, on(card.secret, [0.46, 0.56, 0.5]), '#ffffff', 1.1, lean);
    stack(t, [['hide1', 16.08, SKY], ['hide2', 16.24, PALE], ['hide3', 16.4, PALE], ['hide4', 16.56, SKY]], 19.24, [-3.0, 0.78], { gap: 0.52 });
    lightFrom([1.5, 0.3, 0.9], '#4f86ff', 1.1 + heave);
    return keys(t, [[16, [0.1, 0.1, 7.9, 0, 0, 0.3, 0.03]], [17.4, [0.35, 0.15, 7.9, 0, 0, 0.3, 0.03]], [17.52, [0.3, 0.1, 7.6, 0, 0, 0.3, 0.03]], [18.5, [-0.2, 0.1, 7.9, 0, 0, 0.3, 0.03]], [19.5, [-0.35, 0.1, 7.6, 0, 0, 0.3, 0.03]]]);
  }

  // ---- 5. Claude finds the same link
  const TALKS = [20.25, 20.75, 21.5];
  function asked(t) {
    stack(t, [['ask1', 19.6, INK], ['ask2', 19.76, INK], ['ask3', 19.92, BLUE]], 23.24, [-3.0, 1.0], { gap: 0.47 });
    const up = spring(t, 19.5, 0.5, 0.62);
    const nod = TALKS.reduce((sum, at) => sum + Math.sin((t - at) * 24) * settle(t, at, 7) * 0.03, 0);
    const back = seg(t, 21.5, 0.4, out);
    place(chat, [1.72, 0.04 - (1 - up) * 3.8, 0.1 - back * 0.2], [-0.05 + nod - (1 - up) * 0.9, -0.24 + Math.sin(t * 1.3) * 0.05, 0.01], 0.96);
    chat.face.material.map = chats[TALKS.filter(at => t >= at).length];
    // The link itself jumps out of the answer
    if (t > 21.5) {
      const k = spring(t, 21.5, 0.5, 0.52);
      const from = on(chat, [-0.6, -0.55, 0.2]);
      place(card.link, mix3(from, [-2.0, -0.72 + Math.sin(t * 2.2) * 0.03, 0.8], clamp(k, 0, 1.1)), [-0.08, 0.26 + (1 - clamp(k)) * 2.6 + Math.sin(t * 1.6) * 0.1, 0.05], 0.66 * clamp(k, 0.01, 1.15));
      shock(t, 21.62, [-2.0, -0.72, 0.7], BLUE, 1.8);
    }
    return keys(t, [[19.5, [0.3, 0.25, 7.8, 0, 0, 0.3, 0.01]], [20.2, [-0.2, 0.15, 8.5, 0, 0, 0.3, 0.008]], [21.5, [0.15, 0.1, 8.35, 0, 0, 0.3, 0.008]], [23.5, [-0.05, 0.05, 8.1, 0, 0, 0.3, 0.008]]]);
  }

  // Five cards wheel round and fold into one, and it opens as the mark
  const last = [card.link, card.text, card.colour, card.code, card.image];
  const TWICE = [25.5, 26];
  function theMark(t) {
    const HUB = [0, 0.94, 0.2];
    last.forEach((object, i) => {
      const shut = seg(t, 23.84 + i * 0.05, 0.27, into);
      const come = seg(t, 23.36 + i * 0.02, 0.5, out);
      const a = (i / last.length) * Math.PI * 2 + (t - 23.5) * 1.2 + seg(t, 23.7, 0.8, into) * 2.2;
      const ring = [Math.cos(a) * 2.35 * lerp(2.2, 1, come), Math.sin(a) * 1.25 * lerp(2.2, 1, come) + 0.05, Math.sin(a) * 0.4 + (1 - come) * 4];
      place(object, mix3(ring, [HUB[0], HUB[1], HUB[2] + (i - 4) * 0.22], shut), [0, (1 - shut) * -Math.cos(a) * 0.5 + shut * Math.PI * 2, (1 - shut) * Math.cos(a) * 0.3], t >= 24.44 ? 0 : lerp(0.88, 0.96, shut));
    });
    const fall = seg(t, END - 0.02, 0.34, into);
    if (t >= 24.44) {
      const open = spring(t, 24.44, 0.4, 0.48);
      const beat = 0.05 * s.thump(t);
      // Two quick hops as "twice" lands
      const hop = TWICE.reduce((sum, at) => sum + (t > at - 0.16 ? Math.sin(clamp((t - at + 0.16) / 0.16) * Math.PI) * 0.2 : 0), 0);
      place(mark, [HUB[0], HUB[1] + hop - fall * 1.6, HUB[2]], [-0.06 - fall * 0.9, Math.sin((t - 24.5) * 1.1) * 0.26 + settle(t, 24.5, 5) * 0.9, 0], fall === 1 ? 0 : (0.8 + 0.2 * open + beat) * (1 - fall * 0.9));
      clips.forEach((clip, i) => {
        const k = spring(t, 24.56 + i * 0.07, 0.5, 0.42);
        clip.rotation.z = [0.36, 0.02, -0.34][i] * (k + 0.5 * TWICE.reduce((sum, at) => sum + (t > at ? Math.sin((t - at) * 20) * settle(t, at, 7) : 0), 0));
        clip.scale.setScalar(Math.max(HIDDEN, clamp(spring(t, 24.5 + i * 0.05, 0.3, 0.6), 0, 1.2)));
      });
    }
    TWICE.forEach(at => shock(t, at, HUB, BLUE, 1.7));
    dust.mark.burst(t, 24.5, HUB, { reach: 1.8, fall: 1.5, spread: [0.5, 0.5] });
    shock(t, 24.5, HUB, BLUE, 3.4);
    speak(say.name, t, 24.6, END - 0.3, [0, -0.32, 0.3], { color: INK, step: 0.03 });
    speak(say.best1, t, 24.8, END - 0.3, [0, -0.95, 0.3], { color: '#3a4a7d', step: 0.012 });
    speak(say.best2, t, 25.0, END - 0.28, [0, -1.41, 0.3], { color: BLUE, step: 0.012 });
    return keys(t, [[23.5, [0.4, 0.2, 7.4, 0, 0, 0.2, 0.03]], [24.4, [-0.2, 0, 7.8, 0, 0.1, 0.2, 0.03]], [25.2, [0.25, -0.1, 9.9, 0, -0.16, 0.2, 0.03]], [END, [-0.2, 0.05, 9.4, 0, -0.16, 0.2, 0.03]]]);
  }

  function direct(t) {
    const night = nightAt(t);
    for (const material of prints) {
      material.color.setScalar(night ? 0.35 : 0.46);
      material.emissiveIntensity = night ? 0.74 : 0.56;
      material.envMapIntensity = night ? 0.5 : 0.6;
    }
    for (const object of props) object.visible = false;
    for (const word of Object.values(say)) word.visible = false;
    for (const burst of Object.values(dust)) burst.visible = false;
    if (t < 4) {
      const shot = lost(t);
      strike(keycap.command, t, 4, 6.6, { from: [-2.6, -3.2, 6], big: [-0.55, -0.35, 2.5], size: 1.1 });
      strike(keycap.c, t, 4, 6.6, { from: [3.4, -3.2, 6], big: [0.95, -0.35, 2.5], size: 1.1 });
      return shot;
    }
    if (t < 8.5) {
      const shot = kept(t);
      const [x, far] = [shot[3], shot[2]];
      if (t > 8) [keycap.shift, keycap.command, keycap.v].forEach((key, i) => strike(key, t, 8.5, 9.15, { from: [x, -3.4, far - 2], big: [x + (i - 1) * 1.05, -0.5, far - 5.4], size: 0.86 }));
      return shot;
    }
    if (t < 16) return found(t);
    if (t < 19.5) return hidden(t);
    if (t < 23.5) return asked(t);
    return theMark(t);
  }

  scene.updateMatrixWorld(true);
  return s.film({ direct });
}
