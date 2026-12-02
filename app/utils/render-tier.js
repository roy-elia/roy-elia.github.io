import { useSyncExternalStore } from 'react';

// Decides whether this browser draws the live 3D scenes or the recordings of them
// (components/recorded-3d). Machines with a working GPU get the live scenes. Work and
// recruiter laptops often don't: the GPU is blocklisted, the browser runs in remote
// browser isolation or a VM, or a security agent slows everything down. There WebGL
// either fails or runs on the CPU, and the CPU path makes the whole page lag. Those
// machines get the recordings, which look the same and cost almost nothing.
//
// Two checks:
//  1. At load: can WebGL start on a hardware GPU? (failIfMajorPerformanceCaveat, plus
//     the renderer name for software rasterizers that don't report the caveat)
//  2. While the sphere animates: if frames stay slow, switch to the recordings too.
//
// Override for testing: ?3d=live forces the live scenes, ?3d=recorded the recordings
// (see readOverride for how long each lasts).

const SOFTWARE_RENDERER =
  /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/i;

let tier; // 'gpu' | 'software' | 'none', worked out once
let slow = false;
const listeners = new Set();

const OVERRIDES = ['live', 'recorded'];

// ?3d= sticks for the tab (client-side navigation drops the query); localStorage '3d'
// sticks for good, which the e2e tests use to keep the live scenes on a software GPU
function readOverride() {
  try {
    const param = new URLSearchParams(window.location.search).get('3d');
    if (OVERRIDES.includes(param)) {
      sessionStorage.setItem('3d', param);
      return param;
    }
    const stored = sessionStorage.getItem('3d') || localStorage.getItem('3d');
    if (OVERRIDES.includes(stored)) return stored;
  } catch {
    // no window, or storage blocked: no override
  }
  return null;
}

function probe() {
  const canvas = document.createElement('canvas');
  const attempt = caveat =>
    canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: caveat }) ||
    canvas.getContext('webgl', { failIfMajorPerformanceCaveat: caveat });

  const gl = attempt(true);
  if (!gl) {
    const fallback = document.createElement('canvas');
    const soft =
      fallback.getContext('webgl2') || fallback.getContext('webgl');
    soft?.getExtension('WEBGL_lose_context')?.loseContext();
    return soft ? 'software' : 'none';
  }

  let name = '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (info) name = gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return SOFTWARE_RENDERER.test(name) ? 'software' : 'gpu';
}

export function getRenderTier() {
  if (typeof window === 'undefined') return 'gpu';
  if (tier === undefined) {
    try {
      tier = probe();
    } catch {
      tier = 'none';
    }
    if (tier !== 'gpu') console.info(`3D: ${tier} rendering, using the recordings`);
  }
  return tier;
}

export function shouldRenderLive3d() {
  if (typeof window === 'undefined') return true;
  const override = readOverride();
  if (override) return override === 'live';
  return !slow && getRenderTier() === 'gpu';
}

/** Switches every scene to its recording, for a GPU that can't keep up. */
export function markSlow(reason) {
  if (slow || readOverride() === 'live') return;
  slow = true;
  console.info(`3D: ${reason}, using the recordings`);
  listeners.forEach(listener => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when this browser should draw the live 3D scenes. */
export function useLive3d() {
  return useSyncExternalStore(subscribe, shouldRenderLive3d, () => true);
}

// Frame-time watchdog. Ignores the first frames (shader compile, model upload) and any
// gap long enough to be a hidden tab or a paused scene, then judges the median frame of
// a short window. Under ~24 fps for that window on the lightest scene means the heavier
// device scenes will be worse.
const WARMUP_FRAMES = 20;
const WINDOW_FRAMES = 60;
const SLOW_MEDIAN_MS = 42;
const GAP_MS = 250;

export function createFrameWatchdog(onSlow = () => markSlow('frames too slow')) {
  let last;
  let seen = 0;
  let done = false;
  const samples = [];

  return {
    tick(now = performance.now()) {
      if (done) return;
      const delta = last === undefined ? undefined : now - last;
      last = now;
      if (delta === undefined || delta > GAP_MS) return;
      seen += 1;
      if (seen <= WARMUP_FRAMES) return;
      samples.push(delta);
      if (samples.length < WINDOW_FRAMES) return;
      done = true;
      const sorted = [...samples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      if (median > SLOW_MEDIAN_MS) onSlow(median);
    },
    // A pause (demo open, hidden tab) should not count as a slow frame
    reset() {
      last = undefined;
    },
  };
}
