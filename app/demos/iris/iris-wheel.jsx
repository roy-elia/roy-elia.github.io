import { forwardRef, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Symbol } from './iris-icons';
import { withKeys } from '../coach';
import {
  CORNER,
  DESIGN,
  GAP,
  INNER,
  LEAN,
  OUTER,
  SWELL,
  WELL,
  WIDEN,
  labelPoint,
  lean,
  petalPath,
} from './wheel-data';
import styles from './iris-wheel.module.css';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Another wheel, or another page, crossfades in place over the old one (WheelOverlay.swift: .smooth, 0.22 s)
const SWAP_MS = 220;

// Room around the disc for the lit petal's swell and lean
const MARGIN = SWELL + LEAN + 4;
const BOX = DESIGN + MARGIN * 2;
const C = BOX / 2;

// A rough width for a label in bold caps, as a share of its font size
const CAPS_WIDTH = 0.68;

// The light wheel's surfaces (RadialWheel.swift: WheelSurface.light, WheelBrand, WheelSlate),
// as recorded on a light-mode Mac: white frost, pale lilac-grey petals, dark labels, a lilac
// lit petal with deep ink
const SURFACE = {
  disc: 'rgb(255 255 255 / 0.5)',
  petal: 'rgb(244 242 248)',
  hubRing: 'rgb(228 224 238 / 0.85)',
  hubWell: 'rgb(244 242 248 / 0.9)',
  hairline: 'rgb(0 0 0 / 0.08)',
};

/**
 * The radial wheel, drawn like the real app's light wheel: rounded petals on a glass disc
 * around a centre well with a pill. The parent tracks the pointer (a drag holds it), so
 * it passes in the lit petal and the pointer in design points from the wheel's centre.
 * Petals are also buttons, for the keyboard and screen readers. `leaving`: closed already, only its picture
 * is left, fading out; it takes no input and nothing on the page finds it.
 */
export const IrisWheel = forwardRef(function IrisWheel(
  {
    title,
    items,
    page,
    pageCount,
    lit,
    pointer,
    centerText,
    hubThumb,
    diameter,
    minLabel,
    reduced,
    onSelect,
    onFocusPetal,
    onTurnPage,
    glow,
    turns = 0,
    more,
    moreAbove,
    moreShift = 0,
    leaving = false,
    style,
  },
  ref
) {
  const uid = useId().replace(/:/g, '');
  const [opened, setOpened] = useState(reduced);
  const s = diameter / DESIGN;

  // A turned page (the desktop counts real turns in `turns`) lights each new petal once, in order, so the
  // visitor sees there is more on this wheel. A switch to another wheel resets the page but is not a turn.
  const [fresh, setFresh] = useState(false);
  const seenTurns = useRef(turns);
  useEffect(() => {
    if (turns === seenTurns.current) return undefined;
    seenTurns.current = turns;
    setFresh(true);
    const id = setTimeout(() => setFresh(false), 1400);
    return () => clearTimeout(id);
  }, [turns]);

  // The petals a switch or a page turn replaces stay underneath for the crossfade, as a picture only
  const face = `${title}-${page}`;
  const shown = useRef({ face, items });
  const [old, setOld] = useState(null);
  useClientLayoutEffect(() => {
    if (shown.current.face === face) {
      shown.current.items = items;
      return;
    }
    setOld(shown.current);
    shown.current = { face, items };
  });
  useEffect(() => {
    if (!old) return undefined;
    const id = setTimeout(() => setOld(null), SWAP_MS);
    return () => clearTimeout(id);
  }, [old]);

  // Springs open from a third of its size on the next frame
  useEffect(() => {
    if (reduced) return setOpened(true);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOpened(true)));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  // One text size for every label, so the longest still fits its petal on one line
  const base = Math.max(minLabel, 8.4 * s);
  const labelSize = list => {
    const chord = (2 * ((INNER + OUTER) / 2) * Math.sin(Math.PI / Math.max(list.length, 2)) - GAP - 8) * s;
    const longest = Math.max(...list.map(item => item.title.length), 1);
    return base * Math.min(1, Math.max(0.7, chord / (longest * CAPS_WIDTH * base)));
  };

  const litItem = lit != null ? items[lit] : null;

  // Not on the first face: that one comes in with the wheel's own spring
  const firstFace = useRef(face);
  if (firstFace.current !== face) firstFace.current = null;
  const swapping = firstFace.current === null;

  const petals = (list, litIndex) =>
    list.map((item, index) => {
      const hot = index === litIndex;
      const anchor = labelPoint(index, list.length);
      const pull = hot && !reduced ? lean(pointer, anchor) : { x: 0, y: 0 };
      const rest = petalPath(index, list.length, {
        inner: INNER,
        outer: OUTER,
        gap: GAP,
        corner: CORNER,
      });
      // The lit petal keeps its concentric shape, widens a little and swells past the rim
      const swollen = petalPath(index, list.length, {
        inner: INNER,
        outer: OUTER + SWELL,
        gap: GAP,
        corner: CORNER,
        widen: WIDEN,
      });
      return (
        <g
          key={item.id}
          className={styles.petal}
          data-hot={hot || undefined}
          data-glow={(!hot && list === items && glow === item.title) || undefined}
          data-disabled={item.disabled ? true : undefined}
          style={{ transform: `translate(${pull.x}px, ${pull.y}px)`, '--i': index }}
        >
          <g transform={`translate(${C} ${C})`}>
            <path d={rest} className={styles.petalBase} fill={SURFACE.petal} />
            <path
              d={rest}
              className={styles.sheen}
              fill="none"
              stroke={`url(#${uid}-sheen)`}
              strokeWidth="1"
            />
            <path
              d={swollen}
              className={styles.petalHot}
              fill={`url(#${uid}-lilac)`}
            />
          </g>
        </g>
      );
    });

  return (
    <div
      ref={ref}
      className={styles.wheel}
      data-coach={leaving ? undefined : 'wheel'}
      data-coach-shape="round"
      data-open={opened || undefined}
      data-reduced={reduced || undefined}
      data-fresh={fresh || undefined}
      data-leaving={leaving || undefined}
      aria-hidden={leaving || undefined}
      // React 18 has no `inert` prop: as an attribute it needs a string
      inert={leaving ? '' : undefined}
      style={{
        ...style,
        '--d': `${diameter}px`,
        '--box': `${(diameter * BOX) / DESIGN}px`,
        '--label': `${labelSize(items)}px`,
        '--symbol': `${Math.max(minLabel * 1.25, 13 * s * 1.1)}px`,
        '--pill': `${Math.max(minLabel, 9 * s)}px`,
        '--s': s,
      }}
      role="group"
      aria-label={`${title} wheel${
        pageCount > 1 ? `, page ${page + 1} of ${pageCount}` : ''
      }`}
    >
      <div className={styles.glass} aria-hidden />
      <svg
        className={styles.art}
        viewBox={`0 0 ${BOX} ${BOX}`}
        aria-hidden
        focusable="false"
      >
        <defs>
          <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.2" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.6" />
          </linearGradient>
          <linearGradient id={`${uid}-lilac`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#9D85F2" />
            <stop offset="0.5" stopColor="#A78BFA" />
            <stop offset="1" stopColor="#B09CF7" />
          </linearGradient>
          <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <g transform={`translate(${C} ${C})`}>
          {/* The disc, its bevel and a fine inner ring */}
          <circle r={DESIGN / 2} fill={SURFACE.disc} />
          <circle
            r={DESIGN / 2 - 0.8}
            fill="none"
            stroke={`url(#${uid}-rim)`}
            strokeWidth="1.6"
          />
          <circle
            r={DESIGN / 2 - 5}
            fill="none"
            stroke={SURFACE.hairline}
            strokeWidth="0.8"
          />
        </g>
        {old && (
          <g key={`out-${old.face}`} className={styles.faceOut}>
            {petals(old.items, null)}
          </g>
        )}
        <g key={face} className={styles.face} data-swap={swapping || undefined}>
          {petals(items, lit)}
        </g>
        <g transform={`translate(${C} ${C})`}>
          {/* A raised ring around a recessed well, then the pill */}
          <circle
            r={WELL / 2}
            fill={SURFACE.hubRing}
            stroke={`url(#${uid}-rim)`}
            strokeWidth="1.2"
          />
          <circle
            r={(WELL / 2) * 0.84}
            fill={SURFACE.hubWell}
            stroke={SURFACE.hairline}
            strokeWidth="0.8"
          />
          {!hubThumb || litItem ? (
            <rect
              x={-(WELL * 0.78) / 2}
              y={-Math.min(34, WELL * 0.38) / 2}
              width={WELL * 0.78}
              height={Math.min(34, WELL * 0.38)}
              rx={Math.min(34, WELL * 0.38) / 2}
              fill={SURFACE.petal}
              fillOpacity="0.95"
              stroke={`url(#${uid}-sheen)`}
            />
          ) : null}
          {pageCount > 1 &&
            Array.from({ length: pageCount }, (_, i) => (
              <circle
                key={i}
                cx={(i - (pageCount - 1) / 2) * 8}
                cy={WELL * 0.3}
                r="2"
                fill="#1d1d1f"
                opacity={i === page ? 0.95 : 0.3}
              />
            ))}
        </g>
      </svg>

      {/* Labels and their buttons, in HTML so the text is sharp and focusable */}
      {old && (
        <div
          key={`out-${old.face}`}
          className={`${styles.labels} ${styles.faceOut}`}
          style={{ '--label': `${labelSize(old.items)}px` }}
          aria-hidden
        >
          {old.items.map((item, index) => {
            const at = labelPoint(index, old.items.length);
            return (
              <span
                key={item.id}
                className={styles.label}
                aria-disabled={item.disabled ? true : undefined}
                style={{ left: `${((C + at.x) / BOX) * 100}%`, top: `${((C + at.y) / BOX) * 100}%` }}
              >
                {item.icon && <Symbol name={item.icon} className={styles.symbol} />}
                <span className={styles.text}>{item.title}</span>
              </span>
            );
          })}
        </div>
      )}
      <div key={face} className={styles.labels} data-swap={swapping || undefined}>
        {items.map((item, index) => {
          const hot = index === lit;
          const anchor = labelPoint(index, items.length);
          const pull = hot && !reduced ? lean(pointer, anchor) : { x: 0, y: 0 };
          const x = (C + anchor.x + pull.x) / BOX;
          const y = (C + anchor.y + pull.y) / BOX;
          return (
            <button
              key={item.id}
              type="button"
              className={styles.label}
              data-hot={hot || undefined}
              data-petal={leaving ? undefined : index}
              data-coach-item={leaving ? undefined : item.title}
              data-glow={(!hot && glow === item.title) || undefined}
              aria-disabled={item.disabled ? true : undefined}
              aria-label={
                item.disabled
                  ? `${item.title}, unavailable: ${item.disabled}`
                  : item.title
              }
              title={item.disabled ?? undefined}
              tabIndex={index === (lit ?? 0) ? 0 : -1}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              onFocus={() => onFocusPetal(index)}
              onClick={() => onSelect(index)}
              onKeyDown={event => {
                const next = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
                  event.key
                ];
                if (next == null) return;
                event.preventDefault();
                const target = (index + next + items.length) % items.length;
                event.currentTarget.parentElement
                  .querySelector(`[data-petal="${target}"]`)
                  ?.focus();
              }}
            >
              {item.icon && <Symbol name={item.icon} className={styles.symbol} />}
              <span className={styles.text}>{item.title}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.hub}>
        {hubThumb && !litItem && <span className={styles.thumb}>{hubThumb}</span>}
        <span
          className={styles.pill}
          data-hidden={(hubThumb && !litItem) || undefined}
          aria-live="polite"
        >
          {litItem ? (
            <span className={styles.pillCaps}>{litItem.title}</span>
          ) : (
            centerText
          )}
        </span>
        {pageCount > 1 && (
          <button
            type="button"
            className={styles.pageButton}
            aria-label={`Next page (page ${page + 1} of ${pageCount})`}
            onClick={onTurnPage}
          />
        )}
      </div>

      {/* The tour's reminder that this wheel has another page, on the wheel itself where the eye already is */}
      {more && pageCount > 1 && (
        <p
          className={styles.more}
          data-above={moreAbove || undefined}
          style={moreShift ? { '--shift': `${moreShift}px` } : undefined}
          aria-hidden
        >
          {withKeys(more)}
        </p>
      )}
    </div>
  );
});

// The wheel's size in CSS pixels: the app's 250 points at the screen's scale `u`, but never
// so small that its labels drop under `minLabel`, and never wider than the screen allows
export function wheelDiameter(u, width, height, minLabel = 10) {
  // About 240px for 10px labels, the smallest wheel whose caps still fit their petals
  const readable = minLabel * 24;
  const fits = Math.min(height * 0.92, width * 0.9);
  return Math.round(Math.min(Math.max(250 * u, readable), fits));
}

export const WHEEL_BOX_RATIO = BOX / DESIGN;
