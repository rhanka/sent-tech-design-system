import { expect, it } from 'vitest';
import { createPerspectiveCamera } from '../src/camera.js';
import { burst, drawFlood, drawGust, drawJet } from '../src/hazards.js';
import { createRecordingRenderer3D } from '../src/testing.js';
import type { Color, Renderer3D } from '../src/types.js';

const [A, B, C]: Color[] = [[0.2, 0.4, 0.8, 1], [0.9, 0.95, 1, 1], [0.4, 0.3, 0.2, 1]];
const camera = createPerspectiveCamera({ width: 360, height: 480 }, { target: [0, 0, 0], distance: 12 });
const shapes = (draw: (r3: Renderer3D) => void) => createRecordingRenderer3D().record({ render3d: (r3) => { r3.begin(camera); draw(r3); } }).shapes();
const CALLS: [string, (r3: Renderer3D, omen: number, act: number) => void][] = [
  ['a jet', (r3, omen, act) => drawJet(r3, 0, 0, 0, omen, act, 1.3, A, B)],
  ['a flood', (r3, omen, act) => drawFlood(r3, 0, 6, 0, 0, omen, act, A, B, C)],
  ['a gust', (r3, omen, act) => drawGust(r3, 0, 6, 0, 0, 1, omen, act, 1.3, A, B)],
];

it.each(CALLS)('%s warns by its shape before it acts, and stays under 15 boxes', (_, draw) => {
  const [rest, warning, acting] = [[0, -1], [0.7, -1], [0, 0.5]].map(([omen, act]) => shapes((r3) => draw(r3, omen, act)));
  expect(warning.length).toBeGreaterThan(rest.length);
  expect(acting).not.toEqual(rest);
  expect(acting).not.toEqual(warning);
  for (const drawn of [rest, warning, acting]) {
    expect(drawn.length).toBeLessThan(15);
    expect(drawn.every(({ shape }) => shape === 'box')).toBe(true);
  }
});

it('bursts out at once, and is gone at the end', () => {
  expect(burst(0)).toBe(0.5);
  expect(burst(0.3)).toBe(1);
  expect(burst(1)).toBe(0);
});
