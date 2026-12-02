import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVideoInView } from '~/hooks/useVideoInView';
// The laptop frame and caption are Casa's, so the footage sits in the same device as the other demos
import frames from '../casa/pdp-viewer.module.css';
import styles from './footage-player.module.css';

// Index of the last entry whose start is at or before `time`.
export function activeIndex(entries, time) {
  let index = 0;
  entries.forEach((entry, i) => {
    if (time >= entry.start) index = i;
  });
  return index;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

/**
 * Plays a real recording of one of Roy's Mac apps at its native size, with chapter markers
 * to jump between steps and captions synced to the footage.
 * clip: { webm, mp4, poster, width, height, duration } in video pixels (2x) and seconds.
 * A long clip may instead list `parts`: [{ start, duration, webm, mp4 }], short files played back to back
 * as one timeline, so each stays small and only the part on screen downloads.
 */
// layout="wide" puts the chapters under a bigger laptop at every width (Clipper's footage is small text)
export function FootagePlayer({ title, label, clip, chapters, captions, focus = null, links = [], layout }) {
  const video = useRef(null);
  const screen = useRef(null);
  // Follow the action: the screen zooms onto the part of the recording where it happens
  const [zoom, setZoom] = useState(true);
  const [full, setFull] = useState(false);
  const frame = useRef(0);
  const reduced = useReducedMotion();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const parts = useMemo(
    () => clip.parts ?? [{ start: 0, duration: clip.duration, webm: clip.webm, mp4: clip.mp4 }],
    [clip]
  );
  const multi = parts.length > 1;
  // The part loaded in the video element; its start turns the element's time into the clip's time.
  const part = useRef(0);
  const now = el => parts[part.current].start + el.currentTime;

  // Loads part `index` (unless it is loaded already), seeks to `offset` seconds into it, and plays if asked.
  const load = useCallback(
    (index, offset, play) => {
      const el = video.current;
      if (!el) return;
      const next = parts[index];
      // Keep the format the browser picked from the <source> list for the first part
      const current = el.currentSrc;
      const mp4 = current ? current.endsWith('.mp4') : !el.canPlayType('video/webm; codecs="vp9"');
      const src = mp4 ? next.mp4 : next.webm;
      const go = () => {
        el.currentTime = offset;
        setTime(next.start + offset);
        if (play) el.play()?.catch(() => setPlaying(false));
      };
      part.current = index;
      if (current && new URL(current).pathname === src) {
        if (el.readyState >= 1) go();
        else el.addEventListener('loadedmetadata', go, { once: true });
        return;
      }
      el.addEventListener('loadedmetadata', go, { once: true });
      // The poster is the first part's opening: shown again while the next part loads, it
      // would flash over the footage
      el.removeAttribute('poster');
      el.src = src;
    },
    [parts]
  );

  // Muted and looping; plays only while on screen, resumes where it paused, and a pause by
  // the visitor sticks. Nothing autoplays under reduced motion.
  useEffect(() => {
    if (video.current) video.current.muted = true;
  }, []);
  // Measured on the screen, not the video: zoomed in (Follow action), most of the video's own
  // box lies outside the screen's clip, and it would read as scrolled away and pause
  useVideoInView(video, { threshold: 0.4, observeRef: screen });

  // Parts play back to back, and the last one loops to the first.
  useEffect(() => {
    const el = video.current;
    if (!el || !multi) return;
    const onEnded = () => load((part.current + 1) % parts.length, 0, true);
    el.addEventListener('ended', onEnded);
    return () => el.removeEventListener('ended', onEnded);
  }, [load, multi, parts.length]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const tick = () => {
      setTime(now(el));
      frame.current = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      setStarted(true);
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(tick);
    };
    const onPause = () => {
      // The end of a part is a hand-over to the next, not a stop: no Play button flash
      if (multi && el.ended) return;
      setPlaying(false);
      cancelAnimationFrame(frame.current);
      setTime(now(el));
    };
    const onSeeked = () => setTime(now(el));
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('seeked', onSeeked);
    if (!el.paused) onPlay();
    return () => {
      cancelAnimationFrame(frame.current);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('seeked', onSeeked);
    };
  }, [multi]);

  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play()?.catch(() => {});
    else el.pause();
  }, []);

  const jump = useCallback(
    start => {
      const index = activeIndex(parts, start);
      load(index, start - parts[index].start, true);
    },
    [load, parts]
  );

  const chapter = activeIndex(chapters, time);

  // Where the chapters scroll sideways (phones), keep the one playing in view.
  const list = useRef(null);
  useEffect(() => {
    const el = list.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const item = el.children[chapter];
    if (!item) return;
    const left = el.scrollLeft + item.getBoundingClientRect().left - el.getBoundingClientRect().left;
    el.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
  }, [chapter, reduced]);
  // Full screen: the screen itself (video and zoom), so nothing else shows around it
  // Focus follows: into the full-screen view (its Exit button), and back to where it was after
  const exitButton = useRef(null);
  const focusBefore = useRef(null);
  const fullButton = useRef(null);
  useEffect(() => {
    const onChange = () => {
      const entered = document.fullscreenElement === screen.current;
      setFull(entered);
      if (entered) {
        // Chrome may already have blurred it by now: keep what toggleFull recorded, else the button
        const active = document.activeElement;
        if (!focusBefore.current)
          focusBefore.current = active && active !== document.body ? active : fullButton.current;
        requestAnimationFrame(() => exitButton.current?.focus({ preventScroll: true }));
      } else if (focusBefore.current) {
        // After the render that leaves full screen: until then the control can still be hidden,
        // and focus() on it fails silently, leaving focus on the page
        const target = focusBefore.current;
        focusBefore.current = null;
        const restore = (tries) => {
          if (!target.isConnected || document.activeElement === target) return;
          target.focus({ preventScroll: true });
          if (document.activeElement !== target && tries > 0) requestAnimationFrame(() => restore(tries - 1));
        };
        requestAnimationFrame(() => restore(5));
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  // The recording on its own, filling the display: the screen element (video and zoom), or on an
  // iPhone, which has no element full screen, the video's own player
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else if (screen.current?.requestFullscreen) {
      const active = document.activeElement;
      focusBefore.current = active && active !== document.body ? active : fullButton.current;
      screen.current.requestFullscreen().catch(() => {
        focusBefore.current = null;
      });
    }
    else video.current?.webkitEnterFullscreen?.();
  }, []);
  const [canFull, setCanFull] = useState(false);
  useEffect(
    () => setCanFull(Boolean(document.fullscreenEnabled || video.current?.webkitEnterFullscreen)),
    []
  );

  const area = zoom && !full && focus?.length ? focus[activeIndex(focus, time)] : null;
  const zoomStyle =
    area && area.w < 1
      ? { transform: `scale(${1 / area.w}) translate(${-area.x * 100}%, ${-area.y * 100}%)` }
      : undefined;

  const caption = captions[activeIndex(captions, time)];
  const showCaption = caption && time < (caption.end ?? Infinity);
  const duration = clip.duration;

  return (
    <div className={styles.player} data-layout={layout}>
      <div className={styles.main}>
        <div className={`${frames.stage} ${styles.stage}`}>
          <figure className={frames.device} data-frame="laptop" data-fill>
            <div className={frames.bezel}>
              <div
                ref={screen}
                className={`${frames.screen} ${styles.screen}`}
                data-frame-screen
                data-full={full || undefined}
              >
                <video
                  ref={video}
                  className={styles.video}
                  style={zoomStyle}
                  poster={clip.poster}
                  width={clip.width / 2}
                  height={clip.height / 2}
                  muted
                  loop={!multi}
                  playsInline
                  preload={reduced ? 'metadata' : 'auto'}
                  aria-label={`${title} screen recording`}
                  onClick={toggle}
                  onDoubleClick={toggleFull}
                >
                  {/* MP4 first: the WebM parts are encoded far leaner and smear small UI text */}
                  <source src={parts[0].mp4} type="video/mp4" />
                  <source src={parts[0].webm} type="video/webm" />
                </video>
                {full && (
                  <button ref={exitButton} type="button" className={styles.exitFull} onClick={toggleFull}>
                    Exit full screen
                  </button>
                )}
                {!playing && (
                  <button
                    type="button"
                    className={styles.bigPlay}
                    onClick={toggle}
                    aria-label={started ? 'Play' : `Play the ${title} recording`}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
            <div className={frames.base} aria-hidden />
          </figure>
        </div>

        <div className={styles.side}>
          <ol ref={list} className={styles.chapters} aria-label="Chapters">
            {chapters.map((c, i) => (
              <li key={c.title}>
                <button
                  type="button"
                  className={styles.chapter}
                  data-active={i === chapter || undefined}
                  aria-current={i === chapter ? 'step' : undefined}
                  onClick={() => jump(c.start)}
                >
                  <span className={styles.chapterNumber}>{i + 1}</span>
                  <span className={styles.chapterTitle}>{c.title}</span>
                  <span className={styles.chapterTime}>{formatTime(c.start)}</span>
                  <span className={styles.chapterBody}>
                    <span>{c.body}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className={`${frames.name} ${styles.subtitle}`} aria-live="off">
            <span key={showCaption ? caption.text : ''} className={styles.subtitleText}>
              {showCaption ? caption.text : '\u00a0'}
            </span>
          </p>
          <div className={`${frames.caption} ${styles.footer}`}>
            {links.map(link => (
              <a key={link.href} className={frames.link} href={link.href} target="_blank" rel="noreferrer">
                {link.label} ↗
              </a>
            ))}
            <p className={`${frames.note} ${styles.note}`}>{label}</p>
          </div>
        </div>
      </div>

      <div className={styles.transport}>
        <button
          type="button"
          className={styles.playButton}
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            {playing ? (
              <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
            ) : (
              <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
            )}
          </svg>
        </button>
        <div className={styles.track} aria-hidden>
          {chapters.map((c, i) => {
            const end = chapters[i + 1]?.start ?? duration;
            const fill = Math.min(Math.max((time - c.start) / (end - c.start), 0), 1);
            return (
              <button
                type="button"
                tabIndex={-1}
                key={c.title}
                className={styles.segment}
                style={{ flexGrow: end - c.start }}
                onClick={() => jump(c.start)}
              >
                <span className={styles.segmentFill} style={{ transform: `scaleX(${fill})` }} />
              </button>
            );
          })}
        </div>
        <span className={styles.time}>
          {formatTime(time)} / {formatTime(duration)}
        </span>
        {focus?.length > 0 && (
          <button
            type="button"
            className={styles.toolButton}
            aria-pressed={zoom}
            onClick={() => setZoom(value => !value)}
            title={zoom ? 'Show the whole screen' : 'Zoom in on the action'}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M15 15l5 5M8 10.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              {!zoom && <path d="M10.5 8v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
            </svg>
            <span>Follow action</span>
          </button>
        )}
        {canFull && (
          <button
            type="button"
            className={styles.toolButton}
            data-icon-only
            ref={fullButton}
            onClick={toggleFull}
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            title={full ? 'Exit full screen' : 'Full screen'}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path
                d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
