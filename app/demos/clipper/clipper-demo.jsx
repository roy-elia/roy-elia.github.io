import { useState } from 'react';
import { FootagePlayer } from '~/demos/iris/footage-player';
import { clipperClip } from '~/demos/iris/footage';
import { ClipperDesktop } from './clipper-desktop';
import styles from './clipper-desktop.module.css';

// Real footage: Clipper's own SwiftUI views, driven by its `--demo-record` mode over sample clips and captured
// from its window. The MCP chapter's calls are real JSON-RPC requests to a throwaway Clipper server.
export const chapters = [
  { start: 0, title: 'Open the shelf', body: 'Press ⇧⌘V and the shelf rises from the bottom of the screen.' },
  { start: 5.4, title: 'Copy anything', body: 'Code, links, rich text, images, files and colours each get their own card.' },
  { start: 21.7, title: 'Search and filter', body: 'Type to search everything you copied, or filter by kind.' },
  { start: 30.0, title: 'Pinboards', body: 'Keep the clips you reuse on named, coloured boards.' },
  { start: 36.4, title: 'Paste Stack', body: 'Queue several clips, then paste them one after another.' },
  { start: 44.3, title: 'Preview and edit', body: 'Space opens a clip full size; text can be edited in place.' },
  { start: 50.5, title: 'AI tools over MCP', body: 'An agent creates, searches and updates clips through the local server.' },
];

export const captions = [
  { start: 0, end: 5.4, text: 'Press ⇧⌘V: the shelf opens over whatever you are doing.' },
  { start: 5.4, end: 18.0, text: 'Each copy lands first on the shelf, as a card for its kind.' },
  { start: 18.0, end: 21.7, text: 'A copied token is masked on its card, and expires on its own.' },
  { start: 21.7, end: 25.6, text: 'Type "swift": only the clips that match stay.' },
  { start: 25.6, end: 30.0, text: 'Filter by kind: images, then links.' },
  { start: 30.0, end: 36.4, text: 'Make a "Launch" board, pin three clips, then open it.' },
  { start: 36.4, end: 44.3, text: 'Queue three clips; Paste Next pastes them in order.' },
  { start: 44.3, end: 50.5, text: 'Space previews the clip; Edit changes its text in place.' },
  { start: 50.5, end: 55.0, text: 'Settings › AI Tools: a local server, with its own token for each tool.' },
  { start: 55.0, end: 71, text: 'Real MCP calls: each one lands on the shelf as it runs.' },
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
          label="Real app footage: Clipper's own views, scripted over sample clips"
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
