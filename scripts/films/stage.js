// What every demo film shares: the room and its lights, the camera, giant keys, a pointer, the laptop and the phone, the
// change from day to night and back, and the ending ("Your turn.", then into the demo's own first screen).
// A film (scripts/films/<film>/scene.js) builds its props on this and says where they are at each moment.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {
  SYSTEM, accumulator, arc, backdrop, clamp, face, flat, halton, inOut, into, keys, lerp, line, linear, mix3, nightStudio, out,
  roundedBox, seg, slab, speak, spring, studio, texture,
} from './kit.js';

export const HIDDEN = 1e-4;
export const loadImage = src =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`No image at ${src}`));
    image.src = src;
  });
// Fills w x h with the picture, trimming what is over; `top` keeps its top edge
export const cover = (c, image, w, h, { x = 0, y = 0, top = false } = {}) => {
  const k = Math.max(w / image.width, h / image.height);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.drawImage(image, x + (w - image.width * k) / 2, top ? y : y + (h - image.height * k) / 2, image.width * k, image.height * k);
  c.restore();
};

// look: { ink, accent, day, edge, warm, cool, dark, deep (backdrop), strips: { left, right } (night reflections), key, metal }
// blinks: [{ at, night, spot, cover, glow }] the change of scene; wipe: 'circle' | 'clock' | 'panel'
// hits: [[time, force]] shakes; drums: [[from, to]] where the kick plays; end: when the laptop rises (the film runs 4.2 s on), saying `invite`
export async function createStage({ canvas, width, height, passes = 12 }, { look, blinks, wipe, hits, drums, end, still, invite = 'Your turn.' }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  for (const weight of [500, 600, 700, 800]) {
    const font = new FontFace('Montserrat', `url(/node_modules/@fontsource/montserrat/files/montserrat-latin-${weight}-normal.woff2)`, { weight: `${weight}` });
    document.fonts.add(await font.load());
  }

  const scene = new THREE.Scene();
  const daylight = studio(renderer);
  const moonlight = nightStudio(renderer, look.strips);
  const back = backdrop(look);
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 60);
  const sun = new THREE.DirectionalLight('#fff6ee', 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 22 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  const lamp = new THREE.PointLight('#ffffff', 0, 0, 1.6);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.ShadowMaterial({ opacity: 0.075, color: look.ink, depthWrite: false }));
  wall.receiveShadow = true;
  wall.position.z = -1.5;
  wall.renderOrder = -999;
  scene.add(back, sun, sun.target, lamp, wall);

  const add = (object, parent = scene) => {
    parent.add(object);
    return object;
  };
  const solid = (geometry, material, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };
  const plastic = (color, extra) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.75, ...extra });
  const white = plastic('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.16 });
  const place = (object, at, rotation = [0, 0, 0], scale = 1) => {
    object.position.set(...at);
    object.rotation.set(...rotation);
    object.scale.setScalar(Math.max(HIDDEN, scale));
    object.visible = scale > 0.002;
  };

  // A solid slab w x h with a picture on its front: draw(c, w, h) in pixels, `px` to the unit. .face is the picture's mesh,
  // .redraw(draw) paints it again
  function panel(w, h, draw, { depth = 0.07, radius = 0.09, px = 420, body = white, border = 0, parent = scene } = {}) {
    const group = add(new THREE.Group(), parent);
    group.body = add(solid(slab(w, h, depth, radius), body), group);
    const map = texture(Math.round((w - border * 2) * px), Math.round((h - border * 2) * px), draw);
    group.face = add(new THREE.Mesh(face(w - border * 2, h - border * 2, Math.max(0.01, radius - border)), flat(map)), group);
    group.face.position.z = depth / 2 + 0.004;
    group.redraw = again => {
      const c = map.image.getContext('2d');
      c.clearRect(0, 0, map.image.width, map.image.height);
      again(c, map.image.width, map.image.height);
      map.needsUpdate = true;
    };
    return group;
  }

  // ---- Pointer -----------------------------------------------------------------------------------------------------------
  const arrow = new THREE.Shape([[0, 0], [0, -1.62], [0.37, -1.28], [0.62, -1.86], [0.87, -1.75], [0.63, -1.18], [1.13, -1.16]].map(p => new THREE.Vector2(...p)));
  const pointer = add(new THREE.Group());
  const arrowSolid = (depth, size) => new THREE.ExtrudeGeometry(arrow, { depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: size, bevelSegments: 3 });
  const arrowEdge = new THREE.MeshBasicMaterial({ toneMapped: false });
  const arrowFill = new THREE.MeshBasicMaterial({ toneMapped: false });
  add(solid(arrowSolid(0.08, 0.1), arrowEdge), pointer);
  add(solid(arrowSolid(0.08, 0.01), arrowFill), pointer).position.z = 0.09;
  // The pointer's tip at `at`; it is there only on frames that call this
  const hold = (at, scale = 0.46, lean = 0) => place(pointer, at, [-0.1, 0.1, 0.14 + lean], scale);

  // ---- Keys --------------------------------------------------------------------------------------------------------------
  // makeKey('⌘', 'command'), or a wide key with only a word: makeKey('', 'return', { wide: 2 })
  function makeKey(symbol, name, { wide = 1, color = look.key ?? '#1d1548', glow = look.accent } = {}) {
    const group = add(new THREE.Group());
    const cap = add(new THREE.Group(), group);
    add(solid(roundedBox(1.05 * wide, 1.05, 0.34, 0.12), plastic(color, { roughness: 0.36, clearcoat: 0.8 })), cap);
    const map = texture(512 * wide, 512, (c, w) => {
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `500 ${name ? 250 : 300}px ${SYSTEM}`;
      c.fillText(symbol, w / 2, name ? 205 : 262);
      c.font = `600 ${symbol ? 66 : 110}px ${SYSTEM}`;
      c.fillText(name, w / 2, symbol ? 405 : 262);
    });
    const legend = add(new THREE.Mesh(new THREE.PlaneGeometry(0.98 * wide, 0.98), flat(map)), cap);
    legend.position.z = 0.173;
    const tray = add(solid(slab(1.05 * wide + 0.25, 1.3, 0.14, 0.2, 0.03), plastic(new THREE.Color(color).multiplyScalar(0.45), { roughness: 0.35, emissive: new THREE.Color(glow), emissiveIntensity: 0 })), group);
    tray.position.z = -0.2;
    group.press = k => {
      cap.position.z = -0.13 * k;
      tray.material.emissiveIntensity = 2.6 * k;
      legend.material.color.setScalar(1 + 0.9 * k);
    };
    return group;
  }
  // A key: thrown down from the lens, struck on `at`, then held in its corner until `until`
  function strike(key, t, at, until, { from = [-0.6, -3.4, 6], big = [0, -0.3, 2.5], corner = [-2.5, -0.98, 0.5], small = 0.75, size: grown = 1.35 } = {}) {
    const come = seg(t, at - 0.5, 0.42, out);
    const drop = seg(t, at - 0.09, 0.09, into);
    const rest = seg(t, at + 0.19, 0.38);
    const go = seg(t, until, 0.25, into);
    const p = mix3(mix3(from, [big[0], big[1] + 0.35 * (1 - drop), big[2] + 0.3 * (1 - drop)], come), corner, rest);
    place(key, [p[0], p[1] - go * 2, p[2]], [lerp(-0.95, -0.5, rest) + (1 - come) * 1.3, lerp(0.12, 0.42, rest), lerp(-0.16, 0.06, rest) + (1 - come) * 0.7], t < at - 0.5 || go === 1 ? 0 : lerp(grown, small, rest));
    key.press(seg(t, at - 0.03, 0.05, out) * (1 - seg(t, until - 0.12, 0.1)));
  }

  // ---- Words: { id: [text, { size, centred, weight }] } -> { id: group } for speak() -------------------------------------
  const words = lines => Object.fromEntries(Object.entries(lines).map(([id, [text, options]]) => [id, add(line(text, options))]));

  // ---- Rings a landing sends out: shock(t, at, spot, color, wide, rotation), any number a frame ------------------------------
  const rings = [];
  let used = 0;
  function shock(t, at, spot, color = look.accent, wide = 3, rotation = [0, 0, 0]) {
    const k = clamp((t - at) / 0.6);
    if (k <= 0 || k >= 1) return;
    const mesh = (rings[used] ??= add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 12, 160), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }))));
    used += 1;
    mesh.material.color.set(color).multiplyScalar(nightAt(t) ? 2.4 : 1);
    mesh.material.opacity = (1 - k) ** 2 * 0.85;
    place(mesh, spot, rotation, lerp(0.2, wide, out(k)));
  }

  // ---- Laptop and phone ----------------------------------------------------------------------------------------------------
  const draco = new DRACOLoader().setDecoderPath('/node_modules/three/examples/jsm/libs/draco/gltf/');
  const load = src => new GLTFLoader().setDRACOLoader(draco).loadAsync(src);
  // The screen's own light is off: what is drawn on it is what is seen
  const screenOf = (w, h) => {
    const canvas_ = document.createElement('canvas');
    [canvas_.width, canvas_.height] = [w, h];
    const map = new THREE.CanvasTexture(canvas_);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 16;
    return { canvas: canvas_, map, context: canvas_.getContext('2d') };
  };
  const partsOf = (model, metal) => {
    const parts = {};
    model.traverse(node => {
      parts[node.name] = node;
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      if (node.material.isMeshStandardMaterial) node.material.envMapIntensity = 0.9;
      if (metal && ['Aluminium', 'Titanium', 'TitaniumBack'].includes(node.material.name)) {
        node.material.color.set(metal);
        node.material.metalness = 0.6;
        node.material.roughness = 0.36;
        node.material.envMapIntensity = 0.55;
      }
    });
    return parts;
  };
  const { scene: mac } = await load('/app/assets/macbook-pro-16.glb');
  const laptop = add(new THREE.Group());
  laptop.add(mac);
  laptop.visible = false;
  const macParts = partsOf(mac, look.metal ?? '#a9a2ca');
  for (const name of ['MenuBar', 'MenuGlyphs', 'MenuGlyphsDim', 'Notch', 'Camera']) if (macParts[name]) macParts[name].visible = false;
  macParts.Screen.geometry.computeBoundingBox();
  const lit = macParts.Screen.geometry.boundingBox;
  const lcd = { w: lit.max.x - lit.min.x };
  lcd.h = lcd.w / 1.6;
  lcd.y = lit.min.y + lcd.h / 2;
  const macScreen = screenOf(2560, 1600);
  const lcdMesh = new THREE.Mesh(face(lcd.w, lcd.h, 0.03), flat(macScreen.map, { transparent: false, depthWrite: true }));
  lcdMesh.position.set(0, lcd.y, lit.max.z + 0.004);
  macParts.Frame.add(lcdMesh);
  // The demo's own first screen, as the visitor will find it. A picture narrower than 16:10 (Casa's and the pipeline's
  // laptops) stands in the middle, its edges drawn out to the sides, which the player trims off
  const picture = await loadImage(still);
  if (picture.width / picture.height < 1.59) {
    const w = (1600 * picture.width) / picture.height;
    macScreen.context.drawImage(picture, 0, 0, 2, picture.height, 0, 0, 1280, 1600);
    macScreen.context.drawImage(picture, picture.width - 2, 0, 2, picture.height, 1280, 0, 1280, 1600);
    macScreen.context.drawImage(picture, (2560 - w) / 2, 0, w, 1600);
  } else cover(macScreen.context, picture, 2560, 1600, { top: true });

  // await makePhone(): { group, draw(paint(c, w, h)) } with its screen at 920 x 2000, status bar and all. 4.2 units tall
  async function makePhone(metal = look.metal ?? '#a9a2ca') {
    const { scene: model } = await load('/app/assets/iphone-pro-max.glb');
    const group = add(new THREE.Group());
    group.add(model.clone());
    const parts = partsOf(group, metal);
    for (const name of ['Screen', 'StatusTint', 'Island', 'IslandCamera', 'IslandGlint', 'StatusGlyphs', 'StatusGlyphsDim']) if (parts[name]) parts[name].visible = false;
    const screen = screenOf(920, 2000);
    const glass = add(new THREE.Mesh(face(1.8899, 4.1064, 0.27), flat(screen.map, { transparent: true, depthWrite: true })), group);
    glass.position.z = 0.1165;
    const draw = paint => {
      screen.context.clearRect(0, 0, 920, 2000);
      paint(screen.context, 920, 2000);
      screen.map.needsUpdate = true;
    };
    return { group, draw, glass };
  }

  // ---- Direction --------------------------------------------------------------------------------------------------------------
  const nightAt = t => blinks.reduce((now, blink) => (t >= blink.at ? blink.night : now), look.startsAtNight ? 1 : 0);
  const settle = (t, at, speed = 7) => (t > at ? Math.exp(-(t - at) * speed) : 0);
  // The kick drum, felt: each beat of the parts that have one
  const thump = t => (drums.some(([a, b]) => t >= a && t < b) ? Math.exp(-((t * 2) % 1) * 3.6) : 0);
  const glide = (from, to, t, at, takes, lift = [0, 0.3, 0.8], ease = inOut) => arc(from, to, seg(t, at, takes, ease), lift);
  const MAC = 1.14;
  const turn = add(line(invite, { size: 0.74, centred: true }));
  const accumulate = accumulator(renderer, width, height);
  const finish = accumulate.finish.uniforms;
  const room = back.material.uniforms;

  // Lights what is around `at` in `color` (at night only)
  const lightFrom = (at, color, power = 1) => {
    lamp.color.set(color);
    lamp.position.set(at[0] * 0.85, at[1] + 0.25, at[2] + 1.9);
    lamp.intensity = room.night.value * 8 * power;
    room.tint.value.set(color);
    room.pool.value.set(0.5 + at[0] / 7.4, 0.5 + at[1] / 4.6, 0.55);
    room.power.value = 0.5 * power;
  };

  function ending(t, shot) {
    laptop.visible = t > end;
    const lid = seg(t, end + 0.45, 0.6);
    const square = seg(t, end + 1.1, 0.8);
    if (laptop.visible) {
      const rise = seg(t, end, 0.7, out);
      place(laptop, [0, lerp(lerp(-4.4, -0.32, rise), -0.86, lid), 0], [lerp(lerp(1.0, 0.16, lid), 0, square), lerp(lerp(0.8, 0.5, rise) - (t - end - 0.7) * 0.3, 0, square), 0], MAC);
      macParts.Frame.rotation.x = lerp(Math.PI / 2 - 0.02, lerp(-0.2, 0, square), lid) - 0.1 * Math.sin((t - end - 1.05) * 14) * settle(t, end + 1.05);
    }
    speak(turn, t, end + 0.9, end + 2.2, [0, 1.62, 0.2], { color: nightAt(t) ? '#ffffff' : look.accent, step: 0.024 });
    if (t < end) return shot;
    const close = keys(t, [[end + 0.7, [0, 0.35, 9.4, 0, 0.05, 0, 0.03]], [end + 1.4, [0, 0.9, 9.3, 0, 0.35, 0, 0.03]], [end + 2.1, [0, 0.5, 8.7, 0, 0.42, 0, 0.02]]]);
    const from = shot.map((v, i) => lerp(v, close[i], seg(t, end, 0.7)));
    if (t < end + 1.9) return from;
    laptop.updateMatrixWorld(true);
    const middle = lcdMesh.getWorldPosition(new THREE.Vector3());
    const fit = (lcd.h * MAC) / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const full = [middle.x, middle.y, middle.z + fit, middle.x, middle.y, middle.z, 0];
    return from.map((v, i) => lerp(v, full[i], seg(t, end + 2.1, 1.0)));
  }

  const KINDS = { circle: 1, clock: 2, panel: 3 };
  const SHUTS = 0.2;
  const OPENS = 0.4;
  finish.kind.value = KINDS[wipe];
  function wiped(t) {
    for (const { at, spot = [0, 0, 0], cover: hide = '#000000', glow = look.accent } of blinks) {
      const since = t - at;
      if (since <= -SHUTS || since >= OPENS) continue;
      const point = new THREE.Vector3(...spot).project(camera);
      finish.cover.value.set(hide);
      finish.glow.value.set(glow);
      finish.wipe.value.set(point.x / 2 + 0.5, point.y / 2 + 0.5, since < 0 ? into((since + SHUTS) / SHUTS) : 1 - out(since / OPENS), since < 0 ? 0 : 1);
      return;
    }
    finish.wipe.value.set(0.5, 0.5, 0, 0);
  }

  // direct(t) puts everything in its place for time t and returns the camera: [x, y, z, looking at x, y, z (its focus), lens].
  // It must depend on t alone. prepare(t) repaints textures, once a frame
  function film({ direct, prepare = () => {} }) {
    const SHUTTER = 0.5;
    const pose = t => {
      const night = nightAt(t);
      scene.environment = night ? moonlight : daylight;
      sun.intensity = night ? 0.22 : 1.7;
      wall.visible = !night;
      arrowEdge.color.set(night ? '#1a1046' : '#ffffff');
      arrowFill.color.set(night ? '#ffffff' : '#0e0826');
      finish.bloom.value = night ? 1.25 : 0.12;
      finish.last.value = macScreen.map;
      finish.hold.value = seg(t, end + 3.1, 0.1, linear);
      room.night.value = night;
      room.time.value = t;
      lamp.intensity = 0;
      place(pointer, [0, 0, 0], [0, 0, 0], 0);
      used = 0;
      const shot = [...direct(t)];
      for (let i = used; i < rings.length; i++) rings[i].visible = false;
      if (t < end + 1.9) {
        // It feels each hit, and every beat a little
        shot[2] -= thump(t) * 0.13;
        for (const [at, force] of hits) {
          const k = settle(t, at) * force;
          shot[0] += Math.sin((t - at) * 61) * k * 0.05;
          shot[1] += Math.sin((t - at) * 47 + 1) * k * 0.07;
          shot[2] -= k * 0.22;
        }
      }
      return ending(t, shot);
    };
    const aim = ([x, y, z, lx, ly, lz]) => {
      camera.up.set(0, 1, 0);
      camera.position.set(x, y, z);
      camera.lookAt(lx, ly, lz);
    };
    return {
      duration: end + 4.2,
      renderer,
      async draw(t, fps = 30, count = passes) {
        await prepare(t);
        finish.seed.value = (t * 71.3) % 50;
        camera.clearViewOffset();
        aim(pose(t));
        camera.updateMatrixWorld(true);
        wiped(t);
        accumulate.render(count, i => {
          const shot = pose(Math.max(0, t + ((i + 0.5) / count - 0.5) * (SHUTTER / fps)));
          const angle = halton(i, 3) * Math.PI * 2;
          const radius = Math.sqrt(halton(i, 5)) * shot[6];
          aim(shot);
          camera.translateX(Math.cos(angle) * radius);
          camera.translateY(Math.sin(angle) * radius);
          camera.lookAt(shot[3], shot[4], shot[5]);
          camera.setViewOffset(width, height, halton(i, 2) - 0.5, halton(i, 3) - 0.5, width, height);
          sun.position.set(-2.6 + (halton(i, 2) - 0.5) * 2, 5.2 + (halton(i, 3) - 0.5) * 2, 7.5);
          return { scene, camera };
        });
      },
    };
  }

  return {
    THREE, scene, camera, sun, lamp, wall, room, finish, add, solid, plastic, white, place, panel, hold, makeKey, strike, words, shock, laptop, macParts, makePhone,
    nightAt, settle, thump, glide, lightFrom, film, spring,
  };
}
