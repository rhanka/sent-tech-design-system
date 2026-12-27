import { expect, it } from 'vitest';
import { createPerspectiveCamera } from '../src/camera.js';
import { createRecordingRenderer3D } from '../src/testing.js';
import { type CampData, drawFigure, drawParts, type FigureData, lightOf, paintsOf, type Part } from '../src/theme.js';
import type { Renderer3D } from '../src/types.js';

const camera = createPerspectiveCamera({ width: 360, height: 480 }, { target: [0, 0, 0], distance: 12 });
const shapes = (draw: (r3: Renderer3D) => void) => createRecordingRenderer3D().record({ render3d: (r3) => { r3.begin(camera); draw(r3); } }).shapes();
const paints = paintsOf({ stone: { color: '#808080', matter: 'stone' }, lamp: { color: '#ffcc00', glow: 0.4 } });

it('draws each kind of part in the paint that it names', () => {
  const parts: Part[] = [
    ['loft', 'stone', 8, 0, [0, 0, 0, 0.3, 0.3], [0.5, 0, 0, 0.2, 0.2]],
    ['limb', 'stone', [0, 0.2, 0, 0.05], [0.2, 0.5, 0, 0.05]],
    ['plate', 'stone', [0, 0.5, 0], [0, 0, 0], 0.05, -0.2, 0, 0.2, 0, 0, 0.3],
    ['ball', 'lamp', 0, 0.8, 0, 0.1],
    ['cone', 'stone', 0, 0.9, 0, 0.1, 0.2],
    ['box', 'stone', 0, 0.1, 0, 0.2, 0.2, 0.2],
  ];
  const drawn = shapes((r3) => drawParts(r3, parts, paints));
  expect(drawn).toHaveLength(parts.length);
  expect(drawn.filter(({ glow }) => glow > 0)).toHaveLength(1);
  expect(drawn.filter(({ material }) => material === 'stone')).toHaveLength(5);
});

it('draws on both sides a part whose name ends with 2', () => {
  const drawn = shapes((r3) => drawParts(r3, [['box2', 'stone', 0.4, 0.1, 0, 0.2, 0.2, 0.2]], paints));
  expect(drawn.map(({ position }) => position[0]).sort((a, b) => a - b)).toEqual([-0.4, 0.4].map(Math.fround));
});

it('refuses a shape that it does not know', () => {
  expect(() => shapes((r3) => drawParts(r3, [['star', 'stone', 0, 0, 0, 1]], paints))).toThrow('No shape star');
});

it('adds the line around a figure only when its camp has one for it', () => {
  const figure: FigureData = { parts: [['loft', 'stone', 8, 0, [0, 0, 0, 0.3, 0.3], [0.5, 0, 0, 0.2, 0.2]]] };
  const base: Part[] = [['box', 'stone', 0, -0.05, 0, 0.8, 0.1, 0.8]];
  const count = (rim?: CampData['rim']) => shapes((r3) => drawFigure(r3, { base, palette: {}, rim }, paints, 'king', figure, 0.02)).length;
  expect(count()).toBe(2);
  expect(count({ color: 'lamp' })).toBe(3);
  expect(count({ color: 'lamp', only: ['queen'] })).toBe(2);
});

it('makes the light from the names of the palette', () => {
  const { lamp } = lightOf({ palette: { gold: { color: '#ffffff' } }, light: { mood: {}, lamp: { at: [0, 2, 0], color: { name: 'gold', strength: 3 }, reach: 4 } } });
  expect(lamp).toEqual({ at: [0, 2, 0], color: [3, 3, 3], reach: 4 });
});
