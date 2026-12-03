import { useEffect, useState } from 'react';

// The keys that open each wheel. On a Mac they are the app's own: ⇧ Convert, ⌘ Tools, ⌃ Actions. A PC has no ⌘,
// and its Windows key opens the Start menu, so there the demo uses Shift, Ctrl and Alt, in the same order along
// the bottom row. `label` is what the tips and keycaps show; `key` is the KeyboardEvent.key that opens the wheel.
export const KEYMAPS = {
  mac: {
    os: 'mac',
    convert: { key: 'Shift', label: '⇧' },
    tools: { key: 'Meta', label: '⌘' },
    actions: { key: 'Control', label: '⌃' },
    selectAll: '⌘A',
    addClick: 'Command-click',
  },
  pc: {
    os: 'pc',
    convert: { key: 'Shift', label: 'Shift' },
    tools: { key: 'Control', label: 'Ctrl' },
    actions: { key: 'Alt', label: 'Alt' },
    selectAll: 'Ctrl+A',
    addClick: 'Control-click',
  },
};

// Mac, iPhone and iPad keep the Mac keys; Windows, Linux and ChromeOS get the PC ones
export function detectOs(nav) {
  const platform = nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || '';
  if (!platform) return 'mac';
  return /mac|iphone|ipad|ipod/i.test(platform) ? 'mac' : 'pc';
}

// The server renders the Mac keys; a PC swaps to its own as soon as the page runs
export function useKeymap() {
  const [os, setOs] = useState('mac');
  useEffect(() => setOs(detectOs(navigator)), []);
  return KEYMAPS[os];
}

export const kindForKey = (keymap, key) =>
  ['convert', 'tools', 'actions'].find(kind => keymap[kind].key === key);
