import { MathUtils, Vector3 } from 'three';

// Rect = { x, y, width, height } in CSS pixels, viewport coordinates.
// Screen corners are ordered bottom-left, bottom-right, top-right, top-left,
// as seen by the viewer.

const worldUp = new Vector3(0, 1, 0);

// The world-space face of a screen mesh from its local bounding box. The thinnest
// axis of the box is the screen's normal, turned to face the viewer; of the other
// two, the one closest to world up is the screen's up.
export function screenCornersFromBox(box, matrixWorld, viewerPosition) {
  const size = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
  const normalAxis = size.indexOf(Math.min(...size));
  const [axisA, axisB] = [0, 1, 2].filter(axis => axis !== normalAxis);

  const center = new Vector3()
    .addVectors(box.min, box.max)
    .multiplyScalar(0.5)
    .applyMatrix4(matrixWorld);

  // Columns of the world matrix carry rotation and scale for each local axis
  const half = axis => new Vector3().setFromMatrixColumn(matrixWorld, axis).multiplyScalar(size[axis] / 2);

  const normal = new Vector3().setFromMatrixColumn(matrixWorld, normalAxis).normalize();
  if (normal.dot(new Vector3().subVectors(viewerPosition, center)) < 0) normal.negate();

  let halfUp = half(axisA);
  let halfRight = half(axisB);
  const alignA = Math.abs(halfUp.clone().normalize().dot(worldUp));
  const alignB = Math.abs(halfRight.clone().normalize().dot(worldUp));
  if (alignB > alignA) [halfUp, halfRight] = [halfRight, halfUp];
  if (halfUp.dot(worldUp) < 0) halfUp.negate();

  const right = new Vector3().crossVectors(halfUp, normal).normalize();
  if (halfRight.dot(right) < 0) halfRight.negate();

  const corners = [
    center.clone().sub(halfRight).sub(halfUp),
    center.clone().add(halfRight).sub(halfUp),
    center.clone().add(halfRight).add(halfUp),
    center.clone().sub(halfRight).add(halfUp),
  ];

  return { corners, center, normal, up: halfUp.clone().normalize() };
}

// Several screens as one target: aim at the midpoint of their centres, with the
// box that spans all of them in the plane of their average orientation.
export function unionScreens(frames) {
  const center = new Vector3();
  const normal = new Vector3();
  const up = new Vector3();
  frames.forEach(frame => {
    center.add(frame.center);
    normal.add(frame.normal);
    up.add(frame.up);
  });
  center.divideScalar(frames.length);
  normal.normalize();
  up.addScaledVector(normal, -up.dot(normal)).normalize();
  const right = new Vector3().crossVectors(up, normal).normalize();

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const offset = new Vector3();
  frames.forEach(frame =>
    frame.corners.forEach(corner => {
      offset.subVectors(corner, center);
      const u = offset.dot(right);
      const v = offset.dot(up);
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    })
  );

  const at = (u, v) => center.clone().addScaledVector(right, u).addScaledVector(up, v);
  return {
    corners: [at(minU, minV), at(maxU, minV), at(maxU, maxV), at(minU, maxV)],
    center,
    normal,
    up,
  };
}

// The camera pose looking straight at the screen along its normal, at the distance
// where the screen covers the whole viewport, overshooting by `fill`. With `contain`,
// the screen instead fits inside the view, touching it on its tighter axis.
export function fitCameraToScreen({
  corners,
  fov,
  aspect,
  fill = 1.04,
  normal,
  up,
  center,
  contain = false,
}) {
  const [bottomLeft, bottomRight, , topLeft] = corners;
  const across = new Vector3().subVectors(bottomRight, bottomLeft);
  const upward = new Vector3().subVectors(topLeft, bottomLeft);
  const width = across.length();
  const height = upward.length();

  const target =
    center?.clone() ??
    corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(4);
  const facing = normal?.clone().normalize() ?? new Vector3().crossVectors(across, upward).normalize();
  const cameraUp = up?.clone().normalize() ?? upward.clone().normalize();
  // A degenerate screen has no normal or up of its own: face +z, up +y
  if (facing.lengthSq() === 0) facing.set(0, 0, 1);
  if (cameraUp.lengthSq() === 0) cameraUp.set(0, 1, 0);

  // At distance d the view is 2·d·tan(fov/2) tall and `aspect` times that wide.
  // Cover means the screen reaches `fill` on its tighter axis, so take the nearer distance.
  // A zero-size screen or viewport gives no usable distance; ignore that axis, and
  // fall back to one unit if neither axis works, so the pose stays finite.
  const span = 2 * Math.tan(MathUtils.degToRad(fov) / 2) * fill;
  const usable = value => (Number.isFinite(value) && value > 0 ? value : Infinity);
  const byHeight = usable(height / span);
  const byWidth = usable(width / (span * aspect));
  let distance = contain
    ? Math.max(Number.isFinite(byHeight) ? byHeight : 0, Number.isFinite(byWidth) ? byWidth : 0)
    : Math.min(byHeight, byWidth);
  if (!Number.isFinite(distance) || distance <= 0) distance = 1;

  return {
    position: target.clone().addScaledVector(facing, distance),
    target,
    up: cameraUp,
    distance,
  };
}

// The camera between its rest pose and the fitted pose. Position, aim point and up
// move together, so the camera never swings past its target. Pass `out` (three
// Vector3s) to reuse it every frame instead of allocating.
export function interpolatePose(from, to, t, out) {
  const result = out ?? { position: new Vector3(), target: new Vector3(), up: new Vector3() };
  result.position.lerpVectors(from.position, to.position, t);
  result.target.lerpVectors(from.target, to.target, t);
  result.up.lerpVectors(from.up, to.up, t).normalize();
  return result;
}

// Pass `out` to reuse a rect every frame instead of allocating.
export function lerpViewOffset(from, to, t, out = {}) {
  out.x = from.x + (to.x - from.x) * t;
  out.y = from.y + (to.y - from.y) * t;
  out.width = from.width + (to.width - from.width) * t;
  out.height = from.height + (to.height - from.height) * t;
  return out;
}

// The bounding rect of the corners as the camera draws them into `viewport`.
export function projectRect(corners, camera, viewport) {
  camera.updateMatrixWorld();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const point = new Vector3();
  corners.forEach(corner => {
    point.copy(corner).project(camera);
    const x = viewport.x + ((point.x + 1) / 2) * viewport.width;
    const y = viewport.y + ((1 - point.y) / 2) * viewport.height;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
