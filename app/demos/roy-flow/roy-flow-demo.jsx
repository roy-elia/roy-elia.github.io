import { RealPlayer } from '../sweep/real-player';
import styles from './roy-flow-demo.module.css';

// Real footage of Dictate's own interface (roy-elia/dictate, v1.3), recorded frame by frame from
// its renderer with invented sample history. The speech recognizer was scripted: no microphone.
const clip = id => ({ src: `/media/roy-flow-ch-${id}.mp4`, poster: `/media/roy-flow-ch-${id}.jpg` });

const chapters = [
  {
    id: 'dictate',
    title: 'Dictate anywhere',
    ...clip('1-dictate'),
    captions: [
      { t: 0, text: 'The Dictate pill rests at the bottom of the screen' },
      { t: 1, text: 'Hover: the mic, Notetaker, Quick note and rewrite buttons' },
      { t: 2.3, text: 'Click, or tap ⌥ Space, and talk' },
      { t: 3.7, text: 'Listening: the waveform moves and the words appear as you speak' },
      { t: 8.3, text: 'Done: “um” is dropped and the text is cleaned up' },
      { t: 9.4, text: 'It lands at the top of Today and on the clipboard, ready to paste' },
    ],
  },
  {
    id: 'note',
    title: 'Into a note',
    ...clip('2-note'),
    captions: [
      { t: 0, text: 'Quick notes: a scratchpad for half-formed thoughts' },
      { t: 3.8, text: 'A new note opens beside the page' },
      { t: 5.8, text: 'Dictating straight into the open note' },
      { t: 12.3, text: 'Spoken words become tidy sentences in the note' },
      { t: 14.2, text: 'One more thought, added to the same note' },
      { t: 20.3, text: 'Closed. The note stays under Latest' },
    ],
  },
  {
    id: 'insights',
    title: 'Speech stats',
    ...clip('3-insights'),
    captions: [
      { t: 0, text: 'Insights: what all that talking adds up to' },
      { t: 2.6, text: 'Speaking speed: 150 words a minute, 3.8× faster than typing' },
      { t: 5.6, text: 'Words spoken, and the corrections Dictate made' },
      { t: 7.6, text: 'A 23-day streak on the activity calendar' },
      { t: 9.8, text: 'Where the words went: messages, email, documents, code, AI prompts' },
    ],
  },
  {
    id: 'style',
    title: 'Style and words',
    ...clip('4-style'),
    captions: [
      { t: 0, text: 'Style: how text reads in each kind of app' },
      { t: 6.5, text: 'Dictionary: names and jargon, spelled right' },
    ],
  },
];

// Stills cut from the footage above; each one jumps to its moment
const states = [
  { id: 'ready', label: 'Hotkey ready', at: ['dictate', 2.3], from: 1, to: 3.7 },
  { id: 'recording', label: 'Waveform, live words', at: ['dictate', 4.6], from: 3.7, to: 8.3 },
  { id: 'landed', label: 'Text typed and pasted', at: ['dictate', 9.6], from: 8.3, to: 99 },
];

export default function DictateDemo() {
  return (
    <RealPlayer
      label="Dictate"
      accent="oklch(80% 0.12 175)"
      glow="oklch(32% 0.07 180)"
      chapters={chapters}
      source="Real footage of Dictate's interface (version 1.3), running with invented sample history and stats. Recorded from the app's own renderer; the speech input was scripted, so no microphone or real dictation was used."
      aside={({ seek, chapterId, time }) => (
        <div className={styles.panel}>
          <button
            type="button"
            className={styles.stats}
            onClick={() => seek('insights', 2.6)}
            aria-current={chapterId === 'insights' ? 'true' : undefined}
          >
            <span className={styles.kicker}>The stats screen</span>
            <img src="/media/roy-flow-still-stats.jpg" alt="Dictate Insights: 150 words per minute, 5,231 words spoken, a 23-day streak" width="1280" height="800" loading="lazy" />
            <span className={styles.figures}>
              <span><b>150</b> wpm</span>
              <span><b>3.8×</b> typing</span>
              <span><b>23</b> day streak</span>
            </span>
          </button>
          <p className={styles.kicker}>The pill, step by step</p>
          <ol className={styles.states}>
            {states.map(state => {
              const active = chapterId === 'dictate' && time >= state.from && time < state.to;
              return (
                <li key={state.id}>
                  <button
                    type="button"
                    className={styles.state}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => seek(...state.at)}
                  >
                    <img src={`/media/roy-flow-still-${state.id}.jpg`} alt="" width="1200" height="330" loading="lazy" />
                    <span>{state.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    />
  );
}
