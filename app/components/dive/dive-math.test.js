import { describe, expect, it } from 'vitest';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import {
  fitCameraToScreen,
  interpolatePose,
  lerpViewOffset,
  projectRect,
  screenCornersFromBox,
  unionScreens,
} from './dive-math';

// A 1.6 × 1 screen at the origin facing +z, ordered bottom-left, bottom-right, top-right, top-left
const screen = [
  new Vector3(-0.8, -0.5, 0),
  new Vector3(0.8, -0.5, 0),
  new Vector3(0.8, 0.5, 0),
  new Vector3(-0.8, 0.5, 0),
];

function cameraAt({ position, target, up }, fov, aspect) {
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 100);
  camera.position.copy(position);
  if (up) camera.up.copy(up);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}

describe('fitCameraToScreen', () => {
  it('with contain, fits the screen inside a wider view, touching top and bottom', () => {
    const fov = 36;
    const aspect = 2.4;
    const pose = fitCameraToScreen({ corners: screen, fov, aspect, fill: 1, contain: true });
    const viewport = { x: 0, y: 0, width: 2400, height: 1000 };
    const rect = projectRect(screen, cameraAt(pose, fov, aspect), viewport);
    expect(rect.height).toBeCloseTo(1000, 0);
    expect(rect.width).toBeCloseTo(1600, 0);
    expect(rect.x + rect.width / 2).toBeCloseTo(1200, 3);
  });

  it('looks straight down +z and covers the viewport by about 4%', () => {
    const fov = 36;
    const aspect = 1.6;
    const pose = fitCameraToScreen({ corners: screen, fov, aspect });
    expect(pose.position.x).toBeCloseTo(0, 6);
    expect(pose.position.y).toBeCloseTo(0, 6);
    expect(pose.position.z).toBeGreaterThan(0);
    expect(pose.target.distanceTo(new Vector3())).toBeCloseTo(0, 6);

    const viewport = { x: 0, y: 0, width: 1600, height: 1000 };
    const rect = projectRect(screen, cameraAt(pose, fov, aspect), viewport);
    expect(rect.width / viewport.width).toBeGreaterThanOrEqual(1);
    expect(rect.width / viewport.width).toBeLessThanOrEqual(1.1);
    expect(rect.height / viewport.height).toBeGreaterThanOrEqual(1);
    expect(rect.x + rect.width / 2).toBeCloseTo(800, 3);
    expect(rect.y + rect.height / 2).toBeCloseTo(500, 3);
  });

  it('covers both axes when the screen and viewport shapes differ', () => {
    const fov = 36;
    const aspect = 0.5; // a tall viewport and a wide screen
    const pose = fitCameraToScreen({ corners: screen, fov, aspect, fill: 1 });
    const viewport = { x: 0, y: 0, width: 500, height: 1000 };
    const rect = projectRect(screen, cameraAt(pose, fov, aspect), viewport);
    expect(rect.height).toBeCloseTo(1000, 3);
    expect(rect.width).toBeGreaterThan(500);
  });

  it('follows a screen that faces another way', () => {
    const turn = new Matrix4().makeRotationY(Math.PI / 2).setPosition(2, 1, 0);
    const corners = screen.map(corner => corner.clone().applyMatrix4(turn));
    const normal = new Vector3(1, 0, 0);
    const pose = fitCameraToScreen({ corners, normal, fov: 36, aspect: 1.6 });
    expect(pose.position.y).toBeCloseTo(1, 6);
    expect(pose.position.z).toBeCloseTo(0, 6);
    expect(pose.position.x).toBeGreaterThan(2);
    const rect = projectRect(corners, cameraAt(pose, 36, 1.6), {
      x: 0,
      y: 0,
      width: 1600,
      height: 1000,
    });
    expect(rect.width / 1600).toBeCloseTo(1.04, 3);
  });

  it('aims at an explicit centre', () => {
    const center = new Vector3(0.2, 0, 0);
    const pose = fitCameraToScreen({ corners: screen, center, fov: 36, aspect: 1.6 });
    expect(pose.target.x).toBeCloseTo(0.2, 6);
    expect(pose.position.x).toBeCloseTo(0.2, 6);
  });
});

describe('fitCameraToScreen with degenerate input', () => {
  const finite = pose =>
    [pose.position, pose.target, pose.up].every(v => v.toArray().every(Number.isFinite));

  it('returns a finite pose for a zero-size viewport', () => {
    const pose = fitCameraToScreen({ corners: screen, fov: 36, aspect: 0 / 0 });
    expect(finite(pose)).toBe(true);
    expect(pose.position.distanceTo(pose.target)).toBeGreaterThan(0);
  });

  it('returns a finite pose for a zero-size screen', () => {
    const point = new Vector3(1, 2, 3);
    const pose = fitCameraToScreen({ corners: [point, point, point, point], fov: 36, aspect: 1.6 });
    expect(finite(pose)).toBe(true);
    expect(pose.position.distanceTo(pose.target)).toBeGreaterThan(0);
    expect(pose.up.length()).toBeCloseTo(1, 6);
  });
});

describe('screenCornersFromBox', () => {
  it('finds the face, normal and up of a thin box under any rotation', () => {
    const box = { min: new Vector3(-0.8, -0.5, -0.01), max: new Vector3(0.8, 0.5, 0.01) };
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.4);
    const matrix = new Matrix4().compose(new Vector3(0, 1, 0), rotation, new Vector3(1, 1, 1));
    const frame = screenCornersFromBox(box, matrix, new Vector3(0, 0, 8));
    const expectedNormal = new Vector3(0, 0, 1).applyQuaternion(rotation);
    expect(frame.normal.distanceTo(expectedNormal)).toBeCloseTo(0, 6);
    expect(frame.up.dot(new Vector3(0, 1, 0))).toBeGreaterThan(0.9);
    expect(frame.center.distanceTo(new Vector3(0, 1, 0))).toBeCloseTo(0, 6);
    expect(frame.corners).toHaveLength(4);
    const [bl, br, , tl] = frame.corners;
    expect(bl.distanceTo(br)).toBeCloseTo(1.6, 6);
    expect(bl.distanceTo(tl)).toBeCloseTo(1, 6);
    expect(br.x).toBeGreaterThan(bl.x);
  });

  it('flips the normal to face the viewer', () => {
    const box = { min: new Vector3(-1, -1, 0), max: new Vector3(1, 1, 0) };
    const frame = screenCornersFromBox(box, new Matrix4(), new Vector3(0, 0, -5));
    expect(frame.normal.z).toBeCloseTo(-1, 6);
  });
});

describe('unionScreens', () => {
  it('aims between both centres and spans both screens', () => {
    const left = screenCornersFromBox(
      { min: new Vector3(-3, -1, 0), max: new Vector3(-1, 1, 0) },
      new Matrix4(),
      new Vector3(0, 0, 8)
    );
    const right = screenCornersFromBox(
      { min: new Vector3(1, -0.5, 0), max: new Vector3(2, 0.5, 0) },
      new Matrix4(),
      new Vector3(0, 0, 8)
    );
    const union = unionScreens([left, right]);
    expect(union.center.x).toBeCloseTo(-0.25, 6); // centres at -2 and 1.5
    const xs = union.corners.map(corner => corner.x);
    const ys = union.corners.map(corner => corner.y);
    expect(Math.min(...xs)).toBeCloseTo(-3, 6);
    expect(Math.max(...xs)).toBeCloseTo(2, 6);
    expect(Math.min(...ys)).toBeCloseTo(-1, 6);
    expect(Math.max(...ys)).toBeCloseTo(1, 6);
  });
});

describe('lerpViewOffset', () => {
  const from = { x: 100, y: 200, width: 400, height: 300 };
  const to = { x: 0, y: 0, width: 1600, height: 1000 };

  it('writes into a reused rect when given one', () => {
    const out = { x: 0, y: 0, width: 0, height: 0 };
    expect(lerpViewOffset(from, to, 0.5, out)).toBe(out);
    expect(out).toEqual({ x: 50, y: 100, width: 1000, height: 650 });
  });

  it('gives the from rect, the midpoint and the to rect', () => {
    expect(lerpViewOffset(from, to, 0)).toEqual(from);
    expect(lerpViewOffset(from, to, 0.5)).toEqual({ x: 50, y: 100, width: 1000, height: 650 });
    expect(lerpViewOffset(from, to, 1)).toEqual(to);
  });
});

describe('projectRect', () => {
  it('maps a centred screen into the viewport offset', () => {
    const camera = cameraAt(
      { position: new Vector3(0, 0, 5), target: new Vector3() },
      36,
      1.6
    );
    const rect = projectRect(screen, camera, { x: 10, y: 20, width: 160, height: 100 });
    expect(rect.x + rect.width / 2).toBeCloseTo(90, 6);
    expect(rect.y + rect.height / 2).toBeCloseTo(70, 6);
  });
});

describe('interpolatePose', () => {
  it('starts at rest and ends on the fitted pose', () => {
    const rest = { position: new Vector3(0, 0, 8), target: new Vector3(), up: new Vector3(0, 1, 0) };
    const fit = { position: new Vector3(1, 0, 2), target: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0) };
    expect(interpolatePose(rest, fit, 0).position.toArray()).toEqual([0, 0, 8]);
    expect(interpolatePose(rest, fit, 1).target.toArray()).toEqual([1, 0, 0]);
    expect(interpolatePose(rest, fit, 0.5).position.toArray()).toEqual([0.5, 0, 5]);
  });

  it('writes into reused vectors when given them', () => {
    const rest = { position: new Vector3(0, 0, 8), target: new Vector3(), up: new Vector3(0, 1, 0) };
    const fit = { position: new Vector3(1, 0, 2), target: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0) };
    const out = { position: new Vector3(), target: new Vector3(), up: new Vector3() };
    const { position } = out;
    expect(interpolatePose(rest, fit, 0.5, out)).toBe(out);
    expect(out.position).toBe(position);
    expect(out.position.toArray()).toEqual([0.5, 0, 5]);
    expect(out.target.toArray()).toEqual([0.5, 0, 0]);
    // The inputs are left alone
    expect(rest.position.toArray()).toEqual([0, 0, 8]);
  });
});
