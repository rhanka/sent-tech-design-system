import { expect, it } from 'vitest';
import { createRandom } from '../src/random.js';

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
