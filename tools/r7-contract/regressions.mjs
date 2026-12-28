import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSceneSvg } from '@sentropic/diagram-canvas/diagram-render';
import {
  shippedSceneRegistry as registry, shippedSceneBindings as bindings,
} from '@sentropic/diagram-canvas/diagramSceneModel';
import { assertDocks, assertDetour } from './geometry.mjs';
import { scenes } from './scenes.mjs';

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

const { defaultFolds: _defaultFolds, ...governance } = scenes.governance;
const input = { ...governance, registry, bindings, collapsed: [], targetWidth: 1440 };
const before = renderSceneSvg(input);
const saved = JSON.parse(JSON.stringify(before.result.view));
const pins = Object.entries(governance.presentation.entities)
  .filter(([, entry]) => entry.form === 'card' && entry.completeTitle === false);
assert(pins.length > 0, 'governance must author at least one completeTitle pin');
for (const [id] of pins) {
  assert.equal(saved.presentation.diagram.entities[id].completeTitle, false, `saved governance pin at ${id}`);
}

// Retain the authored styling and take the title pins only from the saved view.
const entities = Object.fromEntries(Object.entries(governance.presentation.entities).map(([id, entry]) => {
  if (entry.form !== 'card') return [id, entry];
  const { completeTitle: _savedInView, ...card } = entry;
  return [id, card];
}));
const after = renderSceneSvg({ ...input, view: saved, presentation: { ...saved.presentation.diagram, entities } });
assert.equal(after.svg, before.svg, 'governance changes when reloading its saved view');
console.log('Governance title pins survived the JSON round-trip with identical SVG');
