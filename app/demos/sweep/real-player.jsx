import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './real-player.module.css';

// A player for real footage of one of Roy's Mac apps, cut into chapters.
// chapters: [{ id, title, src, poster, captions: [{ t, text }] }]
// Each chapter is its own short clip, so only the one on screen downloads.
// The poster of the chapter shows at once; playback starts only without reduced motion.
export function RealPlayer({ label, chapters, source, aside, accent, glow }) {
  const video = useRef(null);
  const [index, setIndex] = useState(0);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(true);
  const chapter = chapters[index];

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // A new chapter starts from 0 and plays when motion is allowed (or the visitor pressed play)
  const autoplay = useRef(false);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    setTime(0);
    if (autoplay.current || !reduced) el.play().catch(() => setPlaying(false));
  }, [index, reduced]);

  const go = useCallback(
    (next, play = true) => {
      autoplay.current = play;
      if (next === index) {
        const el = video.current;
        if (el) {
          el.currentTime = 0;
          el.play().catch(() => {});
        }
        return;
      }
      setIndex((next + chapters.length) % chapters.length);
    },
    [chapters.length, index]
  );

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    autoplay.current = true;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const seek = useCallback(
    (chapterId, seconds) => {
      const target = chapters.findIndex(c => c.id === chapterId);
      if (target < 0) return;
      autoplay.current = true;
      const jump = () => {
        const el = video.current;
        if (!el) return;
        el.currentTime = seconds;
        el.play().catch(() => {});
      };
      if (target === index) jump();
      else {
        setIndex(target);
        pendingSeek.current = jump;
      }
    },
    [chapters, index]
  );
  const pendingSeek = useRef(null);

  const caption = [...(chapter.captions ?? [])].reverse().find(c => time >= c.t);
  const progress = duration ? Math.min(1, time / duration) : 0;

  return (
    <div
      className={styles.stage}
      style={{ '--player-accent': accent, '--player-glow': glow }}
      data-real-player
    >
      <div className={styles.main}>
        <div className={styles.screen}>
          <video
            key={chapter.id}
            ref={video}
            className={styles.video}
            src={chapter.src}
            poster={chapter.poster}
            muted
            playsInline
            preload="auto"
            aria-label={`${label}: ${chapter.title}`}
            onClick={toggle}
            onLoadedMetadata={event => {
              setDuration(event.currentTarget.duration || 0);
              if (pendingSeek.current) {
                pendingSeek.current();
                pendingSeek.current = null;
              }
            }}
            onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => go(index + 1, !reduced)}
          />
          <button
            type="button"
            className={styles.play}
            data-playing={playing}
            onClick={toggle}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            <span aria-hidden>{playing ? '❚❚' : '▶'}</span>
          </button>
          <p className={styles.caption} aria-live="polite">
            {caption?.text ?? chapter.title}
          </p>
        </div>
        <ol className={styles.chapters} aria-label="Chapters">
          {chapters.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                className={styles.chapter}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => go(i)}
              >
                <span className={styles.number}>{String(i + 1).padStart(2, '0')}</span>
                <span className={styles.chapterTitle}>{item.title}</span>
                <span className={styles.bar} aria-hidden>
                  <span
                    style={{
                      transform: `scaleX(${i < index ? 1 : i === index ? progress : 0})`,
                    }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
        <p className={styles.source}>{source}</p>
      </div>
      {aside && (
        <aside className={styles.aside}>
          {aside({ seek, chapterId: chapter.id, time })}
        </aside>
      )}
    </div>
  );
}
