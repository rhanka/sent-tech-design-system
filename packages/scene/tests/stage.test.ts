import { expect, it } from 'vitest';
import { project } from '../src/picking.js';
import { createStageCamera, fitPose, lensFor, type Pose } from '../src/stage.js';
import type { MutableVec3, Vec3 } from '../src/types.js';

const VIEW = { width: 360, height: 640 };
const AREA = { x: 20, y: 100, width: 320, height: 400 };
const BOX: Vec3[] = [-2, 2].flatMap((x) => [0, 1].flatMap((y) => [-3, 3].map((z): Vec3 => [x, y, z])));

it.each([[0, 0.9, 0.7], [0.6, 0.5, 0.8], [-1.2, 1.4, 0.95]])('keeps every point in the area, and touches two of its sides: yaw %s, pitch %s', (yaw, pitch, converge) => {
  const pose: Pose = { yaw, pitch, lens: lensFor(converge, 6, pitch), scale: 0, x: 0, y: 0 };
  fitPose(pose, BOX, AREA);
  const camera = createStageCamera(VIEW, pose);
  const at: MutableVec3 = [0, 0, 0];
  const seen = BOX.map(([x, y, z]) => {
    expect(project(camera, x, y, z, at)).toBe(true);
    return [at[0], at[1]];
  });
  const [xs, ys] = [seen.map(([x]) => x), seen.map(([, y]) => y)];
  const [left, right, top, foot] = [Math.min(...xs) - AREA.x, AREA.x + AREA.width - Math.max(...xs), Math.min(...ys) - AREA.y, AREA.y + AREA.height - Math.max(...ys)];
  for (const room of [left, right, top, foot]) expect(room).toBeGreaterThan(-0.01);
  expect(left).toBeCloseTo(right, 1);
  expect(top).toBeCloseTo(foot, 1);
  expect(Math.min(left, top)).toBeCloseTo(0, 1);
});

it('puts the scene on the foot of the area when it is asked', () => {
  const pose: Pose = { yaw: 0, pitch: 1.2, lens: 0, scale: 0, x: 0, y: 0 };
  fitPose(pose, [[-3, 0, -1], [3, 0, 1], [-3, 0, 1], [3, 0, -1]], AREA, 1);
  const at: MutableVec3 = [0, 0, 0];
  project(createStageCamera(VIEW, pose), 0, 0, 1, at);
  expect(at[1]).toBeCloseTo(AREA.y + AREA.height, 1);
});

it('draws the far edge at the share that the lens was made for', () => {
  const pitch = 0.8, camera = createStageCamera(VIEW, { yaw: 0, pitch, lens: lensFor(0.75, 8, pitch), scale: 30, x: 180, y: 320 });
  const widthAt = (z: number) => {
    const [a, b]: MutableVec3[] = [[0, 0, 0], [0, 0, 0]];
    project(camera, -1, 0, z, a);
    project(camera, 1, 0, z, b);
    return b[0] - a[0];
  };
  expect(widthAt(-4) / widthAt(4)).toBeCloseTo(0.75, 3);
});
