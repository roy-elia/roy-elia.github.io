import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CHANNEL,
  LATEST,
  OLDEST,
  PLAYLISTS,
  POPULAR,
  POSTS,
  VIDEOS,
} from './channel-data';
import { PUBLISH_STEPS, REVIEW, TOP_PIPELINE_SHORT, TOP_SHORT } from './pipeline-data';
import { useEmbedState } from './youtube-embed';
import styles from './channel-page.module.css';

const TABS = ['Home', 'Videos', 'Shorts', 'Playlists', 'Posts'];
const SORTS = [
  ['popular', 'Popular', POPULAR],
  ['latest', 'Latest', LATEST],
  ['oldest', 'Oldest', OLDEST],
];
const PAGE = 36; // Shorts grid cards added per scroll
const UPLOAD_STEP = PUBLISH_STEPS.findIndex(step => step.id === 'upload');
const SLOT_SCROLL_MS = 450;
const SLOT_CLOSE_MS = 300;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const embed = id =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(
    window.location.origin
  )}`;
const watchUrl = ({ id, kind }) =>
  kind === 'video'
    ? `https://www.youtube.com/watch?v=${id}`
    : `https://www.youtube.com/shorts/${id}`;

// Thumbnails come from i.ytimg.com in the smallest variant that stays sharp at twice the size
// it is drawn: a Short's 9:16 picture sits centred in a 4:3 frame there (480 × 360 hq, 640 ×
// 480 sd), so it is cropped to the Short; a video's 16:9 picture is mq (320 × 180) or hq.
// size: 'card' for grid and shelf cards, 'large' for the few big ones (the pin, a cover).
// width and height are the image's own, so the page reserves its box before it loads.
const THUMB_FILE = {
  short: { card: 'hqdefault', large: 'sddefault' },
  video: { card: 'mqdefault', large: 'hqdefault' },
};
const THUMB_SIZE = {
  short: { card: [480, 360], large: [640, 480] },
  video: { card: [320, 180], large: [480, 360] },
};

function Thumb({ id, wide = false, size = 'card', eager = false }) {
  const [fallback, setFallback] = useState(false);
  const kind = wide ? 'video' : 'short';
  // sddefault is missing for some uploads; hqdefault always exists
  const file = fallback ? 'hqdefault' : THUMB_FILE[kind][size];
  const [width, height] = fallback ? [480, 360] : THUMB_SIZE[kind][size];
  return (
    <img
      className={styles.thumb}
      data-letterbox={!wide || undefined}
      data-size={size}
      src={`https://i.ytimg.com/vi/${id}/${file}.jpg`}
      width={width}
      height={height}
      alt=""
      loading={eager ? undefined : 'lazy'}
      decoding="async"
      onError={() => setFallback(true)}
    />
  );
}

// One Short in a grid or shelf. rank: its place by views, when the list is ranked.
// A Short whose owner turned off embedding is a link out to YouTube (a new tab), and says
// so on its thumbnail before the tap.
function ShortCard({ short, rank, current, isNew, onPlay }) {
  const inner = (
    <>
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
        {short.embeddable === false && <span className={styles.ytOnly}>YouTube</span>}
      </span>
      <span className={styles.cardTitle}>{short.title}</span>
      <span className={styles.cardViews}>
        {short.views} views
        {short.embeddable === false && (
          <span className={styles.srOnly}>. Opens on YouTube in a new tab</span>
        )}
      </span>
    </>
  );
  const props = {
    className: styles.card,
    'data-current': current || undefined,
    'data-new': isNew || undefined,
    'data-roving': '',
    tabIndex: -1,
  };
  return short.embeddable === false ? (
    <a {...props} href={watchUrl(short)} target="_blank" rel="noreferrer">
      {inner}
    </a>
  ) : (
    <button type="button" {...props} onClick={onPlay}>
      {inner}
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
      data-roving=""
      tabIndex={-1}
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

// A list of cards that is one tab stop: Tab enters it once and leaves it, and the arrow keys
// (Home and End too) move between its cards, as in a grid. Cards carry data-roving and
// tabindex -1; the one last focused (the first, to begin with) holds tabindex 0. Done on the
// DOM, so a grid of hundreds of cards re-renders nothing as focus moves.
function RovingList({ as: Tag = 'ul', outerRef, children, ...props }) {
  const ref = useRef(null);
  const items = () => [...(ref.current?.querySelectorAll('[data-roving]') ?? [])];
  const mark = target => {
    items().forEach(item => item.setAttribute('tabindex', item === target ? '0' : '-1'));
  };
  // Cards come and go (the grid grows, a tab changes): keep exactly one tab stop
  useLayoutEffect(() => {
    const all = items();
    if (all.length && !all.some(item => item.getAttribute('tabindex') === '0'))
      mark(all[0]);
  });
  const onKeyDown = event => {
    const all = items();
    const index = all.indexOf(document.activeElement);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    let next = null;
    if (event.key === 'ArrowRight') next = all[index + 1];
    else if (event.key === 'ArrowLeft') next = all[index - 1];
    else if (event.key === 'Home') next = all[0];
    else if (event.key === 'End') next = all[all.length - 1];
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // The nearest card in the row below or above, by its position on screen
      const here = all[index].getBoundingClientRect();
      const down = event.key === 'ArrowDown';
      let best = Infinity;
      all.forEach(item => {
        const box = item.getBoundingClientRect();
        const dy = down ? box.top - here.bottom + 1 : here.top - box.bottom + 1;
        if (dy < 0) return;
        const cost = dy * 4 + Math.abs(box.left - here.left);
        if (cost < best) {
          best = cost;
          next = item;
        }
      });
    } else return;
    if (!next) return;
    event.preventDefault();
    mark(next);
    next.focus();
  };
  return (
    <Tag
      ref={node => {
        ref.current = node;
        if (outerRef) outerRef.current = node;
      }}
      {...props}
      onKeyDown={onKeyDown}
      onFocus={event => event.target.hasAttribute?.('data-roving') && mark(event.target)}
    >
      {children}
    </Tag>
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
        <RovingList outerRef={rowRef} className={styles.shelfRow} onScroll={measure}>
          {children}
        </RovingList>
        {!edges.start && (
          <button
            type="button"
            className={styles.arrow}
            data-side="start"
            tabIndex={-1}
            aria-label={`Scroll ${title} back`}
            onClick={() => page(-1)}
          />
        )}
        {!edges.end && (
          <button
            type="button"
            className={styles.arrow}
            data-side="end"
            tabIndex={-1}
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
      <Thumb id={item.id} wide={item.kind === 'video'} size="large" eager />
      <div className={styles.youtubeOnlyText}>
        <p>This one plays on YouTube only</p>
        <a
          className={styles.youtubeOnlyLink}
          href={watchUrl(item)}
          target="_blank"
          rel="noreferrer"
        >
          Watch on YouTube
        </a>
      </div>
    </div>
  );
}

// A YouTube player under its own thumbnail, which stays until the video plays. If the player
// waits for a click or never reports, the thumbnail goes anyway, so YouTube's own play button
// is never hidden for long.
function Embed({ item }) {
  const { ref, ready, blocked, listen } = useEmbedState(true, {
    delay: 150,
    timeout: 6000,
  });
  if (item.embeddable === false || blocked) return <YouTubeOnly item={item} />;
  return (
    <>
      <iframe
        ref={ref}
        className={styles.frame}
        src={embed(item.id)}
        title={item.title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        onLoad={listen}
      />
      <span className={styles.still} data-gone={ready || undefined} aria-hidden>
        <Thumb id={item.id} wide={item.kind === 'video'} size="large" eager />
        <span className={styles.wait} />
      </span>
    </>
  );
}

// The Short on its way from the phone, in its own row under the pin: an empty slot while the
// run checks the file, a line that fills as it uploads, then the Short itself.
// state: 'waiting' | 'uploading' | 'published'  ·  closing: the run stopped or starts again
// arriving: its picture is still travelling from the phone (short-flight.jsx); landed: it came that way
function PublishSlot({ short, state, closing, arriving, landed, onPlay, onFind }) {
  const published = state === 'published';
  return (
    <section
      className={styles.slot}
      data-publish-slot
      data-state={state}
      data-closing={closing || undefined}
      data-arriving={arriving || undefined}
      data-landed={landed || undefined}
      aria-label={published ? 'Just published' : 'Publishing'}
    >
      <div className={styles.slotClip}>
        <div className={styles.slotRow}>
          <div className={styles.slotThumb} data-flight-to>
            <span className={styles.slotPicture}>
              <Thumb id={short.id} size="large" eager />
            </span>
            {published && (
              <button
                type="button"
                className={styles.slotPlay}
                onClick={onPlay}
                aria-label={`Play "${short.title}"`}
              >
                <span className={styles.bigPlay} aria-hidden />
              </button>
            )}
          </div>
          <div className={styles.featuredText}>
            <p className={styles.badge} data-tone={published ? 'new' : undefined}>
              {published ? 'Just published from Telegram' : 'Publishing'}
            </p>
            <div className={styles.slotText}>
              <p className={styles.justTitle}>{short.title}</p>
              <p className={styles.featuredMeta}>
                <b className={styles.bigViews}>{short.views}</b> views · as of{' '}
                {CHANNEL.asOf}
              </p>
              <p className={`${styles.featuredMeta} ${styles.slotNote}`}>
                The Short you just approved, as it stands on the channel today. The
                pipeline uploaded it after this same Telegram review.
              </p>
              <button type="button" className={styles.chip} onClick={onFind}>
                Find in Shorts
              </button>
            </div>
          </div>
        </div>
        <span className={styles.slotLine} aria-hidden />
      </div>
    </section>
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
        Back to channel
      </button>
      <div className={styles.stage} data-wide={wide || undefined}>
        <div className={styles.viewer}>
          <Embed key={item.id} item={item} />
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
            Watch on YouTube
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
                Vote on YouTube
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
// phase, step: where the phone's review stands; while it publishes, Home opens a slot under
// the pin for the Short.
// published: { id, key, arriving, landed } once it is up; the slot shows it and the grids flag it.
export function ChannelPage({
  active = true,
  phase = 'review',
  step = -1,
  published = null,
}) {
  const [tab, setTab] = useState('Home');
  const [sort, setSort] = useState('popular');
  const [shown, setShown] = useState(PAGE);
  const [playlistId, setPlaylistId] = useState(null);
  const featured = POPULAR[0];
  const [featuredPlaying, setFeaturedPlaying] = useState(false);
  const [player, setPlayer] = useState(null); // { queue, index, label, frame }
  const rootRef = useRef(null);
  const moreRef = useRef(null);

  const newId = published?.id ?? null;
  const isTop = featured.id === TOP_SHORT.id;
  const shorts = SORTS.find(([id]) => id === sort)[2];
  const playlist = PLAYLISTS.find(list => list.id === playlistId) ?? null;

  const screen = () => rootRef.current?.closest('[data-frame-screen]');
  const scrollScreen = top =>
    screen()?.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });

  // The slot under the pin: open while the phone publishes and after, null otherwise. Once
  // it has no state left it closes in the one it had.
  const slotState = published
    ? 'published'
    : phase !== 'publishing'
      ? null
      : step >= UPLOAD_STEP
        ? 'uploading'
        : 'waiting';
  const [lastSlot, setLastSlot] = useState(null);
  useLayoutEffect(() => {
    if (slotState) {
      setLastSlot(slotState);
      return undefined;
    }
    const timer = setTimeout(
      () => setLastSlot(null),
      reducedMotion() ? 0 : SLOT_CLOSE_MS
    );
    return () => clearTimeout(timer);
  }, [slotState]);
  const slotShort = POPULAR.find(short => short.id === (newId ?? REVIEW.id));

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

  // The phone starts publishing: back to Home, with the slot in the middle of the screen
  // before anything lands in it. A new review starts from the top of the channel.
  const reviewing = phase === 'review';
  const publishing = phase === 'publishing';
  useEffect(() => {
    if (reviewing) scrollScreen(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing]);
  useEffect(() => {
    if (!publishing) return undefined;
    setPlayer(null);
    setTab('Home');
    setPlaylistId(null);
    setFeaturedPlaying(false);
    const host = screen();
    let frame = requestAnimationFrame(() => {
      const slot = rootRef.current?.querySelector('[data-publish-slot]');
      if (!slot || !host) return;
      const from = host.scrollTop;
      const top =
        slot.getBoundingClientRect().top - host.getBoundingClientRect().top + from;
      const to = Math.max(0, top - (host.clientHeight - slot.offsetHeight) / 2);
      if (reducedMotion()) {
        host.scrollTop = to;
        return;
      }
      const start = performance.now();
      const move = now => {
        const t = Math.min(1, Math.max(0, (now - start) / SLOT_SCROLL_MS));
        const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
        host.scrollTop = from + (to - from) * eased;
        if (t < 1) frame = requestAnimationFrame(move);
      };
      frame = requestAnimationFrame(move);
    });
    // The visitor's own scroll wins
    const stop = () => cancelAnimationFrame(frame);
    host?.addEventListener('wheel', stop, { passive: true });
    host?.addEventListener('pointerdown', stop);
    return () => {
      stop();
      host?.removeEventListener('wheel', stop);
      host?.removeEventListener('pointerdown', stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishing]);

  const showInGrid = () => {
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

  // Tabs are one tab stop: arrows move between them and select, as a tablist does
  const onTabKey = event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const edge = { Home: 0, End: TABS.length - 1 }[event.key];
    if (step === undefined && edge === undefined) return;
    event.preventDefault();
    const index = TABS.indexOf(tab);
    const next = edge ?? (index + step + TABS.length) % TABS.length;
    goTo(TABS[next]);
    requestAnimationFrame(() => {
      const tabs = rootRef.current?.querySelectorAll('[role="tab"]');
      tabs?.[next]?.focus({ preventScroll: true });
    });
  };

  return (
    <div ref={rootRef} className={styles.page}>
      <img
        className={styles.banner}
        src={CHANNEL.banner}
        width="2120"
        height="351"
        alt=""
        decoding="async"
      />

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
            Open on YouTube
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
              tabIndex={tab === name ? 0 : -1}
              onKeyDown={onTabKey}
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
            <section className={styles.featured} aria-label="Pinned">
              <div className={styles.player}>
                {featuredPlaying && active ? (
                  <Embed item={featured} />
                ) : (
                  <button
                    type="button"
                    className={styles.facade}
                    onClick={() => setFeaturedPlaying(true)}
                    aria-label={`Play "${featured.title}"`}
                  >
                    <Thumb key={featured.id} id={featured.id} size="large" eager />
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
                <p className={styles.featuredTitle}>{featured.title}</p>
                <p className={styles.featuredMeta}>
                  <b className={styles.bigViews}>
                    {isTop ? TOP_SHORT.views.toLocaleString('en-US') : featured.views}
                  </b>{' '}
                  views · as of {CHANNEL.asOf}
                </p>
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
                  Watch on YouTube
                </a>
              </div>
            </section>

            {(slotState ?? lastSlot) && slotShort && (
              <PublishSlot
                short={slotShort}
                state={slotState ?? lastSlot}
                closing={!slotState}
                arriving={published?.arriving}
                landed={published?.landed}
                onPlay={() => play([slotShort], 0, 'Just published')}
                onFind={showInGrid}
              />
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
          <RovingList className={styles.videoGrid}>
            {VIDEOS.map((video, index) => (
              <li key={video.id}>
                <VideoCard video={video} onPlay={() => play(VIDEOS, index, 'Videos')} />
              </li>
            ))}
          </RovingList>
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
            <RovingList className={styles.grid}>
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
            </RovingList>
            {shown < shorts.length && (
              <div ref={moreRef} className={styles.more} aria-hidden />
            )}
          </>
        )}

        {tab === 'Playlists' && !playlist && (
          <RovingList className={styles.playlistGrid}>
            {PLAYLISTS.map(list => (
              <li key={list.id}>
                <button
                  type="button"
                  className={styles.playlistCard}
                  data-roving=""
                  tabIndex={-1}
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
          </RovingList>
        )}

        {tab === 'Playlists' && playlist && (
          <div className={styles.playlist}>
            <aside className={styles.playlistSide}>
              <button
                type="button"
                className={styles.backLink}
                onClick={() => setPlaylistId(null)}
              >
                All playlists
              </button>
              <span className={styles.playlistCover}>
                <Thumb id={playlist.cover} size="large" eager />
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
            <RovingList as="ol" className={styles.rows}>
              {playlist.items.map((short, index) => (
                <li key={short.id}>
                  <button
                    type="button"
                    className={styles.row}
                    data-roving=""
                    tabIndex={-1}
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
            </RovingList>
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
    </div>
  );
}
