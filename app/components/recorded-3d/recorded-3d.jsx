import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { canRender, subscribe as subscribeRenderGate } from '~/components/model/render-gate';
import { useInViewport, useVideoInView } from '~/hooks';
import { mediaUrl } from '~/media-url';
import { classes } from '~/utils/style';
import recorded from '~/routes/home/recorded-3d.json';
import styles from './recorded-3d.module.css';

// Recordings of the real 3D scenes (scripts/capture-3d.mjs), for browsers that can't
// start WebGL: a GPU-blocklisted work laptop, remote browser isolation, a VM.

const file = name => mediaUrl(`/media/3d/${name}`);

export const hasRecordedSphere = () => Boolean(recorded.sphere?.width);
export const hasRecordedDevice = id => Boolean(recorded.devices?.[id]?.width);

// Live tilt: the recording leans toward the pointer, as the 3D scene turns to follow it.
// Sets --tiltX and --tiltY (-1 to 1) on the element; CSS turns them into a rotation.
function usePointerTilt(ref, enabled) {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    let frame;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = undefined;
      element.style.setProperty('--tiltX', x.toFixed(3));
      element.style.setProperty('--tiltY', y.toFixed(3));
    };
    const onMove = event => {
      x = (event.clientX / window.innerWidth) * 2 - 1;
      y = (event.clientY / window.innerHeight) * 2 - 1;
      frame ??= requestAnimationFrame(apply);
    };
    const onLeave = () => {
      x = 0;
      y = 0;
      frame ??= requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, enabled]);
}

// Plays only while on screen and not under an open demo, as the live sphere does
function SphereVideo({ name, width, height }) {
  const ref = useRef();
  const [gateOpen, setGateOpen] = useState(() => canRender('intro-sphere'));
  useEffect(() => {
    const update = () => setGateOpen(canRender('intro-sphere'));
    update();
    return subscribeRenderGate(update);
  }, []);
  useVideoInView(ref, { threshold: 0, enabled: gateOpen });
  useEffect(() => {
    if (!gateOpen) ref.current?.pause();
  }, [gateOpen]);

  return (
    <video
      ref={ref}
      className={styles.media}
      poster={file(`${name}.webp`)}
      width={width}
      height={height}
      autoPlay
      loop
      muted
      playsInline
      disablePictureInPicture
    >
      <source src={file(`${name}.webm`)} type='video/webm; codecs="vp9"' />
      <source src={file(`${name}.mp4`)} type="video/mp4" />
    </video>
  );
}

// The intro sphere: its loop, placed and clipped exactly as the 3D canvas would show it.
// Ordinary opaque video blended into the page (see .sphere), so it plays smoothly
// without a GPU and in every browser. No tilt: redrawing a window-sized video at an
// angle on every pointer move is what made it stutter on a machine with no GPU.
export function RecordedSphere({ theme }) {
  const reduceMotion = useReducedMotion();
  const { crop, width, height } = recorded.sphere;
  const name = `sphere-${theme === 'dark' ? 'dark' : 'light'}`;
  const style = {
    '--cropLeft': crop.left,
    '--cropTop': crop.top,
    '--cropWidth': crop.left + crop.right,
    '--cropHeight': crop.top + crop.bottom,
  };

  return (
    <div aria-hidden className={styles.sphere} style={style}>
      <div className={styles.sphereBox}>
        {reduceMotion ? (
          <img
            key={name}
            className={styles.media}
            src={file(`${name}.webp`)}
            width={width}
            height={height}
            alt=""
            decoding="async"
          />
        ) : (
          <SphereVideo key={name} name={name} width={width} height={height} />
        )}
      </div>
    </div>
  );
}

// A project's devices: their resting frame, shown as soon as the section is reached (no
// reveal plays), leaning toward the pointer
export function RecordedDevice({ id, visible, alt, className }) {
  const ref = useRef();
  const reduceMotion = useReducedMotion();
  const { width, height } = recorded.devices[id];
  // Leans only while on screen: off screen, each pointer move would still redraw it
  const inViewport = useInViewport(ref);
  usePointerTilt(ref, !reduceMotion && visible && inViewport);

  return (
    <div className={classes(styles.device, className)} role="img" aria-label={alt}>
      <div className={styles.deviceTilt} ref={ref}>
        <img
          className={styles.media}
          src={file(`${id}.webp`)}
          width={width}
          height={height}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </div>
    </div>
  );
}
