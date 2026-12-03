import { useCallback, useEffect, useRef, useState } from 'react';
// The device frame is Casa's, so this laptop matches the other demos and the 3D laptop
import frames from '../casa/pdp-viewer.module.css';
import { CaptionLinks, ResetButton } from '../caption';
import { Coach, CoachDock, CoachPopover, CoachRing, useCoachLayout, useNarrow } from '../coach';
import { FootagePlayer } from './footage-player';
import { irisClip } from './footage';
import { IrisDesktop } from './iris-desktop';
import { KINDS } from './wheel-data';
import styles from './iris-demo.module.css';

// Real footage: a screen recording of Iris running on a clean Mac desktop, used live in Finder on sample
// files. Chapter and caption times are seconds into media-src/footage/iris.mov.
export const chapters = [
  { start: 0, title: 'Drag a file', body: 'Pick up any file in Finder. Nothing happens until you hold a key.' },
  { start: 9.5, title: 'Convert wheel', body: 'Hold ⇧ while dragging: the Convert wheel opens. Drop on WebP.' },
  { start: 17.0, title: 'Three wheels', body: '⇧ Convert, ⌘ Tools, ⌃ Actions: switch keys mid-drag to switch wheels.' },
  { start: 29.5, title: 'Strip metadata', body: 'Tools › Metadata shows what a photo gives away, and strips it.' },
  { start: 40.0, title: 'Zip a folder', body: 'Select everything, hold ⌃, drop on Zip.' },
];

export const captions = [
  { start: 0, end: 9.5, text: 'A real Finder window. Drag aurora.png.' },
  { start: 9.5, end: 14.0, text: 'Hold ⇧: the Convert wheel opens under the pointer. Drop on WebP.' },
  { start: 14.0, end: 17.0, text: 'Done: the WebP copy sits next to the original.' },
  { start: 17.0, end: 29.5, text: 'Drag the photo and switch keys: ⇧, ⌘, ⌃, then back to ⌘ for Tools.' },
  { start: 29.5, end: 35.0, text: 'Metadata lists the camera, the dates and the location.' },
  { start: 35.0, end: 40.0, text: 'Strip All Metadata writes a clean copy.' },
  { start: 40.0, end: 49.0, text: 'Select all, drag, hold ⌃ for Actions, drop on Zip.' },
  { start: 49.0, end: 54.0, text: 'Archive.zip, with an undo if you change your mind.' },
];

// Where the player zooms, from these times on: the top-left x and y and the width, as shares of
// the frame (the height follows the frame's own shape). The Finder window and its wheels sit in
// the top-left three quarters; the Zip drag at 43-48 s spills out to the right, so it shows whole.
export const focus = [
  { start: 0, x: 0, y: 0, w: 0.75 },
  // The Metadata window reaches further down: its Cancel and Save Copy row
  { start: 29.5, x: 0, y: 0, w: 0.82 },
  { start: 40, x: 0, y: 0, w: 0.75 },
  { start: 43, x: 0, y: 0, w: 1 },
  { start: 48.5, x: 0, y: 0, w: 0.75 },
];

// The guided tour: open a wheel, see all three, then do one thing on each (⇧ Convert, ⌘ Tools, ⌃ Actions),
// with Quick Look between. Each step is done when the desktop reports it (onTour).
export const TOUR = [
  { key: 'drag', label: 'Open a wheel' },
  { key: 'wheels', label: 'All three wheels' },
  { key: 'convert', label: 'Convert' },
  { key: 'tools', label: 'Tools' },
  { key: 'look', label: 'Preview' },
  { key: 'actions', label: 'Actions' },
];

const KIND_KEY = { convert: '⇧', tools: '⌘', actions: '⌃' };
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
};

export function tourStep(tour) {
  const done = {
    drag: tour.opened,
    wheels: tour.kinds.length === 3,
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
        wheel: event.open ? { mode: event.mode, count: event.count, kind: event.kind } : null,
      };
    case 'switch':
      return { ...tour, kinds: seeKind(tour.kinds, event.kind), wheel: tour.wheel && { ...tour.wheel, kind: event.kind } };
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
    default:
      return tour;
  }
}

// What the coach says and rings for the step the visitor is on. `touch`: no keys to hold, so the
// words follow the phone's path (a long drag opens the wheel, the buttons above pick one)
export function irisCoach(tour, { touch }) {
  const { index, key } = tourStep(tour);
  const file = '[data-file="aurora"]';
  const wheel = '[data-coach="wheel"]';
  const kindButton = kind => `[data-coach-kind="${kind}"]`;
  const onFile = { target: file, prefer: ['right', 'below', 'above'] };
  const onWheel = { prefer: ['right', 'left', 'below', 'above'], anchor: wheel };
  const open = tour.wheel;
  const dragging = open?.mode === 'drag' && !touch;
  const base = { index };
  const pageTip = touch ? 'Tap the same button again for its next page.' : 'Press the same key again to turn its page: more options.';

  // Bring the visitor to `kind`'s wheel, then ring `petal` on it
  const onWheelOf = (kind, petal, { title, body, closed }) => {
    if (open && open.kind === kind) {
      return { ...base, ...onWheel, target: [`[data-coach-item="${petal}"]`, wheel], title, body };
    }
    if (open && dragging) {
      return {
        ...base,
        ...onWheel,
        target: wheel,
        title: `Press ${KIND_KEY[kind]} for ${KIND_NAME[kind]}`,
        body: `Keep holding the file. ${KIND_KEY[kind]} brings the ${KIND_NAME[kind]} wheel back.`,
      };
    }
    if (open || touch) {
      return {
        ...base,
        target: kindButton(kind),
        prefer: ['below'],
        title: `Pick ${KIND_NAME[kind]} up here`,
        body: touch ? `With a file selected, tap ${KIND_NAME[kind]}, then ${petal}.` : `Or, while dragging a file, hold ${KIND_KEY[kind]}.`,
      };
    }
    return { ...base, ...onFile, ...closed };
  };

  switch (key) {
    case 'drag':
      return touch
        ? { ...base, ...onFile, title: 'Drag aurora.png', body: 'Hold it and drag: the Convert wheel opens under your finger. Or tap it, then Convert above.' }
        : { ...base, ...onFile, title: 'Drag aurora.png and hold ⇧', body: 'Pick the file up and, mid-drag, hold ⇧: the Convert wheel opens under the pointer.' };
    case 'wheels': {
      const left = ['convert', 'tools', 'actions'].filter(kind => !tour.kinds.includes(kind));
      if (dragging) {
        return {
          ...base,
          ...onWheel,
          target: wheel,
          title: `Now press ${left.map(kind => KIND_KEY[kind]).join(', then ')}`,
          body: `Each key is its own wheel: ⇧ Convert, ⌘ Tools, ⌃ Actions. ${pageTip}`,
        };
      }
      if (open || touch) {
        return {
          ...base,
          target: kindButton(left[0]),
          prefer: ['below'],
          title: `Try ${left.map(kind => KIND_NAME[kind]).join(' and ')}`,
          body: touch ? `Each is its own wheel. ${pageTip}` : `Each is its own wheel; mid-drag, ⌘ and ⌃ do the same. ${pageTip}`,
        };
      }
      return { ...base, ...onFile, title: 'Drag it again, then switch keys', body: 'Hold ⇧ while dragging, then press ⌘, then ⌃, without letting go.' };
    }
    case 'convert':
      return onWheelOf('convert', 'JPEG', {
        title: open?.mode === 'click' ? 'Click JPEG' : 'Let go over JPEG',
        body: 'Iris writes aurora.jpg next to the original. Turned the page? Press ⇧ until JPEG is back.',
        closed: { title: 'Back to ⇧ Convert', body: 'Drag aurora.png, hold ⇧ and let go over JPEG.' },
      });
    case 'tools':
      return onWheelOf('tools', 'Compress', {
        title: open?.mode === 'click' ? 'Click Compress' : 'Let go over Compress',
        body: 'Or any tool: Metadata shows what a photo gives away, Resize and Crop edit a copy.',
        closed: { title: 'Now ⌘ Tools', body: touch ? 'Tap a photo, then Tools above.' : 'Drag a photo, hold ⌘ and let go over a tool, like Compress.' },
      });
    case 'look':
      return { ...base, ...onFile, title: touch ? 'Double-tap a file' : 'Double-click a file', body: touch ? 'Quick Look opens, as in Finder.' : 'Quick Look opens, as in Finder. Space works too.' };
    case 'actions':
      if (open && open.count > 1) {
        return onWheelOf('actions', 'Zip', {
          title: open.mode === 'click' ? 'Click Zip' : 'Let go over Zip',
          body: 'One archive of all of them, with an undo.',
        });
      }
      if (tour.selected > 1) {
        return {
          ...base,
          target: '[data-coach="files"] [data-selected]',
          prefer: ['right', 'below', 'above'],
          title: touch ? 'Now Actions, up above' : 'Drag them and hold ⌃',
          body: touch ? 'Tap Actions above, then Zip.' : '⌃ is the Actions wheel: let go over Zip.',
        };
      }
      return {
        ...base,
        target: '[data-coach="files"]',
        prefer: ['below', 'right'],
        title: 'Last, ⌃ Actions on several files',
        body: touch ? 'Tap one file, then another while it’s selected.' : 'Select a few: drag a box around them, or click one and press ⌘A.',
      };
    default:
      return { ...base, target: null, title: 'That’s the tour', body: 'Every wheel has more on its next page. Or switch to Watch the real app.' };
  }
}

function useTouch() {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(hover: none)');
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
 * radial wheel. The geometry, formats and colours come from the app's source; "Watch the
 * real app" plays a recording of the real thing.
 */
export default function IrisDemo({ project }) {
  const reduced = useReducedMotion();
  const [view, setView] = useState('try');
  const [kind, setKind] = useState('convert');
  const [round, setRound] = useState(0);
  // A press of Convert, Tools or Actions: the desktop opens that wheel over the selection
  const [request, setRequest] = useState(null);
  const links = project?.links ?? [];

  const [tour, setTour] = useState(TOUR_START);
  const onTour = useCallback(event => setTour(current => tourReduce(current, event)), []);
  const [tipsOff, setTipsOff] = useState(false);
  const touch = useTouch();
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
  const coach = view === 'try' && !tipsOff ? irisCoach(tour, { touch }) : null;
  const layout = useCoachLayout({ on: Boolean(coach), coach, root, desktop: screenRef, card: tipRef });
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  useEffect(() => {
    setCanFull(Boolean(document.fullscreenEnabled && root.current?.requestFullscreen));
    const onChange = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else root.current?.requestFullscreen?.().catch(() => {});
  }, []);
  // The recording has its own full screen: leave this one when switching to it
  useEffect(() => {
    if (view === 'real' && document.fullscreenElement === root.current)
      document.exitFullscreen?.().catch(() => {});
  }, [view]);

  return (
    <div ref={root} className={`${frames.viewer} ${styles.viewer}`} data-full={full || undefined}>
      <div className={frames.controls}>
        {view === 'try' && (
          <div className={frames.modes} role="group" aria-label="Wheel" data-coach="kinds">
            {KINDS.map(item => (
              <button
                key={item.id}
                type="button"
                className={frames.mode}
                data-coach-kind={item.id}
                aria-pressed={kind === item.id}
                title={`Open the ${item.title} wheel on the selected file. In the real app, hold ${item.symbol} while dragging`}
                onClick={event => pickWheel(item.id, event)}
              >
                {item.title} <span className={styles.key} aria-hidden>{item.symbol}</span>
              </button>
            ))}
          </div>
        )}
        <div className={frames.modes} role="group" aria-label="View">
          <button type="button" className={frames.mode} aria-pressed={view === 'try'} onClick={() => setView('try')}>
            Try it
          </button>
          <button type="button" className={frames.mode} aria-pressed={view === 'real'} onClick={() => setView('real')}>
            Watch the real app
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
            {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
      </div>

      {view === 'real' ? (
        <div className={styles.real}>
          <FootagePlayer
            title="Iris"
            label="A screen recording of the real app on a Mac."
            clip={irisClip}
            chapters={chapters}
            captions={captions}
            focus={focus}
            links={links}
          />
        </div>
      ) : (
        <>
          <div className={`${frames.stage} ${styles.stage}`}>
            <figure className={frames.device} data-frame="laptop" data-fill>
              <div className={frames.bezel}>
                <div ref={screenRef} className={`${frames.screen} ${styles.screen}`} data-frame-screen>
                  <IrisDesktop
                    key={round}
                    wheelKind={kind}
                    onWheelKind={setKind}
                    wheelRequest={request}
                    reduced={reduced}
                    onTour={onTour}
                  />
                  {/* With the tips hidden, the one-line reminder comes back: the keys are the part a
                      visitor forgets mid-drag */}
                  {!coach && (
                    <p className={styles.hint}>
                      Drag a file and hold ⇧, ⌘ or ⌃, or select it and pick a wheel above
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
            !coach && <p className={styles.hintBelow}>Drag a file, or tap it and pick a wheel above. Double-tap to preview</p>
          )}
          <div className={frames.caption}>
            <h3 className={frames.name}>{project?.title ?? 'Iris'}</h3>
            {/* The tip takes no clicks (it never covers a file or a petal), so it is put away from here */}
            <button type="button" className={frames.reset} onClick={() => setTipsOff(off => !off)}>
              {tipsOff ? 'Show tips' : 'Hide tips'}
            </button>
            <ResetButton onClick={reset} />
            <CaptionLinks links={links} />
          </div>
        </>
      )}

      {/* The ring round the thing to use next, and the tip beside it; both step aside while a
          window, preview or menu has the screen */}
      {coach && <CoachRing ring={layout?.ring} target={coach.target} busy={tour.busy} reduced={reduced} testId="iris-coach-ring" />}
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
