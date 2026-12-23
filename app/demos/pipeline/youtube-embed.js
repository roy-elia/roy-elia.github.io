import { useEffect, useRef, useState } from 'react';

// YouTube's own codes for a video its owner keeps off other sites
const BLOCKED_ERRORS = [101, 150];
// Player states: unstarted, playing, paused, buffering and cued
const STATES = { '-1': 'idle', 1: 'playing', 2: 'idle', 3: 'buffering', 5: 'idle' };
// A loaded player that sits idle this long is waiting for a click of its own
const IDLE_MS = 3000;

// What a message from a YouTube player says: 'playing', 'buffering', 'idle' or 'blocked',
// else null
export function readPlayerMessage(raw) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (data?.event === 'onError')
    return BLOCKED_ERRORS.includes(Number(data.info?.errorCode ?? data.info))
      ? 'blocked'
      : null;
  const state =
    data?.info?.playerState ?? (data?.event === 'onStateChange' ? data.info : null);
  return STATES[state] ?? null;
}

// Follows an embedded player through its postMessage API, without loading YouTube's script.
// ready: what covers it can go, as it has been playing for `delay` ms, waits for a click
// (autoplay was refused), or said nothing for `timeout` ms after loading.
// blocked: the owner allows playback on YouTube only.
// The embed needs enablejsapi=1 and this page's origin in its address.
export function useEmbedState(on, { delay, timeout }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const fallback = useRef(null);

  useEffect(() => {
    if (!on) return undefined;
    let shown;
    let idle;
    const onMessage = event => {
      if (!ref.current || event.source !== ref.current.contentWindow) return;
      const news = readPlayerMessage(event.data);
      if (news === 'blocked') setBlocked(true);
      if (news === 'playing') shown ??= setTimeout(() => setReady(true), delay);
      if (news === 'idle') idle ??= setTimeout(() => setReady(true), IDLE_MS);
      else if (news) {
        clearTimeout(idle);
        idle = undefined;
      }
      // It is on its way, however slow: a black player would show no more than the cover
      if (news === 'buffering') clearTimeout(fallback.current);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(fallback.current);
      clearTimeout(shown);
      clearTimeout(idle);
    };
  }, [on, delay]);

  // For the iframe's onLoad. The player reports only to a page that says it is listening; until
  // the frame has loaded there is nothing under the cover to show, so the wait starts here.
  const listen = () => {
    ref.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: 'embed', channel: 'widget' }),
      '*'
    );
    clearTimeout(fallback.current);
    fallback.current = setTimeout(() => setReady(true), timeout);
  };

  return { ref, ready, blocked, listen };
}
