import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHANNEL,
  LATEST,
  OLDEST,
  PLAYLISTS,
  POPULAR,
  POSTS,
  VIDEOS,
} from './channel-data';
import { TOP_PIPELINE_SHORT, TOP_SHORT } from './pipeline-data';
import styles from './channel-page.module.css';

const TABS = ['Home', 'Videos', 'Shorts', 'Playlists', 'Posts'];
const SORTS = [
  ['popular', 'Popular', POPULAR],
  ['latest', 'Latest', LATEST],
  ['oldest', 'Oldest', OLDEST],
];
const PAGE = 36; // Shorts grid cards added per scroll

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const embed = id =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`;
const watchUrl = ({ id, kind }) =>
  kind === 'video'
    ? `https://www.youtube.com/watch?v=${id}`
    : `https://www.youtube.com/shorts/${id}`;

// A Short's vertical thumbnail (oar2, up to 1080 × 1920). A few Shorts have none: those
// fall back to the 4:3 one, cropped to the Short inside its black bars. Videos use 16:9.
function Thumb({ id, wide = false, eager = false }) {
  const [fallback, setFallback] = useState(false);
  const file = wide ? 'hqdefault' : fallback ? 'hqdefault' : 'oar2';
  return (
    <img
      className={styles.thumb}
      data-letterbox={(!wide && fallback) || undefined}
      src={`https://i.ytimg.com/vi/${id}/${file}.jpg`}
      alt=""
      loading={eager ? undefined : 'lazy'}
      decoding="async"
      onError={() => setFallback(true)}
    />
  );
}

// One Short in a grid or shelf. rank: its place by views, when the list is ranked.
function ShortCard({ short, rank, current, isNew, onPlay }) {
  return (
    <button
      type="button"
      className={styles.card}
      data-current={current || undefined}
      data-new={isNew || undefined}
      onClick={onPlay}
    >
      <span className={styles.cardThumb}>
        <Thumb id={short.id} />
        {rank && (
          <span className={styles.rank} aria-hidden data-top={rank <= 3 || undefined}>
            {rank}
          </span>
        )}
        {isNew && (
          <span className={styles.newTag} aria-hidden>
            New
          </span>
        )}
        {short.embeddable === false && (
          <span className={styles.ytOnly} title="Plays on YouTube only">
            ↗
          </span>
        )}
      </span>
      <span className={styles.cardTitle}>{short.title}</span>
      <span className={styles.cardViews}>{short.views} views</span>
    </button>
  );
}

function VideoCard({ video, onPlay }) {
  const minutes = video.duration
    ? `${Math.floor(video.duration / 60)}:${String(video.duration % 60).padStart(2, '0')}`
    : null;
  return (
    <button
      type="button"
      className={`${styles.card} ${styles.videoCard}`}
      onClick={onPlay}
    >
      <span className={`${styles.cardThumb} ${styles.wideThumb}`}>
        <Thumb id={video.id} wide />
        {minutes && <span className={styles.duration}>{minutes}</span>}
      </span>
      <span className={styles.cardTitle}>{video.title}</span>
      <span className={styles.cardViews}>{video.views} views</span>
    </button>
  );
}

// A row of cards that scrolls sideways, with arrows like YouTube's shelves
function Shelf({ title, description, action, children }) {
  const rowRef = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setEdges({
      start: row.scrollLeft < 4,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 4,
    });
  }, []);
  useEffect(measure, [measure]);
  const page = direction => {
    const row = rowRef.current;
    row?.scrollBy({
      left: direction * row.clientWidth * 0.85,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  };

  return (
    <section className={styles.shelf} aria-label={title}>
      <div className={styles.shelfHead}>
        <div className={styles.shelfText}>
          <h4 className={styles.shelfTitle}>{title}</h4>
          {description && <p className={styles.shelfDescription}>{description}</p>}
        </div>
        {action}
      </div>
      <div className={styles.shelfBody}>
        <ul ref={rowRef} className={styles.shelfRow} onScroll={measure}>
          {children}
        </ul>
        {!edges.start && (
          <button
            type="button"
            className={styles.arrow}
            data-side="start"
            aria-label={`Scroll ${title} back`}
            onClick={() => page(-1)}
          />
        )}
        {!edges.end && (
          <button
            type="button"
            className={styles.arrow}
            data-side="end"
            aria-label={`Scroll ${title} forward`}
            onClick={() => page(1)}
          />
        )}
      </div>
    </section>
  );
}

// A video whose owner allows playback only on YouTube: its thumbnail and a way there,
// in place of an embed that would only say "Video unavailable"
function YouTubeOnly({ item }) {
  return (
    <div className={styles.youtubeOnly}>
      <Thumb id={item.id} wide={item.kind === 'video'} eager />
      <div className={styles.youtubeOnlyText}>
        <p>This one plays on YouTube only</p>
        <a
          className={styles.youtubeOnlyLink}
          href={watchUrl(item)}
          target="_blank"
          rel="noreferrer"
        >
          Watch on YouTube ↗
        </a>
      </div>
    </div>
  );
}

// The Shorts player that opens over the screen: the list it came from plays in order, up and
// down step through it like the Shorts feed
function Player({ queue, index, label, frame, onStep, onClose }) {
  const item = queue[index];
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const keys = useRef();
  const wide = item.kind === 'video';
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);
  // Esc closes the player only, not the demo around it; arrows step through the queue
  keys.current = event => {
    if (event.key === 'Escape') onClose();
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') onStep(1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') onStep(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  useEffect(() => {
    const node = rootRef.current;
    const onKeyDown = event => keys.current(event);
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      ref={rootRef}
      className={styles.overlay}
      style={frame}
      role="dialog"
      aria-modal="false"
      aria-label={`Playing ${item.title}`}
    >
      <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
        <span aria-hidden>←</span> Back to channel
      </button>
      <div className={styles.stage} data-wide={wide || undefined}>
        <div className={styles.viewer}>
          {item.embeddable === false ? (
            <YouTubeOnly key={item.id} item={item} />
          ) : (
            <iframe
              key={item.id}
              className={styles.frame}
              src={embed(item.id)}
              title={item.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          )}
        </div>
        <div className={styles.viewerText}>
          <p className={styles.viewerRank}>
            {index + 1} of {queue.length} · {label}
          </p>
          <p className={styles.viewerTitle}>{item.title}</p>
          <p className={styles.viewerMeta}>
            {item.id === TOP_SHORT.id
              ? TOP_SHORT.views.toLocaleString('en-US')
              : item.views}{' '}
            views
          </p>
          <a
            className={styles.ghost}
            href={watchUrl(item)}
            target="_blank"
            rel="noreferrer"
          >
            Watch on YouTube ↗
          </a>
        </div>
      </div>
      <div className={styles.steps}>
        <button
          type="button"
          className={styles.step}
          data-dir="up"
          aria-label="Previous"
          disabled={index === 0}
          onClick={() => onStep(-1)}
        />
        <button
          type="button"
          className={styles.step}
          data-dir="down"
          aria-label="Next"
          disabled={index === queue.length - 1}
          onClick={() => onStep(1)}
        />
      </div>
    </div>
  );
}

function PollPost({ post }) {
  return (
    <article className={styles.post}>
      <img
        className={styles.postAvatar}
        src={CHANNEL.avatar}
        alt=""
        width="40"
        height="40"
      />
      <div className={styles.postBody}>
        <p className={styles.postHead}>
          <b>{CHANNEL.name}</b> <span>{post.published}</span>
        </p>
        <p className={styles.postText}>{post.text}</p>
        {post.poll && (
          <>
            <ul className={styles.choices}>
              {post.poll.choices.map(choice => (
                <li key={choice} className={styles.choice}>
                  {choice}
                </li>
              ))}
            </ul>
            <p className={styles.postMeta}>
              {post.poll.votes} · {post.likes} likes ·{' '}
              <a
                href={`https://www.youtube.com/post/${post.id}`}
                target="_blank"
                rel="noreferrer"
              >
                Vote on YouTube ↗
              </a>
            </p>
          </>
        )}
      </div>
    </article>
  );
}

// The channel's public page, recreated in the laptop's screen from channel-data.js: Home,
// Videos, Shorts, Playlists and Posts, every list ranked by views and every item playable.
// The most viewed Short is pinned at the top of Home. Nothing but thumbnails loads until
// the visitor presses play.
// published: { id, key } once the phone approves a Short; the page pins it on Home, flags
// it in the Shorts grid and shows a pop-up.
export function ChannelPage({ active = true, published = null }) {
  const [tab, setTab] = useState('Home');
  const [sort, setSort] = useState('popular');
  const [shown, setShown] = useState(PAGE);
  const [playlistId, setPlaylistId] = useState(null);
  const [featured, setFeatured] = useState(POPULAR[0]);
  const [featuredPlaying, setFeaturedPlaying] = useState(false);
  const [player, setPlayer] = useState(null); // { queue, index, label, frame }
  const [notice, setNotice] = useState(false);
  const rootRef = useRef(null);
  const moreRef = useRef(null);

  const newId = published?.id ?? null;
  const newShort = newId ? POPULAR.find(short => short.id === newId) : null;
  const isTop = featured.id === TOP_SHORT.id;
  const isNew = newId !== null && featured.id === newId;
  const shorts = SORTS.find(([id]) => id === sort)[2];
  const playlist = PLAYLISTS.find(list => list.id === playlistId) ?? null;

  const screen = () => rootRef.current?.closest('[data-frame-screen]');
  const scrollScreen = top =>
    screen()?.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });

  const play = (queue, index, label) => {
    const host = screen();
    setFeaturedPlaying(false);
    setPlayer({
      queue,
      index,
      label,
      frame: host ? { top: host.scrollTop, height: host.clientHeight } : undefined,
    });
  };
  const closePlayer = () => setPlayer(null);

  // The screen holds still under the player
  useEffect(() => {
    const host = screen();
    if (!host || !player) return undefined;
    host.style.overflow = 'hidden';
    return () => {
      host.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player !== null]);

  // Closing the demo stops whatever plays
  useEffect(() => {
    if (!active) {
      setPlayer(null);
      setFeaturedPlaying(false);
    }
  }, [active]);

  const goTo = name => {
    setTab(name);
    setPlaylistId(null);
    const host = screen();
    const tabs = rootRef.current?.querySelector(`.${styles.tabBar}`);
    if (host && tabs && host.scrollTop > tabs.offsetTop) scrollScreen(tabs.offsetTop);
  };

  // More Shorts as the grid's end scrolls into view
  useEffect(() => {
    const sentinel = moreRef.current;
    if (!sentinel || tab !== 'Shorts') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setShown(count => count + PAGE),
      { root: screen(), rootMargin: '0px 0px 400px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sort, shown >= shorts.length]);

  // A Short published from the phone: the most viewed Short stays pinned; the new one shows
  // in its own card under the pin, is flagged in the grids and gets the pop-up
  useEffect(() => {
    if (!published) {
      setFeatured(POPULAR[0]);
      setFeaturedPlaying(false);
      setNotice(false);
      // A new run starts from the top of the channel, where the last one may have scrolled
      scrollScreen(0);
      return undefined;
    }
    const short = POPULAR.find(item => item.id === published.id);
    if (!short) return undefined;
    setPlayer(null);
    setTab('Home');
    setPlaylistId(null);
    setFeatured(POPULAR[0]);
    setFeaturedPlaying(false);
    setNotice(true);
    // Bring the new card into view under the pin, once it has rendered
    requestAnimationFrame(() => {
      const card = rootRef.current?.querySelector('[data-just-published]');
      const host = screen();
      if (!card || !host) return;
      const top =
        card.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
      scrollScreen(Math.max(0, top - host.clientHeight * 0.45));
    });
    const timer = setTimeout(() => setNotice(false), 7000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [published?.key]);

  const showInGrid = () => {
    setNotice(false);
    setTab('Shorts');
    setSort('popular');
    const rank = POPULAR.findIndex(short => short.id === newId);
    setShown(count => Math.max(count, rank + 1));
    requestAnimationFrame(() => {
      const card = rootRef.current?.querySelector('[data-new="true"]');
      const host = screen();
      if (!card || !host) return;
      const top =
        card.getBoundingClientRect().top -
        host.getBoundingClientRect().top +
        host.scrollTop;
      scrollScreen(Math.max(0, top - host.clientHeight / 3));
      card.focus({ preventScroll: true });
    });
  };

  const topShorts = useMemo(() => POPULAR.slice(0, 18), []);

  return (
    <div ref={rootRef} className={styles.page}>
      <img className={styles.banner} src={CHANNEL.banner} alt="" decoding="async" />

      <header className={styles.channel}>
        <img
          className={styles.avatar}
          src={CHANNEL.avatar}
          alt=""
          width="96"
          height="96"
        />
        <div className={styles.channelText}>
          <h3 className={styles.channelName}>{CHANNEL.name}</h3>
          <p className={styles.channelMeta}>
            <b>{CHANNEL.handle}</b> · {CHANNEL.subscribers} · {CHANNEL.videos}
          </p>
          <p className={styles.channelMeta}>{CHANNEL.description}</p>
          <a
            className={styles.subscribe}
            href={CHANNEL.url}
            target="_blank"
            rel="noreferrer"
          >
            Open on YouTube ↗
          </a>
        </div>
      </header>

      <nav className={styles.tabBar} aria-label="Channel">
        <div className={styles.tabs} role="tablist">
          {TABS.map(name => (
            <button
              key={name}
              type="button"
              role="tab"
              className={styles.tab}
              aria-selected={tab === name}
              onClick={() => goTo(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <p className={styles.asOf}>Ranked by views · {CHANNEL.asOf}</p>
      </nav>

      <div className={styles.panel} role="tabpanel" aria-label={tab}>
        {tab === 'Home' && (
          <>
            <section
              key={isNew ? published.key : 'pinned'}
              className={styles.featured}
              data-new={isNew || undefined}
              aria-label="Pinned"
            >
              <div className={styles.player}>
                {featuredPlaying && active && featured.embeddable === false ? (
                  <YouTubeOnly key={featured.id} item={featured} />
                ) : featuredPlaying && active ? (
                  <iframe
                    key={featured.id}
                    className={styles.frame}
                    src={embed(featured.id)}
                    title={featured.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                ) : (
                  <button
                    type="button"
                    className={styles.facade}
                    onClick={() => setFeaturedPlaying(true)}
                    aria-label={`Play "${featured.title}"`}
                  >
                    <Thumb key={featured.id} id={featured.id} eager />
                    <span className={styles.bigPlay} aria-hidden />
                  </button>
                )}
              </div>
              <div className={styles.featuredText}>
                {isTop && (
                  <p className={styles.badge}>
                    <span aria-hidden>📌</span> Pinned · Most viewed on the channel
                  </p>
                )}
                {isNew && (
                  <p className={styles.badge} data-tone="new">
                    Just published from Telegram
                  </p>
                )}
                <p className={styles.featuredTitle}>{featured.title}</p>
                <p className={styles.featuredMeta}>
                  <b className={styles.bigViews}>
                    {isTop ? TOP_SHORT.views.toLocaleString('en-US') : featured.views}
                  </b>{' '}
                  views · as of {CHANNEL.asOf}
                </p>
                {isNew && (
                  <p className={styles.featuredMeta}>
                    The Short you just approved, as it stands on the channel today. The
                    pipeline uploaded it after this same Telegram review.
                  </p>
                )}
                {isTop && (
                  <p className={styles.featuredMeta}>
                    Posted in June 2025, before the pipeline ran. The pipeline’s own most
                    viewed Short:{' '}
                    <button
                      type="button"
                      className={styles.inlineLink}
                      onClick={() =>
                        play(
                          [POPULAR.find(short => short.id === TOP_PIPELINE_SHORT.id)],
                          0,
                          'Made by the pipeline'
                        )
                      }
                    >
                      {TOP_PIPELINE_SHORT.title}
                    </button>{' '}
                    ({TOP_PIPELINE_SHORT.views.toLocaleString('en-US')} views).
                  </p>
                )}
                <a
                  className={styles.ghost}
                  href={watchUrl(featured)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Watch on YouTube ↗
                </a>
              </div>
            </section>

            {newShort && (
              <section
                key={published.key}
                className={styles.justPublished}
                data-just-published
                aria-label="Just published"
              >
                <button
                  type="button"
                  className={styles.justThumb}
                  onClick={() => play([newShort], 0, 'Just published')}
                  aria-label={`Play "${newShort.title}"`}
                >
                  <Thumb id={newShort.id} eager />
                  <span className={styles.bigPlay} aria-hidden />
                </button>
                <div className={styles.featuredText}>
                  <p className={styles.badge} data-tone="new">
                    Just published from Telegram
                  </p>
                  <p className={styles.justTitle}>{newShort.title}</p>
                  <p className={styles.featuredMeta}>
                    <b className={styles.bigViews}>{newShort.views}</b> views · as of{' '}
                    {CHANNEL.asOf}
                  </p>
                  <p className={styles.featuredMeta}>
                    The Short you just approved, as it stands on the channel today. The
                    pipeline uploaded it after this same Telegram review.
                  </p>
                </div>
              </section>
            )}

            <Shelf
              title="Shorts"
              description="Most viewed first"
              action={
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => goTo('Shorts')}
                >
                  View all {POPULAR.length}
                </button>
              }
            >
              {topShorts.map((short, index) => (
                <li key={short.id}>
                  <ShortCard
                    short={short}
                    rank={index + 1}
                    current={short.id === featured.id}
                    isNew={short.id === newId}
                    onPlay={() => play(POPULAR, index, 'Popular Shorts')}
                  />
                </li>
              ))}
            </Shelf>

            {PLAYLISTS.map(list => (
              <Shelf
                key={list.id}
                title={list.title}
                description={list.description}
                action={
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => play(list.items, 0, list.title)}
                  >
                    ▶ Play all
                  </button>
                }
              >
                {list.items.map((short, index) => (
                  <li key={short.id}>
                    <ShortCard
                      short={short}
                      rank={index + 1}
                      onPlay={() => play(list.items, index, list.title)}
                    />
                  </li>
                ))}
              </Shelf>
            ))}
          </>
        )}

        {tab === 'Videos' && (
          <ul className={styles.videoGrid}>
            {VIDEOS.map((video, index) => (
              <li key={video.id}>
                <VideoCard video={video} onPlay={() => play(VIDEOS, index, 'Videos')} />
              </li>
            ))}
          </ul>
        )}

        {tab === 'Shorts' && (
          <>
            <div className={styles.toolbar}>
              <div className={styles.chips} role="group" aria-label="Sort Shorts">
                {SORTS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={styles.chip}
                    aria-pressed={sort === id}
                    onClick={() => {
                      setSort(id);
                      setShown(PAGE);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className={styles.sortNote}>
                {shorts.length} Shorts ·{' '}
                {sort === 'popular'
                  ? 'most to least viewed'
                  : sort === 'latest'
                  ? 'newest first'
                  : 'oldest first'}
              </p>
            </div>
            <ul className={styles.grid}>
              {shorts.slice(0, shown).map((short, index) => (
                <li key={short.id}>
                  <ShortCard
                    short={short}
                    rank={sort === 'popular' ? index + 1 : null}
                    current={short.id === featured.id}
                    isNew={short.id === newId}
                    onPlay={() =>
                      play(
                        shorts,
                        index,
                        `${SORTS.find(([id]) => id === sort)[1]} Shorts`
                      )
                    }
                  />
                </li>
              ))}
            </ul>
            {shown < shorts.length && (
              <div ref={moreRef} className={styles.more} aria-hidden />
            )}
          </>
        )}

        {tab === 'Playlists' && !playlist && (
          <ul className={styles.playlistGrid}>
            {PLAYLISTS.map(list => (
              <li key={list.id}>
                <button
                  type="button"
                  className={styles.playlistCard}
                  onClick={() => setPlaylistId(list.id)}
                >
                  <span className={styles.stack}>
                    <Thumb id={list.cover} />
                    <span className={styles.stackCount}>{list.items.length} videos</span>
                  </span>
                  <span className={styles.cardTitle}>{list.title}</span>
                  <span className={styles.cardViews}>
                    {list.items[0].views} views on its top Short · View full playlist
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {tab === 'Playlists' && playlist && (
          <div className={styles.playlist}>
            <aside className={styles.playlistSide}>
              <button
                type="button"
                className={styles.backLink}
                onClick={() => setPlaylistId(null)}
              >
                ← All playlists
              </button>
              <span className={styles.playlistCover}>
                <Thumb id={playlist.cover} eager />
              </span>
              <h4 className={styles.shelfTitle}>{playlist.title}</h4>
              <p className={styles.shelfDescription}>
                {playlist.items.length} videos · ranked by views
              </p>
              <p className={styles.playlistDescription}>{playlist.description}</p>
              <button
                type="button"
                className={styles.subscribe}
                onClick={() => play(playlist.items, 0, playlist.title)}
              >
                ▶ Play all
              </button>
            </aside>
            <ol className={styles.rows}>
              {playlist.items.map((short, index) => (
                <li key={short.id}>
                  <button
                    type="button"
                    className={styles.row}
                    onClick={() => play(playlist.items, index, playlist.title)}
                  >
                    <span className={styles.rowRank}>{index + 1}</span>
                    <span className={styles.rowThumb}>
                      <Thumb id={short.id} />
                    </span>
                    <span className={styles.rowText}>
                      <span className={styles.cardTitle}>{short.title}</span>
                      <span className={styles.cardViews}>{short.views} views</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        {tab === 'Posts' && (
          <div className={styles.posts}>
            {POSTS.map(post => (
              <PollPost key={post.id} post={post} />
            ))}
          </div>
        )}
      </div>

      {player && active && (
        <Player
          {...player}
          onStep={step =>
            setPlayer(current => ({
              ...current,
              index: Math.min(
                current.queue.length - 1,
                Math.max(0, current.index + step)
              ),
            }))
          }
          onClose={closePlayer}
        />
      )}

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
              Find in Shorts
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
