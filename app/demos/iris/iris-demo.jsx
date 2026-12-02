import { useCallback, useEffect, useRef, useState } from 'react';
// The device frame is Casa's, so this laptop matches the other demos and the 3D laptop
import frames from '../casa/pdp-viewer.module.css';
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

  const reset = () => {
    setRound(value => value + 1);
    setKind('convert');
    setRequest(null);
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
          <div className={frames.modes} role="group" aria-label="Wheel">
            {KINDS.map(item => (
              <button
                key={item.id}
                type="button"
                className={frames.mode}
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
                <div className={`${frames.screen} ${styles.screen}`} data-frame-screen>
                  <IrisDesktop
                    key={round}
                    wheelKind={kind}
                    onWheelKind={setKind}
                    wheelRequest={request}
                    reduced={reduced}
                  />
                  {/* Stays up the whole time: the keys are the part a visitor forgets mid-drag */}
                  <p className={styles.hint}>
                    Drag a file and hold ⇧, ⌘ or ⌃, or select it and pick a wheel above
                  </p>
                </div>
              </div>
              <div className={`${frames.base} ${styles.base}`} aria-hidden />
            </figure>
          </div>
          {/* Phones: the pill inside a ~300 px screen covered the file names and shrank to
              ~10 px, so the same instruction sits under the laptop instead */}
          <p className={styles.hintBelow}>Drag a file, or tap it and pick a wheel above. Double-tap to preview</p>
          <div className={frames.caption}>
            <h3 className={frames.name}>Drag a file, pick a format on the wheel</h3>
            <button type="button" className={styles.reset} onClick={reset}>
              Reset
            </button>
            {links.map(link => (
              <a key={link.href} className={frames.link} href={link.href} target="_blank" rel="noreferrer">
                {link.label} ↗
              </a>
            ))}
            <p className={frames.note}>
              A recreation in HTML and SVG, drawn from the app&apos;s own wheel geometry, formats and colours.
              Nothing is uploaded or converted.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
