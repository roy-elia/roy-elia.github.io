import { useState } from 'react';
import { TOP_SHORT } from './pipeline-data';
import styles from './pipeline-demo.module.css';

// Click-to-load facade: only a ~13 KB thumbnail loads until the visitor presses play.
export function TopShort({ landed }) {
  const [playing, setPlaying] = useState(false);
  if (!TOP_SHORT.id) return null;
  const { id, title, views, asOf, published, channel, channelUrl } = TOP_SHORT;
  const watchUrl = `https://www.youtube.com/shorts/${id}`;

  return (
    <section className={styles.short} aria-label="Most viewed Short on the channel">
      <p className={styles.kicker}>Where approved videos land</p>
      <div className={styles.phone} data-landed={landed}>
        <div className={styles.screen}>
          {playing ? (
            <iframe
              className={styles.frame}
              src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
              title={title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className={styles.facade}
              onClick={() => setPlaying(true)}
              aria-label={`Play "${title}"`}
            >
              <img
                src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <span className={styles.bigPlay} aria-hidden>
                ▶
              </span>
            </button>
          )}
        </div>
      </div>
      <div className={styles.shortMeta}>
        <p className={styles.badge}>Most viewed on the channel</p>
        <p className={styles.shortTitle}>{title}</p>
        <p className={styles.shortStats}>
          {views.toLocaleString('en-US')} views · as of {asOf}
        </p>
        <p className={styles.shortStats}>
          Published by this pipeline on {published} to{' '}
          <a href={channelUrl} target="_blank" rel="noreferrer">
            {channel}
          </a>
        </p>
        <a className={styles.watch} href={watchUrl} target="_blank" rel="noreferrer">
          Watch on YouTube ↗
        </a>
      </div>
    </section>
  );
}
