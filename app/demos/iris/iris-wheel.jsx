import { forwardRef, useEffect, useId, useState } from 'react';
import { Symbol } from './iris-icons';
import {
  CORNER,
  DESIGN,
  GAP,
  INNER,
  LEAN,
  OUTER,
  SWELL,
  WELL,
  labelPoint,
  lean,
  petalPath,
} from './wheel-data';
import styles from './iris-wheel.module.css';

// Room around the disc for the lit petal's swell and lean
const MARGIN = SWELL + LEAN + 4;
const BOX = DESIGN + MARGIN * 2;
const C = BOX / 2;

// A rough width for a label in bold caps, as a share of its font size
const CAPS_WIDTH = 0.68;

/**
 * The radial wheel, drawn like the real app's dark wheel: rounded petals on a glass disc
 * around a centre well with a pill. The parent tracks the pointer (a drag holds it), so
 * it passes in the lit petal and the pointer in design points from the wheel's centre.
 * Petals are also buttons, for the keyboard and screen readers.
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
    diameter,
    minLabel,
    reduced,
    onSelect,
    onFocusPetal,
    onTurnPage,
    style,
  },
  ref
) {
  const uid = useId().replace(/:/g, '');
  const [opened, setOpened] = useState(reduced);
  const count = items.length;
  const s = diameter / DESIGN;

  // Springs open from 40% on the next frame
  useEffect(() => {
    if (reduced) return setOpened(true);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOpened(true)));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  // One text size for every label, so the longest still fits its petal on one line
  const base = Math.max(minLabel, 8.4 * s);
  const chord = (2 * ((INNER + OUTER) / 2) * Math.sin(Math.PI / Math.max(count, 2)) - GAP - 8) * s;
  const longest = Math.max(...items.map(item => item.title.length), 1);
  const fontScale = Math.min(1, Math.max(0.72, chord / (longest * CAPS_WIDTH * base)));
  const labelSize = base * fontScale;

  const litItem = lit != null ? items[lit] : null;

  return (
    <div
      ref={ref}
      className={styles.wheel}
      data-open={opened || undefined}
      data-reduced={reduced || undefined}
      style={{
        ...style,
        '--d': `${diameter}px`,
        '--box': `${(diameter * BOX) / DESIGN}px`,
        '--label': `${labelSize}px`,
        '--symbol': `${Math.max(minLabel * 1.2, 13 * s)}px`,
        '--pill': `${Math.max(minLabel, 9 * s)}px`,
        '--s': s,
      }}
      role="group"
      aria-label={`${title} wheel${pageCount > 1 ? `, page ${page + 1} of ${pageCount}` : ''}`}
    >
      <div className={styles.glass} aria-hidden />
      <svg className={styles.art} viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden focusable="false">
        <defs>
          <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.05" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id={`${uid}-lilac`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#AD97F8" />
            <stop offset="0.5" stopColor="#B9A6FA" />
            <stop offset="1" stopColor="#C4B5FD" />
          </linearGradient>
          <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <g transform={`translate(${C} ${C})`}>
          {/* The disc, its bevel and a fine inner ring */}
          <circle r={DESIGN / 2} fill="rgb(46 43 61 / 0.72)" />
          <circle r={DESIGN / 2 - 0.8} fill="none" stroke={`url(#${uid}-rim)`} strokeWidth="1.6" />
          <circle r={DESIGN / 2 - 5} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="1" />
        </g>
        {items.map((item, index) => {
          const hot = index === lit;
          const d = petalPath(index, count, { inner: INNER, outer: OUTER, gap: GAP, corner: CORNER });
          const anchor = labelPoint(index, count);
          const pull = hot && !reduced ? lean(pointer, anchor) : { x: 0, y: 0 };
          const scale = hot ? (OUTER + SWELL) / OUTER : 1;
          return (
            <g
              key={item.id}
              className={styles.petal}
              data-hot={hot || undefined}
              data-disabled={item.disabled ? true : undefined}
              style={{
                transformOrigin: `${C}px ${C}px`,
                transform: `translate(${pull.x}px, ${pull.y}px) scale(${scale})`,
              }}
            >
              <g transform={`translate(${C} ${C})`}>
                <path d={d} className={styles.petalBase} fill="rgb(31 28 41)" />
                <path d={d} className={styles.sheen} fill="none" stroke={`url(#${uid}-sheen)`} strokeWidth="1" />
                <path d={d} className={styles.petalHot} fill={`url(#${uid}-lilac)`} />
              </g>
            </g>
          );
        })}
        <g transform={`translate(${C} ${C})`}>
          {/* A raised ring around a recessed well */}
          <circle r={WELL / 2} fill="rgb(69 64 87 / 0.85)" stroke={`url(#${uid}-rim)`} strokeWidth="1.2" />
          <circle r={(WELL / 2) * 0.84} fill="rgb(33 31 46 / 0.9)" stroke="rgb(255 255 255 / 0.07)" strokeWidth="1" />
          <rect
            x={-(WELL * 0.78) / 2}
            y={-Math.min(34, WELL * 0.38) / 2}
            width={WELL * 0.78}
            height={Math.min(34, WELL * 0.38)}
            rx={Math.min(34, WELL * 0.38) / 2}
            fill="rgb(31 28 41 / 0.95)"
            stroke={`url(#${uid}-sheen)`}
          />
          {pageCount > 1 &&
            Array.from({ length: pageCount }, (_, i) => (
              <circle
                key={i}
                cx={(i - (pageCount - 1) / 2) * 8}
                cy={WELL * 0.3}
                r="2"
                fill="#fff"
                opacity={i === page ? 0.95 : 0.3}
              />
            ))}
        </g>
      </svg>

      {/* Labels and their buttons, in HTML so the text is sharp and focusable */}
      <div className={styles.labels}>
        {items.map((item, index) => {
          const hot = index === lit;
          const anchor = labelPoint(index, count);
          const pull = hot && !reduced ? lean(pointer, anchor) : { x: 0, y: 0 };
          const k = hot ? (OUTER + SWELL) / OUTER : 1;
          const x = (C + (anchor.x + pull.x) * k) / BOX;
          const y = (C + (anchor.y + pull.y) * k) / BOX;
          return (
            <button
              key={item.id}
              type="button"
              className={styles.label}
              data-hot={hot || undefined}
              data-petal={index}
              aria-disabled={item.disabled ? true : undefined}
              aria-label={item.disabled ? `${item.title}, unavailable: ${item.disabled}` : item.title}
              title={item.disabled ?? undefined}
              tabIndex={index === (lit ?? 0) ? 0 : -1}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              onFocus={() => onFocusPetal(index)}
              onClick={() => onSelect(index)}
              onKeyDown={event => {
                const next = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
                if (next == null) return;
                event.preventDefault();
                const target = (index + next + count) % count;
                event.currentTarget.parentElement.querySelector(`[data-petal="${target}"]`)?.focus();
              }}
            >
              {item.icon && <Symbol name={item.icon} className={styles.symbol} />}
              <span className={styles.text}>{item.title}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.hub}>
        <span className={styles.pill} aria-live="polite">
          {litItem ? <span className={styles.pillCaps}>{litItem.title}</span> : centerText}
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
    </div>
  );
});

// The wheel's size in CSS pixels for a screen of `width` × `height`
export function wheelDiameter(width, height) {
  return Math.round(Math.min(height * 0.94, width * 0.9, Math.max(height * 0.62, 200)));
}

export const WHEEL_BOX_RATIO = BOX / DESIGN;
