import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { FileIcon, IrisGlyph, Symbol } from './iris-icons';
import { IrisWheel, wheelDiameter } from './iris-wheel';
import {
  DESIGN,
  INNER,
  KINDS,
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
import styles from './iris-desktop.module.css';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The recording's Demo folder
export const SAMPLES = [
  { id: 'aurora', name: 'aurora.png', size: 415_000 },
  { id: 'lisbon', name: 'lisbon-trip.jpg', size: 204_000 },
  { id: 'part1', name: 'part1.pdf', size: 88_000 },
  { id: 'part2', name: 'part2.pdf', size: 96_000 },
  { id: 'sunset', name: 'sunset.mp4', size: 3_100_000 },
  { id: 'memo', name: 'voice-memo.wav', size: 1_900_000 },
];

// The screen is this many points tall (a 13-inch Mac shows about 800; fewer here keeps the
// text readable in the laptop frame), and a phone's screen shows a closer crop
const SCREEN_PT = 600;
const COMPACT_PT = 340;
// A touch drag opens the wheel after this far; a mouse drag opens it on a modifier key, or
// after the pointer rests this long
const OPEN_AFTER = 26;
const REST_MS = 520;
// Letting go of the wheel's key closes it after this grace, unless the pointer is over it
const GRACE_MS = 180;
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
const keyKind = key => KINDS.find(kind => kind.key === key)?.id;

// What the Metadata window shows for a sample: editable fields for images, then every
// field the file carries. Illustrative values for the demo's own sample files.
function sampleMetadata(name) {
  const isImage = fileKind(name) === 'image';
  const photo = /lisbon/i.test(name);
  const fields = [
    ['File', 'Size', '—'],
    ['File', 'Created', '2026-08-14 18:32'],
    ...(isImage
      ? [
          ['Image', 'Color profile', photo ? 'Display P3' : 'sRGB IEC61966-2.1'],
          ['Image', 'Pixel width', photo ? '4032' : '1600'],
          ['Image', 'Pixel height', photo ? '3024' : '1000'],
        ]
      : []),
    ...(photo
      ? [
          ['EXIF', 'Date taken', '2026:08:14 18:32:10'],
          ['TIFF', 'Make', 'Apple'],
          ['TIFF', 'Model', 'iPhone'],
          ['EXIF', 'ISO', '50'],
          ['EXIF', 'Exposure', '1/1250 s'],
          ['GPS', 'Latitude', '38.71° N'],
          ['GPS', 'Longitude', '9.14° W'],
        ]
      : []),
  ];
  return { isImage, dateTaken: photo ? '2026:08:14 18:32:10' : '', fields };
}

function useClock() {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!now) return '';
  return now.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * A Mac screen with a Finder window of sample files and Iris in the menu bar. Drag a file
 * and hold ⇧, ⌘ or ⌃: that wheel opens under the pointer; switch keys to switch wheels, and
 * let go on a petal to run it. Without a key, a resting mouse or a touch drag opens the
 * wheel picked above the screen. A click, a tap or Enter opens it over the window instead.
 * Nothing is read or converted: outputs are names only.
 */
export function IrisDesktop({ wheelKind, onWheelKind, reduced, onFirstUse }) {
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
  const [wheel, setWheel] = useState(null); // { ids, x, y, mode, via, page }
  const [pointer, setPointer] = useState(null); // screen px
  const [focused, setFocused] = useState(null);
  const [job, setJob] = useState(null); // { op, name, running }
  const [toast, setToast] = useState(null); // { text, outIds, info, id }
  const [meta, setMeta] = useState(null); // { fileId, values, removeLocation, removeAll, showAll }
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  const clock = useClock();
  kindRef.current = wheelKind;

  // The screen's size decides the scale of everything on it
  useClientLayoutEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const measure = () =>
      setSize({ w: el.clientWidth || 800, h: el.clientHeight || 500 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  const compact = size.w < 560;
  const u = size.h / (compact ? COMPACT_PT : SCREEN_PT);
  const minLabel = compact ? 8.5 : 10;
  const diameter = wheelDiameter(u, size.w, size.h - 24 * u, minLabel);
  const s = diameter / DESIGN;
  const sorted = [...files].sort(byName);
  const fileById = id => files.find(file => file.id === id);

  const wheelFiles = wheel ? wheel.ids.map(fileById).filter(Boolean) : [];
  const allItems = wheelFiles.length
    ? itemsFor(
        wheelKind,
        selectionKind(wheelFiles.map(file => file.name)),
        wheelFiles.length
      )
    : [];
  const wheelPages = pages(allItems);
  const page = wheel ? Math.min(wheel.page, wheelPages.length - 1) : 0;
  const items = wheelPages[page] ?? [];
  const kindTitle = KINDS.find(kind => kind.id === wheelKind)?.title ?? 'Convert';

  // The petal under the pointer, in the wheel's design points
  const local =
    wheel && pointer
      ? { x: (pointer.x - wheel.x) / s, y: (pointer.y - wheel.y) / s }
      : null;
  const pointed = local ? segmentAt(local.x, local.y, items.length) : null;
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
    (ids, at, mode, via = 'auto') => {
      const center = clampCenter(at.x, at.y);
      setMenuOpen(false);
      setFocused(null);
      setWheel({ ids, ...center, mode, via, page: 0 });
      onFirstUse?.();
    },
    [clampCenter, onFirstUse]
  );

  const closeWheel = useCallback(({ refocus } = {}) => {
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
      next.outIds ? UNDO_TOAST_MS : TOAST_MS
    );
  };

  // Writes `names` beside their sources after a short job, then offers Show and Undo
  const write = (op, sources, names) => {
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
    later(() => {
      const total = sources.reduce((sum, file) => sum + file.size, 0);
      const added = names.map((name, i) => {
        const source = sources[Math.min(i, sources.length - 1)];
        const [, ext] = splitName(name);
        const suffix = Object.keys(SUFFIX_RATIO).find(key =>
          splitName(name)[0].endsWith(key)
        );
        const ratio = SUFFIX_RATIO[suffix] ?? RATIO[ext.toLowerCase()] ?? 1;
        const from = names.length === 1 && sources.length > 1 ? total : source.size;
        return {
          id: `out-${nextId.current++}`,
          name,
          kind: fileKind(name),
          size: Math.max(1, Math.round(from * ratio)),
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
        text: `${op}: saved ${added.length} file${added.length === 1 ? '' : 's'}`,
        outIds: added.map(file => file.id),
      });
    }, JOB_MS);
  };

  // Runs the chosen petal on the wheel's files
  const run = (item, ids = wheel?.ids) => {
    if (!item || item.disabled || !ids) return;
    const sources = ids.map(fileById).filter(Boolean);
    if (!sources.length) return;
    closeWheel();
    if (item.window === 'metadata') {
      const file = sources[0];
      const sample = sampleMetadata(file.name);
      setMeta({
        fileId: file.id,
        values: {
          Title: '',
          Description: '',
          Artist: '',
          Copyright: '',
          Keywords: '',
          'Date taken': sample.dateTaken,
        },
        original: sample.dateTaken,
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
    if (!names.length) {
      showToast({
        text: `${item.title} opens its own window in the real app`,
        info: true,
      });
      return;
    }
    write(operationName(item), sources, names);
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
      if (id === kindRef.current)
        setWheel(
          current => current && { ...current, page: (current.page + 1) % list.length }
        );
      else {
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
      if (!id || event.repeat) {
        pending = null;
        return;
      }
      pending = event.key;
    };
    const up = event => {
      const d = drag.current;
      const id = keyKind(event.key);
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
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [wheelOpen, dragging, onWheelKind]);

  // A drag that loses the window (another app, a tab switch) is cancelled
  useEffect(() => {
    if (!dragging) return;
    const cancel = () => {
      if (!drag.current) return;
      clearTimeout(drag.current.rest);
      drag.current = null;
      setGhost(null);
      live.current.closeWheel();
    };
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, [dragging]);

  // Dragging files
  const onFilePointerDown = (event, file) => {
    if (event.button !== 0 || job || meta) return;
    keyboard.current = false;
    suppressClick.current = false;
    const point = toScreen(event);
    drag.current = {
      id: file.id,
      start: point,
      last: point,
      active: false,
      pointerId: event.pointerId,
      touch: event.pointerType !== 'mouse',
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onFilePointerMove = event => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = toScreen(event);
    state.last = point;
    const distance = Math.hypot(point.x - state.start.x, point.y - state.start.y);
    if (!state.active && distance > 5) {
      state.active = true;
      // Dragging a selected file drags the whole selection, as in Finder
      state.ids = selected.includes(state.id)
        ? sorted.filter(file => selected.includes(file.id)).map(file => file.id)
        : [state.id];
      setSelected(state.ids);
      keys.current = { held: new Set(), released: false, grace: null };
      if (wheel) setWheel(null);
    }
    if (!state.active) return;
    setGhost({ ids: state.ids, x: point.x, y: point.y, mouse: !state.touch });
    setPointer(point);
    if (state.escaped || live.current.wheel) return;
    if (state.touch) {
      if (distance > OPEN_AFTER) openWheel(state.ids, point, 'drag', 'auto');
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
    clearTimeout(keys.current.grace);
    if (!state.active) return;
    suppressClick.current = true;
    setGhost(null);
    const open = live.current.wheel;
    if (drop && open && !state.escaped) {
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
    closeWheel();
  };

  const onFileClick = (event, file) => {
    event.stopPropagation();
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (job || meta) return;
    // ⌘ or ⇧ click adds to the selection or takes away from it, as in Finder
    if (event.metaKey || event.shiftKey || event.ctrlKey) {
      setSelected(current =>
        current.includes(file.id)
          ? current.filter(id => id !== file.id)
          : [...current, file.id]
      );
      return;
    }
    // detail is 0 for a click from Enter or Space
    keyboard.current = event.detail === 0;
    const ids =
      selected.includes(file.id) && selected.length > 1
        ? sorted.filter(f => selected.includes(f.id)).map(f => f.id)
        : [file.id];
    setSelected(ids);
    const content = contentRef.current?.getBoundingClientRect();
    const at = content
      ? toScreen({
          clientX: content.left + content.width / 2,
          clientY: content.top + content.height / 2,
        })
      : { x: size.w / 2, y: size.h / 2 };
    openWheel(ids, at, 'click');
  };

  // Rubber-band selection in the window's empty space
  const onContentPointerDown = event => {
    if (event.button !== 0 || event.target.closest('[data-file]') || wheel || job || meta)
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

  const turnPage = () =>
    setWheel(
      current => current && { ...current, page: (current.page + 1) % wheelPages.length }
    );

  const onKeyDown = event => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) keyboard.current = true;
    // ⌘A selects every file, as in Finder
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'a' &&
      !wheel &&
      !meta &&
      !event.target.closest('input')
    ) {
      event.preventDefault();
      setSelected(sorted.map(file => file.id));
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
  const onDrop = event => {
    setDropHover(false);
    const dropped = event.dataTransfer?.files?.[0];
    if (!dropped) return;
    event.preventDefault();
    const point = toScreen(event);
    const names = files.map(file => file.name);
    const [name] = outputNames(
      { kind: 'tool', suffix: '' },
      [dropped.name.slice(0, 80) || 'file'],
      names
    );
    const id = `drop-${nextId.current++}`;
    setFiles(current => [
      ...current.filter(file => !file.dropped),
      { id, name, kind: fileKind(name), size: dropped.size, dropped: true, fresh: true },
    ]);
    setSelected([id]);
    openWheel([id], point, 'click');
  };

  // The Metadata window
  const metaFile = meta ? fileById(meta.fileId) : null;
  const closeMeta = () => {
    const id = meta?.fileId;
    setMeta(null);
    requestAnimationFrame(() =>
      screenRef.current?.querySelector(`[data-file="${id}"]`)?.focus()
    );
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
    setMeta(null);
    write(strip ? 'Strip metadata' : 'Edit metadata', [metaFile], [name]);
  };

  const busy = Boolean(job);
  const ghostFiles = ghost ? ghost.ids.map(fileById).filter(Boolean) : [];
  const hubFile = wheel?.mode === 'click' ? wheelFiles[0] : null;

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
      style={{ '--u': `${u}px` }}
      onPointerMove={onScreenPointerMove}
      onPointerLeave={() => !drag.current && setPointer(null)}
      onClick={onScreenClick}
      onKeyDown={onKeyDown}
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
              <p className={styles.menuTitle}>Hold a key while dragging</p>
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
                  <kbd>{kind.symbol}</kbd>
                </button>
              ))}
            </div>
          )}
        </span>
        <span className={styles.menuClock} suppressHydrationWarning>
          {clock}
        </span>
      </div>

      <section
        className={styles.window}
        aria-label="Finder: Demo"
        data-inactive={meta ? true : undefined}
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
          </div>

          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div
            ref={contentRef}
            className={styles.content}
            onPointerDown={onContentPointerDown}
            onPointerMove={onContentPointerMove}
            onPointerUp={onContentPointerUp}
            onPointerCancel={onContentPointerUp}
          >
            {sorted.map(file => {
              const isSelected = selected.includes(file.id);
              return (
                <button
                  key={file.id}
                  type="button"
                  className={styles.file}
                  data-file={file.id}
                  data-selected={isSelected || undefined}
                  data-dragging={ghost?.ids.includes(file.id) || undefined}
                  data-fresh={file.fresh || undefined}
                  aria-label={`${file.name}, ${formatSize(file.size)}`}
                  aria-pressed={isSelected}
                  aria-describedby="iris-file-hint"
                  onPointerDown={event => onFilePointerDown(event, file)}
                  onPointerMove={onFilePointerMove}
                  onPointerUp={event => endDrag(event, true)}
                  onPointerCancel={event => endDrag(event, false)}
                  onClick={event => onFileClick(event, file)}
                >
                  <span className={styles.icon}>
                    <FileIcon name={file.name} uid={file.id} />
                  </span>
                  <span className={styles.name}>{file.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
      <span id="iris-file-hint" hidden>
        Enter opens the {kindTitle} wheel for the selected files. Command-click adds a
        file to the selection.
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

      {wheel && wheelFiles.length > 0 && (
        <IrisWheel
          key={`${wheel.ids.join()}-${wheel.mode}-${wheel.x}`}
          ref={wheelRef}
          title={kindTitle}
          items={items}
          page={page}
          pageCount={wheelPages.length}
          lit={lit}
          pointer={pointerLit != null ? local : null}
          centerText={formatSize(wheelFiles.reduce((sum, file) => sum + file.size, 0))}
          hubThumb={
            hubFile && (
              <>
                <FileIcon name={hubFile.name} uid={`hub-${hubFile.id}`} />
                {wheelFiles.length > 1 && (
                  <span className={styles.badge}>{wheelFiles.length}</span>
                )}
              </>
            )
          }
          diameter={diameter}
          minLabel={minLabel}
          reduced={reduced}
          style={{ left: wheel.x, top: wheel.y }}
          onSelect={index => run(items[index])}
          onFocusPetal={setFocused}
          onTurnPage={turnPage}
        />
      )}

      {ghost && ghostFiles.length > 0 && (
        // The drag image: the file under the pointer, the rest stacked behind, a count badge
        <div
          className={styles.ghost}
          style={{ transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)` }}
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
                <FileIcon name={file.name} uid={`g-${file.id}`} />
              </span>
            ))}
          {ghostFiles.length > 1 && (
            <span className={styles.badge}>{ghostFiles.length}</span>
          )}
          <span className={styles.ghostName}>{ghostFiles[0].name}</span>
          {ghost.mouse && !wheel && (
            <span className={styles.keyHint}>
              Hold <kbd>⇧</kbd> <kbd>⌘</kbd> or <kbd>⌃</kbd>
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
          onCopyFrom={() =>
            showToast({
              text: 'Copy From… picks another file in the real app',
              info: true,
            })
          }
        />
      )}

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
          {toast.outIds && (
            <>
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
              <button
                type="button"
                className={styles.toastButton}
                onClick={event => {
                  event.stopPropagation();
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
  const uid = useId();
  const ref = useRef(null);
  const sample = sampleMetadata(file.name);
  const fields = sample.fields.map(([group, tag, value]) => [
    group,
    tag,
    tag === 'Size' ? formatSize(file.size) : value,
  ]);
  const set = patch => onChange(current => current && { ...current, ...patch });

  useEffect(() => {
    const root = ref.current;
    (
      root?.querySelector('input[type="text"]') ??
      root?.querySelector('button:not([disabled])')
    )?.focus({ preventScroll: true });
  }, []);

  // Esc cancels; Tab stays inside the window
  const onKeyDown = event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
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
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${uid}-title`}
      onKeyDown={onKeyDown}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <span className={styles.lights} data-active>
        <button type="button" aria-label="Close" onClick={onCancel} />
        <i />
        <i />
      </span>
      <div className={styles.metaBody}>
        <h2 id={`${uid}-title`} className={styles.metaTitle}>
          Metadata
        </h2>
        <p className={styles.metaFile}>{file.name}</p>
        {sample.isImage && (
          <div className={styles.metaFields}>
            {FIELDS.map(field => (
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
        {sample.isImage && (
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
        {sample.isImage && (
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
      </div>
    </div>
  );
}
