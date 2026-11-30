import { useState } from 'react';
import { FootagePlayer } from '~/demos/iris/footage-player';
import { clipperClip } from '~/demos/iris/footage';
import { ClipperDesktop } from './clipper-desktop';
import styles from './clipper-desktop.module.css';

// Real footage: Clipper's own panel, rendered by the app over sample clips and captured from its window
export const chapters = [
  { start: 0, title: 'Copy something', body: 'Select a line of sample text and press ⌘C.' },
  { start: 3.0, title: 'Open Clipper', body: 'Press ⇧⌘V. The new clip is first in the history.' },
  { start: 5.0, title: 'Search and paste', body: 'Type a few letters, then press Return to paste.' },
];

export const captions = [
  { start: 0, end: 3.0, text: 'Copy a line of text, as you would in any app.' },
  { start: 3.0, end: 5.0, text: 'Open Clipper: what you just copied is at the top, with your history below.' },
  { start: 5.0, end: 7.6, text: 'Type "cart": the cards filter as you type.' },
  { start: 7.6, end: 11, text: 'Press Return: the clip is pasted where you were typing.' },
];

function ModeSwitch({ real, onChange }) {
  return (
    <div className={styles.modes} role="group" aria-label="Demo mode">
      <button type="button" className={styles.mode} aria-pressed={!real} onClick={() => onChange(false)}>
        Try it
      </button>
      <button type="button" className={styles.mode} aria-pressed={real} onClick={() => onChange(true)}>
        Watch the real app
      </button>
    </div>
  );
}

// An interactive recreation of Clipper in HTML and CSS, with the real app's footage one click away
export default function ClipperDemo({ project, active = true }) {
  const [real, setReal] = useState(false);

  if (real) {
    return (
      <div className={styles.realShell}>
        <div className={styles.realSwitch}>
          <ModeSwitch real onChange={setReal} />
        </div>
        <FootagePlayer
          title="Clipper"
          label="Real app footage: Clipper's own panel, scripted with sample clips"
          clip={clipperClip}
          chapters={chapters}
          captions={captions}
          links={project?.links}
        />
      </div>
    );
  }

  return (
    <div className={styles.stage}>
      <header className={styles.header}>
        <h2 className={styles.title}>Clipper</h2>
        <p className={styles.label}>
          <span className={styles.dot} aria-hidden="true" />
          Interactive recreation in HTML and CSS, modelled on the real Swift app
        </p>
        <ModeSwitch real={false} onChange={setReal} />
      </header>
      <ClipperDesktop active={active} />
      {project?.links?.length > 0 && (
        <p className={styles.links}>
          {project.links.map(link => (
            <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
              {link.label}
              <span aria-hidden="true"> ↗</span>
            </a>
          ))}
        </p>
      )}
    </div>
  );
}
