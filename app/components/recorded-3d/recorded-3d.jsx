import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { classes } from '~/utils/style';
import recorded from '~/routes/home/recorded-3d.json';
import styles from './recorded-3d.module.css';

// Recordings of the real 3D scenes (scripts/capture-3d.mjs), for browsers that can't
// start WebGL: a GPU-blocklisted work laptop, remote browser isolation, a VM.

const base = '/media/3d/';

export const hasRecordedSphere = () => Boolean(recorded.sphere?.width);
export const hasRecordedDevice = id => Boolean(recorded.devices?.[id]?.width);

// Transparent video is VP9 with alpha, which WebKit draws on black. Safari, and every
// iOS browser (all WebKit), get the still instead.
function useCanPlayAlpha() {
  const [canPlay, setCanPlay] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    const webkit =
      /iPhone|iPad|iPod/.test(ua) ||
      (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(ua)) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const vp9 = document
      .createElement('video')
      .canPlayType('video/webm; codecs="vp09.00.10.08"');
    setCanPlay(!webkit && vp9 !== '');
  }, []);
  return canPlay;
}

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

// The intro sphere: its loop, placed and clipped exactly as the 3D canvas would show it
export function RecordedSphere({ theme }) {
  const ref = useRef();
  const reduceMotion = useReducedMotion();
  const canPlay = useCanPlayAlpha();
  usePointerTilt(ref, !reduceMotion);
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
      <div className={styles.sphereTilt} ref={ref}>
        {canPlay && !reduceMotion ? (
          <video
            key={name}
            className={styles.media}
            src={`${base}${name}.webm`}
            poster={`${base}${name}.webp`}
            width={width}
            height={height}
            autoPlay
            loop
            muted
            playsInline
            disablePictureInPicture
          />
        ) : (
          <img
            key={name}
            className={styles.media}
            src={`${base}${name}.webp`}
            width={width}
            height={height}
            alt=""
            decoding="async"
          />
        )}
      </div>
    </div>
  );
}

// A project's devices: the reveal plays once the section is in view, then rests on its
// last frame, leaning toward the pointer
export function RecordedDevice({ id, visible, alt, className }) {
  const ref = useRef();
  const video = useRef();
  const reduceMotion = useReducedMotion();
  const canPlay = useCanPlayAlpha();
  const [started, setStarted] = useState(false);
  const { width, height } = recorded.devices[id];
  usePointerTilt(ref, !reduceMotion && visible);

  useEffect(() => {
    if (!visible || started || !video.current) return;
    setStarted(true);
    video.current.play().catch(() => {});
  }, [visible, started, canPlay]);

  const playing = canPlay && !reduceMotion;

  return (
    <div
      className={classes(styles.device, className)}
      data-visible={visible}
      data-playing={playing}
      role="img"
      aria-label={alt}
    >
      <div className={styles.deviceTilt} ref={ref}>
        {playing ? (
          <video
            ref={video}
            className={styles.media}
            src={`${base}${id}.webm`}
            width={width}
            height={height}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
          />
        ) : (
          <img
            className={styles.media}
            src={`${base}${id}.webp`}
            width={width}
            height={height}
            alt=""
            loading="lazy"
            decoding="async"
          />
        )}
      </div>
    </div>
  );
}
