import { expect, it } from 'vitest';
import { chance, createRandom } from '../src/random.js';

it('gives the same numbers for ever', () => {
  const drawn = [0, 1, 7, 4294967295].map((seed) => {
    const random = createRandom(seed);
    return Array.from({ length: 5 }, () => random() * 2 ** 32);
  });
  expect(drawn).toEqual([
    [1144304738, 1416247, 958946056, 627933444, 2007157716],
    [2693262067, 11749833, 2265367787, 4213581821, 4159151403],
    [50271532, 266108690, 4195786334, 3002305430, 2239590375],
    [3850105811, 813802916, 3073704848, 4054706436, 3630262831],
  ]);
});

it('gives one number in [0, 1) for the same parts in the same order', () => {
  const all = Array.from({ length: 500 }, (_, i) => chance(i, 3));
  expect(all.every((value) => value >= 0 && value < 1)).toBe(true);
  expect(new Set(all).size).toBe(500);
  expect(chance(1, 2)).toBe(chance(1, 2));
  expect(chance(1, 2)).not.toBe(chance(2, 1));
  expect(chance(1.004)).toBe(chance(1)); // the second decimal is the last one that counts
});
