import { useState } from 'react';
import { FootagePlayer } from '~/demos/iris/footage-player';
import { clipperClip } from '~/demos/iris/footage';
import { DemoFilm, useFilm } from '../film/demo-film';
import { films } from '../film/films';
import { ClipperDesktop } from './clipper-desktop';
// The view toggle, caption and links are the shared demo frame's (Casa's), as in Iris
import { CaptionLinks } from '../caption';
import frames from '../casa/pdp-viewer.module.css';
import fills from '../fills.module.css';
import styles from './clipper-desktop.module.css';

// Real footage: a screen recording of Clipper running on a clean Mac desktop, used live with TextEdit and
// sample text. Chapter and caption times are seconds into media-src/footage/clipper.mov.
export const chapters = [
  { start: 0, title: 'Copy as usual', body: 'Nothing new to learn: ⌘C in any app, and Clipper keeps it.' },
  { start: 6.5, title: 'Open the shelf', body: 'Press ⇧⌘V: the shelf rises from the bottom. Type to search, Return pastes.' },
  { start: 11.5, title: 'Copy anything', body: 'A link, a colour, code and a token. Secrets are masked and hidden.' },
  { start: 25.5, title: 'A card for each kind', body: 'Every clip gets a card in its own style, newest first.' },
  { start: 40.0, title: 'Pinboards', body: 'Make a board, drag the clips you reuse onto its tab.' },
  { start: 56.0, title: 'Paste Stack', body: 'Right-click to queue clips for a form you fill in often.' },
  { start: 66.0, title: 'Paste in order', body: '⌥⌘V pastes the next clip in the stack, one field at a time.' },
];

export const captions = [
  { start: 0, end: 6.5, text: 'Recorded on a Mac in TextEdit: copy the first line with ⌘C.' },
  { start: 6.5, end: 11.5, text: 'Press ⇧⌘V, type "ship", press Return: it pastes after Title.' },
  { start: 11.5, end: 22.0, text: 'Copy a link, a colour, some code and an API token.' },
  { start: 22.0, end: 25.5, text: 'The token is caught as a secret: masked, and hidden from the shelf.' },
  { start: 25.5, end: 40.0, text: 'Back on the shelf, each kind has its own card.' },
  { start: 40.0, end: 52.0, text: 'Add a "Launch" pinboard, then drag the colour and the link onto it.' },
  { start: 52.0, end: 56.0, text: 'The board keeps them, whatever you copy next.' },
  { start: 56.0, end: 66.0, text: 'Right-click › Add to Paste Stack: the link, then the colour.' },
  { start: 66.0, end: 75.0, text: '⌥⌘V pastes the link into Link, then the colour into Colour.' },
];

// Where the player zooms, from these times on (x, y and width as shares of the frame): the
// TextEdit window being copied from, the shelf, then the window being pasted into
export const focus = [
  { start: 0, x: 0, y: 0.06, w: 0.56 },
  { start: 6.5, x: 0, y: 0, w: 1 },
  { start: 11.5, x: 0, y: 0.06, w: 0.56 },
  // The whole screen: the token caught on the left, then a click into Paste here on the right
  { start: 22, x: 0, y: 0, w: 1 },
  // From 26 s, once the shelf is up: until then Paste here.txt still reaches the right edge
  { start: 26, x: 0, y: 0.08, w: 0.92 },
  { start: 40, x: 0, y: 0.2, w: 0.8 },
  // From 57 s: until then the shelf still shows the Launch board's cards on the far left
  { start: 57, x: 0.15, y: 0.15, w: 0.85 },
  // 66.5: the cursor leaves the shelf's Colour card about half a second into the chapter
  { start: 66.5, x: 0.38, y: 0.04, w: 0.62 },
];

function ModeSwitch({ real, onChange, film }) {
  return (
    <div className={frames.modes} role="group" aria-label="View">
      <button type="button" className={frames.mode} aria-pressed={!real && !film.open} onClick={() => onChange(false)}>
        Try it
      </button>
      <button type="button" className={frames.mode} aria-pressed={!real && film.open} onClick={() => onChange(false, true)}>
        Film
      </button>
      <button type="button" className={frames.mode} aria-pressed={real} onClick={() => onChange(true)}>
        Watch it on a Mac
      </button>
    </div>
  );
}

// An interactive recreation of Clipper in HTML and CSS, with the real app's footage one click away.
// The frame (view toggle on top, caption and links underneath) is the other demos'.
export default function ClipperDemo({ project, active }) {
  const [real, setReal] = useState(false);
  const film = useFilm('clipper', active);
  const choose = (toReal, toFilm = false) => {
    setReal(toReal);
    if (toFilm) film.start();
    else film.end();
  };
  const links = project?.links ?? [];

  return (
    <div className={`${frames.viewer} ${fills.viewer}`}>
      <div className={`${frames.controls} ${fills.controls}`}>
        <ModeSwitch real={real} onChange={choose} film={film} />
      </div>

      {real ? (
        <div className={`${styles.real} ${fills.other}`}>
          <FootagePlayer
            title="Clipper"
            label="A screen recording of the app on a Mac."
            clip={clipperClip}
            chapters={chapters}
            captions={captions}
            focus={focus}
            links={links}
          />
        </div>
      ) : (
        <>
          <div className={`${styles.stage} ${fills.stage}`}>
            {/* The links and note sit under the laptop, not under the laptop and Claude panel together */}
            <ClipperDesktop
              active={film.live}
              film={<DemoFilm film={films.clipper} title="Clipper" open={film.open} onDone={film.end} />}
              covered={film.open}
              footer={
                <div className={`${frames.caption} ${styles.footer}`}>
                  <CaptionLinks links={links} />
                </div>
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
