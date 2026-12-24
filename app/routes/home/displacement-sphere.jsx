import { useTheme } from '~/components/theme-provider';
import { Transition } from '~/components/transition';
import { useReducedMotion, useSpring } from 'framer-motion';
import { useInViewport, useWindowSize } from '~/hooks';
import { startTransition, useEffect, useRef, useState } from 'react';
import {
  canRender,
  countRender,
  subscribe as subscribeRenderGate,
} from '~/components/model/render-gate';
import {
  AmbientLight,
  DirectionalLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshPhongMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  UniformsUtils,
  Vector2,
} from 'three';
import { media } from '~/utils/style';
import { CANVAS_HEIGHT_FACTOR, sphereBottom, sphereLayout } from './sphere-layout';
import { createFrameWatchdog } from '~/utils/render-tier';
import { cleanRenderer, cleanScene, removeLights, createRenderer } from '~/utils/three';
import fragmentShader from './displacement-sphere-fragment.glsl?raw';
import vertexShader from './displacement-sphere-vertex.glsl?raw';
import styles from './displacement-sphere.module.css';

const springConfig = {
  stiffness: 30,
  damping: 20,
  mass: 2,
};

// Radians per millisecond: a full turn in about 105 s
const SPIN_PER_MS = 0.00006;

// Its id with the render gate (no Model uses it)
const SPHERE_SCENE = 'intro-sphere';

// The camera and the sphere's place at full width. The no-WebGL recording
// (scripts/capture-3d.mjs) widens the field of view from the same camera, which shows
// more of the same picture without changing it, and pins the sphere here.
export const SPHERE_CAMERA = { fov: 54, z: 52 };
export const SPHERE_DESKTOP = { x: 22, y: 16 };
// Set only by the capture script, before the page loads
const capture = typeof window === 'undefined' ? null : window.__captureSphere ?? null;

export const DisplacementSphere = props => {
  const { theme } = useTheme();
  const start = useRef(Date.now());
  const canvasRef = useRef();
  const mouse = useRef();
  const renderer = useRef();
  const camera = useRef();
  const scene = useRef();
  const lights = useRef();
  const uniforms = useRef();
  const material = useRef();
  const geometry = useRef();
  const sphere = useRef();
  const reduceMotion = useReducedMotion();
  const windowSize = useWindowSize();
  // On screen means the sphere, not its canvas, which is empty well below it on a phone
  // (the first render has no window size yet)
  const empty = capture || !windowSize.width
    ? 0
    : CANVAS_HEIGHT_FACTOR -
      Math.min(
        sphereBottom({ ...windowSize, ...SPHERE_CAMERA, desktop: SPHERE_DESKTOP }),
        // Faded out by then (displacement-sphere.module.css)
        window.CSS?.supports?.('animation-timeline: scroll()') ? 0.92 : Infinity
      );
  const isInViewport = useInViewport(canvasRef, false, {
    rootMargin: `${-Math.round(empty * 100)}% 0px 0px 0px`,
  });
  const rotationX = useSpring(0, springConfig);
  const rotationY = useSpring(0, springConfig);
  // A demo or a dive owns the window: the intro sphere pauses like every other scene
  const [gateOpen, setGateOpen] = useState(() => canRender(SPHERE_SCENE));
  useEffect(() => {
    const update = () => setGateOpen(canRender(SPHERE_SCENE));
    update();
    return subscribeRenderGate(update);
  }, []);
  // A hidden tab draws nothing: stop the loop outright rather than lean on the
  // browser throttling requestAnimationFrame
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState !== 'hidden');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    const { innerWidth, innerHeight } = window;
    mouse.current = new Vector2(0.8, 0.5);
    renderer.current = createRenderer({
      canvas: canvasRef.current,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.current.setSize(innerWidth, innerHeight);
    // Phones get a slightly lighter mesh. Their canvas draws at up to 2x: at 1x a 3x
    // screen stretched every pixel three ways and the sphere's edge broke into soft
    // blocks. The sphere covers only part of a phone's canvas, so that stays cheap.
    // Wider windows keep 1x: the canvas is the whole window there.
    const light = innerWidth <= media.mobile;
    renderer.current.setPixelRatio(light ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    renderer.current.outputColorSpace = LinearSRGBColorSpace;

    camera.current = new PerspectiveCamera(
      capture?.fov ?? SPHERE_CAMERA.fov,
      innerWidth / innerHeight,
      0.1,
      100
    );
    camera.current.position.z = SPHERE_CAMERA.z;

    scene.current = new Scene();

    material.current = new MeshPhongMaterial();
    material.current.onBeforeCompile = shader => {
      uniforms.current = UniformsUtils.merge([
        shader.uniforms,
        { time: { type: 'f', value: 0 } },
      ]);

      shader.uniforms = uniforms.current;
      shader.vertexShader = vertexShader;
      shader.fragmentShader = fragmentShader;
    };

    startTransition(() => {
      geometry.current = new SphereGeometry(32, light ? 96 : 128, light ? 96 : 128);
      sphere.current = new Mesh(geometry.current, material.current);
      sphere.current.position.z = 0;
      sphere.current.modifier = Math.random();
      scene.current.add(sphere.current);
    });

    return () => {
      cleanScene(scene.current);
      cleanRenderer(renderer.current);
    };
  }, []);

  useEffect(() => {
    const dirLight = new DirectionalLight(0xffffff, theme === 'light' ? 1.8 : 2.0);
    const ambientLight = new AmbientLight(0xffffff, theme === 'light' ? 2.2 : 0.4);

    dirLight.position.z = 200;
    dirLight.position.x = 100;
    dirLight.position.y = 100;

    lights.current = [dirLight, ambientLight];
    lights.current.forEach(light => scene.current.add(light));

    // Nothing else redraws a still sphere when the theme changes
    if (reduceMotion) {
      renderer.current.render(scene.current, camera.current);
    }

    return () => {
      removeLights(lights.current);
    };
  }, [reduceMotion, theme]);

  useEffect(() => {
    const { width, height } = windowSize;

    const adjustedHeight = height * CANVAS_HEIGHT_FACTOR;
    renderer.current.setSize(width, adjustedHeight);
    camera.current.aspect = width / adjustedHeight;
    camera.current.updateProjectionMatrix();

    // Render a single frame on resize when not animating
    if (reduceMotion) {
      renderer.current.render(scene.current, camera.current);
    }

    // A portrait phone shrinks the sphere so its whole silhouette shows, as on a laptop
    const layout = capture
      ? { scale: 1, ...SPHERE_DESKTOP }
      : sphereLayout({ width, height, ...SPHERE_CAMERA, desktop: SPHERE_DESKTOP });
    sphere.current.scale.setScalar(layout.scale);
    sphere.current.position.x = layout.x;
    sphere.current.position.y = layout.y;
  }, [reduceMotion, windowSize]);

  useEffect(() => {
    const onMouseMove = event => {
      const position = {
        x: event.clientX / window.innerWidth,
        y: event.clientY / window.innerHeight,
      };

      rotationX.set(position.y / 2);
      rotationY.set(position.x / 2);
    };

    if (!reduceMotion && isInViewport) {
      window.addEventListener('mousemove', onMouseMove, { passive: true });
    }

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [isInViewport, reduceMotion, rotationX, rotationY]);

  // Judges the first stretch of animation; slow frames switch every scene to its recording
  const watchdog = useRef();
  if (!watchdog.current) watchdog.current = createFrameWatchdog();

  useEffect(() => {
    let animation;
    let last;

    const animate = now => {
      animation = requestAnimationFrame(animate);
      if (now !== undefined) watchdog.current.tick(now);

      if (uniforms.current !== undefined) {
        uniforms.current.time.value = 0.00005 * (Date.now() - start.current);
      }

      // By time, not by frame: a 120 Hz screen used to spin it twice as fast
      if (now !== undefined) {
        sphere.current.rotation.z += Math.min(now - (last ?? now), 100) * SPIN_PER_MS;
        last = now;
      }
      sphere.current.rotation.x = rotationX.get();
      sphere.current.rotation.y = rotationY.get();

      renderer.current.render(scene.current, camera.current);
      countRender(SPHERE_SCENE);
    };

    if (!gateOpen || !pageVisible) {
      // Paused under a demo or in a hidden tab: keep the last frame, draw nothing
    } else if (!reduceMotion && isInViewport) {
      animate();
    } else {
      renderer.current.render(scene.current, camera.current);
    }

    return () => {
      cancelAnimationFrame(animation);
      watchdog.current.reset();
    };
  }, [gateOpen, pageVisible, isInViewport, reduceMotion, rotationX, rotationY]);

  return (
    <Transition in timeout={3000} nodeRef={canvasRef}>
      {({ visible, nodeRef }) => (
        <canvas
          aria-hidden
          className={styles.canvas}
          data-visible={visible}
          ref={nodeRef}
          {...props}
        />
      )}
    </Transition>
  );
};
