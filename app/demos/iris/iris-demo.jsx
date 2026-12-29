import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
// The device frame is Casa's, so this laptop matches the other demos and the 3D laptop
import frames from '../casa/pdp-viewer.module.css';
import fills from '../fills.module.css';
import { CaptionLinks, ResetButton } from '../caption';
import { Coach, CoachDock, CoachPopover, CoachRing, useCoachLayout, useLastTip, useNarrow } from '../coach';
import { DemoFilm, filmFirst, markFilmSeen } from '../film/demo-film';
import { films } from '../film/films';
import { IrisDesktop } from './iris-desktop';
import { KEYMAPS, useKeymap } from './keymap';
import { KINDS } from './wheel-data';
import styles from './iris-demo.module.css';

// The recording's player is only needed on "Watch it on a Mac": it loads after the first screen, in idle time
const loadPlayer = () =>
  Promise.all([import('./footage-player'), import('./footage')]).then(([player, footage]) => ({
    default: function IrisPlayer(props) {
      return <player.FootagePlayer clip={footage.irisClip} {...props} />;
    },
  }));
let playerModule;
const preloadPlayer = () => (playerModule ??= loadPlayer());
const LazyPlayer = lazy(preloadPlayer);

// Real footage: a screen recording of Iris running on a clean Mac desktop, used live in Finder on sample
// files. Chapter and caption times are seconds into media-src/footage/iris.mov.
export const chapters = [
  { start: 0, title: 'Convert a file', body: 'Drag a file and hold ⇧. Tap ⇧ again for more formats, then drop on WebP.' },
  { start: 5, title: 'Three wheels', body: '⇧ Convert, ⌘ Tools, ⌃ Actions: switch keys mid-drag to switch wheels.' },
  { start: 10, title: 'Strip metadata', body: 'Tools › Metadata shows what a photo carries, and strips it.' },
  { start: 14, title: 'Compress video', body: 'Drag a video, hold ⌘, drop on Compress.' },
  { start: 19.5, title: 'Document to PDF', body: 'The wheel changes with the file: a Word document offers document formats.' },
  { start: 23, title: 'Zip everything', body: 'Select all, hold ⌃, drop on Zip.' },
];

export const captions = [
  { start: 0, end: 1.4, text: 'Drag aurora.png and hold ⇧.' },
  { start: 1.4, end: 2.6, text: '⇧ again: a second page of formats.' },
  { start: 2.6, end: 5.0, text: 'Drop on WebP: the copy appears next to the original.' },
  { start: 5.0, end: 8.4, text: 'One drag, every wheel: ⇧, ⌘, ⌘ again, ⌃.' },
  { start: 8.4, end: 10.0, text: 'Back to ⌘ and drop on Metadata.' },
  { start: 10.0, end: 14.0, text: 'Strip All Metadata writes a clean copy.' },
  { start: 14.0, end: 17.5, text: 'A video gets video tools. Drop on Compress.' },
  { start: 17.5, end: 19.5, text: 'Pick a strength, and it saves a smaller copy.' },
  { start: 19.5, end: 23.0, text: 'notes.docx to PDF in one drop.' },
  { start: 23.0, end: 26.5, text: 'Select all, drag, hold ⌃, drop on Zip.' },
  { start: 26.5, end: 30.4, text: 'Archive.zip, with an undo if you change your mind.' },
];

// Where the player zooms, from these times on: the top-left x and y and the width, as shares of
// the frame (the height follows the frame's own shape). The Finder window sits in the top-left
// three quarters; while a wheel is open the view pushes in on it, then pulls back for the result.
const WINDOW = { x: 0, y: 0, w: 0.75 };
const WHEEL = { x: 0.16, y: 0.28, w: 0.55 };
export const focus = [
  { start: 0, ...WINDOW },
  { start: 0.9, ...WHEEL },
  { start: 3.4, ...WINDOW },
  { start: 5.4, ...WHEEL },
  // The Metadata window reaches further down: its Cancel and Save Copy row
  { start: 9.8, x: 0, y: 0, w: 0.82 },
  { start: 13.4, ...WINDOW },
  { start: 14.9, ...WHEEL },
  { start: 16.4, ...WINDOW },
  { start: 20, ...WHEEL },
  { start: 21.4, ...WINDOW },
  { start: 24.9, ...WHEEL },
  { start: 26.4, ...WINDOW },
];

// The guided tour: open a wheel, see all three, turn a page, then do one thing on each (⇧ Convert, ⌘ Tools,
// ⌃ Actions), with Quick Look between. Each step is done when the desktop reports it (onTour).
export const TOUR = [
  { key: 'drag', label: 'Open a wheel' },
  { key: 'wheels', label: 'All three wheels' },
  { key: 'page', label: 'More options' },
  { key: 'convert', label: 'Convert' },
  { key: 'tools', label: 'Tools' },
  { key: 'look', label: 'Preview' },
  { key: 'actions', label: 'Actions' },
];

const KIND_NAME = { convert: 'Convert', tools: 'Tools', actions: 'Actions' };

export const TOUR_START = {
  opened: false,
  kinds: [],
  paged: false,
  converted: false,
  tooled: false,
  looked: false,
  zipped: false,
  wheel: null,
  selected: 0,
  busy: false,
  dragging: false,
  moving: false,
};

// The steps about the wheels themselves: only on these does a wheel say "again for more" under its rim. Later the
// job is to pick something, and a second label beside the tip would only crowd it
const WHEEL_STEPS = new Set(['wheels', 'page', 'convert']);

export function tourStep(tour) {
  const done = {
    drag: tour.opened,
    wheels: tour.kinds.length === 3,
    page: tour.paged,
    convert: tour.converted,
    tools: tour.tooled,
    look: tour.looked,
    actions: tour.zipped,
  };
  const index = TOUR.findIndex(step => !done[step.key]);
  return { index, key: index === -1 ? null : TOUR[index].key };
}

const seeKind = (kinds, kind) => (kind && !kinds.includes(kind) ? [...kinds, kind] : kinds);

export function tourReduce(tour, event) {
  switch (event.type) {
    case 'wheel':
      return {
        ...tour,
        opened: tour.opened || event.open,
        kinds: event.open ? seeKind(tour.kinds, event.kind) : tour.kinds,
        wheel: event.open ? { mode: event.mode, count: event.count, kind: event.kind, page: event.page ?? 0 } : null,
      };
    case 'switch':
      return { ...tour, kinds: seeKind(tour.kinds, event.kind), wheel: tour.wheel && { ...tour.wheel, kind: event.kind, page: 0 } };
    case 'page':
      return { ...tour, paged: true };
    case 'run':
      return {
        ...tour,
        converted: tour.converted || event.kind === 'convert',
        tooled: tour.tooled || event.kind === 'tools',
        zipped: tour.zipped || (event.kind === 'actions' && event.count > 1),
      };
    case 'look':
      return { ...tour, looked: true };
    case 'select':
      return tour.selected === event.count ? tour : { ...tour, selected: event.count };
    case 'busy':
      return tour.busy === event.busy ? tour : { ...tour, busy: event.busy };
    case 'dragging':
      return tour.dragging === event.on ? tour : { ...tour, dragging: event.on };
    case 'moving':
      return tour.moving === event.on ? tour : { ...tour, moving: event.on };
    default:
      return tour;
  }
}

// What the coach says for the step the visitor is on: one short line, a second only when it helps. The tip sits in
// the empty lower part of the Finder window (Finder is too full of names for a tip beside a file); a ring marks one
// file or button, and on a wheel the petal to pick glows in the wheel's own lilac (`glow`) instead. A wheel with
// another page says "again for more" under its own rim (IrisWheel's `more`), so the tip need not. `touch`: no keys
// to hold, so the words follow the phone's path. `keymap`: the visitor's own keys, ⇧ ⌘ ⌃ on a Mac, Shift Ctrl Alt
// on a PC
export function irisCoach(tour, { touch, keymap = KEYMAPS.mac }) {
  const { index, key } = tourStep(tour);
  const KEY = kind => keymap[kind].label;
  const fileIcon = '[data-file="aurora"] [data-coach-icon]';
  const kindButton = kind => `[data-coach-kind="${kind}"]`;
  const open = tour.wheel;
  const dragging = open?.mode === 'drag' && !touch;
  const verb = touch ? 'Tap' : 'Click';
  const base = {
    index,
    dock: '[data-coach="files"]',
    avoid: ['[data-coach="wheel"]', '[data-coach="wheel"] p', '[data-file]'],
    // Files under an open wheel are hidden by it anyway; the wheel and its "again for more" line never are
    shun: ['[data-coach="wheel"]', '[data-coach="wheel"] p'],
  };
  const onWheel = { target: '[data-coach="wheel"]', ring: false };

  // Bring the visitor to `kind`'s wheel, then glow `petal` on it (no `petal`: any of them will do, so none glows)
  const onWheelOf = (kind, petal, closed) => {
    const name = petal ?? 'any format';
    const pick = open?.mode === 'click' || touch ? `${verb} ${name}` : `Let go over ${name}`;
    if (open && open.kind === kind) return { ...base, ...onWheel, glow: petal ?? undefined, title: pick };
    if (open && dragging) return { ...base, ...onWheel, title: `Press ${KEY(kind)} for ${KIND_NAME[kind]}` };
    if (open || touch) return { ...base, target: kindButton(kind), title: `${verb} ${KIND_NAME[kind]} up here` };
    return { ...base, target: fileIcon, ...closed };
  };

  switch (key) {
    case 'drag':
      return touch
        ? { ...base, target: fileIcon, title: 'Drag aurora.png', body: 'Hold until the wheel opens.' }
        : { ...base, target: fileIcon, title: `Drag aurora.png, hold ${KEY('convert')}`, body: 'Opens the Convert wheel.' };
    case 'wheels': {
      const left = ['convert', 'tools', 'actions'].filter(kind => !tour.kinds.includes(kind));
      if (dragging) return { ...base, ...onWheel, title: `Now press ${left.map(KEY).join(', then ')}`, body: 'Each key has its own wheel.' };
      if (open || touch) return { ...base, target: kindButton(left[0]), title: `${verb} ${left.map(kind => KIND_NAME[kind]).join(', then ')}` };
      return { ...base, target: fileIcon, title: `Drag it, hold ${KEY('convert')}`, body: `Then ${KEY('tools')}, then ${KEY('actions')}.` };
    }
    case 'page': {
      // Every wheel has a second page; the tour turns Convert's, where the new petals light in turn
      if (dragging && open.kind !== 'convert') return { ...base, ...onWheel, title: `Press ${KEY('convert')} for Convert` };
      if (dragging) return { ...base, ...onWheel, title: `Press ${KEY('convert')} again`, body: 'Twice on any wheel shows more.' };
      if (open || touch) {
        const again = open?.kind === 'convert';
        return { ...base, target: kindButton('convert'), title: `${verb} Convert${again ? ' again' : ''}`, body: again ? 'Twice on any wheel shows more.' : undefined };
      }
      return { ...base, target: fileIcon, title: `Drag aurora.png, hold ${KEY('convert')}`, body: `Then press ${KEY('convert')} again.` };
    }
    case 'convert':
      // Any format counts, on either page
      return onWheelOf('convert', null, { title: `Drag aurora.png, hold ${KEY('convert')}`, body: 'Let go over any format.' });
    case 'tools':
      return onWheelOf(
        'tools',
        'Compress',
        touch ? { title: 'Tap aurora.png, then Tools' } : { title: `Drag aurora.png, hold ${KEY('tools')}`, body: 'Let go over Compress.' }
      );
    case 'look':
      return { ...base, target: fileIcon, title: touch ? 'Double-tap aurora.png' : 'Double-click aurora.png', body: 'Opens Quick Look.' };
    case 'actions':
      if (open && open.count > 1) return onWheelOf('actions', 'Zip');
      // Several files are selected: their own highlight marks them, a ring round one would point at the wrong thing
      if (tour.selected > 1) {
        return touch
          ? { ...base, target: kindButton('actions'), title: 'Tap Actions, then Zip' }
          : { ...base, target: '[data-coach="files"]', ring: false, title: `Drag them, hold ${KEY('actions')}`, body: 'Let go over Zip.' };
      }
      return { ...base, target: '[data-coach="files"]', ring: false, title: 'Select a few files', body: touch ? 'Tap one, then another.' : `Drag a box, or press ${keymap.selectAll}.` };
    default:
      // The end leads somewhere: the real app doing the same things
      return { ...base, target: '[data-coach="watch"]', title: 'That’s the Iris tour', body: 'Now watch it running on a Mac.' };
  }
}

// A touch-only device (a phone, an iPad without a trackpad): no keys to hold and nothing to hover, so the demo
// speaks of taps and holds and shows no key glyphs. A laptop with a touch screen still has its keys
function useTouch() {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(hover: none) and (pointer: coarse)');
    const update = () => setTouch(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return touch;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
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
 * Iris, rebuilt in HTML and SVG inside the laptop: drag a file and pick a format on the
 * radial wheel. The geometry, formats and colours come from the app's source; "Watch it on a
 * Mac" plays a recording of the app itself.
 */
// The browser's full screen, with the webkit-prefixed calls iPad Safari still needs
function fullscreenApi(el) {
  if (typeof document === 'undefined' || !el) return { enabled: false };
  const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
  const enabled = Boolean((document.fullscreenEnabled ?? document.webkitFullscreenEnabled) && request);
  return { enabled, request: request && (() => request.call(el)) };
}
const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
const exitFullscreen = () => {
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  Promise.resolve(exit?.call(document)).catch(() => {});
};

// `active` comes from the home page's demo sheet only: false while it opens, true once it is up
export default function IrisDemo({ project, active }) {
  const reduced = useReducedMotion();
  const [view, setView] = useState('try');
  // Opened from the home page, the laptop plays the film first, then hands over the demo. A shared /demo/iris link
  // opens on the demo itself, with the film one click away
  useEffect(() => {
    if (!active || !filmFirst('iris')) return;
    markFilmSeen('iris');
    setView('film');
  }, [active]);
  const filmOpen = view === 'film' && active !== false;
  const endFilm = useCallback(() => setView(current => (current === 'film' ? 'try' : current)), []);
  const [kind, setKind] = useState('convert');
  const [round, setRound] = useState(0);
  // A press of Convert, Tools or Actions: the desktop opens that wheel over the selection
  const [request, setRequest] = useState(null);
  const links = project?.links ?? [];
  // The player's code once the first screen is up, so "Watch it on a Mac" opens at once
  useEffect(() => {
    const idle = window.requestIdleCallback ?? (fn => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => preloadPlayer(), { timeout: 4000 });
    return () => cancel(id);
  }, []);

  const [tour, setTour] = useState(TOUR_START);
  const [tipsOff, setTipsOff] = useState(false);
  const onTour = useCallback(event => {
    // The tips point at files that a phone's example files replace
    if (event.type === 'examples') setTipsOff(true);
    else setTour(current => tourReduce(current, event));
  }, []);
  const touch = useTouch();
  const keymap = useKeymap();
  const narrow = useNarrow();

  const reset = () => {
    setRound(value => value + 1);
    setKind('convert');
    setRequest(null);
    setTour(TOUR_START);
    setTipsOff(false);
  };

  const pickWheel = (id, event) => {
    setRequest(current => ({
      n: (current?.n ?? 0) + 1,
      same: id === kind,
      // detail is 0 for Enter or Space: the wheel's first petal takes focus
      keyboard: event.detail === 0,
    }));
    setKind(id);
  };

  // Full screen: the whole demo (wheel buttons, screen and caption) fills the display. Esc
  // leaves it; the demo sheet keeps that Esc from closing the demo too
  const root = useRef(null);
  const screenRef = useRef(null);
  const tipRef = useRef(null);
  const coach = view === 'try' && !tipsOff ? irisCoach(tour, { touch, keymap }) : null;
  // The tip grows with a screen bigger than a laptop's (a 2560 px monitor), where 13 px text read as tiny
  const [coachScale, setCoachScale] = useState(1);
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return undefined;
    const measure = () => setCoachScale(Math.min(1.7, Math.max(1, Math.round((el.offsetWidth / 1100) * 20) / 20)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [view]);
  const layout = useCoachLayout({ on: Boolean(coach), coach, root, desktop: screenRef, card: tipRef, idleMs: 200 });
  // The end has been read: the tips put themselves away, and the one-line hint comes back. Under a phone's screen the
  // last tip covers nothing, and taking it out would move the page
  useLastTip({ on: coach?.index === -1 && !narrow, area: screenRef, onGone: () => setTipsOff(true) });
  // `full`: 'api' when the browser's full screen holds the demo, 'css' when the browser refused it (a sheet or
  // frame that may not go full screen) and the demo fills the window itself instead
  const [full, setFull] = useState(null);
  const fullRef = useRef(full);
  fullRef.current = full;
  const [canFull, setCanFull] = useState(false);
  useEffect(() => {
    // iPad Safari has only the webkit-prefixed call; an iPhone has none for anything but a video, so no button
    setCanFull(fullscreenApi(root.current).enabled);
    const onChange = () => setFull(current => (fullscreenElement() === root.current ? 'api' : current === 'css' ? 'css' : null));
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);
  const toggleFull = useCallback(() => {
    if (fullscreenElement()) {
      exitFullscreen();
      return;
    }
    if (fullRef.current === 'css') {
      setFull(null);
      return;
    }
    const request = fullscreenApi(root.current).request;
    Promise.resolve(request?.())
      // An old webkit call returns nothing and fires its change event later: give it a frame, then check it took
      .then(() => new Promise(resolve => requestAnimationFrame(resolve)))
      .then(() => {
        if (fullscreenElement() !== root.current) throw new Error('refused');
      })
      .catch(() => setFull('css'));
  }, []);
  // Esc leaves full screen, never the demo too: the demo sheet closes on Esc unless it was handled here first
  useEffect(() => {
    if (full !== 'css') return undefined;
    const onKey = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setFull(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full]);
  // The recording has its own full screen: leave this one when switching to it
  useEffect(() => {
    if (view !== 'real') return;
    if (fullscreenElement() === root.current) exitFullscreen();
    setFull(null);
  }, [view]);

  return (
    <div
      ref={root}
      className={`${frames.viewer} ${styles.viewer} ${fills.viewer}`}
      data-full={full || undefined}
      style={coachScale > 1 ? { '--coach-scale': coachScale } : undefined}
    >
      <div className={`${frames.controls} ${fills.controls}`}>
        {view === 'try' && (
          <div className={frames.modes} role="group" aria-label="Wheel" data-coach="kinds">
            {KINDS.map(item => (
              <button
                key={item.id}
                type="button"
                className={frames.mode}
                data-coach-kind={item.id}
                aria-pressed={kind === item.id}
                title={
                  touch
                    ? `Open the ${item.title} wheel on the selected file`
                    : `Open the ${item.title} wheel on the selected file, or hold ${keymap[item.id].label} while dragging one`
                }
                onClick={event => pickWheel(item.id, event)}
              >
                {item.title}
                {!touch && (
                  <>
                    {' '}
                    <span className={styles.key} aria-hidden>
                      {keymap[item.id].label}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}
        <div className={frames.modes} role="group" aria-label="View">
          <button type="button" className={frames.mode} aria-pressed={view === 'try'} onClick={() => setView('try')}>
            Try it
          </button>
          <button type="button" className={frames.mode} aria-pressed={view === 'film'} onClick={() => setView('film')}>
            Film
          </button>
          <button
            type="button"
            className={frames.mode}
            data-coach="watch"
            aria-pressed={view === 'real'}
            onClick={() => setView('real')}
          >
            Watch it on a Mac
          </button>
        </div>
        {view === 'try' && canFull && (
          <button
            type="button"
            className={`${frames.mode} ${styles.full}`}
            onClick={toggleFull}
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            title={full ? 'Exit full screen (Esc)' : 'Full screen'}
          >
            <svg viewBox="0 0 24 24" aria-hidden focusable="false">
              <path
                d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}
              />
            </svg>
            <span className={styles.fullLabel}>{full ? 'Exit full screen' : 'Full screen'}</span>
          </button>
        )}
      </div>

      {view === 'real' ? (
        <div className={`${styles.real} ${fills.other}`}>
          <Suspense fallback={null}>
            <LazyPlayer
              title="Iris"
              label="A screen recording of the app on a Mac."
              chapters={chapters}
              captions={captions}
              focus={focus}
              links={links}
            />
          </Suspense>
        </div>
      ) : (
        <>
          <div className={`${frames.stage} ${styles.stage} ${fills.stage}`}>
            <figure className={`${frames.device} ${fills.frame}`} data-frame="laptop" data-fill>
              <div className={frames.bezel}>
                <div ref={screenRef} className={`${frames.screen} ${styles.screen}`} data-frame-screen>
                  {/* Under the film, the demo takes no focus or input (React 18: `inert` as a string) */}
                  <div className={styles.desktop} inert={filmOpen ? '' : undefined}>
                    <IrisDesktop
                      key={round}
                      wheelKind={kind}
                      onWheelKind={setKind}
                      wheelRequest={request}
                      reduced={reduced}
                      onTour={onTour}
                      glowItem={coach?.glow}
                      keymap={keymap}
                      moreHint={Boolean(coach) && WHEEL_STEPS.has(tourStep(tour).key)}
                      tipsOn={Boolean(coach)}
                      touch={touch}
                      nudge={!tour.opened}
                    />
                  </div>
                  <DemoFilm film={films.iris} title="Iris" open={filmOpen} onDone={endFilm} />
                  {/* With the tips hidden, the one-line reminder comes back: the keys are the part a
                      visitor forgets mid-drag */}
                  {!coach && view === 'try' && (
                    <p className={styles.hint}>
                      {touch
                        ? 'Hold a file until its wheel opens, or tap it and pick a wheel above'
                        : `Drag a file and hold ${keymap.convert.label}, ${keymap.tools.label} or ${keymap.actions.label}, or select it and pick a wheel above`}
                    </p>
                  )}
                </div>
              </div>
              <div className={`${frames.base} ${styles.base}`} aria-hidden />
            </figure>
          </div>
          {/* Phones: the pill inside a ~300 px screen covered the file names and shrank to
              ~10 px, so the same instruction sits under the laptop instead */}
          {coach && narrow ? (
            <CoachDock>
              <Coach coach={coach} total={TOUR.length} docked reduced={reduced} testId="iris-coach" />
            </CoachDock>
          ) : (
            !coach && view === 'try' && (
              <p className={styles.hintBelow}>
                {touch
                  ? 'Hold a file until its wheel opens, or tap it and pick a wheel above. Double-tap to preview'
                  : `Drag a file and hold ${keymap.convert.label}, ${keymap.tools.label} or ${keymap.actions.label}, or click it and pick a wheel above`}
              </p>
            )
          )}
          <div className={`${frames.caption} ${fills.actions}`}>
            <h3 className={frames.name}>{project?.title ?? 'Iris'}</h3>
            {/* The tip takes no clicks (it never covers a file or a petal), so it is put away from here */}
            {view === 'try' && (
              <>
                <button type="button" className={frames.reset} onClick={() => setTipsOff(off => !off)}>
                  {tipsOff ? 'Show tips' : 'Hide tips'}
                </button>
                <ResetButton onClick={reset} />
              </>
            )}
            <CaptionLinks links={links} />
          </div>
        </>
      )}

      {/* The ring round the thing to use next, and the tip beside it; both step aside while a
          window, preview or menu has the screen */}
      {coach && (
        <CoachRing ring={layout?.ring} target={coach.target} busy={tour.busy || tour.dragging || tour.moving} reduced={reduced} testId="iris-coach-ring" />
      )}
      {coach && !narrow && (
        <CoachPopover
          coach={coach}
          total={TOUR.length}
          layout={layout}
          busy={tour.busy}
          cardRef={tipRef}
          reduced={reduced}
          testId="iris-coach"
        />
      )}
    </div>
  );
}
