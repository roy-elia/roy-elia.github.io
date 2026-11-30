import { useEffect, useRef, useState } from 'react';
import { CHANNEL, LATEST, POPULAR } from './channel-data';
import { TOP_PIPELINE_SHORT, TOP_SHORT } from './pipeline-data';
import styles from './channel-page.module.css';

const tabs = [
  ['popular', 'Popular', POPULAR],
  ['latest', 'Latest', LATEST],
];

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// A Short's vertical thumbnail (oar2, up to 1080 × 1920). A few Shorts have none: those
// fall back to the 4:3 one, cropped to the Short inside its black bars.
function Thumb({ id, eager = false }) {
  const [fallback, setFallback] = useState(false);
  return (
    <img
      className={styles.thumb}
      data-letterbox={fallback || undefined}
      src={`https://i.ytimg.com/vi/${id}/${fallback ? 'hqdefault' : 'oar2'}.jpg`}
      alt=""
      loading={eager ? undefined : 'lazy'}
      decoding="async"
      onError={() => setFallback(true)}
    />
  );
}

// The channel's Shorts page, recreated in the laptop's screen from its public listing
// (channel-data.js). Any Short plays in the player at the top; the most viewed is loaded
// there first. Only the player's thumbnail loads until the visitor presses play.
// published: { id, key } once the phone approves a Short; the page pops it into the player
// and marks it in the grid.
export function ChannelPage({ active = true, published = null }) {
  const [tab, setTab] = useState('popular');
  const [selected, setSelected] = useState(POPULAR[0]);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState(false);
  const rootRef = useRef(null);
  const list = tabs.find(([id]) => id === tab)[2];
  const isTop = selected.id === TOP_SHORT.id;
  const newId = published?.id ?? null;
  const isNew = newId !== null && selected.id === newId;
  const newShort = newId ? POPULAR.find(item => item.id === newId) : null;

  const screen = () => rootRef.current?.closest('[data-frame-screen]');
  const scrollScreen = top =>
    screen()?.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });

  const play = short => {
    setSelected(short);
    setPlaying(true);
    scrollScreen(0);
  };

  // A Short published from the phone: load it in the player, flag it, show the pop-up
  useEffect(() => {
    if (!published) {
      setSelected(POPULAR[0]);
      setPlaying(false);
      setNotice(false);
      return undefined;
    }
    const short = POPULAR.find(item => item.id === published.id);
    if (!short) return undefined;
    setTab('popular');
    setSelected(short);
    setPlaying(false);
    setNotice(true);
    scrollScreen(0);
    const timer = setTimeout(() => setNotice(false), 7000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [published?.key]);

  const showInGrid = () => {
    setNotice(false);
    const card = rootRef.current?.querySelector('[data-new="true"]');
    const host = screen();
    if (!card || !host) return;
    const top =
      card.getBoundingClientRect().top -
      host.getBoundingClientRect().top +
      host.scrollTop;
    scrollScreen(Math.max(0, top - host.clientHeight / 3));
    card.focus({ preventScroll: true });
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

      <section
        key={isNew ? published.key : 'player'}
        className={styles.featured}
        data-new={isNew || undefined}
        aria-label="Player"
      >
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
              <Thumb key={selected.id} id={selected.id} eager />
              <span className={styles.bigPlay} aria-hidden />
            </button>
          )}
        </div>
        <div className={styles.featuredText}>
          {isTop && <p className={styles.badge}>Most viewed on the channel</p>}
          {isNew && (
            <p className={styles.badge} data-tone="new">
              Just published from Telegram
            </p>
          )}
          <p className={styles.featuredTitle}>{selected.title}</p>
          <p className={styles.featuredMeta}>
            {isTop ? TOP_SHORT.views.toLocaleString('en-US') : selected.views} views · as
            of {CHANNEL.asOf}
          </p>
          {isNew && (
            <p className={styles.featuredMeta}>
              The Short you just approved, as it stands on the channel today. The pipeline
              uploaded it after this same Telegram review.
            </p>
          )}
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

      <div className={styles.toolbar}>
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
        <p className={styles.sortNote}>
          {tab === 'popular' ? 'Most to least viewed' : 'Newest first'}
        </p>
      </div>

      <ul className={styles.grid}>
        {list.map((short, index) => (
          <li key={short.id}>
            <button
              type="button"
              className={styles.card}
              data-current={short.id === selected.id}
              data-new={short.id === newId || undefined}
              onClick={() => play(short)}
            >
              <span className={styles.cardThumb}>
                <Thumb id={short.id} />
                {tab === 'popular' && (
                  <span className={styles.rank} aria-hidden>
                    {index + 1}
                  </span>
                )}
                {short.id === newId && (
                  <span className={styles.newTag} aria-hidden>
                    New
                  </span>
                )}
              </span>
              <span className={styles.cardTitle}>{short.title}</span>
              <span className={styles.cardViews}>{short.views} views</span>
            </button>
          </li>
        ))}
      </ul>

      {/* The pop-up when the phone publishes: the cause on one device, the effect here */}
      <div className={styles.noticeRegion} role="status">
        {notice && newShort && (
          <div key={published.key} className={styles.notice}>
            <span className={styles.noticeThumb}>
              <Thumb id={newId} eager />
            </span>
            <span className={styles.noticeText}>
              <b>Published</b>
              <span>{newShort.title}</span>
            </span>
            <button type="button" className={styles.noticeButton} onClick={showInGrid}>
              Find in Popular
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
