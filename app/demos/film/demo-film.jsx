import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './demo-film.module.css';

const seenKey = id => `film-seen:${id}`;

// Whether a demo that just opened should start with its film: once a visit, and never for a visitor who asked for
// less motion or less data
export function filmFirst(id) {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (navigator.connection?.saveData) return false;
  try {
    return !sessionStorage.getItem(seenKey(id));
  } catch {
    return true;
  }
}

export function markFilmSeen(id) {
  try {
    sessionStorage.setItem(seenKey(id), '1');
  } catch {
    // Private windows may refuse: the film just plays again next time
  }
}

// A demo's film, from the `active` its takeover gives it: false while the demo opens, true once it is up, undefined on
// the demo's own page. Opened from the home page, the film plays first and the demo waits under it (`live` is false);
// on its own page the demo is there at once, with the film a button away
export function useFilm(id, active) {
  const [stage, setStage] = useState('waiting');
  // Decided in the render that turns active, so the demo never starts for a moment before its film
  if (active && stage === 'waiting') setStage(filmFirst(id) ? 'film' : 'demo');
  const open = stage === 'film' && active !== false;
  useEffect(() => {
    if (open) markFilmSeen(id);
  }, [id, open]);
  const start = useCallback(() => setStage('film'), []);
  const end = useCallback(() => setStage('demo'), []);
  return { open, live: active !== false && !open, start, end };
}

// The fade over the demo (.film in the CSS)
const FADE_MS = 420;
// The film's last dive, into the demo's first screen: from here its picture lines up with the demo's top edge
const LANDING_S = 2.1;

/**
 * A demo's film, over the demo's own screen. It ends on the demo's first screen, so fading it out hands
 * the visitor the same picture, live. `open` starts it and, when it turns false, fades it away; `onDone` runs when
 * it ends or is skipped. A browser that won't start it with sound plays it muted, with a sound button.
 */
export function DemoFilm({ film, title, open, onDone }) {
  const videoRef = useRef(null);
  const [mounted, setMounted] = useState(open);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const barRef = useRef(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (open) {
      setMounted(true);
      return undefined;
    }
    videoRef.current?.pause();
    const id = setTimeout(() => setMounted(false), FADE_MS);
    return () => clearTimeout(id);
  }, [open]);

  const play = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.play()?.catch(error => {
      // Only a refusal to play sound: a play() cut short by closing the demo is not one
      if (error.name !== 'NotAllowedError' || video.muted) return;
      video.muted = true;
      setMuted(true);
      video.play()?.catch(() => {});
    });
  }, []);

  useEffect(() => {
    if (!open || !mounted) return undefined;
    play();
    // Its sound stops with the tab
    let paused = false;
    const onVisibility = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden) {
        paused = !video.paused;
        video.pause();
      } else if (paused) play();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [mounted, open, play]);

  if (!mounted) return null;

  const toggle = () => (videoRef.current.paused ? play() : videoRef.current.pause());
  const toggleSound = () => {
    const next = !muted;
    videoRef.current.muted = next;
    setMuted(next);
  };
  const small = window.matchMedia('(max-width: 767px)').matches && film.small;
  const { mp4, webm } = small || film;

  return (
    <div className={styles.film} style={{ '--film-accent': film.accent }} data-film data-leaving={!open || undefined}>
      {/* The buttons below do all of this for a keyboard */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/media-has-caption */}
      <video
        ref={videoRef}
        className={styles.video}
        aria-label={`${title}, a short film with music. ${film.words}`}
        playsInline
        preload="auto"
        onClick={toggle}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={event => {
          const { currentTime, duration } = event.currentTarget;
          if (!duration) return;
          barRef.current?.style.setProperty('scale', `${currentTime / duration} 1`);
          event.currentTarget.toggleAttribute('data-landing', duration - currentTime < LANDING_S);
        }}
        onEnded={() => done.current()}
        onError={() => done.current()}
      >
        <source src={mp4} type="video/mp4" />
        {/* The last source failing means none can play: go straight to the demo */}
        <source src={webm} type="video/webm" onError={() => done.current()} />
      </video>
      <div className={styles.bar}>
        <button type="button" className={styles.round} onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          <svg viewBox="0 0 24 24" aria-hidden focusable="false">
            <path d={playing ? 'M8 5v14M16 5v14' : 'M8 5l11 7-11 7z'} data-solid={!playing || undefined} />
          </svg>
        </button>
        <button type="button" className={muted ? styles.pill : styles.round} onClick={toggleSound} aria-label={muted ? 'Turn sound on' : 'Mute'}>
          <svg viewBox="0 0 24 24" aria-hidden focusable="false">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" data-solid />
            <path d={muted ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11'} />
          </svg>
          {muted && <span>Turn sound on</span>}
        </button>
        <div className={styles.track} aria-hidden>
          <span ref={barRef} />
        </div>
        <button type="button" className={styles.skip} onClick={() => done.current()} aria-label="Skip to the demo">
          <span>
            Skip<span className={styles.long}> to the demo</span>
          </span>
          <svg viewBox="0 0 24 24" aria-hidden focusable="false">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
