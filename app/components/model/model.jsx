import { animate, useReducedMotion, useSpring } from 'framer-motion';
import { useInViewport } from '~/hooks';
import {
  forwardRef,
  startTransition,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { HorizontalBlurShader, VerticalBlurShader } from 'three-stdlib';
import { resolveSrcFromSrcSet } from '~/utils/image';
import { classes, cssProps, numToMs } from '~/utils/style';
import {
  cleanRenderer,
  cleanScene,
  removeLights,
  createRenderer,
} from '~/utils/three';
import { loadScreenTexture, modelLoader } from '~/utils/three-loaders';
import {
  canRender,
  countRender,
  setActiveScene,
  subscribe as subscribeRenderGate,
} from './render-gate';
import {
  fitCameraToScreen,
  interpolatePose,
  lerpViewOffset,
  projectRect,
  screenCornersFromBox,
  unionScreens,
} from '~/components/dive/dive-math';
import { createFrameCoalescer } from './frame-coalescer';
import { getPixelRatio } from './pixel-ratio';
import { compileInBackground } from './compile';
import { sharpenScreenMaterial } from './screen-material';
import { createScreenVideo, screenClip } from './screen-video';
import { acquireSlot, onSlotFreed, releaseSlot } from './video-slots';
import { useEngaged, whenEngaged } from './engagement';
import styles from './model.module.css';

const MeshType = {
  Frame: 'Frame',
  Logo: 'Logo',
  Screen: 'Screen',
  // The phone's status bar: samples the top row of whatever the screen shows
  StatusTint: 'StatusTint',
};

// Start fetching screen recordings half a viewport before the model scrolls in
const nearViewportOptions = { rootMargin: '50%' };
// Safari has no requestIdleCallback
const hasIdle = typeof window !== 'undefined' && 'requestIdleCallback' in window;
const onIdle = callback =>
  hasIdle ? requestIdleCallback(callback, { timeout: 1500 }) : setTimeout(callback, 200);
const cancelIdle = handle => (hasIdle ? cancelIdleCallback(handle ?? 0) : clearTimeout(handle));

// compile() only reads a camera's layers: any camera with the default layers will do
const compileCamera = new PerspectiveCamera();
// Module constant: inline options would recreate the observer on every render
const inViewportOptions = { threshold: 0.2 };
// A screen recording plays only once its device reaches the middle of the window
// (the project has been scrolled to), not while it is still entering at an edge
const playZoneOptions = { rootMargin: '-30% 0px -30% 0px' };

// Above the navbar (--zIndex4): the dive owns the whole window. The demo that takes
// over at the end of a dive must stack above this.
const diveZIndex = 'var(--zIndex5, 64)';
// The current frame's timestamp, shared by every callback of one animation frame
const frameTime = () =>
  typeof document === 'undefined' ? null : document.timeline?.currentTime ?? null;
const sizeScratch = new Vector2();
// Puts the canvas's top-left corner on a whole device pixel. The page lays the canvas out
// at fractional positions (a centred column, a scroll offset), and at 3x Chrome does not
// snap it: the compositor resamples the whole drawing bilinearly, so a 1 px checkerboard
// reaches the screen flat grey and the screens' small text goes soft (phone only: at 2x the
// canvas is snapped). A margin, not a transform, moves it: a fractional translate is
// resampled the same way. Whole CSS px are whole device px at any integer ratio.
function snapToPixelGrid(element) {
  if (!element?.isConnected) return;
  const { style } = element;
  const ratio = window.devicePixelRatio || 1;
  const snap = value =>
    Number.isInteger(ratio) ? Math.round(value) : Math.round(value * ratio) / ratio;
  const [shiftX, shiftY] = [0, 1].map(i => parseFloat(style.translate.split(' ')[i]) || 0);
  const { x, y } = element.getBoundingClientRect();
  const left = x - shiftX - (parseFloat(style.marginLeft) || 0);
  const top = y - shiftY - (parseFloat(style.marginTop) || 0);
  // Compared as numbers: the browser reads a fractional px back rounded, so a string
  // comparison would rewrite (and re-lay out) on every snap at a fractional ratio
  const set = (property, value) => {
    if (Math.abs((parseFloat(style[property]) || 0) - value) > 1e-3) style[property] = `${value}px`;
  };
  set('marginLeft', snap(left) - left);
  set('marginTop', snap(top) - top);
  // Layout places boxes in 1/64 px steps, so after a scroll to a half px (a centring
  // scrollIntoView) a margin can land 1/128 px short. A translate takes up that rest: the
  // canvas then sits on whole device px, where the compositor draws it unresampled.
  const placed = element.getBoundingClientRect();
  const restX = snap(left) - (placed.x - shiftX);
  const restY = snap(top) - (placed.y - shiftY);
  const tiny = value => Math.abs(value * ratio) < 0.005;
  const translate = tiny(restX) && tiny(restY) ? '' : `${restX}px ${restY}px`;
  if (style.translate !== translate) style.translate = translate;
}
// Resizes the drawing buffer only when its size changes: setSize reallocates (and
// clears) the buffer even when nothing changed
function sizeRenderer(renderer, width, height) {
  snapToPixelGrid(renderer.domElement);
  const ratio = getPixelRatio(width, height);
  const size = renderer.getSize(sizeScratch);
  if (renderer.getPixelRatio() === ratio && size.x === width && size.y === height) {
    // The buffer may already be this size (grown for a dive by growForDive) under a
    // smaller box: only the box changes
    const { style } = renderer.domElement;
    style.width = `${width}px`;
    style.height = `${height}px`;
    return;
  }
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
}
// Grows the drawing buffer to the dive's full-window size ahead of a likely dive (hover,
// press, focus). Reallocating a 4x MSAA buffer of ~5M px blocks the page for 30-50 ms;
// done on the dive's first frame it showed as a stall right as the zoom set off. The
// canvas keeps its box and the camera its aspect, so the picture is the same, only drawn
// with more pixels. Returns whether the buffer changed (it is cleared: draw at once).
function growForDive(renderer) {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const ratio = getPixelRatio(width, height);
  const size = renderer.getSize(sizeScratch);
  if (renderer.getPixelRatio() === ratio && size.x === width && size.y === height) return false;
  renderer.setDrawingBufferSize(width, height, ratio);
  return true;
}
// A grown buffer goes back to the box's size this long after the pointer leaves
const diveReleaseDelay = 1500;
// Growing or shrinking the buffer blocks the page for a moment: never mid-scroll (a wheel
// scroll carries devices under a still pointer, which fires pointerenter on each)
const scrollQuietMs = 200;
let lastScrollAt = -Infinity;
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', () => (lastScrollAt = performance.now()), {
    passive: true,
    capture: true,
  });
}
const scrollQuietFor = () => scrollQuietMs - (performance.now() - lastScrollAt);
// Runs work once the page has been still for scrollQuietMs and canStart() allows it
function whenScrollQuiet(work, canStart) {
  const wait = scrollQuietFor();
  if (wait > 0 || !canStart()) {
    setTimeout(() => whenScrollQuiet(work, canStart), Math.max(wait, 200));
    return;
  }
  work();
}
// A screen recording whose play() was refused is tried again this often, this many times
const playRetryDelay = 2000;
const maxPlayRetries = 3;
const slowPlayRetryDelay = 10_000;
// From this density up, the canvas's own pixels are fine enough that MSAA adds nothing
const noMsaaPixelRatio = 2.5;
// The contact shadow is re-baked this long after the tilt stops moving
const shadowSettleDelay = 150;
// The contact shadow is drawn on a flat plane behind the devices. The canvas cuts that
// plane off at its edges, which showed as a grey box on light pages, and the bake lags
// the tilt, so the shadow trailed the devices as they moved. It stays off: the page's
// own floor gradient (project-summary .floor) grounds the devices instead.
const contactShadowEnabled = false;
// The screen is seen at a slant at rest; full anisotropy keeps its text from smearing
// along the tilt (16 is the most any GPU offers)
const maxScreenAnisotropy = 16;
// A display that is on but has no picture yet
const screenOffColor = 0x050506;
// An ancestor with its own z-index is a stacking context that traps the fixed canvas
// at that ancestor's level, so the section's text drew over the diving device. Lift each
// such ancestor for the dive; endDive puts their inline z-index back.
function liftStackingAncestors(element) {
  const lifted = [];
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).zIndex === 'auto') continue;
    lifted.push([node, node.style.zIndex]);
    node.style.zIndex = diveZIndex;
  }
  return lifted;
}

// Moves a fitted pose so the screens' projected union lands on `landing`: a few rounds
// of shifting the aim by the centre's error and scaling the distance by the size's error
function refineLanding(fit, faces, sourceCamera, landing) {
  const cam = sourceCamera.clone();
  cam.clearViewOffset();
  cam.aspect = landing.width / landing.height;
  cam.updateProjectionMatrix();
  const corners = faces.flatMap(face => face.corners);
  const forward = new Vector3();
  const right = new Vector3();
  const halfTan = Math.tan(MathUtils.degToRad(cam.fov) / 2);
  for (let round = 0; round < 4; round++) {
    cam.position.copy(fit.position);
    cam.up.copy(fit.up);
    cam.lookAt(fit.target);
    const rect = projectRect(corners, cam, landing);
    // `fills`: the screen spans the landing rect from its top edge, and may run past its bottom
    const scale = landing.fills
      ? rect.width / landing.width
      : Math.max(rect.width / landing.width, rect.height / landing.height);
    const distance = fit.position.distanceTo(fit.target);
    const worldPerPx = (2 * distance * halfTan) / landing.height;
    const dx = rect.x + rect.width / 2 - (landing.x + landing.width / 2);
    const dy = landing.fills
      ? rect.y - landing.y
      : rect.y + rect.height / 2 - (landing.y + landing.height / 2);
    forward.subVectors(fit.target, fit.position).normalize();
    right.crossVectors(forward, fit.up).normalize();
    const shift = right
      .multiplyScalar(dx * worldPerPx)
      .addScaledVector(fit.up, -dy * worldPerPx);
    fit.target.add(shift);
    fit.position.add(shift);
    if (Number.isFinite(scale) && scale > 0) {
      fit.position.sub(fit.target).multiplyScalar(scale).add(fit.target);
    }
  }
  fit.distance = fit.position.distanceTo(fit.target);
}

// The device's own root (its glTF scene) under the model group
function deviceRoot(node, group) {
  let root = node;
  while (root?.parent && root.parent !== group) root = root.parent;
  return root?.parent === group ? root : null;
}

// Where another device (the phone) must stand, and at what scale, for its screen to land
// on `rect` seen from the fitted camera: moved along the camera's view at its own depth
// and scaled, keeping its orientation. A few rounds absorb the perspective.
function placeFollower({ root, node, fit, sourceCamera, landing, rect, viewer }) {
  const cam = sourceCamera.clone();
  cam.clearViewOffset();
  cam.aspect = landing.width / landing.height;
  cam.updateProjectionMatrix();
  cam.position.copy(fit.position);
  cam.up.copy(fit.up);
  cam.lookAt(fit.target);
  cam.updateMatrixWorld();

  const start = { position: root.position.clone(), scale: root.scale.clone() };
  const forward = new Vector3().subVectors(fit.target, fit.position).normalize();
  const right = new Vector3().crossVectors(forward, fit.up).normalize();
  const halfTan = Math.tan(MathUtils.degToRad(cam.fov) / 2);
  const center = new Vector3();
  for (let round = 0; round < 5; round++) {
    root.updateMatrixWorld(true);
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const face = screenCornersFromBox(node.geometry.boundingBox, node.matrixWorld, viewer);
    const now = projectRect(face.corners, cam, landing);
    const scale = Math.max(rect.height / now.height, rect.width / now.width);
    const depth = center.subVectors(face.center, fit.position).dot(forward);
    const worldPerPx = (2 * depth * halfTan) / landing.height;
    const dx = rect.x + rect.width / 2 - (now.x + now.width / 2);
    const dy = rect.y + rect.height / 2 - (now.y + now.height / 2);
    // Scale about the screen's centre, then move that centre by the error
    const offset = new Vector3().subVectors(root.position, face.center);
    if (Number.isFinite(scale) && scale > 0) {
      root.scale.multiplyScalar(scale);
      root.position.copy(face.center).addScaledVector(offset, scale);
    }
    root.position.addScaledVector(right, dx * worldPerPx).addScaledVector(fit.up, -dy * worldPerPx);
  }
  const end = { position: root.position.clone(), scale: root.scale.clone() };
  root.position.copy(start.position);
  root.scale.copy(start.scale);
  root.updateMatrixWorld(true);
  return { root, start, end };
}

// The share of the flight over which the first screen turns into the demo's first view
const COVER_FROM = 0.04;
const COVER_TO = 0.5;

// Inline styles a dive sets on the container, restored as they were by endDive
const divedStyleKeys = ['position', 'inset', 'left', 'top', 'width', 'height', 'zIndex'];

// Responsive but critically damped: follows the mouse closely, never overshoots
const rotationSpringConfig = {
  stiffness: 170,
  damping: 26,
  mass: 1,
  restSpeed: 0.0005,
  restDelta: 0.0005,
};
// The most the devices tilt toward the mouse (radians, about 7 degrees)
const maxTilt = 0.12;
// How far outside the devices' outline (px) the mouse still tilts them
const tiltMargin = 24;

export const Model = forwardRef(function Model(
  {
    models,
    show = true,
    showDelay = 0,
    cameraPosition = { x: 0, y: 0, z: 8 },
    // 'screen' dives into one device's screen; 'all' aims between every screen
    diveTarget = 'screen',
    style,
    className,
    onLoad,
    alt,
    ...rest
  },
  ref
) {
  const [loaded, setLoaded] = useState(false);
  const container = useRef();
  const canvas = useRef();
  const camera = useRef();
  const modelGroup = useRef();
  const scene = useRef();
  const renderer = useRef();
  const shadowGroup = useRef();
  const renderTarget = useRef();
  const renderTargetBlur = useRef();
  const shadowCamera = useRef();
  const depthMaterial = useRef();
  const horizontalBlurMaterial = useRef();
  const verticalBlurMaterial = useRef();
  const plane = useRef();
  const lights = useRef();
  const blurPlane = useRef();
  const fillPlane = useRef();
  const screenFrame = useRef();
  // Each device's Screen mesh, by index
  const screenNodes = useRef([]);
  // Set between beginDive and endDive
  const dive = useRef(null);
  // Per device: its reveal animation (spring up, lid open) has finished
  const introDone = useRef([]);
  const isInViewport = useInViewport(container, false, inViewportOptions);
  const isNearViewport = useInViewport(container, true, nearViewportOptions);
  const isInPlayZone = useInViewport(container, false, playZoneOptions);
  const sceneId = useId();
  const reduceMotion = useReducedMotion();
  const rotationX = useSpring(0, rotationSpringConfig);
  const rotationY = useSpring(0, rotationSpringConfig);
  // Pending re-bake of the contact shadow once the tilt settles
  const shadowSettle = useRef();

  useEffect(() => {
    const { clientWidth, clientHeight } = container.current;

    renderer.current = createRenderer({
      canvas: canvas.current,
      alpha: true,
      // The devices are mostly long thin edges (bezels, the island, keys): without MSAA
      // they stair-step, worst on 1x screens. A phone's canvas already draws at 3x, where
      // a step is a third of a CSS px: there MSAA quadrupled the samples (~44 MB of GPU
      // memory per canvas, one per device scene) for no visible change, and the phone
      // spent its frames on it while scrolling.
      antialias: getPixelRatio(clientWidth, clientHeight) < noMsaaPixelRatio,
      powerPreference: 'high-performance',
    });

    sizeRenderer(renderer.current, clientWidth, clientHeight);
    renderer.current.outputColorSpace = SRGBColorSpace;
    // Checking a shader for errors asks the GPU and waits for its answer: a stall of
    // tens of ms per shader, on the frame a device first draws. Keep it for development.
    renderer.current.debug.checkShaderErrors = !!import.meta.env?.DEV;

    camera.current = new PerspectiveCamera(36, clientWidth / clientHeight, 0.1, 100);
    camera.current.position.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
    scene.current = new Scene();

    modelGroup.current = new Group();
    scene.current.add(modelGroup.current);

    // Lighting
    const ambientLight = new AmbientLight(0xffffff, 1.2);
    const keyLight = new DirectionalLight(0xffffff, 1.1);
    const fillLight = new DirectionalLight(0xffffff, 0.8);

    fillLight.position.set(-6, 2, 2);
    keyLight.position.set(0.5, 0, 0.866);
    lights.current = [ambientLight, keyLight, fillLight];
    lights.current.forEach(light => scene.current.add(light));

    // The shadow container, if you need to move the plane just move this
    shadowGroup.current = new Group();
    scene.current.add(shadowGroup.current);
    shadowGroup.current.position.set(0, 0, -0.8);
    shadowGroup.current.rotateX(Math.PI / 2);
    shadowGroup.current.visible = contactShadowEnabled;

    const renderTargetSize = 512;
    const planeWidth = 8;
    const planeHeight = 8;
    const cameraHeight = 1.5;
    const shadowOpacity = 0.8;
    const shadowDarkness = 3;

    // The render target that will show the shadows in the plane texture
    renderTarget.current = new WebGLRenderTarget(renderTargetSize, renderTargetSize);
    renderTarget.current.texture.generateMipmaps = false;

    // The render target that we will use to blur the first render target
    renderTargetBlur.current = new WebGLRenderTarget(renderTargetSize, renderTargetSize);
    renderTargetBlur.current.texture.generateMipmaps = false;

    // Make a plane and make it face up
    const planeGeometry = new PlaneGeometry(planeWidth, planeHeight).rotateX(Math.PI / 2);

    const planeMaterial = new MeshBasicMaterial({
      map: renderTarget.current.texture,
      opacity: shadowOpacity,
      transparent: true,
    });

    plane.current = new Mesh(planeGeometry, planeMaterial);
    // The y from the texture is flipped!
    plane.current.scale.y = -1;
    shadowGroup.current.add(plane.current);

    // The plane onto which to blur the texture
    blurPlane.current = new Mesh(planeGeometry);
    blurPlane.current.visible = false;
    shadowGroup.current.add(blurPlane.current);

    // The plane with the color of the ground
    const fillMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      opacity: 0,
      transparent: true,
    });

    fillPlane.current = new Mesh(planeGeometry, fillMaterial);
    fillPlane.current.rotateX(Math.PI);
    fillPlane.current.position.y -= 0.00001;
    shadowGroup.current.add(fillPlane.current);

    // The camera to render the depth material from
    shadowCamera.current = new OrthographicCamera(
      -planeWidth / 2,
      planeWidth / 2,
      planeHeight / 2,
      -planeHeight / 2,
      0,
      cameraHeight
    );
    // Get the camera to look up
    shadowCamera.current.rotation.x = Math.PI / 2;
    shadowGroup.current.add(shadowCamera.current);

    // Like MeshDepthMaterial, but goes from black to transparent
    depthMaterial.current = new MeshDepthMaterial();
    depthMaterial.current.userData.darkness = { value: shadowDarkness };
    depthMaterial.current.onBeforeCompile = shader => {
      shader.uniforms.darkness = depthMaterial.current.userData.darkness;
      shader.fragmentShader = `
        uniform float darkness;
        ${shader.fragmentShader.replace(
          'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
          'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );'
        )}
      `;
    };
    depthMaterial.current.depthTest = false;
    depthMaterial.current.depthWrite = false;

    horizontalBlurMaterial.current = new ShaderMaterial(HorizontalBlurShader);
    horizontalBlurMaterial.current.depthTest = false;

    verticalBlurMaterial.current = new ShaderMaterial(VerticalBlurShader);
    verticalBlurMaterial.current.depthTest = false;

    // Compile the contact shadow's shaders now, in the background where the browser
    // supports it (KHR_parallel_shader_compile), so the first frame that bakes the
    // shadow does not stop the page while they compile
    if (contactShadowEnabled) {
      const warmScene = new Scene();
      [depthMaterial.current, horizontalBlurMaterial.current, verticalBlurMaterial.current].forEach(
        material => warmScene.add(new Mesh(planeGeometry, material))
      );
      compileInBackground(renderer.current, warmScene, shadowCamera.current).catch(() => {});
    }
    compileInBackground(renderer.current, scene.current, camera.current).catch(() => {});

    // Mid-dive the dive owns the rotation; the springs sit at 0 until it ends.
    // A tilt frame reuses the baked contact shadow (it lies flat under the
    // devices), and the shadow is re-baked once the tilt has settled.
    const onRotationChange = () => {
      if (dive.current) return;
      renderFrame({ shadow: false });
      if (!contactShadowEnabled) return;
      clearTimeout(shadowSettle.current);
      shadowSettle.current = setTimeout(() => {
        if (!dive.current) renderFrame();
      }, shadowSettleDelay);
    };
    const unsubscribeX = rotationX.on('change', onRotationChange);
    const unsubscribeY = rotationY.on('change', onRotationChange);
    // Paused while another scene dives; catch up on anything that moved meanwhile
    // (the diving scene draws itself)
    // Only a scene on screen catches up at once. All of them redrawing on the frame a
    // demo closed blocked it for 70-280 ms; the rest wait for an idle moment each.
    let catchUp;
    const unsubscribeGate = subscribeRenderGate(() => {
      cancelIdle(catchUp);
      if (dive.current || !canRender(sceneId)) return;
      const box = container.current?.getBoundingClientRect();
      if (box && box.bottom > 0 && box.top < window.innerHeight) renderFrame();
      else catchUp = onIdle(() => !dive.current && renderFrame());
    });

    return () => {
      renderTarget.current.dispose();
      renderTargetBlur.current.dispose();
      removeLights(lights.current);
      cleanScene(scene.current);
      cleanRenderer(renderer.current);
      unsubscribeX();
      unsubscribeY();
      unsubscribeGate();
      cancelIdle(catchUp);
      clearTimeout(shadowSettle.current);
      if (dive.current) setActiveScene(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blurShadow = useCallback(amount => {
    blurPlane.current.visible = true;

    // Blur horizontally and draw in the renderTargetBlur
    blurPlane.current.material = horizontalBlurMaterial.current;
    blurPlane.current.material.uniforms.tDiffuse.value = renderTarget.current.texture;
    horizontalBlurMaterial.current.uniforms.h.value = amount * (1 / 256);

    renderer.current.setRenderTarget(renderTargetBlur.current);
    renderer.current.render(blurPlane.current, shadowCamera.current);

    // Blur vertically and draw in the main renderTarget
    blurPlane.current.material = verticalBlurMaterial.current;
    blurPlane.current.material.uniforms.tDiffuse.value = renderTargetBlur.current.texture;
    verticalBlurMaterial.current.uniforms.v.value = amount * (1 / 256);

    renderer.current.setRenderTarget(renderTarget.current);
    renderer.current.render(blurPlane.current, shadowCamera.current);

    blurPlane.current.visible = false;
  }, []);

  // The model's tilt: the mouse springs at rest, and mid-dive the tilt it had
  // when the dive began, easing to 0 with the dive's progress
  const applyRotation = useCallback(() => {
    const state = dive.current;
    const x = state ? state.rotation.x * (1 - state.t) : rotationX.get();
    const y = state ? state.rotation.y * (1 - state.t) : rotationY.get();
    // Never draw a non-finite tilt: it would put every screen at NaN
    modelGroup.current.rotation.x = Number.isFinite(x) ? x : 0;
    modelGroup.current.rotation.y = Number.isFinite(y) ? y : 0;
  }, [rotationX, rotationY]);

  // Handle render passes for a single frame. shadow: false reuses the last
  // baked contact shadow (tilt and screen-only changes leave it as it is).
  const renderFrame = useCallback(({ shadow = true } = {}) => {
    // Another scene is diving: this one stays still
    if (!canRender(sceneId)) return;
    const blurAmount = 5;

    // This full pass also draws the newest video frames
    screenFrame.current?.cancel();

    if (!shadow || !contactShadowEnabled) {
      applyRotation();
      renderer.current.setRenderTarget(null);
      renderer.current.render(scene.current, camera.current);
      countRender(sceneId);
      return;
    }

    // Remove the background
    const initialBackground = scene.current.background;
    scene.current.background = null;

    // Force the depthMaterial to everything
    // cameraHelper.visible = false;
    scene.current.overrideMaterial = depthMaterial.current;

    // Render to the render target to get the depths
    renderer.current.setRenderTarget(renderTarget.current);
    renderer.current.render(scene.current, shadowCamera.current);

    // And reset the override material
    scene.current.overrideMaterial = null;

    blurShadow(blurAmount);

    // A second pass to reduce the artifacts
    // (0.4 is the minimum blur amout so that the artifacts are gone)
    blurShadow(blurAmount * 0.4);

    // Reset and render the normal scene
    renderer.current.setRenderTarget(null);
    scene.current.background = initialBackground;

    applyRotation();

    renderer.current.render(scene.current, camera.current);
    countRender(sceneId);
  }, [applyRotation, blurShadow, sceneId]);

  // A new video frame changes only the screen, so skip the shadow passes.
  // Anything that moves the model still goes through renderFrame.
  const renderScreen = useCallback(() => {
    if (!renderer.current || !canRender(sceneId)) return;
    // The dive already drew this frame (with the newest video frame): a second
    // full-window draw would only double the frame's cost
    const now = frameTime();
    if (dive.current && now !== null && dive.current.drawnAt === now) return;
    applyRotation();
    renderer.current.setRenderTarget(null);
    renderer.current.render(scene.current, camera.current);
    countRender(sceneId);
  }, [applyRotation, sceneId]);

  // Several videos in one scene each report new frames; draw the scene once per frame
  const requestScreenRender = useCallback(() => {
    if (!screenFrame.current) screenFrame.current = createFrameCoalescer(renderScreen);
    screenFrame.current.request();
  }, [renderScreen]);

  useEffect(() => () => screenFrame.current?.cancel(), []);

  // The devices' outline at rest (untilted), as fractions of the canvas box. Measured
  // once every device has finished its reveal; a resize or a dive clears it.
  const restOutline = useRef(null);
  // Re-reads the mouse against the devices (set while the tilt listener is on)
  const requestTilt = useRef(null);

  const measureRestOutline = useCallback(() => {
    const group = modelGroup.current;
    if (!group || !camera.current || !canvas.current) return null;
    if (!models.every((_, index) => introDone.current[index])) return null;
    const { x, y } = group.rotation;
    group.rotation.set(0, 0, 0);
    scene.current.updateMatrixWorld(true);
    const box = new Box3().setFromObject(group);
    group.rotation.x = x;
    group.rotation.y = y;
    scene.current.updateMatrixWorld(true);
    if (box.isEmpty()) return null;
    const corners = [];
    for (const cx of [box.min.x, box.max.x])
      for (const cy of [box.min.y, box.max.y])
        for (const cz of [box.min.z, box.max.z]) corners.push(new Vector3(cx, cy, cz));
    const rect = projectRect(corners, camera.current, { x: 0, y: 0, width: 1, height: 1 });
    restOutline.current = rect;
    return rect;
  }, [models]);

  // Tilt toward the mouse only while it is right next to the devices; anywhere else
  // they face straight ahead. Read once per frame, so a fast mouse never queues work.
  useEffect(() => {
    if (!isInViewport || reduceMotion) return;
    let frame;
    let pointer = null;
    let lastTarget = { x: rotationX.get(), y: rotationY.get() };

    const update = () => {
      frame = undefined;
      // The dive holds the tilt; the mouse takes over again after endDive
      if (dive.current) return;
      let targetX = 0;
      let targetY = 0;
      const outline = restOutline.current ?? measureRestOutline();
      if (pointer && outline && canvas.current) {
        const box = canvas.current.getBoundingClientRect();
        const rect = {
          x: box.x + outline.x * box.width,
          y: box.y + outline.y * box.height,
          width: outline.width * box.width,
          height: outline.height * box.height,
        };
        const margin = tiltMargin;
        const inside =
          pointer.x >= rect.x - margin &&
          pointer.x <= rect.x + rect.width + margin &&
          pointer.y >= rect.y - margin &&
          pointer.y <= rect.y + rect.height + margin;
        if (inside) {
          const nx = (pointer.x - (rect.x + rect.width / 2)) / (rect.width / 2 + margin);
          const ny = (pointer.y - (rect.y + rect.height / 2)) / (rect.height / 2 + margin);
          targetY = MathUtils.clamp(nx, -1, 1) * maxTilt;
          targetX = MathUtils.clamp(ny, -1, 1) * maxTilt;
        }
      }
      // A spring set again to the value it rests on can emit a NaN frame: set it only
      // when the target moves
      if (targetY !== lastTarget.y) rotationY.set(targetY);
      if (targetX !== lastTarget.x) rotationX.set(targetX);
      lastTarget = { x: targetX, y: targetY };
    };

    const request = () => {
      if (frame === undefined) frame = requestAnimationFrame(update);
    };
    const onMove = event => {
      pointer = { x: event.clientX, y: event.clientY };
      request();
    };
    const onLeave = () => {
      pointer = null;
      request();
    };
    const onResize = () => {
      restOutline.current = null;
    };

    requestTilt.current = request;
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    window.addEventListener('resize', onResize);
    // Scrolling moves the devices under a still mouse
    window.addEventListener('scroll', request, { passive: true });

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (requestTilt.current === request) requestTilt.current = null;
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', request);
      // Out of view: settle straight, so it comes back facing forward
      if (!dive.current) {
        if (rotationX.get() !== 0) rotationX.set(0);
        if (rotationY.get() !== 0) rotationY.set(0);
      }
    };
  }, [isInViewport, measureRestOutline, reduceMotion, rotationX, rotationY]);

  // ---- Dive ----

  // A screen's world-space face, under the model's current transforms
  const getScreenFace = useCallback(index => {
    const node = screenNodes.current[index];
    if (!node) return null;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const viewer = dive.current?.rest.position ?? camera.current.position;
    return screenCornersFromBox(node.geometry.boundingBox, node.matrixWorld, viewer);
  }, []);

  // The rest and fitted camera poses for a dive into `index`, computed once per
  // dive with the model untilted, since the dive ends with the tilt at 0
  const getDivePoses = useCallback(
    index => {
      const state = dive.current;
      const key = diveTarget === 'all' ? 'all' : index;
      if (state.poses.has(key)) return state.poses.get(key);

      const group = modelGroup.current;
      const { x, y } = group.rotation;
      group.rotation.set(0, 0, 0);
      scene.current.updateMatrixWorld(true);
      // A landing rect is the first (main) screen's frame: fit that screen alone
      const faces =
        diveTarget === 'all' && !state.landing
          ? screenNodes.current.map((_, i) => getScreenFace(i)).filter(Boolean)
          : [getScreenFace(state.landing ? 0 : index)].filter(Boolean);
      group.rotation.x = x;
      group.rotation.y = y;
      scene.current.updateMatrixWorld(true);
      if (!faces.length) return null;

      const face = faces.length > 1 ? unionScreens(faces) : faces[0];
      const { viewport, rest, landing } = state;
      // With a landing rect (the demo's own device frames) the screens end exactly on
      // it, framed by the view that lands on that rect; otherwise they cover the window
      const fit = fitCameraToScreen({
        corners: face.corners,
        center: landing ? null : face.center,
        normal: face.normal,
        up: face.up,
        fov: camera.current.fov,
        aspect: landing ? landing.width / landing.height : viewport.width / viewport.height,
        fill: landing ? 1 : undefined,
        contain: !!landing,
      });

      // The fit frames the screens' shared plane; a screen in front of it (the phone)
      // projects larger. Correct against the screens as the camera actually draws them.
      if (landing) refineLanding(fit, faces, camera.current, landing);

      // Other devices with a frame of their own move onto it as the camera lands
      const followers = [];
      if (landing) {
        group.rotation.set(0, 0, 0);
        scene.current.updateMatrixWorld(true);
        state.followerRects.forEach((rect, i) => {
          const index = i + 1;
          const node = screenNodes.current[index];
          const root = node && deviceRoot(node, group);
          if (!root || !rect) return;
          followers.push(
            placeFollower({
              root,
              node,
              fit,
              sourceCamera: camera.current,
              landing,
              rect,
              viewer: rest.position,
            })
          );
        });
        group.rotation.x = x;
        group.rotation.y = y;
        scene.current.updateMatrixWorld(true);
      }

      // At rest the camera looks straight ahead: aim it at the point level with the target
      const forward = new Vector3(0, 0, -1).applyQuaternion(rest.quaternion);
      const ahead = forward.dot(new Vector3().subVectors(fit.target, rest.position));
      const restPose = {
        position: rest.position.clone(),
        target: rest.position.clone().addScaledVector(forward, ahead),
        up: new Vector3(0, 1, 0).applyQuaternion(rest.quaternion),
      };
      const poses = { rest: restPose, fit, followers };
      state.poses.set(key, poses);
      return poses;
    },
    [diveTarget, getScreenFace]
  );

  // Pose the camera and view offset for the dive's current progress, and draw it
  const drawDive = useCallback(() => {
    const state = dive.current;
    const cam = camera.current;
    const poses = getDivePoses(state.index);

    if (poses) {
      const pose = interpolatePose(poses.rest, poses.fit, state.t, state.pose);
      cam.position.copy(pose.position);
      cam.up.copy(pose.up);
      cam.lookAt(pose.target);
      poses.followers?.forEach(({ root, start, end }) => {
        root.position.lerpVectors(start.position, end.position, state.t);
        root.scale.lerpVectors(start.scale, end.scale, state.t);
      });
      state.moved = poses.followers;
    }

    // Early in the flight, while everything moves, the first screen turns from its recording
    // into the demo's own first view: the camera arrives at the picture the demo opens with
    const cover = screenNodes.current[0]?.userData.cover;
    if (cover?.userData.still) {
      cover.material.opacity = MathUtils.smoothstep(state.t, COVER_FROM, COVER_TO);
    }

    // The rect the camera's full view lands on grows from the model's old box to the
    // window; the canvas shows the window's part of it. setViewOffset sets the aspect.
    const { viewport } = state;
    const frame = lerpViewOffset(state.startRect, state.landing ?? viewport, state.t, state.frame);
    cam.setViewOffset(
      frame.width,
      frame.height,
      viewport.x - frame.x,
      viewport.y - frame.y,
      viewport.width,
      viewport.height
    );

    state.drawnAt = frameTime();
    // The contact shadow only changes when the model's tilt does
    if (state.rotating) {
      renderFrame();
    } else {
      screenFrame.current?.cancel();
      applyRotation();
      renderer.current.setRenderTarget(null);
      renderer.current.render(scene.current, cam);
      countRender(sceneId);
    }
  }, [applyRotation, getDivePoses, renderFrame, sceneId]);

  // Size the fixed container and the renderer to the window
  const fitDiveViewport = useCallback(() => {
    const element = container.current;
    const state = dive.current;
    Object.assign(element.style, {
      position: 'fixed',
      inset: '0',
      width: '',
      height: '',
      zIndex: diveZIndex,
    });

    // A transformed ancestor would anchor a fixed box to itself: pin it to the window by hand
    const box = element.getBoundingClientRect();
    if (Math.abs(box.x) > 0.5 || Math.abs(box.y) > 0.5) {
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      Object.assign(element.style, {
        inset: 'auto',
        left: `${-box.x}px`,
        top: `${-box.y}px`,
        width: `${width}px`,
        height: `${height}px`,
      });
    }

    const viewport = { x: 0, y: 0, width: element.clientWidth, height: element.clientHeight };
    const resized =
      !state.viewport ||
      state.viewport.width !== viewport.width ||
      state.viewport.height !== viewport.height;
    // A resize moves the demo's frames too: the landing rect no longer holds
    if (resized && state.viewport) {
      state.landing = null;
      state.moved?.forEach(({ root, start }) => {
        root.position.copy(start.position);
        root.scale.copy(start.scale);
      });
      state.moved = null;
    }
    state.viewport = viewport;
    if (resized) state.poses.clear();

    sizeRenderer(renderer.current, viewport.width, viewport.height);
  }, []);

  const getScreenRect = useCallback(
    (index = 0) => {
      // Unmounted (a layout change remounts the scene): no rect
      if (!canvas.current || !camera.current || !screenNodes.current[index]) return null;
      scene.current.updateMatrixWorld(true);
      const face = getScreenFace(index);
      let viewport = dive.current?.viewport;
      if (!viewport) {
        const box = canvas.current.getBoundingClientRect();
        viewport = { x: box.x, y: box.y, width: box.width, height: box.height };
      }
      return projectRect(face.corners, camera.current, viewport);
    },
    [getScreenFace]
  );

  // landing: where the first screen should end, in window px (its frame in the demo);
  // without one the screens grow to cover the window
  // followers: for the devices after the first, the rects their screens should end on
  const beginDive = useCallback(({ landing = null, followers = [] } = {}) => {
    if (dive.current || !renderer.current) return;
    const element = container.current;
    const box = element.getBoundingClientRect();
    const { rotation } = modelGroup.current;
    const cam = camera.current;

    dive.current = {
      startRect: { x: box.x, y: box.y, width: box.width, height: box.height },
      savedStyle: Object.fromEntries(divedStyleKeys.map(key => [key, element.style[key]])),
      lifted: liftStackingAncestors(element),
      rotation: { x: rotation.x, y: rotation.y },
      rotating: Math.abs(rotation.x) + Math.abs(rotation.y) > 1e-5,
      rest: {
        position: cam.position.clone(),
        quaternion: cam.quaternion.clone(),
        up: cam.up.clone(),
      },
      poses: new Map(),
      // Reused every frame, so a dive allocates nothing per frame
      pose: { position: new Vector3(), target: new Vector3(), up: new Vector3() },
      frame: { x: 0, y: 0, width: 0, height: 0 },
      viewport: null,
      landing: landing && landing.width > 0 && landing.height > 0 ? landing : null,
      followerRects: followers,
      moved: null,
      t: 0,
      index: 0,
    };

    // The dive now holds the tilt; park the springs at 0 so nothing swings back after
    rotationX.jump(0);
    rotationY.jump(0);

    setActiveScene(sceneId);
    fitDiveViewport();
    // Draw now, in the same task as the resize, so no stretched or empty frame paints
    drawDive();
  }, [drawDive, fitDiveViewport, rotationX, rotationY, sceneId]);

  // A dive is likely (the pointer is on the device, or it has focus): grow the buffer now
  const releaseTimer = useRef();
  const diveIntent = useRef(false);
  const growTimer = useRef();
  const prepareDive = useCallback(() => {
    diveIntent.current = true;
    clearTimeout(releaseTimer.current);
    clearTimeout(growTimer.current);
    const grow = () => {
      if (!diveIntent.current || dive.current || !renderer.current || !canRender(sceneId)) {
        return;
      }
      const wait = scrollQuietFor();
      if (wait > 0) {
        growTimer.current = setTimeout(grow, wait);
        return;
      }
      if (growForDive(renderer.current)) renderFrame({ shadow: false });
    };
    grow();
  }, [renderFrame, sceneId]);

  // Shrinks a grown buffer back to the box once no dive is likely: the scene is back on
  // the page (no demo over it) and the pointer has left the device
  const scheduleShrink = useCallback(() => {
    clearTimeout(releaseTimer.current);
    releaseTimer.current = setTimeout(() => {
      const element = container.current;
      if (dive.current || !renderer.current || !element) return;
      if (diveIntent.current || !canRender(sceneId) || scrollQuietFor() > 0) {
        scheduleShrink();
        return;
      }
      const { clientWidth, clientHeight } = element;
      const size = renderer.current.getSize(sizeScratch);
      if (size.x === clientWidth && size.y === clientHeight) return;
      sizeRenderer(renderer.current, clientWidth, clientHeight);
      renderFrame({ shadow: false });
    }, diveReleaseDelay);
  }, [renderFrame, sceneId]);

  // No dive after all (the pointer left, or focus moved on)
  const releaseDive = useCallback(() => {
    diveIntent.current = false;
    scheduleShrink();
  }, [scheduleShrink]);
  useEffect(
    () => () => {
      clearTimeout(releaseTimer.current);
      clearTimeout(growTimer.current);
    },
    []
  );

  const setDiveProgress = useCallback(
    (t, index = 0) => {
      const state = dive.current;
      if (!state) return;
      state.t = MathUtils.clamp(t, 0, 1);
      state.index = index;
      drawDive();
    },
    [drawDive]
  );

  // holdGate: a render-gate id to leave active afterwards (a full-window demo is still
  // up), so the other scenes stay paused instead of all redrawing at once
  const endDive = useCallback(({ holdGate = null } = {}) => {
    const state = dive.current;
    if (!state) return;

    // Hand the tilt the dive is showing back to the springs, so a close that ends
    // before t = 1 (a reverse close ends at 0) keeps it instead of snapping to 0
    rotationX.jump(state.rotation.x * (1 - state.t));
    rotationY.jump(state.rotation.y * (1 - state.t));
    // Then settle toward wherever the mouse is now (straight, unless it is on them)
    restOutline.current = null;
    requestAnimationFrame(() => requestTilt.current?.());

    // Devices moved onto their frames go back where they stood
    state.moved?.forEach(({ root, start }) => {
      root.position.copy(start.position);
      root.scale.copy(start.scale);
    });
    const cover = screenNodes.current[0]?.userData.cover;
    if (cover?.userData.still) cover.material.opacity = 0;

    const element = container.current;
    Object.assign(element.style, state.savedStyle);
    state.lifted.forEach(([node, zIndex]) => (node.style.zIndex = zIndex));

    const cam = camera.current;
    cam.clearViewOffset();
    cam.position.copy(state.rest.position);
    cam.quaternion.copy(state.rest.quaternion);
    cam.up.copy(state.rest.up);

    const { clientWidth, clientHeight } = element;
    // The buffer stays at the window's size under the box: shrinking it now would block
    // the page as long as growing it did, at the handover or as a close sets off.
    // releaseDive shrinks it once the scene is back and the visitor has moved on.
    const { style } = renderer.current.domElement;
    style.width = `${clientWidth}px`;
    style.height = `${clientHeight}px`;
    snapToPixelGrid(renderer.current.domElement);
    cam.aspect = clientWidth / clientHeight;
    cam.updateProjectionMatrix();
    scheduleShrink();

    // Other scenes redraw on the gate change; this one redraws once, untilted
    setActiveScene(holdGate ? sceneId : null);
    dive.current = null;
    renderFrame();
    if (holdGate) setActiveScene(holdGate);
  }, [renderFrame, rotationX, rotationY, scheduleShrink, sceneId]);

  useImperativeHandle(
    ref,
    () => {
      const handle = {
        getScreenRect,
        beginDive,
        prepareDive,
        releaseDive,
        setDiveProgress,
        endDive,
        // Readies the picture the first screen turns into on the way in (see drawDive)
        prepareStill: src => screenNodes.current[0]?.userData.prepareStill?.(src),
        // The id this scene uses with the render gate
        sceneId,
        // Loaded, and every device has finished its reveal: safe to dive into
        isReady: () =>
          !!canvas.current &&
          !!renderer.current &&
          models.every((_, index) => introDone.current[index]),
        isMounted: () => !!canvas.current,
        // Hides the canvas under a full-window demo without changing layout
        setHidden: hidden => {
          if (container.current) container.current.style.visibility = hidden ? 'hidden' : '';
        },
      };
      // Test probe only: e2e tests set window.__diveProbe to reach the handle
      if (typeof window !== 'undefined' && window.__diveProbe) {
        container.current.__diveHandle = handle;
      }
      return handle;
    },
    [
      beginDive,
      endDive,
      getScreenRect,
      models,
      prepareDive,
      releaseDive,
      sceneId,
      setDiveProgress,
    ]
  );

  // Handle window resize
  useEffect(() => {
    // The size last drawn here: a phone's address bar fires resize without changing it
    let drawn = '';
    let deferred;
    const handleResize = () => {
      cancelIdle(deferred);
      if (!container.current) return;

      if (dive.current) {
        drawn = '';
        fitDiveViewport();
        drawDive();
        return;
      }

      const { clientWidth, clientHeight } = container.current;

      // A demo is up or closing over this scene, so a redraw is refused. Resizing the
      // buffer clears it: the device vanished from under the closing demo and popped back
      // once it was gone. Fit the box and the camera only; the buffer follows afterwards.
      if (!canRender(sceneId)) {
        drawn = '';
        const { style } = renderer.current.domElement;
        style.width = `${clientWidth}px`;
        style.height = `${clientHeight}px`;
        snapToPixelGrid(renderer.current.domElement);
        camera.current.aspect = clientWidth / clientHeight;
        camera.current.updateProjectionMatrix();
        scheduleShrink();
        return;
      }

      // A window moved to another display changes the device pixel ratio
      const size = `${clientWidth} ${clientHeight} ${window.devicePixelRatio}`;
      if (size === drawn) return;
      // All the scenes redrawing on one frame blocked it: those off screen each wait for
      // an idle moment, keeping their last picture until then
      const box = container.current.getBoundingClientRect();
      if (drawn && (box.bottom <= 0 || box.top >= window.innerHeight)) {
        drawn = 'stale';
        deferred = onIdle(redraw);
        return;
      }
      redraw();
    };

    const redraw = () => {
      if (!container.current) return;
      // A demo or a dive took over meanwhile
      if (dive.current || !canRender(sceneId)) {
        handleResize();
        return;
      }
      const { clientWidth, clientHeight } = container.current;
      drawn = `${clientWidth} ${clientHeight} ${window.devicePixelRatio}`;
      sizeRenderer(renderer.current, clientWidth, clientHeight);
      camera.current.aspect = clientWidth / clientHeight;
      camera.current.updateProjectionMatrix();

      renderFrame();
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    // A scroll by a fraction of a CSS px (a phone scrolls in device px) or a layout shift
    // above moves the canvas off the pixel grid again: re-snap once the page is still
    let snapTimer;
    const snapCanvas = () => snapToPixelGrid(canvas.current);
    const onScroll = () => {
      clearTimeout(snapTimer);
      snapTimer = setTimeout(snapCanvas, 150);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    // A layout shift with no scroll (a section above growing as its content loads, the
    // Casa section settling) moves it too: a change in the page's height re-snaps it. The
    // container can also change size with no window resize: the drawing buffer is sized
    // to it again, or it stays at the old size, stretched. Neither during a dive, which
    // sizes the canvas itself (redrawing there cost the opening a frame).
    let resizeFrame;
    const layoutObserver = new ResizeObserver(entries => {
      if (dive.current) return;
      onScroll();
      if (entries.some(entry => entry.target !== document.body)) {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(handleResize);
      }
    });
    layoutObserver.observe(document.body);
    if (container.current) layoutObserver.observe(container.current);

    return () => {
      clearTimeout(snapTimer);
      cancelAnimationFrame(resizeFrame);
      cancelIdle(deferred);
      layoutObserver.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', handleResize);
    };
  }, [drawDive, fitDiveViewport, renderFrame, scheduleShrink, sceneId]);

  return (
    <div
      className={classes(styles.model, className)}
      data-loaded={loaded}
      style={cssProps({ delay: numToMs(showDelay) }, style)}
      ref={container}
      role="img"
      aria-label={alt}
      {...rest}
    >
      <canvas className={styles.canvas} ref={canvas} />
      {models.map((model, index) => (
        <Device
          key={JSON.stringify(model.position)}
          renderer={renderer}
          modelGroup={modelGroup}
          show={show}
          renderFrame={renderFrame}
          requestScreenRender={requestScreenRender}
          container={container}
          sceneId={sceneId}
          isInPlayZone={isInPlayZone}
          isNearViewport={isNearViewport}
          index={index}
          screenNodes={screenNodes}
          introDone={introDone}
          setLoaded={setLoaded}
          onLoad={onLoad}
          model={model}
        />
      ))}
    </div>
  );
});

const Device = ({
  renderer,
  model,
  modelGroup,
  renderFrame,
  requestScreenRender,
  container,
  sceneId,
  isInPlayZone,
  isNearViewport,
  index,
  screenNodes,
  introDone,
  setLoaded,
  onLoad,
  show,
}) => {
  const [loadDevice, setLoadDevice] = useState();
  const placeholderScreen = useRef();
  const screenNode = useRef();
  const statusTint = useRef();
  // The clock and icons on it, and the dimmed parts (battery outline)
  const statusGlyphs = useRef({});
  const videoShown = useRef(false);
  // Swaps the screen from its still to the recording; called on the first frame played
  const showVideo = useRef();
  const stillFailed = useRef(false);
  const placeholderFaded = useRef(false);
  const [screenVideo, setScreenVideo] = useState();
  // The heavy screen media (the sharp still, the recording) waits for the visitor to
  // engage with the page (scroll, touch, key) or for the device to be shown: the scene
  // itself is warmed while the intro is read, but its MB of demo footage is not
  const engaged = useEngaged();
  const [shown] = useState(() => {
    let resolve;
    const promise = new Promise(r => (resolve = r));
    return { promise, resolve };
  });
  // Settles once the full-resolution still is on the screen, or failed to load
  const [stillApplied] = useState(() => {
    let resolve;
    const promise = new Promise(r => (resolve = r));
    return { promise, resolve };
  });

  // The status bar takes the colour of the top of the page, as Safari tints it: one
  // average of the still's top rows, set once, so it holds steady while a recording
  // scrolls the page under it (sampling the live picture striped it like a barcode)
  const tintFrom = texture => {
    const tint = statusTint.current;
    const image = texture?.image;
    if (!tint || !image?.width) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, image.width, Math.max(1, image.height * 0.012), 0, 0, 16, 1);
      const data = context.getImageData(0, 0, 16, 1).data;
      const rgb = [0, 1, 2].map(c => {
        let sum = 0;
        for (let i = c; i < data.length; i += 4) sum += data[i];
        return sum / 16 / 255;
      });
      tint.material.color = new Color().setRGB(...rgb, SRGBColorSpace);
      // Black glyphs on a light bar, white on a dark one, as iOS does
      const [r, g, b] = rgb;
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
      const { bright, dim } = statusGlyphs.current;
      bright?.material.color.set(light ? 0x000000 : 0xf2f2f4);
      dim?.material.color.set(light ? 0x8e8e93 : 0x6c6c72);
    } catch {
      // A tainted or undecodable image: keep the dark default
    }
  };

  const fadeOutPlaceholder = () => {
    if (placeholderFaded.current || !placeholderScreen.current) return;
    placeholderFaded.current = true;
    animate(1, 0, {
      onUpdate: value => {
        placeholderScreen.current.material.opacity = value;
        // Only the screen changes: the shadow stays as baked
        renderFrame({ shadow: false });
      },
    });
  };

  useEffect(() => {
    // Sends a still to the GPU (with its mipmaps), once
    const uploadScreenTexture = texture => {
      if (texture.userData.uploaded) return;
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = Math.min(
        maxScreenAnisotropy,
        renderer.current.capabilities.getMaxAnisotropy()
      );
      // Mipmapped, so a still drawn smaller than its pixels stays crisp instead of
      // shimmering (and the anisotropy above has levels to work with)
      texture.generateMipmaps = true;
      texture.minFilter = LinearMipmapLinearFilter;

      // Decode the texture to prevent jank on first render
      renderer.current.initTexture(texture);
      texture.userData.uploaded = true;
    };

    const applyScreenTexture = async (texture, node) => {
      uploadScreenTexture(texture);
      node.material.color = new Color(0xffffff);
      node.material.transparent = true;
      node.material.map = texture;
      // A material already drawn without a map needs a new shader to sample one
      node.material.needsUpdate = true;
      tintFrom(texture);
    };

    // Generate promises to await when ready
    const load = async () => {
      const { texture, position, url } = model;
      let loadFullResTexture;

      // The sharp still is fetched and decoded now, while the scene is mounted a viewport
      // ahead, not once the device is on screen: decoded on reveal, it left the screen
      // black for seconds on a phone, often until the section had scrolled away
      // Not before the visitor engages, though (engagement.js): until then the
      // placeholder is all a warmed scene fetches
      const stillTexture = Promise.race([whenEngaged(), shown.promise])
        .then(() => resolveSrcFromSrcSet(texture))
        .then(loadScreenTexture);
      stillTexture.catch(() => {});

      const [placeholder, gltf] = await Promise.all([
        loadScreenTexture(texture.placeholder),
        modelLoader.loadAsync(url),
      ]);
      let placeholderApplied;

      gltf.scene.traverse(node => {
        // Models built by scripts/build-device-models.mjs carry their own finishes
        if (node.material && !node.material.userData?.authored) {
          node.material.color = new Color(0x1f2025);
        }

        if (node.name === 'StatusGlyphs') statusGlyphs.current.bright = node;
        // A real Mac recording carries its own menu bar: the model's would show a second one
        if (model.video?.ownMenuBar && (node.name === 'MenuGlyphs' || node.name === 'MenuGlyphsDim')) {
          node.visible = false;
        }
        if (node.name === 'StatusGlyphsDim') statusGlyphs.current.dim = node;

        if (node.name === MeshType.StatusTint) {
          // Dark until the screen has a picture to take its colour from
          node.material = new MeshBasicMaterial({ color: 0x1c1c1f, toneMapped: false });
          // A flat colour, not a picture: drop the top-row UVs' map entirely
          node.material.map = null;
          statusTint.current = node;
        }

        if (node.name === MeshType.Screen) {
          // A screen emits its own light: unlit, so the scene's lights neither dim its
          // colours (they rendered at ~80%) nor lift its blacks with a rough-plastic sheen
          node.material = sharpenScreenMaterial(
            new MeshBasicMaterial({
              color: 0x1f2025,
              side: node.material.side,
              toneMapped: false,
            })
          );
          screenNode.current = node;
          screenNodes.current[index] = node;

          // Create a copy of the screen mesh so we can fade it out
          // over the full resolution screen texture
          placeholderScreen.current = node.clone();
          placeholderScreen.current.material = sharpenScreenMaterial(node.material.clone());
          node.parent.add(placeholderScreen.current);
          placeholderScreen.current.material.opacity = 1;
          placeholderScreen.current.position.z += 0.001;

          // Its fade done, the same mesh serves the dive (drawDive): see prepareStill
          const cover = placeholderScreen.current;
          node.userData.cover = cover;
          node.userData.prepareStill = async src => {
            if (cover.userData.still === src) return;
            const texture = await loadScreenTexture(src);
            if (!renderer.current || cover.material.opacity > 0) return;
            await applyScreenTexture(texture, cover);
            cover.userData.still = src;
          };

          // The 20 px placeholder, stretched across the screen, read as a blurred film
          // over the device until the still arrived. Show the screen as off (black)
          // instead, and fade the sharp still in from it. The placeholder stays mapped so
          // the textured screen shader is compiled ahead (below); black times any picture
          // is black. Its average colour still tints the phone's status bar.
          placeholderApplied = applyScreenTexture(placeholder, placeholderScreen.current).then(
            () => placeholderScreen.current?.material.color.setHex(screenOffColor)
          );

          loadFullResTexture = async () => {
            try {
              const fullSize = await stillTexture;
              await applyScreenTexture(fullSize, node);
            } catch {
              // Keep the placeholder; a screen recording may still take over
              stillFailed.current = true;
              return;
            } finally {
              stillApplied.resolve();
            }

            fadeOutPlaceholder();
          };
        }
      });

      // Every shader the device draws with (its finishes, the screen with and without a
      // still) compiles before it joins the scene, in the background where the browser
      // supports it. Compiled on its first frame instead, each one stalled the page for
      // tens of ms just as the device scrolled in.
      await placeholderApplied;
      const scene = modelGroup.current.parent ?? modelGroup.current;
      await compileInBackground(renderer.current, gltf.scene, compileCamera, scene).catch(() => {});
      modelGroup.current.add(gltf.scene);

      // The device's vertex buffers and its sharp still go to the GPU now, in a pause in
      // the scrolling, while the scene is still hidden. Left to the first frame the device
      // shows on, they held that frame up as each section scrolled in: the buffers'
      // upload (~25 ms a scene) and a 2560 px still with its mipmaps (~30 ms).
      // Ends at once if the scene unmounts; waits while another scene dives
      const whenQuiet = work =>
        whenScrollQuiet(
          () => renderer.current && work(),
          () => !renderer.current || canRender(sceneId)
        );
      // A first draw uploads every buffer it uses, and readies the contact shadow's
      // passes (its targets and depth and blur programs) too
      whenQuiet(() => renderFrame());
      stillTexture?.then(
        fullSize => whenQuiet(() => uploadScreenTexture(fullSize)),
        () => {}
      );

      const targetPosition = new Vector3(position.x, position.y, position.z);

      if (model.scale) gltf.scene.scale.setScalar(model.scale);

      // Each device loads at rest, where it stays: no spring up or lid swing as its
      // section scrolls in
      gltf.scene.position.set(...targetPosition.toArray());

      return { loadFullResTexture };
    };

    setLoadDevice({ start: load });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch, parse and compile as soon as the scene mounts (the section mounts it a
  // viewport ahead, while the page is idle); only the reveal waits for show
  const loading = useRef();
  useEffect(() => {
    if (!loadDevice || loading.current) return;
    loading.current = loadDevice.start();
    loading.current
      .then(() => {
        // Counts devices ready to reveal: scripts/capture-3d.mjs waits on it
        const element = container.current;
        if (element) element.dataset.devicesReady = Number(element.dataset.devicesReady ?? 0) + 1;
      })
      .catch(() => {});
    // container is a ref object (stable); listed for the lint rule
  }, [loadDevice, container]);

  useEffect(() => {
    if (!loadDevice || !show) return;

    const onModelLoad = async () => {
      shown.resolve();
      loading.current ??= loadDevice.start();
      const { loadFullResTexture } = await loading.current;

      setLoaded(true);
      onLoad?.();

      introDone.current[index] = true;
      renderFrame();

      await loadFullResTexture();
      renderFrame();
    };

    startTransition(() => {
      onModelLoad();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDevice, show]);

  // Screen recording: built up front with preload none, so nothing downloads yet
  useEffect(() => {
    if (!model.video) return;

    // A phone-sized viewport plays the laptop loops' Lanczos-scaled copies (screen-video.js).
    // No poster: the element is hidden (the still is what shows until a frame plays), and
    // a poster attribute downloads at once, before anyone has scrolled to the device.
    // eslint-disable-next-line no-unused-vars
    const { poster, ...clip } = screenClip(model.video);
    const screen = createScreenVideo(clip);
    const { video } = screen;
    let disposed = false;

    // In the DOM but visually hidden: Safari will not decode a display:none video.
    // A playlist has a second (standby) element; data-screen marks the one on screen.
    for (const element of screen.elements) {
      element.className = styles.screenVideo;
      element.setAttribute('aria-hidden', 'true');
      element.tabIndex = -1;
      container.current.appendChild(element);
    }
    if (model.video.id) video.dataset.screen = model.video.id;
    const unsubscribeSwap = screen.onSwap((next, previous) => {
      if (!previous.dataset.screen) return;
      next.dataset.screen = previous.dataset.screen;
      if (previous.dataset.shown) next.dataset.shown = previous.dataset.shown;
      delete previous.dataset.screen;
      delete previous.dataset.shown;
    });

    // Keep the still until the video has a frame to show, and never swap
    // before the still itself is in (it would overwrite the video)
    // A video map draws with its own shader (it decodes the video's sRGB itself): compile
    // it in the background before the swap, so the swap frame does not wait on it
    const warmVideoShader = () => {
      const node = screenNode.current;
      if (disposed || !node || stillFailed.current) return;
      // A clone drops onBeforeCompile: re-apply the screen's sharpening, or this would
      // warm a different shader from the one the swap draws with
      const material = sharpenScreenMaterial(node.material.clone());
      material.map = screen.texture;
      const scene = modelGroup.current?.parent;
      if (!scene) return;
      return compileInBackground(
        renderer.current,
        new Mesh(node.geometry, material),
        compileCamera,
        scene
      );
    };

    // The still stays on until the recording has played a frame. It used to swap on
    // loadeddata, but iOS Safari hands WebGL a black frame from a video that has loaded
    // and not played: a screen whose clip was waiting for a playback slot, or whose play()
    // was refused, sat black instead of showing its still.
    let swapping = false;
    const onFirstFrame = () => {
      if (swapping) return;
      swapping = true;
      stillApplied.promise.then(warmVideoShader).then(() => {
        if (disposed || !screenNode.current) return;
        const { material } = screenNode.current;
        if (stillFailed.current) {
          // No still was applied: the screen still has its dark tint and no map
          material.color = new Color(0xffffff);
          material.needsUpdate = true;
        }
        // Same sampling as the stills: mipmapped (screen-video.js) plus anisotropy for the tilt
        screen.texture.anisotropy = Math.min(
          maxScreenAnisotropy,
          renderer.current.capabilities.getMaxAnisotropy()
        );
        material.map = screen.texture;
        // A video map needs its own program: three decodes a video's sRGB in the shader
        // (DECODE_VIDEO_TEXTURE), and only when the program is built. Swapped in under the
        // still's program, the video drew without that decode, washed out (about 60% of its
        // saturation, 70% of its contrast). warmVideoShader has compiled this program already,
        // so the rebuild is a cache hit, not a stall.
        material.needsUpdate = true;
        videoShown.current = true;
        // The element on screen now: a playlist may have swapped since the mount
        screen.video.dataset.shown = 'true';
        if (stillFailed.current) fadeOutPlaceholder();
        else requestScreenRender();
      });
    };

    showVideo.current = onFirstFrame;
    setScreenVideo(screen);

    return () => {
      disposed = true;
      showVideo.current = null;
      unsubscribeSwap();
      screen.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Near the viewport, once the visitor has engaged: let the browser start buffering
  useEffect(() => {
    if (!screenVideo || !isNearViewport || !engaged) return;
    const { video, texture } = screenVideo;
    // Once a frame is in, its texture goes to the GPU in a pause in the scrolling: the
    // first upload allocates a 1920 px texture and its mipmaps, which held up the frame
    // the clip started playing on (the reveal). Not shown until the clip plays a frame.
    let cancelled = false;
    const warmTexture = () =>
      whenScrollQuiet(
        () => {
          if (cancelled || !renderer.current || texture.userData.warmed) return;
          texture.userData.warmed = true;
          texture.needsUpdate = true;
          renderer.current.initTexture(texture);
        },
        () => cancelled || !renderer.current || canRender(sceneId)
      );
    if (video.readyState >= 2) warmTexture();
    else video.addEventListener('loadeddata', warmTexture, { once: true });
    if (video.preload !== 'auto') {
      video.preload = 'auto';
      // Some browsers keep a preload="none" element idle until load() is called
      if (video.paused && video.readyState === 0) video.load();
    }
    return () => {
      cancelled = true;
      video.removeEventListener('loadeddata', warmTexture);
    };
    // renderer is a ref object (stable); listed for the lint rule
  }, [screenVideo, isNearViewport, engaged, sceneId, renderer]);

  // Play only while on screen, the tab is visible, the scene may render and a slot is free
  useEffect(() => {
    if (!screenVideo) return;

    // The element on screen: a playlist swaps it at each clip's end (screen-video.js)
    let video = screenVideo.video;
    const slotId = `${sceneId}:${index}`;
    const hasVideoFrameCallback = 'requestVideoFrameCallback' in video;
    let generation = 0;
    let playing = false;
    let cancelled = false;
    let frameHandle;
    let frameElement;
    let retries = 0;
    let retryTimer;
    let retryPending = false;

    const shouldPlay = () =>
      engaged && isInPlayZone && !document.hidden && canRender(sceneId);

    const cancelFrame = () => {
      if (frameHandle === undefined) return;
      if (hasVideoFrameCallback) frameElement.cancelVideoFrameCallback(frameHandle);
      else cancelAnimationFrame(frameHandle);
      frameHandle = undefined;
    };

    const scheduleFrame = current => {
      const onFrame = () => {
        frameHandle = undefined;
        if (current !== generation) return;
        if (videoShown.current) requestScreenRender();
        // Playing, with a frame of its own: the still can give way to it
        else if (video.readyState >= 2 && video.currentTime > 0) showVideo.current?.();
        scheduleFrame(current);
      };
      frameElement = video;
      frameHandle = hasVideoFrameCallback
        ? video.requestVideoFrameCallback(onFrame)
        : requestAnimationFrame(onFrame);
    };

    const stop = () => {
      if (!playing) return;
      playing = false;
      generation += 1;
      cancelFrame();
      screenVideo.pause();
      releaseSlot(slotId);
    };

    const start = async () => {
      // A retry is scheduled: wait for it. Freeing the slot below calls update at once, and
      // without this a refused play() would be tried again in a tight loop
      if (playing || retryPending || !shouldPlay() || !acquireSlot(slotId)) return;
      playing = true;
      // Scrolled back to: the clip resumes from where it was paused
      const current = ++generation;
      const ok = await screenVideo.play();

      // Stopped (or restarted) while play() was pending
      if (current !== generation) {
        if (ok && !playing) screenVideo.pause();
        return;
      }

      if (!ok) {
        // Autoplay refused or the file failed: keep the still and give the slot back.
        // A refusal is often brief (a tab switch, Safari deciding late that the muted
        // clip may play), so try again: a few times quickly, then slowly for as long as
        // the model stays in view. A screen should never sit frozen while in view.
        playing = false;
        generation += 1;
        releaseSlot(slotId);
        // After the quick tries, keep trying slowly while it stays in view: a loop must not
        // stop for good because the browser said no once
        retries += 1;
        retryPending = true;
        retryTimer = setTimeout(
          () => {
            retryPending = false;
            update();
          },
          retries <= maxPlayRetries ? playRetryDelay : slowPlayRetryDelay
        );
        return;
      }
      retries = 0;

      scheduleFrame(current);
    };

    const update = () => {
      if (cancelled) return;
      if (shouldPlay()) start();
      else stop();
    };

    update();
    document.addEventListener('visibilitychange', update);
    const unsubscribeGate = subscribeRenderGate(update);
    const unsubscribeSlots = onSlotFreed(update);
    // Follow a playlist's swap: draw on the new element's frames
    const unsubscribeSwap = screenVideo.onSwap?.(next => {
      video = next;
      if (!playing) return;
      cancelFrame();
      scheduleFrame(generation);
    });

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', update);
      unsubscribeGate();
      unsubscribeSlots();
      unsubscribeSwap?.();
      stop();
    };
  }, [screenVideo, isInPlayZone, engaged, sceneId, index, requestScreenRender]);
};

export default Model;
