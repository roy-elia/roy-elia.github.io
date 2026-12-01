import { useState } from 'react';
import { RealPlayer } from './real-player';
import { SweepApp } from './sweep-app';
import styles from './sweep-demo.module.css';

// Real footage of Sweep: the app's own window, recorded with ScreenCaptureKit while a script drove
// its real scan, review, clean and Space Lens flows over a throwaway home folder of dummy files.
const clip = id => ({
  src: `/media/sweep-ch-${id}.mp4`,
  poster: `/media/sweep-ch-${id}.jpg`,
});

const chapters = [
  {
    id: 'scan',
    title: 'Scan',
    ...clip('1-scan'),
    captions: [
      { t: 0, text: 'Smart Care: one scan across junk, maintenance, apps and clutter' },
      { t: 1.6, text: 'Each card scans the test folder in turn' },
      { t: 3.4, text: 'What it found: junk to clean, 2 tasks, 1 duplicate download' },
    ],
  },
  {
    id: 'review',
    title: 'Review every item',
    ...clip('2-review'),
    captions: [
      {
        t: 0,
        text: 'Cleanup looks for system junk, AI clutter, mail attachments and full Trash bins',
      },
      { t: 2.5, text: 'Results by tool. Nothing has changed yet' },
      { t: 4.4, text: 'The Cleanup Manager lists every item with its size' },
      { t: 7, text: 'Extra Binaries are shown but left unticked' },
      { t: 9.6, text: 'Back to the summary' },
    ],
  },
  {
    id: 'clean',
    title: 'Clean',
    ...clip('3-clean'),
    captions: [
      { t: 0, text: 'Cleaning: each step ticks off as the files move to the Trash' },
      { t: 2.9, text: 'Done, with a log and Undo' },
    ],
  },
  {
    id: 'map',
    title: 'Disk map',
    ...clip('4-map'),
    captions: [
      { t: 0, text: 'Space Lens maps what fills the disk' },
      { t: 1.9, text: 'Each bubble is a folder, sized by what it holds' },
      { t: 5.1, text: 'Click a bubble to open that folder' },
    ],
  },
];

const notes = [
  [
    'Real window',
    'Every frame is the running Sweep app, captured window-only. No mock-ups.',
  ],
  [
    'Sample files',
    'It scanned a throwaway home folder of dummy caches, logs and videos, never a real disk.',
  ],
  [
    'Nothing lost',
    'The cleaned dummy files went to the Trash and were put back with Undo.',
  ],
];

function Footage({ toggle }) {
  return (
    <div className={styles.footage}>
      <div className={styles.footageBar}>
        <p>Real footage of the app, recorded window-only.</p>
        {toggle}
      </div>
      <RealPlayer
        label="Sweep"
        accent="oklch(74% 0.19 320)"
        glow="oklch(32% 0.14 305)"
        chapters={chapters}
        source="Real footage of Sweep, Roy's SwiftUI Mac cleaner, from an earlier build with a darker look. A recording script drove the app's own scan, review, clean and Space Lens flows on dummy files; the malware check was left off for the recording."
        aside={() => (
          <div className={styles.notes}>
            <p className={styles.kicker}>How this was filmed</p>
            {notes.map(([title, body]) => (
              <div key={title} className={styles.note}>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        )}
      />
    </div>
  );
}

// An interactive recreation of the app on sample data, with the real footage one click away
export default function SweepDemo() {
  const [footage, setFootage] = useState(false);
  const [run, setRun] = useState(0);

  const toggle = (
    <button
      type="button"
      className={styles.toggle}
      aria-pressed={footage}
      onClick={() => setFootage(value => !value)}
    >
      {footage ? 'Back to the demo' : 'Watch the real app'}
    </button>
  );

  if (footage) return <Footage toggle={toggle} />;

  return (
    <SweepApp
      key={run}
      actions={
        <>
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setRun(value => value + 1)}
          >
            Reset
          </button>
          {toggle}
        </>
      }
    />
  );
}
