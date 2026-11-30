import { useCallback, useEffect, useState } from 'react';
// The device frame is Casa's, so this laptop matches the other demos and the 3D laptop
import frames from '../casa/pdp-viewer.module.css';
import { FootagePlayer } from './footage-player';
import { irisClip } from './footage';
import { IrisDesktop } from './iris-desktop';
import { KINDS } from './wheel-data';
import styles from './iris-demo.module.css';

// Real footage: Iris's own views (the wheels and the Metadata tool), driven by its `--demo-record` mode and
// captured from its window. Every result is a real file made by Iris's engine from sample files.
export const chapters = [
  { start: 0, title: 'Six sample files', body: 'An image, a photo with a location, two PDFs, a video and a voice memo.' },
  { start: 4.3, title: 'Convert an image', body: 'Hold ⇧ while dragging: the Convert wheel opens. Drop on WebP.' },
  { start: 14.5, title: 'Strip metadata', body: 'Hold ⌘ for Tools. Metadata lists what the photo gives away, then strips it.' },
  { start: 29.0, title: 'Merge PDFs', body: 'Drop two PDFs on Merge and get one five-page PDF.' },
  { start: 39.4, title: 'Video to GIF', body: 'A video gets its own segments. GIF runs through the bundled ffmpeg.' },
  { start: 51.0, title: 'Audio to MP3', body: 'Audio gets its own segments too: WAV to MP3.' },
  { start: 60.4, title: 'Zip everything', body: 'Hold ⌃ for Actions: share, AirDrop, copy paths, or zip.' },
];

export const captions = [
  { start: 0, end: 4.3, text: 'Six sample files in a test folder.' },
  { start: 4.3, end: 10.5, text: 'Drag the image and hold ⇧: the Convert wheel opens under it.' },
  { start: 10.5, end: 14.5, text: 'Dropped on WebP: 405 KB became 17 KB.' },
  { start: 14.5, end: 20.5, text: 'Hold ⌘ instead and the Tools wheel opens. Drop on Metadata.' },
  { start: 20.5, end: 25.0, text: 'Iris’s Metadata tool reads the photo: location, camera, dates.' },
  { start: 25.0, end: 29.0, text: 'Stripped: the copy keeps the picture and nothing else.' },
  { start: 29.0, end: 39.4, text: 'Two PDFs at once: Tools offers Merge, and one five-page PDF comes out.' },
  { start: 39.4, end: 51.0, text: 'Video to GIF, with progress while ffmpeg works.' },
  { start: 51.0, end: 60.4, text: 'WAV to MP3: 706 KB became 194 KB.' },
  { start: 60.4, end: 74, text: 'Hold ⌃ for Actions, which take any file: all six go into one zip.' },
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
            label="Real app footage: Iris's own views and engine, scripted on sample files"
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
