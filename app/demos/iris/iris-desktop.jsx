import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileIcon, IrisGlyph } from './iris-icons';
import { IrisWheel, wheelDiameter } from './iris-wheel';
import {
  DESIGN,
  KINDS,
  fileKind,
  formatSize,
  itemsFor,
  operationName,
  outputName,
  pages,
  segmentAt,
  splitName,
} from './wheel-data';
import styles from './iris-desktop.module.css';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The sample files: the footage's beach.heic, plus a clip and a PDF
export const SAMPLES = [
  { id: 'beach', name: 'beach.heic', size: 2_400_000 },
  { id: 'surf', name: 'surf.mov', size: 18_600_000 },
  { id: 'notes', name: 'notes.pdf', size: 412_000 },
];

// Desktop grid, in design points: the screen is 500 points tall (250 on a phone, where
// everything is drawn twice as large relative to the screen so it stays readable)
const CELL = { w: 88, h: 94 };
const ORIGIN = { x: 14, y: 34 };
// How far a drag travels before the wheel opens under the pointer
const OPEN_AFTER = 26;
const JOB_MS = 1100;
const TOAST_MS = 3600;

// Rough output sizes, relative to the original, for the wheel's centre pill
const RATIO = { jpg: 0.55, png: 2.4, avif: 0.42, webp: 0.5, tiff: 5.5, bmp: 8, gif: 0.9, ico: 0.05, icns: 0.7, jp2: 0.6, tga: 7, exr: 11, txt: 0.001, mp4: 0.6, webm: 0.5, mp3: 0.09, m4a: 0.08, wav: 0.6, flac: 0.35, zip: 0.97, md: 0.002, html: 0.004, docx: 0.08, rtf: 0.05, epub: 0.3, cbz: 1.4 };
const SUFFIX_RATIO = { '-compressed': 0.42, '-1600': 0.35, '-gray': 0.9, '-backdrop': 1.3 };

const initialFiles = () => SAMPLES.map(file => ({ ...file, kind: fileKind(file.name) }));

// Places every file on the grid: originals in their own cells, then each output in the free
// cell nearest its source, to the right first. Files that don't fit are left out.
function layout(files, cols, rows, compact) {
  const taken = new Set();
  const cells = new Map();
  const key = (c, r) => `${c},${r}`;
  const free = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !taken.has(key(c, r));
  const put = (id, c, r) => {
    taken.add(key(c, r));
    cells.set(id, { col: c, row: r });
  };
  const nearest = (c0, r0) => {
    let best = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!free(c, r)) continue;
        const dc = c - c0;
        const dr = r - r0;
        const cost = Math.abs(dr) * 1.6 + Math.abs(dc) + (dc < 0 ? 0.5 : 0) + (dr < 0 ? 0.3 : 0);
        if (!best || cost < best.cost) best = { c, r, cost };
      }
    }
    return best;
  };
  files.forEach((file, index) => {
    if (file.source) return;
    const preferred = file.cell ?? (compact ? { col: index, row: 0 } : { col: 0, row: index });
    const spot = free(preferred.col, preferred.row) ? { c: preferred.col, r: preferred.row } : nearest(0, 0);
    if (spot) put(file.id, spot.c, spot.r);
  });
  files.forEach(file => {
    if (!file.source) return;
    const from = cells.get(file.source) ?? { col: 0, row: 0 };
    const spot = nearest(from.col + 1, from.row);
    if (spot) put(file.id, spot.c, spot.r);
  });
  return cells;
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
 * A macOS desktop with Iris in the menu bar. Drag a file and the wheel opens under the
 * pointer; let go on a petal to run it. A click, a tap or Enter opens the wheel in the
 * middle of the screen instead. Nothing is read or converted: outputs are names only.
 */
export function IrisDesktop({ wheelKind, onWheelKind, reduced, onFirstUse }) {
  const screenRef = useRef(null);
  const wheelRef = useRef(null);
  const timers = useRef([]);
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const keyboard = useRef(false);
  const nextId = useRef(1);
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [files, setFiles] = useState(initialFiles);
  const [selected, setSelected] = useState(null);
  const [ghost, setGhost] = useState(null); // { id, x, y }
  const [wheel, setWheel] = useState(null); // { fileId, x, y, mode, page, returnFocus }
  const [pointer, setPointer] = useState(null); // screen px
  const [focused, setFocused] = useState(null);
  const [job, setJob] = useState(null); // { op, name, running }
  const [toast, setToast] = useState(null); // { text, outId, info }
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  const clock = useClock();

  // The screen's size decides the scale of everything on it
  useClientLayoutEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 500 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  const compact = size.w < 560;
  const u = size.h / (compact ? 250 : 500);
  const designW = size.w / u;
  const designH = size.h / u;
  const cols = Math.max(3, Math.floor((designW - ORIGIN.x) / CELL.w));
  const rows = Math.max(1, Math.floor((designH - ORIGIN.y - 6) / CELL.h));
  const cells = useMemo(() => layout(files, cols, rows, compact), [files, cols, rows, compact]);
  const cellCenter = cell => ({
    x: (ORIGIN.x + cell.col * CELL.w + CELL.w / 2) * u,
    y: (ORIGIN.y + cell.row * CELL.h + CELL.h / 2) * u,
  });

  const diameter = wheelDiameter(size.w, size.h);
  const s = diameter / DESIGN;
  const wheelFile = wheel ? files.find(file => file.id === wheel.fileId) : null;
  const allItems = wheelFile ? itemsFor(wheelKind, wheelFile.kind) : [];
  const wheelPages = pages(allItems);
  const page = wheel ? Math.min(wheel.page, wheelPages.length - 1) : 0;
  const items = wheelPages[page] ?? [];
  const kindTitle = KINDS.find(kind => kind.id === wheelKind)?.title ?? 'Convert';

  // The petal under the pointer, in the wheel's design points
  const local = wheel && pointer ? { x: (pointer.x - wheel.x) / s, y: (pointer.y - wheel.y) / s } : null;
  const pointed = local ? segmentAt(local.x, local.y, items.length) : null;
  const pointerLit = pointed != null && !items[pointed]?.disabled ? pointed : null;
  const lit = pointerLit ?? (keyboard.current && focused != null && !items[focused]?.disabled ? focused : null);

  const clampCenter = useCallback(
    (x, y) => {
      const r = diameter / 2 + 4;
      const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));
      return { x: clamp(x, r, size.w - r), y: clamp(y, r, size.h - r) };
    },
    [diameter, size]
  );

  const openWheel = useCallback(
    (fileId, at, mode) => {
      const center = clampCenter(at.x, at.y);
      setMenuOpen(false);
      setFocused(null);
      setWheel({ fileId, ...center, mode, page: 0 });
      onFirstUse?.();
    },
    [clampCenter, onFirstUse]
  );

  const closeWheel = useCallback(
    ({ refocus } = {}) => {
      const id = wheel?.fileId;
      setWheel(null);
      setPointer(null);
      setFocused(null);
      if (refocus && id) {
        requestAnimationFrame(() => screenRef.current?.querySelector(`[data-file="${id}"]`)?.focus());
      }
    },
    [wheel]
  );

  // In click mode the wheel takes focus, so Esc, arrows and Tab work from the keyboard
  useEffect(() => {
    if (wheel?.mode !== 'click') return;
    const id = requestAnimationFrame(() =>
      wheelRef.current?.querySelector('[data-petal="0"]')?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(id);
  }, [wheel?.mode, wheel?.fileId, wheelKind, page]);

  // Runs the chosen petal: a short job with progress, then the new file beside the original
  const run = useCallback(
    item => {
      if (!wheelFile || item.disabled) return;
      const source = wheelFile;
      closeWheel();
      const out = outputName(item, source.name, files.map(file => file.name));
      const op = operationName(item);
      if (!out) {
        setToast({ text: `${item.title} opens its own window in the real app`, info: true });
        later(() => setToast(current => (current?.info ? null : current)), TOAST_MS);
        return;
      }
      setToast(null);
      setJob({ op, name: source.name, running: false });
      requestAnimationFrame(() => requestAnimationFrame(() => setJob(current => current && { ...current, running: true })));
      later(() => {
        const id = `out-${nextId.current++}`;
        const ext = splitName(out)[1].toLowerCase();
        const ratio = SUFFIX_RATIO[item.suffix] ?? RATIO[item.kind === 'convert' && item.title === 'HEVC' ? 'webm' : ext] ?? 1;
        setFiles(current => {
          const added = [...current, { id, name: out, kind: fileKind(out), size: Math.round(source.size * ratio), source: source.id, fresh: true }];
          // A full desktop drops its oldest output to make room
          const fits = layout(added, cols, rows, compact);
          if (fits.has(id)) return added;
          const oldest = added.find(file => file.source && file.id !== id);
          return oldest ? added.filter(file => file !== oldest) : current;
        });
        setJob(null);
        setSelected(id);
        setToast({ text: `${op}: saved 1 file`, outId: id });
        later(() => setToast(current => (current?.outId === id ? null : current)), TOAST_MS);
      }, JOB_MS);
    },
    [wheelFile, files, closeWheel, cols, rows, compact]
  );

  // Shift, Command and Control switch wheels; the same key again turns the page.
  // While dragging it reacts on press; otherwise only to a bare tap, so Shift+Tab still moves focus.
  useEffect(() => {
    if (!wheel && !drag.current) return;
    const keyKind = key => KINDS.find(kind => kind.key === key)?.id;
    let pending = null;
    const switchTo = id => {
      if (id === wheelKind) setWheel(current => current && { ...current, page: (current.page + 1) % wheelPages.length });
      else {
        onWheelKind(id);
        setWheel(current => current && { ...current, page: 0 });
      }
    };
    const down = event => {
      const id = keyKind(event.key);
      if (!id || event.repeat) {
        pending = null;
        return;
      }
      if (drag.current?.active) switchTo(id);
      else pending = event.key;
    };
    const up = event => {
      if (event.key === pending && !drag.current?.active) switchTo(keyKind(event.key));
      pending = null;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [wheel, wheelKind, wheelPages.length, onWheelKind]);

  const toScreen = event => {
    const rect = screenRef.current.getBoundingClientRect();
    // The screen may be drawn scaled (the demo sheet's opening move): map back to its own pixels
    const kx = rect.width ? size.w / rect.width : 1;
    const ky = rect.height ? size.h / rect.height : 1;
    return { x: (event.clientX - rect.left) * kx, y: (event.clientY - rect.top) * ky };
  };

  // Dragging a file
  const onFilePointerDown = (event, file) => {
    if (event.button !== 0 || job) return;
    keyboard.current = false;
    suppressClick.current = false;
    const point = toScreen(event);
    drag.current = { id: file.id, start: point, active: false, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onFilePointerMove = event => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = toScreen(event);
    const distance = Math.hypot(point.x - state.start.x, point.y - state.start.y);
    if (!state.active && distance > 5) {
      state.active = true;
      setSelected(state.id);
      if (wheel) setWheel(null);
    }
    if (!state.active) return;
    setGhost({ id: state.id, x: point.x, y: point.y });
    setPointer(point);
    if (!state.opened && distance > OPEN_AFTER) {
      state.opened = true;
      openWheel(state.id, point, 'drag');
    }
  };

  const onFilePointerUp = event => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!state.active) return;
    suppressClick.current = true;
    setGhost(null);
    if (state.opened && pointerLit != null) run(items[pointerLit]);
    else closeWheel();
  };

  const onFilePointerCancel = () => {
    if (!drag.current) return;
    drag.current = null;
    setGhost(null);
    closeWheel();
  };

  const onFileClick = (event, file) => {
    event.stopPropagation();
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (job) return;
    // detail is 0 for a click from Enter or Space
    keyboard.current = event.detail === 0;
    setSelected(file.id);
    openWheel(file.id, { x: size.w / 2, y: size.h / 2 }, 'click');
  };

  // The screen itself: pointer tracking and clicks for an open click-mode wheel
  const onScreenPointerMove = event => {
    if (drag.current) return;
    if (event.pointerType !== 'touch') keyboard.current = false;
    if (wheel) setPointer(toScreen(event));
  };

  const onScreenClick = event => {
    if (menuOpen && !event.target.closest('[data-menu]')) setMenuOpen(false);
    if (!wheel) {
      if (!event.target.closest('[data-file]')) setSelected(null);
      return;
    }
    if (event.detail === 0) return; // Enter on a petal: its own handler ran
    const point = toScreen(event);
    const dx = (point.x - wheel.x) / s;
    const dy = (point.y - wheel.y) / s;
    const index = segmentAt(dx, dy, items.length);
    if (index != null) {
      if (!items[index].disabled) run(items[index]);
      return;
    }
    const distance = Math.hypot(dx, dy);
    if (distance < (DESIGN / 2) * (50 / 126)) {
      if (wheelPages.length > 1) turnPage();
      return;
    }
    closeWheel({ refocus: true });
  };

  const turnPage = () => setWheel(current => current && { ...current, page: (current.page + 1) % wheelPages.length });

  const onKeyDown = event => {
    if (event.key === 'Tab' || event.key.startsWith('Arrow')) keyboard.current = true;
    if (event.key !== 'Escape') return;
    if (wheel || menuOpen) {
      // Handled here: the demo sheet skips an Esc that is already prevented, so closing
      // the wheel leaves the sheet open
      event.preventDefault();
      if (drag.current) {
        drag.current = null;
        setGhost(null);
      }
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
    const name = outputName({ kind: 'tool', suffix: '' }, dropped.name.slice(0, 80) || 'file', names);
    const id = `drop-${nextId.current++}`;
    const col = Math.min(cols - 1, Math.max(0, Math.floor((point.x / u - ORIGIN.x) / CELL.w)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((point.y / u - ORIGIN.y) / CELL.h)));
    setFiles(current => {
      const kept = current.filter(file => !file.dropped);
      return [...kept, { id, name, kind: fileKind(name), size: dropped.size, dropped: true, cell: { col, row }, fresh: true }];
    });
    setSelected(id);
    openWheel(id, point, 'click');
  };

  const busy = Boolean(job);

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
      <div className={styles.menubar}>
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

      {files.map(file => {
        const cell = cells.get(file.id);
        if (!cell) return null;
        const center = cellCenter(cell);
        const isSelected = selected === file.id;
        const dragging = ghost?.id === file.id;
        return (
          <button
            key={file.id}
            type="button"
            className={styles.file}
            data-file={file.id}
            data-selected={isSelected || undefined}
            data-dragging={dragging || undefined}
            data-fresh={file.fresh || undefined}
            style={{ left: center.x, top: center.y }}
            aria-label={`${file.name}, ${formatSize(file.size)}`}
            aria-describedby="iris-file-hint"
            onPointerDown={event => onFilePointerDown(event, file)}
            onPointerMove={onFilePointerMove}
            onPointerUp={onFilePointerUp}
            onPointerCancel={onFilePointerCancel}
            onClick={event => onFileClick(event, file)}
          >
            <span className={styles.icon}>
              <FileIcon name={file.name} uid={file.id} />
            </span>
            <span className={styles.name}>{file.name}</span>
          </button>
        );
      })}
      <span id="iris-file-hint" hidden>
        Drag across the desktop, or press Enter, to open the {kindTitle} wheel.
      </span>

      {ghost && (
        <div className={styles.ghost} style={{ transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)` }} aria-hidden>
          <span className={styles.icon}>
            <FileIcon name={files.find(file => file.id === ghost.id)?.name ?? ''} uid={`g-${ghost.id}`} />
          </span>
        </div>
      )}

      {wheel && wheelFile && (
        <IrisWheel
          key={`${wheel.fileId}-${wheel.mode}`}
          ref={wheelRef}
          title={kindTitle}
          items={items}
          page={page}
          pageCount={wheelPages.length}
          lit={lit}
          pointer={pointerLit != null ? local : null}
          centerText={formatSize(wheelFile.size)}
          diameter={diameter}
          minLabel={compact ? 8.5 : 10}
          reduced={reduced}
          style={{ left: wheel.x, top: wheel.y }}
          onSelect={index => run(items[index])}
          onFocusPetal={setFocused}
          onTurnPage={turnPage}
        />
      )}

      {job && (
        <div className={styles.capsule} role="status">
          <span className={styles.capsuleText}>
            <strong>{job.op}</strong>
            <span>{job.name}</span>
          </span>
          <span className={styles.track}>
            <span className={styles.bar} data-running={job.running || undefined} style={{ '--job': `${JOB_MS}ms` }} />
          </span>
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status" data-info={toast.info || undefined}>
          <svg viewBox="0 0 20 20" className={styles.toastIcon} aria-hidden>
            {toast.info ? (
              <>
                <circle cx="10" cy="10" r="8.5" fill="currentColor" />
                <path d="M10 9v5M10 6.2v.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="10" cy="10" r="8.5" fill="currentColor" />
                <path d="M6.2 10.3l2.5 2.5 5-5.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
          </svg>
          <span>{toast.text}</span>
          {toast.outId && (
            <button
              type="button"
              className={styles.toastButton}
              aria-label="Show in Finder"
              onClick={event => {
                event.stopPropagation();
                setSelected(toast.outId);
                screenRef.current?.querySelector(`[data-file="${toast.outId}"]`)?.focus();
              }}
            >
              Show
            </button>
          )}
        </div>
      )}
    </div>
  );
}
