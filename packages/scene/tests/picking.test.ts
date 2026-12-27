import { expect, it } from 'vitest';
import { createIsometricCamera, createPerspectiveCamera } from '../src/camera.js';
import { pickCell, pickGround, pickRay, project } from '../src/picking.js';
import type { Camera, MutableVec3 } from '../src/types.js';

const VIEW = { width: 360, height: 480 };
const cameras: [string, Camera][] = [
  ['far lines that meet', createPerspectiveCamera(VIEW, { target: [0, 0, 0], distance: 14, pitch: 0.9, yaw: 0.4 })],
  ['parallel lines', createIsometricCamera(VIEW, { show: { width: 8, height: 1, depth: 8 } })],
];

it.each(cameras)('comes back to the point of the ground that is drawn under the finger: %s', (_, camera) => {
  const at: MutableVec3 = [0, 0, 0], found: MutableVec3 = [0, 0, 0];
  for (const [x, z] of [[0, 0], [2, -1.5], [-2.5, 1], [1, 2.5]]) for (const height of [0, 0.4]) {
    expect(project(camera, x, height, z, at)).toBe(true);
    expect(pickGround(camera, at[0], at[1], found, height)).toBe(true);
    expect(found[0]).toBeCloseTo(x, 3);
    expect(found[1]).toBe(height);
    expect(found[2]).toBeCloseTo(z, 3);
  }
});

it.each(cameras)('finds each cell of a board at its middle, and none beside it: %s', (_, camera) => {
  const grid = { columns: 5, rows: 4, cell: 0.8 }, at: MutableVec3 = [0, 0, 0];
  for (let row = 0; row < 4; row++) for (let column = 0; column < 5; column++) {
    project(camera, (column - 2) * 0.8, 0, (row - 1.5) * 0.8, at);
    expect(pickCell(camera, at[0], at[1], grid)).toBe(row * 5 + column);
  }
  project(camera, 2.4, 0, 0, at);
  expect(pickCell(camera, at[0], at[1], grid)).toBe(-1);
});

it('leaves its answer alone above the horizon and outside the view', () => {
  const camera = createPerspectiveCamera(VIEW, { target: [0, 0, 0], distance: 10, pitch: 0.05 });
  const found: MutableVec3 = [7, 7, 7], start: MutableVec3 = [7, 7, 7], along: MutableVec3 = [7, 7, 7];
  expect(pickGround(camera, 180, 5, found)).toBe(false);
  expect(pickGround(camera, -1, 240, found)).toBe(false);
  expect(pickRay(camera, 180, 481, start, along)).toBe(false);
  expect([found, start, along]).toEqual([[7, 7, 7], [7, 7, 7], [7, 7, 7]]);
});
