import { useRef } from 'react';
import { useVideoInView } from '~/hooks/useVideoInView';
import styles from './demo-takeover.module.css';

// The "Watch the real app" recording. It plays only while on screen and the tab is visible.
// Its own module, loaded when the visitor asks for it, so the home page's first load does
// not carry it (e2e/perf.spec.js JS budget).
export default function RealVideo({ clip }) {
  const videoRef = useRef();
  useVideoInView(videoRef, { threshold: 0.25 });
  return (
    <video
      ref={videoRef}
      className={styles.realVideo}
      controls
      muted
      loop
      playsInline
      preload="auto"
    >
      <source src={clip.mp4} type="video/mp4" />
      <source src={clip.webm} type="video/webm" />
    </video>
  );
}
