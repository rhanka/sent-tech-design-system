import { expect, it } from 'vitest';
import { lathe } from '../src/shapes.js';
import { createSolid, enterSolid } from '../src/solid.js';
import type { Color } from '../src/types.js';

const GREY: Color = [0.5, 0.5, 0.5, 1];

it('stops a ray on the face of a box, and lets it pass beside, above and before it', () => {
  const solid = createSolid((r3) => r3.box(0, 1, 0, 2, 2, 2, r3.theme.raised, 0));
  expect(solid.height).toBeCloseTo(2, 5);
  expect(enterSolid(solid, 0, 1, 5, 0, 0, -10)).toBeCloseTo(0.4, 4);
  expect(enterSolid(solid, 5, 1, 0, -10, 0, 0)).toBeCloseTo(0.4, 4);
  expect(enterSolid(solid, 0.3, 7, 0.2, 0, -10, 0)).toBeCloseTo(0.5, 4);
  expect(enterSolid(solid, 1.2, 1, 5, 0, 0, -10)).toBe(Infinity);
  expect(enterSolid(solid, 0, 2.1, 5, 0, 0, -10)).toBe(Infinity);
  expect(enterSolid(solid, 0, 1, 5, 0, 0, -10, 0.3)).toBe(Infinity); // too far
});

it('sees the hollow between two things, and the nearest one of them', () => {
  const solid = createSolid((r3) => {
    r3.box(-1, 0.5, 0, 0.5, 1, 0.5, GREY, 0);
    r3.box(1, 0.5, 0, 0.5, 1, 0.5, GREY, 0);
  });
  expect(enterSolid(solid, 0, 0.5, 5, 0, 0, -10)).toBe(Infinity);
  expect(enterSolid(solid, 5, 0.5, 0, -10, 0, 0)).toBeCloseTo(0.375, 4);
  expect(enterSolid(solid, -5, 0.5, 0, 10, 0, 0)).toBeCloseTo(0.375, 4);
});

it('keeps the true slope of a turned shape, and refuses one that lies down', () => {
  const cone = lathe([[1, 0], [0.5, 2]], 20);
  const solid = createSolid((r3) => r3.mesh(cone, 0, 0, 0, GREY));
  for (const [y, radius] of [[0.2, 0.95], [1, 0.75], [1.8, 0.55]]) expect(enterSolid(solid, 0, y, 5, 0, 0, -10)).toBeCloseTo((5 - radius) / 10, 3);
  expect(() => createSolid((r3) => { r3.push(); r3.rotateX(1); r3.mesh(cone, 0, 0, 0, GREY); r3.pop(); })).toThrow('stand upright');
});
