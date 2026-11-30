import { useEffect, useRef, useState } from 'react';
import { real } from '~/media';
import { TelegramChat } from './telegram-chat';
import styles from './pipeline-viewer.module.css';

// The most-viewed Short on the channel (1.5M views as of 2026-11-30). The pipeline runs the
// channel; this is not a claim that it made this particular video.
export const SHORT = {
  id: 'E2w-7TV9j4E',
  title: 'Top 10 Federer Shots That Shook the US Open',
  url: 'https://www.youtube.com/shorts/E2w-7TV9j4E',
  poster: 'https://i.ytimg.com/vi/E2w-7TV9j4E/hqdefault.jpg',
  caption: 'Most-viewed Short on @AlcarazAttack, the channel this pipeline runs · 1.5M views',
};

export const CHANNEL_URL = 'https://www.youtube.com/@AlcarazAttack';

// The privacy-enhanced player, inline on iOS, no related videos from other channels
export const embedSrc = id =>
  `https://www.youtube-nocookie.com/embed/${id}?${new URLSearchParams({
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
  })}`;

// How long the player may take to load before the frame offers YouTube instead
const LOAD_TIMEOUT_MS = 10_000;

export const MODES = [
  ['short', 'Top Short'],
  ['telegram', 'Telegram approval'],
];

const OpenOnYouTube = ({ className }) => (
  <a className={className} href={SHORT.url} target="_blank" rel="noopener noreferrer">
    Open on YouTube ↗
  </a>
);

// The Short's thumbnail until asked to play, then the YouTube player. Offline, or with
// YouTube blocked (the thumbnail fails, or the player never loads), it links out instead.
// status: poster | loading | playing | failed
export function ShortPlayer({ initialStatus = 'poster' }) {
  const [status, setStatus] = useState(initialStatus);
  const [posterFailed, setPosterFailed] = useState(false);
  const failed = status === 'failed' || (posterFailed && status === 'poster');
  const playing = status === 'loading' || status === 'playing';

  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => setStatus('failed'), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const play = () => {
    setStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'failed' : 'loading');
  };

  return (
    <div className={styles.short} data-status={failed ? 'failed' : status}>
      {!posterFailed && (
        <img
          className={styles.poster}
          src={SHORT.poster}
          alt=""
          aria-hidden
          draggable={false}
          onError={() => setPosterFailed(true)}
        />
      )}
      {playing && (
        <iframe
          className={styles.player}
          src={embedSrc(SHORT.id)}
          title={`YouTube player: ${SHORT.title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setStatus(current => (current === 'loading' ? 'playing' : current))}
        />
      )}
      {status === 'poster' && !failed && (
        <button
          className={styles.play}
          type="button"
          aria-label={`Play “${SHORT.title}” here`}
          onClick={play}
        >
          <span className={styles.playIcon} aria-hidden />
        </button>
      )}
      {failed && (
        <div className={styles.offline}>
          <p className={styles.offlineText}>The player couldn’t load here.</p>
          <OpenOnYouTube className={styles.offlineLink} />
        </div>
      )}
    </div>
  );
}

// Roy's screen recording of the review step, or a placeholder when neither file loads.
// A failed <source> fires `error` on itself, not on the <video>.
function Recording({ clip, onError }) {
  return (
    <video
      className={styles.video}
      muted
      playsInline
      loop
      autoPlay
      preload="auto"
      aria-label="Screen recording: approving a Short in Telegram"
      onError={onError}
    >
      <source src={clip.mp4} type="video/mp4" />
      <source src={clip.webm} type="video/webm" onError={onError} />
    </video>
  );
}

export function PipelineViewer({
  initialMode = 'short',
  telegramClip = real['pipeline-telegram'] ?? null,
}) {
  const [mode, setMode] = useState(initialMode);
  const [clipFailed, setClipFailed] = useState(false);
  const recorded = telegramClip != null && !clipFailed;
  const screenRef = useRef(null);

  // A new mode starts at the top of the screen
  useEffect(() => {
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, [mode]);

  const label = MODES.find(([value]) => value === mode)[1];

  return (
    <div className={styles.viewer}>
      <div className={styles.modes} role="group" aria-label="View">
        {MODES.map(([value, text]) => (
          <button
            key={value}
            className={styles.mode}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {text}
          </button>
        ))}
      </div>

      <figure className={styles.device} data-frame="phone" aria-label={label}>
        <div className={styles.bezel}>
          <div ref={screenRef} className={styles.screen} data-mode={mode}>
            {mode === 'short' ? (
              <ShortPlayer />
            ) : recorded ? (
              <Recording clip={telegramClip} onError={() => setClipFailed(true)} />
            ) : (
              <TelegramChat />
            )}
          </div>
        </div>
      </figure>

      <div className={styles.caption}>
        {mode === 'short' ? (
          <>
            <h3 className={styles.name}>{SHORT.title}</h3>
            <OpenOnYouTube className={styles.link} />
            <p className={styles.note} data-note>
              {SHORT.caption}
            </p>
          </>
        ) : (
          <>
            <h3 className={styles.name}>Telegram approval</h3>
            <a className={styles.link} href={CHANNEL_URL} target="_blank" rel="noopener noreferrer">
              @AlcarazAttack on YouTube ↗
            </a>
            <p className={styles.note} data-note>
              {recorded
                ? 'Screen recording of the review step: nothing publishes until the Short is approved.'
                : 'Scripted replay of the review step. Approve or reject the Short to see what happens.'}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
