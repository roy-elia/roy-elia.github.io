import { useEffect, useRef } from 'react';

/**
 * Plays a muted <video> only while it is on screen. It pauses when the video scrolls away or
 * the tab is hidden, and resumes from the same frame when it returns. Nothing autoplays under
 * prefers-reduced-motion.
 * A video the visitor paused by hand (a pause the hook did not make) stays paused until they
 * press play. `canResume` (optional, read at each check) lets a caller veto playback too.
 * Pass `enabled: false` to leave the element alone. `observeRef` (optional) measures another
 * element's visibility instead, e.g. the box a zoomed or cropped video is shown in.
 * Everything runs in an observer, so scrolling causes no React renders.
 */
export function useVideoInView(
  videoRef,
  { threshold = 0.4, rootMargin = '0px', enabled = true, canResume, observeRef } = {}
) {
  const resumeRef = useRef(canResume);
  resumeRef.current = canResume;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !enabled || typeof IntersectionObserver === 'undefined') return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let pausedByUs = false;
    let pausedByUser = false;

    const sync = () => {
      const allowed = resumeRef.current ? resumeRef.current() : true;
      if (visible && allowed && !document.hidden && !motion.matches) {
        if (el.paused && !pausedByUser) el.play()?.catch(() => {});
      } else if (!el.paused) {
        pausedByUs = true;
        el.pause();
      }
    };
    const onPlay = () => {
      pausedByUs = false;
      pausedByUser = false;
    };
    const onPause = () => {
      if (!pausedByUs) pausedByUser = true;
    };
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold, rootMargin }
    );
    observer.observe(observeRef?.current ?? el);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);

    return () => {
      observer.disconnect();
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
    };
  }, [videoRef, observeRef, enabled, threshold, rootMargin]);
}
