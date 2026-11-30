import { useRef, useState } from 'react';
import { CHANNEL, LATEST, POPULAR } from './channel-data';
import { TOP_PIPELINE_SHORT, TOP_SHORT } from './pipeline-data';
import styles from './channel-page.module.css';

const tabs = [
  ['popular', 'Popular', POPULAR],
  ['latest', 'Latest', LATEST],
];

const thumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

// The channel's Shorts page, recreated in the laptop's screen from its public listing
// (channel-data.js). Any Short plays in the player at the top; the most viewed is loaded
// there first. Only the player's thumbnail loads until the visitor presses play.
export function ChannelPage({ active = true }) {
  const [tab, setTab] = useState('popular');
  const [selected, setSelected] = useState(POPULAR[0]);
  const [playing, setPlaying] = useState(false);
  const rootRef = useRef(null);
  const list = tabs.find(([id]) => id === tab)[2];
  const isTop = selected.id === TOP_SHORT.id;

  const play = short => {
    setSelected(short);
    setPlaying(true);
    rootRef.current
      ?.closest('[data-frame-screen]')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div ref={rootRef} className={styles.page}>
      <header className={styles.channel}>
        <img
          className={styles.avatar}
          src={CHANNEL.avatar}
          alt=""
          width="72"
          height="72"
        />
        <div className={styles.channelText}>
          <h3 className={styles.channelName}>{CHANNEL.name}</h3>
          <p className={styles.channelMeta}>
            {CHANNEL.handle} · {CHANNEL.subscribers} · {CHANNEL.videos}
          </p>
        </div>
        <a
          className={styles.subscribe}
          href={CHANNEL.url}
          target="_blank"
          rel="noreferrer"
        >
          Open on YouTube ↗
        </a>
      </header>

      <section className={styles.featured} aria-label="Player">
        <div className={styles.player}>
          {playing && active ? (
            <iframe
              key={selected.id}
              className={styles.frame}
              src={`https://www.youtube-nocookie.com/embed/${selected.id}?autoplay=1&playsinline=1&rel=0`}
              title={selected.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className={styles.facade}
              onClick={() => setPlaying(true)}
              aria-label={`Play "${selected.title}"`}
            >
              <img src={thumb(selected.id)} alt="" decoding="async" />
              <span className={styles.bigPlay} aria-hidden>
                ▶
              </span>
            </button>
          )}
        </div>
        <div className={styles.featuredText}>
          {isTop && <p className={styles.badge}>Most viewed on the channel</p>}
          <p className={styles.featuredTitle}>{selected.title}</p>
          <p className={styles.featuredMeta}>
            {isTop ? TOP_SHORT.views.toLocaleString('en-US') : selected.views} views · as
            of {CHANNEL.asOf}
          </p>
          {isTop && (
            <p className={styles.featuredMeta}>
              Posted in June 2025, before the pipeline ran. The pipeline’s own most viewed
              Short:{' '}
              <button
                type="button"
                className={styles.inlineLink}
                onClick={() =>
                  play({
                    id: TOP_PIPELINE_SHORT.id,
                    title: TOP_PIPELINE_SHORT.title,
                    views: `${Math.round(TOP_PIPELINE_SHORT.views / 1000)}K`,
                  })
                }
              >
                {TOP_PIPELINE_SHORT.title}
              </button>{' '}
              ({TOP_PIPELINE_SHORT.views.toLocaleString('en-US')} views).
            </p>
          )}
          <a
            className={styles.watch}
            href={`https://www.youtube.com/shorts/${selected.id}`}
            target="_blank"
            rel="noreferrer"
          >
            Watch on YouTube ↗
          </a>
        </div>
      </section>

      <div className={styles.tabs} role="group" aria-label="Sort Shorts">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={styles.tab}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className={styles.grid}>
        {list.map(short => (
          <li key={short.id}>
            <button
              type="button"
              className={styles.card}
              data-current={short.id === selected.id}
              onClick={() => play(short)}
            >
              <span className={styles.cardThumb}>
                <img src={thumb(short.id)} alt="" loading="lazy" decoding="async" />
              </span>
              <span className={styles.cardTitle}>{short.title}</span>
              <span className={styles.cardViews}>{short.views} views</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
