import { animate, cubicBezier, useMotionValue } from 'framer-motion';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '~/components/button';
import { DecoderText } from '~/components/decoder-text';
import { Heading } from '~/components/heading';
import { Icon } from '~/components/icon';
import { Loader } from '~/components/loader';
import { Text } from '~/components/text';
import { DemoErrorBoundary } from './demo-error-boundary';
import { releaseGateIfHeld } from './gate';
import { nextProject } from './next-project';
import { chooseTransition } from '~/components/dive/choose-transition';
import { createFrameMonitor } from '~/components/dive/frame-monitor';
import { setActiveScene } from '~/components/model/render-gate';
import { projects } from '~/content';
import { decodePoster, demos, posterFor, preloadDemo } from '~/demos';
import { screenStillFor } from '~/demos/posters';
import { logos } from '~/demos/logos';
import { useFocusTrap } from '~/hooks/useFocusTrap';
import { real } from '~/media';

// Loaded when the visitor asks to watch the real app (real-video.jsx)
const RealVideo = lazy(() => import('./real-video'));

// The pipeline's phone plays its real Telegram recording
const FOOTAGE_DEMOS = new Set(['iris', 'clipper', 'pipeline']);
import {
  CLOSE_MS,
  DIVE_EASE,
  DIVE_MS,
  EXPAND_MS,
  FADE_MS,
  coverRect,
  handoverProgress,
  lerpRect,
  rectTransform,
  unionRect,
  visibleRect,
} from './takeover-math';
import styles from './demo-takeover.module.css';

// While a demo is open no home scene may render: this id matches none of them
export const TAKEOVER_SCENE = 'takeover';
// The longest an opening waits for the demo's code before it starts to move
const READY_WAIT_MS = 250;
// How long past its own duration a move may run before it is landed without animation
const GUARD_MS = 1000;
// A fade waits less: it has no move to hide the wait behind
const FADE_WAIT_MS = 100;
// An Esc pressed after the click that opens a demo, but before the demo has rendered
// (a slow device), cancels that open. Only within this long of the click.
const EARLY_ESC_MS = 2000;
// Next: how long the old demo takes to fade out (.takeover[data-swap='out'] in the CSS), and
// how long the new one has the page to itself before its device is readied behind it
const SWAP_OUT_MS = 160;
const SWAP_SETTLE_MS = 500;
const DEVICE_POLL_MS = 150;
const DEVICE_POLL_MAX = 100;
const ease = cubicBezier(...DIVE_EASE);
const durations = { dive: DIVE_MS, expand: EXPAND_MS, fade: FADE_MS };
// The device frames a demo draws, for the dive to land on: Casa's and the pipeline's laptop
// and phone, and the one screen of Iris, Clipper and Chronolex (its live view; Quick try has
// no frame and grows from the device instead)
const LAPTOP_DEMOS = new Set(['iris', 'clipper', 'mais']);
const LANDING_WAIT_MS = 1500;
// Room for these demos to fill the window, all but the header: the laptop's screen becomes the
// visitor's own (data-fills, app/demos/fills.module.css). Smaller windows show it as a frame
const FILL_QUERY = '(min-width: 1280px) and (min-height: 600px)';
const fillsWindow = id => LAPTOP_DEMOS.has(id) && window.matchMedia(FILL_QUERY).matches;
// Leaving one runs the camera back out: quicker than going in, and off at once
const FILL_CLOSE_MS = 420;
const leaveEase = cubicBezier(0.4, 0, 0.2, 1);
const kindsFor = project => {
  if (project?.device === 'laptop-phone') return ['laptop', 'phone'];
  return LAPTOP_DEMOS.has(project?.id) ? ['laptop'] : null;
};

// useLayoutEffect warns during the build-time render
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Test probe only: window.__takeoverProbe.monitorTicks collects the times the frame
// monitor is fed, so a test can check the fallback against the spec's rule
const tickMonitor = (monitor, now) => {
  window.__takeoverProbe?.monitorTicks?.push(now);
  return monitor.tick(now);
};

const clamp01 = value => Math.min(1, Math.max(0, value));

// Whether a dive's frames that never settled (waitForSmoothFrames) already break the
// spec's rule, more than one frame over 50 ms in the first 200 ms, counted from the dive's
// first draw: that frame already shows the device at the window's size. A device that
// settles never gets here, so a one-off slow first frame cannot drop it.
const settleSaysDrop = times => {
  const monitor = createFrameMonitor();
  for (let index = 0; index < times.length; index += 1) {
    if (monitor.tick(times[index]) !== 'drop') continue;
    // Test probe only: the times the deciding monitor was fed
    window.__takeoverProbe?.monitorTicks?.push(...times.slice(0, index + 1));
    return true;
  }
  return false;
};

// Calls `go` once the page has drawn SMOOTH_FRAMES frames in a row on time, or after
// SETTLE_MAX_MS whatever happens: the costly first frames of a transition run before its
// clock starts. `cancelled` stops the wait. `go` gets the last frame's time, whether the
// frames settled, and the wait's start and frame times.
const SMOOTH_FRAMES = 2;
const SMOOTH_GAP_MS = 24;
const SETTLE_MAX_MS = 250;
// A close is a response to Esc or a click: it may hold less long before it moves
const CLOSE_SETTLE_MAX_MS = 200;
const waitForSmoothFrames = (go, cancelled, maxMs = SETTLE_MAX_MS) => {
  const start = performance.now();
  const times = [start];
  let last = null;
  let smooth = 0;
  const step = now => {
    if (cancelled()) return;
    times.push(now);
    if (last !== null) smooth = now - last <= SMOOTH_GAP_MS ? smooth + 1 : 0;
    last = now;
    const settled = smooth >= SMOOTH_FRAMES;
    if (settled || now - start >= maxMs) go(now, settled, times);
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

// Whether the visitor is moving focus with the keyboard. Only Tab counts: Esc (to close),
// a shortcut or a modifier key is not keyboard navigation, and must not bring back a ring
// after a demo that was opened and used with the mouse closes
let keyboardNav = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => (keyboardNav = false), true);
  window.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Tab') keyboardNav = true;
    },
    true
  );
}

// Focus `element` after a close. Keyboard navigators get the usual ring; everyone else
// gets focus back quietly (no ring) until the element loses focus or Tab is pressed
// Loads `url` into a frame without a new history entry. Setting src adds one to the tab's
// joint history: the demo's own close (history.back) then stepped into it, and WebKit sent
// the whole tab to about:blank when the next demo closed. Our frames are same-origin, so
// location.replace is allowed; src is the fallback for one that is not.
function replaceFrame(frame, url) {
  try {
    frame.contentWindow.location.replace(url);
  } catch {
    frame.src = url;
  }
}

// Pages a demo embeds that run on this page's own main thread: Casa's copies of the store,
// which run the store's scripts and apps. While they load (several seconds in Safari) they
// keep that thread busy, and every step of a close (the key, the router, the redraw) waits
// its turn behind them: Esc took 5-8 s to close Casa. Stopping them the moment a close is
// asked for drops their queued work. The frame marks the src to restore on a reopen, and
// its demo shows the page's still in its place (see pdp-viewer.module.css).
function stopEmbeddedPages(layer) {
  layer?.querySelectorAll('iframe[data-stop-on-close]').forEach(frame => {
    if (frame.dataset.stopped) return;
    frame.dataset.stopped = 'true';
    try {
      frame.contentWindow?.stop();
    } catch {
      // Not ours to stop: the navigation below still replaces it
    }
    replaceFrame(frame, 'about:blank');
  });
}

// A close turned back into an opening: load the stopped pages again
function resumeEmbeddedPages(layer) {
  layer?.querySelectorAll('iframe[data-stop-on-close][data-stopped]').forEach(frame => {
    delete frame.dataset.stopped;
    replaceFrame(frame, frame.dataset.stopOnClose);
  });
}

// Esc in full screen (the footage player) only leaves full screen, never the demo too. Chrome
// leaves full screen as it hands the page that same Esc, so one just after an exit counts too
let fullscreenExitAt = -Infinity;
if (typeof document !== 'undefined') {
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) fullscreenExitAt = performance.now();
  });
}
const escLeavesFullscreen = () => {
  if (document.fullscreenElement) {
    // Leave it here too, where the browser has not already
    document.exitFullscreen?.().catch(() => {});
    return true;
  }
  return performance.now() - fullscreenExitAt < 400;
};

function returnFocus(element) {
  if (keyboardNav) {
    element.focus({ preventScroll: true });
    return;
  }
  element.dataset.quietFocus = '';
  const clear = event => {
    if (event.type === 'keydown' && event.key !== 'Tab') return;
    delete element.dataset.quietFocus;
    element.removeEventListener('blur', clear);
    window.removeEventListener('keydown', clear, true);
  };
  element.addEventListener('blur', clear);
  window.addEventListener('keydown', clear, true);
  element.focus({ preventScroll: true, focusVisible: false });
}

// The still a laptop demo's screen shows while it moves (see `still` below), decoded before
// the move so its first paint does not decode it mid-crossfade
function decodeStill(project) {
  if (!LAPTOP_DEMOS.has(project?.id)) return Promise.resolve();
  const image = new Image();
  image.src = screenStillFor(project, fillsWindow(project.id));
  return image.decode().catch(() => {});
}

function measureViewport() {
  return {
    x: 0,
    y: 0,
    width: document.documentElement.clientWidth,
    height: window.innerHeight,
  };
}

// The rect a frame (laid out at `rect`, its screen at `screen`) takes when its screen
// is drawn at `target`
function screenToFrame(rect, screen, target, fills) {
  // A hidden screen measures 0 x 0: nothing to map, so the frame starts on the target itself
  if (!(screen?.width > 0 && screen?.height > 0)) return target;
  // A window-filling screen keeps the 3D screen's width and top edge
  if (fills) {
    const s = target.width / screen.width;
    return {
      x: target.x - (screen.x - rect.x) * s,
      y: target.y - (screen.y - rect.y) * s,
      width: rect.width * s,
      height: rect.height * s,
    };
  }
  // One scale on both axes, the screens' centres together: the frame is never stretched to
  // a target of another shape (the trigger button, a 3D screen of slightly other proportions)
  const s = Math.min(target.width / screen.width, target.height / screen.height);
  const cx = screen.x - rect.x + screen.width / 2;
  const cy = screen.y - rect.y + screen.height / 2;
  return {
    x: target.x + target.width / 2 - cx * s,
    y: target.y + target.height / 2 - cy * s,
    width: rect.width * s,
    height: rect.height * s,
  };
}

// Where a dive should land: the demo's laptop and phone screens. The camera puts the 3D
// laptop's screen on the first, and the 3D phone moves onto the second as it goes
function measureLanding(layer, kinds, fills) {
  if (!layer || !kinds) return null;
  const rects = kinds.map(kind =>
    screenRect(layer.querySelector(`[data-frame="${kind}"] [data-frame-screen]`))
  );
  if (rects.some(rect => !rect || rect.width <= 0 || rect.height <= 0)) return null;
  return { landing: { ...rects[0], fills }, followers: rects.slice(1) };
}

function elementRect(element) {
  if (!element?.isConnected) return null;
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

// A frame's screen without its borders: the laptop's menu-bar strip and the phone's status
// bar are top borders, and the 3D screens they stand for end below them. Scaled, so a frame
// mid-move (transformed) measures right too.
function screenRect(element) {
  const rect = elementRect(element);
  if (!rect || !element.offsetWidth || !element.offsetHeight) return rect;
  const sx = rect.width / element.offsetWidth;
  const sy = rect.height / element.offsetHeight;
  return {
    x: rect.x + element.clientLeft * sx,
    y: rect.y + element.clientTop * sy,
    width: element.clientWidth * sx,
    height: element.clientHeight * sy,
  };
}

export function DemoTakeover({ demoId, trigger = null, modelRef = null, onNext, onClose }) {
  const project = projects.find(item => item.id === demoId) ?? null;
  const [shownId, setShownId] = useState(null);
  const [phase, setPhase] = useState('closed');
  const [path, setPath] = useState(null);
  const [showReal, setShowReal] = useState(false);
  // The demo itself mounts once the opening has finished: its first render, and the work
  // it starts (Casa's live pages), would otherwise land in the middle of the move
  const [contentShown, setContentShown] = useState(false);
  // Moving to the next demo: 'out' while the old one fades, 'in' from then on
  const [swap, setSwap] = useState(null);
  // The demo's screen fills the window (FILL_QUERY)
  const [fills, setFills] = useState(false);
  const layerRef = useRef();
  const closeRef = useRef();
  const bodyRef = useRef();
  // The demo's chosen view ('Live', 'Quick try', ...): the footer's note follows it
  const [view, setView] = useState({ index: 0, label: null });
  const progress = useMotionValue(0);
  // Everything the running transition needs, kept out of React state
  const run = useRef({ phase: 'closed' });
  // The newest props, for work that outlives the render that started it (a queued reopen)
  const latest = useRef({});
  latest.current = { projectId: project?.id ?? null, trigger, modelRef };
  // The window's size, cached while a demo is up and refreshed on resize
  const getViewport = useCallback(() => run.current.viewport ?? measureViewport(), []);

  const shown = projects.find(item => item.id === shownId) ?? null;
  const Demo = shown ? demos[shown.id] : null;
  // These demos already play the real footage, so they need no "Watch it on a Mac" toggle
  const realClip = shown && !FOOTAGE_DEMOS.has(shown.id) ? real[shown.id] : null;
  const realLabel = 'Watch it on a Mac';

  const setFillsBoth = useCallback(id => {
    run.current.fills = fillsWindow(id);
    setFills(run.current.fills);
  }, []);

  const setPhaseBoth = useCallback(next => {
    run.current.phase = next;
    setPhase(next);
  }, []);

  // A layout change (a resize across the tablet breakpoint) can remount the device:
  // follow the project's current Model and button, and drop a dive whose scene is gone
  const syncHandle = useCallback(() => {
    const state = run.current;
    if (state.diving && !state.handle?.isMounted()) {
      state.diving = false;
      state.monitor = null;
      // Its unmount released the gate; keep every other scene paused
      setActiveScene(TAKEOVER_SCENE);
    }
    if (!state.diving) {
      const live = state.modelRef?.current;
      state.handle = live?.isMounted?.() ? live : null;
    }
    if (!state.trigger?.isConnected) {
      state.trigger = document.querySelector(`[data-device-button="${state.id}"]`);
    }
  }, []);

  // The device's screen in window coordinates: both screens' union for the laptop + phone
  const getDeviceRect = useCallback(() => {
    const { handle, twoScreens } = run.current;
    if (!handle) return null;
    if (!twoScreens) return handle.getScreenRect(0);
    return unionRect([handle.getScreenRect(0), handle.getScreenRect(1)]);
  }, []);

  // Casa's viewer marks its two frames; each grows out of its own screen
  const getFrames = useCallback(() => {
    const state = run.current;
    if (!state.handle || !state.frameKinds || !layerRef.current) return null;
    if (state.frames) return state.frames;
    const nodes = state.frameKinds.map(kind =>
      layerRef.current.querySelector(`[data-frame="${kind}"]`)
    );
    if (nodes.some(node => !node)) return null;
    // Measure the frames at their own size: the frames' demo can mount mid-expand, while the
    // layer is still scaled as one piece, and a frame measured inside that scale would start
    // off its 3D screen by the same factor
    layerRef.current.style.transform = '';
    layerRef.current.style.clipPath = '';
    state.frames = nodes.map(node => {
      node.style.transform = '';
      node.style.transformOrigin = '0 0';
      const rect = elementRect(node);
      const screen = screenRect(node.querySelector('[data-frame-screen]')) ?? rect;
      return { node, rect, screen };
    });
    return state.frames;
  }, []);

  const clearFrames = useCallback(() => {
    run.current.frames?.forEach(({ node }) => {
      node.style.transform = '';
      node.style.transformOrigin = '';
    });
    run.current.frames = null;
  }, []);

  // Draws the frames at `t` of the way from their screens (`from`) to their own place
  // Each frame starts with its own screen on the device's (screenToFrame), as the dive lands,
  // so a close ends screen on screen rather than with the whole laptop inside the 3D screen
  const drawFrames = useCallback((frames, from, t) => {
    frames.forEach(({ node, rect, screen }, index) => {
      const start = from[index]
        ? screenToFrame(rect, screen, from[index], run.current.fills)
        : rect;
      node.style.transform = rectTransform(lerpRect(start, rect, t), rect);
    });
  }, []);

  // One frame of the transition at linear time p (0 closed, 1 open)
  const draw = useCallback(
    p => {
      const state = run.current;
      const layer = layerRef.current;
      if (!layer) return;
      const viewport = getViewport();
      const style = layer.style;

      if (state.path === 'fade') {
        style.opacity = String(p);
        style.clipPath = '';
        style.transform = '';
        return;
      }

      if (state.path === 'expand') {
        const t = ease(p);
        // Fades in over the first 200 ms, and out over the last 200 ms of a close
        style.opacity = String(clamp01((p * EXPAND_MS) / 200));
        const frames = getFrames();
        // A laptop moving onto its 3D twin: the window around it (header, side panels,
        // controls, background) is gone in the first half of a close, so it never sits
        // half-faded over the page while the laptop travels; the laptop itself stays solid
        // until it is nearly on its twin, which shows the same still. An open runs it backwards
        if (frames && state.frameKinds?.length === 1) {
          style.opacity = String(clamp01(p / 0.2));
          style.setProperty('--chrome', String(clamp01((p - 0.6) / 0.35)));
        }
        if (frames) {
          style.clipPath = '';
          style.transform = '';
          drawFrames(frames, state.frameFrom, t);
        } else {
          // One scale on both axes plus a clip: text never squashes when the device's
          // shape differs from the window's
          const cover = coverRect(lerpRect(state.fromRect, viewport, t), viewport);
          style.transform = cover.transform;
          style.clipPath = cover.clipPath;
        }
        return;
      }

      // Dive: the camera moves; the demo takes over in the last 150 ms. It fades in
      // over the whole window on its solid background, never clipped to the screen:
      // a part-grown demo framed by the home page is two layouts on top of each other
      if (state.leaving) {
        // Out of a demo that fills the window: the camera pulls back, the live demo still on
        // the laptop's screen, and as the laptop comes back into view its own screen takes over
        const t = 1 - leaveEase(1 - p);
        state.handle.setDiveProgress(t, 0);
        const frame = getFrames()?.[0];
        const target = state.handle.getScreenRect(0);
        if (frame && target) {
          const { node, rect, screen } = frame;
          node.style.transform = rectTransform(screenToFrame(rect, screen, target, true), rect);
        }
        style.transform = '';
        style.clipPath = '';
        style.opacity = String(clamp01((t - 0.5) / 0.3));
        style.setProperty('--chrome', String(clamp01((p - 0.7) / 0.3)));
        return;
      }
      const t = ease(p);
      state.handle.setDiveProgress(t, 0);
      const h = handoverProgress(p);
      style.transform = '';
      style.clipPath = h <= 0 ? 'inset(50%)' : '';
      style.opacity = String(h);
      // A lone laptop landing on its 3D twin shows the very same picture, so it is solid at
      // once and only the window around it fades in: two copies of one screen crossfading a
      // few pixels apart read as doubled text
      if (state.landing && state.frameKinds?.length === 1 && h > 0) {
        style.opacity = '1';
        style.setProperty('--chrome', String(h));
      }
      // A dive that lands on the demo's own frames: each frame starts on its 3D screen,
      // where the camera has just put it, and settles into place as the demo fades in
      if (state.landing && h > 0) {
        const frames = getFrames();
        if (frames) {
          const s = h * h * (3 - 2 * h);
          frames.forEach(({ node, rect, screen }, index) => {
            const target = state.handle.getScreenRect(index);
            if (!target) return;
            node.style.transform = rectTransform(
              lerpRect(screenToFrame(rect, screen, target, state.fills), rect, s),
              rect
            );
          });
        }
      }
    },
    [drawFrames, getFrames, getViewport]
  );

  const clearLayerStyle = useCallback(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.style.opacity = '';
    layer.style.removeProperty('--chrome');
    layer.style.clipPath = '';
    layer.style.transform = '';
  }, []);

  const lockScroll = useCallback(() => {
    const { documentElement: html, body } = document;
    run.current.savedScroll = {
      html: html.style.overflow,
      body: body.style.overflow,
      gutter: html.style.scrollbarGutter,
    };
    // A gutter keeps the page from shifting sideways when the scrollbar goes
    html.style.scrollbarGutter = 'stable';
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
  }, []);

  const unlockScroll = useCallback(() => {
    const saved = run.current.savedScroll;
    if (!saved) return;
    const { documentElement: html, body } = document;
    html.style.overflow = saved.html;
    body.style.overflow = saved.body;
    html.style.scrollbarGutter = saved.gutter;
    run.current.savedScroll = null;
  }, []);

  // Point a reverse (or a fresh close) at the device where it is now
  const measureExpandFrom = useCallback(() => {
    const state = run.current;
    const viewport = getViewport();
    const device = getDeviceRect();
    if (visibleRect(device, viewport)) {
      state.fromRect = device;
      state.frameFrom = state.twoScreens
        ? [state.handle.getScreenRect(0), state.handle.getScreenRect(1)]
        : [device];
      return true;
    }
    const triggerRect = elementRect(state.trigger);
    if (visibleRect(triggerRect, viewport)) {
      state.fromRect = triggerRect;
      state.frameFrom = [triggerRect, triggerRect];
      return true;
    }
    return false;
  }, [getDeviceRect, getViewport]);

  const setRunPath = useCallback(next => {
    run.current.path = next;
    setPath(next);
  }, []);

  const finishClose = useCallback(() => {
    const state = run.current;
    state.anim?.stop();
    state.anim = null;
    syncHandle();
    // Another demo was asked for while this one closed: it opens right after
    const queued = latest.current.projectId;
    if (state.diving) {
      state.handle.setHidden(false);
      // The dived scene draws itself at rest now; the others wait (below)
      state.handle.endDive({ holdGate: TAKEOVER_SCENE });
      state.diving = false;
    }
    clearFrames();
    // Release the other scenes two frames later, once the demo is gone from the
    // screen: their first draws (shader compiles, texture uploads, and in software
    // compositing a canvas readback each) can block a frame for hundreds of ms, and
    // must not hold up the close itself. A queued demo keeps them paused throughout.
    if (!queued) {
      const seq = state.seq;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (run.current.seq === seq && run.current.phase === 'closed')
            setActiveScene(null);
        })
      );
    }
    unlockScroll();
    delete document.documentElement.dataset.diveFallback;
    window.removeEventListener('resize', state.onResize);
    state.viewport = null;
    state.frozenDive = false;
    state.leaving = false;
    const focusTarget = state.trigger?.isConnected
      ? state.trigger
      : document.querySelector(`[data-device-button="${state.id}"]`);
    setPhaseBoth('closed');
    setShownId(null);
    setContentShown(false);
    setRunPath(null);
    progress.set(0);
    if (queued) {
      state.startOpen(queued);
      return;
    }
    if (focusTarget) {
      if (!visibleRect(elementRect(focusTarget), getViewport())) {
        focusTarget.scrollIntoView({ block: 'center' });
      }
      returnFocus(focusTarget);
    }
  }, [
    clearFrames,
    getViewport,
    progress,
    setPhaseBoth,
    setRunPath,
    syncHandle,
    unlockScroll,
  ]);

  const finishOpen = useCallback(() => {
    const state = run.current;
    // A close that started this frame owns the transition now
    if (state.phase !== 'opening') return;
    state.anim?.stop();
    state.anim = null;
    syncHandle();
    if (state.diving && state.frozenDive) {
      // A dropped dive kept its last frame under the fade; the demo covers it now.
      // Land the camera two frames later, once the demo is on screen: endDive's resize
      // and full redraw can block a frame for 150+ ms on the slow device that dropped,
      // and must not hold up the open. A close before then lands it itself (reverse).
      const { seq } = state;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const live = run.current;
          if (live.seq !== seq || live.phase !== 'open' || !live.frozenDive) return;
          if (live.handle?.isMounted()) live.handle.endDive({ holdGate: TAKEOVER_SCENE });
          live.diving = false;
          live.frozenDive = false;
        })
      );
    } else if (state.diving) {
      // The demo covers the window: hide the canvas and stop even this scene
      state.handle.setHidden(true);
      setActiveScene(TAKEOVER_SCENE);
    }
    clearFrames();
    clearLayerStyle();
    setPhaseBoth('open');
    setContentShown(true);
  }, [clearFrames, clearLayerStyle, setPhaseBoth, syncHandle]);

  // Animate progress to `target` from wherever it is now, at the path's speed
  const tween = useCallback(
    (target, onComplete, duration) => {
      const state = run.current;
      state.anim?.stop();
      clearTimeout(state.guard);
      const from = progress.get();
      // Test probe only: timeScale slows every move, so a test can act mid-move on a busy machine
      const ms =
        (duration ?? durations[state.path] * Math.abs(target - from)) *
        (window.__takeoverProbe?.timeScale ?? 1);
      // Test probe only: tweens records each move, so a test can check its length, not the clock
      window.__takeoverProbe?.tweens?.push({ target, from, ms });
      if (ms <= 0) {
        state.anim = null;
        progress.set(target);
        draw(target);
        onComplete();
        return;
      }
      let lastTick = performance.now();
      const anim = animate(progress, target, {
        duration: ms / 1000,
        ease: 'linear',
        onUpdate: value => {
          lastTick = performance.now();
          const live = run.current;
          try {
            if (live.path === 'dive' && live.phase === 'opening') {
              if (!live.handle?.isMounted()) {
                live.dropToFade(value, 'gone');
                return;
              }
              if (
                live.monitor &&
                tickMonitor(live.monitor, performance.now()) === 'drop'
              ) {
                live.dropToFade(value, 'drop');
                return;
              }
            }
            draw(value);
          } catch (error) {
            // Never leave the page stuck mid-transition: land on the end state
            console.error(error);
            live.anim?.stop();
            onComplete();
          }
        },
        onComplete: () => {
          clearTimeout(run.current.guard);
          onComplete();
        },
      });
      state.anim = anim;
      // framer-motion runs every animation from one frame loop, and a throw in any of its
      // callbacks (anywhere on the page) stops that loop for good. Never leave the demo
      // half-open behind it: if this move has not ended well after its time, land it.
      // A busy main thread (a cold first open: the demo's code, the poster's decode) delays
      // this timer and the move's frames alike, so the timer alone cannot tell a slow move
      // from a dead loop. Before landing it, give the loop two frames to show it still runs:
      // a live loop ticks (or completes) in them, a dead one does not.
      const land = () => {
        const live = run.current;
        if (live.anim !== anim) return;
        console.warn(
          'demo-takeover: the transition stalled, finishing it without animation'
        );
        anim.stop();
        live.anim = null;
        progress.set(target);
        draw(target);
        onComplete();
      };
      const check = () => {
        if (run.current.anim !== anim) return;
        const mark = lastTick;
        // A hidden tab draws no frames: land it after a while all the same
        const fallback = setTimeout(land, GUARD_MS);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            clearTimeout(fallback);
            if (run.current.anim !== anim) return;
            if (lastTick > mark) state.guard = setTimeout(check, GUARD_MS);
            else land();
          })
        );
      };
      state.guard = setTimeout(check, ms + GUARD_MS);
    },
    [draw, progress]
  );

  // This device cannot keep up with the dive: stop the camera where it is and fade the
  // demo in over it. Growing the demo out of the screen instead would draw it part-grown
  // over the home page, at the very moment this device is struggling to draw at all.
  const dropToFade = useCallback(
    (value, reason) => {
      const state = run.current;
      state.anim?.stop();
      state.anim = null;
      const mounted = state.handle?.isMounted();
      // The canvas keeps the dive's last frame (no device-at-rest flash) and stops
      // drawing; the camera lands once the demo covers it (finishOpen)
      setActiveScene(TAKEOVER_SCENE);
      if (mounted) state.frozenDive = true;
      else state.diving = false;
      state.monitor = null;
      syncHandle();
      if (reason === 'drop') document.documentElement.dataset.diveFallback = 'fade';
      setRunPath('fade');
      clearFrames();
      progress.set(0);
      draw(0);
      tween(1, finishOpen, Math.min(FADE_MS, DIVE_MS * (1 - value)));
    },
    [clearFrames, draw, finishOpen, progress, setRunPath, syncHandle, tween]
  );

  // Test probe only (window.__takeoverProbe): seek the transition by hand
  const exposeProbe = useCallback(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.__takeover = {
      seek: p => {
        run.current.anim?.stop();
        run.current.anim = null;
        run.current.monitor = null;
        progress.set(p);
        draw(p);
      },
      finish: () => tween(1, finishOpen),
      close: () => tween(0, finishClose),
    };
  }, [draw, finishClose, finishOpen, progress, tween]);

  const startOpen = useCallback(
    id => {
      const state = run.current;
      const seq = (state.seq ?? 0) + 1;
      const project = projects.find(item => item.id === id);
      const { trigger, modelRef } = latest.current;
      const handle = modelRef?.current ?? null;
      Object.assign(state, {
        seq,
        id,
        trigger,
        modelRef,
        handle: handle?.isMounted?.() ? handle : null,
        twoScreens: project?.device === 'laptop-phone',
        frameKinds: kindsFor(project),
        frames: null,
        monitor: null,
        diving: false,
        resized: false,
        closeRequested: false,
        frozenDive: false,
        moved: false,
        leaving: false,
        landing: null,
        viewport: measureViewport(),
        dropToFade,
      });

      lockScroll();
      setActiveScene(TAKEOVER_SCENE);
      state.onResize = () => {
        run.current.resized = true;
        run.current.frames = null;
        run.current.viewport = measureViewport();
        setFillsBoth(run.current.id);
      };
      setFillsBoth(id);
      window.addEventListener('resize', state.onResize);

      const viewport = getViewport();
      let next = chooseTransition({
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        viewportWidth: viewport.width,
        webgl: !!state.handle,
      });
      // Dive only into a device that has finished its reveal and is on screen
      if (
        next === 'dive' &&
        !(state.handle.isReady() && visibleRect(getDeviceRect(), viewport))
      ) {
        next = 'expand';
      }
      if (next === 'expand' && !measureExpandFrom()) next = 'fade';

      setRunPath(next);
      setShowReal(false);
      setSwap(null);
      setContentShown(false);
      setShownId(id);
      setPhaseBoth('opening');
      progress.set(0);

      // A dive or an expand waits (briefly) for the demo's code, so that its download and
      // parse do not land mid-move; a fade starts at once. The demo mounts at the end.
      // The poster is decoded up front too, so the demo never fades in as an empty
      // (or, under a dark demo, black) window while its image loads
      const ready = Promise.race([
        Promise.all([
          preloadDemo(id),
          decodePoster(id),
          decodeStill(project),
          // The laptop's screen turns into the demo's first view on the way in
          next === 'dive' &&
            LAPTOP_DEMOS.has(id) &&
            state.handle.prepareStill(screenStillFor(project, state.fills))?.catch(() => {}),
        ]),
        new Promise(resolve =>
          setTimeout(resolve, next === 'fade' ? FADE_WAIT_MS : READY_WAIT_MS)
        ),
      ]);

      // How long a dive may wait, camera still at rest, for the demo's frames to mount: its
      // code can still be loading on a slow device, and without them the dive cannot land on
      // the demo's screen and flies past it instead
      let landBy = 0;
      const begin = () => {
        const live = run.current;
        if (live.seq !== seq || live.phase !== 'opening') return;
        if (live.path === 'dive') {
          syncHandle();
          if (!live.handle) {
            setRunPath(measureExpandFrom() ? 'expand' : 'fade');
            tween(1, finishOpen);
            return;
          }
          // A demo with device frames lands the dive on its own frames, which mount (at
          // rest, nothing live) with the opening: give them a few frames to render. The
          // camera then stops with the 3D screen exactly on the demo's screen, so the move
          // zooms into the demo instead of past it.
          let target = null;
          if (live.frameKinds) {
            target = measureLanding(layerRef.current, live.frameKinds, live.fills);
            landBy ||= performance.now() + LANDING_WAIT_MS;
            if (!target && performance.now() < landBy) {
              requestAnimationFrame(begin);
              return;
            }
          }
          live.landing = target?.landing ?? null;
          live.handle.beginDive(target ?? {});
          live.diving = true;
          // Frame 0 of the dive looks exactly like the device at rest. Its one-off costs
          // (the canvas resized to the window, the demo's layout and first raster) land
          // here, before the move's clock starts, so they never show as a jump mid-move
          // or make the monitor give up on a device that keeps up fine afterwards.
          draw(0);
        }
        // Test probe only: hold at the start so a test can step through the move
        if (window.__takeoverProbe?.hold) {
          exposeProbe();
          return;
        }
        if (live.path !== 'dive') {
          tween(1, finishOpen);
          return;
        }
        waitForSmoothFrames(
          (frameNow, smooth, times) => {
            const settled = run.current;
            if (
              settled.seq !== seq ||
              settled.phase !== 'opening' ||
              settled.path !== 'dive'
            )
              return;
            // Test probe only: noDrop keeps the dive on a loaded test machine, for tests
            // about the dive itself rather than the slow-device fade
            if (!window.__takeoverProbe?.noDrop) {
              // Already too slow before the move: fade now, instead of drawing a first
              // moving frame (another full-window draw, 100-600 ms on a device this slow)
              // only for the monitor to see it fail
              if (!smooth && settleSaysDrop(times)) {
                settled.dropToFade(0, 'drop');
                return;
              }
              settled.monitor = createFrameMonitor();
              tickMonitor(settled.monitor, frameNow);
            }
            tween(1, finishOpen);
          },
          () => run.current.seq !== seq
        );
      };
      ready.then(() => requestAnimationFrame(begin));

      // Esc already pressed since the click that opened this: close it again
      const { lastActivationAt: clickAt, lastEscapeAt: escAt } = state;
      state.lastEscapeAt = 0;
      if (clickAt && escAt > clickAt && performance.now() - clickAt < EARLY_ESC_MS) {
        setTimeout(() => {
          if (run.current.seq === seq) run.current.requestClose?.();
        });
      }
    },
    [
      draw,
      dropToFade,
      exposeProbe,
      finishOpen,
      getDeviceRect,
      getViewport,
      lockScroll,
      measureExpandFrom,
      progress,
      setFillsBoth,
      setPhaseBoth,
      setRunPath,
      syncHandle,
      tween,
    ]
  );
  run.current.startOpen = startOpen;

  // The page behind, on the section the open demo belongs to
  const scrollToDevice = useCallback(() => {
    run.current.trigger?.closest('section')?.scrollIntoView();
  }, []);

  // Another demo in the place of the open one. The first demo's device lands at rest, and
  // the new demo gets its own device to close into.
  const swapTo = useCallback(
    id => {
      const state = run.current;
      // Asked for mid-opening (never by the Next link): land that first
      if (state.phase === 'opening') finishOpen();
      if (state.diving && state.handle?.isMounted()) {
        state.handle.setHidden(false);
        state.handle.endDive({ holdGate: TAKEOVER_SCENE });
      }
      setActiveScene(TAKEOVER_SCENE);
      const seq = (state.seq ?? 0) + 1;
      const project = projects.find(item => item.id === id);
      Object.assign(state, {
        seq,
        id,
        trigger: latest.current.trigger,
        modelRef: latest.current.modelRef,
        twoScreens: project?.device === 'laptop-phone',
        frameKinds: kindsFor(project),
        frames: null,
        diving: false,
        frozenDive: false,
        moved: true,
      });
      syncHandle();
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setRunPath(still ? 'fade' : 'expand');
      setFillsBoth(id);
      setShowReal(false);
      setShownId(id);
      setSwap('in');
      bodyRef.current?.scrollTo(0, 0);

      // Once the new demo is in, bring its section behind it and let that one scene draw
      // until its device stands: the demo then closes into a device, not an empty stage
      let polls = 0;
      const ready = () => {
        const live = run.current;
        if (live.seq !== seq || live.phase !== 'open') return;
        if (polls === 0) scrollToDevice();
        syncHandle();
        const done = live.handle?.isReady() || polls >= DEVICE_POLL_MAX;
        setActiveScene(done || !live.handle ? TAKEOVER_SCENE : live.handle.sceneId);
        polls += 1;
        if (!done) setTimeout(ready, DEVICE_POLL_MS);
      };
      setTimeout(ready, SWAP_SETTLE_MS);
    },
    [finishOpen, scrollToDevice, setFillsBoth, setRunPath, syncHandle]
  );

  const requestNext = event => {
    // A new tab or window is the browser's to open
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const state = run.current;
    if (state.phase !== 'open' || state.closeRequested || swap === 'out') return;
    const { seq } = state;
    const { id } = nextProject(state.id);
    setSwap('out');
    // The new demo's code gets the length of the fade, and a little more, to arrive
    Promise.all([
      new Promise(resolve => setTimeout(resolve, SWAP_OUT_MS)),
      Promise.race([
        preloadDemo(id),
        new Promise(resolve => setTimeout(resolve, READY_WAIT_MS)),
      ]),
    ]).then(() => {
      if (state.seq === seq && !state.closeRequested) onNext(id);
    });
  };

  const startClose = useCallback(() => {
    const state = run.current;
    const wasOpen = state.phase === 'open';
    const seq = (state.seq ?? 0) + 1;
    state.seq = seq;
    state.monitor = null;
    // Back and the router reach here without requestClose
    stopEmbeddedPages(layerRef.current);
    // A Next cut short: its demo is whole again, for the close and for a Forward after it
    setSwap(current => (current === 'out' ? null : current));
    setPhaseBoth('closing');

    // Not moving yet (still waiting on the demo's code): nothing to reverse
    if (!state.anim && !wasOpen) {
      finishClose();
      return;
    }
    // Stop the opening now: left running, it could finish (and claim 'open') before
    // the deferred reverse below gets its frame
    state.anim?.stop();
    state.anim = null;

    // Back is a POP: the router restores the page's scroll after this commit. Measure
    // the device on the next frame, once the page sits where the close will land.
    requestAnimationFrame(() => {
      if (run.current.seq !== seq || run.current.phase !== 'closing') return;
      run.current.reverse(wasOpen);
    });
  }, [finishClose, setPhaseBoth]);

  // The second half of startClose, a frame later; rebuilt each render, read through run
  run.current.reverse = wasOpen => {
    const state = run.current;
    syncHandle();
    // Back restores the scroll of the device first opened: the demo closes into its own
    if (wasOpen && state.moved) scrollToDevice();
    // The window may have changed size: put the device on screen before measuring it
    if (wasOpen && state.resized && state.trigger) {
      if (!visibleRect(elementRect(state.trigger), getViewport())) {
        state.trigger.scrollIntoView({ block: 'center' });
      }
    }
    // A demo that filled the window leaves as it came: the camera pulls back out of the
    // laptop. One opened without a dive (a link, Next) puts the camera there first
    if (wasOpen && state.fills && !state.frozenDive && state.handle?.isReady() && state.path !== 'fade') {
      const { handle } = state;
      if (state.diving && (state.resized || state.moved)) {
        handle.endDive({ holdGate: TAKEOVER_SCENE });
        state.diving = false;
      }
      const target = measureLanding(layerRef.current, state.frameKinds, true);
      if (!state.diving && target && visibleRect(getDeviceRect(), getViewport())) {
        handle.beginDive(target);
        state.diving = true;
      }
      if (state.diving) {
        state.leaving = true;
        setRunPath('dive');
        setActiveScene(handle.sceneId);
        handle.setHidden(false);
      }
    }
    // A finished or dropped dive: land the camera at rest under the demo, then shrink
    // the demo back into the device in 2D. Running the camera backwards instead draws
    // the device huge across the section's text for most of the close.
    if (state.frozenDive || (wasOpen && state.diving && !state.leaving)) {
      state.handle.setHidden(false);
      state.handle.endDive({ holdGate: TAKEOVER_SCENE });
      state.diving = false;
      state.frozenDive = false;
      const found = measureExpandFrom();
      if (wasOpen) setRunPath(found ? 'expand' : 'fade');
    }
    // The dived scene was remounted under the demo: close in 2D instead
    if (state.path === 'dive' && !state.diving) setRunPath('expand');

    if (wasOpen) {
      if (run.current.path === 'expand' && !measureExpandFrom()) setRunPath('fade');
      progress.set(1);
      try {
        draw(1);
      } catch (error) {
        console.error(error);
        finishClose();
        return;
      }
    }
    if (window.__takeoverProbe?.holdClose) {
      if (layerRef.current) layerRef.current.dataset.probeHeld = 'close';
      return;
    }
    const duration = !wasOpen
      ? undefined
      : state.leaving
        ? FILL_CLOSE_MS
        : run.current.path === 'expand'
          ? CLOSE_MS
          : undefined;
    if (!wasOpen) {
      tween(0, finishClose, duration);
      return;
    }
    // The demo sits whole on screen while the canvas lands back in its slot; the shrink
    // starts once the page draws smoothly again, so that work never shows as a stutter
    const seq = state.seq;
    waitForSmoothFrames(
      () => {
        const live = run.current;
        if (live.seq !== seq || live.phase !== 'closing') return;
        tween(0, finishClose, duration);
      },
      () => run.current.seq !== seq,
      CLOSE_SETTLE_MAX_MS
    );
  };

  // The URL drives open and closed: a click, Back, Forward or a /?demo= link
  useClientLayoutEffect(() => {
    const state = run.current;
    if (project) {
      if (state.phase === 'closed') {
        startOpen(project.id);
      } else if (state.phase === 'closing' && state.id === project.id) {
        // Forward mid-close: run the same path open again from here
        state.seq = (state.seq ?? 0) + 1;
        state.closeRequested = false;
        resumeEmbeddedPages(layerRef.current);
        setPhaseBoth('opening');
        if (state.diving) {
          setActiveScene(state.handle.sceneId);
          state.monitor = null;
        }
        tween(1, finishOpen);
      } else if (state.phase !== 'closing' && state.id !== project.id) {
        // While closing, another id waits for finishClose, which opens it next
        swapTo(project.id);
      }
    } else if (state.phase === 'opening' || state.phase === 'open') {
      const pending = window.__takeoverProbe?.deferClose && layerRef.current?.__takeover;
      // Test probe only: hand the close to the test to start at a chosen moment
      if (pending) pending.pendingClose = startClose;
      else startClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  // A demo reached without the zoom (a link, Next) still closes with it: its laptop gets the
  // demo's first view too, or its own picture showed under the closing demo
  useEffect(() => {
    if (phase !== 'open' || !fills || !shownId) return;
    let timer;
    const prepare = () => {
      syncHandle();
      const { handle } = run.current;
      if (handle?.isReady()) {
        handle.prepareStill(screenStillFor({ id: shownId }, true))?.catch(() => {});
      } else {
        timer = setTimeout(prepare, 500);
      }
    };
    timer = setTimeout(prepare, 500);
    return () => clearTimeout(timer);
  }, [fills, phase, shownId, syncHandle]);

  // The first frame of an opening is drawn before it paints
  useClientLayoutEffect(() => {
    if (phase === 'opening' && progress.get() === 0) draw(0);
  }, [draw, phase, progress, shownId]);

  useEffect(() => {
    if (phase === 'open' && window.__takeoverProbe) exposeProbe();
  }, [exposeProbe, phase]);

  // Focus moves into the demo as it opens, and is checked again once it is open: if it is
  // still on a control of the page behind (the trigger, or the device a second click went
  // to), it comes in. Focus on <body> stays: a click on the demo's plain content puts it
  // there, and Esc and Tab still reach the dialog from there.
  useEffect(() => {
    if (phase !== 'opening' && phase !== 'open') return;
    const layer = layerRef.current;
    const active = document.activeElement;
    const outside = active && active !== document.body && !layer?.contains(active);
    if (phase === 'opening' || outside) closeRef.current?.focus({ preventScroll: true });
  }, [phase]);

  // The stage: the space between the header and the footer that a demo may fill. Its size is
  // --stage-w and --stage-h on the body (px), so a demo can size its frames by the room it
  // really has (100dvh counts the header, the footer note and a phone's bars too)
  useClientLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === 'undefined') return;
    const set = () => {
      body.style.setProperty('--stage-w', `${body.clientWidth}px`);
      body.style.setProperty('--stage-h', `${body.clientHeight}px`);
    };
    set();
    const observer = new ResizeObserver(set);
    observer.observe(body);
    return () => observer.disconnect();
  }, [shownId, showReal]);

  // The demo's view switch (role=group, aria-label=View): which of its buttons is pressed
  useClientLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer || !shownId) return;
    const read = () => {
      const buttons = [
        ...layer.querySelectorAll('[role="group"][aria-label="View"] > [aria-pressed]'),
      ];
      const index = buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true');
      const label = index >= 0 ? buttons[index].textContent.trim() : null;
      setView(current =>
        current.index === index && current.label === label ? current : { index, label }
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(layer, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-pressed'],
    });
    return () => observer.disconnect();
  }, [shownId]);

  // Once open, everything outside the demo is inert (screen readers and pointers included).
  // Not while opening: a second click on the device mid-dive closes it.
  useEffect(() => {
    if (phase !== 'open') return;
    const made = [];
    for (
      let node = layerRef.current;
      node && node !== document.body;
      node = node.parentElement
    ) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling === node || sibling.inert || sibling.tagName === 'SCRIPT') continue;
        sibling.inert = true;
        made.push(sibling);
      }
    }
    return () => made.forEach(element => (element.inert = false));
  }, [phase]);

  // Leaving the home route mid-transition: put everything back
  useEffect(() => {
    const state = run.current;
    return () => {
      // Cancels a deferred reverse or a pending opening frame
      state.seq = (state.seq ?? 0) + 1;
      state.anim?.stop();
      clearTimeout(state.guard);
      if (state.diving && state.handle?.isMounted()) {
        state.handle.setHidden(false);
        state.handle.endDive();
      }
      // Also covers a release still pending from finishClose (the seq bump cancels it).
      // Only a gate the takeover holds: never one another owner has taken since.
      const drawing = state.diving || state.moved;
      releaseGateIfHeld([TAKEOVER_SCENE, drawing ? state.handle?.sceneId : null]);
      if (state.phase !== 'closed') {
        delete document.documentElement.dataset.diveFallback;
        window.removeEventListener('resize', state.onResize);
        const { documentElement: html, body } = document;
        if (state.savedScroll) {
          html.style.overflow = state.savedScroll.html;
          body.style.overflow = state.savedScroll.body;
          html.style.scrollbarGutter = state.savedScroll.gutter;
        }
      }
    };
  }, []);

  const requestClose = useCallback(() => {
    const state = run.current;
    if (state.closeRequested) return;
    if (state.phase !== 'opening' && state.phase !== 'open') return;
    state.closeRequested = true;
    stopEmbeddedPages(layerRef.current);
    onClose();
  }, [onClose]);

  run.current.requestClose = requestClose;

  const escape = useCallback(() => {
    if (!escLeavesFullscreen()) requestClose();
  }, [requestClose]);
  // Not while closing: the close hands focus back to the page, which the trap would undo
  useFocusTrap(layerRef, {
    active: phase === 'opening' || phase === 'open',
    onEscape: escape,
    // Closed already, though not rendered yet: focus is on its way back to the device
    released: () => run.current.phase === 'closed',
  });

  // The focus trap only listens once a demo has rendered as open. Note the clicks that open
  // demos and any Esc in between, so startOpen can honor an Esc that came first, and close
  // on an Esc that lands after startOpen but before that render.
  useEffect(() => {
    const onClick = () => {
      run.current.lastActivationAt = performance.now();
    };
    const onKeyDown = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || escLeavesFullscreen())
        return;
      if (run.current.phase === 'closed') run.current.lastEscapeAt = performance.now();
      // startOpen has begun but the trap only listens after the next render: close here
      // (requestClose ignores the trap's second call for the same Esc)
      else run.current.requestClose?.();
    };
    // On window as well: a key that skipped the document's listeners (dispatched on window,
    // or a listener that was mid-swap) still closes. requestClose ignores a second call.
    const onWindowKeyDown = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (run.current.phase !== 'opening' && run.current.phase !== 'open') return;
      if (escLeavesFullscreen()) return;
      run.current.requestClose?.();
    };
    // Keys pressed inside an embedded page never reach this document. A same-origin page
    // (Casa's store copies) can be listened to directly; a cross-origin one posts its own
    // message (mais-viewer.jsx). Hooked when focus moves into the frame.
    const hooked = new WeakSet();
    const onFrameKeyDown = event => {
      if (event.key !== 'Escape') return;
      // After the page's own handlers (a store drawer closing on Esc prevents it)
      setTimeout(() => {
        if (event.defaultPrevented) return;
        if (run.current.phase !== 'opening' && run.current.phase !== 'open') return;
        if (escLeavesFullscreen()) return;
        run.current.requestClose?.();
      });
    };
    const hookFrame = () => {
      const frame = document.activeElement;
      if (frame?.tagName !== 'IFRAME' || !layerRef.current?.contains(frame)) return;
      // Each page the frame loads is a new document: hook the one in it now
      let doc = null;
      try {
        // Throws for a cross-origin page
        doc = frame.contentDocument;
      } catch {
        return;
      }
      if (!doc || hooked.has(doc)) return;
      hooked.add(doc);
      doc.addEventListener('keydown', onFrameKeyDown);
    };
    const onBlur = () => setTimeout(hookFrame);
    window.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  if (!shown) return null;

  // The footer's note describes the demo's first view. Another view shows its own note
  // (project.notes, keyed by the view's label) or none: Quick try is not the live site
  const note = view.label && shown.notes?.[view.label]
    ? shown.notes[view.label]
    : view.index > 0
      ? null
      : shown.note;

  const titleId = 'demo-takeover-title';
  // A demo with device frames mounts them (still, nothing live) with the opening, so the
  // dive can land on them; it goes live once the move ends
  const framesEarly = Boolean(kindsFor(shown)) && phase !== 'closed';
  // A laptop demo's screen shows its device's still while it moves, the same image the 3D
  // laptop shows: the live demo under it is not drawn until it lands, then fades in
  // (not after a swap: nothing moved, and the whole demo fades in)
  const still = !swap && LAPTOP_DEMOS.has(shown.id) ? screenStillFor(shown, fills) : null;
  const posterSources = posterFor(shown);
  const next = nextProject(shown.id);
  // The poster stands in while the demo's code loads (a cold Casa took 3-14 s on a slow
  // line): once the move has landed, a quiet loading bar over it says the demo is coming
  const poster = posterSources ? (
    <>
      <img
        className={styles.poster}
        src={posterSources.src}
        srcSet={posterSources.srcSet}
        sizes={posterSources.sizes}
        alt=""
        decoding="async"
      />
      <div className={styles.loading} role="status" data-demo-loading>
        <Loader width={32} height={4} text="" aria-hidden />
        <span>Loading the demo…</span>
      </div>
    </>
  ) : (
    <Loader center />
  );

  return (
    <div
      ref={layerRef}
      className={styles.takeover}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-phase={phase}
      data-path={path}
      data-swap={swap ?? undefined}
      data-still={still ? true : undefined}
      data-fills={fills || undefined}
      style={
        still
          ? { '--frame-still': `url(${still})` }
          : undefined
      }
    >
      <header className={styles.header}>
        <Heading level={5} as="h2" id={titleId} className={styles.title}>
          {logos[shown.id] && (
            <img
              className={styles.logo}
              src={logos[shown.id].src}
              data-mac={logos[shown.id].mac || undefined}
              alt=""
              width="28"
              height="28"
              decoding="async"
            />
          )}
          <span className={styles.titleText} aria-live="polite">
            {swap === 'in' ? <DecoderText key={shown.id} text={shown.title} /> : shown.title}
          </span>
        </Heading>
        <div className={styles.actions}>
          {realClip && (
            <Button secondary onClick={() => setShowReal(value => !value)}>
              {showReal ? 'Back to the demo' : realLabel}
            </Button>
          )}
          <Button
            secondary
            href={`/?demo=${next.id}`}
            className={styles.next}
            aria-label={`Next: ${next.title}`}
            onClick={requestNext}
            onPointerEnter={() => preloadDemo(next.id)}
          >
            Next<span className={styles.nextName}>: {next.title}</span>
          </Button>
          <Button
            iconOnly
            ref={closeRef}
            className={styles.close}
            aria-label="Close demo"
            onClick={requestClose}
          >
            <Icon icon="close" />
          </Button>
        </div>
      </header>
      <div className={styles.body} ref={bodyRef}>
        {showReal && realClip ? (
          <Suspense fallback={null}>
            <RealVideo clip={realClip} />
          </Suspense>
        ) : (
          <DemoErrorBoundary key={shown.id} demoId={shown.id}>
            <Suspense fallback={poster}>
              {Demo && (contentShown || framesEarly) ? (
                <Demo project={shown} active={contentShown} />
              ) : (
                poster
              )}
            </Suspense>
          </DemoErrorBoundary>
        )}
      </div>
      {(shown.simulated || note) && (
        <footer className={styles.footer}>
          {shown.simulated && (
            <Text size="s" as="span">
              Simulated demo
            </Text>
          )}
          {note && (
            <Text size="s" as="span">
              {note}
            </Text>
          )}
        </footer>
      )}
    </div>
  );
}
