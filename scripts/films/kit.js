// Shared parts of the demo films (scripts/films/*/scene.js): easing, rounded solids, canvas-drawn faces, the
// studio's light and backdrop, and a renderer that averages many jittered passes into each frame. That one
// average gives smooth edges, motion blur, depth of field and soft shadows together.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const inOut = x => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
export const out = x => 1 - (1 - x) ** 4;
export const into = x => x * x * x;
export const linear = x => x;
// 0 before `start`, 1 after `start + length`
export const seg = (t, start, length, ease = inOut) => ease(clamp((t - start) / length));
// Up at `a`, down at `b`
export const window_ = (t, a, b, rise = 0.4, fall = 0.4) => seg(t, a, rise) * (1 - seg(t, b - fall, fall));
// The app's spring: response in seconds, damping below 1 overshoots
export const spring = (t, start, response = 0.42, damping = 0.62) => {
  const x = t - start;
  if (x <= 0) return 0;
  const w = (2 * Math.PI) / response;
  const wd = w * Math.sqrt(1 - damping * damping);
  return 1 - Math.exp(-damping * w * x) * (Math.cos(wd * x) + ((damping * w) / wd) * Math.sin(wd * x));
};
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
// A value through [time, value] keys, eased between each pair
export function keys(t, list, ease = inOut) {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    if (t > list[i][0]) continue;
    const [t0, a] = list[i - 1];
    const [t1, b] = list[i];
    const k = ease((t - t0) / (t1 - t0));
    return Array.isArray(a) ? a.map((v, n) => lerp(v, b[n], k)) : lerp(a, b, k);
  }
  return list[list.length - 1][1];
}
// A quadratic arc from a to b through a lifted middle
export function arc(a, b, k, lift = [0, 0.6, 0.6]) {
  const m = a.map((v, i) => (v + b[i]) / 2 + lift[i]);
  return a.map((v, i) => (1 - k) ** 2 * v + 2 * (1 - k) * k * m[i] + k * k * b[i]);
}
export function random(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// ---- Solids -------------------------------------------------------------------------------------------------

export function roundedShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
// A closed outline's last point can sit a hair off its first, which leaves a nick in the bevel: drop such twins
export function clean(shape, segments) {
  const points = shape.getPoints(segments);
  return new THREE.Shape(points.filter((point, i) => point.distanceTo(points[(i + 1) % points.length]) > 1e-5 * Math.max(1, point.length())));
}
export function slab(w, h, d, r, bevel = 0.012) {
  const g = new THREE.ExtrudeGeometry(clean(roundedShape(w - bevel * 2, h - bevel * 2, Math.max(0.001, r - bevel)), 20), {
    depth: d - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 20,
  });
  g.translate(0, 0, -d / 2 + bevel);
  return g;
}
// A flat rounded face with 0-1 UVs
export function face(w, h, r) {
  const g = new THREE.ShapeGeometry(roundedShape(w, h, r), 20);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}
export const roundedBox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 6, r);

// ---- Faces drawn on canvases -----------------------------------------------------------------------------------

export const SYSTEM = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif';
export const BRAND = 'Montserrat, sans-serif';

export function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  draw(c, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  return map;
}
export function imageTexture(image, crop) {
  const [x, y, w, h] = crop ?? [0, 0, image.width, image.height];
  return texture(w, h, c => c.drawImage(image, x, y, w, h, 0, 0, w, h));
}
export function pill(c, x, y, w, h, r = h / 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
export const flat = (map, extra = {}) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false, ...extra });

// Text on a clear plane, `height` world units tall per line. Its opacity is material.opacity
export function label(text, { size = 0.3, weight = 700, color = '#22184a', font = BRAND, spacing = 0 } = {}) {
  const px = 150;
  const probe = document.createElement('canvas').getContext('2d');
  const set = c => {
    c.font = `${weight} ${px}px ${font}`;
    c.letterSpacing = `${spacing * px}px`;
  };
  set(probe);
  const w = Math.ceil(probe.measureText(text).width + px * 0.4);
  const h = Math.ceil(px * 1.4);
  const map = texture(w, h, c => {
    set(c);
    c.fillStyle = color;
    c.textBaseline = 'middle';
    c.fillText(text, px * 0.2, h * 0.52);
  });
  const width = (w / px) * size;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (h / px) * size), flat(map));
  mesh.userData.width = width;
  mesh.userData.pad = size * 0.2;
  return mesh;
}

// ---- Studio -----------------------------------------------------------------------------------------------------

// Softboxes only reflections see
export function studio(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfcbe6').multiplyScalar(0.55);
  const box = (color, power, size, at) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  box('#ffffff', 7, [7, 3], [0, 8, 3]);
  box('#efe6ff', 4, [3, 7], [-8, 1, 3]);
  box('#ffd9c4', 3.2, [3, 6], [8, 0, 2]);
  box('#8f7bff', 2.2, [9, 2], [0, -7, 2]);
  box('#ffffff', 1.6, [2, 2], [2, 3, 9]);
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromScene(scene, 0.02).texture;
  generator.dispose();
  return map;
}

// The same room with the lights off: two strips behind, cool on the left and violet on the right
export function nightStudio(renderer, { left = '#cfe0ff', right = '#8a5cff', floor = '#6a4dff', room = '#0a0620' } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(room);
  const box = (color, power, size, at) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  box(left, 11, [1, 8], [-7, 2, -3]);
  box(right, 13, [1.2, 8], [7, 1, -3]);
  box('#ffffff', 5, [6, 0.7], [0, 8, 2]);
  box(floor, 1.4, [8, 3], [0, -7, 3]);
  box('#ffffff', 0.7, [2.5, 1.2], [-3, 4, 8]);
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromScene(scene, 0.015).texture;
  generator.dispose();
  return map;
}

// The backdrop: a bright room, or (night 1) a dark one with a pool of light in the colour of whatever is lit.
// Its colours: the day's middle, edge and two corner glows, and the dark's middle and edge
export function backdrop({ day = [0.992, 0.988, 1.0], edge = [0.89, 0.865, 1.0], warm = [1.0, 0.86, 0.93], cool = [0.8, 0.87, 1.0], dark = [0.115, 0.078, 0.255], deep = [0.043, 0.026, 0.115] } = {}) {
  const rgb = v => ({ value: Array.isArray(v) ? new THREE.Vector3(...v) : new THREE.Vector3(...new THREE.Color(v).convertLinearToSRGB().toArray()) });
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { night: { value: 0 }, pool: { value: new THREE.Vector3(0.5, 0.5, 0.6) }, tint: { value: new THREE.Color('#7559e3') }, power: { value: 0.5 }, time: { value: 0 }, day_: rgb(day), edge_: rgb(edge), warm_: rgb(warm), cool_: rgb(cool), dark_: rgb(dark), deep_: rgb(deep) },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 1.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float night, power, time; uniform vec3 pool, tint, day_, edge_, warm_, cool_, dark_, deep_;
      float spot(vec2 at, float r) { vec2 d = (vUv - at) * vec2(1.6, 1.0); return exp(-dot(d, d) / (r * r)); }
      void main() {
        vec3 day = mix(day_, edge_, smoothstep(0.15, 1.05, length((vUv - vec2(0.45, 0.62)) * vec2(1.1, 1.0))));
        day = mix(day, warm_, 0.55 * spot(vec2(0.94 + 0.03 * sin(time * 0.5), 0.1), 0.42));
        day = mix(day, cool_, 0.6 * spot(vec2(0.04, 0.94 + 0.03 * cos(time * 0.4)), 0.46));
        vec3 dark = mix(dark_, deep_, smoothstep(0.0, 0.85, length((vUv - pool.xy) * vec2(1.6, 1.0))));
        dark += tint * power * (0.42 * spot(pool.xy, pool.z) + 0.2 * spot(pool.xy, pool.z * 2.0));
        gl_FragColor = vec4(pow(mix(day, dark, night), vec3(2.2)), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

// ---- Type that moves ----------------------------------------------------------------------------------------------

// A line of separate letters on clear planes, `size` world units tall, its left edge (or, centred, its middle) at the
// group's own origin
export function line(text, { size = 0.8, weight = 800, centred = false, spacing = -0.035 } = {}) {
  const px = 220;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${weight} ${px}px ${BRAND}`;
  const group = new THREE.Group();
  const k = size / px;
  const total = probe.measureText(text).width + spacing * px * (text.length - 1);
  const letters = [];
  [...text].forEach((letter, i) => {
    if (letter === ' ') return;
    // Where the font itself puts it, kerning included
    const x = probe.measureText(text.slice(0, i + 1)).width - probe.measureText(letter).width + spacing * px * i;
    const wide = probe.measureText(letter).width;
    const w = Math.ceil(wide + px * 0.3);
    const h = Math.ceil(px * 1.4);
    const map = texture(w, h, c => {
      c.font = `${weight} ${px}px ${BRAND}`;
      c.fillStyle = '#ffffff';
      c.textBaseline = 'middle';
      c.fillText(letter, px * 0.15, h * 0.52);
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * k, h * k), flat(map));
    mesh.userData.x = (x + wide / 2 - (centred ? total / 2 : 0)) * k;
    group.add(mesh);
    letters.push(mesh);
  });
  group.userData = { letters, size, width: total * k };
  return group;
}
// Letters spring up one after another from `a`; from `b` they are thrown off the same way they came
export function speak(group, t, a, b, at, { color = '#22184a', step = 0.022, tilt = 0, scale = 1, away = [0, 1] } = {}) {
  const { letters, size } = group.userData;
  group.visible = t > a - 0.02 && t < b + 0.45;
  if (!group.visible) return;
  group.position.set(...at);
  group.rotation.set(0, tilt, 0);
  group.scale.setScalar(scale);
  letters.forEach((mesh, i) => {
    const inn = spring(t, a + i * step, 0.34, 0.62);
    const gone = seg(t, b + i * step * 0.4, 0.22, into);
    mesh.position.set(mesh.userData.x + gone * away[0] * size * 3, (inn - 1) * size * 0.9 + gone * away[1] * size * 1.5, (1 - clamp(inn)) * 0.8);
    mesh.rotation.set((1 - clamp(inn)) * -1.3, 0, (1 - inn) * 0.25);
    mesh.material.opacity = clamp((t - a - i * step) / 0.07) * (1 - gone);
    mesh.material.color.set(color);
  });
}

// ---- Particles ----------------------------------------------------------------------------------------------------------

// Small tiles thrown out from a point at `start`, in the colours given
export function shards(count, colors, seed = 7, size = 0.085) {
  const next = random(seed);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size * 0.3), new THREE.MeshStandardMaterial({ roughness: 0.35 }), count);
  mesh.frustumCulled = false;
  const bits = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, new THREE.Color(colors[Math.floor(next() * colors.length)]));
    const turn = next() * Math.PI * 2;
    return { x: Math.cos(turn), y: Math.sin(turn), z: next() * 1.3 - 0.25, speed: 1.1 + next() * 3.4, spin: [next() * 9 - 4, next() * 9 - 4, next() * 9 - 4], life: 0.65 + next() * 0.7, big: 0.5 + next() };
  });
  const dummy = new THREE.Object3D();
  mesh.burst = (t, start, [x, y, z], { reach = 1, fall = 1.6, spread = [0, 0] } = {}) => {
    const dt = t - start;
    mesh.visible = dt > 0 && dt < 1.4;
    if (!mesh.visible) return;
    bits.forEach((bit, i) => {
      const go = bit.speed * reach * (1 - Math.exp(-dt * 4.2)) * 0.62;
      dummy.position.set(x + bit.x * (go + spread[0]), y + bit.y * (go + spread[1]) - fall * dt * dt * 0.5, z + bit.z * go);
      dummy.rotation.set(...bit.spin.map(v => v * dt * 1.6));
      dummy.scale.setScalar(Math.max(1e-4, bit.big * (1 - seg(t, start + bit.life * 0.55, bit.life * 0.5, into))));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

// ---- Renderer ------------------------------------------------------------------------------------------------------

export function accumulator(renderer, width, height) {
  const options = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true };
  const target = (w, h, extra) => new THREE.WebGLRenderTarget(w, h, { ...options, ...extra });
  const pass = target(width, height);
  const sum = target(width, height, { type: THREE.FloatType, depthBuffer: false });
  const small = [0, 1].map(() => target(width >> 2, height >> 2, { depthBuffer: false }));
  const wide = [0, 1].map(() => target(width >> 4, height >> 4, { depthBuffer: false }));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const scene = new THREE.Scene();
  scene.add(quad);
  const shader = (fragment, uniforms, extra) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; ${fragment}`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      ...extra,
    });
  const add = shader(
    'uniform sampler2D map; uniform float weight; void main(){ gl_FragColor = vec4(min(texture2D(map, vUv).rgb, vec3(12.0)) * weight, 1.0); }',
    { map: { value: pass.texture }, weight: { value: 1 } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }
  );
  const blur = shader(
    `uniform sampler2D map; uniform vec2 step_; uniform float cut;
     void main(){ vec3 c = vec3(0.0); float n = 0.0;
       for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 24.0);
         vec3 s = texture2D(map, vUv + step_ * float(i)).rgb;
         c += max(s - cut, 0.0) * w; n += w; }
       gl_FragColor = vec4(c / n, 1.0); }`,
    { map: { value: null }, step_: { value: new THREE.Vector2() }, cut: { value: 0 } }
  );
  const finish = shader(
    `uniform sampler2D map, near, far, last; uniform float seed, vignette, fade, hold, bloom, aspect; uniform vec4 iris, wipe; uniform float kind; uniform vec3 cover, glow;
     float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
     void main(){
       vec3 c = texture2D(map, vUv).rgb + texture2D(near, vUv).rgb * 0.45 * bloom + texture2D(far, vUv).rgb * 0.5 * bloom;
       // Straight up to 0.9, then a soft shoulder: the app's white stays white
       vec3 over = max(c - 0.9, 0.0);
       c = min(c, vec3(0.9)) + 0.1 * (1.0 - exp(-over / 0.06));
       float d = length((vUv - 0.5) * vec2(1.25, 1.0));
       c *= 1.0 - vignette * smoothstep(0.35, 0.95, d);
       // A camera's iris over the picture: iris is its middle (x, y), how far open it is (z), and its turn (w). Outside is night
       if (iris.z < 2.0) {
         vec2 p = (vUv - iris.xy) * vec2(aspect, 1.0);
         float eighth = 0.78539816;
         float a = atan(p.y, p.x) + iris.w;
         float away = length(p) * cos(mod(a, eighth) - eighth * 0.5);
         float shut = smoothstep(iris.z - 0.002, iris.z + 0.002, away);
         float past = max(away - iris.z, 0.0);
         // Each blade runs on past the opening, a little lighter along its leading edge
         float along = fract((a + past * 1.5) / eighth);
         vec3 blade = mix(vec3(0.0065, 0.0032, 0.022), vec3(0.021, 0.0105, 0.062), along * along);
         blade += vec3(0.18, 0.09, 0.62) * smoothstep(0.985, 1.0, along) * exp(-past * 3.0);
         blade += vec3(0.42, 0.25, 1.3) * exp(-past * 46.0);
         c = mix(c, blade, shut);
       }
       // Other films change scene behind a cover: wipe is its middle (x, y), how much it hides (z), and whether it is on its
       // way out (w). kind 1 a circle, 2 a clock's hand, 3 a slanted panel
       if (kind > 0.5 && wipe.z > 0.0) {
         vec2 p = (vUv - wipe.xy) * vec2(aspect, 1.0);
         float at;
         if (kind < 1.5) at = 1.0 - length(p) / 2.0;
         else if (kind < 2.5) at = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
         else at = (vUv.x + (vUv.y - 0.5) * 0.3 + 0.15) / 1.3;
         float past = wipe.w > 0.5 ? at - (1.0 - wipe.z) : wipe.z - at;
         // A circle grows from its middle to hide the picture, then opens from the same middle on the next one
         if (kind < 1.5) past = wipe.w > 0.5 ? (1.0 - at) - (1.0 - wipe.z) : wipe.z - (1.0 - at);
         float scale = kind < 1.5 ? 2.0 : kind < 2.5 ? 6.2831853 * max(length(p), 0.02) : 1.3 * aspect;
         float inside = smoothstep(-0.0015, 0.0015, past * scale);
         // Fully shut, no seam where the hand started
         if (wipe.z > 0.995) { inside = 1.0; past = 1.0; }
         c = mix(c + glow * exp(min(past, 0.0) * scale * 9.0) * step(past, 0.0) * 0.5, cover + glow * exp(-max(past, 0.0) * scale * 14.0), inside);
       }
       // The film can end on a picture exactly as it is
       c = mix(c, texture2D(last, vUv).rgb, hold);
       c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
       // A little grain keeps the wide gradients from banding once compressed
       c += (hash(gl_FragCoord.xy) - 0.5) * 0.012 * (1.0 - hold);
       gl_FragColor = vec4(c * fade, 1.0); }`,
    {
      map: { value: sum.texture },
      near: { value: small[0].texture },
      far: { value: wide[0].texture },
      seed: { value: 0 },
      vignette: { value: 0 },
      fade: { value: 1 },
      last: { value: null },
      hold: { value: 0 },
      bloom: { value: 1 },
      aspect: { value: width / height },
      iris: { value: new THREE.Vector4(0.5, 0.5, 9, 0) },
      kind: { value: 0 },
      wipe: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
      cover: { value: new THREE.Color(0) },
      glow: { value: new THREE.Color(0) },
    }
  );
  const draw = (material, to) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  };
  return {
    finish,
    // each(i): moves the scene to pass i of n, then returns { scene, camera }
    render(n, each) {
      renderer.autoClear = true;
      renderer.setRenderTarget(sum);
      renderer.setClearColor(0, 1);
      renderer.clear();
      add.uniforms.weight.value = 1 / n;
      for (let i = 0; i < n; i++) {
        const view = each(i);
        renderer.autoClear = true;
        renderer.setRenderTarget(pass);
        renderer.render(view.scene, view.camera);
        renderer.autoClear = false;
        draw(add, sum);
      }
      renderer.autoClear = true;
      const gauss = (from, to, x, y, cut) => {
        blur.uniforms.map.value = from.texture;
        blur.uniforms.step_.value.set(x, y);
        blur.uniforms.cut.value = cut;
        draw(blur, to);
      };
      gauss(sum, small[1], 4 / width, 0, 1.02);
      gauss(small[1], small[0], 0, 4 / height, 0);
      gauss(small[0], wide[1], 14 / width, 0, 0);
      gauss(wide[1], wide[0], 0, 14 / height, 0);
      draw(finish, null);
    },
  };
}

// A low-discrepancy pair for pass i, so few passes still cover the pixel and the lens evenly
export const halton = (i, base) => {
  let f = 1;
  let r = 0;
  for (let n = i + 1; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
};
