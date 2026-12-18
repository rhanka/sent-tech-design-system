import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertDocks, assertDetour } from './geometry.mjs';

const { cases } = JSON.parse(readFileSync('docs/decisions/r7-converge-final/measurements.json'));

// Replay both the assigned baseline and the R1 regression independently of
// SVG hashes. A recorder update must never silently approve either result.
const lab = 'lab-1440-open';
assert.equal(cases[lab].main.centredEnds, 21);
assert.throws(() => assertDocks(lab, cases[lab].main.centredEnds), /centred destinations/);
assert.throws(() => assertDocks(lab, 18), /centred destinations/);
assert.throws(() => assertDetour(lab, 1.99), /detour/);
for (const [key, { after }] of Object.entries(cases)) {
  assertDocks(key, after.centredEnds);
  assert.throws(() => assertDocks(key, after.centredEnds - 1), /centred destinations/);
  assertDetour(key, after.maxDetour);
  assert.throws(() => assertDetour(key, after.maxDetour + 0.001), /detour/);
}
