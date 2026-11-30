import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
export function FootagePlayer({ title, label, clip, chapters, captions, links = [] }) {
  const video = useRef(null);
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
        if (play) el.play()?.catch(() => {});
      };
      part.current = index;
      if (current && new URL(current).pathname === src) {
        if (el.readyState >= 1) go();
        else el.addEventListener('loadedmetadata', go, { once: true });
        return;
      }
      el.addEventListener('loadedmetadata', go, { once: true });
      el.src = src;
    },
    [parts]
  );

  // Autoplay (muted, looping) unless the visitor prefers reduced motion.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.muted = true;
    if (reduced) el.pause();
    else el.play()?.catch(() => {});
  }, [reduced]);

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
  }, []);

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
  const caption = captions[activeIndex(captions, time)];
  const showCaption = caption && time < (caption.end ?? Infinity);
  const duration = clip.duration;

  return (
    <div className={styles.stage}>
      <header className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        <p className={styles.label}>
          <span className={styles.dot} aria-hidden />
          {label}
        </p>
      </header>

      <div className={styles.main}>
        <figure
          className={styles.figure}
          // Never wider than the footage at 1:1 on a 2x screen, so it stays crisp.
          style={{ '--native-width': `${clip.width / 2}px`, '--ratio': `${clip.width} / ${clip.height}` }}
        >
          <div className={styles.screen}>
            <video
              ref={video}
              className={styles.video}
              poster={clip.poster}
              width={clip.width / 2}
              height={clip.height / 2}
              muted
              loop={!multi}
              playsInline
              preload={reduced ? 'metadata' : 'auto'}
              aria-label={`${title} screen recording`}
              onClick={toggle}
            >
              <source src={parts[0].webm} type="video/webm" />
              <source src={parts[0].mp4} type="video/mp4" />
            </video>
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
          <figcaption className={styles.caption} aria-live="off">
            <span key={showCaption ? caption.text : ''} className={styles.captionText}>
              {showCaption ? caption.text : ' '}
            </span>
          </figcaption>
          <div className={styles.controls}>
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
          </div>
        </figure>

        <aside className={styles.side}>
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
                  <span className={styles.chapterText}>
                    <span className={styles.chapterTitle}>{c.title}</span>
                    <span className={styles.chapterBody}>
                      <span>{c.body}</span>
                    </span>
                  </span>
                  <span className={styles.chapterTime}>{formatTime(c.start)}</span>
                </button>
              </li>
            ))}
          </ol>
          {links.length > 0 && (
            <p className={styles.links}>
              {links.map(link => (
                <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
                  {link.label}
                  <span aria-hidden> ↗</span>
                </a>
              ))}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
