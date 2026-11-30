import { FootagePlayer } from '~/demos/iris/footage-player';
import { clipperClip } from '~/demos/iris/footage';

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

export default function ClipperDemo({ project }) {
  return (
    <FootagePlayer
      title="Clipper"
      label="Real app footage: Clipper's own panel, scripted with sample clips"
      clip={clipperClip}
      chapters={chapters}
      captions={captions}
      links={project?.links}
    />
  );
}
