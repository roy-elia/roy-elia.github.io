import { useCallback, useEffect, useState } from 'react';
// The device frame is Casa's, so this laptop matches the other demos and the 3D laptop
import frames from '../casa/pdp-viewer.module.css';
import { FootagePlayer } from './footage-player';
import { irisClip } from './footage';
import { IrisDesktop } from './iris-desktop';
import { KINDS } from './wheel-data';
import styles from './iris-demo.module.css';

// Real footage: Iris's own views, rendered by the app and captured from its window
export const chapters = [
  { start: 0, title: 'Drop a file', body: 'Drag a sample photo, beach.heic, across the desktop.' },
  { start: 2.7, title: 'Pick a tool on the wheel', body: 'Hold the modifier: the wheel opens under the pointer.' },
  { start: 5.6, title: 'Done', body: 'Iris converts the file and saves beach.jpg beside it.' },
];

export const captions = [
  { start: 0, end: 2.7, text: 'Pick up a file and drag it.' },
  { start: 2.7, end: 3.4, text: 'Hold the modifier key: the Convert wheel opens under the pointer.' },
  { start: 3.4, end: 5.6, text: 'Slide over a segment to light it: PNG, PDF, JPEG.' },
  { start: 5.6, end: 7.1, text: 'Let go on JPEG: the conversion runs, with progress at the top of the screen.' },
  { start: 7.1, end: 11, text: 'Saved: a real beach.jpg, written next to the original.' },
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
  const [used, setUsed] = useState(false);
  const onFirstUse = useCallback(() => setUsed(true), []);
  const links = project?.links ?? [];

  const reset = () => {
    setRound(value => value + 1);
    setKind('convert');
    setUsed(false);
  };

  return (
    <div className={`${frames.viewer} ${styles.viewer}`}>
      <div className={frames.controls}>
        {view === 'try' && (
          <div className={frames.modes} role="group" aria-label="Wheel">
            {KINDS.map(item => (
              <button
                key={item.id}
                type="button"
                className={frames.mode}
                aria-pressed={kind === item.id}
                title={`Hold ${item.symbol} while dragging in the real app`}
                onClick={() => setKind(item.id)}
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
      </div>

      {view === 'real' ? (
        <div className={styles.real}>
          <FootagePlayer
            title="Iris"
            label="Real app footage: Iris's own windows, scripted with a sample file"
            clip={irisClip}
            chapters={chapters}
            captions={captions}
            links={links}
          />
        </div>
      ) : (
        <>
          <div className={`${frames.stage} ${styles.stage}`}>
            <figure className={frames.device} data-frame="laptop">
              <div className={frames.bezel}>
                <div className={`${frames.screen} ${styles.screen}`} data-frame-screen>
                  <IrisDesktop
                    key={round}
                    wheelKind={kind}
                    onWheelKind={setKind}
                    reduced={reduced}
                    onFirstUse={onFirstUse}
                  />
                  <p className={styles.hint} data-hidden={used || undefined} aria-hidden={used || undefined}>
                    Drag a file onto the desktop, or tap one
                  </p>
                </div>
              </div>
              <div className={`${frames.base} ${styles.base}`} aria-hidden />
            </figure>
          </div>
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
