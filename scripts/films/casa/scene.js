// Casa Di Lumo, "The switch": every idea is a light being switched on. A floor lamp throws five sunset discs on a dark wall;
// together they add up to daylight, and that is how each night ends. The page and its photos are the real store's
// (media-src/films/casa, public/media/casa).
import * as THREE from 'three';
import { SYSTEM, arc, clamp, face, flat, imageTexture, into, keys, label, lerp, mix3, out, random, roundedBox, seg, shards, slab, speak, spring, texture } from '../kit.js';
import { HIDDEN, cover, createStage, loadImage } from '../stage.js';

const INK = '#2b1510';
const ACCENT = '#e0592a';
const CREAM = '#fff1df';
const PALE = '#fff6ec';
const NIGHT = '#0b0504';
const FLOOR = -1.5;
const WALL = -1.5;
const END = 24;

// The lamp, as on the store's photo: each arm's side and height up the pole, where its light lands (from the lamp's own
// middle), how wide, and that light's colours from its core to its rim
const ARMS = [
  { side: 1, y: 1.38, at: [0.42, 1.24], r: 1.0, core: '#ff4a3a', mid: '#ff9a3c', rim: '#ffc23a' },
  { side: -1, y: 0.95, at: [-0.98, 0.92], r: 1.04, core: '#7a3cff', mid: '#f0559a', rim: '#ff7a4a' },
  { side: 1, y: 0.5, at: [1.3, 0.42], r: 1.02, core: '#2f8dff', mid: '#9a7ae0', rim: '#ff8a30' },
  { side: -1, y: 0.18, at: [-1.06, -0.14], r: 1.02, core: '#7be03a', mid: '#ffc82e', rim: '#ff4422' },
  { side: 1, y: -0.26, at: [0.5, -0.38], r: 1.0, core: '#ff3cc0', mid: '#ff7a8e', rim: '#ffb52e' },
];

export async function createFilm(options) {
  const s = await createStage(options, {
    look: {
      startsAtNight: true, ink: INK, accent: ACCENT, metal: '#b39c8e',
      day: '#fffaf2', edge: '#ffdcc0', warm: '#ffc4a4', cool: '#ffe3ec', dark: '#24120c', deep: NIGHT,
      strips: { left: '#ffb15e', right: '#ff3a86', floor: '#ff7a3c', room: '#120705' },
    },
    wipe: 'circle',
    blinks: [
      { at: 5, night: 0, spot: [0.9, 0.5, WALL], cover: CREAM, glow: '#ff6a8a' },
      { at: 10, night: 1, spot: [1.55, 0, 0], cover: NIGHT, glow: '#ff5a2a' },
      { at: 12, night: 0, spot: [1.55, 0, 0], cover: CREAM, glow: '#ff7aa0' },
      { at: 14.5, night: 1, spot: [0, 0.1, 2.4], cover: NIGHT, glow: '#ff5a2a' },
      { at: 18.5, night: 0, spot: [2, 0.4, WALL], cover: CREAM, glow: '#ff6a8a' },
      { at: 21, night: 1, spot: [-0.2, 0.46, 0.75], cover: NIGHT, glow: '#ff5a2a' },
    ],
    hits: [[1.5, 0.35], [2.5, 0.5], [3, 1.1], [6.5, 0.6], [8.5, 0.7], [10, 1.2], [12.5, 0.8], [13.5, 0.4], [14.5, 1], [17, 0.4], [17.5, 0.4], [19.25, 1.3]],
    drums: [[5, 9.7], [10.5, 11.7], [12, 14], [18.5, 20.6], [21.5, 27]],
    end: END,
    still: '/media-src/films/casa/first-laptop.png',
  });
  const { add, solid, plastic, place, panel, hold, words, shock, settle, lightFrom } = s;
  const media = '/public/media/casa/';
  const [shot, phoneShot, ...pictures] = await Promise.all(
    ['/media-src/films/casa/first-laptop.png', '/media-src/films/casa/first-phone.png',
      ...['phoenix-floor-lamp', 'infinity-cube', 'calini-coffee-table', 'infinity-octamirror', 'apollo-floor-lamp'].map(name => `${media}${name}-desktop-fold.webp`),
      ...Array.from({ length: 9 }, (_, i) => `${media}tiles/phoenix-floor-lamp-mobile-${i}-780.webp`)].map(loadImage)
  );
  const folds = pictures.slice(0, 5);
  const tiles = pictures.slice(5);

  // ---- The light: five discs on a wall. At night it is a room of its own, wall and polished floor; by day only tints --------
  const discs = ARMS.map(() => new THREE.Vector4(0, 0, 1, 0));
  const light = {
    disc: { value: discs }, core: { value: ARMS.map(a => new THREE.Color(a.core)) }, mid: { value: ARMS.map(a => new THREE.Color(a.mid)) }, rim: { value: ARMS.map(a => new THREE.Color(a.rim)) },
    night: { value: 1 }, white: { value: 0 }, cream: { value: new THREE.Color(CREAM) }, ground: { value: FLOOR }, moon: { value: new THREE.Vector3(0, 0, 0) },
  };
  const GLOW = `
    varying vec3 vAt; uniform vec4 disc[5]; uniform vec3 core[5], mid[5], rim[5], cream; uniform float night, white, ground; uniform vec3 moon;
    float noise(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float cloud(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(noise(i), noise(i + vec2(1, 0)), f.x), mix(noise(i + vec2(0, 1)), noise(i + vec2(1, 1)), f.x), f.y); }
    // One disc's colour at d (0 its middle, 1 its edge)
    vec3 tint(int i, float d){ return mix(mix(core[i], mid[i], smoothstep(0.08, 0.52, d)), rim[i], smoothstep(0.5, 0.97, d)); }
    vec3 lit(vec2 p, float soft){
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 5; i++) {
        float d = length(p - disc[i].xy) / disc[i].z;
        float edge = 0.036 + soft;
        float body = 1.0 - smoothstep(1.0 - edge * 1.6, 1.0 + edge, d);
        float power = 0.46 + 1.15 * exp(-d * d * 5.5) + 0.34 * smoothstep(0.62, 1.0, d);
        // Past the edge the wall still catches a little of it
        sum += (tint(i, d) * power * body + mid[i] * 0.12 * exp(-max(d - 0.9, 0.0) * 1.5)) * disc[i].w;
      }
      return sum;
    }`;
  const lightMaterial = fragment => new THREE.ShaderMaterial({
    uniforms: light, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vAt; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: GLOW + fragment,
  });
  const glow = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 24), lightMaterial(`
    void main(){
      vec2 p = vAt.xy;
      if (night < 0.5) {
        vec4 all = vec4(0.0);
        for (int i = 0; i < 5; i++) {
          float d = length(p - disc[i].xy) / disc[i].z;
          float a = (1.0 - smoothstep(0.97, 1.02, d)) * clamp(disc[i].w, 0.0, 1.0) * mix(1.0, 0.7, smoothstep(0.0, 0.9, d));
          vec3 c = tint(i, d);
          all = vec4(c * a + all.rgb * (1.0 - a), a + all.a * (1.0 - a));
        }
        gl_FragColor = vec4(all.rgb / max(all.a, 0.001), all.a);
        return;
      }
      // Below the floor line stands the room's reflection, softer the further it falls
      float under = max(ground - p.y, 0.0);
      p.y = max(p.y, 2.0 * ground - p.y);
      float up = p.y - ground;
      vec3 paint = vec3(0.92, 0.78, 0.7) * (0.93 + 0.1 * cloud(p * 5.0) + 0.05 * cloud(p * 31.0));
      vec3 base = vec3(0.0105, 0.0044, 0.0036) * (0.25 + 0.95 * exp(-dot(p, p) * 0.09));
      vec3 c = base + lit(p, under * 0.12) * paint;
      // Moonlight through a window: six slanted panes, moon.x across, as strong as moon.z
      vec2 q = vec2(p.x - moon.x + (p.y - 0.4) * 0.34, p.y - 0.45 + (p.x - moon.x) * 0.1) / vec2(1.05, 1.25);
      vec2 cell = abs(fract(vec2(q.x + 1.0, (q.y + 1.0) * 1.5)) - 0.5);
      float haze = 0.05 + under * 0.1;
      float pane = smoothstep(0.46, 0.46 - haze, cell.x) * smoothstep(0.46, 0.46 - haze, cell.y) * step(abs(q.x), 1.0) * step(abs(q.y), 1.0);
      c += (vec3(0.075, 0.1, 0.24) * pane + vec3(0.012, 0.016, 0.04) * exp(-dot(q, q) * 0.5)) * moon.z * paint;
      // A skirting board, its top edge catching the light
      float board = 1.0 - smoothstep(0.17, 0.175, up);
      c *= 1.0 - 0.55 * board;
      c += lit(vec2(p.x, p.y + 0.7), 0.4) * 0.5 * smoothstep(0.012, 0.0, abs(up - 0.18));
      c = 1.0 - exp(-c * 1.35);
      gl_FragColor = vec4(mix(c * (1.0 - 0.25 * step(0.001, under)), cream, white), 1.0);
    }`)));
  glow.renderOrder = -998;
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 9), lightMaterial(`
    void main(){
      float far = vAt.z + 1.5;
      float plank = floor(vAt.x / 0.62 + 100.0);
      float grain = cloud(vec2(vAt.x * 26.0 + plank * 7.0, vAt.z * 1.6)) * 0.5 + cloud(vec2(vAt.x * 60.0, vAt.z * 3.0 + plank * 3.0)) * 0.3;
      float gap = smoothstep(0.012, 0.0, abs(fract(vAt.x / 0.62) - 0.5) * 0.62);
      vec3 wood = vec3(0.30, 0.15, 0.085) * (0.55 + 0.6 * grain + 0.18 * noise(vec2(plank, 3.0))) * (1.0 - 0.7 * gap);
      vec3 spill = lit(vec2(vAt.x, ground + 0.5 + far * 0.35), 0.5) * exp(-far * 0.42);
      vec3 c = wood * (0.02 + spill * 1.5);
      gl_FragColor = vec4(mix(c, cream, white), mix(0.5 + 0.22 * grain + 0.1 * clamp(far * 0.2, 0.0, 1.0), 1.0, white));
    }`)));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, WALL + 4.5);
  floor.renderOrder = -997;
  // Disc i's light: where, how wide, how strong
  const shine = (i, x, y, r, amount) => discs[i].set(x, y, Math.max(0.01, r), amount);

  // ---- The lamp, and itself again upside down for the floor to show ---------------------------------------------------------------
  const iron = plastic('#17100d', { metalness: 0.55, roughness: 0.32, clearcoat: 0.5, envMapIntensity: 0.9 });
  const halo = texture(256, 256, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgb(255 255 255 / 1)');
    g.addColorStop(0.25, 'rgb(255 255 255 / 0.34)');
    g.addColorStop(1, 'rgb(255 255 255 / 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
  });
  function makeLamp() {
    const group = add(new THREE.Group());
    add(solid(new THREE.CylinderGeometry(0.034, 0.034, 3.25, 24), iron), group).position.y = 0.13;
    add(solid(roundedBox(0.62, 0.13, 0.5, 0.02), iron), group).position.y = FLOOR + 0.065;
    const arms = ARMS.map(({ side, y, core }) => {
      const arm = add(new THREE.Group(), group);
      arm.position.y = y;
      add(solid(new THREE.CylinderGeometry(0.043, 0.043, 0.3, 20), iron), arm).rotation.z = Math.PI / 2;
      add(solid(new THREE.CylinderGeometry(0.056, 0.056, 0.12, 24), iron), arm);
      const x = 0.15 * side;
      const bend = new THREE.CurvePath();
      const v = (a, b, c = 0.03) => new THREE.Vector3(a, b, c);
      bend.add(new THREE.LineCurve3(v(x, -0.2), v(x, 0.14)));
      bend.add(new THREE.QuadraticBezierCurve3(v(x, 0.14), v(x, 0.3), v(x + 0.17 * side, 0.3)));
      bend.add(new THREE.LineCurve3(v(x + 0.17 * side, 0.3), v(x + 0.62 * side, 0.3)));
      add(solid(new THREE.TubeGeometry(bend, 60, 0.021, 14), iron), arm);
      add(solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(x, -0.2), v(x + 0.015 * side, -0.31), v(x - 0.06 * side, -0.35), v(0.02 * side, -0.26, 0.05)]), 30, 0.007, 8), iron), arm);
      const head = add(new THREE.Group(), arm);
      head.position.set(x + 0.42 * side, 0.3, 0);
      add(solid(new THREE.CylinderGeometry(0.125, 0.14, 0.17, 48), iron), head).rotation.x = Math.PI / 2;
      add(solid(new THREE.TorusGeometry(0.128, 0.013, 12, 60), iron), head).position.z = 0.08;
      // The light at its back edge, and the air around it
      const ember = add(new THREE.Mesh(new THREE.TorusGeometry(0.143, 0.011, 12, 60), new THREE.MeshBasicMaterial({ toneMapped: false })), head);
      ember.position.z = -0.085;
      const air = add(new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), flat(halo, { blending: THREE.AdditiveBlending })), head);
      air.position.z = -0.1;
      return { arm, head, ember, air, tone: new THREE.Color(core).lerp(new THREE.Color('#ffd9a0'), 0.45) };
    });
    return { group, arms };
  }
  const lamps = [makeLamp(), makeLamp()];
  const motes = add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), flat(halo, { blending: THREE.AdditiveBlending }), 90));
  motes.frustumCulled = false;
  const dust = (() => {
    const next = random(5);
    return Array.from({ length: 90 }, (_, i) => {
      motes.setColorAt(i, new THREE.Color(ARMS[i % 5].mid).lerp(new THREE.Color('#fff0d8'), 0.4));
      return { x: (next() - 0.5) * 7, y: next() * 3.6 - 1.5, z: next() * 5 - 1.2, size: 0.018 + next() * 0.035, pace: 0.3 + next() * 0.8, turn: next() * 6 };
    });
  })();
  const dummy = new THREE.Object3D();

  // The room with the lamp standing at x. on(i): how lit head i is; flood 0 to 1: its light grows until it is day
  function nightRoom(t, x, on, { flood = 0, swing = () => 0, dim = 1, sink = 0, gather = 0, moon = 0 } = {}) {
    glow.visible = floor.visible = true;
    glow.position.z = WALL;
    light.night.value = 1;
    light.moon.value.set(x - 0.15, 0, moon);
    light.white.value = into(clamp((flood - 0.45) / 0.55));
    // The floor and the lamp on it can sink away, its light staying on the wall
    light.ground.value = FLOOR - sink * 4.6;
    floor.position.y = light.ground.value;
    const total = [0, 0];
    let sum = 0;
    ARMS.forEach(({ at, r }, i) => {
      const k = Math.max(0, on(i));
      const aim = swing(i);
      const breathe = 1 + 0.012 * Math.sin(t * 1.7 + i * 1.9);
      const [dx, dy] = [at[0] + aim * 0.42 + 0.03 * Math.sin(t * 0.8 + i), at[1] + aim * 0.16 + 0.03 * Math.cos(t * 0.7 + i * 2)];
      const ring = (i / 5) * Math.PI * 2 + t * 0.12;
      shine(i, lerp(x + dx, Math.cos(ring) * 2.1, gather), lerp(dy, 0.5 + Math.sin(ring) * 1.0, gather), lerp(r, 1.7, gather) * breathe * (0.55 + 0.45 * k) * (1 + flood ** 2 * 7), clamp(k, 0, 1.25) * dim * (1 + flood * 1.6));
      total[0] += dx * k;
      total[1] += dy * k;
      sum += k;
      lamps.forEach(({ arms }) => {
        const { arm, ember, air, tone } = arms[i];
        arm.rotation.y = aim * 0.55 + 0.05 * Math.sin(t * 0.8 + i);
        ember.material.color.copy(tone).multiplyScalar(0.02 + 2.6 * k * dim);
        air.material.color.copy(tone);
        air.material.opacity = 0.5 * clamp(k) * dim;
      });
    });
    if (sum > 0.01) lightFrom([x + total[0] / sum, total[1] / sum, 0.4 + gather * 2.5], '#ff9a6a', (sum / 5) * 0.9 * dim * (1 + flood * 2));
    lamps.forEach(({ group }, i) => {
      group.visible = sink < 1;
      group.position.set(x, (i ? 2 * FLOOR : 0) - sink * 4.6, 0);
      group.scale.set(1, i ? -1 : 1, 1);
    });
    motes.visible = sum > 0.01;
    motes.material.opacity = clamp(sum / 3) * 0.75 * dim;
    dust.forEach((bit, i) => {
      dummy.position.set(x * 0.6 + bit.x + Math.sin(t * bit.pace + bit.turn) * 0.25, ((bit.y + 1.5 + t * 0.09 * bit.pace) % 3.8) - 1.4, bit.z);
      dummy.scale.setScalar(bit.size * (0.7 + 0.5 * Math.sin(t * 2 * bit.pace + bit.turn)));
      dummy.updateMatrix();
      motes.setMatrixAt(i, dummy.matrix);
    });
    motes.instanceMatrix.needsUpdate = true;
  }
  // By day: the same discs, tints on a wall at z
  function dayDiscs(list, z = WALL - 0.4) {
    glow.visible = true;
    glow.position.z = z;
    light.night.value = 0;
    light.white.value = 0;
    list.forEach(([x, y, r, amount], i) => shine(i, x, y, r, amount));
  }

  // ---- The switch --------------------------------------------------------------------------------------------------------------------
  const wallSwitch = add(new THREE.Group());
  add(solid(roundedBox(1.5, 2.3, 0.2, 0.1), plastic('#f6e6d3', { roughness: 0.3, clearcoat: 1 })), wallSwitch);
  add(solid(roundedBox(0.62, 1.16, 0.08, 0.04), plastic('#2a1812', { roughness: 0.5 })), wallSwitch).position.z = 0.09;
  const slit = add(new THREE.Mesh(face(0.4, 0.94, 0.19), new THREE.MeshBasicMaterial({ toneMapped: false })), wallSwitch);
  slit.position.z = 0.134;
  const brass = plastic('#e8a04c', { metalness: 0.75, roughness: 0.22, clearcoat: 1, envMapIntensity: 1.2 });
  const lever = add(new THREE.Group(), wallSwitch);
  lever.position.z = 0.06;
  const handle = add(solid(new THREE.CylinderGeometry(0.19, 0.12, 0.8, 48), brass), lever);
  handle.rotation.x = Math.PI / 2;
  handle.position.z = 0.4;
  const tip = add(solid(new THREE.SphereGeometry(0.19, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), brass), lever);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.8;
  for (const y of [-0.93, 0.93]) {
    const screw = add(solid(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 32), brass), wallSwitch);
    screw.rotation.x = Math.PI / 2;
    screw.position.set(0, y, 0.105);
    add(solid(new THREE.BoxGeometry(0.11, 0.016, 0.02), plastic('#4a2a14')), wallSwitch).position.set(0, y, 0.118);
  }
  // What a screen makes of the lamp: flat and grey
  const dull = panel(2.5, 1.66, (c, w, h) => {
    c.fillStyle = '#3b3937';
    c.fillRect(0, 0, w, h);
    const u = h / 3.5;
    for (const { at, r } of ARMS) {
      c.fillStyle = 'rgb(150 146 142 / 0.42)';
      c.beginPath();
      c.arc(w / 2 + at[0] * u, h * 0.5 - at[1] * u + u * 0.36, r * u * 0.94, 0, 7);
      c.fill();
    }
    c.strokeStyle = '#1c1a19';
    c.fillStyle = '#1c1a19';
    c.lineWidth = u * 0.07;
    c.beginPath();
    c.moveTo(w / 2, h * 0.06);
    c.lineTo(w / 2, h * 0.94);
    for (const { side, y } of ARMS) {
      c.moveTo(w / 2, h * 0.54 - y * u);
      c.lineTo(w / 2 + side * u * 0.7, h * 0.54 - (y + 0.3) * u);
    }
    c.stroke();
    c.fillRect(w / 2 - u * 0.3, h * 0.91, u * 0.6, u * 0.13);
  }, { radius: 0.12, depth: 0.12, border: 0.07, body: plastic('#0d0a0a', { roughness: 0.25 }) });
  dull.traverse(node => node.material?.map && (node.material.toneMapped = false));
  const throwTo = k => {
    lever.rotation.x = lerp(0.62, -0.62, k);
    slit.material.color.set('#ff8a3a').multiplyScalar(0.03 + 1.9 * clamp(k));
  };

  // ---- The product page, in slabs: x, y, w, h on first-laptop.png, and where each piece comes from -------------------------------------
  const PAGE = { w: 2086, top: 44, h: 1246, k: 4.5 / 2086 };
  const page = add(new THREE.Group());
  const sheet = add(solid(slab(4.5, PAGE.h * PAGE.k, 0.06, 0.07), s.white), page);
  const PIECES = [
    { crop: [0, 44, 2086, 105], from: [0.5, 5, 3], at: 5.3 },
    { crop: [0, 149, 1030, 1030], from: [-5, 1.5, 6.5], at: 5.5 },
    { crop: [0, 1190, 1030, 96], from: [-4, -4.5, 4], at: 5.75 },
    { crop: [1050, 160, 1020, 230], from: [5.5, 3, 4], at: 5.75 },
    { crop: [1050, 388, 690, 100], from: [6, 0, 5], at: 5.88 },
    { crop: [1050, 570, 610, 92], from: [1.5, -1.4, 7.5], at: 6.0 },
    { crop: [1050, 662, 1005, 172], from: [6, -1, 3], at: 6.12 },
    { crop: [1050, 856, 1005, 350], from: [4, -5, 5], at: 6.25 },
  ].map((piece, i) => {
    const [x, y, w, h] = piece.crop;
    const group = add(new THREE.Group(), page);
    const [pw, ph] = [w * PAGE.k, h * PAGE.k];
    group.body = add(solid(slab(pw, ph, 0.07, 0.035), i === 0 ? plastic('#0c0a10') : s.white), group);
    group.face = add(new THREE.Mesh(face(pw - 0.004, ph - 0.004, 0.033), flat(imageTexture(shot, piece.crop), { transparent: false, depthWrite: true })), group);
    group.face.position.z = 0.038;
    return { ...piece, group, home: [(x + w / 2 - PAGE.w / 2) * PAGE.k, (PAGE.top + PAGE.h / 2 - y - h / 2) * PAGE.k, 0.075], turn: [(i % 3) - 1, (i % 2) * 2 - 1, ((i * 2) % 3) - 1] };
  });

  // ---- 130 more pages on a curved wall, round the number (with the one just built: 131) --------------------------------------------------
  const TILE = { w: 0.98, h: 0.68 };
  const CELLS = [];
  for (let row = -5; row <= 5; row++) {
    for (let col = -7; col <= 7; col++) {
      if (Math.abs(row) <= 2 && Math.abs(col) <= 3) continue;
      CELLS.push({ row, col, far: Math.hypot(col * 1.05, row * 0.8), kind: (((col + row * 2) % 5) + 5) % 5 });
    }
  }
  const tileBody = add(new THREE.InstancedMesh(slab(TILE.w + 0.03, TILE.h + 0.03, 0.05, 0.05), s.white, CELLS.length));
  tileBody.castShadow = true;
  const tileFaces = folds.map((image, i) => {
    const map = texture(864, 600, (c, w, h) => cover(c, image, w, h, { top: true }));
    return add(new THREE.InstancedMesh(face(TILE.w, TILE.h, 0.045), flat(map, { transparent: false, depthWrite: true }), CELLS.filter(cell => cell.kind === i).length));
  });
  for (const mesh of [tileBody, ...tileFaces]) mesh.frustumCulled = false;
  // They pop out from the middle, and at the end all rush into the phone's place
  function pageWall(t) {
    const there = t > 7.2 && t < 10;
    for (const mesh of [tileBody, ...tileFaces]) mesh.visible = there;
    if (!there) return;
    const used = [0, 0, 0, 0, 0];
    CELLS.forEach(({ row, col, far, kind }, i) => {
      const k = spring(t, 7.02 + far * 0.12, 0.42, 0.62);
      const a = col * 0.119 + (t - 8.5) * 0.02;
      const wave = 0.16 * Math.sin(t * 2.2 - far * 0.9);
      // A ripple turns every page over once
      const over = seg(t, 8.5 + (far - 3) * 0.075, 0.5);
      const seat = [Math.sin(a) * 9, row * 0.77, -3.2 + (1 - Math.cos(a)) * 9 + wave + Math.sin(over * Math.PI) * 0.5];
      const gone = seg(t, 9.42 + (8 - Math.min(8, far)) * 0.018, 0.4, into);
      const p = mix3(mix3([0, 0, -1.5], seat, k), [1.55 + (row % 2) * 0.1, col * 0.05, 0], gone);
      dummy.position.set(p[0] + Math.sin(gone * Math.PI) * row * 0.35, p[1] - Math.sin(gone * Math.PI) * col * 0.22, p[2] + Math.sin(gone * Math.PI) * 1.8);
      dummy.rotation.set((1 - clamp(k)) * 2 + gone * row, -a + (1 - clamp(k)) * 2.5 + over * Math.PI * 2, gone * 3);
      dummy.scale.setScalar(Math.max(HIDDEN, k * (1 - gone * 0.86)));
      dummy.updateMatrix();
      tileBody.setMatrixAt(i, dummy.matrix);
      dummy.translateZ(0.028 * dummy.scale.x);
      dummy.updateMatrix();
      tileFaces[kind].setMatrixAt(used[kind]++, dummy.matrix);
    });
    for (const mesh of [tileBody, ...tileFaces]) mesh.instanceMatrix.needsUpdate = true;
  }
  // The counter: three wheels of digits, like a meter's
  const DIGIT = { w: 300, h: 440 };
  const counterMap = texture(DIGIT.w * 3, DIGIT.h, () => {});
  const counter = add(new THREE.Mesh(new THREE.PlaneGeometry((DIGIT.w * 3 * 1.9) / DIGIT.h, 1.9), flat(counterMap)));
  const countAt = t => 131 * seg(t, 7.28, 1.22, x => 1 - (1 - x) ** 3);
  function writeCount(value) {
    const c = counterMap.image.getContext('2d');
    c.clearRect(0, 0, DIGIT.w * 3, DIGIT.h);
    c.font = '800 400px Montserrat, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    [100, 10, 1].forEach((unit, i) => {
      if (value < unit * 0.985 && unit > 1) return;
      const all = value / unit;
      const roll = unit === 1 ? all % 1 : clamp(((all % 1) - (1 - 1 / unit)) * unit);
      // The 1s are narrow: closer together
      const x = [0.6, 1.42, 2.24][i] * DIGIT.w;
      for (const step of [0, 1]) c.fillText(`${(Math.floor(all) + step) % 10}`, x, DIGIT.h * (0.54 + roll - step));
    });
    // The wheels turn away at their top and bottom
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 0, 0, DIGIT.h);
    for (const [at, a] of [[0, 0], [0.13, 1], [0.93, 1], [1, 0]]) g.addColorStop(at, `rgb(0 0 0 / ${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, DIGIT.w * 3, DIGIT.h);
    c.globalCompositeOperation = 'source-over';
    counterMap.needsUpdate = true;
  }

  // ---- Numbers with a body: the same letters stacked in depth ---------------------------------------------------------------------------
  function bulk(text, size, depth, front, side) {
    const group = add(new THREE.Group());
    const px = 420;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `800 ${px}px Montserrat, sans-serif`;
    probe.letterSpacing = `${px * -0.03}px`;
    const w = Math.ceil(probe.measureText(text).width + px * 0.2);
    const h = Math.ceil(px * 1.1);
    const map = texture(w, h, c => {
      c.font = probe.font;
      c.letterSpacing = probe.letterSpacing;
      c.fillStyle = '#ffffff';
      c.textBaseline = 'middle';
      c.fillText(text, px * 0.1, h * 0.55);
    });
    const plane = new THREE.PlaneGeometry((w / px) * size, (h / px) * size);
    const LAYERS = 22;
    for (let i = 0; i < LAYERS; i++) {
      const k = i / (LAYERS - 1);
      const color = i === LAYERS - 1 ? new THREE.Color(front) : new THREE.Color(side).multiplyScalar(0.45 + 0.55 * k);
      const mesh = add(new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map, color, alphaTest: 0.5, toneMapped: false, side: THREE.DoubleSide })), group);
      mesh.position.z = (k - 1) * depth;
      mesh.castShadow = i === LAYERS - 1;
    }
    group.front = group.children[LAYERS - 1].material;
    group.wide = (w / px) * size;
    return group;
  }
  const seventyFour = bulk('74%', 1.42, 0.34, '#fff2e2', '#ff5a2a');
  const eighty = bulk('80%', 2.15, 0.55, ACCENT, '#8a2410');

  // ---- The phone, the page running through it, and the cart that stays ----------------------------------------------------------------------
  const phone = await s.makePhone('#c2a898');
  phone.draw((c, w, h) => cover(c, phoneShot, w, h, { top: true }));
  const LONG = (1.87 * 844) / 390;
  const strip = tiles.map(image => {
    const mesh = add(new THREE.Mesh(new THREE.PlaneGeometry(1.87, LONG), flat(imageTexture(image), { transparent: false, depthWrite: true })), phone.group);
    mesh.position.z = 0.135;
    return mesh;
  });
  const bar = add(new THREE.Group());
  const BAR = { w: 3.1, h: 0.66 };
  add(panel(BAR.w, BAR.h, (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    c.save();
    c.beginPath();
    c.roundRect(h * 0.14, h * 0.14, h * 0.72, h * 0.72, h * 0.12);
    c.clip();
    c.drawImage(shot, 100, 149, 900, 900, h * 0.14, h * 0.14, h * 0.72, h * 0.72);
    c.restore();
    c.fillStyle = INK;
    c.textBaseline = 'middle';
    c.font = `600 ${h * 0.2}px ${SYSTEM}`;
    c.fillText('Phoenix', h, h * 0.35);
    c.font = `700 ${h * 0.22}px ${SYSTEM}`;
    c.fillText('$299.99', h, h * 0.65);
  }, { radius: 0.17, depth: 0.12 }), bar);
  const button = panel(1.52, 0.44, (c, w, h) => {
    c.fillStyle = '#0c0a10';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${h * 0.36}px ${SYSTEM}`;
    c.fillText('ADD TO CART', w / 2, h * 0.52);
  }, { radius: 0.12, depth: 0.12, body: plastic('#0c0a10'), parent: bar });

  // ---- Questions: a bubble with its answer on the back ------------------------------------------------------------------------------------------
  const lines = (text, size, color, parent, turned) => {
    const rows = text.map((row, i) => {
      const mesh = add(label(row, { size, color, weight: 700 }), parent);
      const y = ((text.length - 1) / 2 - i) * size * 1.18;
      mesh.position.set(0, turned ? -y : y, turned ? -0.075 : 0.075);
      if (turned) mesh.rotation.x = Math.PI;
      return mesh;
    });
    return rows;
  };
  const bubble = (question, answer, glows, w, h) => {
    const group = add(new THREE.Group());
    const material = plastic('#54352b', { roughness: 0.35, emissive: new THREE.Color(glows), emissiveIntensity: 0 });
    add(solid(slab(w, h, 0.13, 0.3), material), group);
    lines([question], 0.285, PALE, group, false);
    lines(answer, answer.length > 1 ? 0.28 : 0.46, INK, group, true);
    return { group, material };
  };
  const asks = [
    { ...bubble('Can I return it?', ['60-day returns', 'on holiday orders'], '#ff9a5a', 2.95, 0.8), at: [-1.6, -0.2, 0.5], pops: 15.25, answered: 17, arm: 0 },
    { ...bubble('Is there a warranty?', ['2 years'], '#ff8ad0', 3.3, 0.66), at: [-1.2, -1.02, 0.5], pops: 15.75, answered: 17.5, arm: 4 },
  ];

  const orbs = asks.map(() => add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), new THREE.MeshBasicMaterial({ toneMapped: false }))));

  // ---- Ten replies typed by hand; eight of them go -------------------------------------------------------------------------------------------------
  const replies = Array.from({ length: 10 }, (_, i) => {
    const next = random(31 + i * 17);
    for (let n = 0; n < 5; n++) next();
    const group = panel(1.25, 0.74, (c, w, h) => {
      c.fillStyle = i % 2 ? '#ff9f72' : '#ffc08e';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff6ec';
      [0.72, 0.58, 0.34].forEach((n, row) => {
        c.beginPath();
        c.roundRect(w * 0.13, h * (0.24 + row * 0.2), w * n, h * 0.1, h * 0.05);
        c.fill();
      });
    }, { radius: 0.2, depth: 0.14, px: 260, body: plastic(i % 2 ? '#ff9f72' : '#ffc08e') });
    const col = (i % 5) - 2;
    const row = i < 5 ? 0.62 : -0.5;
    return { group, home: [col * 1.32 + (i < 5 ? 0 : 0.2), row + 0.05, 0.2 + next() * 0.5], turn: (next() - 0.5) * 0.4, stays: i === 0 || i === 9, spin: [next() * 6 - 3, next() * 6 - 3, next() * 5 - 2.5] };
  });

  const say = words({
    selling: ['Selling', { size: 0.86 }], light: ['light?', { size: 0.86 }], onA: ['On a', { size: 0.86 }], screen: ['screen?', { size: 0.86 }],
    built: ['Built', { size: 0.62 }], from: ['from', { size: 0.62 }], scratch: ['scratch.', { size: 0.62 }],
    pages: ['product pages.', { size: 0.62, centred: true }],
    areOn: ['are on', { size: 0.62 }], aPhone: ['a phone.', { size: 0.62 }],
    cart: ['The cart', { size: 0.72 }], stays: ['stays.', { size: 0.72 }],
    questions: ['Questions', { size: 0.6 }], two: ['at 2 a.m.?', { size: 0.6 }], claude: ['Claude', { size: 0.6 }], answers: ['answers.', { size: 0.6 }],
    fewer: ['fewer replies by hand.', { size: 0.46, centred: true }],
    casa: ['Casa Di Lumo', { size: 0.63 }], best: ['Best for seeing the glow', { size: 0.31, weight: 700 }], before: ['before you buy the lamp.', { size: 0.31, weight: 700 }],
  });
  const SUNSET = ['#ff5a3a', '#ffb03a', '#ff5ab0', '#8a5cff', '#4aa0ff', '#8fdc4a'];
  const sparks = { click: add(shards(80, ['#ffb03a', '#ffd98a', '#ff7a3a'], 9, 0.024)), page: add(shards(90, SUNSET, 17)), tap: add(shards(110, SUNSET, 29)), slam: add(shards(120, ['#e0592a', '#ffb03a', '#ff8a6a'], 41)) };

  // ---- Direction -------------------------------------------------------------------------------------------------------------------------------------
  // A head coming on: a flicker, then full
  const wake = (t, at) => (t < at ? 0 : spring(t, at, 0.3, 0.6));
  const FIRST = [3.02, 3.25, 3.5, 3.75, 4];
  const SECOND = [17, 18.12, 18.24, 18, 17.5];
  const LAST = [21.05, 21.25, 21.5, 21.75, 22];

  function direct(t) {
    glow.visible = floor.visible = motes.visible = false;
    lamps.forEach(({ group }) => (group.visible = false));
    s.wall.position.z = t > 7.2 && t < 10 ? -4.6 : -1.5;
    ARMS.forEach((_, i) => shine(i, 0, 0, 1, 0));

    // ---- 1. Dark. One head tries, and gives up
    if (t < 5) {
      const tries = seg(t, 0.4, 0.35) * (1 - seg(t, 1.5, 0.12)) * (0.16 + 0.26 * settle(t, 0.5, 5) + 0.3 * settle(t, 1, 5));
      const flood = seg(t, 4.35, 0.65, x => x * x);
      nightRoom(t, 1.05, i => Math.max(i === 2 ? tries : 0, wake(t, FIRST[i])), { flood, moon: 1 - 0.8 * seg(t, 3, 0.8), swing: i => (1 - seg(t, FIRST[i], 0.6, out)) * (i % 2 ? -0.7 : 0.7) * (i === 2 ? spring(t, 1, 0.5, 0.5) - 0.4 : 1) });
    }
    speak(say.selling, t, -0.2, 1.3, [-3.05, 0.62, 0.4], { color: PALE, away: [-1, 0] });
    speak(say.light, t, 0.24, 1.34, [-3.05, -0.38, 0.4], { color: '#ff8a4a', away: [-1, 0] });
    speak(say.onA, t, 1.42, 2.2, [-3.05, 0.62, 0.4], { color: PALE, away: [-1, 0] });
    speak(say.screen, t, 1.55, 2.24, [-3.05, -0.38, 0.4], { color: '#ff8a4a', away: [-1, 0] });

    // The switch, coming in, knocks the screen away
    const drop = spring(t, 1.42, 0.34, 0.6);
    const hit = seg(t, 2.44, 0.4, x => 1 - (1 - x) ** 2);
    place(dull, [1.92 + hit * 2.6, 0.22 + (1 - drop) * 3.2 - hit * hit * 2.6, 0.9 - hit], [-0.06 + hit * 2, -0.26 + Math.sin(t * 2) * 0.05 + hit * 2.4, 0.05 * Math.sin(t * 2.6) - hit * 1.6 + (1 - drop) * 0.4], t < 1.42 || hit === 1 ? 0 : 0.92);

    // ---- The switch: thrown up at 3 (light), and down at 14.5 (night)
    place(wallSwitch, [0, 0, 0], [0, 0, 0], 0);
    if (t > 2.2 && t < 5) {
      const come = seg(t, 2.2, 0.32, into);
      const land = settle(t, 2.52, 9) * Math.sin((t - 2.52) * 30) * 0.06;
      const rest = seg(t, 3.12, 0.42);
      const p = mix3(mix3([0.4, 2.6, 6.5], [-0.15, 0.02, 2.6], come), [-2.5, -0.1, 0.4], rest);
      place(wallSwitch, [p[0], p[1], p[2] + Math.sin(rest * Math.PI) * 0.6], [lerp(-1.4, -0.12, come) + land, lerp(0.7, 0.3, come) + rest * 0.25, (1 - come) * 0.6 + land], lerp(1.12, 0.92, rest));
      // It leans back before it goes
      throwTo(-0.16 * seg(t, 2.72, 0.2) + 1.16 * spring(t, 2.96, 0.16, 0.62));
      sparks.click.burst(t, 3, [-0.15, 0.5, 3.3], { reach: 1.1, fall: 2.4 });
    } else sparks.click.visible = false;
    shock(t, 3, [-0.15, 0.1, 2.5], '#ff9a4a', 3.2);

    // ---- 2. Built from scratch
    speak(say.built, t, 5.1, 6.98, [-3.02, 0.82, 0.3], { color: INK, away: [-1, 0] });
    speak(say.from, t, 5.35, 7.0, [-3.02, 0.1, 0.3], { color: INK, away: [-1, 0] });
    speak(say.scratch, t, 5.55, 7.02, [-3.02, -0.62, 0.3], { color: ACCENT, away: [-1, 0] });
    const toMiddle = seg(t, 6.92, 0.4, into);
    page.visible = t > 5 && toMiddle < 1;
    if (page.visible) {
      const press = spring(t, 6.42, 0.28, 0.55);
      place(page, [lerp(1.62, 0, toMiddle), lerp(0.02, 0.3, toMiddle), lerp(0, 1.2, toMiddle)], [-0.12, lerp(-0.5 + (t - 5) * 0.13, -Math.PI / 2, toMiddle), 0.03], lerp(0.83, 0.7, toMiddle));
      const base = spring(t, 5.02, 0.4, 0.62);
      sheet.scale.setScalar(Math.max(HIDDEN, base));
      PIECES.forEach(({ group, home, from, at, turn }) => {
        const k = seg(t, at - 0.42, 0.42, into);
        const bump = settle(t, at, 10) * Math.sin((t - at) * 34) * 0.1;
        // They land a little off the sheet, then all press home together
        const lift = 0.34 * (1 - clamp(press, 0, 1.3));
        const p = mix3(from, [home[0], home[1], home[2] + lift + bump], k);
        place(group, p, turn.map(v => v * (1 - k) * 1.5), t < at - 0.42 ? 0 : lerp(1.4, 1, k));
      });
      // The photo is dark until the page is whole: then its lamp comes on
      PIECES[1].group.face.material.color.setScalar(lerp(0.32, 1, clamp(spring(t, 6.5, 0.3, 0.6), 0, 1.2)));
    }
    sparks.page.burst(t, 6.5, [1.7, 0.1, -0.2], { reach: 1.1, fall: 1.2, spread: [1.2, 0.9] });
    if (t >= 5 && t < 7.4) {
      const k = spring(t, 6.5, 0.5, 0.6) * (1 - seg(t, 7.0, 0.35));
      const b = 0.25 + 0.6 * k;
      dayDiscs([[0.3, 1.5, 0.9 + 0.5 * k, b], [-0.6, -0.3, 0.7 + 0.6 * k, b * 0.8], [3.4, 1.0, 0.8 + 0.6 * k, b], [0.6, -1.6, 0.7 + 0.5 * k, b * 0.8], [3.3, -1.2, 0.8 + 0.5 * k, b]]);
    }

    // ---- 3. 131 product pages
    pageWall(t);
    counter.visible = t > 7.26 && t < 9.75;
    if (counter.visible) {
      const k = spring(t, 7.28, 0.36, 0.6);
      const gone = seg(t, 9.5, 0.22, into);
      place(counter, [0, 0.42 + gone * 0.6, 0.2], [0, (1 - clamp(k)) * Math.PI / 2, 0], (1 + 0.1 * settle(t, 8.5, 6)) * (1 - gone));
      counter.material.color.set(ACCENT);
    }
    speak(say.pages, t, 7.95, 9.46, [0, -0.86, 0.2], { color: INK, step: 0.018 });
    shock(t, 8.5, [0, 0.3, -0.4], '#ff7a4a', 3.6);
    if (t >= 7.4 && t < 10) {
      const k = spring(t, 7.4, 0.6, 0.7) * (1 - seg(t, 9.45, 0.4, into));
      dayDiscs([[-1.0, 0.7, 2.5 * k, 0.3], [1.3, 0.8, 2.3 * k, 0.26], [0.2, -0.8, 2.4 * k, 0.26], [0, 0, 0.1, 0], [0, 0, 0.1, 0]].map(([x, y, r, a], i) => [x + 0.2 * Math.sin(t + i * 2), y + 0.15 * Math.cos(t * 1.2 + i), r, a]), -3.6);
    }

    // ---- 4. The phone, a light in the dark; then the page runs through it by day, and the cart stays
    const turnOff = seg(t, 13.98, 0.24, into);
    if (t >= 9.98 && turnOff < 1) {
      const day = t >= 12;
      const slam = spring(t, 9.98, 0.34, 0.6);
      const lean = seg(t, 11.9, 0.6);
      place(phone.group, [1.62, lerp(0.02, 0.05, lean) + Math.sin(t * 1.9) * 0.03, lerp(3.4, 0, clamp(slam, 0, 1.08)) - lean * 0.3], [lerp(-0.08, -0.52, lean), lerp(-0.42 + (t - 10) * 0.12 + 0.16 * Math.sin((t - 11) * 13) * settle(t, 11, 4), -0.3, lean) - (turnOff * Math.PI) / 2 + (1 - clamp(slam)) * 1.6, lerp(0.05, 0.1, lean) + (1 - slam) * 0.3], lerp(0.84, 0.86, lean));
      const run = keys(t, [[12, 0], [12.35, 2.2], [13.3, 17.5], [14.3, 23]], x => x);
      strip.forEach((mesh, i) => {
        mesh.position.y = 4.1064 / 2 - LONG / 2 - i * LONG + run;
        mesh.visible = day && Math.abs(mesh.position.y) < 9;
      });
    } else place(phone.group, [0, 0, 0], [0, 0, 0], 0);
    if (t >= 10 && t < 12) {
      glow.visible = floor.visible = true;
      glow.position.z = WALL;
      light.night.value = 1;
      light.ground.value = floor.position.y = FLOOR;
      light.moon.value.z = 0;
      const flood = seg(t, 11.55, 0.45, x => x * x);
      light.white.value = into(clamp((flood - 0.45) / 0.55));
      const on = i => spring(t, 10.05 + i * 0.06, 0.4, 0.6);
      [[1.9, 0.9, 1.5], [0.85, 0.35, 1.2], [2.9, 0.1, 1.3]].forEach(([x, y, r], n) => shine([1, 4, 0][n], x + 0.08 * Math.sin(t * 1.3 + n), y, r * (0.4 + 0.6 * on(n)) * (1 + flood * flood * 6), (0.62 + 0.4 * settle(t, 11, 4) + 0.3 * settle(t, 10.5, 4)) * on(n) * (1 + flood)));
      lightFrom([1.4, 0.4, 0.8], '#ff9a8a', 0.8);
    }
    const number74 = spring(t, 10.2, 0.36, 0.58);
    const leave74 = seg(t, 11.72, 0.24, into);
    place(seventyFour, [-1.72 - leave74 * 4, 0.6, 0.4 + (1 - clamp(number74)) * 3], [-0.05, 0.36 - (t - 10) * 0.12, (1 - number74) * 0.4], t < 10.2 || leave74 === 1 ? 0 : 0.4 + 0.6 * number74);
    speak(say.areOn, t, 10.5, 11.7, [-3.1, -0.42, 0.3], { color: PALE, away: [-1, 0] });
    speak(say.aPhone, t, 10.72, 11.72, [-3.1, -1.06, 0.3], { color: '#ff8a4a', away: [-1, 0] });
    shock(t, 10.02, [1.62, 0, 0.1], '#ff7a4a', 3.4);

    if (t >= 12 && t < 14.5) {
      const k = 1 - seg(t, 14.0, 0.3, into);
      dayDiscs([[2.9, 1.5, 1.3 * k, 0.42], [0.5, -1.3, 1.1 * k, 0.4], [-3.3, -1.5, 0.9 * k, 0.3], [-2.9, 1.9, 0.8 * k, 0.3], [3.5, -1.2, 0.9 * k, 0.4]].map(([x, y, r, a], i) => [x + 0.1 * Math.sin(t * 1.4 + i), y + 0.1 * Math.cos(t * 1.1 + i), r, a]));
    }
    speak(say.cart, t, 12.32, 13.9, [-3.15, 0.62, 0.3], { color: INK, away: [-1, 0] });
    speak(say.stays, t, 12.52, 13.94, [-3.15, -0.2, 0.3], { color: ACCENT, away: [-1, 0] });
    const press = Math.sin(clamp((t - 13.44) / 0.18) * Math.PI);
    if (t > 12.2 && t < 14.25) {
      const k = seg(t, 12.22, 0.28, into);
      const hum = settle(t, 12.5, 8) * Math.sin((t - 12.5) * 32) * 0.08;
      place(bar, mix3([1.2, -1.4, 6.6], [1.2, -0.78 + hum, 1.05], k), [-0.16 - (1 - k) * 1.2 - press * 0.05, -0.2 - (turnOff * Math.PI) / 2, 0.02 + (1 - k) * 0.4], t < 12.22 || turnOff === 1 ? 0 : 1.02);
      button.position.set(0.7, 0, 0.1 - press * 0.09);
      button.scale.setScalar(1 + 0.12 * settle(t, 13.6, 6) - press * 0.05);
      button.body.material.emissive.set(ACCENT);
      button.body.material.emissiveIntensity = settle(t, 13.5, 3) * 1.4;
      if (t > 12.95 && t < 14.0) hold(mix3([4.4, -3, 3], [2.12, -0.9, 1.42 - press * 0.12], seg(t, 13.0, 0.42, out)), 0.4 * (1 - press * 0.15) * (1 - seg(t, 13.8, 0.2, into)), -0.6 * (1 - seg(t, 13.0, 0.42, out)));
    } else place(bar, [0, 0, 0], [0, 0, 0], 0);
    sparks.tap.burst(t, 13.5, [1.9, -0.75, 1.3], { reach: 1.1, fall: 2.2, spread: [0.5, 0.1] });
    shock(t, 13.5, [1.9, -0.8, 1.25], ACCENT, 1.5);

    // The phone turns edge-on, and the switch turns in behind it
    if (t >= 14.2 && t < 15.2) {
      const come = seg(t, 14.2, 0.2, out);
      const go = seg(t, 14.64, 0.34, into);
      place(wallSwitch, [lerp(1.2, 0, come), 0.05 - go * 4, 2.4 + go], [-0.1 + go * 1.2, (1 - come) * (Math.PI / 2) - 0.22, go * -0.5], 1.15);
      throwTo(1 + 0.16 * seg(t, 14.34, 0.1) - 1.16 * spring(t, 14.46, 0.16, 0.62));
    }

    // ---- 5. Questions at night, and Claude's answers: each switches on a head
    if (t >= 14.5 && t < 18.5) {
      nightRoom(t, 2.05, i => wake(t, SECOND[i]), { moon: 1 - 0.7 * seg(t, 17, 0.6), flood: seg(t, 18.02, 0.48, x => x * x), swing: i => (1 - seg(t, SECOND[i], 0.5, out)) * (i % 2 ? -0.6 : 0.6) });
      if (t < 17) lightFrom([-1.2, 1.6, 2.2], '#c07a8a', 0.55);
    }
    speak(say.questions, t, 14.86, 16.32, [-3.15, 1.24, 0.4], { color: PALE, away: [-1, 0] });
    speak(say.two, t, 15.02, 16.36, [-3.15, 0.67, 0.4], { color: '#ff8a4a', away: [-1, 0] });
    speak(say.claude, t, 16.42, 18.12, [-3.15, 1.24, 0.4], { color: PALE });
    speak(say.answers, t, 16.56, 18.14, [-3.15, 0.67, 0.4], { color: '#ffb070' });
    asks.forEach(({ group, material, at, pops, answered, arm }, i) => {
      const k = spring(t, pops, 0.36, 0.56);
      const flip = spring(t, answered - 0.36, 0.42, 0.62);
      const isLit = flip > 0.5;
      material.color.set(isLit ? '#ffe9d2' : '#7a4a3c');
      material.emissiveIntensity = isLit ? 0.42 + 0.6 * settle(t, answered, 5) : 0.05;
      const nod = t < answered ? 0.05 * Math.sin((t - pops) * 3 + i) : 0;
      place(group, [at[0], at[1] + 0.03 * Math.sin(t * 2.1 + i * 2) - (1 - clamp(k)) * 0.5, at[2] + Math.sin(clamp(flip) * Math.PI) * 0.7], [-0.04 - flip * Math.PI, 0.16, (1 - clamp(k)) * (i ? -0.5 : 0.5) + nod], t < pops || t >= 18.5 ? 0 : k);
      // The answer's light leaps from the bubble to its lamp head
      const head = [2.05 + 0.57, ARMS[arm].y + 0.3, 0.2];
      const leap = seg(t, answered - 0.26, 0.26, x => x * x);
      place(orbs[i], arc([at[0] + 1.4, at[1], 0.9], head, leap, [0, 0.7, 0.7]), [0, 0, 0], leap === 0 || leap === 1 ? 0 : 1);
      orbs[i].material.color.set(ARMS[arm].mid).multiplyScalar(4);
      shock(t, answered, head, ARMS[arm].mid, 1.3);
    });

    // ---- 6. Ten replies by hand; eight fewer
    const slam8 = seg(t, 18.97, 0.28, into);
    const dive = seg(t, 20.55, 0.45, into);
    replies.forEach(({ group, home, turn, stays, spin }, i) => {
      const k = spring(t, 18.4 + i * 0.03, 0.34, 0.6);
      const dt = Math.max(0, t - 19.25);
      const fly = stays ? 0 : 1 - Math.exp(-dt * 3.4);
      const angle = Math.atan2(home[1], home[0] || 0.2);
      const drop = stays ? 0 : dt * dt * 0.8;
      const parked = stays ? seg(t, 19.25, 0.5, out) : 0;
      const p = mix3([home[0] + Math.cos(angle) * fly * 6, home[1] + Math.sin(angle) * fly * 3.4 - drop, home[2] + fly * 3.2], i === 0 ? [-3.15, 1.15, 0] : [3.34, -0.45, 0], parked);
      place(group, p, [spin[0] * fly, spin[1] * fly, turn + spin[2] * fly + (stays ? settle(t, 19.25, 5) * Math.sin((t - 19.25) * 22) * 0.2 : 0)], t < 18.42 || t >= 21 || (dt > 0.7 && !stays) ? 0 : k);
    });
    place(eighty, [0.05, 0.45, lerp(6.4, 0.75, slam8)], [lerp(-0.5, -0.06, slam8), lerp(0.6, 0.2, slam8) - (t - 19.25) * 0.14 * (1 - dive), 0], t < 18.97 || t >= 21 ? 0 : 1 + 0.1 * Math.sin((t - 19.25) * 26) * settle(t, 19.25, 9));
    speak(say.fewer, t, 19.32, 20.62, [0, -1.02, 0.6], { color: INK, step: 0.009 });
    sparks.slam.burst(t, 19.25, [0, 0.3, 0.4], { reach: 1.6, fall: 1.8, spread: [1, 0.3] });
    shock(t, 19.25, [0, 0.4, 0.2], ACCENT, 4);
    if (t >= 18.5 && t < 21) {
      const k = spring(t, 19.25, 0.5, 0.6);
      dayDiscs([[0, 0.5, 1.2 + 1.1 * k, 0.45], [-2.6, 1.2, 0.8 + 0.5 * k, 0.4], [2.7, 1.1, 0.8 + 0.5 * k, 0.4], [-2.4, -1.3, 0.7 + 0.4 * k, 0.36], [2.5, -1.2, 0.7 + 0.4 * k, 0.36]]);
    }

    // ---- 7. The lamp, all lit
    if (t >= 21) {
      const leave = seg(t, 23.7, 0.8);
      // Its arms take turns to aim somewhere else, on the beat
      const swing = i => 1.1 * Math.sin(i * 2.4 + 0.6) * (spring(t, 22.5 + (i % 2) * 0.5, 0.5, 0.6) - spring(t, 23.25 + (i % 2) * 0.5, 0.5, 0.6));
      nightRoom(t, 2.55, i => wake(t, LAST[i]) * (1 + 0.09 * s.thump(t)), { swing, dim: 1 - 0.6 * leave, gather: leave, sink: seg(t, 23.7, 0.6, into) });
      // The room's light comes round to the laptop's lid
      s.lamp.intensity *= 1 + 3.5 * leave;
    }
    speak(say.casa, t, 21.3, 23.72, [-3.95, 0.62, 0.3], { color: PALE, step: 0.035, away: [-1, 0] });
    speak(say.best, t, 21.8, 23.7, [-3.92, -0.12, 0.3], { color: '#ffd9bd', step: 0.012, away: [-1, 0] });
    speak(say.before, t, 22.2, 23.72, [-3.92, -0.56, 0.3], { color: '#ff9a5a', step: 0.012, away: [-1, 0] });

    // ---- Camera
    return keys(t, [
      [0, [-0.4, 0.15, 8.1, 0, 0, 0, 0.03]], [1.4, [0.35, 0.05, 8.3, 0, 0, 0, 0.03]], [2.5, [-0.1, 0.05, 8.0, 0, 0, 0.8, 0.03]], [2.95, [-0.1, 0.0, 7.4, -0.05, 0.05, 1.6, 0.03]],
      [3.5, [0.5, 0.1, 8.6, 0.05, 0.08, 0, 0.03]], [4.3, [-0.35, 0.2, 8.9, 0.15, 0.12, 0, 0.03]], [4.98, [0.5, 0.35, 7.0, 0.8, 0.4, -0.5, 0.03]],
      [5.02, [0.5, 0.4, 7.6, 0, 0.05, 0, 0.03]], [5.8, [-0.5, 0.2, 8.4, 0, 0.05, 0.2, 0.03]], [6.9, [0.5, 0.1, 8.0, 0.1, 0.05, 0.2, 0.03]],
      [7.5, [0.2, 0.1, 7.4, 0, 0.05, 0, 0.03]], [8.5, [-0.6, 0.25, 8.9, 0, 0.05, 0, 0.03]], [9.4, [0.6, 0.0, 8.6, 0, 0.05, 0, 0.03]], [9.98, [1.2, 0, 6.8, 1.2, 0, 0, 0.03]],
      [10.02, [0.5, 0, 7.6, 0.2, 0, 0.2, 0.03]], [10.7, [-0.4, 0.15, 8.6, 0, 0.02, 0.2, 0.03]], [11.5, [0.35, 0, 8.3, 0.05, 0.02, 0.2, 0.03]], [11.98, [0.8, 0, 7.2, 0.7, 0, 0, 0.03]],
      [12.02, [0.7, -0.4, 7.6, 0.2, 0, 0.3, 0.03]], [12.6, [-0.4, 0.2, 8.4, 0, 0, 0.4, 0.03]], [13.9, [0.4, 0, 8.1, 0.05, 0, 0.5, 0.03]], [14.48, [0, 0, 8.0, 0, 0, 1.6, 0.03]],
      [14.52, [0.1, 0, 8.0, 0, 0, 1.4, 0.03]], [15.1, [-0.4, 0.12, 8.7, 0, 0.05, 0.3, 0.03]], [16.8, [0.4, 0.05, 8.5, 0, 0.05, 0.3, 0.03]], [18, [-0.1, 0.1, 8.4, 0.05, 0.05, 0.3, 0.03]], [18.48, [0.5, 0.2, 7.3, 0.5, 0.2, -0.3, 0.03]],
      [18.52, [0, 0.15, 7.8, 0, 0.05, 0.3, 0.03]], [19.25, [0.15, 0.1, 8.3, 0, 0.05, 0.4, 0.03]], [20.52, [-0.35, 0.1, 8.5, 0, 0.05, 0.5, 0.03]], [20.98, [-0.2, 0.46, 2.2, -0.2, 0.46, 0.4, 0.01]],
      [21.02, [1.3, 0.2, 7.4, 1.3, 0.25, 0, 0.03]], [21.8, [-0.5, 0.25, 10.9, 0, 0.12, 0, 0.03]], [23.7, [0.5, 0.2, 10.4, 0, 0.12, 0, 0.03]], [24.6, [0, 0.35, 9.4, 0, 0.05, 0, 0.03]],
    ]);
  }

  return s.film({ direct, prepare: t => t > 7.2 && t < 9.8 && writeCount(countAt(t)) });
}
