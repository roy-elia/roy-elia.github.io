import { canRender, setActiveScene } from '~/components/model/render-gate';

// True when `id` holds the render gate. The gate has no getter: only the active scene
// renders, so `id` holds it when it may render and a scene named nothing else may not.
export function gateHeldBy(id) {
  return id != null && canRender(id) && !canRender(`${id}\u0000not-${id}`);
}

// Opens the gate only if one of `ids` (the scenes this owner set) holds it, so an owner
// never releases a gate another one took since
export function releaseGateIfHeld(ids) {
  if (ids.some(gateHeldBy)) setActiveScene(null);
}
