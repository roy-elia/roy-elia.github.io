import { useEffect, useState } from 'react';
import styles from './coach.module.css';

// The coach the demos share: for the step a visitor is on, a ring round the one thing to use next and a popover
// attached beside it. A demo supplies `coach` ({ index, title, body, target, prefer }): `target` is a CSS selector
// inside `root`, `prefer` the sides to try for the popover. `desktop` is the screen the popover stays inside when the
// target is on it. The popover takes no clicks (it only points), so a demo puts its Hide tips control elsewhere.

// Shortcuts in the coach's words show as keycaps
// Combos first, so ⇧⌘V is one keycap, not three
// A PC's words count too (Shift, Ctrl, Alt), so the Iris tour can show the keys the visitor's own keyboard has
const KEY_RUN = /(Ctrl\+Shift\+V|Ctrl\+Shift\+C|Ctrl\+C|⌃⇧V|⌃⇧C|⇧⌘V|⇧⌘C|⌥⌘V|⌘V|⌘C|⌘A|Ctrl\+A|Ctrl\+V|⇧|⌘|⌃|⌥|\bShift\b|\bCtrl\b|\bAlt\b)/;
export function withKeys(text) {
  return text.split(KEY_RUN).map((part, i) =>
    KEY_RUN.test(part) ? (
      <kbd key={i} className={styles.coachKey}>
        {part}
      </kbd>
    ) : (
      part
    )
  );
}

export function Coach({ coach, total, docked = false, style, side, arrow, peek, cardRef, reduced, testId = 'coach' }) {
  const done = coach.index === -1;
  return (
    <aside
      ref={cardRef}
      className={styles.coach}
      style={style}
      data-docked={docked || undefined}
      data-side={side}
      data-peek={peek || undefined}
      data-reduced={reduced || undefined}
      aria-label="What to try next"
      data-testid={docked ? `${testId}-docked` : testId}
    >
      {!docked && arrow !== undefined && <span className={styles.coachArrow} style={{ '--arrow': `${arrow}px` }} aria-hidden="true" />}
      {/* The step count sits quietly at the title's end: one line to read, not a card with a footer */}
      <p className={styles.coachTitle}>
        <span>{withKeys(coach.title)}</span>
        <span className={styles.coachCount} aria-label={done ? 'Tour done' : `Step ${coach.index + 1} of ${total}`}>
          {done ? 'Done' : `${coach.index + 1} of ${total}`}
        </span>
      </p>
      {coach.body && <p className={styles.coachBody}>{withKeys(coach.body)}</p>}
    </aside>
  );
}

// Where the ring and the popover go: measured each frame while the coach is up (the shelf slides in, cards scroll,
// windows reflow), in the demo root's own coordinates. Sides are tried in the step's order; the first that fits wins.
const GAP = 12;
function place(t, cw, ch, bounds, prefer, aim = t) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  // The arrow points at `aim` (the ringed thing), which may sit inside the anchor the popover is placed beside
  const ax = aim.x + aim.w / 2;
  const ay = aim.y + aim.h / 2;
  const at = {
    below: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y + t.h + GAP, fits: t.y + t.h + GAP + ch <= bounds.b },
    above: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y - GAP - ch, fits: t.y - GAP - ch >= bounds.y },
    left: { x: t.x - GAP - cw, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x - GAP - cw >= bounds.x },
    right: { x: t.x + t.w + GAP, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x + t.w + GAP + cw <= bounds.r },
  };
  const side = prefer.find(s => at[s].fits) ?? prefer[0];
  const { x, y } = at[side];
  const vertical = side === 'below' || side === 'above';
  const arrow = vertical ? clamp(ax - x, 18, cw - 18) : clamp(ay - y, 16, ch - 16);
  return { x: Math.round(x), y: Math.round(y), side, arrow: Math.round(arrow) };
}

export function useCoachLayout({ on, coach, root, desktop, card }) {
  const [layout, setLayout] = useState(null);
  // A target may be a list of selectors: the first one on screen wins (a petal, else its wheel)
  const targets = coach?.target ? [].concat(coach.target) : [];
  const target = targets.join('|');
  const prefer = coach?.prefer?.join() ?? '';
  // `anchor`: place the popover beside this instead of the ringed target (a petal's whole wheel)
  const anchors = coach?.anchor ? [].concat(coach.anchor) : [];
  const anchor = anchors.join('|');
  // `dock`: the tip sits in this element's lower edge, clear of `avoid` (a busy screen like Finder), with no arrow.
  // `ring: false`: no ring (the demo marks the target itself, like a wheel's own glow)
  const dock = coach?.dock ?? '';
  const avoid = coach?.avoid ? [].concat(coach.avoid) : [];
  const noRing = coach?.ring === false;
  useEffect(() => {
    if (!on || !coach) {
      setLayout(null);
      return undefined;
    }
    let frame;
    let last = '';
    // The pointer, so the popover can fade when the visitor reaches for something under it
    const pointer = { x: -1, y: -1 };
    const onMove = event => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const rootEl = root.current;
      const deskEl = desktop.current;
      if (!rootEl || !deskEl) return;
      const rb = rootEl.getBoundingClientRect();
      const db = deskEl.getBoundingClientRect();
      const desk = { x: db.left - rb.left, y: db.top - rb.top, r: db.right - rb.left, b: db.bottom - rb.top };
      const el = targets.map(sel => rootEl.querySelector(sel)).find(Boolean);
      let ring = null;
      let t = null;
      if (el) {
        const b = el.getBoundingClientRect();
        t = { x: b.left - rb.left, y: b.top - rb.top, w: b.width, h: b.height };
        const inDesk = deskEl.contains(el);
        // A target scrolled out of the desktop (a card off the shelf's edge) gets no ring
        const visible = !inDesk || (t.x + t.w > desk.x && t.x < desk.r && t.y + t.h > desk.y && t.y < desk.b);
        if (b.width && visible && !noRing) {
          // data-coach-shape="round" (a radial wheel): a circle, whatever the element's own corners
          const round = el.getAttribute('data-coach-shape') === 'round';
          const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 6;
          // Drawn 3px outside the target and following its corners, as macOS draws a focus ring
          const o = 3;
          ring = {
            x: Math.round(t.x - o),
            y: Math.round(t.y - o),
            w: Math.round(t.w + o * 2),
            h: Math.round(t.h + o * 2),
            r: round ? Math.round((Math.min(t.w, t.h) + o * 2) / 2) : Math.min(Math.round(radius + o), 20),
          };
        }
      }
      const c = card.current;
      let pop = null;
      if (c) {
        const cw = c.offsetWidth;
        const ch = c.offsetHeight;
        const dockEl = dock && rootEl.querySelector(dock);
        if (dockEl) {
          const d = dockEl.getBoundingClientRect();
          const box = { x: d.left - rb.left, y: d.top - rb.top, r: d.right - rb.left, b: d.bottom - rb.top };
          const inset = 14;
          const y = box.b - ch - inset;
          const spots = [box.x + (box.r - box.x - cw) / 2, box.x + inset, box.r - cw - inset].map(x => ({ x, y }));
          const blockers = avoid
            .flatMap(sel => [...rootEl.querySelectorAll(sel)])
            .map(n => n.getBoundingClientRect())
            .filter(r => r.width)
            .map(r => ({ x: r.left - rb.left, y: r.top - rb.top, r: r.right - rb.left, b: r.bottom - rb.top }));
          // The first spot clear of every blocker; when none is (a big wheel on a small screen), the one that covers least
          const covered = spot =>
            blockers.reduce(
              (sum, r) => sum + Math.max(0, Math.min(spot.x + cw, r.r) - Math.max(spot.x, r.x)) * Math.max(0, Math.min(spot.y + ch, r.b) - Math.max(spot.y, r.y)),
              0
            );
          const spot = spots.find(s => covered(s) === 0) ?? spots.reduce((best, s) => (covered(s) < covered(best) ? s : best));
          pop = { x: Math.round(spot.x), y: Math.round(spot.y), docked: true };
        } else if (t && (ring || noRing)) {
          const inDesk = deskEl.contains(el);
          const pad = 10;
          const bounds = inDesk
            ? { x: desk.x + pad, y: desk.y + 30, r: desk.r - pad, b: desk.b - pad }
            : { x: pad, y: pad, r: rb.width - pad, b: rb.height - pad };
          const anchorEl = anchors.map(sel => rootEl.querySelector(sel)).find(Boolean);
          const ab = anchorEl?.getBoundingClientRect();
          const around = ab ? { x: ab.left - rb.left, y: ab.top - rb.top, w: ab.width, h: ab.height } : t;
          pop = place(around, cw, ch, bounds, coach.prefer ?? ['below'], t);
        } else {
          pop = { x: Math.round(desk.x + (desk.r - desk.x - cw) / 2), y: Math.round(desk.b - ch - 28) };
        }
      }
      if (pop && c) {
        const px = pointer.x - rb.left;
        const py = pointer.y - rb.top;
        pop.peek = px >= pop.x && px <= pop.x + c.offsetWidth && py >= pop.y && py <= pop.y + c.offsetHeight;
      }
      const next = JSON.stringify({ ring, pop });
      if (next !== last) {
        last = next;
        setLayout({ ring, pop });
      }
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', onMove);
    };
    // coach is a fresh object every render; its target and sides are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, target, prefer, anchor, dock, avoid.join('|'), noRing, coach?.title]);
  return layout;
}


// The popover, placed where useCoachLayout put it (hidden until it has been measured once)
export function CoachPopover({ coach, total, layout, busy, cardRef, reduced, testId }) {
  return (
    <Coach
      coach={coach}
      total={total}
      cardRef={cardRef}
      reduced={reduced}
      testId={testId}
      side={layout?.pop?.docked ? undefined : layout?.pop?.side}
      arrow={layout?.ring && !layout?.pop?.docked ? layout?.pop?.arrow : undefined}
      peek={layout?.pop?.peek}
      style={{
        transform: layout?.pop ? `translate(${layout.pop.x}px, ${layout.pop.y}px)` : undefined,
        visibility: layout?.pop ? undefined : 'hidden',
        opacity: busy ? 0 : undefined,
      }}
    />
  );
}

// The ring round the target; `busy` (a menu or a drag under way) fades it
export function CoachRing({ ring, target, busy, reduced, testId = 'coach-ring' }) {
  if (!ring) return null;
  return (
    <div
      // A new target gets a new ring that fades in where it is: a ring sliding across the screen read as a glitch
      key={[].concat(target ?? []).join('|')}
      className={styles.coachRing}
      data-testid={testId}
      data-target={[].concat(target ?? []).join('|')}
      data-busy={busy || undefined}
      data-reduced={reduced || undefined}
      aria-hidden="true"
      style={{
        transform: `translate(${ring.x}px, ${ring.y}px)`,
        width: ring.w,
        height: ring.h,
        borderRadius: ring.r,
      }}
    />
  );
}

// Phones: the screen has no room beside its windows, so the popover sits under it in the page's flow
export function CoachDock({ children }) {
  return <div className={styles.coachDock}>{children}</div>;
}

// True below the phone breakpoint the demos share
export function useNarrow(query = '(max-width: 767px)') {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setNarrow(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return narrow;
}
