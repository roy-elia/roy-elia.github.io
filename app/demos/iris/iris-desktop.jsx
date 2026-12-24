import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { mediaUrl } from '~/media-url';
import { DrawSurface } from './editors';
import { canRun, EngineError, macOnly, runReal } from './engines/run';
import { FileIcon, IrisGlyph, Symbol } from './iris-icons';
import { IrisWheel, wheelDiameter } from './iris-wheel';
import { KEYMAPS, kindForKey } from './keymap';
import {
  DESIGN,
  INNER,
  KINDS,
  copyName,
  fileKind,
  formatSize,
  itemsFor,
  metadataCopyName,
  operationName,
  outputNames,
  pages,
  segmentAt,
  selectionKind,
  splitName,
  strippedName,
} from './wheel-data';
import { useSlide, zoomFrom, zoomTo } from './iris-motion';
import { screenPoints } from '../screen-points';
import styles from './iris-desktop.module.css';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The recording's Demo folder
// Real files, fetched only when something is done with them
const sample = (id, name, size) => ({ id, name, size, src: mediaUrl(`/media/iris-samples/${name}`) });
export const SAMPLES = [
  sample('aurora', 'aurora.png', 238036),
  sample('lisbon', 'lisbon-trip.jpg', 14877),
  sample('notes', 'notes.docx', 3520),
  sample('part1', 'part1.pdf', 1607),
  sample('part2', 'part2.pdf', 1148),
  sample('sunset', 'sunset.mp4', 131869),
  sample('memo', 'voice-memo.wav', 352878),
];
const MAX_OWN = 6;
// What an <img> can show
const DRAWABLE = /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i;
const pictureOf = file => (DRAWABLE.test(file.name) ? file.url ?? file.src : null);
const bytesOf = async file => {
  if (file.blob) return file.blob;
  if (!file.src) throw new EngineError(`${file.name} is only a preview, not a file on your computer`);
  const response = await fetch(file.src);
  if (!response.ok) throw new EngineError(`Couldn’t load ${file.name}`);
  return response.blob();
};
const withBytes = files => Promise.all(files.map(async file => ({ name: file.name, blob: await bytesOf(file) })));

// A file's icon: the picture itself where there is one
function Icon({ file, uid }) {
  const url = pictureOf(file);
  return url ? <img className={styles.fileImage} src={url} alt="" draggable={false} /> : <FileIcon name={file.name} uid={uid} />;
}

// The screen is this many points tall (a 13-inch Mac shows about 800; fewer here keeps the
// text readable in the laptop frame), and a phone's screen shows a closer crop
const SCREEN_PT = 600;
const COMPACT_PT = 340;
// The least height the Finder window and its shadow need, when the desktop fills the window
const WINDOW_PT = 510;
// A touch drag opens the wheel after this far; a mouse drag opens it on a modifier key, or
// after the pointer rests this long
const OPEN_AFTER = 26;
const REST_MS = 520;
// A finger held still on a file opens the wheel after this long; a ring fills round the finger meanwhile
const HOLD_MS = 650;
// Then its petals wait until the finger has moved this far: near an edge the wheel opens beside the finger, not under it,
// and a finger that only held and let go picked nothing
const ARM_AFTER = 12;
// Letting go of the wheel's key closes it after this grace, unless the pointer is over it
const GRACE_MS = 180;
// The closed wheel's fade (WheelOverlay.swift, hide) and a cancelled drag's way back to its file, as in Finder
const WHEEL_OUT_MS = 140;
const GLIDE_MS = 220;
const JOB_MS = 900;
const TOAST_MS = 3500;
const UNDO_TOAST_MS = 8000;
const MAX_FILES = 24;

// Rough output sizes, relative to the original, for the wheel's centre
const RATIO = {
  jpg: 0.55,
  png: 2.4,
  avif: 0.42,
  webp: 0.5,
  tiff: 5.5,
  bmp: 8,
  gif: 0.9,
  ico: 0.05,
  icns: 0.7,
  jp2: 0.6,
  tga: 7,
  exr: 11,
  txt: 0.001,
  mp4: 0.6,
  webm: 0.5,
  mp3: 0.09,
  m4a: 0.08,
  wav: 0.6,
  flac: 0.35,
  zip: 0.92,
  md: 0.002,
  html: 0.004,
  docx: 0.08,
  rtf: 0.05,
  epub: 0.3,
  cbz: 1.4,
};
const SUFFIX_RATIO = {
  ' compressed': 0.42,
  ' resized': 0.35,
  ' grayscale': 0.9,
  ' no-bg': 1.3,
  ' no-metadata': 0.99,
  ' metadata': 1,
};

const byName = (a, b) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const initialFiles = () => SAMPLES.map(file => ({ ...file, kind: fileKind(file.name) }));
const browser = typeof navigator === 'undefined' ? null : navigator;
// The visitor's real clipboard, when the browser allows it
const writeClipboard = text => browser?.clipboard?.writeText(text).catch(() => {});

// The menu-bar clock is frozen at Apple's 9:41, as in the other demos' status bars (device-status.jsx)
const CLOCK = 'Mon 9:41 AM';

/**
 * A Mac screen with a Finder window of sample files and Iris in the menu bar. Drag a file
 * and hold ⇧, ⌘ or ⌃: that wheel opens under the pointer; switch keys to switch wheels, and
 * let go on a petal to run it. Without a key, a resting mouse or a touch drag opens the
 * wheel picked above the screen. A click, a tap or Enter opens it over the window instead.
 * Files are really converted and edited, in the browser; what needs macOS says so.
 */
export function IrisDesktop({
  wheelKind,
  onWheelKind,
  wheelRequest,
  reduced,
  onFirstUse,
  onTour,
  glowItem,
  keymap = KEYMAPS.mac,
  moreHint = false,
  touch = false,
  // The tour's tips are up: they already name the keys, so the drag's own key reminder stays away
  tipsOn = false,
  // Nothing has been dragged yet: aurora.png bobs a little, to say a file here can be picked up
  nudge = false,
}) {
  // The wheel keys for this computer (Mac or PC), read by the key listeners without re-binding them
  const keymapRef = useRef(keymap);
  keymapRef.current = keymap;
  const keyKind = key => kindForKey(keymapRef.current, key);
  const screenRef = useRef(null);
  const contentRef = useRef(null);
  const wheelRef = useRef(null);
  const timers = useRef([]);
  const drag = useRef(null);
  const marquee = useRef(null);
  const keys = useRef({ held: new Set(), released: false, grace: null });
  const kindRef = useRef(wheelKind);
  const suppressClick = useRef(false);
  const keyboard = useRef(false);
  const nextId = useRef(1);
  const live = useRef({});
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [files, setFiles] = useState(initialFiles);
  const [selected, setSelected] = useState([]);
  const [ghost, setGhost] = useState(null); // { ids, x, y, mouse }
  const [band, setBand] = useState(null); // marquee rectangle, screen px
  const [wheel, setWheel] = useState(null); // { ids, x, y, mode, via, page, guard }
  const [leaving, setLeaving] = useState(0); // the closed wheel's fade: its number, 0 when none is on screen
  const [gliding, setGliding] = useState(null); // { ids, x, y, fromX, fromY, key }: a cancelled drag going back
  const [pointer, setPointer] = useState(null); // screen px
  const [focused, setFocused] = useState(null);
  const [job, setJob] = useState(null); // { op, name, running }
  const [toast, setToast] = useState(null); // { text, outIds, info, id }
  const [meta, setMeta] = useState(null); // { fileId, values, removeLocation, removeAll, showAll }
  const [panel, setPanel] = useState(null); // { type, ids }: a tool window, sheet or Terminal
  const [look, setLook] = useState(null); // a file id: the Quick Look preview
  const [lookOut, setLookOut] = useState(null); // the file id whose closed preview is still shrinking back
  const [renaming, setRenaming] = useState(null); // { id, value }
  const [floats, setFloats] = useState([]); // { key, fileId, x, y }
  const clip = useRef(null); // ids Copy put on the demo's pasteboard
  const renameRef = useRef(null);
  // When the last Control-click opened Actions; -Infinity until one has, so clicks just after load count
  const contextAt = useRef(-Infinity);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  // A finger pressing a file: where, so a ring can fill round it until the wheel opens ({ x, y, key })
  const [hold, setHold] = useState(null);
  // Until the first drag, aurora.png (the tour's first file) bobs a little to say it can be picked up
  const [dragged, setDragged] = useState(false);
  const clock = CLOCK;
  kindRef.current = wheelKind;

  // The screen's size decides the scale of everything on it
  useClientLayoutEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const measure = () =>
      setSize({ w: el.clientWidth || 800, h: el.clientHeight || 500, pt: screenPoints(el) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  const compact = size.w < 560;
  // A portrait screen (phones, upright iPads) is taller than the 16:10 laptop: there the scale follows its
  // width, down to this narrowest shape the layout keeps, and the extra height is room for the wheel
  const PT = compact ? COMPACT_PT : SCREEN_PT;
  // Filling the window, its width sets the scale: more of the desktop shows on a taller one
  const u = size.pt
    ? Math.min(size.w / size.pt, size.h / WINDOW_PT)
    : Math.min(size.h / PT, size.w / (PT * (compact ? 1.2 : 1.15)));
  const minLabel = compact ? 8.5 : 10;
  const diameter = wheelDiameter(u, size.w, size.h - 24 * u, minLabel);
  const s = diameter / DESIGN;
  const sorted = [...files].sort(byName);
  const fileById = id => files.find(file => file.id === id);
  // A window or sheet over Finder: the Finder goes inactive and drags wait
  const modal = Boolean(meta || panel || look);

  // The guided tour (iris-demo.jsx) follows what happens here: a wheel opening and closing, a switch to
  // another wheel while one is open, a petal run, Quick Look, how many files are selected, and when a
  // window or preview has the screen (the tour's tip steps aside then)
  const tour = useRef(onTour);
  tour.current = onTour;
  const wheelOn = Boolean(wheel);
  const wheelMode = wheel?.mode;
  const wheelCount = wheel?.ids.length ?? 0;
  const wheelPage = wheel?.page ?? 0;
  useEffect(() => {
    tour.current?.({ type: 'wheel', open: wheelOn, mode: wheelMode, count: wheelCount, kind: wheelKind, page: wheelPage });
  }, [wheelOn, wheelMode, wheelCount, wheelKind, wheelPage]);
  // Each real page turn (the same key or button again), so the wheel can light its new petals once
  const [pageTurns, setPageTurns] = useState(0);
  const openedKind = useRef(null);
  useEffect(() => {
    if (!wheelOn) {
      openedKind.current = null;
      return;
    }
    if (openedKind.current === null) openedKind.current = wheelKind;
    else if (wheelKind !== openedKind.current) {
      openedKind.current = wheelKind;
      tour.current?.({ type: 'switch', kind: wheelKind });
    }
  }, [wheelOn, wheelKind]);
  useEffect(() => {
    tour.current?.({ type: 'select', count: selected.length });
  }, [selected.length]);
  useEffect(() => {
    tour.current?.({ type: 'busy', busy: modal || menuOpen });
  }, [modal, menuOpen]);
  const ghostOn = Boolean(ghost);
  useEffect(() => {
    tour.current?.({ type: 'dragging', on: ghostOn });
  }, [ghostOn]);

  const wheelFiles = wheel ? wheel.ids.map(fileById).filter(Boolean) : [];
  const allItems = wheelFiles.length
    ? itemsFor(
        wheelKind,
        selectionKind(wheelFiles.map(file => file.name)),
        wheelFiles.length,
        wheelFiles.map(file => file.name)
      )
    : [];
  const wheelPages = pages(allItems);
  const page = wheel ? Math.min(wheel.page, wheelPages.length - 1) : 0;
  const items = wheelPages[page] ?? [];
  const kindTitle = KINDS.find(kind => kind.id === wheelKind)?.title ?? 'Convert';
  // The tour's reminder under a wheel with another page: the same key (or button) again turns it, and from the last
  // page it comes back round
  const turnWord = page === wheelPages.length - 1 ? 'to go back' : 'for more';
  // A wheel that opened on its own (the pointer rested) has had no key yet, so its key turns the page on the second press
  const turnKey = (keymap[wheelKind] ?? keymap.convert).label;
  const moreText =
    wheel?.mode === 'drag' && !touch
      ? `Press ${turnKey} ${wheel.via === 'key' ? 'again' : 'twice'} ${turnWord}`
      : `${touch ? 'Tap' : 'Click'} ${kindTitle} again ${turnWord}`;

  // The petal under the pointer, in the wheel's design points
  const local =
    wheel && pointer
      ? { x: (pointer.x - wheel.x) / s, y: (pointer.y - wheel.y) / s }
      : null;
  const pointed = local && !wheel.guard ? segmentAt(local.x, local.y, items.length) : null;
  const pointerLit = pointed != null && !items[pointed]?.disabled ? pointed : null;
  const lit =
    pointerLit ??
    (keyboard.current && focused != null && !items[focused]?.disabled ? focused : null);

  const clampCenter = useCallback(
    (x, y) => {
      const r = diameter / 2 + 4;
      const top = 24 * u + r;
      const clamp = (v, lo, hi) =>
        lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi);
      return { x: clamp(x, r, size.w - r), y: clamp(y, top, size.h - r) };
    },
    [diameter, size, u]
  );

  const openWheel = useCallback(
    (ids, at, mode, via = 'auto', guard = null) => {
      const center = clampCenter(at.x, at.y);
      setMenuOpen(false);
      setFocused(null);
      setLeaving(0);
      setWheel({ ids, ...center, mode, via, page: 0, guard });
      onFirstUse?.();
    },
    [clampCenter, onFirstUse]
  );

  // Closed at once for everything on the page; its picture fades where it stood, unless another opens meanwhile
  const leaveCount = useRef(0);
  const closeWheel = useCallback(({ refocus } = {}) => {
    if (live.current.wheel) {
      leaveCount.current += 1;
      const n = leaveCount.current;
      setLeaving(n);
      timers.current.push(setTimeout(() => setLeaving(current => (current === n ? 0 : current)), WHEEL_OUT_MS));
    }
    setWheel(current => {
      if (refocus && current) {
        const id = current.ids[0];
        requestAnimationFrame(() =>
          screenRef.current?.querySelector(`[data-file="${id}"]`)?.focus()
        );
      }
      return null;
    });
    setFocused(null);
  }, []);

  // In click mode the wheel takes focus, so Esc, arrows and Tab work from the keyboard
  useEffect(() => {
    if (wheel?.mode !== 'click') return;
    const id = requestAnimationFrame(() =>
      wheelRef.current?.querySelector('[data-petal="0"]')?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(id);
  }, [wheel?.mode, wheel?.ids, wheelKind, page]);

  const iconOf = id => screenRef.current?.querySelector(`[data-file="${id}"] [data-coach-icon]`);

  // Files make room before a new one arrives, and close up after one goes. The tour's ring waits it out
  useSlide(contentRef, `${sorted.map(file => file.id).join()} ${size.w}x${size.h}`, {
    reduced,
    resized: `${size.w}x${size.h}`,
    onMove: on => tour.current?.({ type: 'moving', on }),
  });

  const toScreen = event => {
    const rect = screenRef.current.getBoundingClientRect();
    // The screen may be drawn scaled (the demo sheet's opening move): map back to its own pixels
    const kx = rect.width ? size.w / rect.width : 1;
    const ky = rect.height ? size.h / rect.height : 1;
    return { x: (event.clientX - rect.left) * kx, y: (event.clientY - rect.top) * ky };
  };

  const showToast = next => {
    const id = nextId.current++;
    setToast({ ...next, id });
    later(
      () => setToast(current => (current?.id === id ? null : current)),
      next.outIds || next.undo ? UNDO_TOAST_MS : TOAST_MS
    );
  };

  // Writes `names` beside their sources after a short job, then offers Show and Undo. An
  // entry may be { name, source, ratio } to say which file it came from and how big it is.
  const urls = useRef(new Set());
  const jobs = useRef(0); // the newest job's number; Cancel moves it on so a stopped job says nothing
  const cancelJob = () => {
    jobs.current += 1;
    setJob(null);
    import('./engines/media').then(({ cancelMedia }) => cancelMedia());
  };
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach(url => URL.revokeObjectURL(url));
  }, []);
  const urlFor = blob => {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    return url;
  };

  // `work` is { item, options } for something an engine can really do; without it the
  // outputs are previews: names and sizes only, and the toast says so
  const write = (op, sources, names, work) => {
    const turn = (jobs.current += 1);
    // Slow work (video and sound) says what it is doing, and can be stopped
    const onNote = note => turn === jobs.current && setJob(current => current && { ...current, note });
    const blobs = work
      ? withBytes(work.from ?? sources).then(real => runReal(work.item, real, { ...work.options, onNote }))
      : Promise.resolve(null);
    // Handled below, once the capsule has had its moment
    blobs.catch(() => {});
    setToast(null);
    setJob({
      op,
      name: sources.length > 1 ? `${sources.length} files` : sources[0].name,
      running: false,
    });
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        setJob(current => current && { ...current, running: true })
      )
    );
    const finish = made => {
      const list = made?.some(output => output.name)
        ? outputNames(PLAIN, made.map(output => output.name), files.map(file => file.name))
        : names;
      const total = sources.reduce((sum, file) => sum + file.size, 0);
      const added = list.map((entry, i) => {
        const { name, ...given } = typeof entry === 'string' ? { name: entry } : entry;
        const source = given.source ?? sources[Math.min(i, sources.length - 1)];
        const [, ext] = splitName(name);
        const suffix = Object.keys(SUFFIX_RATIO).find(key =>
          splitName(name)[0].endsWith(key)
        );
        // An output in its source's own format keeps about its size
        const same = ext.toLowerCase() === splitName(source.name)[1].toLowerCase();
        const ratio =
          given.ratio ??
          SUFFIX_RATIO[suffix] ??
          (same ? 1 : RATIO[ext.toLowerCase()] ?? 1);
        const from =
          list.length === 1 && sources.length > 1 && !given.source ? total : source.size;
        return {
          id: `out-${nextId.current++}`,
          name,
          kind: fileKind(name),
          size: made ? made[i].blob.size : Math.max(1, Math.round(from * ratio)),
          ...(made ? { blob: made[i].blob, url: urlFor(made[i].blob), words: made[i].words } : { preview: true }),
          output: true,
          fresh: true,
        };
      });
      setFiles(current => {
        let next = [...current, ...added];
        // A full folder drops its oldest outputs to make room
        while (next.length > MAX_FILES) {
          const oldest = next.find(file => file.output && !added.includes(file));
          if (!oldest) break;
          next = next.filter(file => file !== oldest);
        }
        return next;
      });
      setJob(null);
      setSelected([]);
      showToast({
        text: `${op}: saved ${added.length} file${added.length === 1 ? '' : 's'}${made ? '' : ' (preview only)'}`,
        outIds: added.map(file => file.id),
      });
    };
    later(
      () =>
        blobs.then(made => turn === jobs.current && finish(made), error => {
          if (turn !== jobs.current) return;
          setJob(null);
          showToast({ text: error instanceof EngineError ? error.message : `${op} didn’t work on this file`, info: true });
        }),
      JOB_MS
    );
  };

  // Runs the chosen petal on the wheel's files
  const run = (item, ids = wheel?.ids) => {
    if (!item || item.disabled || !ids) return;
    const sources = ids.map(fileById).filter(Boolean);
    if (!sources.length) return;
    tour.current?.({ type: 'run', count: sources.length, item: item.id, kind: kindRef.current });
    closeWheel();
    const fileType = selectionKind(sources.map(file => file.name));
    if (macOnly(item, fileType)) {
      setPanel({ type: 'mac-only', ids, label: item.title });
      return;
    }
    if (item.opens) {
      open(item.opens, sources);
      return;
    }
    if (item.window === 'metadata') {
      const file = sources[0];
      if (file.kind !== 'other')
        bytesOf(file)
          .then(async blob => {
            if (file.kind === 'video' || file.kind === 'audio') {
              const tags = await (await import('./engines/media')).probe({ name: file.name, blob });
              return { dateTaken: '', fields: [['File', 'Size', formatSize(blob.size)], ...tags.map(([key, value]) => ['Media', key, value])] };
            }
            if (file.kind === 'image') return (await import('./engines/metadata')).readMetadata(blob);
            const tags = await (await import('./engines/documents')).readTags({ name: file.name, blob });
            return { dateTaken: '', fields: [['File', 'Size', formatSize(blob.size)], ...tags.map(([key, value]) => ['Document', key, value])] };
          })
          .then(read =>
            setMeta(current =>
              current?.fileId !== file.id
                ? current
                : { ...current, fields: read.fields, original: read.dateTaken, values: { ...current.values, 'Date taken': read.dateTaken } }
            )
          )
          .catch(() => {});
      setMeta({
        fileId: file.id,
        values: {
          Title: '',
          Description: '',
          Artist: '',
          Copyright: '',
          Keywords: '',
          'Date taken': '',
        },
        original: '',
        removeLocation: false,
        removeAll: true,
        showAll: false,
      });
      return;
    }
    const names = outputNames(
      item,
      sources.map(file => file.name),
      files.map(file => file.name)
    );
    if (names.length) write(operationName(item), sources, names, canRun(item, fileType) ? { item } : null);
  };

  const refocus = id =>
    requestAnimationFrame(() =>
      screenRef.current?.querySelector(`[data-file="${id}"]`)?.focus()
    );
  const label = list => (list.length > 1 ? `${list.length} files` : list[0].name);

  // Copy puts the files on the demo's own pasteboard: ⌘V (or Ctrl+V) pastes duplicates
  const copyFiles = sources => {
    clip.current = sources.map(file => file.id);
    const mod = keymap.os === 'mac' ? '⌘V' : 'Ctrl+V';
    showToast({
      // A phone has no paste key to name
      text: touch
        ? `Copied ${label(sources)}`
        : `Copied ${label(sources)}. ${mod} pastes ${sources.length > 1 ? 'them' : 'it'} here`,
    });
    refocus(sources[0].id);
  };
  const paste = () => {
    const sources = (clip.current ?? []).map(fileById).filter(Boolean);
    if (!sources.length) return false;
    const taken = files.map(file => file.name);
    const names = [];
    for (const file of sources) names.push(copyName(file.name, [...taken, ...names]));
    write('Paste', sources, names);
    return true;
  };

  const moveFiles = (dest, sources) => {
    const gone = new Set(sources.map(file => file.id));
    setFiles(current => current.filter(file => !gone.has(file.id)));
    setSelected(current => current.filter(id => !gone.has(id)));
    setFloats(current => current.filter(float => !gone.has(float.fileId)));
    showToast({
      text: `Moved ${label(sources)} to ${dest}`,
      undo: () => setFiles(current => [...current, ...sources]),
    });
  };

  const share = (target, sources) => {
    if (target === 'Copy') return copyFiles(sources);
    const text = {
      Messages: `${label(sources)} is ready to send in Messages`,
      Mail: `New Mail message with ${label(sources)} attached`,
      Notes: `Added ${label(sources)} to a new note`,
    }[target];
    showToast({ text });
  };

  // Opens the window, sheet or action a petal names in `opens`
  function open(type, sources) {
    const ids = sources.map(file => file.id);
    if (type === 'copy') return copyFiles(sources);
    if (type === 'copy-path') {
      const paths = sources.map(file => `/Users/you/Demo/${file.name}`);
      writeClipboard(paths.join('\n'));
      showToast({
        text: paths.length > 1 ? `Copied ${paths.length} paths` : `Copied ${paths[0]}`,
      });
      return;
    }
    if (type === 'rename') {
      const file = sources[0];
      setSelected([file.id]);
      renameRef.current = { id: file.id, value: file.name };
      setRenaming(renameRef.current);
      return;
    }
    if (type === 'float') {
      setFloats(current => {
        const kept = current.filter(float => !ids.includes(float.fileId));
        const added = sources.slice(0, 3).map((file, i) => ({
          key: nextId.current++,
          fileId: file.id,
          x: size.w - (compact ? 112 : 150) * u - (kept.length + i) * 16 * u,
          y: (compact ? 40 : 64) * u + (kept.length + i) * 16 * u,
        }));
        return [...kept, ...added].slice(-4);
      });
      return;
    }
    setPanel({ type, ids });
  }

  const closePanel = () => {
    const id = panel?.ids[0];
    setPanel(null);
    refocus(id);
  };

  // Inline rename in Finder: Enter keeps it, Esc puts it back; the extension stays
  const commitRename = cancel => {
    const current = renameRef.current;
    renameRef.current = null;
    setRenaming(null);
    if (!current) return;
    refocus(current.id);
    const file = fileById(current.id);
    let next = current.value.trim().replace(/[/:]/g, '-');
    if (cancel || !file || !next || next === file.name) return;
    const [, ext] = splitName(file.name);
    if (ext && splitName(next)[1].toLowerCase() !== ext.toLowerCase())
      next = `${next}.${ext}`;
    [next] = outputNames(
      { kind: 'tool', suffix: '' },
      [next],
      files.filter(other => other.id !== file.id).map(other => other.name)
    );
    const rename = name => list =>
      list.map(other =>
        other.id === file.id ? { ...other, name, kind: fileKind(name) } : other
      );
    setFiles(rename(next));
    showToast({ text: `Renamed to ${next}`, undo: () => setFiles(rename(file.name)) });
  };

  // Floating panels can be dragged anywhere on the screen
  const onFloatPointerDown = (event, float) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.stopPropagation();
    const start = toScreen(event);
    const origin = { x: float.x, y: float.y };
    const el = event.currentTarget;
    el.setPointerCapture?.(event.pointerId);
    const move = e => {
      const p = toScreen(e);
      setFloats(current =>
        current.map(f =>
          f.key === float.key
            ? { ...f, x: origin.x + p.x - start.x, y: origin.y + p.y - start.y }
            : f
        )
      );
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  live.current = {
    wheel,
    items,
    wheelPages,
    openWheel,
    closeWheel,
    onWheelKind,
    diameter,
    s,
  };

  // While dragging: holding ⇧, ⌘ or ⌃ opens that wheel at the pointer, another key switches
  // it in place, the same key again turns the page, and letting go closes it unless the
  // pointer is over it (DragTrigger.swift). Esc closes it for the rest of the drag.
  // With a click-mode wheel open, a bare tap of a key switches wheels, so Shift+Tab still works.
  const dragging = Boolean(ghost);
  const wheelOpen = Boolean(wheel);
  useEffect(() => {
    if (!wheelOpen && !dragging) return;
    let pending = null;
    const state = keys.current;
    const switchTo = id => {
      const { wheel: open, wheelPages: list } = live.current;
      if (!open) return;
      if (id === kindRef.current) {
        setWheel(
          current => current && { ...current, page: (current.page + 1) % list.length }
        );
        if (list.length > 1) {
          // Lights only a turn onto a later page; coming back round to the first is not "more"
          if ((open.page + 1) % list.length !== 0) setPageTurns(n => n + 1);
          tour.current?.({ type: 'page' });
        }
      } else {
        kindRef.current = id;
        onWheelKind(id);
        setWheel(
          current =>
            current && {
              ...current,
              page: 0,
              via: current.mode === 'drag' ? 'key' : current.via,
            }
        );
      }
    };
    const down = event => {
      const d = drag.current;
      if (d?.active) {
        if (event.key === 'Escape') {
          event.preventDefault();
          d.escaped = true;
          clearTimeout(d.rest);
          live.current.closeWheel();
          return;
        }
        const id = keyKind(event.key);
        if (!id) return;
        event.preventDefault();
        if (event.repeat || d.escaped) return;
        state.held.add(id);
        clearTimeout(state.grace);
        clearTimeout(d.rest);
        const open = live.current.wheel;
        if (!open) {
          kindRef.current = id;
          onWheelKind(id);
          state.released = false;
          live.current.openWheel(d.ids, d.last, 'drag', 'key');
        } else if (id === kindRef.current) {
          if (state.released) switchTo(id);
          state.released = false;
        } else {
          state.released = false;
          switchTo(id);
        }
        return;
      }
      const id = keyKind(event.key);
      if (id && event.key === 'Alt') event.preventDefault();
      if (!id || event.repeat) {
        pending = null;
        return;
      }
      pending = event.key;
    };
    const up = event => {
      const d = drag.current;
      const id = keyKind(event.key);
      // A lone Alt let go on a PC would move focus to the browser's menu bar
      if (id && event.key === 'Alt') event.preventDefault();
      if (d?.active) {
        if (!id) return;
        state.held.delete(id);
        if (id === kindRef.current) state.released = true;
        if (state.held.size === 0 && live.current.wheel?.via === 'key') {
          clearTimeout(state.grace);
          state.grace = setTimeout(() => {
            const { wheel: open, s: scale } = live.current;
            if (!drag.current?.active || state.held.size || !open) return;
            const p = drag.current.last;
            const inside =
              Math.hypot(p.x - open.x, p.y - open.y) <= (DESIGN / 2) * scale * 1.12;
            if (!inside) live.current.closeWheel();
          }, GRACE_MS);
        }
        return;
      }
      if (event.key === pending && id) switchTo(id);
      pending = null;
    };
    // Capture: the drag's Esc must be handled (and prevented) before the demo sheet's own
    // Esc-to-close listener on the document sees it
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [wheelOpen, dragging, onWheelKind]);

  // A drag that loses the window (another app, a tab switch) is cancelled
  useEffect(() => {
    if (!dragging) return;
    const cancel = () => {
      const state = drag.current;
      if (!state) return;
      clearTimeout(state.rest);
      clearTimeout(state.hold);
      setHold(null);
      drag.current = null;
      setGhost(null);
      if (state.active) live.current.glideBack(state);
      live.current.closeWheel();
    };
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, [dragging]);

  // Dragging files
  const onFilePointerDown = (event, file) => {
    if (event.button !== 0 || job || modal) return;
    keyboard.current = false;
    suppressClick.current = false;
    const point = toScreen(event);
    const state = {
      id: file.id,
      start: point,
      last: point,
      active: false,
      pointerId: event.pointerId,
      touch: event.pointerType !== 'mouse',
    };
    drag.current = state;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // A finger has no keys to hold: holding it still opens the wheel, with a ring filling round it meanwhile
    if (state.touch) {
      setHold({ x: point.x, y: point.y, key: event.pointerId + ':' + performance.now() });
      state.hold = setTimeout(() => {
        if (drag.current !== state || state.escaped || live.current.wheel) return;
        live.current.activate(state, state.last);
        live.current.openWheel(state.ids, state.last, 'drag', 'auto', state.last);
        setHold(null);
      }, HOLD_MS);
    }
  };

  // The press becomes a drag: the selection (or this file alone) follows the pointer
  const activate = (state, point) => {
    if (state.active) return;
    state.active = true;
    // Dragging a selected file drags the whole selection, as in Finder
    state.ids = selected.includes(state.id)
      ? sorted.filter(file => selected.includes(file.id)).map(file => file.id)
      : [state.id];
    setSelected(state.ids);
    setDragged(true);
    keys.current = { held: new Set(), released: false, grace: null };
    if (wheel) closeWheel();
    setGliding(null);
    setGhost({ ids: state.ids, x: point.x, y: point.y, mouse: !state.touch });
    setPointer(point);
  };
  // The hold timer reads this render's selection, not the one its press started in
  live.current.activate = activate;

  // Nothing was picked: the drag image goes back to the file it came from, as Finder's does
  const glideBack = state => {
    const icon = iconOf(state.id);
    if (reduced || !icon) return;
    const rect = icon.getBoundingClientRect();
    const home = toScreen({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
    const key = nextId.current++;
    setGliding({ ids: state.ids, x: home.x, y: home.y, fromX: state.last.x, fromY: state.last.y, key });
    later(() => setGliding(current => (current?.key === key ? null : current)), GLIDE_MS);
  };
  live.current.glideBack = glideBack;

  const onFilePointerMove = event => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = toScreen(event);
    state.last = point;
    const distance = Math.hypot(point.x - state.start.x, point.y - state.start.y);
    const began = !state.active && distance > 5;
    if (began) activate(state, point);
    if (!state.active) return;
    setGhost({ ids: state.ids, x: point.x, y: point.y, mouse: !state.touch });
    setPointer(point);
    const guard = live.current.wheel?.guard;
    if (guard && Math.hypot(point.x - guard.x, point.y - guard.y) > ARM_AFTER) {
      setWheel(current => current && { ...current, guard: null });
    }
    if (state.escaped || live.current.wheel) return;
    // A key already down as the drag began never fires again: its wheel opens now. Convert's
    // opened whatever the key was
    const early =
      began &&
      !state.touch &&
      [
        ['Shift', event.shiftKey],
        ['Meta', event.metaKey],
        ['Control', event.ctrlKey],
        ['Alt', event.altKey],
      ].find(([key, down]) => down && keyKind(key));
    if (early) {
      const id = keyKind(early[0]);
      keys.current.held.add(id);
      kindRef.current = id;
      onWheelKind(id);
      openWheel(state.ids, point, 'drag', 'key');
      return;
    }
    if (state.touch) {
      // The hold ring follows the finger; a longer move opens the wheel at once
      setHold(current => current && { ...current, x: point.x, y: point.y });
      if (distance > OPEN_AFTER) {
        clearTimeout(state.hold);
        setHold(null);
        openWheel(state.ids, point, 'drag', 'auto', point);
      }
      return;
    }
    // No key yet: a pointer that rests opens the wheel picked above the screen
    clearTimeout(state.rest);
    state.rest = setTimeout(() => {
      if (drag.current === state && !state.escaped && !live.current.wheel) {
        live.current.openWheel(state.ids, state.last, 'drag', 'auto');
      }
    }, REST_MS);
  };

  const endDrag = (event, drop) => {
    const state = drag.current;
    if (!state || (event && state.pointerId !== event.pointerId)) return;
    drag.current = null;
    clearTimeout(state.rest);
    clearTimeout(state.hold);
    setHold(null);
    clearTimeout(keys.current.grace);
    if (!state.active) return;
    suppressClick.current = true;
    setGhost(null);
    const open = live.current.wheel;
    if (drop && open && !open.guard && !state.escaped) {
      const point = toScreen(event);
      const index = segmentAt(
        (point.x - open.x) / s,
        (point.y - open.y) / s,
        items.length
      );
      if (index != null && !items[index].disabled) {
        run(items[index], open.ids);
        return;
      }
    }
    glideBack(state);
    closeWheel();
  };

  const onFileClick = (event, file) => {
    event.stopPropagation();
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (job || modal) return;
    // Safari doesn't focus a button on click, and ⌘A and the other keys need the focus here
    event.currentTarget.focus({ preventScroll: true });
    // A Control-click on a Mac also clicks: the context menu already opened Actions
    if (performance.now() - contextAt.current < 500) return;
    // ⌘ or ⇧ click adds to the selection or takes away from it, as in Finder
    if (event.metaKey || event.shiftKey || event.ctrlKey) {
      setSelected(current =>
        current.includes(file.id)
          ? current.filter(id => id !== file.id)
          : [...current, file.id]
      );
      return;
    }
    // detail is 0 for a click from Enter: that opens the wheel over the selection. A click
    // selects the file alone, as in Finder; the buttons above the screen open a wheel on it
    keyboard.current = event.detail === 0;
    if (!keyboard.current) {
      setSelected([file.id]);
      return;
    }
    const ids =
      selected.includes(file.id) && selected.length > 1
        ? sorted.filter(f => selected.includes(f.id)).map(f => f.id)
        : [file.id];
    setSelected(ids);
    openWheel(ids, windowCenter(), 'click');
  };

  // Double-click, or Space, opens the file in Quick Look, as in Finder
  const openLook = file => {
    if (job || modal || drag.current?.active) return;
    if (wheel) closeWheel();
    setSelected([file.id]);
    setLookOut(null);
    setLook(file.id);
    tour.current?.({ type: 'look' });
  };
  const closeLook = () => {
    const id = look;
    setLook(null);
    if (!reduced) setLookOut(id);
    refocus(id);
  };
  const onFileKeyDown = (event, file) => {
    if (event.key !== ' ' || event.metaKey || event.ctrlKey) return;
    // Not a click: Space previews, Enter opens the wheel
    event.preventDefault();
    if (!event.repeat) openLook(file);
  };

  const windowCenter = () => {
    const content = contentRef.current?.getBoundingClientRect();
    return content
      ? toScreen({
          clientX: content.left + content.width / 2,
          clientY: content.top + content.height / 2,
        })
      : { x: size.w / 2, y: size.h / 2 };
  };

  // Convert, Tools or Actions above the screen: opens that wheel over the selection, or over
  // the first file when nothing is selected. Pressing the open wheel's own button turns its page.
  const requestN = wheelRequest?.n;
  useEffect(() => {
    if (!requestN || job || modal || drag.current?.active) return;
    keyboard.current = Boolean(wheelRequest.keyboard);
    if (wheel) {
      if (wheel.mode === 'click' && wheelRequest.same) turnPage();
      return;
    }
    const ids = selected.length
      ? sorted.filter(file => selected.includes(file.id)).map(file => file.id)
      : sorted.slice(0, 1).map(file => file.id);
    if (!ids.length) return;
    setSelected(ids);
    openWheel(ids, windowCenter(), 'click');
    // Runs once per press: the rest is read from this render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestN]);

  // Control-click (or a right-click) on a file opens the Actions wheel, as a Mac user
  // expects a context menu there; the browser's own menu never shows over the screen
  const onFileContextMenu = (event, file) => {
    event.preventDefault();
    event.stopPropagation();
    // A finger's long press is the hold that opens the drag wheel, not a right-click
    if (drag.current?.touch) return;
    contextAt.current = performance.now();
    if (job || modal || drag.current?.active) return;
    drag.current = null;
    keyboard.current = false;
    const ids =
      selected.includes(file.id) && selected.length > 1
        ? sorted.filter(f => selected.includes(f.id)).map(f => f.id)
        : [file.id];
    setSelected(ids);
    kindRef.current = 'actions';
    onWheelKind('actions');
    openWheel(ids, windowCenter(), 'click');
  };

  // Rubber-band selection in the window's empty space
  const onContentPointerDown = event => {
    if (
      event.button !== 0 ||
      event.target.closest('[data-file]') ||
      wheel ||
      job ||
      modal
    )
      return;
    const point = toScreen(event);
    const keep = event.metaKey || event.shiftKey ? selected : [];
    marquee.current = { start: point, pointerId: event.pointerId, keep, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (!keep.length) setSelected([]);
  };

  const onContentPointerMove = event => {
    const state = marquee.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = toScreen(event);
    if (!state.moved && Math.hypot(point.x - state.start.x, point.y - state.start.y) < 4)
      return;
    state.moved = true;
    const rect = {
      left: Math.min(point.x, state.start.x),
      top: Math.min(point.y, state.start.y),
      right: Math.max(point.x, state.start.x),
      bottom: Math.max(point.y, state.start.y),
    };
    setBand(rect);
    const hits = [];
    screenRef.current.querySelectorAll('[data-file]').forEach(el => {
      const box = el.getBoundingClientRect();
      const a = toScreen({ clientX: box.left, clientY: box.top });
      const b = toScreen({ clientX: box.right, clientY: box.bottom });
      if (a.x < rect.right && b.x > rect.left && a.y < rect.bottom && b.y > rect.top)
        hits.push(el.dataset.file);
    });
    setSelected([...new Set([...state.keep, ...hits])]);
  };

  const onContentPointerUp = event => {
    const state = marquee.current;
    if (!state || state.pointerId !== event.pointerId) return;
    marquee.current = null;
    setBand(null);
  };

  // The screen itself: pointer tracking for an open click-mode wheel
  const onScreenPointerMove = event => {
    if (drag.current) return;
    if (event.pointerType !== 'touch') keyboard.current = false;
    if (wheel) setPointer(toScreen(event));
  };

  const onScreenClick = event => {
    if (menuOpen && !event.target.closest('[data-menu]')) setMenuOpen(false);
  };

  // A click-mode wheel's backdrop: petals run, the hub turns the page, outside closes
  const onScrimClick = event => {
    event.stopPropagation();
    if (!wheel || event.detail === 0) return;
    const point = toScreen(event);
    const dx = (point.x - wheel.x) / s;
    const dy = (point.y - wheel.y) / s;
    const index = segmentAt(dx, dy, items.length);
    if (index != null) {
      if (!items[index].disabled) run(items[index]);
      return;
    }
    if (Math.hypot(dx, dy) < INNER) {
      if (wheelPages.length > 1) turnPage();
      return;
    }
    closeWheel({ refocus: true });
  };

  const turnPage = () => {
    setWheel(
      current => current && { ...current, page: (current.page + 1) % wheelPages.length }
    );
    if (wheelPages.length > 1) {
      if (wheel && (wheel.page + 1) % wheelPages.length !== 0) setPageTurns(n => n + 1);
      tour.current?.({ type: 'page' });
    }
  };

  const onKeyDown = event => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) keyboard.current = true;
    // ⌘A selects every file, as in Finder
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'a' &&
      !wheel &&
      !modal &&
      !event.target.closest('input')
    ) {
      event.preventDefault();
      setSelected(sorted.map(file => file.id));
      return;
    }
    // ⌘V pastes what Copy put on the demo's pasteboard
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'v' &&
      !wheel &&
      !modal &&
      !job &&
      !event.target.closest('input') &&
      paste()
    ) {
      event.preventDefault();
      return;
    }
    if (event.key !== 'Escape' || drag.current) return;
    if (wheel || menuOpen) {
      // Handled here: the demo sheet skips an Esc that is already prevented, so closing
      // the wheel leaves the sheet open
      event.preventDefault();
      setMenuOpen(false);
      closeWheel({ refocus: true });
    }
  };

  // A real file dropped from the visitor's own desktop: only its name and size are used
  const onDragOver = event => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropHover(true);
  };
  const addFiles = list => {
    const taken = files.map(file => file.name);
    const added = [...list].slice(0, MAX_OWN).map(own => {
      const [name] = outputNames({ kind: 'tool', suffix: '' }, [own.name.slice(0, 80) || 'file'], taken);
      taken.push(name);
      return { id: `drop-${nextId.current++}`, name, kind: fileKind(name), size: own.size, blob: own, url: urlFor(own), dropped: true, fresh: true };
    });
    setFiles(current => [
      ...current.filter(file => !file.dropped),
      ...[...current.filter(file => file.dropped), ...added].slice(-MAX_OWN),
    ]);
    setSelected(added.map(file => file.id));
    return added.map(file => file.id);
  };
  const onDrop = event => {
    setDropHover(false);
    const dropped = event.dataTransfer?.files;
    if (!dropped?.length) return;
    event.preventDefault();
    const point = toScreen(event);
    const ids = addFiles(dropped);
    openWheel(ids, point, 'click');
  };

  // The Metadata window
  const metaFile = meta ? fileById(meta.fileId) : null;
  const closeMeta = () => {
    const id = meta?.fileId;
    setMeta(null);
    refocus(id);
  };
  // Copy From… takes the editable fields of the folder's other picture
  const copyMetaFrom = () => {
    const other = sorted.find(file => file.kind === 'image' && file.id !== meta?.fileId);
    if (!other) {
      showToast({ text: 'No other picture to copy metadata from', info: true });
      return;
    }
    bytesOf(other)
      .then(async blob => (await import('./engines/metadata')).readMetadata(blob))
      .then(({ dateTaken }) => {
        if (!dateTaken) return showToast({ text: `${other.name} has no date to copy`, info: true });
        setMeta(current => current && { ...current, values: { ...current.values, 'Date taken': dateTaken } });
        showToast({ text: `Copied the date from ${other.name}`, info: true });
      })
      .catch(() => showToast({ text: `Couldn’t read ${other.name}`, info: true }));
  };
  const metaEdited =
    meta &&
    (meta.removeLocation ||
      Object.entries(meta.values).some(
        ([key, value]) => value !== (key === 'Date taken' ? meta.original : '')
      ));
  const saveMeta = strip => {
    if (!metaFile) return;
    const taken = files.map(file => file.name);
    const name = strip
      ? strippedName(metaFile.name, taken)
      : metadataCopyName(metaFile.name, taken);
    const id = metaFile.id;
    setMeta(null);
    const work =
      metaFile.kind !== 'other'
        ? { item: { id: strip ? 'strip' : 'tags' }, options: { values: meta.values, removeLocation: meta.removeLocation } }
        : null;
    write(strip ? 'Strip metadata' : 'Edit metadata', [metaFile], [name], work);
    // Focus goes back to the file, as Cancel does, rather than to the page
    requestAnimationFrame(() =>
      screenRef.current?.querySelector(`[data-file="${id}"]`)?.focus()
    );
  };

  // The wheel's "again for more" pill: under the wheel; above it when there is room there and not below; when
  // neither has room (a short screen), as low as the screen allows, never up over the menu bar
  const moreAt = (() => {
    if (!wheel) return { above: false, shift: 0 };
    const pill = 26;
    const room = size.h - 6 - (wheel.y + diameter / 2 + 10 + pill);
    const above = room < 0 && wheel.y - diameter / 2 - 10 - pill >= 24 * u + 4;
    // Pulled up over the wheel's own petals (a short phone screen): left out, the tour's tip says the same there
    const hide = !above && room < -18;
    return { above, hide, shift: !above && room < 0 ? Math.round(room) : 0 };
  })();
  // A wheel bigger than the screen (a phone in landscape) may spill over its edges rather than be cut off
  const spill = Boolean(wheel) && diameter + 8 > Math.min(size.w, size.h - 24 * u);

  const panelFiles = panel ? panel.ids.map(fileById).filter(Boolean) : [];
  const busy = Boolean(job);
  const image = ghost ?? gliding;
  const ghostFiles = image ? image.ids.map(fileById).filter(Boolean) : [];
  const hubFile = wheel?.mode === 'click' ? wheelFiles[0] : null;

  const lastWheel = useRef(null);
  const wheelProps =
    wheel && wheelFiles.length > 0
      ? {
          wheelKey: `${wheel.ids.join()}-${wheel.mode}-${wheel.x}`,
          title: kindTitle,
          glow: glowItem,
          turns: pageTurns,
          more: moreHint && !moreAt.hide ? moreText : null,
          moreAbove: moreAt.above,
          moreShift: moreAt.shift,
          items,
          page,
          pageCount: wheelPages.length,
          lit,
          pointer: pointerLit != null ? local : null,
          centerText: formatSize(wheelFiles.reduce((sum, file) => sum + file.size, 0)),
          hubThumb: hubFile && (
            <>
              <Icon file={hubFile} uid={`hub-${hubFile.id}`} />
              {wheelFiles.length > 1 && <span className={styles.badge}>{wheelFiles.length}</span>}
            </>
          ),
          diameter,
          minLabel,
          reduced,
          style: { left: wheel.x, top: wheel.y },
          onSelect: index => run(items[index]),
          onFocusPetal: setFocused,
          onTurnPage: turnPage,
        }
      : null;
  if (wheelProps) lastWheel.current = wheelProps;

  // Example spreadsheet, data, subtitle, link and archive files, made on the spot
  const addExamples = async () => {
    const { exampleFiles } = await import('./engines/data');
    addFiles(exampleFiles());
    // A phone's screen holds two rows and a swipe can't scroll them, so the examples take over
    // (Reset brings the first files back)
    if (compact) {
      setFiles(current => current.filter(file => file.dropped));
      tour.current?.({ type: 'examples' });
    }
    setSelected([]);
  };

  // In the sidebar, or the toolbar where a phone's screen has no sidebar
  const addControl = (
    <>
    <label className={styles.addFiles} onPointerDown={event => event.stopPropagation()}>
      Add your files
      <input
        type="file"
        multiple
        onChange={event => {
          addFiles(event.target.files);
          event.target.value = '';
        }}
      />
    </label>
      <button type="button" className={styles.addFiles} onPointerDown={event => event.stopPropagation()} onClick={addExamples}>
        More samples
      </button>
    </>
  );

  return (
    // The screen hit-tests the pointer for the wheel; keyboard users reach the same actions
    // through the file and petal buttons inside it
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={screenRef}
      className={styles.desktop}
      data-compact={compact || undefined}
      data-reduced={reduced || undefined}
      data-drop-hover={dropHover || undefined}
      data-dragging={ghost ? true : undefined}
      data-spill={spill || undefined}
      data-touch={touch || undefined}
      style={{ '--u': `${u}px` }}
      onPointerMove={onScreenPointerMove}
      onPointerLeave={() => !drag.current && setPointer(null)}
      onClick={onScreenClick}
      onKeyDown={onKeyDown}
      onContextMenu={event => {
        if (!event.target.closest('input')) event.preventDefault();
      }}
      onDragOver={onDragOver}
      onDragLeave={() => setDropHover(false)}
      onDrop={onDrop}
    >
      <Wallpaper />

      <div className={styles.menubar}>
        <svg className={styles.apple} viewBox="0 0 14 17" aria-hidden>
          <path
            fill="currentColor"
            d="M11.6 9c0-2 1.7-3 1.8-3-1-1.4-2.5-1.6-3-1.6-1.3-.1-2.5.8-3.2.8-.6 0-1.6-.7-2.7-.7C3.1 4.5 1.8 5.3 1 6.6c-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.5 2.2 2.6 2.1 1-.1 1.4-.7 2.7-.7s1.6.7 2.7.6c1.1 0 1.8-1 2.5-2 .8-1.2 1.1-2.3 1.1-2.4 0 0-2.1-.8-2.1-3.8zM9.5 3c.6-.7 1-1.7.9-2.7-.8 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6.9.1 1.9-.5 2.5-1.2z"
          />
        </svg>
        <span className={styles.menuApp}>Finder</span>
        <span className={styles.menuItem}>File</span>
        <span className={styles.menuItem}>Edit</span>
        <span className={styles.menuItem} data-wide>
          View
        </span>
        <span className={styles.menuItem} data-wide>
          Go
        </span>
        <span className={styles.menuItem} data-wide>
          Window
        </span>
        <span className={styles.menuItem} data-wide>
          Help
        </span>
        <span className={styles.menuSpacer} />
        <span className={styles.menuExtra} data-menu>
          <button
            type="button"
            className={styles.menuIcon}
            aria-label={busy ? 'Iris, working' : 'Iris'}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            data-busy={busy || undefined}
            onClick={event => {
              event.stopPropagation();
              setMenuOpen(open => !open);
            }}
          >
            <svg className={styles.ring} viewBox="0 0 18 18" aria-hidden>
              <circle cx="9" cy="9" r="7.75" className={styles.ringTrack} />
              <circle
                cx="9"
                cy="9"
                r="7.75"
                className={styles.ringFill}
                data-running={job?.running || undefined}
                style={{ '--job': `${JOB_MS}ms` }}
                transform="rotate(-90 9 9)"
              />
            </svg>
            <IrisGlyph className={styles.menuGlyph} />
          </button>
          {menuOpen && (
            <div className={styles.menu} role="menu" aria-label="Iris">
              <p className={styles.menuTitle}>{touch ? 'Wheel for a held file' : 'Hold a key while dragging'}</p>
              {KINDS.map(kind => (
                <button
                  key={kind.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={kind.id === wheelKind}
                  className={styles.menuRow}
                  onClick={event => {
                    event.stopPropagation();
                    onWheelKind(kind.id);
                    setMenuOpen(false);
                  }}
                >
                  <span>{kind.title} wheel</span>
                  {!touch && <kbd>{keymap[kind.id].label}</kbd>}
                </button>
              ))}
            </div>
          )}
        </span>
        <span className={styles.menuClock}>
          {clock}
        </span>
      </div>

      <section
        className={styles.window}
        aria-label="Finder: Demo"
        data-inactive={modal || undefined}
      >
        <nav className={styles.sidebar} aria-label="Finder sidebar">
          <TrafficLights />
          <ul className={styles.places}>
            <li>
              <Symbol name="clock" className={styles.placeIcon} />
              Recents
            </li>
          </ul>
          <p className={styles.section}>Favorites</p>
          <ul className={styles.places}>
            {[
              ['apps', 'Applications'],
              ['desktop', 'Desktop'],
              ['doc', 'Documents'],
              ['download', 'Downloads'],
            ].map(([icon, label]) => (
              <li key={label}>
                <Symbol name={icon} className={styles.placeIcon} />
                {label}
              </li>
            ))}
          </ul>
          <p className={styles.section}>Locations</p>
          <ul className={styles.places}>
            {[
              ['cloud', 'iCloud Drive'],
              ['house', 'Home'],
              ['airdrop', 'AirDrop'],
            ].map(([icon, label]) => (
              <li key={label}>
                <Symbol name={icon} className={styles.placeIcon} />
                {label}
              </li>
            ))}
          </ul>
          {!compact && addControl}
        </nav>

        <div className={styles.main}>
          <div className={styles.toolbar}>
            {compact && <TrafficLights />}
            <span className={styles.glassGroup} aria-hidden>
              <Symbol name="chevronLeft" className={styles.toolIcon} />
              <Symbol name="chevronRight" className={styles.toolIcon} data-dim />
            </span>
            <h2 className={styles.folder}>Demo</h2>
            <span className={styles.toolSpacer} />
            <span className={styles.glassGroup} data-wide aria-hidden>
              <Symbol name="grid4" className={styles.toolIcon} />
            </span>
            <span className={styles.glassGroup} data-wide aria-hidden>
              <Symbol name="share" className={styles.toolIcon} />
              <Symbol name="tag" className={styles.toolIcon} />
              <Symbol name="ellipsis" className={styles.toolIcon} />
            </span>
            <span className={styles.glassGroup} data-round aria-hidden>
              <Symbol name="search" className={styles.toolIcon} />
            </span>
            {compact && addControl}
          </div>

          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div
            ref={contentRef}
            className={styles.content}
            data-coach="files"
            onPointerDown={onContentPointerDown}
            onPointerMove={onContentPointerMove}
            onPointerUp={onContentPointerUp}
            onPointerCancel={onContentPointerUp}
          >
            {sorted.map(file => {
              const isSelected = selected.includes(file.id);
              if (renaming?.id === file.id)
                return (
                  <div
                    key={file.id}
                    className={styles.file}
                    data-file={file.id}
                    data-selected
                  >
                    <span className={styles.icon}>
                      <Icon file={file} uid={file.id} />
                    </span>
                    <input
                      className={styles.renameInput}
                      aria-label={`Rename ${file.name}`}
                      value={renaming.value}
                      spellCheck={false}
                      // Takes focus once, with the name before the extension selected
                      ref={el => {
                        if (!el || el.dataset.ready) return;
                        el.dataset.ready = 'true';
                        el.focus({ preventScroll: true });
                        el.setSelectionRange(0, splitName(el.value)[0].length);
                      }}
                      onChange={event => {
                        renameRef.current = { id: file.id, value: event.target.value };
                        setRenaming(renameRef.current);
                      }}
                      onKeyDown={event => {
                        event.stopPropagation();
                        if (event.key === 'Enter' || event.key === 'Escape') {
                          event.preventDefault();
                          commitRename(event.key === 'Escape');
                        }
                      }}
                      onBlur={() => commitRename(false)}
                      onPointerDown={event => event.stopPropagation()}
                      onClick={event => event.stopPropagation()}
                    />
                  </div>
                );
              return (
                <button
                  key={file.id}
                  type="button"
                  className={styles.file}
                  data-file={file.id}
                  data-selected={isSelected || undefined}
                  data-dragging={image?.ids.includes(file.id) || undefined}
                  data-fresh={file.fresh || undefined}
                  data-nudge={(nudge && !dragged && !ghost && !wheel && !modal && file.id === 'aurora') || undefined}
                  aria-label={`${file.name}, ${formatSize(file.size)}`}
                  aria-pressed={isSelected}
                  aria-describedby="iris-file-hint"
                  onPointerDown={event => onFilePointerDown(event, file)}
                  onPointerMove={onFilePointerMove}
                  onPointerUp={event => endDrag(event, true)}
                  onPointerCancel={event => endDrag(event, false)}
                  onClick={event => onFileClick(event, file)}
                  onDoubleClick={event => {
                    event.stopPropagation();
                    openLook(file);
                  }}
                  onKeyDown={event => onFileKeyDown(event, file)}
                  onKeyUp={event => event.key === ' ' && event.preventDefault()}
                  onContextMenu={event => onFileContextMenu(event, file)}
                >
                  <span className={styles.icon} data-coach-icon>
                    <Icon file={file} uid={file.id} />
                  </span>
                  <span className={styles.name}>{file.name}</span>
                  {/* Finder's "Show item info". A preview has no real size to show */}
                  {!compact && !file.preview && <span className={styles.info}>{formatSize(file.size)}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </section>
      <span id="iris-file-hint" hidden>
        Enter opens the {kindTitle} wheel for the selected files, Space previews the file.
        {keymap.addClick} adds a file to the selection.
      </span>

      {band && (
        <div
          className={styles.band}
          aria-hidden
          style={{
            left: band.left,
            top: band.top,
            width: band.right - band.left,
            height: band.bottom - band.top,
          }}
        />
      )}

      {wheel?.mode === 'click' && (
        // A pointer-only backdrop; the wheel's petal buttons carry the keyboard path
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div className={styles.scrim} aria-hidden onClick={onScrimClick} />
      )}

      {/* The closed wheel keeps its element, so the fade starts from wherever its opening had got to */}
      {(wheelProps || (leaving > 0 && lastWheel.current)) && (
        <IrisWheel
          {...(wheelProps ?? { ...lastWheel.current, lit: null, pointer: null, leaving: true })}
          key={(wheelProps ?? lastWheel.current).wheelKey}
          ref={wheelRef}
        />
      )}

      {hold && !wheel && (
        // A finger holding a file: the ring fills until the wheel opens under it
        <svg
          key={hold.key}
          className={styles.hold}
          style={{ left: hold.x, top: hold.y, '--hold': `${HOLD_MS}ms` }}
          viewBox="0 0 48 48"
          aria-hidden
          data-testid="iris-hold"
        >
          <circle cx="24" cy="24" r="20" className={styles.holdTrack} />
          <circle cx="24" cy="24" r="20" className={styles.holdFill} pathLength="1" transform="rotate(-90 24 24)" />
        </svg>
      )}

      {image && ghostFiles.length > 0 && (
        // The drag image: the file under the pointer, the rest stacked behind, a count badge
        <div
          key={ghost ? 'drag' : gliding.key}
          className={styles.ghost}
          data-gliding={ghost ? undefined : true}
          style={{
            transform: `translate3d(${image.x}px, ${image.y}px, 0)`,
            ...(ghost ? null : { '--from-x': `${gliding.fromX}px`, '--from-y': `${gliding.fromY}px`, '--glide': `${GLIDE_MS}ms` }),
          }}
          aria-hidden
        >
          {ghostFiles
            .slice(0, 3)
            .reverse()
            .map((file, i, list) => (
              <span
                key={file.id}
                className={styles.ghostIcon}
                style={{ '--k': list.length - 1 - i }}
              >
                <Icon file={file} uid={`g-${file.id}`} />
              </span>
            ))}
          {ghostFiles.length > 1 && (
            <span className={styles.badge}>{ghostFiles.length}</span>
          )}
          <span className={styles.ghostName}>{ghostFiles[0].name}</span>
          {ghost?.mouse && !wheel && !tipsOn && (
            <span className={styles.keyHint}>
              Hold <kbd>{keymap.convert.label}</kbd> <kbd>{keymap.tools.label}</kbd> or{' '}
              <kbd>{keymap.actions.label}</kbd>
            </span>
          )}
        </div>
      )}

      {meta && metaFile && (
        <MetadataWindow
          file={metaFile}
          meta={meta}
          edited={metaEdited}
          onChange={setMeta}
          onCancel={closeMeta}
          onStrip={() => saveMeta(true)}
          onSave={() => saveMeta(false)}
          onCopyFrom={copyMetaFrom}
        />
      )}

      {(look || lookOut) && fileById(look ?? lookOut) && (
        <QuickLook
          key={look ?? lookOut}
          file={fileById(look ?? lookOut)}
          reduced={reduced}
          leaving={!look}
          iconOf={iconOf}
          onClose={closeLook}
          onGone={() => setLookOut(null)}
        />
      )}

      {panel && panelFiles.length > 0 && (
        <ToolPanel
          key={`${panel.type}-${panel.ids.join()}`}
          type={panel.type}
          sources={panelFiles}
          names={sorted.map(file => file.name)}
          reduced={reduced}
          onClose={closePanel}
          label={panel.label}
          onWrite={(op, entries, edit) => {
            setPanel(null);
            // A picture edit, or { item, options } naming the engine's own job
            const work = edit && (edit.item ? edit : { item: { id: 'edit' }, options: { edit } });
            write(op, panelFiles, entries, work);
          }}
          onShare={target => {
            setPanel(null);
            share(target, panelFiles);
          }}
          onMove={dest => {
            setPanel(null);
            moveFiles(dest, panelFiles);
          }}
        />
      )}

      {floats.map(float => {
        const file = fileById(float.fileId);
        if (!file) return null;
        const w = (compact ? 96 : 128) * u;
        return (
          // A pointer-only drag handle; its Close button is the keyboard path
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
          <div
            key={float.key}
            className={styles.float}
            style={{
              left: Math.max(0, Math.min(float.x, size.w - w)),
              top: Math.max(24 * u, Math.min(float.y, size.h - w)),
            }}
            onPointerDown={event => onFloatPointerDown(event, float)}
            onClick={event => event.stopPropagation()}
          >
            <button
              type="button"
              className={styles.floatClose}
              aria-label={`Close floating ${file.name}`}
              onClick={() =>
                setFloats(current => current.filter(f => f.key !== float.key))
              }
            >
              ×
            </button>
            <Thumb file={file} uid={`float-${float.key}`} className={styles.floatThumb} />
            <span className={styles.floatName}>{file.name}</span>
          </div>
        );
      })}

      {job && (
        <div className={styles.capsule} role="status">
          <span className={styles.capsuleText}>
            <strong>{job.op}</strong>
            <span>{job.name}</span>
          </span>
          <span className={styles.track}>
            <span
              className={styles.bar}
              data-running={job.running || undefined}
              style={{ '--job': `${JOB_MS}ms` }}
            />
          </span>
          {job.note && (
            <span className={styles.capsuleNote}>
              {job.note}
              <button type="button" onPointerDown={event => event.stopPropagation()} onClick={cancelJob}>
                Cancel
              </button>
            </span>
          )}
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status" data-info={toast.info || undefined}>
          <svg viewBox="0 0 20 20" className={styles.toastIcon} aria-hidden>
            <circle cx="10" cy="10" r="8.5" fill="currentColor" />
            {toast.info ? (
              <path
                d="M10 9v5M10 6.2v.1"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M6.2 10.3l2.5 2.5 5-5.3"
                fill="none"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
          <span className={styles.toastText}>{toast.text}</span>
          {(toast.outIds || toast.undo) && (
            <>
              {toast.outIds && (
                <button
                  type="button"
                  className={styles.toastButton}
                  aria-label="Show in Finder"
                  onClick={event => {
                    event.stopPropagation();
                    setSelected(toast.outIds);
                    screenRef.current
                      ?.querySelector(`[data-file="${toast.outIds[0]}"]`)
                      ?.focus();
                  }}
                >
                  Show
                </button>
              )}
              <button
                type="button"
                className={styles.toastButton}
                onClick={event => {
                  event.stopPropagation();
                  if (toast.undo) {
                    toast.undo();
                    setToast(null);
                    return;
                  }
                  const gone = new Set(toast.outIds);
                  setFiles(current => current.filter(file => !gone.has(file.id)));
                  setSelected(current => current.filter(id => !gone.has(id)));
                  setToast(null);
                }}
              >
                Undo
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TrafficLights() {
  return (
    <span className={styles.lights} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

// macOS 26's light wallpaper: pale lilac-blue with broad folds
function Wallpaper() {
  return (
    <svg
      className={styles.wallpaper}
      viewBox="0 0 160 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="iris-wall-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6e8f4" />
          <stop offset="0.55" stopColor="#d9dcf1" />
          <stop offset="1" stopColor="#c9cbe9" />
        </linearGradient>
        <linearGradient id="iris-wall-b" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#f3f2fb" />
          <stop offset="1" stopColor="#c3c6e6" />
        </linearGradient>
        <linearGradient id="iris-wall-c" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#b8bbe0" />
          <stop offset="1" stopColor="#e9e9f8" />
        </linearGradient>
      </defs>
      <rect width="160" height="100" fill="url(#iris-wall-a)" />
      <path
        d="M160 6C118 18 96 44 74 78 66 90 60 98 58 100H160Z"
        fill="url(#iris-wall-b)"
        opacity="0.85"
      />
      <path
        d="M160 40C134 50 116 66 104 100H160Z"
        fill="url(#iris-wall-c)"
        opacity="0.9"
      />
      <path d="M0 74C30 82 64 84 96 74 70 92 40 98 0 96Z" fill="#cfd1ee" opacity="0.7" />
      <path
        d="M160 6C118 18 96 44 74 78"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.7"
        strokeWidth="0.35"
      />
    </svg>
  );
}

const FIELDS = ['Title', 'Description', 'Artist', 'Copyright', 'Keywords', 'Date taken'];

// Iris's Metadata window (ToolWindows.swift): fields to edit, Remove location, every field
// in a disclosure, Remove everything, Strip All Metadata and Copy From…, Cancel and Save Copy
function MetadataWindow({
  file,
  meta,
  edited,
  onChange,
  onCancel,
  onStrip,
  onSave,
  onCopyFrom,
}) {
  const picture = file.kind === 'image';
  const editable = file.kind !== 'other';
  const fields = meta.fields ?? [['File', 'Size', formatSize(file.size)]];
  const set = patch => onChange(current => current && { ...current, ...patch });

  return (
    <Panel title="Metadata" subtitle={file.name} onClose={onCancel}>
      {editable && (
        <div className={styles.metaFields}>
          {FIELDS.filter(field => picture || field !== 'Date taken').map(field => (
            <label key={field} className={styles.metaRow}>
              <span>{field}</span>
              <input
                type="text"
                value={meta.values[field]}
                placeholder={field}
                spellCheck={false}
                onChange={event =>
                  set({ values: { ...meta.values, [field]: event.target.value } })
                }
              />
            </label>
          ))}
        </div>
      )}
      {picture && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={meta.removeLocation}
            onChange={event => set({ removeLocation: event.target.checked })}
          />
          <span className={styles.box} aria-hidden>
            <Symbol name="check" />
          </span>
          Remove location
        </label>
      )}
      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={meta.showAll}
        onClick={() => set({ showAll: !meta.showAll })}
      >
        <Symbol name="disclosure" className={styles.chevron} />
        All metadata ({fields.length} fields)
      </button>
      {meta.showAll && (
        <dl className={styles.allFields}>
          {fields.map(([group, tag, value]) => (
            <div key={`${group}-${tag}`}>
              <dt>
                {group} · {tag}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {picture && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={meta.removeAll}
            onChange={event => set({ removeAll: event.target.checked })}
          />
          <span className={styles.box} aria-hidden>
            <Symbol name="check" />
          </span>
          Remove everything (color profile and file attributes too)
        </label>
      )}
      <div className={styles.metaActions}>
        <button type="button" className={styles.glassButton} onClick={onStrip}>
          Strip All Metadata
        </button>
        <button type="button" className={styles.glassButton} onClick={onCopyFrom}>
          Copy From…
        </button>
      </div>
      <div className={styles.metaFooter}>
        <button type="button" className={styles.plainButton} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={!edited}
          onClick={onSave}
        >
          Save Copy
        </button>
      </div>
    </Panel>
  );
}

// A frosted tool window with its own traffic lights, like the Metadata window: it takes
// focus when it opens, Esc closes it, and Tab stays inside
function Panel({ title, subtitle, size, dark, onClose, children }) {
  const uid = useId();
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current;
    (
      root?.querySelector('input[type="text"], [data-autofocus]') ??
      root?.querySelector('button:not([disabled])')
    )?.focus({ preventScroll: true });
  }, []);

  const onKeyDown = event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...ref.current.querySelectorAll('input, button:not([disabled])')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={ref}
      className={styles.metaWindow}
      data-size={size}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${uid}-title`}
      onKeyDown={onKeyDown}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <span className={styles.lights} data-active>
        <button type="button" aria-label="Close" onClick={onClose} />
        <i />
        <i />
      </span>
      <div className={styles.metaBody} data-dark={dark || undefined}>
        <h2 id={`${uid}-title`} className={styles.metaTitle}>
          {title}
        </h2>
        {subtitle && <p className={styles.metaFile}>{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

const AUDIO_NAME = /\.(wav|mp3|m4a|aac|aiff?|flac|ogg|opus)$/i;
const LOOK_APP = { image: 'Preview', pdf: 'Preview', video: 'QuickTime Player', audio: 'QuickTime Player' };
// The memo's waveform: fixed bar heights, so the server and the browser draw the same picture
const WAVE = Array.from({ length: 56 }, (_, i) =>
  Math.round(18 + 62 * Math.abs(Math.sin(i * 0.61) * Math.cos(i * 0.23 + 1)))
);

// Quick Look, as Space or a double-click opens it in Finder: the file at full size in a
// window of its own, grown out of the file's icon and back into it. `leaving`: closed already, on its way back.
function QuickLook({ file, reduced, leaving, iconOf, onClose, onGone }) {
  const uid = useId();
  const ref = useRef(null);
  const kind = AUDIO_NAME.test(file.name) ? 'audio' : file.kind;
  const plays = kind === 'video' || kind === 'audio';
  const [playing, setPlaying] = useState(plays && !reduced);
  const app = LOOK_APP[kind];

  useEffect(() => {
    // Opened again before it had gone, too
    if (!leaving) ref.current?.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  }, [leaving]);

  const gone = useRef(onGone);
  gone.current = onGone;
  const icon = useRef(iconOf);
  icon.current = iconOf;
  useClientLayoutEffect(() => {
    if (reduced) return undefined;
    if (!leaving) return zoomFrom(ref.current, icon.current(file.id));
    ref.current.querySelectorAll('video, audio').forEach(clip => clip.pause());
    return zoomTo(ref.current, icon.current(file.id), () => gone.current());
  }, [leaving, reduced, file.id]);

  const onKeyDown = event => {
    event.stopPropagation();
    // Space closes it again, as in Finder, unless it is pressing a button
    if (event.key === 'Escape' || (event.key === ' ' && !event.target.closest('[data-play]'))) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...ref.current.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const link = file.url ?? file.src;
  const [text, setText] = useState(null);
  const readable = /\.(txt|md|csv|json|html)$/i.test(file.name);
  useEffect(() => {
    if (readable && file.blob) file.blob.slice(0, 20_000).text().then(setText);
  }, [file, readable]);

  let body;
  if (file.words) body = <pre className={styles.lookText}>{file.words}</pre>;
  else if (pictureOf(file)) body = <img className={styles.lookReal} src={link} alt={file.name} />;
  // The visitor's own or generated clips have no captions to offer
  /* eslint-disable jsx-a11y/media-has-caption */
  else if (link && kind === 'video') body = <video className={styles.lookReal} src={link} controls playsInline />;
  else if (link && kind === 'audio') body = <audio className={styles.lookReal} src={link} controls />;
  /* eslint-enable jsx-a11y/media-has-caption */
  else if (link && kind === 'pdf') body = <PdfPages file={file} />;
  else if (text !== null) body = <pre className={styles.lookText}>{text}</pre>;
  else if (kind === 'image' || kind === 'video')
    body = (
      <Thumb file={file} uid={`look-${file.id}`} className={styles.lookPicture}>
        {kind === 'video' && <span className={styles.lookShade} aria-hidden />}
      </Thumb>
    );
  else if (kind === 'audio')
    body = (
      <div className={styles.lookWave} aria-hidden>
        {WAVE.map((height, i) => (
          <i key={i} style={{ height: `${height}%` }} />
        ))}
      </div>
    );
  else if (kind === 'pdf')
    body = (
      <div className={styles.lookPage} aria-hidden>
        <b>{splitName(file.name)[0].replace(/^part(\d)/i, 'Part $1')}</b>
        {[92, 100, 96, 100, 64, 0, 100, 88, 97, 100, 72].map((width, i) => (
          <i key={i} style={{ width: `${width}%` }} />
        ))}
      </div>
    );
  else
    body = (
      <div className={styles.lookPlain}>
        <span className={styles.lookIcon}>
          <FileIcon name={file.name} uid={`look-${file.id}`} />
        </span>
        <span>{file.name}</span>
        <span className={styles.lookMeta}>{formatSize(file.size)}</span>
      </div>
    );

  return (
    <>
      {/* A click outside closes it; Esc and the close button are the keyboard's way out */}
      {!leaving && (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          className={styles.lookScrim}
          aria-hidden
          onClick={event => {
            event.stopPropagation();
            onClose();
          }}
          onPointerDown={event => event.stopPropagation()}
        />
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={ref}
        className={styles.look}
        data-kind={kind}
        data-leaving={leaving || undefined}
        aria-hidden={leaving || undefined}
        inert={leaving ? '' : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        onKeyDown={onKeyDown}
        onClick={event => event.stopPropagation()}
        onPointerDown={event => event.stopPropagation()}
        onDoubleClick={event => event.stopPropagation()}
      >
        <div className={styles.lookBar}>
          <button
            type="button"
            className={styles.lookClose}
            aria-label="Close"
            data-autofocus
            onClick={onClose}
          >
            <svg viewBox="0 0 12 12" aria-hidden focusable="false">
              <path d="M3 3l6 6M9 3l-6 6" />
            </svg>
          </button>
          <h2 id={`${uid}-title`} className={styles.lookTitle}>
            {file.name}
          </h2>
          {link ? (
            <a className={styles.lookDownload} href={link} download={file.name}>
              Download
            </a>
          ) : (
            <span className={styles.lookApp}>{file.preview ? 'Preview only' : app && `Open with ${app}`}</span>
          )}
        </div>
        <div className={styles.lookBody}>{body}</div>
        {plays && !link && (
          <div className={styles.lookControls} data-playing={playing || undefined}>
            <button
              type="button"
              data-play
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => setPlaying(value => !value)}
            >
              <svg viewBox="0 0 12 12" aria-hidden focusable="false">
                {playing ? <path d="M3 2h2v8H3zM7 2h2v8H7z" /> : <path d="M3 1.5l7 4.5-7 4.5z" />}
              </svg>
            </button>
            <span className={styles.lookTrack} aria-hidden>
              <i />
            </span>
            <span className={styles.lookMeta}>{kind === 'video' ? '0:42' : '1:18'}</span>
          </div>
        )}
      </div>
    </>
  );
}

// A PDF's pages on white sheets, drawn here: the browser's own PDF viewer would bring its toolbar and sidebar along
const LOOK_PAGES = 10;
function PdfPages({ file }) {
  const [sheets, setSheets] = useState([]); // picture addresses, page by page
  const [failed, setFailed] = useState(false);
  const source = useRef(file);
  useEffect(() => {
    let live = true;
    const made = [];
    const onPage = blob => {
      if (!live) return;
      made.push(URL.createObjectURL(blob));
      setSheets([...made]);
    };
    withBytes([source.current])
      .then(async ([real]) => (await import('./engines/pdf')).drawPages(real, LOOK_PAGES, onPage, () => live))
      .catch(() => live && !made.length && setFailed(true));
    return () => {
      live = false;
      made.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);
  if (failed) return <p className={styles.lookPlain}>This PDF can’t be shown here</p>;
  return (
    // Scrolls, so the keyboard has to reach it
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={styles.lookPages} role="group" aria-label={`Pages of ${file.name}`} aria-busy={!sheets.length} tabIndex={0}>
      {sheets.length ? (
        sheets.map((url, i) => <img key={url} className={styles.lookSheet} src={url} alt={`Page ${i + 1}`} />)
      ) : (
        <span className={styles.lookSheet} data-blank />
      )}
    </div>
  );
}

// A file's picture at any size: a landscape preview for pictures and clips, the Finder icon
// for anything else. `as="button"` makes it clickable.
function Thumb({ file, uid, as: Tag = 'div', className, children, ...rest }) {
  const picture = file.kind === 'image' || file.kind === 'video';
  return (
    <Tag
      {...(Tag === 'button' ? { type: 'button' } : {})}
      className={`${styles.thumb} ${className ?? ''}`}
      data-plain={picture ? undefined : true}
      {...rest}
    >
      <Icon file={file} uid={uid} />
      {children}
    </Tag>
  );
}

function Glyph({ d, className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PLAIN = { kind: 'tool', suffix: '' };
const PEN = ['#ff3b30', '#ffcc00', '#0a84ff', '#30d158'];
const ASPECTS = [
  ['Free', null],
  ['1:1', 1],
  ['4:3', 4 / 3],
  ['16:9', 16 / 9],
];
const SPEEDS = [0.5, 1.5, 2, 4];
const FRAME_COUNTS = [3, 4, 6];
const DEVICES = [
  [
    'iPhone',
    'M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2',
  ],
  [
    'iPad',
    'M5.5 3h13A1.5 1.5 0 0 1 20 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3zM11 18h2',
  ],
  ['MacBook Air', 'M5 5.5h14v10H5zM2.5 18.5h19'],
];
const SHARE_TO = [
  ['Messages', 'M4 5.5h16v10H10l-4 3.5v-3.5H4z', '#30d158'],
  ['Mail', 'M3.5 6h17v12h-17zM3.5 6.5l8.5 6.5 8.5-6.5', '#0a84ff'],
  ['Notes', 'M6 3.5h12v17H6zM9 8h6M9 11.5h6M9 15h4', '#f5b800'],
  ['Copy', 'M8.5 8.5h11v12h-11zM15.5 8.5v-5h-11v12h4', '#8e8e93'],
];
const PLACES = [
  ['Desktop', 'desktop'],
  ['Documents', 'doc'],
  ['Downloads', 'download'],
];
const TITLES = {
  bleep: 'Bleep',
  volume: 'Volume',
  channels: 'Channels',
  annotate: 'Annotate',
  redact: 'Redact',
  crop: 'Crop',
  adjust: 'Adjust',
  qr: 'QR Code',
  'alt-text': 'Alt Text',
  summarize: 'Summary',
  trim: 'Trim',
  'split-video': 'Split',
  speed: 'Speed',
  frames: 'Frames',
  subtitles: 'Subtitles',
  organize: 'Organize Pages',
  'split-pdf': 'Split PDF',
  airdrop: 'AirDrop',
  share: 'Share',
  move: 'Move To',
  terminal: 'zsh — Demo',
};

const range = n => Array.from({ length: n }, (_, i) => i);
const timecode = seconds => {
  const t = Math.round(seconds);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// The crop rectangle for an aspect, in percent of a 3:2 preview
function cropRect(aspect) {
  if (!aspect) return { left: 8, top: 8, width: 84, height: 84 };
  let height = 86;
  let width = (height * aspect) / 1.5;
  if (width > 90) {
    width = 90;
    height = (width * 1.5) / aspect;
  }
  return { left: (100 - width) / 2, top: (100 - height) / 2, width, height };
}

// Short, neutral stand-ins for what the app's on-device models write about the samples
const INITIAL = {
  annotate: { color: PEN[0], marks: [] },
  redact: { boxes: [] },
  crop: { aspect: 'Free' },
  adjust: { brightness: 100, contrast: 100 },
  bleep: { from: 30, to: 50 },
  volume: { gain: 100 },
  channels: { channels: 'Mono' },
  trim: { start: 0, end: 100 },
  'split-video': { at: 50 },
  speed: { speed: 2 },
  frames: { count: 4 },
  airdrop: { to: null, sent: false },
  terminal: { input: '' },
};

// The demo's stand-ins for Iris's editor windows, sheets and Terminal: one small window per
// tool, each ending in Save Copy (through the job capsule), a sheet action, or Done
function ToolPanel({ type, label, sources, names, reduced, onClose, onWrite, onShare, onMove }) {
  const file = sources[0];
  const [v, setV] = useState(() => ({ ...INITIAL[type] }));
  // A patch, or a function of the current state for clicks that come fast
  const set = patch =>
    setV(current => ({
      ...current,
      ...(typeof patch === 'function' ? patch(current) : patch),
    }));
  const termRef = useRef(null);
  const listing = names.join('   ');
  const lines = v.lines ?? ['you@Mac Demo % ls', listing];
  const [counts, setCounts] = useState(null); // pages in each selected PDF
  useEffect(() => {
    if (type !== 'organize' && type !== 'split-pdf') return;
    withBytes(sources)
      .then(async real => {
        const { countPages } = await import('./engines/pdf');
        return Promise.all(real.map(source => countPages(source.blob)));
      })
      .then(setCounts, () => setCounts([]));
    // The panel is keyed by its files, so they never change under it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  const pages = counts?.[0] ?? 0;
  const order = v.order ?? range(pages);
  const cuts = v.cuts ?? range(Math.max(0, pages - 1));

  // AirDrop: a short wait, then Sent
  useEffect(() => {
    if (type !== 'airdrop' || !v.to || v.sent) return;
    const id = setTimeout(
      () => setV(current => ({ ...current, sent: true })),
      reduced ? 300 : 1200
    );
    return () => clearTimeout(id);
  }, [type, v.to, v.sent, reduced]);

  useEffect(() => {
    const el = termRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [v.lines]);

  // Writes [{ name, source, ratio }] through the job capsule, never over an existing name
  const save = (op, entries, edit) => {
    const unique = outputNames(
      PLAIN,
      entries.map(entry => entry.name),
      names
    );
    onWrite(
      op,
      entries.map((entry, i) => ({ ...entry, name: unique[i] })),
      edit
    );
  };
  // One or more outputs for every selected file
  const each = make =>
    sources.flatMap(source => {
      const [b, e] = splitName(source.name);
      return make(b, e, source).map(entry => ({ source, ...entry }));
    });

  const footer = (label, onSave, disabled = false) => (
    <div className={styles.metaFooter}>
      <button type="button" className={styles.plainButton} onClick={onClose}>
        Cancel
      </button>
      <button
        type="button"
        className={styles.primaryButton}
        disabled={disabled}
        onClick={onSave}
      >
        {label}
      </button>
    </div>
  );
  const doneFooter = (
    <div className={styles.metaFooter}>
      <button type="button" className={styles.primaryButton} onClick={onClose}>
        Done
      </button>
    </div>
  );
  const chips = (list, value, onPick, format = x => x) => (
    <div className={styles.chips}>
      {list.map(option => (
        <button
          key={option}
          type="button"
          className={styles.chip}
          aria-pressed={option === value}
          onClick={() => onPick(option)}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
  // Where a click landed on the preview, in percent; from the keyboard, near the middle
  const spot = (event, n) => {
    const r = event.currentTarget.getBoundingClientRect();
    if (event.detail === 0 || !r.width) return { x: 50 + ((n % 3) - 1) * 18, y: 50 };
    return {
      x: ((event.clientX - r.left) / r.width) * 100,
      y: ((event.clientY - r.top) / r.height) * 100,
    };
  };
  const at = p => ({ left: `${p.x}%`, top: `${p.y}%` });
  const copyText = text => {
    writeClipboard(text);
    set({ copied: true });
  };
  const textResult = text => (
    <>
      <p className={styles.textResult}>{text}</p>
      <div className={styles.metaActions}>
        <button
          type="button"
          className={styles.glassButton}
          onClick={() => copyText(text)}
        >
          {v.copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {doneFooter}
    </>
  );
  // A clip's timeline: a strip of frames with the kept part outlined
  const timeline = children => (
    <div className={styles.timeline}>
      {range(6).map(i => (
        <Thumb
          key={i}
          file={file}
          uid={`tl-${i}`}
          className={styles.timelineFrame}
          style={{ filter: `hue-rotate(${i * 6}deg)` }}
        />
      ))}
      {children}
    </div>
  );
  const slider = (labelText, value, onChange, shown, min = 0, max = 100) => (
    <label className={styles.toolRow}>
      <span>{labelText}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
      />
      <output>{shown}</output>
    </label>
  );

  const timed = file.kind === 'video' || file.kind === 'audio';
  const [length, setLength] = useState(0); // seconds, read from the file itself
  const [still, setStill] = useState(null); // a video's middle frame, to draw on
  useEffect(() => {
    const link = file.url ?? file.src;
    if (!timed || !link) return;
    const media = document.createElement(file.kind);
    media.muted = true;
    media.preload = 'auto';
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration)) setLength(media.duration);
      if (file.kind === 'video') media.currentTime = media.duration / 2 || 0;
    };
    media.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = media.videoWidth;
      canvas.height = media.videoHeight;
      canvas.getContext('2d').drawImage(media, 0, 0);
      setStill(canvas.toDataURL('image/jpeg', 0.85));
    };
    media.src = link;
    return () => {
      media.onloadedmetadata = media.onseeked = null;
      media.removeAttribute('src');
    };
  }, [file, timed]);
  const url =
    file.kind === 'video' ? still : file.kind === 'image' && sources.every(source => source.blob || source.src) ? pictureOf(file) : null;
  // The same editors save a video through the converter
  const film = file.kind === 'video';
  const [found, setFound] = useState(undefined);
  useEffect(() => {
    if (type !== 'qr' || !url) return;
    bytesOf(file)
      .then(async blob => (await import('./engines/image')).readQr({ name: file.name, blob }))
      .then(setFound, () => setFound(null));
  }, [type, url, file]);
  // Keeps the output's own extension when the browser can write it
  const edited = (op, suffix, edit) =>
    save(
      op,
      each((b, e) => [{ name: `${b} ${suffix}.${/^(png|jpe?g|webp)$/i.test(e) ? e : 'png'}` }]),
      edit
    );
  const drawBar = (hint, count, undo) => (
    <div className={styles.toolBar}>
      <span className={styles.hint}>{hint}</span>
      <button type="button" className={styles.plainButton} disabled={!count} onClick={undo}>
        Undo
      </button>
    </div>
  );

  let body;
  let size;
  // The editors on a real picture; video and the rest keep the stand-ins below
  const real = url && ['annotate', 'redact', 'crop', 'adjust', 'qr'].includes(type);
  if (real && type === 'redact')
    body = (
      <>
        <DrawSurface url={url} mode="box" boxes={v.boxes} label="Drag over a part to cover it" onBox={box => set(c => ({ boxes: [...c.boxes, box] }))} />
        {drawBar('Drag over anything to black it out', v.boxes.length, () => set({ boxes: v.boxes.slice(0, -1) }))}
        {footer(
          'Save Copy',
          () =>
            film
              ? save('Redact', each((b, e) => [{ name: `${b} redacted.${e}` }]), { item: { id: 'v-redact' }, options: { boxes: v.boxes } })
              : edited('Redact', 'redacted', { redact: v.boxes }),
          !v.boxes.length
        )}
      </>
    );
  else if (real && type === 'annotate')
    body = (
      <>
        <DrawSurface url={url} mode="pen" color={v.color} strokes={v.marks} label="Draw on the picture" onStroke={stroke => set(c => ({ marks: [...c.marks, stroke] }))} />
        <div className={styles.chips}>
          {PEN.map(color => (
            <button key={color} type="button" className={styles.swatch} style={{ '--c': color }} aria-label={`Pen color ${color}`} aria-pressed={color === v.color} onClick={() => set({ color })} />
          ))}
        </div>
        {drawBar('Draw on the picture', v.marks.length, () => set({ marks: v.marks.slice(0, -1) }))}
        {footer('Save Copy', () => edited('Annotate', 'annotated', { strokes: v.marks }), !v.marks.length)}
      </>
    );
  else if (real && type === 'crop')
    body = (
      <>
        <DrawSurface url={url} mode="crop" boxes={v.box ? [v.box] : []} label="Drag over the part to keep" onBox={box => set({ box })} />
        {drawBar('Drag over the part to keep', v.box ? 1 : 0, () => set({ box: null }))}
        {footer(
          'Save Copy',
          () =>
            film
              ? save('Crop', each((b, e) => [{ name: `${b} cropped.${e}` }]), { item: { id: 'v-crop' }, options: { box: v.box } })
              : edited('Crop', 'cropped', { crop: v.box }),
          !v.box
        )}
      </>
    );
  else if (real && type === 'adjust') {
    const slide = (name, key) => slider(name, v[key] ?? 100, value => set({ [key]: value }), `${(v[key] ?? 100) - 100}`, 50, 150);
    const changed = ['brightness', 'contrast', 'saturation'].some(key => (v[key] ?? 100) !== 100);
    const level = key => (v[key] ?? 100) / 100;
    body = (
      <>
        <Thumb file={file} uid="adjust" className={styles.preview} style={{ filter: `brightness(${level('brightness')}) contrast(${level('contrast')}) saturate(${level('saturation')})` }} />
        {slide('Brightness', 'brightness')}
        {slide('Contrast', 'contrast')}
        {slide('Saturation', 'saturation')}
        {footer('Save Copy', () => edited('Adjust', 'adjusted', { adjust: { brightness: level('brightness'), contrast: level('contrast'), saturation: level('saturation') } }), !changed)}
      </>
    );
  } else if (real && type === 'qr')
    body =
      found === undefined ? (
        <p className={styles.hint}>Looking for a QR code…</p>
      ) : found === null ? (
        <>
          <p className={styles.hint}>No QR code found in {file.name}. Add a picture of one with “Add your files”.</p>
          {doneFooter}
        </>
      ) : (
        textResult(found)
      );
  else if (type === 'bleep') {
    const at = share => (share / 100) * length;
    body = (
      <>
        {slider('From', v.from, from => set({ from: Math.min(from, v.to - 2) }), timecode(at(v.from)))}
        {slider('To', v.to, to => set({ to: Math.max(to, v.from + 2) }), timecode(at(v.to)))}
        <p className={styles.hint}>A tone covers the sound between these two points</p>
        {footer(
          'Save Copy',
          () =>
            save('Bleep', each((b, e) => [{ name: `${b} bleeped.${e}` }]), {
              item: { id: 'bleep' },
              options: { from: at(v.from), to: at(v.to), duration: length },
            }),
          !length
        )}
      </>
    );
  } else if (type === 'volume')
    body = (
      <>
        {slider('Volume', v.gain, gain => set({ gain }), `${v.gain}%`, 10, 300)}
        {footer(
          'Save Copy',
          () => save('Volume', each((b, e) => [{ name: `${b} volume.${e}` }]), { item: { id: 'volume' }, options: { gain: v.gain / 100 } }),
          v.gain === 100
        )}
      </>
    );
  else if (type === 'channels')
    body = (
      <>
        {chips(['Mono', 'Stereo'], v.channels, channels => set({ channels }))}
        {footer('Save Copy', () =>
          save('Channels', each((b, e) => [{ name: `${b} ${v.channels.toLowerCase()}.${e}` }]), {
            item: { id: 'channels' },
            options: { channels: v.channels === 'Mono' ? 1 : 2 },
          })
        )}
      </>
    );
  else if (type === 'mac-only')
    body = (
      <>
        <p className={styles.textResult}>
          {label} is in the Mac app only: it needs macOS itself, Apple’s on-device models, or a format browsers can’t write. Nothing was made here.
        </p>
        {doneFooter}
      </>
    );
  else switch (type) {
    case 'annotate':
      body = (
        <>
          <Thumb
            as="button"
            file={file}
            uid="annotate"
            className={styles.preview}
            data-click
            aria-label="Add a mark"
            onClick={event => {
              const p = spot(event, v.marks.length);
              set(c => ({ marks: [...c.marks, { ...p, color: c.color }] }));
            }}
          >
            {v.marks.map((mark, i) => (
              <span
                key={i}
                className={styles.mark}
                style={{ ...at(mark), '--c': mark.color }}
              />
            ))}
          </Thumb>
          <div className={styles.toolBar}>
            <div className={styles.chips}>
              {PEN.map(color => (
                <button
                  key={color}
                  type="button"
                  className={styles.swatch}
                  style={{ '--c': color }}
                  aria-label={`Pen color ${color}`}
                  aria-pressed={color === v.color}
                  onClick={() => set({ color })}
                />
              ))}
            </div>
            <span className={styles.hint}>Click the picture to add a mark</span>
            <button
              type="button"
              className={styles.plainButton}
              disabled={!v.marks.length}
              onClick={() => set({ marks: v.marks.slice(0, -1) })}
            >
              Undo
            </button>
          </div>
          {footer(
            'Save Copy',
            () =>
              save(
                'Annotate',
                each((b, e) => [{ name: `${b} annotated.${e}` }])
              ),
            !v.marks.length
          )}
        </>
      );
      break;
    case 'redact':
      body = (
        <>
          <Thumb
            as="button"
            file={file}
            uid="redact"
            className={styles.preview}
            data-click
            aria-label="Cover a part of the picture"
            onClick={event => {
              const p = spot(event, v.boxes.length);
              set(c => ({ boxes: [...c.boxes, p] }));
            }}
          >
            {v.boxes.map((box, i) => (
              <span key={i} className={styles.redactBox} style={at(box)} />
            ))}
          </Thumb>
          <div className={styles.toolBar}>
            <span className={styles.hint}>Click to cover a part with a black box</span>
            <button
              type="button"
              className={styles.plainButton}
              disabled={!v.boxes.length}
              onClick={() => set({ boxes: v.boxes.slice(0, -1) })}
            >
              Undo
            </button>
          </div>
          {footer(
            'Save Copy',
            () =>
              save(
                'Redact',
                each((b, e) => [{ name: `${b} redacted.${e}` }])
              ),
            !v.boxes.length
          )}
        </>
      );
      break;
    case 'crop': {
      const rect = cropRect(ASPECTS.find(([name]) => name === v.aspect)[1]);
      body = (
        <>
          <Thumb file={file} uid="crop" className={styles.preview}>
            <span
              className={styles.cropRect}
              style={{
                left: `${rect.left}%`,
                top: `${rect.top}%`,
                width: `${rect.width}%`,
                height: `${rect.height}%`,
              }}
            />
          </Thumb>
          {chips(
            ASPECTS.map(([name]) => name),
            v.aspect,
            aspect => set({ aspect })
          )}
          {footer('Save Copy', () =>
            save(
              'Crop',
              each((b, e) => [
                { name: `${b} cropped.${e}`, ratio: (rect.width * rect.height) / 10000 },
              ])
            )
          )}
        </>
      );
      break;
    }
    case 'adjust': {
      const changed = v.brightness !== 100 || v.contrast !== 100;
      body = (
        <>
          <Thumb
            file={file}
            uid="adjust"
            className={styles.preview}
            style={{
              filter: `brightness(${v.brightness}%) contrast(${v.contrast}%)`,
            }}
          />
          {slider(
            'Brightness',
            v.brightness,
            brightness => set({ brightness }),
            `${v.brightness - 100 > 0 ? '+' : ''}${v.brightness - 100}`,
            50,
            150
          )}
          {slider(
            'Contrast',
            v.contrast,
            contrast => set({ contrast }),
            `${v.contrast - 100 > 0 ? '+' : ''}${v.contrast - 100}`,
            50,
            150
          )}
          {footer(
            'Save Copy',
            () =>
              save(
                'Adjust',
                each((b, e) => [{ name: `${b} adjusted.${e}` }])
              ),
            !changed
          )}
        </>
      );
      break;
    }
    case 'qr':
      body = <p className={styles.hint}>This browser can’t open {file.name} to look for a QR code. The Mac app can.</p>;
      break;
    case 'trim': {
      const changed = v.start > 0 || v.end < 100;
      body = (
        <>
          {timeline(
            <span
              className={styles.timelineSel}
              style={{ left: `${v.start}%`, width: `${v.end - v.start}%` }}
            />
          )}
          {slider(
            'Start',
            v.start,
            start => set({ start: Math.min(start, v.end - 5) }),
            timecode((v.start / 100) * length)
          )}
          {slider(
            'End',
            v.end,
            end => set({ end: Math.max(end, v.start + 5) }),
            timecode((v.end / 100) * length)
          )}
          {footer(
            'Save Copy',
            () =>
              save('Trim', [{ name: `${splitName(file.name)[0]} trimmed.${splitName(file.name)[1]}`, source: file }], {
                item: { id: 'trim' },
                options: { start: (v.start / 100) * length, end: (v.end / 100) * length },
              }),
            !changed || !length
          )}
        </>
      );
      break;
    }
    case 'split-video': {
      const [b, e] = splitName(file.name);
      body = (
        <>
          {timeline(<span className={styles.timelineCut} style={{ left: `${v.at}%` }} />)}
          {slider(
            'Split at',
            v.at,
            next => set({ at: next }),
            timecode((v.at / 100) * length),
            5,
            95
          )}
          {footer(
            'Split',
            () =>
              save(
                'Split',
                [
                  { name: `${b} part 1.${e}`, source: file },
                  { name: `${b} part 2.${e}`, source: file },
                ],
                { item: { id: 'split-video' }, options: { at: (v.at / 100) * length } }
              ),
            !length
          )}
        </>
      );
      break;
    }
    case 'speed': {
      const [b, e] = splitName(file.name);
      body = (
        <>
          <Thumb file={file} uid="speed" className={styles.preview} />
          {chips(
            SPEEDS,
            v.speed,
            speed => set({ speed }),
            speed => `${speed}×`
          )}
          <p className={styles.hint}>
            {timecode(length)} → {timecode(length / v.speed)}
          </p>
          {footer('Save Copy', () =>
            save('Speed', [{ name: `${b} ${v.speed}x.${e}`, source: file }], { item: { id: 'speed' }, options: { speed: v.speed } })
          )}
        </>
      );
      break;
    }
    case 'frames':
      body = (
        <>
          <div className={styles.filmstrip}>
            {range(v.count).map(i => (
              <figure key={i}>
                <Thumb
                  file={file}
                  uid={`frame-${i}`}
                  className={styles.frameThumb}
                  style={{ filter: `hue-rotate(${i * 8}deg)` }}
                />
                <figcaption>{timecode(((i + 0.5) / v.count) * length)}</figcaption>
              </figure>
            ))}
          </div>
          {chips(
            FRAME_COUNTS,
            v.count,
            count => set({ count }),
            n => `${n} frames`
          )}
          {footer(
            'Save Frames',
            () =>
              save(
                'Frames',
                range(v.count).map(i => ({ name: `${splitName(file.name)[0]} frame ${i + 1}.png`, source: file })),
                { item: { id: 'frames' }, options: { count: v.count, duration: length } }
              ),
            !length
          )}
        </>
      );
      break;
    case 'subtitles':
      body = (
        <>
          <p className={styles.hint}>Saves the subtitle track inside the video, if it has one.</p>
          {footer('Save Subtitles', () =>
            save('Subtitles', each(b => [{ name: `${b}.srt` }]), { item: { id: 'subtitles' }, options: {} })
          )}
        </>
      );
      break;
    case 'organize': {
      const changed = order.some((page, i) => page !== i);
      body = (
        <>
          <div className={styles.pages}>
            {order.map((page, i) => (
              <button
                key={page}
                type="button"
                className={styles.page}
                aria-pressed={v.picked === i}
                aria-label={`Page ${page + 1}, position ${i + 1}`}
                onClick={() => {
                  if (v.picked == null) return set({ picked: i });
                  const next = [...order];
                  [next[i], next[v.picked]] = [next[v.picked], next[i]];
                  set({ order: next, picked: null });
                }}
              >
                {page + 1}
              </button>
            ))}
          </div>
          <div className={styles.toolBar}>
            <span className={styles.hint}>Click a page, then another, to swap them</span>
            <button
              type="button"
              className={styles.glassButton}
              onClick={() => set({ order: [...order].reverse(), picked: null })}
            >
              Reverse
            </button>
          </div>
          {footer(
            'Save Copy',
            () =>
              save('Organize', [{ name: `${splitName(file.name)[0]} organized.pdf`, source: file }], {
                item: { id: 'organize' },
                options: { order },
              }),
            !changed
          )}
        </>
      );
      break;
    }
    case 'split-pdf': {
      const groups = (n, cut) => {
        const out = [];
        let start = 1;
        for (let i = 0; i < n; i++) {
          if (i === n - 1 || cut.includes(i)) {
            out.push([start, i + 1]);
            start = i + 2;
          }
        }
        return out;
      };
      body = (
        <>
          {sources.length === 1 ? (
            <div className={styles.pages}>
              {range(pages).map(i => (
                <span key={i} className={styles.pageGroup}>
                  <span className={styles.page}>{i + 1}</span>
                  {i < pages - 1 && (
                    <button
                      type="button"
                      className={styles.cut}
                      aria-label={`Split after page ${i + 1}`}
                      aria-pressed={cuts.includes(i)}
                      onClick={() =>
                        set({
                          cuts: cuts.includes(i)
                            ? cuts.filter(c => c !== i)
                            : [...cuts, i],
                        })
                      }
                    >
                      <Symbol name="scissors" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          ) : (
            <p className={styles.hint}>Each PDF is split into single pages.</p>
          )}
          {sources.length === 1 && (
            <p className={styles.hint}>
              Click the scissors between pages to choose the cuts
            </p>
          )}
          {footer(
            'Split',
            () => {
              const per = counts.map(n => groups(n, sources.length === 1 ? cuts : range(n - 1)));
              save(
                'Split',
                sources.flatMap((source, i) =>
                  per[i].map(([a, z]) => ({ name: `${splitName(source.name)[0]} p${a}${a === z ? '' : `-${z}`}.pdf`, source }))
                ),
                { item: { id: 'split-pdf' }, options: { groups: per } }
              );
            },
            !counts?.length || (sources.length === 1 && !cuts.length)
          )}
        </>
      );
      break;
    }
    case 'airdrop':
      size = 'small';
      body = (
        <>
          <div className={styles.devices}>
            {DEVICES.map(([name, d]) => {
              const chosen = v.to === name;
              return (
                <button
                  key={name}
                  type="button"
                  className={styles.device}
                  disabled={Boolean(v.to) && !chosen}
                  aria-pressed={chosen}
                  onClick={() => !v.to && set({ to: name })}
                >
                  <span
                    className={styles.deviceIcon}
                    data-state={chosen ? (v.sent ? 'sent' : 'sending') : undefined}
                  >
                    <Glyph d={d} />
                  </span>
                  <span>{name}</span>
                  <small aria-live="polite">
                    {chosen ? (v.sent ? 'Sent' : 'Waiting…') : ' '}
                  </small>
                </button>
              );
            })}
          </div>
          {v.sent ? (
            doneFooter
          ) : (
            <div className={styles.metaFooter}>
              <button type="button" className={styles.plainButton} onClick={onClose}>
                Cancel
              </button>
            </div>
          )}
        </>
      );
      break;
    case 'share':
      size = 'small';
      body = (
        <>
          <div className={styles.devices}>
            {SHARE_TO.map(([name, d, color]) => (
              <button
                key={name}
                type="button"
                className={styles.device}
                onClick={() => onShare(name)}
              >
                <span className={styles.appIcon} style={{ '--c': color }}>
                  <Glyph d={d} />
                </span>
                <span>{name}</span>
              </button>
            ))}
          </div>
          <div className={styles.metaFooter}>
            <button type="button" className={styles.plainButton} onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      );
      break;
    case 'move':
      size = 'small';
      body = (
        <>
          <div className={styles.placeList}>
            {PLACES.map(([name, icon]) => (
              <button
                key={name}
                type="button"
                className={styles.placeRow}
                onClick={() => onMove(name)}
              >
                <Symbol name={icon} className={styles.placeIcon} />
                {name}
              </button>
            ))}
          </div>
          <div className={styles.metaFooter}>
            <button type="button" className={styles.plainButton} onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      );
      break;
    case 'terminal': {
      const runCommand = event => {
        event.preventDefault();
        const command = v.input.trim();
        const [word, ...rest] = command.split(/\s+/);
        if (word === 'exit') return onClose();
        if (word === 'clear') return set({ lines: [], input: '' });
        const out = {
          '': null,
          ls: listing,
          pwd: '/Users/you/Demo',
          whoami: 'you',
          echo: rest.join(' '),
        };
        const reply = Object.hasOwn(out, word) ? out[word] : `zsh: command not found: ${word}`;
        set({
          lines: [
            ...lines,
            `you@Mac Demo % ${command}`,
            ...(reply == null ? [] : [reply]),
          ],
          input: '',
        });
      };
      body = (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          ref={termRef}
          className={styles.terminal}
          onClick={() => termRef.current?.querySelector('input')?.focus()}
        >
          {lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
          <form className={styles.prompt} onSubmit={runCommand}>
            <span>you@Mac Demo %</span>
            <input
              type="text"
              aria-label="Terminal command"
              value={v.input}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              onChange={event => set({ input: event.target.value })}
            />
          </form>
        </div>
      );
      return (
        <Panel title={TITLES[type]} size="terminal" dark onClose={onClose}>
          {body}
        </Panel>
      );
    }
    default:
      return null;
  }

  const subtitle =
    sources.length > 1 ? `${file.name} and ${sources.length - 1} more` : file.name;
  return (
    <Panel title={TITLES[type] ?? label} subtitle={subtitle} size={size} onClose={onClose}>
      {body}
    </Panel>
  );
}
