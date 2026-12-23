import { useLayoutEffect, useRef, useState } from 'react';
import styles from './pipeline-demo.module.css';

const FLIGHT_MS = 550;
// The picture stays a moment over the one it became, so no frame shows an empty slot
const HANDOVER_MS = 80;

const inside = (box, host) =>
  box.width > 0 &&
  box.top >= host.top - 1 &&
  box.bottom <= host.bottom + 1 &&
  box.top >= 0 &&
  box.bottom <= window.innerHeight;

// The published Short's picture, moving from the chat's message to the laptop's slot.
// start(id, onLand) -> false when it can't be seen making the trip (reduced motion, either
// end scrolled out of view): the slot then uncovers the picture itself.
// land(): skip to the end, for a visitor who scrolls or taps meanwhile.
export function useFlight(viewerRef) {
  const [trip, setTrip] = useState(null); // { key, src, box, from }
  const nodeRef = useRef(null);
  const landRef = useRef(null);

  const start = (id, onLand) => {
    const viewer = viewerRef.current;
    const from = viewer?.querySelector('[data-flight-from]');
    const to = viewer?.querySelector('[data-flight-to]');
    const picture = to?.querySelector('img');
    if (!from || !picture?.complete) return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const chat = from.closest('[role="log"]').getBoundingClientRect();
    const laptop = to.closest('[data-frame-screen]').getBoundingClientRect();
    // The message may have scrolled partly under the chat's header: leave from its edge
    const top = Math.min(Math.max(a.top, chat.top), chat.bottom - a.height);
    if (Math.abs(top - a.top) > chat.height / 2) return false;
    const leaves = { top, bottom: top + a.height, width: a.width };
    if (!inside(leaves, chat) || !inside(b, laptop)) return false;
    const host = viewer.getBoundingClientRect();
    const scale = a.height / b.height;
    landRef.current = onLand;
    setTrip({
      key: Date.now(),
      src: picture.currentSrc || picture.src,
      box: {
        left: b.left - host.left,
        top: b.top - host.top,
        width: b.width,
        height: b.height,
        borderRadius: getComputedStyle(to).borderRadius,
      },
      from: `translate(${a.left + (a.width - b.width * scale) / 2 - b.left}px, ${
        top - b.top
      }px) scale(${scale})`,
    });
    return true;
  };

  const animationRef = useRef(null);
  const land = () => animationRef.current?.finish();

  useLayoutEffect(() => {
    if (!trip) return undefined;
    let timer;
    const animation = nodeRef.current.animate(
      [{ transform: trip.from }, { transform: 'none' }],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'both' }
    );
    animationRef.current = animation;
    animation.onfinish = () => {
      animationRef.current = null;
      landRef.current?.();
      timer = setTimeout(() => setTrip(null), HANDOVER_MS);
    };
    return () => {
      animationRef.current = null;
      animation.cancel();
      clearTimeout(timer);
    };
  }, [trip]);

  const picture = trip && (
    <div
      key={trip.key}
      ref={nodeRef}
      className={styles.flight}
      style={trip.box}
      data-flight
      aria-hidden
    >
      <img src={trip.src} alt="" />
    </div>
  );

  return { start, land, picture };
}
