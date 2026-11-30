import { FootagePlayer } from './footage-player';
import { irisClip } from './footage';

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

export default function IrisDemo({ project }) {
  return (
    <FootagePlayer
      title="Iris"
      label="Real app footage: Iris's own windows, scripted with a sample file"
      clip={irisClip}
      chapters={chapters}
      captions={captions}
      links={project?.links}
    />
  );
}
