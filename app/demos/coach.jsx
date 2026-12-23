import { useEffect, useRef, useState } from 'react';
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
// With `keep` rects (windows, the shelf), a spot that covers less of them wins instead: the popover may move to
// the far side of the target's own window, with its arrow still aimed at the target, rather than sit on top of
// what the visitor is reading or about to click.
const GAP = 12;
const SIDES = ['below', 'above', 'right', 'left'];
// Overlap this small (a window's shadowed corner) counts as none, so the step's preferred side still wins
const SLACK = 160;
const overlap = (a, b) =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));

function spotBeside(t, side, cw, ch, bounds) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const at = {
    below: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y + t.h + GAP, fits: t.y + t.h + GAP + ch <= bounds.b },
    above: { x: clamp(cx - cw / 2, bounds.x, bounds.r - cw), y: t.y - GAP - ch, fits: t.y - GAP - ch >= bounds.y },
    left: { x: t.x - GAP - cw, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x - GAP - cw >= bounds.x },
    right: { x: t.x + t.w + GAP, y: clamp(cy - ch / 2, bounds.y, bounds.b - ch), fits: t.x + t.w + GAP + cw <= bounds.r },
  };
  return at[side];
}

export function place(t, cw, ch, bounds, prefer, aim = t, keep = [], outer = [], busy = []) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  let best = null;
  if (!keep.length) {
    const side = prefer.find(s => spotBeside(t, s, cw, ch, bounds).fits) ?? prefer[0];
    best = { side, ...spotBeside(t, side, cw, ch, bounds) };
  } else {
    const ring = { x: aim.x - 6, y: aim.y - 6, r: aim.x + aim.w + 6, b: aim.y + aim.h + 6 };
    // Covering the target is the worst; then a control or a line of text; then a window's empty part
    const covers = box =>
      keep.reduce((sum, k) => sum + overlap(box, k), 0) +
      busy.reduce((sum, k) => sum + overlap(box, k), 0) * 4 +
      overlap(box, ring) * 40;
    const sides = [...prefer, ...SIDES.filter(s => !prefer.includes(s))];
    // The target first, in the step's order; then the box round it (its window), every side
    const candidates = [
      ...sides.map(side => ({ around: t, side })),
      ...outer.flatMap(box => SIDES.map(side => ({ around: box, side }))),
    ];
    candidates.forEach((c, order) => {
      const spot = spotBeside(c.around, c.side, cw, ch, bounds);
      if (!spot.fits) return;
      const covered = covers({ x: spot.x, y: spot.y, r: spot.x + cw, b: spot.y + ch });
      const cost = (covered <= SLACK ? 0 : covered) + order;
      if (!best || cost < best.cost) best = { cost, covered, side: c.side, ...spot };
    });
    // Nowhere beside it is clear (a crowded, narrow screen): the nearest quiet spot anywhere inside the bounds
    if (!best || best.covered > SLACK) {
      const ax = aim.x + aim.w / 2;
      const ay = aim.y + aim.h / 2;
      const far = spot => Math.hypot(spot.x + cw / 2 - ax, spot.y + ch / 2 - ay) * 12;
      if (best) best.cost = best.covered + far(best);
      const step = 12;
      for (let y = bounds.y; y <= bounds.b - ch; y += step) {
        for (let x = bounds.x; x <= bounds.r - cw; x += step) {
          const box = { x, y, r: x + cw, b: y + ch };
          const cost = covers(box) + far(box);
          if (!best || cost < best.cost) {
            const side =
              y >= ring.b ? 'below' : box.b <= ring.y ? 'above' : x >= ring.r ? 'right' : 'left';
            best = { cost, covered: cost, side, x, y };
          }
        }
      }
    }
    if (!best) best = { side: prefer[0], ...spotBeside(t, prefer[0], cw, ch, bounds) };
  }
  const { x, y, side } = best;
  // The arrow points at `aim` (the ringed thing), which may sit inside the box the popover is placed beside
  const ax = aim.x + aim.w / 2;
  const ay = aim.y + aim.h / 2;
  const vertical = side === 'below' || side === 'above';
  const arrow = vertical ? clamp(ax - x, 18, cw - 18) : clamp(ay - y, 16, ch - 16);
  return { x: Math.round(x), y: Math.round(y), side, arrow: Math.round(arrow) };
}

// `keep`: a selector for what the popover should not cover (windows, the shelf); without it, sides are tried in order
// `busy`: what inside those matters most (controls, lines of text)
// `idleMs`: with no pointer or key activity, measure only this often (0: every frame). Each measure forces a layout,
// which every frame of a demo's opening move made costly; anything that moves the targets starts with a pointer or a key
export function useCoachLayout({ on, coach, root, desktop, card, keep = '', busy = '', idleMs = 0 }) {
  const [layout, setLayout] = useState(null);
  // A target may be a list of selectors: the first one on screen wins (a petal, else its wheel)
  const targets = coach?.target ? [].concat(coach.target) : [];
  const target = targets.join('|');
  const prefer = coach?.prefer?.join() ?? '';
  // `anchor`: place the popover beside this instead of the ringed target (a petal's whole wheel)
  const anchors = coach?.anchor ? [].concat(coach.anchor) : [];
  const anchor = anchors.join('|');
  // `dock`: the tip sits in this element's lower edge, clear of `avoid` (a busy screen like Finder), with no arrow;
  // never on `shun` when the lower edge has no clear spot.
  // `ring: false`: no ring (the demo marks the target itself, like a wheel's own glow)
  const dock = coach?.dock ?? '';
  const avoid = coach?.avoid ? [].concat(coach.avoid) : [];
  const shun = coach?.shun ? [].concat(coach.shun) : [];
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
    let activeAt = performance.now();
    let measuredAt = -Infinity;
    const onMove = event => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      activeAt = performance.now();
    };
    const onActive = () => {
      activeAt = performance.now();
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onActive, { passive: true, capture: true });
    document.addEventListener('pointerup', onActive, { passive: true, capture: true });
    document.addEventListener('keydown', onActive, { capture: true });
    document.addEventListener('keyup', onActive, { capture: true });
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (idleMs) {
        const now = performance.now();
        // Busy for a second after the last input (a wheel springs open, a window slides in), then at idleMs
        if (now - activeAt > 1000 && now - measuredAt < idleMs) return;
        measuredAt = now;
      }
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
          // None of the three is clear (a wheel low in a short window): the lowest clear spot anywhere in the box,
          // so the tip never sits on the wheel or its "again for more" line; failing that, the one that covers least
          // `shun`: what it must never cover (the wheel); the rest of `avoid` may be covered least where it must
          let spot = spots.find(s => covered(s) === 0);
          if (!spot && shun.length) {
            const hard = shun
              .flatMap(sel => [...rootEl.querySelectorAll(sel)])
              .map(n => n.getBoundingClientRect())
              .filter(r => r.width)
              .map(r => ({ x: r.left - rb.left, y: r.top - rb.top, r: r.right - rb.left, b: r.bottom - rb.top }));
            const clear = s => hard.every(r => s.x + cw <= r.x || s.x >= r.r || s.y + ch <= r.y || s.y >= r.b);
            // Anywhere on the screen, lowest first: under a short window the wallpaper has room the window has not
            const step = 12;
            let best = null;
            for (let sy = desk.b - ch - inset; sy >= desk.y + inset; sy -= step) {
              for (let sx = desk.x + inset; sx <= desk.r - cw - inset; sx += step) {
                const s = { x: sx, y: sy };
                if (!clear(s)) continue;
                // Least covered, then nearest the middle of the dock
                const c = covered(s) + Math.abs(sx + cw / 2 - (box.x + box.r) / 2) / 1000;
                if (!best || c < best.c) best = { ...s, c };
              }
              if (best && best.c < 1) break;
            }
            spot = best ?? undefined;
          }
          spot ??= spots.reduce((best, s) => (covered(s) < covered(best) ? s : best));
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
          const rel = n => {
            const r = n.getBoundingClientRect();
            return { x: r.left - rb.left, y: r.top - rb.top, r: r.right - rb.left, b: r.bottom - rb.top, w: r.width, h: r.height };
          };
          // Only what shares the target's side counts: a step in the side panel leaves the screen in the background
          const sameSide = n => deskEl.contains(n) === inDesk;
          const home = keep && (anchorEl ?? el).closest(keep);
          const outer = home ? [rel(home)] : [];
          // `overBlank`: the popover may sit on other windows' empty space (still never on their text or controls),
          // to stay close to the thing it points at
          const kept = keep && !(coach.overBlank && home) ? [...rootEl.querySelectorAll(keep)].filter(n => n.offsetWidth && sameSide(n)).map(rel) : [];
          const keepRects = coach.overBlank && home ? outer : kept;
          const busyRects = keep && busy ? [...rootEl.querySelectorAll(busy)].filter(n => n.offsetWidth && n.closest(keep) && sameSide(n)).map(rel) : [];
          pop = place(around, cw, ch, bounds, coach.prefer ?? ['below'], t, keepRects, outer, busyRects);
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
      document.removeEventListener('pointerdown', onActive, { capture: true });
      document.removeEventListener('pointerup', onActive, { capture: true });
      document.removeEventListener('keydown', onActive, { capture: true });
      document.removeEventListener('keyup', onActive, { capture: true });
    };
    // coach is a fresh object every render; its target and sides are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, target, prefer, anchor, dock, avoid.join('|'), shun.join('|'), noRing, keep, busy, coach?.title, idleMs]);
  return layout;
}


// How long the last word of a tour stays before the demo puts its tips away by itself
const LAST_TIP_MS = 5000;

// The tour is over (`on`: its last tip is up): it goes after a while, or as soon as the visitor carries on in `area`
export function useLastTip({ on, area, onGone }) {
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (!on) return undefined;
    const el = area.current;
    const go = () => gone.current();
    const id = setTimeout(go, LAST_TIP_MS);
    el?.addEventListener('pointerdown', go);
    return () => {
      clearTimeout(id);
      el?.removeEventListener('pointerdown', go);
    };
  }, [on, area]);
}

// The popover, placed where useCoachLayout put it (hidden until it has been measured once)
export function CoachPopover({ coach, total, layout, busy, cardRef, reduced, testId }) {
  // Its first place is not a move: it fades in there, rather than slide over from the corner it was measured in
  const placed = Boolean(layout?.pop);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!placed) {
      setSettled(false);
      return undefined;
    }
    const id = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(id);
  }, [placed]);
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
        opacity: busy || !settled ? 0 : undefined,
        transition: settled ? undefined : 'none',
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
