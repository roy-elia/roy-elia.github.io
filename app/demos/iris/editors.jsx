// Drawing on the visitor's own picture: boxes to cover or keep, or pen strokes.
// Everything is reported as shares (0 to 1) of the picture.
import { useRef, useState } from 'react';
import styles from './iris-desktop.module.css';

const clamp = n => Math.min(1, Math.max(0, n));
const boxOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
// A click without a drag still makes a box, so keyboard and quick taps work
const stamp = p => ({ x: clamp(p.x - 0.12), y: clamp(p.y - 0.075), w: 0.24, h: 0.15 });
const percent = box => ({ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` });

export function DrawSurface({ url, mode, boxes = [], strokes = [], color, label, onBox, onStroke }) {
  const ref = useRef(null);
  const [draft, setDraft] = useState(null); // points while the pointer is down

  const point = event => {
    const r = ref.current.getBoundingClientRect();
    return { x: clamp((event.clientX - r.left) / r.width), y: clamp((event.clientY - r.top) / r.height) };
  };
  const finish = points => {
    if (mode === 'pen') {
      onStroke({ color, points: points.length > 1 ? points : [points[0], { x: points[0].x + 0.004, y: points[0].y }] });
      return;
    }
    const box = boxOf(points[0], points[points.length - 1]);
    onBox(box.w < 0.02 || box.h < 0.02 ? stamp(points[0]) : box);
  };
  const shown = mode === 'pen' && draft ? [...strokes, { color, points: draft }] : strokes;
  const live = mode !== 'pen' && draft?.length > 1 ? boxOf(draft[0], draft[draft.length - 1]) : null;
  const all = live ? (mode === 'crop' ? [live] : [...boxes, live]) : boxes;

  return (
    <button
      ref={ref}
      type="button"
      className={styles.draw}
      aria-label={label}
      onPointerDown={event => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setDraft([point(event)]);
      }}
      onPointerMove={event => draft && setDraft([...draft, point(event)])}
      onPointerUp={event => {
        event.stopPropagation();
        if (draft) finish([...draft, point(event)]);
        setDraft(null);
      }}
      onPointerCancel={() => setDraft(null)}
      onClick={event => {
        event.stopPropagation();
        // Enter or Space: no pointer events ran
        if (event.detail === 0) finish([{ x: 0.5, y: 0.5 }]);
      }}
    >
      <img src={url} alt="" draggable={false} />
      {all.map((box, i) => (
        <span key={i} className={mode === 'crop' ? styles.cropRect : styles.drawBox} style={percent(box)} />
      ))}
      {shown.length > 0 && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
          {shown.map((stroke, i) => (
            <polyline key={i} points={stroke.points.map(p => `${p.x * 100},${p.y * 100}`).join(' ')} stroke={stroke.color} />
          ))}
        </svg>
      )}
    </button>
  );
}
