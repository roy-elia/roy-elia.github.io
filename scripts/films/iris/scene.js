// The Iris demo film, in three.js. Every frame is a pure function of its time, so any frame can be drawn alone.
// The wheel's petals, items and symbols come from the site's Iris demo (app/demos/iris), which takes them from
// the real app; the Finder window, Metadata window and laptop screen are frames of the real app's recording.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OUTER, WELL, itemsFor, labelPoint, pages, petalPath } from '/app/demos/iris/wheel-data.js';
import {
  SYSTEM, accumulator, arc, backdrop, clamp, clean, face, flat, halton, imageTexture, inOut, into, keys, lerp, line,
  linear, mix3, nightStudio, out, pill, roundedBox, roundedShape, seg, shards, slab, speak, spring, studio, texture,
} from '../kit.js';

export const DURATION = 29.5;
// 120 beats a minute: everything lands on a half second. A held key closes the world down to night, like a camera's iris;
// letting go opens it again on the result (cues.json has the sound's side of it).
// The scene keeps its own clock, which runs slower while the four kinds of file go by: one every beat and a half
const story = t => (t < 7.5 ? t : t < 10.5 ? 7.5 + ((t - 7.5) * 2) / 3 : t - 1);

const INK = '#22184a';
const VIOLET = '#7559e3';
const HIDDEN = 1e-4;

const loadImage = src =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`No image at ${src}`));
    image.src = src;
  });

export async function createFilm({ canvas, width, height, passes = 12 }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const media = '/media-src/films/iris/';
  const samples = '/public/media/iris-samples/';
  for (const weight of [500, 600, 700, 800]) {
    const font = new FontFace('Montserrat', `url(/node_modules/@fontsource/montserrat/files/montserrat-latin-${weight}-normal.woff2)`, { weight: `${weight}` });
    document.fonts.add(await font.load());
  }
  const [before, after, aurora, lisbon, sunset, desk, still] = await Promise.all(
    [`${media}full-a.png`, `${media}full-b.png`, `${samples}aurora.png`, `${samples}lisbon-trip.jpg`,
      `${media}sunset.jpg`, `${media}screen/0150.jpg`, '/app/assets/demo-iris-screen-full.jpg'].map(loadImage)
  );
  // The demo's own symbols, read from its source so they never drift apart
  const icons = await (await fetch('/app/demos/iris/iris-icons.jsx')).text();
  const SYMBOLS = new Function(`return {${icons.split('const SYMBOLS = {')[1].split('\n};')[0]}}`)();

  const scene = new THREE.Scene();
  const daylight = studio(renderer);
  const moonlight = nightStudio(renderer);
  scene.environment = daylight;
  const back = backdrop();
  scene.add(back);
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 60);
  const sun = new THREE.DirectionalLight('#fff6ee', 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 22 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  // The file being held lights the night around it
  const lamp = new THREE.PointLight('#ffffff', 0, 0, 1.6);
  scene.add(sun, sun.target, lamp);
  // The wall itself is the backdrop; this only catches the shadows that fall on it
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.ShadowMaterial({ opacity: 0.075, color: '#2a1a66', depthWrite: false }));
  wall.receiveShadow = true;
  wall.position.z = -1.5;
  wall.renderOrder = -999;
  scene.add(wall);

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
  const place = (object, at, rotation = [0, 0, 0], scale = 1) => {
    object.position.set(...at);
    object.rotation.set(...rotation);
    object.scale.setScalar(Math.max(HIDDEN, scale));
    object.visible = scale > 0.002;
  };

  // ---- File cards -------------------------------------------------------------------------------------------------
  const CARD = { w: 1.2, h: 0.84, d: 0.075 };
  const white = plastic('#ffffff', { emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.16 });
  const cardBody = slab(CARD.w, CARD.h, CARD.d, 0.1);
  const cardFace = face(CARD.w - 0.07, CARD.h - 0.07, 0.07);
  const cover = (c, image, w, h) => {
    const k = Math.max(w / image.width, h / image.height);
    c.drawImage(image, (w - image.width * k) / 2, (h - image.height * k) / 2, image.width * k, image.height * k);
  };
  const play = (c, w, h, image) => {
    cover(c, image, w, h);
    c.fillStyle = 'rgb(255 255 255 / 0.92)';
    c.beginPath();
    c.arc(w / 2, h / 2, h * 0.17, 0, 7);
    c.fill();
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(w / 2 - h * 0.05, h / 2 - h * 0.08);
    c.lineTo(w / 2 + h * 0.09, h / 2);
    c.lineTo(w / 2 - h * 0.05, h / 2 + h * 0.08);
    c.fill();
  };
  const ART = {
    aurora: (c, w, h) => cover(c, aurora, w, h),
    lisbon: (c, w, h) => cover(c, lisbon, w, h),
    sunset: (c, w, h) => play(c, w, h, sunset),
    // A real screen recording of Iris: the file the Tools part shrinks
    recording: (c, w, h) => play(c, w, h, desk),
    audio: (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#efeafd');
      g.addColorStop(1, '#ddd4fb');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = VIOLET;
      for (let i = 0; i < 25; i++) {
        const a = Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37 + 0.4)) * 0.5 + 0.07;
        pill(c, w * (0.1 + i * 0.0325), h * (0.44 - a / 2), w * 0.016, h * a);
        c.fill();
      }
    },
    document: (c, w, h) => {
      c.fillStyle = '#fbfbfe';
      c.fillRect(0, 0, w, h);
      c.fillStyle = INK;
      pill(c, w * 0.12, h * 0.16, w * 0.4, h * 0.07);
      c.fill();
      c.fillStyle = '#c9c5dc';
      [0.76, 0.7, 0.74, 0.5].forEach((n, i) => {
        pill(c, w * 0.12, h * (0.32 + i * 0.11), w * n, h * 0.045);
        c.fill();
      });
    },
    zip: (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#b7a1fc');
      g.addColorStop(1, '#8567ee');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgb(255 255 255 / 0.95)';
      for (let i = 0; i < 9; i++) {
        pill(c, w / 2 + (i % 2 ? 2 : -w * 0.045), h * i * 0.064, w * 0.043, h * 0.045, 4);
        c.fill();
      }
      pill(c, w / 2 - w * 0.05, h * 0.59, w * 0.1, h * 0.2, 14);
      c.fill();
    },
  };
  const namePlate = text => {
    const px = 60;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `600 ${px}px ${SYSTEM}`;
    const w = Math.ceil(probe.measureText(text).width + px * 1.1);
    const h = Math.round(px * 1.6);
    const map = texture(w, h, c => {
      c.fillStyle = 'rgb(255 255 255 / 0.94)';
      pill(c, 0, 0, w, h, h * 0.36);
      c.fill();
      c.font = `600 ${px}px ${SYSTEM}`;
      c.fillStyle = INK;
      c.textBaseline = 'middle';
      c.fillText(text, px * 0.55, h * 0.53);
    });
    // Cut out, not blended: glass in front of a name still shows it
    const scale = 0.135 / px;
    return add(new THREE.Mesh(new THREE.PlaneGeometry(w * scale, h * scale), flat(map, { transparent: false, alphaTest: 0.5, depthWrite: true })));
  };
  // name: under the card. badge: its format, on the card
  function makeCard(art, name, badge) {
    const group = add(new THREE.Group());
    const body = add(solid(cardBody, white), group);
    const map = texture(920, 640, (c, w, h) => {
      ART[art](c, w, h);
      if (!badge) return;
      c.font = `800 92px ${SYSTEM}`;
      const tw = c.measureText(badge).width;
      c.fillStyle = 'rgb(20 12 52 / 0.86)';
      pill(c, 34, h - 166, tw + 72, 132, 40);
      c.fill();
      c.fillStyle = '#fff';
      c.textBaseline = 'middle';
      c.fillText(badge, 70, h - 98);
    });
    const front = add(
      solid(cardFace, new THREE.MeshPhysicalMaterial({ map, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 0.5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28 }), { cast: false }),
      group
    );
    front.position.z = CARD.d / 2 + 0.002;
    const rear = add(solid(cardFace, front.material, { cast: false }), group);
    rear.rotation.y = Math.PI;
    rear.position.z = -CARD.d / 2 - 0.002;
    const plates = [name].flat().filter(Boolean).map(text => {
      const plate = namePlate(text);
      group.add(plate);
      plate.position.set(0, -CARD.h / 2 - 0.17, CARD.d / 2 + 0.01);
      return plate;
    });
    group.userData = { body, front, rear, plates };
    // Which name shows, when a card has several
    group.named = index => plates.forEach((plate, i) => (plate.visible = i === index));
    if (plates.length > 1) group.named(0);
    return group;
  }

  // ---- The wheel --------------------------------------------------------------------------------------------------
  const PT = 0.01; // one design point of the app's wheel
  const svg = new SVGLoader();
  const petalSolid = (index, count, widen = 0, swell = 0) => {
    const d = petalPath(index, count, { outer: OUTER + swell, widen });
    const [shape] = SVGLoader.createShapes(svg.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0]);
    const g = new THREE.ExtrudeGeometry(clean(shape, 14), { depth: 6, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.4, bevelOffset: -1.4, bevelSegments: 4, curveSegments: 14 });
    // SVG's y points down: turn the solid about x, which keeps its faces outward
    g.rotateX(Math.PI);
    g.scale(PT, PT, PT);
    const at = labelPoint(index, count);
    g.translate(-at.x * PT, at.y * PT, 0.04);
    return g;
  };
  const cold = new THREE.Color('#4a3aa6');
  const hot = new THREE.Color('#7f5cff');
  const shade = new THREE.Color('#1b1445'); // petals beside the lit one
  function makeFace(items) {
    const group = new THREE.Group();
    const count = items.length;
    const longest = Math.max(...items.map(item => item.title.length));
    const petals = items.map((item, i) => {
      const at = labelPoint(i, count);
      const pivot = add(new THREE.Group(), group);
      const home = [at.x * PT, -at.y * PT, 0];
      pivot.position.set(...home);
      const material = plastic(cold.clone(), { roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1, emissive: new THREE.Color('#6a3dff'), emissiveIntensity: 0 });
      add(solid(petalSolid(i, count), material), pivot);
      const map = texture(480, 300, (c, w, h) => {
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#ffffff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const size = Math.min(item.icon ? 62 : 74, (w * 0.96) / (longest * 0.66));
        c.font = `800 ${size}px ${SYSTEM}`;
        c.globalAlpha = item.disabled ? 0.35 : 1;
        if (item.icon && SYMBOLS[item.icon]) {
          c.save();
          c.translate(w / 2 - 66, 22);
          c.scale(5.5, 5.5);
          c.lineWidth = 2;
          c.lineCap = 'round';
          c.lineJoin = 'round';
          c.stroke(new Path2D(SYMBOLS[item.icon]));
          c.restore();
          c.fillText(item.title.toUpperCase(), w / 2, 222);
        } else c.fillText(item.title.toUpperCase(), w / 2, h / 2);
      });
      const text = add(new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.3875), flat(map)), pivot);
      text.position.z = 0.062;
      return { pivot, material, home, angle: at.angle, title: item.title };
    });
    return { group, petals, count };
  }
  const wheel = add(new THREE.Group());
  const disc = add(solid(new THREE.CylinderGeometry(1.26, 1.26, 0.07, 128), plastic('#130c36', { roughness: 0.3, clearcoat: 1 }), { receive: false }), wheel);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = -0.075;
  const lipGlow = plastic('#4a35b8', { roughness: 0.12, clearcoat: 1, emissive: new THREE.Color('#6a3dff'), emissiveIntensity: 0.25 });
  add(solid(new THREE.TorusGeometry(1.27, 0.02, 24, 160), lipGlow), wheel).position.z = -0.06;
  add(solid(new THREE.TorusGeometry((WELL / 2) * PT - 0.03, 0.03, 28, 120), lipGlow), wheel);
  // The Tools and Actions pages as the recording of the real app shows them, eight petals each
  const recorded = (items, titles) => titles.map(title => items.find(item => item.title === title));
  const FACES = {
    image: makeFace(pages(itemsFor('convert', 'image'))[0]),
    video: makeFace(pages(itemsFor('convert', 'video'))[0]),
    audio: makeFace(pages(itemsFor('convert', 'audio'))[0]),
    document: makeFace(pages(itemsFor('convert', 'document'))[0]),
    videoTools: makeFace(recorded(itemsFor('tools', 'video'), ['Compress', 'Trim', 'Split', 'Join', 'Speed', 'Crop', 'Subtitles', 'Metadata'])),
    imageTools: makeFace(recorded(itemsFor('tools', 'image'), ['Compress', 'Metadata', 'Annotate', 'Redact', 'Crop', 'Add BG', 'Resize', 'Adjust'])),
    actions: makeFace(recorded(itemsFor('actions', 'other', 7), ['AirDrop', 'Share', 'Float', 'Copy', 'Move', 'Copy Path', 'Zip', 'Terminal'])),
  };
  for (const { group } of Object.values(FACES)) wheel.add(group);
  // The faces in the order they show, each from its time
  const RANGE = [7.5, 8, 8.5, 9];
  const FACE_TIMES = [[0, 'image'], [RANGE[1] - 0.12, 'video'], [RANGE[2] - 0.12, 'audio'], [RANGE[3] - 0.12, 'document'], [10, 'videoTools'], [13, 'imageTools'], [17, 'actions']];
  const FLIP = 0.3;
  // Petals that light: face, title, from, to
  const LIT = [
    ['image', 'WebP', 4, 4.9],
    ['image', 'WebP', 7.5, 7.9], ['video', 'GIF', 8.02, 8.4], ['audio', 'MP3', 8.52, 8.9], ['document', 'PDF', 9.02, 9.5],
    ['videoTools', 'Compress', 11.3, 12.6], ['imageTools', 'Metadata', 15.02, 15.6],
    ['actions', 'Zip', 19.5, 20.1],
  ];
  // A ripple of light round the wheel as it opens
  const RIPPLES = [3.1, 7.05, 10.95, 19.05];
  for (const [name, title] of LIT) {
    if (!FACES[name].petals.some(petal => petal.title === title)) throw new Error(`No ${title} petal on ${name}`);
  }
  const petalAt = (name, title) => FACES[name].petals.find(petal => petal.title === title);
  function updateWheel(t, bloomed = () => 1) {
    let current = 0;
    FACE_TIMES.forEach(([start], i) => {
      if (t >= start) current = i;
    });
    const since = t - FACE_TIMES[current][0];
    for (const [name, item] of Object.entries(FACES)) {
      const isNew = name === FACE_TIMES[current][1];
      const isOld = current > 0 && name === FACE_TIMES[current - 1][1] && since < FLIP;
      item.group.visible = isNew || isOld;
      if (!item.group.visible) continue;
      const lightOf = title => LIT.reduce((most, [face_, lit_, from, to]) => (face_ === name && lit_ === title ? Math.max(most, spring(t, from, 0.32, 0.7) * (1 - seg(t, to - 0.16, 0.16))) : most), 0);
      const brightest = clamp(Math.max(...item.petals.map(petal => lightOf(petal.title))));
      item.petals.forEach((petal, i) => {
        const late = (i / item.count) * FLIP * 0.45;
        const k = current === 0 ? 1 : clamp((since - late) / (FLIP * 0.55));
        // Old petals turn edge-on, then the new ones turn in
        const turn = isNew ? (1 - out(clamp(k * 2 - 1))) * -Math.PI / 2 : into(clamp(k * 2)) * (Math.PI / 2);
        petal.pivot.visible = isNew ? k > 0.5 || current === 0 : k < 0.5;
        const axis = petal.angle;
        const light = lightOf(petal.title);
        let ripple = 0;
        for (const start of RIPPLES) {
          const x = (t - start - i * 0.055) / 0.5;
          if (x > 0 && x < 1) ripple = Math.max(ripple, Math.sin(x * Math.PI) * 0.8);
        }
        const amount = clamp(Math.max(light, ripple));
        const push = light * 0.13;
        const b = bloomed(i);
        petal.pivot.position.set((petal.home[0] + Math.cos(axis) * push) * lerp(0.25, 1, b), (petal.home[1] - Math.sin(axis) * push) * lerp(0.25, 1, b), light * 0.2);
        // Turn about the petal's own tangent
        petal.pivot.quaternion.setFromAxisAngle(new THREE.Vector3(Math.sin(axis), Math.cos(axis), 0), turn);
        petal.pivot.scale.setScalar(Math.max(HIDDEN, b * (1 + light * 0.14)));
        petal.material.color.copy(cold).lerp(shade, clamp(brightest - light) * 0.8).lerp(hot, amount);
        petal.material.emissiveIntensity = amount * 0.85;
      });
    }
  }

  // ---- Iris's mark ----------------------------------------------------------------------------------------------
  const glyph = add(new THREE.Group());
  const jewel = plastic('#8b6cf3', { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 520], envMapIntensity: 1.25, emissive: new THREE.Color('#5a35d6'), emissiveIntensity: 0.35 });
  const glyphPetal = (() => {
    // AppGlyph.swift's petal, in its 1024 canvas
    const [b, l, w] = [102, 222, 64];
    const s = new THREE.Shape();
    s.moveTo(0, b);
    s.bezierCurveTo(w * 0.95, b + l * 0.3, w * 0.62, b + l * 0.95, 0, b + l);
    s.bezierCurveTo(-w * 0.62, b + l * 0.95, -w * 0.95, b + l * 0.3, 0, b);
    const g = new THREE.ExtrudeGeometry(s, { depth: 10, bevelEnabled: true, bevelThickness: 16, bevelSize: 12, bevelOffset: -12, bevelSegments: 8, curveSegments: 40 });
    g.scale(0.0036, 0.0036, 0.0036);
    return g;
  })();
  const glyphPetals = Array.from({ length: 12 }, (_, i) => {
    const spoke = add(new THREE.Group(), glyph);
    spoke.rotation.z = (-i * Math.PI) / 6;
    return add(solid(glyphPetal, jewel), spoke);
  });
  const ring = add(solid(new THREE.TorusGeometry(0.38, 0.09, 32, 120), jewel), glyph);
  const pupil = add(solid(new THREE.SphereGeometry(0.17, 48, 32), jewel), glyph);

  // ---- Windows from the recording ---------------------------------------------------------------------------------
  const WINDOW = { x: 19, y: 246, w: 1837, h: 870 };
  const PANEL = { w: 6.4, h: (6.4 * 870) / 1837 };
  const finder = add(new THREE.Group());
  add(solid(slab(PANEL.w, PANEL.h, 0.1, 0.1, 0.02), white), finder);
  const crop = [WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h];
  const finderBefore = imageTexture(before, crop);
  const finderAfter = imageTexture(after, crop);
  const screenFace = map => new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const finderFace = add(new THREE.Mesh(face(PANEL.w - 0.02, PANEL.h - 0.02, 0.09), screenFace(finderBefore)), finder);
  finderFace.position.z = 0.0515;
  // Shadows fall on the window through a clear layer: its picture keeps its own whites
  const finderShade = add(solid(face(PANEL.w - 0.02, PANEL.h - 0.02, 0.09), new THREE.ShadowMaterial({ opacity: 0.2, color: '#1c1050' }), { cast: false }), finder);
  finderShade.position.z = 0.053;
  // A point of the recording (its own pixels), on the window
  const onWindow = (x, y, z = 0.1) => [((x - WINDOW.x) / WINDOW.w - 0.5) * PANEL.w, (0.5 - (y - WINDOW.y) / WINDOW.h) * PANEL.h, z];
  // Marks the new file where it lands
  const mark = (() => {
    const shape = roundedShape(0.72, 0.74, 0.12);
    shape.holes.push(roundedShape(0.67, 0.69, 0.095));
    return add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false, curveSegments: 16 }), new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, toneMapped: false })), finder);
  })();
  // The Metadata window's own Strip All Metadata button, large enough that the click can't be missed
  const STRIP = { w: 0.78, h: 0.142 };
  const stripButton = add(new THREE.Group());
  add(solid(slab(STRIP.w, STRIP.h, 0.05, 0.04, 0.008), plastic('#fbfaff', { roughness: 0.4 })), stripButton);
  add(new THREE.Mesh(new THREE.PlaneGeometry(STRIP.w, STRIP.h), flat(texture(1560, 284, (c, w, h) => {
    c.fillStyle = INK;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 150px ${SYSTEM}`;
    c.fillText('Strip All Metadata', w / 2, h / 2 + 4);
  }))), stripButton).position.z = 0.04;

  // ---- Pointer, keys, words, chips ------------------------------------------------------------------------------------
  const arrow = new THREE.Shape([[0, 0], [0, -1.62], [0.37, -1.28], [0.62, -1.86], [0.87, -1.75], [0.63, -1.18], [1.13, -1.16]].map(p => new THREE.Vector2(...p)));
  const pointer = add(new THREE.Group());
  const arrowSolid = (depth, size) => new THREE.ExtrudeGeometry(arrow, { depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: size, bevelSegments: 3 });
  const arrowEdge = new THREE.MeshBasicMaterial({ toneMapped: false });
  const arrowFill = new THREE.MeshBasicMaterial({ toneMapped: false });
  add(solid(arrowSolid(0.08, 0.1), arrowEdge), pointer);
  add(solid(arrowSolid(0.08, 0.01), arrowFill), pointer).position.z = 0.09;
  pointer.renderOrder = 5;

  function makeKey(symbol, name) {
    const group = add(new THREE.Group());
    const cap = add(new THREE.Group(), group);
    add(solid(roundedBox(1.05, 1.05, 0.34, 0.12), plastic('#1d1548', { roughness: 0.36, clearcoat: 0.8 })), cap);
    const map = texture(512, 512, (c, w) => {
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `500 250px ${SYSTEM}`;
      c.fillText(symbol, w / 2, 205);
      c.font = `600 66px ${SYSTEM}`;
      c.fillText(name, w / 2, 405);
    });
    const legend = add(new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), flat(map)), cap);
    legend.position.z = 0.173;
    const tray = add(solid(slab(1.3, 1.3, 0.14, 0.2, 0.03), plastic('#0f0a2c', { roughness: 0.35, emissive: new THREE.Color(VIOLET), emissiveIntensity: 0 })), group);
    tray.position.z = -0.2;
    group.press = k => {
      cap.position.z = -0.13 * k;
      tray.material.emissiveIntensity = 2.6 * k;
      legend.material.color.setScalar(1 + 0.9 * k);
    };
    return group;
  }
  const keycaps = { shift: makeKey('⇧', 'shift'), command: makeKey('⌘', 'command'), control: makeKey('⌃', 'control') };
  function makeChip(icon, text) {
    const h = 132;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `600 58px ${SYSTEM}`;
    const w = Math.ceil(probe.measureText(text).width + 190);
    const map = texture(w, h, c => {
      c.strokeStyle = VIOLET;
      c.lineWidth = 2;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.save();
      c.translate(38, 27);
      c.scale(3.25, 3.25);
      c.stroke(new Path2D(icon));
      c.restore();
      c.font = `600 58px ${SYSTEM}`;
      c.fillStyle = INK;
      c.textBaseline = 'middle';
      c.fillText(text, 138, h * 0.53);
    });
    const scale = 0.0024;
    const group = add(new THREE.Group());
    add(solid(slab(w * scale, h * scale, 0.06, h * scale * 0.5 - 0.001, 0.015), white), group);
    add(new THREE.Mesh(new THREE.PlaneGeometry(w * scale, h * scale), flat(map)), group).position.z = 0.032;
    group.userData.width = w * scale;
    return group;
  }
  // What the sample photo really carries (exiftool public/media/iris-samples/lisbon-trip.jpg)
  const chips = [
    makeChip('M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 7.7a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z', '38.7139° N, 9.1394° W'),
    makeChip('M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2', 'iPhone 15 Pro'),
    makeChip(SYMBOLS.clock, '14 June 2025, 18:42'),
  ];
  const pin = add(new THREE.Group());
  const pinRed = plastic('#ff5b6e', { roughness: 0.15, clearcoat: 1 });
  add(solid(new THREE.LatheGeometry([[0, -0.62], [0.05, -0.5], [0.17, -0.27], [0.27, -0.08], [0.3, 0.08], [0.27, 0.2], [0.19, 0.3], [0.08, 0.345], [0, 0.35]].map(p => new THREE.Vector2(...p)), 64), pinRed), pin);
  const pinEye = add(solid(new THREE.SphereGeometry(0.13, 32, 24), white), pin);
  pinEye.position.set(0, 0.06, 0.2);

  // ---- Everything the film says ---------------------------------------------------------------------------------------
  const say = Object.fromEntries(
    Object.entries({
      wrong: ['Wrong', { size: 1.06 }], format: ['format?', { size: 1.06 }], drag: ['Drag it.', { size: 1.06 }],
      hold: ['Hold', { size: 0.72 }], shift: ['Shift.', { size: 0.72 }],
      webp: ['WebP. Done.', { size: 0.72, centred: true }],
      photos: ['Photos', { size: 0.6 }], videos: ['Videos', { size: 0.6 }], audio: ['Audio', { size: 0.6 }], documents: ['Docs', { size: 0.6 }],
      tooBig: ['Too big?', { size: 0.6 }],
      personal: ['Too personal?', { size: 0.6, centred: true }],
      gone: ['Location gone.', { size: 0.7, centred: true }],
      tooMany: ['Too many?', { size: 0.98, centred: true }],
      one: ['One', { size: 1.2 }], zip: ['zip.', { size: 1.2 }],
      iris: ['Iris', { size: 1.05, centred: true }],
      best: ['Best for fixing files', { size: 0.42, centred: true, weight: 700 }], before: ['before you send them.', { size: 0.42, centred: true, weight: 700 }],
      turn: ['Your turn.', { size: 0.74, centred: true }],
    }).map(([id, [text, options]]) => [id, add(line(text, options))])
  );

  // ---- What Compress saves -------------------------------------------------------------------------------------------
  // Real: a 38 s screen recording of Iris (70,637,889 bytes), through the app's own Compress at Medium (4,156,591 bytes)
  const SIZE = { from: 70.6, to: 4.2, at: 11.8, takes: 0.45 };
  const sizeCanvas = document.createElement('canvas');
  sizeCanvas.width = 1200;
  sizeCanvas.height = 420;
  const sizeMap = new THREE.CanvasTexture(sizeCanvas);
  sizeMap.colorSpace = THREE.SRGBColorSpace;
  sizeMap.anisotropy = 16;
  const size = add(new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.945), flat(sizeMap)));
  let shownSize = null;
  function writeSize(t) {
    const value = lerp(SIZE.from, SIZE.to, seg(t, SIZE.at, SIZE.takes, x => x * x)).toFixed(1);
    const done = t >= 12.5;
    if (shownSize === value + done) return;
    shownSize = value + done;
    const c = sizeCanvas.getContext('2d');
    c.clearRect(0, 0, 1200, 420);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.letterSpacing = '-8px';
    c.font = '800 250px Montserrat';
    c.fillStyle = done ? INK : '#ffffff';
    c.fillText(`${value} MB`, 600, 150);
    c.letterSpacing = '0px';
    if (done) {
      c.font = '600 74px Montserrat';
      c.fillStyle = '#5b5080';
      c.fillText(`was ${SIZE.from} MB`, 600, 350);
    }
    sizeMap.needsUpdate = true;
  }

  // ---- Files of the story --------------------------------------------------------------------------------------------
  const files = {
    aurora: makeCard('aurora', 'aurora.png', 'PNG'),
    webp: makeCard('aurora', 'aurora.webp', 'WEBP'),
    movie: makeCard('recording', ['Screen recording.mov', 'Screen recording compressed.mov']),
    photo: makeCard('lisbon', ['lisbon-trip.jpg', 'lisbon-trip no-metadata.jpg']),
    zip: makeCard('zip', 'Archive.zip'),
  };
  for (const card of [files.movie, files.photo])
    for (const plate of card.userData.plates) {
      plate.scale.setScalar(0.68);
      plate.position.y = -CARD.h / 2 - 0.13;
    }
  const LIGHT = { aurora: '#5b6bff', lisbon: '#2fc3a0', sunset: '#ff8a3c', audio: '#a98bff', document: '#6f86e8', recording: '#8fb0ff' };
  const turns = [
    { art: 'lisbon', from: makeCard('lisbon', null, 'JPG'), to: makeCard('lisbon', null, 'WEBP'), petal: petalAt('image', 'WebP') },
    { art: 'sunset', from: makeCard('sunset', null, 'MP4'), to: makeCard('sunset', null, 'GIF'), petal: petalAt('video', 'GIF') },
    { art: 'audio', from: makeCard('audio', null, 'WAV'), to: makeCard('audio', null, 'MP3'), petal: petalAt('audio', 'MP3') },
    { art: 'document', from: makeCard('document', null, 'DOCX'), to: makeCard('document', null, 'PDF'), petal: petalAt('document', 'PDF') },
  ].map((turn, i) => ({ ...turn, at: RANGE[i] }));
  const pack = [['aurora', 'aurora.png'], ['aurora', 'aurora.webp'], ['lisbon', 'lisbon-trip.jpg'], ['document', 'notes.docx'], ['document', 'notes.pdf'], ['sunset', 'sunset.mp4'], ['audio', 'voice-memo.wav']]
    .map(([art, name]) => makeCard(art, name));
  const plates = [0, 1].map(() => add(solid(slab(2.5, 1.9, 0.07, 0.2, 0.02), new THREE.MeshPhysicalMaterial({ color: '#8f6bff', roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1, emissive: new THREE.Color('#6a3dff'), emissiveIntensity: 0.55, depthWrite: false }), { cast: false, receive: false })));
  // The shock a key or a landing sends out, and what flies off
  const shocks = [3, 5.5, 7, 12.5, 14.5, 18, 20, 22].map(at => {
    const mesh = add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 12, 160), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })));
    return { mesh, at };
  });
  const AURORA = ['#2b2bd8', '#5b5bff', '#c65bd0', '#ff5f9e', '#7559e3'];
  const sparks = {
    webp: add(shards(90, AURORA, 11)),
    size: add(shards(110, ['#7559e3', '#a58cff', '#ff5f9e', '#5b8bff', '#ff9a3c'], 23)),
    tags: add(shards(150, ['#ff5b6e', '#ff5b6e', '#a58cff', '#7559e3', '#2fc3a0'], 37, 0.07)),
    zip: add(shards(120, ['#7559e3', '#5b6bff', '#ff8a3c', '#ff5f9e', '#2fc3a0'], 53)),
  };

  // ---- Laptop ---------------------------------------------------------------------------------------------------------
  const draco = new DRACOLoader().setDecoderPath('/node_modules/three/examples/jsm/libs/draco/gltf/');
  const { scene: mac } = await new GLTFLoader().setDRACOLoader(draco).loadAsync('/app/assets/macbook-pro-16.glb');
  const laptop = add(new THREE.Group());
  laptop.add(mac);
  const parts = {};
  mac.traverse(node => {
    parts[node.name] = node;
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (node.material.isMeshStandardMaterial) node.material.envMapIntensity = 0.9;
    if (node.material.name === 'Aluminium') {
      // Silver, not the site's space black: it stands on a pale stage here
      node.material.color.set('#a9a2ca');
      node.material.metalness = 0.6;
      node.material.roughness = 0.36;
      node.material.envMapIntensity = 0.55;
    }
  });
  for (const name of ['MenuBar', 'MenuGlyphs', 'MenuGlyphsDim']) if (parts[name]) parts[name].visible = false;
  parts.Screen.geometry.computeBoundingBox();
  const lit = parts.Screen.geometry.boundingBox;
  const lcd = { w: lit.max.x - lit.min.x, top: 0, bottom: lit.min.y };
  parts.Glass.geometry.computeBoundingBox();
  // The picture fills the glass's display area, menu bar strip included, at the screen's own 16:10
  lcd.h = lcd.w / 1.6;
  lcd.y = lcd.bottom + lcd.h / 2;
  const lcdCanvas = document.createElement('canvas');
  lcdCanvas.width = 2560;
  lcdCanvas.height = 1600;
  const lcdMap = new THREE.CanvasTexture(lcdCanvas);
  lcdMap.colorSpace = THREE.SRGBColorSpace;
  lcdMap.anisotropy = 16;
  const lcdMesh = new THREE.Mesh(face(lcd.w, lcd.h, 0.03), screenFace(lcdMap));
  lcdMesh.position.set(0, lcd.y, lit.max.z + 0.004);
  parts.Frame.add(lcdMesh);
  for (const name of ['Notch', 'Camera']) if (parts[name]) parts[name].visible = false;

  // The demo's own first screen, as the visitor will find it
  cover(lcdCanvas.getContext('2d'), still, 2560, 1600);
  async function prepare(t) {
    writeSize(t);
  }

  // ---- Direction --------------------------------------------------------------------------------------------------------
  // The iris shuts and opens again: on a key going down (after the beat), or on a file let go (ready for the beat)
  const BLINKS = [
    { at: 3, night: 1, spot: [0.2, 0.25, 0.6] },
    { at: 5, night: 0, spot: [0.35, -0.1, 0.4] },
    { at: 7, night: 1, spot: [1.2, -0.2, 1] },
    { at: 12.5, night: 0, spot: [1.2, 0.35, 0.4] },
    { at: 18, night: 1, spot: [0, 0, 1] },
    { at: 20, night: 0, spot: [-0.9, 0, 0.4] },
  ].map(blink => ({ ...blink, shut: blink.night ? blink.at + 0.17 : blink.at }));
  const nightAt = t => BLINKS.reduce((now, blink) => (t >= blink.shut ? blink.night : now), 0);
  function irisAt(t) {
    for (const { shut, night, spot } of BLINKS) {
      const since = t - shut;
      if (since > -0.17 && since < 0) return { open: 1.3 * (1 - into(clamp((since + 0.17) / 0.17))), spot, turn: since * 5 };
      if (since >= 0 && since < 0.42) return { open: 1.45 * out(clamp(since / (night ? 0.42 : 0.36))), spot, turn: since * 2.2 };
    }
    return { open: 9, spot: [0, 0, 0], turn: 0 };
  }
  // What the camera feels: [when, how hard]
  const HITS = [[1.24, 0.35], [3, 1], [5.5, 0.7], [7, 0.8], [10, 0.6], [10.5, 1.1], [12.25, 0.9], [12.5, 1.2], [14.5, 0.5], [16, 0.8], [18, 1], [20, 1.1], [22, 0.6]];
  const settle = (t, at) => (t > at ? Math.exp(-(t - at) * 7) : 0);
  const glide = (from, to, t, at, takes, lift = [0, 0.3, 0.8], ease = inOut) => arc(from, to, seg(t, at, takes, ease), lift);
  // The kick drum, felt: each beat of the parts that have one
  const DRUMS = [[0.5, 2.7], [5, 6.7], [7, 10.7], [13.5, 15.4], [17, 18.7], [21, 27.4]];
  let clock = 0;
  const thump = (t = clock) => (DRUMS.some(([a, b]) => t >= a && t < b) ? Math.exp(-((t * 2) % 1) * 3.6) : 0);
  // A key: thrown down from the lens, struck on `at`, then held in its corner
  function strike(key, t, at, until, { from, big, corner, small, size: grown = 1.35 }) {
    const come = seg(t, at - 0.5, 0.42, out);
    const drop = seg(t, at - 0.09, 0.09, into);
    const rest = seg(t, at + 0.19, 0.38);
    const go = seg(t, until, 0.25, into);
    const p = mix3(mix3(from, [big[0], big[1] + 0.35 * (1 - drop), big[2] + 0.3 * (1 - drop)], come), corner, rest);
    place(key, [p[0], p[1] - go * 2, p[2]], [lerp(-0.95, -0.5, rest) + (1 - come) * 1.3, lerp(0.12, 0.42, rest), lerp(-0.16, 0.06, rest) + (1 - come) * 0.7], t < at - 0.5 || go === 1 ? 0 : lerp(grown, small, rest));
    key.press(seg(t, at - 0.03, 0.05, out) * (1 - seg(t, until - 0.12, 0.1)));
  }
  const PALE = '#ffffff';
  const WHEELS = [
    { from: 3.17, to: 5, at: [1.5, 0, 0], size: 1.48, opens: 3.17 },
    { from: 7.17, to: 9.98, at: [1.55, 0, 0], size: 1.55, opens: 7.17 },
    { from: 10.9, to: 12.5, at: [1.95, 0.06, -1.5], size: 1.72, opens: 10.9 },
    { from: 14.72, to: 15.56, at: [0, 0.72, -1.5], size: 1.36, opens: 14.72, folds: 15.36 },
    { from: 18.94, to: 20, at: [0, 0, 0], size: 1.2, opens: 18.94 },
  ];
  const ICON = 0.38;
  const iconB = onWindow(902, 461, 0.12);
  const MAC = 1.14;

  function direct(t) {
    const night = nightAt(t);
    scene.environment = night ? moonlight : daylight;
    sun.intensity = night ? 0.22 : 1.7;
    wall.visible = !night;
    arrowEdge.color.set(night ? '#1a1046' : '#ffffff');
    arrowFill.color.set(night ? '#ffffff' : '#0e0826');
    accumulate.finish.uniforms.bloom.value = night ? 1.25 : 0.12;
    accumulate.finish.uniforms.last.value = lcdMap;
    accumulate.finish.uniforms.hold.value = seg(t, 27.4, 0.1, linear);
    const stage = back.material.uniforms;
    stage.night.value = night;
    stage.time.value = t;
    lamp.intensity = 0;
    const lightFrom = (at, color, power = 1) => {
      lamp.color.set(color);
      lamp.position.set(at[0] * 0.85, at[1] + 0.25, at[2] + 1.9);
      lamp.intensity = night * 8 * power;
      stage.tint.value.set(color);
      stage.pool.value.set(0.5 + at[0] / 7.4, 0.5 + at[1] / 4.6, 0.55);
      stage.power.value = 0.5 * power;
    };
    place(pointer, [0, 0, 0], [0, 0, 0], 0);
    const hold = (at, scale, lean = 0) => place(pointer, [at[0] + 0.12, at[1] - 0.06, at[2] + 0.22], [-0.1, 0.1, 0.14 + lean], scale);

    // ---- The wheel, wherever it is
    const now = WHEELS.find(w => t >= w.from && t < w.to);
    let fold = 0;
    if (now) {
      // The second one turns edge-on, and the Command key turns in behind it
      if (now.to === 9.98) fold = seg(t, 9.52, 0.24, into);
      const k = spring(t, now.opens, 0.4, 0.58);
      place(wheel, now.at, [-0.06, -0.1 + Math.sin(t * 1.3) * 0.05 + (fold * Math.PI) / 2, (1 - clamp(k)) * -1.1 + (t - now.opens) * 0.02], fold === 1 ? 0 : now.size * Math.max(0.001, 0.55 + 0.45 * k) * (now.folds ? 1 - seg(t, now.folds, 0.2, into) : 1));
      updateWheel(t, i => spring(t, now.opens + i * 0.032, 0.34, 0.56));
    } else place(wheel, [0, 0, 0], [0, 0, 0], 0);
    wheel.updateMatrixWorld(true);
    const petalPoint = petal => new THREE.Vector3(petal.home[0] * 1.02, petal.home[1] * 1.02, 0.25).applyMatrix4(wheel.matrixWorld).toArray();
    const hub = (z = 0.3) => new THREE.Vector3(0, 0, z).applyMatrix4(wheel.matrixWorld).toArray();

    // ---- 1. Wrong format?
    speak(say.wrong, t, -0.16, 1.2, [-3.15, 0.62, 0], { color: INK, away: [-1, 0] });
    speak(say.format, t, 0.2, 1.24, [-3.15, -0.52, 0], { color: VIOLET, away: [-1, 0] });
    speak(say.drag, t, 1.42, 2.24, [-2.92, 0.5, 0], { color: INK, away: [-1, 0] });
    const CENTRE = [0.2, 0.25, 0.6];
    if (t < 3.17) {
      const enter = seg(t, -0.16, 0.6, out);
      const snatch = seg(t, 1.24, 0.5);
      // Then it is carried across, down and up, to where the key will catch it
      const carry = seg(t, 1.74, 1.1);
      // It shakes its head on the beat
      const no = Math.sin((t - 0.5) * 34) * settle(t, 0.5) * 0.2;
      const p = arc(arc(mix3([4.6, 2.2, 5.2], [1.92, 0.32, 0.4], enter), [2.3, -0.75, 1.2], snatch, [0.5, 0.7, 0.8]), CENTRE, carry, [0.7, 0.9, 1.0]);
      place(files.aurora, [p[0] + no, p[1] + Math.sin(t * 2.2) * 0.04, p[2]], [-0.1 - snatch * 0.1, (1 - enter) * -4.2 - 0.32 + snatch * 0.3, 0.09 + no * 0.5 - Math.sin(snatch * Math.PI) * 0.45 + Math.sin(carry * Math.PI) * 0.35], lerp(1.42, 1.15, snatch) * (1 + 0.05 * thump()));
      const reach = seg(t, 0.62, 0.48, out);
      const squash = Math.sin(clamp((t - 1.08) / 0.18) * Math.PI);
      if (t > 0.6) hold(mix3([4.6, -2.8, 2.4], [p[0] + no, p[1], p[2]], reach), 0.42 * (1 - squash * 0.2), (1 - reach) * -0.9 - Math.sin(snatch * Math.PI) * 0.4 + Math.sin(carry * Math.PI) * 0.3);
    }

    // ---- 2. Hold Shift: night falls, the wheel opens, the file goes to WebP
    strike(keycaps.shift, t < 6 ? t : 0, 3, 4.85, { from: [-0.6, -3.4, 6], big: [-0.9, -0.95, 2.7], corner: [-2.5, -0.98, 0.5], small: 0.8 });
    speak(say.hold, t, 3.2, 4.56, [-2.85, 0.86, 0.1], { color: PALE, away: [-1, 0] });
    speak(say.shift, t, 3.4, 4.58, [-2.85, 0.1, 0.1], { color: '#a68bff', away: [-1, 0] });
    if (t >= 3.17 && t < 5) {
      const [px, py, pz] = petalPoint(petalAt('image', 'WebP'));
      const petal = [px + 0.1, py - 0.42, pz + 0.38];
      const go = seg(t, 3.85, 0.34);
      const dive = seg(t, 4.62, 0.3, into);
      const p = mix3(mix3(CENTRE, hub(0.42), seg(t, 3.17, 0.3, out)), petal, go);
      place(files.aurora, [p[0], p[1], p[2] - dive * 0.5], [-0.1, 0.1 - Math.sin(go * Math.PI) * 0.6, Math.sin(go * Math.PI) * 0.35 + dive * 3], lerp(lerp(1.15, 0.62, seg(t, 3.17, 0.3)), 0.52, go) * (1 - dive));
      hold(p, 0.36 * (1 - seg(t, 4.5, 0.2, into)), -Math.sin(go * Math.PI) * 0.5);
      lightFrom(p, LIGHT.aurora, 1);
    } else if (t >= 5) place(files.aurora, [0, 0, 0], [0, 0, 0], 0);

    // ---- 3. Let go: day breaks, and the WebP lands in the real window
    const away3 = seg(t, 6.62, 0.4, into);
    const rise3 = seg(t, 4.98, 0.55, out);
    place(finder, [0.95, -1.12 - (1 - rise3) * 1.6 - away3 * 3, -0.1 + away3 * 2], [-0.98 + away3 * 0.5, 0.02, 0.2 - (t - 5) * 0.025], t < 5 || away3 === 1 ? 0 : 1.22);
    finderFace.material.map = t < 5.5 ? finderBefore : finderAfter;
    finder.updateMatrixWorld(true);
    const home = new THREE.Vector3(...iconB).applyMatrix4(finder.matrixWorld).toArray();
    mark.visible = t > 5.5 && t < 7;
    mark.position.set(...onWindow(902, 486, 0.06));
    mark.scale.setScalar(Math.max(HIDDEN, 1.7 - 0.7 * spring(t, 5.5, 0.34, 0.5)));
    mark.material.opacity = seg(t, 5.5, 0.1);
    const fall = seg(t, 5.0, 0.5, into);
    const heroIn = seg(t, 4.98, 0.24, out);
    const flight = arc([0.35, 0.3, 4.6], home, fall, [0, 1.1, 0.4]);
    place(files.webp, flight, [lerp(0.1, -0.98, fall), (1 - fall) * -5.6, lerp(-0.2, 0.2, fall)], t < 5 || t > 5.56 ? 0 : lerp(0.95, ICON, fall) * heroIn);
    files.webp.userData.plates[0].visible = false;
    sparks.webp.burst(t, 5.5, [home[0], home[1], home[2] + 0.1], { reach: 0.85, fall: 1.2 });
    speak(say.webp, t, 5.46, 6.62, [0, 1.06, 0.2], { color: INK });

    // ---- 4. Anything else, one a beat
    if (t > 6) strike(keycaps.shift, t, 7, 9.5, { from: [3.4, 3.2, 5], big: [1.1, -0.5, 2.7], corner: [-2.72, -1.04, 0.5], small: 0.72 });
    [say.photos, say.videos, say.audio, say.documents].forEach((word, i) => speak(word, t, RANGE[i] - 0.05, i === 3 ? 9.46 : RANGE[i] + 0.36, [-2.92, 0.28, 0.1], { color: PALE, step: 0.012 }));
    turns.forEach(({ at, from, to, petal, art }, i) => {
      const side = i % 2 ? -1 : 1;
      const inn = seg(t, at - 0.3, 0.3, inOut);
      const across = seg(t, at, 0.14);
      const p = mix3(arc([-3.4, 1.9 * side, 4.2], hub(0.45), inn, [0.6, 0.4 * side, 0.4]), petalPoint(petal), across);
      place(from, p, [side * (1 - inn) * 0.9, (1 - inn) * 1.4, (1 - inn) * side], t < at - 0.3 || across === 1 ? 0 : 0.82);
      const fly = seg(t, at + 0.12, 0.5, x => 0.35 * x + 0.65 * x * x);
      place(to, arc(petalPoint(petal), [4.4, 1.1 * side, 5.4], fly, [-0.9, 0.9 * side, 0.6]), [fly * 0.4 * side, fly * -2.4, fly * side * 0.7], t < at + 0.12 || fly === 1 ? 0 : 0.8 * spring(t, at + 0.12, 0.3, 0.6));
      if (t >= at - 0.22 && t < at + 0.4) lightFrom(p, LIGHT[art], 1.15);
    });

    // ---- 5. Too big? The wheel turns into the Command key, and the recording lands with its weight
    const flip5 = seg(t, 9.76, 0.22, out);
    if (t >= 9.76 && t < 14) {
      const rest = seg(t, 10.12, 0.36);
      const go = seg(t, 12.28, 0.2, into);
      const p = mix3([1.5, -0.1, 0.7], [-2.5, -0.98, 0.5], rest);
      place(keycaps.command, [p[0], p[1] - go * 2, p[2] + Math.sin(rest * Math.PI) * 0.8], [-0.5, lerp((1 - flip5) * -Math.PI / 2, 0.42, rest), 0.06 - Math.sin(rest * Math.PI) * 0.5], go === 1 ? 0 : lerp(1.9, 0.8, rest));
      keycaps.command.press(Math.max(settle(t, 10) * 0.9, seg(t, 10.97, 0.05, out)) * (1 - go));
    } else place(keycaps.command, [0, 0, 0], [0, 0, 0], 0);
    speak(say.tooBig, t, 10.0, 11.5, [-2.95, 0.98, 0.1], { color: PALE });
    const landing = seg(t, 10.24, 0.26, into);
    const crush = seg(t, SIZE.at, SIZE.takes, x => x * x);
    const thick = lerp(10.5, 1, crush) * (1 + (t > 12.5 ? Math.max(0, Math.sin((t - 12.5) * 22)) * settle(t, 12.5) * 2.2 : 0));
    const E = [1.72, 0.12, 0];
    const F = [0, 0.72, 0.2];
    const turnG = seg(t, 13.8, 0.4, inOut);
    const wobble = Math.sin((t - 10.5) * 26) * settle(t, 10.5) * 0.09;
    {
      const day = t >= 12.5;
      const p = day ? mix3(F, [0, 0.62, 0], turnG) : [E[0], E[1] + (1 - landing) * 4.2, E[2]];
      const grown = day ? 1.32 + 0.3 * (1 - spring(t, 12.5, 0.36, 0.5)) : 1.22;
      place(files.movie, [p[0], p[1], p[2] + Math.sin(turnG * Math.PI) * 1.4], [day ? -0.08 : -0.16 + wobble, day ? 0.42 - 0.5 * seg(t, 12.5, 1.4, linear) + turnG * (Math.PI + 0.08) : -0.86 + wobble, day ? 0 : 0.05], t < 10.24 || turnG >= 0.5 ? 0 : lerp(grown, 1.7, turnG));
      const deep = Math.max(1, day ? thick : lerp(10.5, 1, crush));
      files.movie.userData.body.scale.z = deep;
      files.movie.userData.front.position.z = (CARD.d / 2) * deep + 0.002;
      files.movie.userData.rear.position.z = (-CARD.d / 2) * deep - 0.002;
      files.movie.userData.plates.forEach(plate => (plate.visible = false));
      if (!day && t > 10.2) lightFrom([E[0] - 0.4, E[1], 1.2], LIGHT.recording, 0.9);
    }
    plates.forEach((plate, i) => {
      const side = i ? -1 : 1;
      const come = seg(t, 11.36, 0.36, out);
      const gap = lerp(2.2, lerp(0.66, 0.13, crush), come);
      plate.material.opacity = 0.42 * come;
      const normal = new THREE.Vector3(0, 0, side * gap).applyEuler(new THREE.Euler(-0.16, -0.86, 0.05));
      place(plate, [E[0] + normal.x, E[1] + normal.y, E[2] + normal.z], [-0.16, -0.86, 0.05], t < 11.36 || t >= 12.5 ? 0 : 0.74);
    });
    const sizeUp = t < 12.5 ? spring(t, 10.5, 0.36, 0.6) * (t > 10.5 ? 1 : 0) : 1 + 0.45 * (1 - spring(t, 12.5, 0.38, 0.5));
    size.visible = t > 10.5 && t < 14;
    size.material.opacity = 1 - seg(t, 13.75, 0.2);
    size.position.set(...(t < 12.5 ? [-1.78, 0.12, 0.1] : [0, -0.92 - seg(t, 13.75, 0.25, into) * 0.8, 0.6]));
    size.rotation.z = t >= SIZE.at && t < SIZE.at + SIZE.takes ? Math.sin(t * 90) * 0.02 : 0;
    size.scale.setScalar(Math.max(HIDDEN, sizeUp * (t < 12.5 ? 1 : 1.42)));
    sparks.size.burst(t, 12.5, [0, 0.6, 0.5], { reach: 1.5, fall: 2, spread: [0.5, 0.2] });

    // ---- 6. Too personal? The recording's other side is the photo
    const G = [0, 0.62, 0];
    const fold6 = seg(t, 17.38, 0.3, into);
    place(files.photo, [G[0], G[1] - fold6 * 0.4, G[2] + Math.sin(turnG * Math.PI) * 1.4 + fold6 * 0.6], [-0.07, (turnG - 1) * Math.PI + (fold6 * Math.PI) / 2 + Math.sin((t - 14.2) * 2.1) * 0.13, 0], turnG < 0.5 || fold6 === 1 ? 0 : 1.7);
    files.photo.userData.plates.forEach(plate => (plate.visible = false));
    const seats = [[-1.85, 0.72, 0.55, 14.75], [-1.72, -0.12, 0.75, 15], [1.62, 0.12, 0.7, 15.25]];
    const dust = seg(t, 16.0, 0.12, into);
    chips.forEach((chip, i) => {
      const [x, y, z, at] = seats[i];
      const k = spring(t, at, 0.34, 0.5);
      place(chip, [G[0] + lerp(x * 0.4, x, k), G[1] + y + Math.sin(t * 2 + i) * 0.03, z], [0, x < 0 ? 0.24 : -0.24, (1 - clamp(k)) * 0.6], t < at || dust === 1 ? 0 : 1.12 * k * (1 - dust));
    });
    const pinFall = seg(t, 14.24, 0.26, into);
    const pinHop = t > 14.5 ? Math.abs(Math.sin((t - 14.5) * 12)) * settle(t, 14.5) * 0.4 : 0;
    place(pin, [0.12, 0.98 + (1 - pinFall) * 3.6 + pinHop, 0.5], [0.12, Math.sin(t * 2.4) * 0.25, 0.1], t < 14.24 || dust === 1 ? 0 : 1.12 * (1 - dust));
    if (t > 14.3 && t < 16.5) {
      const inn = spring(t, 14.42, 0.34, 0.6);
      const go = seg(t, 16.08, 0.22, into);
      place(keycaps.command, [-2.86, -1.08 - (1 - inn) * 1.4 - go * 1.6, 0.7], [-0.5, 0.42, 0.06], t < 14.42 || go === 1 ? 0 : 0.7);
      keycaps.command.press(seg(t, 14.68, 0.05, out) * (1 - go));
    }
    speak(say.personal, t, 14.3, 15.3, [0.1, -1.24, 0.4], { color: INK });
    const rise6 = spring(t, 15.48, 0.34, 0.58);
    const click6 = Math.sin(clamp((t - 15.93) / 0.16) * Math.PI);
    const out6 = seg(t, 16.08, 0.2, into);
    place(stripButton, [0, -1.1 - (1 - rise6) * 1.6, 1 - click6 * 0.25], [-0.12, 0, 0], t < 15.48 || out6 === 1 ? 0 : 4.1 * (1 - click6 * 0.07) * (1 - out6));
    if (t > 15.45 && t < 16.4) hold(glide([3.8, -2.6, 2.6], [0.62, -1.0, 1.3 - click6 * 0.25], t, 15.5, 0.42, [0.4, 0.5, 0.4], out), 0.46 * (1 - click6 * 0.18) * (1 - seg(t, 16.12, 0.22, into)), -0.5 * (1 - seg(t, 15.5, 0.42, out)));
    sparks.tags.burst(t, 16.0, [G[0], G[1], 0.7], { reach: 1.35, fall: 0.5, spread: [1.0, 0.3] });
    speak(say.gone, t, 16.24, 17.32, [0, -1.12, 0.3], { color: INK });

    // ---- 7. Too many? The photo turns into the Control key; the files circle it
    if (t >= 17.66 && t < 20) {
      const come = seg(t, 17.66, 0.26, out);
      const rest = seg(t, 18.1, 0.3);
      const drop = seg(t, 17.91, 0.09, into);
      const go = seg(t, 19.78, 0.2, into);
      const p = mix3([0, 0.32 * (1 - drop), 1], [-2.8, -1.1, 0.6], rest);
      place(keycaps.control, [p[0], p[1] - go * 2, p[2]], [-0.45, lerp((1 - come) * -Math.PI / 2, 0.42, rest), 0.06 * rest], lerp(2.1, 0.64, rest));
      keycaps.control.press(seg(t, 17.97, 0.05, out) * (1 - go));
    } else place(keycaps.control, [0, 0, 0], [0, 0, 0], 0);
    speak(say.tooMany, t, 18.2, 18.86, [0, 0.05, 0], { color: PALE, step: 0.016 });
    const zipPoint = petalPoint(petalAt('actions', 'Zip'));
    const flat7 = seg(t, 18.9, 0.35);
    pack.forEach((card, i) => {
      const inn = seg(t, 18.15 + i * 0.03, 0.5, out);
      const a = (i / pack.length) * Math.PI * 2 + (t - 18) * 1.5 + seg(t, 19.4, 0.6, into) * 2.6;
      // Round the words in depth, then flat round the wheel
      const deep = [Math.cos(a) * 2.85, Math.sin(a) * 1.15 + 0.05, Math.sin(a) * -1.6];
      const ring = [Math.cos(a) * 2.42, Math.sin(a) * 1.72, 0.5];
      const orbit = mix3(deep, ring, flat7);
      const suck = seg(t, 19.36 + i * 0.05, 0.3, into);
      place(card, mix3(mix3([orbit[0] * 2.6, orbit[1] * 2.6, 5], orbit, inn), zipPoint, suck), [suck * 1.2, Math.cos(a) * -0.5 * (1 - flat7), Math.sin(a) * 0.12 + suck * 3], t < 18.15 || t >= 20 || suck === 1 ? 0 : lerp(0.74, 0.6, flat7) * (1 - suck * 0.75));
      card.userData.plates[0].visible = false;
    });
    if (t >= 18.17 && t < 20) lightFrom([Math.cos(t * 1.5) * 1.4, Math.sin(t * 1.5) * 0.7, 0.9], new THREE.Color('#5b6bff').lerp(new THREE.Color('#ff5f9e'), seg(t, 18.4, 0.9)).lerp(new THREE.Color('#ff8a3c'), seg(t, 19.2, 0.8) * 0.7), 0.8);

    // ---- 8. One zip; it becomes the eye of the mark
    const eye = seg(t, 21.42, 0.42);
    const H = [0, 1.17, 0];
    const zipIn = spring(t, 20, 0.42, 0.5);
    place(files.zip, arc([-1.62, 0.12, 0.3], [H[0], H[1], 0.3], eye, [0.2, 0.5, 0.8]), [-0.06, 0.24 * (1 - eye) + eye * Math.PI * 2, (1 - clamp(zipIn)) * -0.5], t < 20 || eye === 1 ? 0 : lerp(2.15 * (0.5 + 0.5 * zipIn), 0.16, eye * eye));
    files.zip.userData.plates[0].visible = eye < 0.05;
    sparks.zip.burst(t, 20, [-1.6, 0.1, 0.4], { reach: 1.5, fall: 1.4, spread: [0.6, 0.3] });
    speak(say.one, t, 20.12, 21.42, [0.35, 0.68, 0.2], { color: INK });
    speak(say.zip, t, 20.36, 21.46, [0.35, -0.56, 0.2], { color: VIOLET });

    // ---- 9. Iris
    const lid9 = seg(t, 24.42, 0.58);
    glyph.visible = t > 21.5 && t < 25.5;
    if (glyph.visible) {
      const turn = seg(t, 21.55, 0.9, out);
      place(glyph, arc(H, [0.02, -0.86, 1.05], lid9, [0, 0.7, 1.1]), [lerp(-0.08, -0.62, lid9), Math.sin((t - 22) * 0.9) * 0.2 * (1 - lid9), lerp(-2.6, 0, turn) - (t > 22 ? (Math.PI / 6) * (Math.floor((t - 22) * 2) + spring(t, Math.floor(t * 2) / 2, 0.24, 0.5)) : 0)], lerp(0.7, 0.3, lid9) * (1 + 0.05 * thump()) * (1 - seg(t, 25.12, 0.16, into)));
      glyphPetals.forEach((petal, i) => {
        const k = spring(t, 21.58 + i * 0.026, 0.46, 0.5);
        petal.scale.set(Math.max(HIDDEN, clamp(k, 0, 1.3)), Math.max(HIDDEN, k), Math.max(HIDDEN, clamp(k, 0, 1.3)));
        petal.rotation.y = 0.32 + (1 - clamp(k)) * 1.6;
      });
      ring.scale.setScalar(Math.max(HIDDEN, spring(t, 21.52, 0.36, 0.55)));
      pupil.scale.setScalar(Math.max(HIDDEN, spring(t, 21.86, 0.36, 0.5)));
    }
    speak(say.iris, t, 22.0, 24.36, [0, -0.2, 0.3], { color: INK, step: 0.05 });
    speak(say.best, t, 22.5, 24.3, [0, -0.98, 0.3], { color: '#4a3f78', step: 0.012 });
    speak(say.before, t, 23.0, 24.32, [0, -1.43, 0.3], { color: VIOLET, step: 0.012 });

    // ---- 10. Onto the Mac, and over
    const rise = seg(t, 24.3, 0.7, out);
    const lid = seg(t, 25.06, 0.6, inOut);
    const square = seg(t, 25.7, 0.8);
    laptop.visible = t > 24.3;
    if (laptop.visible) {
      place(laptop, [0, lerp(lerp(-4.4, -0.32, rise), -0.86, lid), 0], [lerp(lerp(1.0, 0.16, lid), 0, square), lerp(lerp(0.8, 0.5, rise) - (t - 25) * 0.3, 0, square), 0], MAC);
      parts.Frame.rotation.x = lerp(Math.PI / 2 - 0.02, lerp(-0.2, 0, square), lid) - 0.1 * Math.sin((t - 25.66) * 14) * settle(t, 25.66);
    }
    speak(say.turn, t, 25.5, 26.5, [0, 1.62, 0.2], { color: VIOLET, step: 0.024 });

    // ---- What a landing sends out
    const shockAt = {
      3: [[-0.9, -0.95, 2.2], '#8f6bff', 3.4], 5.5: [[home[0], home[1] + 0.1, home[2]], '#7559e3', 1.6], 7: [[1.1, -0.5, 2.2], '#8f6bff', 3.4], 12.5: [[0, 0.7, 0.2], '#7559e3', 3.4],
      14.5: [[0.12, 0.45, 0.35], '#ff5b6e', 1.2], 18: [[0, 0, 1], '#8f6bff', 3.6], 20: [[-1.6, 0.1, 0.2], '#7559e3', 3.2], 22: [H, '#7559e3', 2.6],
    };
    shocks.forEach(({ mesh, at }) => {
      const k = clamp((t - at) / 0.6);
      const [spot, color, wide] = shockAt[at];
      mesh.material.color.set(color).multiplyScalar(night ? 2.4 : 1);
      mesh.material.opacity = (1 - k) ** 2 * 0.85;
      place(mesh, spot, at === 5.5 ? [-0.98, 0, 0] : [0, 0, 0], k <= 0 || k >= 1 ? 0 : lerp(0.2, wide, out(k)));
    });

    // A wide window trims the top and bottom, and the player's controls sit on the picture: words stay between 14% and
    // 81% of its height
    // ---- Camera: [position, what it looks at (also its focus), lens size]
    const shot = keys(t, [
      [0, [0.5, 0.25, 7.6, 0, 0.05, 0.2, 0.03]], [1.1, [-0.1, 0.05, 8.1, 0, 0, 0.2, 0.03]], [1.75, [0.45, -0.1, 8.0, 0.1, 0, 0.6, 0.03]], [2.7, [-0.3, 0.1, 7.7, 0.1, 0, 0.6, 0.04]],
      [3.17, [0.1, 0, 7.2, 0.1, 0, 0.4, 0.03]], [3.8, [-0.35, 0.1, 8.1, 0, 0, 0.2, 0.03]], [4.6, [0.15, 0.05, 7.9, 0.05, 0, 0.2, 0.03]], [4.98, [0.4, 0, 6.6, 0.5, 0, 0.3, 0.03]],
      [5.02, [0.2, 0.5, 7.6, 0, 0.1, 0, 0.03]], [5.5, [0, 0.35, 7.7, 0, 0.12, 0, 0.03]], [6.6, [-0.4, 0.55, 7.0, -0.05, 0.12, 0, 0.03]],
      [7.17, [0.4, 0, 7.2, 0, 0, 0.3, 0.03]], [7.5, [-0.8, 0.35, 7.9, 0.02, 0, 0.2, 0.03]], [9.5, [0.85, -0.3, 7.7, 0.08, 0, 0.2, 0.03]],
      [10, [0.3, 0, 7.6, 0.2, 0, 0.4, 0.03]], [10.5, [-0.5, 0.35, 8.1, 0, 0, 0, 0.03]], [11.9, [0.35, 0.15, 7.7, 0.1, 0, 0, 0.03]], [12.48, [0.2, 0.15, 7.6, 0.08, 0.05, 0, 0.03]],
      [12.52, [0, 0.1, 7.2, 0, 0, 0.4, 0.03]], [13.0, [0, 0.05, 9.0, 0, 0, 0.4, 0.03]], [13.8, [0.2, 0.05, 8.8, 0, 0, 0.4, 0.03]],
      [14.5, [-0.45, 0.2, 9.6, 0, 0, 0.4, 0.03]], [15.9, [0.35, 0, 9.2, 0, 0, 0.6, 0.03]], [17.3, [0.1, 0.05, 8.8, 0, 0, 0.5, 0.03]],
      [18, [0, 0, 7.4, 0, 0, 0.6, 0.03]], [18.5, [-0.5, 0.45, 8.4, 0, 0, 0, 0.035]], [19.4, [0.3, 0.1, 8.3, 0, 0, 0.2, 0.03]], [19.98, [-0.6, 0, 6.7, -0.6, 0, 0.3, 0.03]],
      [20.02, [0, 0.1, 7.4, 0, 0, 0.3, 0.03]], [20.5, [0.25, 0.05, 8.1, 0, 0, 0.3, 0.03]], [21.4, [-0.1, 0.05, 7.9, 0, 0, 0.3, 0.03]],
      [22.1, [0, 0.04, 10.4, 0, 0.04, 0.2, 0.03]], [24.3, [0, 0.04, 10.0, 0, 0.04, 0.2, 0.03]], [25.0, [0, 0.35, 9.4, 0, 0.05, 0, 0.03]],
      [25.7, [0, 0.9, 9.3, 0, 0.35, 0, 0.03]], [26.4, [0, 0.5, 8.7, 0, 0.42, 0, 0.02]],
    ]);
    if (t > 26.2) {
      laptop.updateMatrixWorld(true);
      const middle = lcdMesh.getWorldPosition(new THREE.Vector3());
      const fit = (lcd.h * MAC) / 2 / Math.tan((camera.fov * Math.PI) / 360);
      const dive = seg(t, 26.4, 1.0);
      const full = [middle.x, middle.y, middle.z + fit, middle.x, middle.y, middle.z, 0];
      return shot.map((v, i) => lerp(v, full[i], dive));
    }
    RANGE.forEach(at => (shot[2] -= 0.55 * settle(t, at)));
    // It feels each hit, and every beat a little
    shot[2] -= thump() * 0.13;
    for (const [at, force] of HITS) {
      const k = settle(t, at) * force;
      shot[0] += Math.sin((t - at) * 61) * k * 0.05;
      shot[1] += Math.sin((t - at) * 47 + 1) * k * 0.07;
      shot[2] -= k * 0.22;
    }
    return shot;
  }

  const accumulate = accumulator(renderer, width, height);
  const SHUTTER = 0.5;
  const spotOf = new THREE.Vector3();
  return {
    duration: DURATION,
    renderer,
    async draw(t, fps = 30, count = passes) {
      await prepare(story(t));
      accumulate.finish.uniforms.seed.value = (t * 71.3) % 50;
      clock = t;
      const iris = irisAt(story(t));
      {
        // Where the iris's middle falls in the picture
        const [x, y, z, lx, ly, lz] = direct(story(t));
        camera.clearViewOffset();
        camera.position.set(x, y, z);
        camera.lookAt(lx, ly, lz);
        camera.updateMatrixWorld(true);
        spotOf.set(...iris.spot).project(camera);
        accumulate.finish.uniforms.iris.value.set(spotOf.x / 2 + 0.5, spotOf.y / 2 + 0.5, iris.open, iris.turn);
      }
      accumulate.render(count, i => {
        // The last second stands on the demo's first screen: no shutter, no lens
        const moment = t + ((i + 0.5) / count - 0.5) * (SHUTTER / fps);
        const [x, y, z, lx, ly, lz, lens] = direct(story(Math.max(0, moment)));
        const angle = halton(i, 3) * Math.PI * 2;
        const radius = Math.sqrt(halton(i, 5)) * lens;
        camera.position.set(x, y, z);
        camera.up.set(0, 1, 0);
        const target = new THREE.Vector3(lx, ly, lz);
        camera.lookAt(target);
        camera.translateX(Math.cos(angle) * radius);
        camera.translateY(Math.sin(angle) * radius);
        camera.lookAt(target);
        camera.setViewOffset(width, height, halton(i, 2) - 0.5, halton(i, 3) - 0.5, width, height);
        sun.position.set(-2.6 + (halton(i, 2) - 0.5) * 2, 5.2 + (halton(i, 3) - 0.5) * 2, 7.5);
        return { scene, camera };
      });
    },
  };
}
