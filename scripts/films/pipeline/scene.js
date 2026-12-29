// The AlcarazAttack pipeline's film, "The rally": the video is a tennis ball that five agents hit to one another, a person
// calls it, and a net stops it when the file has changed. One ball plays the whole film; pathAt(t) says where it is.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRAND, SYSTEM, clamp, clean, flat, inOut, into, keys, lerp, linear, mix3, out, pill, random, roundedShape, seg, shards, slab, speak, spring, texture } from '../kit.js';
import { HIDDEN, createStage, loadImage } from '../stage.js';

const MEDIA = '/media-src/films/pipeline/';
const INK = '#2a0f0a';
const ACCENT = '#e2451b';
const BALL = '#cfe81e';
const FELT = new THREE.Color(BALL);
const RED = new THREE.Color('#ff2414');
const END = 24;
// The court's height, and how far a racket's strings are from the end of its handle
const FLOOR = -1.3;
const REACH = 1.75;

// The five agents, down both sides of the net: who, colour, when it hits, and where
const AGENTS = [
  ['Scout', '#35c9ff', 4.25], ['Strategy', '#a874ff', 5], ['Render', '#ff8a2f', 5.75], ['Trends', '#ff4f92', 6.5], ['Optimize', '#35e08c', 7.25],
].map(([name, color, at], i) => ({ name, color, at, side: i % 2 ? 1 : -1, spot: [i % 2 ? 1.95 : -1.95, -0.1, -1 - i * 1.7] }));
const [, STRATEGY] = AGENTS;
// Where Strategy stands when the Short is sent back, the phone, the net the changed file meets, and the play button
const BACK = [0.95, 0.05, -4.5];
const PHONE = [1.3, 0.2, 0];
const PLAY = [0, 0.5, 0];
const NET = { z: 0.6, tall: 1.62 };
const LOW = [-0.05, FLOOR + 0.62, -0.5];
const TOP = 0.27;

// Where the ball is: [from, to, start, end, how high it rises between them, its pace]
const WORD_TOP = -0.16;
const FLIGHTS = [
  [-0.1, [-2.5, 1.75, 2], 0.5, [-1.5, WORD_TOP, 0], 0.2],
  [0.5, [-1.5, WORD_TOP, 0], 1, [0.95, WORD_TOP, 0], 1.05],
  [1, [0.95, WORD_TOP, 0], 1.5, [-0.95, WORD_TOP, 0], 1.15],
  [1.5, [-0.95, WORD_TOP, 0], 2, [0.8, WORD_TOP, 0], 1.0],
  [2, [0.8, WORD_TOP, 0], 3, [0.35, 0.75, 2.4], 0.95],
  [3, [0.3, -0.35, 6], 4.25, AGENTS[0].spot, 0.35],
  ...AGENTS.slice(1).map((agent, i) => [AGENTS[i].at, AGENTS[i].spot, agent.at, agent.spot, 0.24]),
  [7.25, AGENTS[4].spot, 8, [-0.75, -0.25, -5], 0.45],
  // Out of the Short, onto the word and back
  [8, [1.5, 1.2, 4.6], 8.5, [1.5, 0.1, 0.32], 0, into],
  [8.5, [1.5, 0.1, 0.32], 9, [-1.75, 1.32, 0], 0.55],
  [9, [-1.75, 1.32, 0], 9.5, [1.5, 0.1, 0.32], 0.5],
  // Rejected: over the net to Strategy, and back again
  [11.5, [1.17, 1.25, 0.2], 11.8, [0.7, 1.0, 1.5], 0.1, out],
  [11.8, [0.7, 1.0, 1.5], 12.5, BACK, 0.55],
  [13.5, BACK, 14.08, [0, -0.35, 1.3], 0.35],
  // Out of the button
  [15, [0, -0.45, 0.2], 15.5, [0, -0.42, 0.8], 0.55],
  // Changed: drawn back like a stone in a sling, let go, and caught
  [16, [0, -0.42, -0.7], 16.45, [0, -0.42, -0.7], 0],
  [16.45, [0, -0.42, -0.7], 16.7, [0.5, -0.75, -5.5], 0.2, inOut],
  [16.7, [0.5, -0.75, -5.5], 17, [0, -0.32, NET.z - 0.55], 0.1, x => x ** 1.5],
  [17, [0, -0.32, NET.z - 0.55], 17.13, [0, -0.36, 3], 0, out],
  [17.13, [0, -0.36, 3], 17.42, [0, -0.3, -0.1], 0, inOut],
  [17.42, [0, -0.3, -0.1], 17.7, LOW, 0, into],
  [17.7, LOW, 18.05, [0.5, LOW[1], -0.7], 0.16],
  [18.05, [0.5, LOW[1], -0.7], 18.5, [1.1, LOW[1], -0.8], 0],
  // Approved: over the net and onto the line
  [18.5, [0.6, 1.6, -4], 19, [-0.85, FLOOR + 0.5, 2.9], 1.0],
  [19, [-0.85, FLOOR + 0.5, 2.9], 19.5, PLAY, 0.5],
  [21, PLAY, 21.5, [-2.35, TOP, 0.2], 0.7],
  ...[0, 1, 2, 3, 4].map(i => [21.5 + i / 2, [i % 2 ? 2.35 : -2.35, TOP, 0.2], 22 + i / 2, [i % 2 ? -2.35 : 2.35, TOP, 0.2], 1.12]),
];
const pathAt = t => {
  const flight = FLIGHTS.find(f => t < f[2]) ?? FLIGHTS[FLIGHTS.length - 1];
  const k = clamp((t - flight[0]) / (flight[2] - flight[0]));
  const p = mix3(flight[1], flight[3], (flight[5] ?? linear)(k));
  return [p[0], p[1] + flight[4] * 4 * k * (1 - k), p[2]];
};

// ---- Props -----------------------------------------------------------------------------------------------------------------

// A tennis ball of radius 1. The felt is a stack of shells, each keeping only the hairs that reach it; every vertex knows its
// signed distance to the seam, so the seam stays sharp and the felt stops short of it
function makeBall() {
  const SHELLS = 16;
  const geometry = new THREE.SphereGeometry(1, 96, 64);
  const seam = Array.from({ length: 360 }, (_, i) => {
    const a = (i / 360) * Math.PI * 2;
    return new THREE.Vector3(0.75 * Math.cos(a) + 0.25 * Math.cos(3 * a), 0.75 * Math.sin(a) - 0.25 * Math.sin(3 * a), 0.866 * Math.sin(2 * a));
  });
  const p = new THREE.Vector3();
  const distance = Float32Array.from({ length: geometry.attributes.position.count }, (_, i) => {
    p.fromBufferAttribute(geometry.attributes.position, i);
    const near = seam.reduce((best, q, n) => (q.distanceToSquared(p) < seam[best].distanceToSquared(p) ? n : best), 0);
    const along = seam[(near + 1) % 360].clone().sub(seam[(near + 359) % 360]);
    return seam[near].distanceTo(p) * Math.sign(along.cross(seam[near]).dot(p.clone().sub(seam[near])));
  });
  geometry.setAttribute('seam', new THREE.BufferAttribute(distance, 1));
  geometry.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => i / (SHELLS - 1)), 1));
  const material = new THREE.MeshStandardMaterial({ color: BALL, roughness: 1, envMapIntensity: 0.85 });
  const glow = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.glow = glow;
    shader.vertexShader = `attribute float seam, shell; varying float vSeam, vShell; varying vec3 vAt;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSeam = seam; vShell = shell; vAt = position;');
    shader.fragmentShader = `uniform float glow; varying float vSeam, vShell; varying vec3 vAt;
      float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float off = abs(vSeam);
        if (vShell > 0.0) {
          vec3 q = normalize(vAt) * 46.0 + sin(vAt.yzx * 17.0) * vShell * 1.4;
          vec3 cell = floor(q);
          if (off < 0.062 + 0.03 * vShell || hash3(cell) < vShell || length(q - cell - 0.5) > 0.86 - 0.5 * vShell) discard;
        }
        float rubber = 1.0 - smoothstep(0.044, 0.06, off);
        diffuseColor.rgb *= mix(0.62, 1.18, vShell) * (0.9 + 0.2 * hash3(floor(vAt * 9.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.86), rubber);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * glow;');
  };
  const mesh = new THREE.InstancedMesh(geometry, material, SHELLS);
  for (let i = 0; i < SHELLS; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(...Array(3).fill(1 + (0.075 * i) / (SHELLS - 1))));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, material, glow };
}

// A racket, its handle's end at the origin and its strings REACH above, facing +z
function racketGeometry() {
  const [rx, ry] = [0.6, 0.76];
  const oval = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => new THREE.Vector3(Math.sin((i / 48) * Math.PI * 2) * rx, REACH + Math.cos((i / 48) * Math.PI * 2) * ry, 0)), true);
  const arm = side => new THREE.CatmullRomCurve3([[side * 0.42, REACH - 0.54, 0], [side * 0.22, REACH - 0.92, 0], [side * 0.05, 0.62, 0], [side * 0.03, 0.4, 0]].map(q => new THREE.Vector3(...q)));
  const frame = mergeGeometries([new THREE.TubeGeometry(oval, 128, 0.058, 14, true), ...[-1, 1].map(side => new THREE.TubeGeometry(arm(side), 32, 0.046, 12))]);
  const grip = new THREE.CapsuleGeometry(0.085, 0.5, 8, 20).translate(0, 0.28, 0);
  const bars = [];
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.088;
    const y = i * 0.112;
    bars.push(new THREE.BoxGeometry(0.011, 2 * ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)), 0.011).translate(x, REACH, 0));
    bars.push(new THREE.BoxGeometry(2 * rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)), 0.011, 0.011).translate(0, REACH + y, 0.006));
  }
  return { frame, grip, strings: mergeGeometries(bars) };
}

// The Short itself, drawn: a clay court from behind the baseline, the net, the stands. No people, and its ball is the real one
function paintShort(c, w, h) {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.4);
  sky.addColorStop(0, '#1b2350');
  sky.addColorStop(1, '#e8693a');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#241a3f';
  c.fillRect(0, h * 0.27, w, h * 0.13);
  const next = random(5);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = ['#ffb46b', '#8fa6ff', '#ffffff', '#ff7a52'][Math.floor(next() * 4)];
    c.globalAlpha = 0.25 + next() * 0.5;
    c.beginPath();
    c.arc(next() * w, h * (0.28 + next() * 0.105), w * 0.006, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  const clay = c.createLinearGradient(0, h * 0.4, 0, h);
  clay.addColorStop(0, '#c2502a');
  clay.addColorStop(1, '#e8743f');
  c.fillStyle = clay;
  c.fillRect(0, h * 0.4, w, h * 0.6);
  c.strokeStyle = '#fff3e6';
  c.lineWidth = w * 0.014;
  const row = (y, half) => [w / 2 - half * w, w / 2 + half * w, y * h];
  const [a, b, y0] = row(0.44, 0.25);
  const [d, e, y1] = row(0.9, 0.62);
  c.stroke(new Path2D(`M${a} ${y0}L${b} ${y0}L${e} ${y1}L${d} ${y1}Z M${w * 0.17} ${h * 0.63}H${w * 0.83} M${w / 2} ${y0}V${h * 0.63}`));
  c.strokeStyle = 'rgba(20,10,20,0.55)';
  c.lineWidth = 2;
  for (let x = 0; x < w; x += w / 34) c.stroke(new Path2D(`M${x} ${h * 0.465}V${h * 0.545}`));
  for (let y = 0.465; y < 0.545; y += 0.012) c.stroke(new Path2D(`M0 ${y * h}H${w}`));
  c.fillStyle = '#ffffff';
  c.fillRect(0, h * 0.458, w, h * 0.012);
}

export async function createFilm(options) {
  const s = await createStage(options, {
    look: {
      ink: INK, accent: ACCENT, metal: '#c9b7ad', key: '#3a1710',
      day: '#fffaf2', edge: '#fbd9c2', warm: '#ffb68c', cool: '#fff3c9', dark: '#101d45', deep: '#040817',
      strips: { left: '#dfeaff', right: '#ff7a2f', floor: '#b8451c', room: '#050a1c' },
    },
    blinks: [
      { at: 3, night: 1, spot: [0.35, 0.75, 2.4], cover: '#050b22', glow: BALL },
      { at: 8, night: 0, spot: [0.4, 0.2, 0], cover: '#d9f03f', glow: '#ffffff' },
      { at: 10, night: 1, spot: [1.5, 0.1, 0], cover: '#050b22', glow: '#5aa2ff' },
      { at: 14.5, night: 0, spot: [0, -0.35, 0.5], cover: '#d9f03f', glow: '#ffffff' },
      { at: 16, night: 1, spot: [0, -0.42, 0.8], cover: '#050b22', glow: '#ff2414' },
      { at: 18.5, night: 0, spot: [0, 0.4, 0], cover: '#d9f03f', glow: '#ffffff' },
    ],
    wipe: 'circle',
    hits: [[0.5, 0.4], [1, 0.4], [1.5, 0.6], [2, 0.4], [3, 1.2], ...AGENTS.map(({ at }) => [at, 0.6]), [8.5, 1], [9.5, 0.4], [10.5, 1.1], [11.5, 0.7], [12.5, 0.5], [13.5, 0.7], [14, 0.7], [14.5, 1.1], [15.5, 0.5], [17, 1.5], [19, 0.6], [19.5, 1], [21, 0.8]],
    drums: [[0, 2.75], [4, 7.75], [8.5, 9.75], [14.5, 15.75], [19, 23.9]],
    end: END,
    still: `${MEDIA}first-laptop.png`,
  });
  const { add, solid, plastic, place, panel, hold, shock, settle, nightAt, lightFrom } = s;
  const [phonePicture, avatar] = await Promise.all(['first-phone.png', 'avatar-832.png'].map(name => loadImage(MEDIA + name)));

  // ---- The ball: `felt` is its colour, `lit` how much it glows, `pull` how far it is stretched along the way it flies
  const { mesh: felt, material: feltSkin, glow } = makeBall();
  const ball = add(new THREE.Group());
  ball.add(felt);
  const UP = new THREE.Vector3(0, 1, 0);
  function putBall(at, r, { axis = [0, 1, 0], pull = 1, spin = [0, 0, 0], lit = 0, tint = FELT } = {}) {
    ball.visible = r > 0.002;
    ball.position.set(...at);
    ball.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...axis).normalize());
    ball.scale.set(r / Math.sqrt(pull), r * pull, r / Math.sqrt(pull));
    felt.quaternion.copy(ball.quaternion).invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...spin)));
    feltSkin.color.copy(tint);
    glow.value = lit;
  }

  // ---- The light it leaves behind: a ribbon through where it was, and embers let go along the way
  const TAIL = 40;
  const tailShape = new THREE.PlaneGeometry(1, 1, TAIL, 1);
  tailShape.setAttribute('color', new THREE.BufferAttribute(new Float32Array((TAIL + 1) * 2 * 4), 4));
  const soft = texture(8, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    [[0, 0], [0.25, 0.12], [0.42, 0.7], [0.5, 1], [0.58, 0.7], [0.75, 0.12], [1, 0]].forEach(([k, a]) => g.addColorStop(k, `rgba(255,255,255,${a})`));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const tail = add(new THREE.Mesh(tailShape, new THREE.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
  tail.frustumCulled = false;
  const embers = add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.02, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 70));
  embers.frustumCulled = false;
  const drift = Array.from({ length: 251 }, (_, i) => {
    const next = random(i * 97 + 13);
    next();
    return [next() - 0.5, next() - 0.5, next() - 0.5, next()];
  });
  const dummy = new THREE.Object3D();
  // `since` is when this flight began, so that a tail never reaches across a change of scene
  function trail(t, since, eye, r, color = FELT, long = 0.42) {
    const night = nightAt(t);
    const view = new THREE.Vector3(...eye);
    const { position, color: shade } = tailShape.attributes;
    for (let i = 0; i <= TAIL; i++) {
      const k = i / TAIL;
      const at = Math.max(since, t - k * long);
      const here = new THREE.Vector3(...pathAt(at));
      const along = new THREE.Vector3(...pathAt(at + 0.012)).sub(new THREE.Vector3(...pathAt(at - 0.004)));
      const side = along.cross(view.clone().sub(here)).normalize().multiplyScalar(r * 1.25 * (1 - k) ** 0.7);
      position.setXYZ(i, here.x + side.x, here.y + side.y, here.z + side.z);
      position.setXYZ(i + TAIL + 1, here.x - side.x, here.y - side.y, here.z - side.z);
      const bright = night ? 2.6 : 1.1;
      for (const row of [i, i + TAIL + 1]) shade.setXYZW(row, color.r * bright, color.g * bright, color.b * bright, (1 - k) ** 1.4 * (night ? 0.85 : 0.6) * (since === 3 ? seg(t, 3.6, 0.5) * 0.7 + 0.3 : 1));
    }
    position.needsUpdate = true;
    shade.needsUpdate = true;
    tail.visible = true;
    embers.visible = night === 1;
    embers.material.color.copy(color).multiplyScalar(3);
    for (let i = 0; i < 70; i++) {
      const n = Math.floor(t * 90) - i;
      const born = n / 90;
      const age = t - born;
      const [x, y, z, big] = drift[((n % 251) + 251) % 251];
      const p = pathAt(Math.max(since, born));
      const go = 1 - Math.exp(-age * 3);
      dummy.position.set(p[0] + x * (r + go * 1.1), p[1] + y * (r + go * 1.1) - age * age * 0.7, p[2] + z * (r + go * 1.1));
      dummy.rotation.set(age * 9 * x, age * 9 * y, 0);
      dummy.scale.setScalar(born < since ? HIDDEN : Math.max(HIDDEN, big * (1 - age / 0.8)));
      dummy.updateMatrix();
      embers.setMatrixAt(i, dummy.matrix);
    }
    embers.instanceMatrix.needsUpdate = true;
  }

  // ---- The court: clay that fades into the room, chalk lines, and at night the floodlights and the crowd's lights
  const court = add(new THREE.Group());
  const grit = texture(1024, 1024, (c, w, h) => {
    c.fillStyle = '#e88a5e';
    c.fillRect(0, 0, w, h);
    const next = random(77);
    for (let i = 0; i < 42000; i++) {
      c.fillStyle = next() > 0.5 ? `rgba(120,40,16,${next() * 0.22})` : `rgba(255,205,170,${next() * 0.2})`;
      const big = 1 + next() * 3;
      c.fillRect(next() * w, next() * h, big, big);
    }
  });
  grit.wrapS = grit.wrapT = THREE.RepeatWrapping;
  grit.repeat.set(10, 10);
  const fade = texture(512, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    [[0, '#000'], [0.12, '#0a0a0a'], [0.36, '#777'], [0.46, '#fff'], [1, '#fff']].forEach(stop => g.addColorStop(...stop));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const clay = add(new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: grit, alphaMap: fade, transparent: true, roughness: 1, envMapIntensity: 0.55, depthWrite: false })), court);
  clay.rotation.x = -Math.PI / 2;
  clay.receiveShadow = true;
  clay.renderOrder = -900;
  const chalk = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 1, emissive: '#fffaf0', emissiveIntensity: 0.12, depthWrite: false, transparent: true });
  const chalkLines = Array.from({ length: 6 }, () => {
    const mesh = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), chalk), court);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    mesh.renderOrder = -890;
    return mesh;
  });
  // The lines a scene needs: [x, z, how wide, how deep]
  const mark = lines => chalkLines.forEach((mesh, i) => {
    mesh.visible = i < lines.length;
    if (!mesh.visible) return;
    const [x, z, w, d] = lines[i];
    mesh.position.set(x, 0.004, z);
    mesh.scale.set(w, d, 1);
  });
  court.position.y = FLOOR;
  const flood = new THREE.SpotLight('#dfe8ff', 0, 0, 0.62, 0.7, 0);
  flood.castShadow = true;
  flood.shadow.mapSize.set(1024, 1024);
  flood.shadow.bias = -0.002;
  s.scene.add(flood, flood.target);
  const halo = texture(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    [[0, 'rgba(255,255,255,0.9)'], [0.18, 'rgba(255,255,255,0.32)'], [0.5, 'rgba(255,255,255,0.07)'], [1, 'rgba(255,255,255,0)']].forEach(stop => g.addColorStop(...stop));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  const stadium = add(new THREE.Group());
  const bulbs = mergeGeometries(Array.from({ length: 12 }, (_, i) => new THREE.CircleGeometry(0.15, 24).translate((i % 4) * 0.4 - 0.6, Math.floor(i / 4) * 0.4 - 0.4, 0.08)));
  for (const [x, y, z, tint] of [[-6.4, 3.4, -10, '#dfeaff'], [6.4, 3.4, -10, '#ffd9b8'], [-7.4, 6.1, -19, '#dfeaff'], [7.4, 6.1, -19, '#ffd9b8']]) {
    const tower = add(new THREE.Group(), stadium);
    tower.position.set(x, y, z);
    tower.rotation.set(0.25, x < 0 ? 0.35 : -0.35, 0);
    add(solid(slab(1.9, 1.45, 0.12, 0.08), plastic('#1a2342')), tower);
    add(new THREE.Mesh(bulbs, new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(1.9), toneMapped: false })), tower);
    add(solid(new THREE.CylinderGeometry(0.06, 0.09, 9, 12).translate(0, -5.1, -0.1), plastic('#1a2342')), tower);
    const light = add(new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: halo, color: new THREE.Color(tint).multiplyScalar(0.55), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })), tower);
    light.position.z = 0.2;
  }
  const crowd = add(new THREE.InstancedMesh(new THREE.CircleGeometry(0.085, 14), new THREE.MeshBasicMaterial({ toneMapped: false }), 260), stadium);
  const seat = random(31);
  for (let i = 0; i < 260; i++) {
    dummy.position.set((seat() - 0.5) * 30, -0.6 + seat() * 3.2, -21 - seat() * 4);
    dummy.scale.setScalar(0.5 + seat());
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    crowd.setColorAt(i, new THREE.Color(['#ffb46b', '#8fa6ff', '#ffffff', '#ff7a52'][i % 4]).multiplyScalar(0.12 + seat() * 0.5));
  }

  // ---- The net: a cloth that can be pushed at one point. push = [x, y, how deep]
  const cords = texture(128, 128, (c, w, h) => {
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff';
    c.lineWidth = 15;
    c.strokeRect(0, 0, w, h);
  });
  cords.wrapS = cords.wrapT = THREE.RepeatWrapping;
  cords.repeat.set(200, 11);
  const net = add(new THREE.Group());
  const mesh = add(new THREE.Mesh(new THREE.PlaneGeometry(24, 1, 160, 20).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: cords, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })), net);
  const tape = add(solid(new THREE.BoxGeometry(24, 0.1, 0.035, 160, 1, 1).translate(0, 1, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.15 })), net);
  const cloth = [mesh, tape].map(({ geometry }) => [geometry.attributes.position, geometry.attributes.position.clone()]);
  function setNet(t, at, turn, tall, push = [0, 0, 0]) {
    net.visible = tall > 0.01;
    net.position.set(...at);
    net.rotation.y = turn;
    net.scale.y = tall;
    mesh.material.color.set(nightAt(t) ? '#aebbe0' : '#4a2a20');
    mesh.material.opacity = nightAt(t) ? 0.7 : 0.75;
    for (const [now, rest] of cloth) {
      for (let i = 0; i < now.count; i++) {
        const [x, y] = [rest.getX(i), rest.getY(i)];
        const near = Math.exp(-((x - push[0]) ** 2) / 1.1);
        const k = near * Math.exp(-(((y - push[1]) * tall) ** 2) / 0.55);
        now.setXYZ(i, x + (push[0] - x) * k * 0.25 * Math.min(1, Math.abs(push[2])), y - near * y * push[2] * 0.1, rest.getZ(i) + k * push[2]);
      }
      now.needsUpdate = true;
    }
  }

  // ---- Rackets: one for each agent, and the one that serves
  const parts = racketGeometry();
  const makeRacket = color => {
    const group = add(new THREE.Group());
    group.rotation.order = 'YXZ';
    const frame = plastic(color, { roughness: 0.25, emissive: new THREE.Color(color), emissiveIntensity: 0 });
    const strings = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    add(solid(parts.frame, frame), group);
    add(solid(parts.grip, plastic('#f4efe9', { roughness: 0.7 })), group);
    add(solid(parts.strings, strings), group);
    // power: how lit it is, from idle to just struck
    group.light = (power, base = '#ffffff') => {
      frame.emissiveIntensity = power * 1.6;
      strings.color.set(base).lerp(new THREE.Color(color), clamp(power * 1.5)).multiplyScalar(0.55 + power * 2);
    };
    return group;
  };
  const rackets = AGENTS.map(({ color }) => makeRacket(color));
  const server = makeRacket(ACCENT);
  // Swings through `spot` at `at`: its face looks along `yaw`, and it leans back before and through after
  function swing(racket, t, at, spot, yaw, size, up = 1, reachBack = 1.05) {
    const wind = seg(t, at - 0.42, 0.28, inOut);
    const hit = seg(t, at - 0.14, 0.14, into);
    const past = seg(t, at, 0.3, out);
    const home = seg(t, at + 0.32, 0.5);
    const lean = -0.22 + Math.sin(t * 3 + spot[2]) * 0.05 - wind * (reachBack - 0.22) + hit * reachBack + past * 0.75 - home * 0.75;
    place(racket, [spot[0], spot[1] - REACH * size - (1 - up) * 3.2, spot[2]], [lean, yaw, 0], up <= 0 ? 0 : size);
  }

  // ---- The Short, in the pieces the agents add: a frame, how long it runs, the picture, a lit edge, the title
  const CARD = { w: 1.62, h: 2.88 };
  const short = add(new THREE.Group());
  const outline = clean(roundedShape(CARD.w + 0.07, CARD.h + 0.07, 0.17), 20);
  outline.holes.push(clean(roundedShape(CARD.w - 0.02, CARD.h - 0.02, 0.13), 20));
  const rim = add(solid(new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -0.06), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.2 })), short);
  const picture = panel(CARD.w, CARD.h, paintShort, { depth: 0.09, radius: 0.14, parent: short });
  const reverse = add(new THREE.Mesh(picture.face.geometry, picture.face.material), picture);
  reverse.position.z = -0.05;
  reverse.rotation.y = Math.PI;
  const chip = add(new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), flat(texture(496, 248, (c, w, h) => {
    c.fillStyle = 'rgba(12,8,20,0.82)';
    pill(c, 4, 4, w - 8, h - 8);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = `700 148px ${BRAND}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('0:30', w / 2, h * 0.53);
  }))), short);
  const title = add(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), flat(texture(1200, 448, (c, w, h) => {
    c.fillStyle = ACCENT;
    pill(c, 0, 0, w, h, 70);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = `800 122px ${BRAND}`;
    c.letterSpacing = '-4px';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Alcaraz slices,', w / 2, h * 0.32);
    c.fillText('Djokovic smashes', w / 2, h * 0.7);
  }))), short);

  // ---- The phone, with the pipeline's real request on it (first-phone.png, its words set again so they stay sharp up close)
  const phone = await s.makePhone('#8f9bb5');
  const PX = 1.8899 / 556;
  phone.draw((c, w) => {
    c.scale(w / 556, w / 556);
    c.fillStyle = '#0d1520';
    c.fillRect(0, 0, 556, 1209);
    c.fillStyle = '#17212b';
    c.fillRect(0, 0, 556, 150);
    c.save();
    pill(c, 16, 174, 452, 648, 20);
    c.clip();
    c.fillRect(16, 174, 452, 648);
    c.drawImage(phonePicture, 16, 174, 452, 326, 16, 174, 452, 326);
    c.restore();
    c.save();
    c.beginPath();
    c.arc(512, 114, 26, 0, 7);
    c.clip();
    c.drawImage(avatar, 486, 88, 52, 52);
    c.restore();
    const write = (text, x, y, size, color = '#ffffff', weight = 400, align = 'left') => {
      c.font = `${weight} ${size}px ${SYSTEM}`;
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(text, x, y);
    };
    write('9:41', 90, 44, 23, '#ffffff', 600, 'center');
    write('‹ Chats', 20, 124, 25, '#5eaef0');
    write('AlcarazAttack', 278, 112, 25, '#ffffff', 600, 'center');
    write('bot', 278, 139, 19, '#6d7f92', 400, 'center');
    ['[APPROVAL] Ready to publish for', 'YouTube Shorts', 'Preview: YouTube channel: Alcaraz', 'Attack (@alcarazattack)', 'The exact post details are in the', 'reply below. Next: Tap Approve', 'to publish, or Reject to choose a', 'reason and say what should', 'change.']
      .forEach((text, i) => write(text, 33, [536, 566, 608, 640, 682, 712, 742, 772, 802][i], 23));
    c.fillStyle = '#1d2b3a';
    for (const [x, y, wide, tall] of [[16, 874, 252, 68], [274, 874, 194, 68], [16, 948, 452, 56], [16, 1010, 222, 56], [244, 1010, 224, 56]]) {
      pill(c, x, y, wide, tall, 12);
      c.fill();
    }
    write('Revise metadata', 242, 984, 21, '#8fa0b2', 500, 'center');
    write('Add feedback', 127, 1046, 21, '#8fa0b2', 500, 'center');
    write('Name players', 356, 1046, 21, '#8fa0b2', 500, 'center');
    c.fillStyle = '#17212b';
    c.fillRect(0, 1092, 556, 117);
    c.fillStyle = '#0d1520';
    pill(c, 20, 1106, 516, 50);
    c.fill();
    write('Message', 40, 1140, 23, '#5d6c7c');
    c.fillStyle = '#000000';
    pill(c, 227, 16, 104, 40);
    c.fill();
  });
  // Its two buttons, which lift off the glass
  const phoneButton = (lines, x, wide, color) => {
    const body = plastic(color, { emissive: new THREE.Color(color), emissiveIntensity: 0.35 });
    const group = panel(wide * PX, 68 * PX, (c, w, h) => {
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `600 ${h * (lines.length > 1 ? 0.31 : 0.36)}px ${SYSTEM}`;
      lines.forEach((text, i) => c.fillText(text, w / 2, h * (0.52 + (i - (lines.length - 1) / 2) * 0.36)));
    }, { depth: 0.09, radius: 0.045, px: 1000, body, parent: phone.group });
    group.home = [(x + wide / 2 - 278) * PX, (604 - 908) * PX];
    return group;
  };
  const yes = phoneButton(['Approve & Publish to', 'YouTube'], 16, 252, '#2f74b5');
  const no = phoneButton(['Reject'], 274, 194, '#33475e');

  // ---- The button that decides, the seal on what was approved, the play button and the channel's coin
  const button = add(new THREE.Group());
  const buttonSkin = plastic('#1f7be0', { emissive: new THREE.Color('#1f7be0'), emissiveIntensity: 0.3 });
  const cap = add(solid(slab(3.7, 1.2, 0.5, 0.46, 0.09), buttonSkin), button);
  const legend = add(new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.1), flat(texture(1440, 440, (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.font = `800 250px ${BRAND}`;
    c.letterSpacing = '-8px';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Approve', w / 2, h * 0.53);
  }))), cap);
  legend.position.z = 0.256;
  const well = add(solid(slab(4.05, 1.55, 0.3, 0.6, 0.06), plastic('#132246', { roughness: 0.3 })), button);
  well.position.z = -0.32;
  const bandFace = (text, back, ink) => texture(2048, 128, (c, w, h) => {
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    c.font = `800 92px ${BRAND}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) c.fillText(text, (w * (i + 0.5)) / 3, h * 0.54);
  });
  const SEALS = [bandFace('SHA-256  ✓', '#0f9f5f', '#ffffff'), bandFace('SHA-256  ✕', '#2b0608', '#ffffff')];
  const seal = add(new THREE.Group());
  const sealSkin = new THREE.MeshBasicMaterial({ map: SEALS[0], side: THREE.DoubleSide, toneMapped: false });
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 0.42, 128, 1, true), sealSkin), seal);
  for (const y of [-0.22, 0.22]) {
    const edge = add(solid(new THREE.TorusGeometry(1.32, 0.035, 12, 128), plastic('#ffffff')), seal);
    edge.position.y = y;
    edge.rotation.x = Math.PI / 2;
  }
  // Round the ball at `at`, `loose` off it
  const putSeal = (t, at, r, broken, loose = 0) => {
    sealSkin.map = SEALS[broken ? 1 : 0];
    sealSkin.color.setScalar(nightAt(t) ? 1.15 : 1);
    place(seal, at, [0.32, -t * 1.6 + 0.6, 0.2], r * (1 + loose * 1.05));
  };
  const play = add(new THREE.Group());
  add(solid(slab(2.15, 1.5, 0.4, 0.42, 0.08), plastic(ACCENT, { emissive: new THREE.Color(ACCENT), emissiveIntensity: 0.25 })), play);
  add(solid(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.24, -0.34], [0.38, 0], [-0.24, 0.34]].map(q => new THREE.Vector2(...q))), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.05, bevelSegments: 5 }), s.white), play).position.z = 0.2;
  const coin = add(new THREE.Group());
  add(solid(new THREE.CylinderGeometry(1, 1, 0.16, 96).rotateX(Math.PI / 2), plastic('#ffc21a', { metalness: 0.5, roughness: 0.25 })), coin);
  add(solid(new THREE.TorusGeometry(0.97, 0.06, 16, 96), plastic('#ffc21a', { metalness: 0.5, roughness: 0.25 })), coin).position.z = 0.08;
  for (const side of [1, -1]) {
    const portrait = add(new THREE.Mesh(new THREE.CircleGeometry(0.93, 96), flat(texture(832, 832, (c, w) => c.drawImage(avatar, 0, 0, w, w)))), coin);
    portrait.position.z = side * 0.086;
    portrait.rotation.y = side > 0 ? 0 : Math.PI;
  }

  picture.face.renderOrder = reverse.renderOrder = 1;
  chip.renderOrder = title.renderOrder = 2;

  // ---- Everything the film says --------------------------------------------------------------------------------------------------
  const say = s.words({
    daily: ['Daily Shorts?', { size: 0.8, centred: true }], hand: ['By hand?', { size: 0.95, centred: true }],
    five: ['Five AI agents.', { size: 0.64, centred: true }],
    ...Object.fromEntries(AGENTS.map(({ name }) => [name, [name, { size: 0.7 }]])),
    one: ['One', { size: 1.1 }], short: ['Short.', { size: 1.1 }],
    your: ['Your', { size: 1.05 }], call: ['call.', { size: 1.05 }], weak: ['Weak', { size: 0.84 }], hook: ['hook?', { size: 0.84 }],
    sent: ['Sent', { size: 1 }], back: ['back.', { size: 1 }], again: ['Strategy', { size: 0.5, centred: true }],
    approved: ['Approved.', { size: 1, centred: true }], changed: ['Changed since?', { size: 0.64, centred: true }], blocked: ['Blocked.', { size: 1.02, centred: true }],
    published: ['Published.', { size: 0.95, centred: true }], name: ['AlcarazAttack', { size: 0.72, centred: true }],
    best: ['Best for posting often', { size: 0.38, centred: true, weight: 700 }], final: ['with the final say yours.', { size: 0.38, centred: true, weight: 700 }],
  });
  // The letters under a landing ball give way: k is how hard, x where
  const dent = (word, x, k) => word.userData.letters.forEach(letter => {
    const near = Math.exp(-(((letter.userData.x - x) / 0.5) ** 2)) * k;
    letter.scale.set(1 + near * 0.22, 1 - near * 0.42, 1);
    letter.position.y -= near * word.userData.size * 0.16;
  });
  const CLAY = ['#c9552a', '#e07a4e', '#a63d1a', '#f0a27c'];
  const dust = [0, 1, 2].map(i => add(shards(70, CLAY, 11 + i * 12, 0.05)));
  const burst = Object.fromEntries([['reject', ['#ff5a4a', '#ffffff', '#33475e']], ['approve', ['#35e08c', BALL, '#ffffff', '#1f7be0']], ['play', [ACCENT, BALL, '#ffffff', '#ffb68c']], ['coin', ['#ffc21a', ACCENT, '#ff7a2f', BALL]]].map(([id, colors], i) => [id, add(shards(110, colors, 71 + i * 9))]));
  const sparks = AGENTS.map(({ color }, i) => add(shards(46, [color, '#ffffff', BALL], 41 + i, 0.05)));

  // ---- Direction --------------------------------------------------------------------------------------------------------------------
  // How squashed a ball is around a landing at `at`: flat on the instant, then long
  const squash = (t, at, hard = 0.42) => 1 - hard * Math.exp(-(((t - at) / 0.042) ** 2)) + hard * 0.5 * Math.exp(-(((t - at - 0.11) / 0.06) ** 2));
  const BOUNCES = [0.5, 1, 1.5, 2];

  // The finished Short, every piece on it
  const whole = (edge, power) => {
    rim.material.emissive.set(edge);
    rim.material.emissiveIntensity = power;
    for (const piece of [picture, chip, title]) piece.scale.setScalar(1);
    picture.visible = true;
    chip.position.set(-0.38, 1.18, 0.1);
    title.position.set(0, -1.02, 0.12);
  };

  // The same place in the picture, but `k` of the way there: a word that must stay in front of what the camera flies past
  const nearer = (word, eye, at, k) => {
    word.position.set(...mix3(eye, at, k));
    word.scale.setScalar(k);
  };

  function direct(t) {
    const night = nightAt(t);
    s.wall.visible = false;
    for (const object of [ball, tail, embers, short, net, phone.group, button, seal, play, coin, server, ...rackets, ...Object.values(say)]) object.visible = false;
    for (const bits of [...dust, ...sparks, ...Object.values(burst)]) bits.visible = false;
    stadium.visible = night === 1;
    flood.intensity = night * 1.5;
    clay.material.opacity = 1;
    clay.material.color.set(night ? '#a8482e' : '#ffffff');
    chalk.emissiveIntensity = night ? 0.35 : 0.12;
    let shot = [0, 0.4, 8, 0, 0, 0, 0.03];

    // ---- 1. The ball bounces across the question, on the beat; then it is thrown up for a serve
    if (t < 3) {
      const p = pathAt(t);
      const r = 0.5;
      const pull = BOUNCES.reduce((k, at) => k * squash(t, at), 1);
      const flown = seg(t, 2.05, 0.95, linear);
      putBall([p[0], p[1] - Math.max(0, 1 - pull) * r, p[2]], r, { pull, spin: [t * 2.2, t * 3.1, -t * 4] });
      speak(say.daily, t, -0.25, 1.36, [0, FLOOR + 0.42, 0], { color: INK, away: [0, -1] });
      speak(say.hand, t, 1.42, 2.62, [0, FLOOR + 0.44, 0], { color: '#ffffff', away: [0, -1] });
      dent(say.daily, p[0], settle(t, 0.47, 9) + settle(t, 0.97, 9));
      dent(say.hand, p[0], settle(t, 1.49, 9) * 0.6 + settle(t, 1.97, 9));
      BOUNCES.forEach((at, i) => shock(t, at, [pathAt(at)[0], WORD_TOP - 0.3, 0.1], i < 2 ? BALL : ACCENT, 1.7, [Math.PI / 2, 0, 0]));
      swing(server, t, 3, [0.35, 0.75, 2.75], Math.PI, 1.05, seg(t, 2.3, 0.3, out), 0.85);
      server.light(0.15, '#ffffff');
      mark([[0, 0.9, 40, 0.12], [0, -3.4, 40, 0.1]]);
      const near = 1 - seg(t, 0.1, 0.75);
      shot = [Math.sin(t * 0.8) * 0.25 + p[0] * 0.14, 0.55 - flown * 0.75 + near * 0.2, 8 + flown * 0.4 - near * 1.1, p[0] * 0.05, flown * 0.35 + 0.02, 0, 0.03];
    }

    // ---- 2. Night: the rally down the net. Each agent hits it on, and adds its piece of the Short
    if (t >= 3 && t < 8) {
      const p = pathAt(t);
      const travel = keys(t, [[3, 8.4], [4.0, 6.6], [4.25, 6.2], [7.25, 6.2 - 6.8], [8, 6.2 - 7.6]], linear);
      const eye = [p[0] * 0.62, 0.62, travel];
      shot = [...eye, p[0] * 0.12, 0.02, travel - 7.2, 0.035];
      setNet(t, [0, FLOOR, -8], Math.PI / 2, 0.95);
      mark([[-2.9, -8, 0.1, 40], [2.9, -8, 0.1, 40], [0, -2, 5.8, 0.1], [0, -9, 5.8, 0.1]]);
      stadium.position.z = travel - 7;
      flood.position.set(-2, 9, travel - 1);
      flood.target.position.set(0, FLOOR, travel - 8);
      const done = AGENTS.filter(({ at }) => t >= at).length;
      const pulse = AGENTS.reduce((k, { at }) => Math.max(k, settle(t, at, 5)), settle(t, 3, 3));
      // The frame, the time and the title jump on as they are hit
      const [framed, timed, drawn, , titled] = AGENTS.map(({ at }) => spring(t, at, 0.36, 0.5) * (t >= at ? 1 : 0));
      const now = done ? new THREE.Color(AGENTS[done - 1].color) : FELT;
      const turnOf = AGENTS.reduce((sum, { at, side }) => sum + side * seg(t, at, 0.62, out), 0);
      const size = 0.48;
      place(short, p, [0.05, turnOf * Math.PI * 2 + p[0] * -0.12, p[0] * -0.05], framed * size);
      rim.material.emissive.copy(now);
      rim.material.emissiveIntensity = 0.5 + pulse * 0.9;
      picture.scale.setScalar(Math.max(HIDDEN, drawn));
      picture.visible = done > 2;
      chip.position.set(-0.38, 1.18, 0.1);
      chip.scale.setScalar(Math.max(HIDDEN, timed));
      title.position.set(0, -1.02, 0.12 + (1 - clamp(titled)) * 1.5);
      title.scale.setScalar(Math.max(HIDDEN, titled));
      const pull = AGENTS.reduce((k, { at }) => k * squash(t, at, 0.36), 1);
      const ahead = pathAt(t + 0.02);
      const r = lerp(0.36, 0.27, seg(t, 5.75, 0.2));
      putBall([p[0], p[1], p[2] + (done > 2 ? 0.2 : 0)], r, { axis: [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]], pull: pull * 1.06, spin: [t * 9, t * 4, 0], lit: 0.22 + pulse * 0.4 });
      trail(t, 3, eye, r, FELT.clone().lerp(now, 0.35));
      lightFrom([p[0] * 0.8, p[1], p[2] - travel + 8], `#${now.getHexString()}`, 0.55 + pulse * 0.4);
      s.lamp.position.set(p[0], p[1] + 0.6, p[2] + 1.6);
      s.lamp.intensity *= 0.6;
      AGENTS.forEach(({ name, at, side, spot }, i) => {
        const lit = settle(t, at, 1.1) * (t >= at ? 1 : 0);
        swing(rackets[i], t, at, [spot[0] + side * 0.12, spot[1], spot[2]], side * -0.95, 0.8, spring(t, 3.2 + i * 0.12, 0.5, 0.6));
        rackets[i].light(0.16 + lit * 0.84);
        const word = say[name];
        speak(word, t, at - 0.04, at + 0.66, [side < 0 ? -1.12 : 1.12 - word.userData.width, 0.99, spot[2]], { color: new THREE.Color(AGENTS[i].color).lerp(new THREE.Color('#fff'), 0.25).multiplyScalar(1.15), step: 0.01 });
        sparks[i].burst(t, at, spot, { reach: 0.8, fall: 1.2 });
        shock(t, at, spot, AGENTS[i].color, 1.7, [0, side * -0.95, 0]);
      });
      speak(say.five, t, 3.12, 4.1, [0, 0.98, travel - 8], { color: '#ffffff', step: 0.016 });
    }

    // ---- 3. Day: one Short, standing on the court; its ball jumps out, off the word, and in again
    if (t >= 8 && t < 10) {
      const land = seg(t, 8, 0.5, into);
      const kick = settle(t, 8.5, 6) * Math.sin((t - 8.5) * 24) * 0.05 + settle(t, 9.5, 6) * 0.22;
      const leap = seg(t, 9.72, 0.28, into);
      place(short, [1.5, lerp(1.2, 0.16, land), lerp(4.4, 0, land) - kick + leap * 5], [-kick, lerp(-5.4, -0.25, seg(t, 8, 0.7, out)) + Math.sin(t * 2) * 0.04 - leap * 1.2, 0], 0.98);
      whole('#ffffff', 0.2);
      const p = pathAt(t);
      const pull = squash(t, 9, 0.35) * squash(t, 9.5, 0.35);
      if (t < 9.75) putBall(p, 0.29, { pull, spin: [t * 7, t * 3, 0] });
      if (t > 8.5 && t < 9.75) trail(t, 8.5, [0, 0.35, 8], 0.24, FELT, 0.2);
      shot = [Math.sin(t) * 0.2, 0.35, 8, 0, 0, 0, 0.03];
      mark([[0, 0.9, 40, 0.12]]);
      speak(say.one, t, 8.1, 9.7, [-2.95, 0.6, 0], { color: INK, away: [-1, 0] });
      dent(say.one, p[0] + 2.95, settle(t, 8.98, 9));
      speak(say.short, t, 8.46, 9.7, [-2.95, -0.5, 0], { color: ACCENT, away: [-1, 0] });
      dust[0].burst(t, 8.5, [1.5, FLOOR, 0.2], { reach: 1, spread: [0.7, 0], fall: 3 });
      shock(t, 8.5, [1.5, FLOOR + 0.02, 0], ACCENT, 2.6, [Math.PI / 2, 0, 0]);
      shock(t, 9.5, [1.5, 0.1, 0.3], BALL, 1.4);
    }

    // ---- 4. Night: a person is asked. Rejected, it flies back over the net to the agent that can mend it
    if (t >= 10 && t < 14.5) {
      const run = seg(t, 11.75, 0.75) * (1 - seg(t, 13.42, 0.58));
      const depth = lerp(8, 3.2, run);
      const lean = seg(t, 10.5, 1.4) * (1 - run);
      shot = [Math.sin(t * 0.9) * 0.15 + run * 0.2 + lean * 0.35, lerp(0.25, 0.5, run) - lean * 0.2, depth - lean * 0.7, lean * 0.12, lean * -0.08, depth - 8, 0.03];
      stadium.position.z = depth - 8;
      flood.position.set(-2, 9, depth - 2);
      flood.target.position.set(0, FLOOR, depth - 8.5);
      mark([[0, -3.4, 40, 0.1], [0, -8, 40, 0.1], [-3.6, -4, 0.1, 40], [3.6, -4, 0.1, 40]]);
      setNet(t, [0, FLOOR, -2], 0, 1.0 * seg(t, 11.7, 0.3, out) * (1 - seg(t, 13.85, 0.15)));
      const near = depth - 8;
      if (t < 12.6) {
        const slam = seg(t, 9.98, 0.52, into);
        const wobble = Math.sin((t - 10.5) * 22) * settle(t, 10.5, 6) * 0.08;
        const go = seg(t, 11.64, 0.5, into);
        const hop = settle(t, 11.5, 8) * 0.12;
        place(phone.group, [PHONE[0] + (1 - slam) * -1.2 + go * 2.6, PHONE[1] - (1 - slam) * 0.8, (1 - slam) * 5.2 - hop + go * 3.4], [-0.06 + wobble + (1 - slam) * 0.8, -0.26 + (1 - slam) * 2.6 - go * 1.1 + Math.sin(t * 2.4) * 0.07, 0.03 + wobble * 0.5], go === 1 ? 0 : 1.16);
        const press = seg(t, 11.44, 0.06, out) * (1 - seg(t, 11.62, 0.2));
        [[yes, 10.75, -0.24, 0], [no, 11, 0.16, press]].forEach(([slabbed, at, aside, down]) => {
          const k = spring(t, at, 0.36, 0.5);
          place(slabbed, [slabbed.home[0] + aside * k, slabbed.home[1], 0.13 + k * 0.32 - down * 0.24], [0, 0, 0], 1 + 0.5 * k);
        });
        no.body.material.color.set('#33475e').lerp(RED, seg(t, 11.46, 0.06));
        no.body.material.emissive.copy(no.body.material.color);
        no.body.material.emissiveIntensity = 0.35 + settle(t, 11.48, 4) * 1.4;
        const reach = seg(t, 10.95, 0.45, out);
        if (t > 10.95 && t < 11.85) hold(mix3([4.2, -2.8, 2.6], [PHONE[0] + 0.86, PHONE[1] - 1.22, 0.85 - press * 0.22], reach), 0.42 * (1 - seg(t, 11.6, 0.2, into)), (1 - reach) * -0.8);
        lightFrom([PHONE[0], 0.2, 0], t < 11.48 ? '#3f8cff' : '#ff4a3a', 0.8);
        shock(t, 10.5, [PHONE[0], 0, 0.3], '#5aa2ff', 3.2);
        shock(t, 11.5, [PHONE[0] + 0.7, PHONE[1] - 1.18, 0.6], '#ff5a4a', 1.8);
        burst.reject.burst(t, 11.5, [PHONE[0] + 0.7, PHONE[1] - 1.18, 0.6], { reach: 0.8 });
      }
      speak(say.your, t, 10.15, 11.4, [-2.95 + lean * 0.5, 0.6, 0], { color: '#ffffff', away: [-1, 0] });
      speak(say.call, t, 10.4, 11.42, [-2.95 + lean * 0.5, -0.5, 0], { color: BALL, away: [-1, 0] });
      speak(say.weak, t, 11.52, 12.42, [-2.95, 0.55, near], { color: '#ffffff', away: [-1, 0] });
      speak(say.hook, t, 11.62, 12.44, [-2.95, -0.45, near], { color: '#ff6a5a', away: [-1, 0] });
      speak(say.sent, t, 12.56, 13.6, [-2.95, 0.6, near + 0.2], { color: '#ffffff', away: [-1, 0] });
      speak(say.back, t, 12.72, 13.62, [-2.95, -0.45, near + 0.2], { color: '#ffffff', away: [-1, 0] });
      [[say.weak, 0.55], [say.hook, -0.45], [say.sent, 0.55], [say.back, -0.45]].forEach(([word, y]) => nearer(word, shot, [-2.95 + lean * 0.45, y, near], 0.56));
      speak(say.again, t, 12.48, 13.7, [BACK[0], 1.13, BACK[2]], { color: new THREE.Color(STRATEGY.color).multiplyScalar(1.3), step: 0.012 });
      if (t >= 11.5 && t < 14.08) {
        const held = t >= 12.5 && t < 13.5;
        const sway = held ? Math.sin((t - 12.5) * 11) * settle(t, 12.5, 3) * 0.14 : 0;
        const p = pathAt(t);
        const r = lerp(0.1, 0.34, seg(t, 11.5, 0.2, out)) * lerp(1, 1.7, seg(t, 13.5, 0.5));
        const ahead = pathAt(t + 0.02);
        const moves = held ? [0, 1, 0] : [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]];
        const violet = new THREE.Color(STRATEGY.color);
        const mend = seg(t, 12.5, 0.15) * (1 - seg(t, 13.5, 0.3));
        // The ball opens into the Short, turns over in Strategy's light, and folds up again
        const opened = spring(t, 12.72, 0.3, 0.6) * (1 - seg(t, 13.24, 0.2, into));
        if (held && opened > 0.01) {
          place(short, [p[0], p[1], p[2] + 0.75], [0, seg(t, 12.72, 0.7) * Math.PI * 2, 0], opened * 0.5);
          whole(STRATEGY.color, 1.1);
        }
        putBall([p[0], p[1], p[2] + r - sway + (held ? clamp(opened) * 0.6 : 0)], r * (held ? 1 - 0.25 * clamp(opened) : 1), { axis: moves, pull: held ? squash(t, 12.5, 0.3) * squash(t, 13, 0.2) : 1.08, spin: held ? [0, t * 7, 0.4] : [t * 9, t * 4, 0], lit: 0.25 + mend * 0.3, tint: FELT.clone().lerp(violet, mend * 0.05) });
        if (!held) trail(t, t < 12.5 ? 11.5 : 13.5, shot, r, FELT);
        if (t > 12.3) lightFrom([BACK[0] * 0.8, 0, 0], STRATEGY.color, 0.75);
        s.lamp.position.set(p[0], p[1] + 0.5, p[2] + 1.8);
        s.lamp.intensity *= 0.6;
        const up = spring(t, 11.9, 0.5, 0.6) * (1 - seg(t, 13.75, 0.2, into));
        swing(rackets[1], t, 13.5, [BACK[0], BACK[1], BACK[2] - sway], -0.12, 0.8, up, 0.6);
        rackets[1].light(0.3 + mend * 0.7);
        shock(t, 12.5, BACK, STRATEGY.color, 1.8);
        shock(t, 13, BACK, STRATEGY.color, 1.3);
        shock(t, 13.5, BACK, BALL, 2);
        sparks[1].burst(t, 13.5, BACK, { reach: 1 });
      }
    }

    // ---- 5. It comes back as the button that decides. Pressed, it is day, and the ball is sealed as it stands
    if (t >= 14 && t < 16) {
      const come = t < 14 ? 0 : 0.35 + 0.65 * spring(t, 13.97, 0.36, 0.5);
      const press = seg(t, 14.45, 0.05, out) * (1 - seg(t, 14.62, 0.25));
      const gone = seg(t, 15, 0.2, into);
      place(button, [0, -0.42, 0], [-0.34 - (1 - clamp(come)) * 1.4, Math.sin(t * 1.7) * 0.08, 0], gone === 1 ? 0 : come * (1 - gone) * 1.02);
      cap.position.z = -0.3 * press;
      buttonSkin.color.set('#1f7be0').lerp(new THREE.Color('#12a866'), seg(t, 14.48, 0.04));
      buttonSkin.emissive.copy(buttonSkin.color);
      buttonSkin.emissiveIntensity = night ? 0.45 + press * 1.6 : 0.2;
      if (t < 14.5) lightFrom([0, -0.3, 0.2], '#2f8cff', 0.9);
      const reach = seg(t, 14.06, 0.36, out);
      if (t > 14.06 && t < 15) hold(mix3([3.8, -2.8, 3], [1.15, -0.55, 0.62 - press * 0.28], reach), 0.56 * (1 - seg(t, 14.75, 0.2, into)), (1 - reach) * -0.8);
      shock(t, 14, [0, -0.4, 0.3], '#5aa2ff', 3);
    }
    if (t >= 14.5 && t < 16) {
      shot = [Math.sin(t) * 0.15, 0.35, 8 - seg(t, 14.5, 1.5, linear) * 0.35, 0, 0, 0, 0.03];
      mark([[0, 0.9, 40, 0.12], [0, -3.4, 40, 0.1]]);
      speak(say.approved, t, 14.56, 15.72, [0, 0.88, 0], { color: '#0c8f55' });
      burst.approve.burst(t, 14.5, [0, -0.3, 0.5], { reach: 1.5, spread: [1.2, 0.2] });
      shock(t, 14.5, [0, -0.4, 0.4], '#12a866', 3.6);
      if (t >= 15) {
        const p = pathAt(t);
        const r = 0.62 * spring(t, 15, 0.4, 0.6);
        putBall(p, r, { pull: squash(t, 15.5, 0.16), spin: [t * 3 * (1 - seg(t, 15.2, 0.3)), t * 1.2, 0.3] });
        putSeal(t, p, t < 15.2 ? 0 : 0.62, false, 1 - seg(t, 15.2, 0.3, into));
        shock(t, 15.5, p, '#12a866', 1.9, [Math.PI / 2 - 0.3, 0, 0]);
      }
    }

    // ---- 6. Night: the same ball turns into another one. The net will not have it
    if (t >= 16 && t < 18.5) {
      const p = pathAt(t);
      const r = 0.62;
      const turned = seg(t, 16.27, 0.1, linear);
      const shake = settle(t, 16.25, 9) * Math.sin(t * 80) * 0.1;
      const deep = Math.max(0, p[2] + r * 0.9 - NET.z) * (t >= 16.9 && t < 17.45 ? 1 : 0);
      const ring = t > 17.4 ? Math.sin((t - 17.4) * 17) * settle(t, 17.4, 4) * 0.4 : 0;
      const up = spring(t, 16.05, 0.45, 0.65) * (1 - seg(t, 18.42, 0.08));
      const ahead = pathAt(t + 0.02);
      const flying = t > 16.45 && t < 17;
      const moves = flying ? [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]] : [0, 1, 0];
      const landed = squash(t, 17.7, 0.2);
      shot = [Math.sin(t * 0.8) * 0.12, 0.28, 8 - seg(t, 16, 1, linear) * 0.4 + seg(t, 17, 0.4, out) * 0.5 - seg(t, 17.4, 1.1) * 0.45, 0, 0.02, 0, 0.03];
      setNet(t, [0, FLOOR, NET.z], 0, NET.tall * up, [p[0], (p[1] - FLOOR) / NET.tall, deep + ring]);
      putBall([p[0] + shake, p[1], p[2]], r, { axis: moves, pull: flying ? 1.12 : t < 17.4 && t >= 17 ? 0.9 : landed, spin: [flying ? t * 8 : 0, t * 1.6, t > 17.7 ? 0.3 - (p[0] - LOW[0]) / r : 0.3], lit: 0.22, tint: FELT.clone().lerp(RED, turned) });
      putSeal(t, [p[0] + shake, p[1], p[2]], r, turned > 0.5, Math.max(0, settle(t, 17, 6) * 0.12));
      if (flying) trail(t, 16.45, shot, r, RED, 0.2);
      shock(t, 16.27, p, '#ff5140', 2);
      burst.reject.burst(t, 16.27, p, { reach: 1, spread: [0.4, 0.3] });
      stadium.position.z = -2;
      flood.position.set(-2, 9, 5);
      flood.target.position.set(0, FLOOR, -1);
      mark([[0, -5, 40, 0.12], [0, 3.6, 40, 0.12]]);
      lightFrom([p[0], p[1], 0], turned > 0.5 ? '#ff3a20' : '#5fd08a', 0.55 + settle(t, 17, 4) * 0.6);
      s.lamp.position.set(p[0], p[1] + 1.2, p[2] + 2.4);
      s.lamp.intensity *= 0.45;
      const jump = Math.abs(Math.sin((t - 17) * 13)) * settle(t, 17, 6) * 0.2;
      const onTape = FLOOR + NET.tall + 0.04;
      speak(say.changed, t, 16.1, 16.93, [0, onTape + 0.33, NET.z], { color: '#ffffff', step: 0.014 });
      speak(say.blocked, t, 17.1, 18.34, [0, onTape + 0.46 + jump, NET.z], { color: '#ff5140', step: 0.016 });
      shock(t, 17, [0, -0.35, 1.6], '#ff5140', 3.4);
      shock(t, 17.7, [LOW[0], FLOOR + 0.03, LOW[2]], '#ff5140', 1.6, [Math.PI / 2, 0, 0]);
      dust[1].burst(t, 17.7, [LOW[0], FLOOR, LOW[2]], { reach: 0.7, fall: 3 });
    }

    // ---- 7. Day: the approved one clears the net, lands on the line, and plays
    if (t >= 18.5 && t < 21) {
      shot = [Math.sin(t) * 0.12, 0.4, 8, 0, 0.05, 0, 0.03];
      setNet(t, [0, FLOOR, NET.z], 0, NET.tall * (1 - seg(t, 19.05, 0.35)));
      mark([[0, 2.9, 40, 0.17], [0, -3.4, 40, 0.1]]);
      if (t < 19.5) {
        const p = pathAt(t);
        const ahead = pathAt(t + 0.02);
        const at = squash(t, 19, 0.4);
        putBall(p, 0.5, { axis: Math.abs(t - 19) < 0.09 ? [0, 1, 0] : [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]], pull: Math.abs(t - 19) < 0.09 ? at : 1.1, spin: [t * 9, t * 3, 0] });
        putSeal(t, p, 0.5 * (1 - seg(t, 19.35, 0.15)), false);
        trail(t, t < 19 ? 18.5 : 19, shot, 0.4, FELT, 0.22);
      }
      dust[2].burst(t, 19, [-0.85, FLOOR, 2.9], { reach: 0.8, fall: 3 });
      shock(t, 19, [-0.85, FLOOR + 0.02, 2.9], '#ffffff', 1.5, [Math.PI / 2, 0, 0]);
      const k = 0.35 + 0.65 * spring(t, 19.46, 0.4, 0.46);
      const flip = seg(t, 20.72, 0.28, into);
      place(play, [PLAY[0], PLAY[1] + flip * 0.2 + Math.sin(t * 2.6) * 0.04, 0], [-0.08, 0.16 + Math.sin((t - 19.5) * 3.1) * 0.3 + flip * 1.4, 0], t < 19.5 || flip === 1 ? 0 : k * (1 - flip * 0.4) * (1 + 0.09 * s.thump(t)));
      for (const beat of [20, 20.5]) shock(t, beat, PLAY, ACCENT, 2.6);
      burst.play.burst(t, 19.5, [0, 0.5, 0.3], { reach: 1.5, spread: [0.8, 0.4] });
      shock(t, 19.5, PLAY, ACCENT, 3.2);
      speak(say.published, t, 19.52, 20.78, [0, -0.82, 0.2], { color: INK });
    }

    // ---- 8. The channel, and the ball still in play over it
    if (t >= 21 && t < 24.4) {
      const off = seg(t, 23.98, 0.3, into);
      const spun = spring(t, 21, 0.7, 0.55);
      shot = [Math.sin(t * 0.7) * 0.12, 0.3, 8, 0, 0, 0, 0.03];
      mark([[0, 2.2, 40, 0.14]].map(q => [...q.slice(0, 3), q[3] * (1 - off)]));
      place(coin, [0, 0.7 + Math.sin(t * 2) * 0.03, 0], [-0.05, -Math.PI / 2 + spun * (Math.PI * 2.5) + (seg(t, 22.5, 0.75) + seg(t, 23.5, 0.75)) * Math.PI * 2 + Math.sin(t * 1.3) * 0.18, 0], (1 - off) * (0.75 + 0.25 * clamp(spun)) * 0.52 * (1 + 0.04 * s.thump(t)));
      const p = pathAt(t);
      const beat = Math.round(t * 2) / 2;
      putBall([p[0], p[1] + off * 3, p[2]], 0.2 * seg(t, 21, 0.15) * (1 - off), { pull: beat > 21.2 ? squash(t, beat, 0.36) : 1, spin: [t * 6, t * 4, 0] });
      speak(say.name, t, 21.06, 23.94, [0, -0.2, 0.1], { color: INK, step: 0.03 });
      dent(say.name, p[0], beat > 21.2 ? settle(t, beat, 9) : 0);
      speak(say.best, t, 21.6, 23.92, [0, -0.77, 0.2], { color: INK, step: 0.012 });
      clay.material.opacity = 0.28;
      speak(say.final, t, 22.1, 23.94, [0, -1.15, 0.2], { color: '#c4330f', step: 0.012 });
      burst.coin.burst(t, 21, [0, 0.6, 0.3], { reach: 1.4, spread: [0.6, 0.3] });
      shock(t, 21, [0, 0.7, 0], '#ffc21a', 2.8);
    }
    if (t >= END) {
      court.position.y = FLOOR - seg(t, END, 0.4, into) * 3;
      if (t > END + 0.4) mark([]);
    } else court.position.y = FLOOR;
    return shot;
  }
  return s.film({ direct });
}
