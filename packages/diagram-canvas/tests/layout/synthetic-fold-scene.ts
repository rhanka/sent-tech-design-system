/**
 * Loader and adapter for the synthetic congested foldable scene
 * (`tests/fixtures/synthetic-foldable-scene.json`, structure only: invented
 * n000…n069 identifiers and lorem-like text, no client content).
 *
 * 23 containers (10 root zones, 13 nested), 47 cards, 43 links. The export is
 * the exact semantic document, presentation, view skeleton, authored root
 * order/ordering/composition hints and three preset fold sets the consumer
 * measurements were taken on. This module turns it into the `layoutScene`
 * input and enumerates the fold states the fold-click budgets are measured on.
 */
import { readFileSync } from "node:fs";

import {
  m3ProfileRegistry,
  shippedExecutorBindings,
  type OccurrenceRef,
} from "@sentropic/diagram-core";

import {
  layoutScene,
  type SceneLayoutInput,
} from "../../src/presentation/diagramSceneModel.js";
import { pinnedMeasurer } from "./dc2a/scenes.js";

import { buildSyntheticView, type SyntheticSceneFile } from "./synthetic-fold-view.js";

const file: SyntheticSceneFile = JSON.parse(
  readFileSync(new URL("../fixtures/synthetic-foldable-scene.json", import.meta.url), "utf8"),
) as SyntheticSceneFile;

export const SYNTHETIC_SCENE = file;
export const SYNTHETIC_CONTAINERS: readonly OccurrenceRef[] = file.containers.map((entry) => entry.occurrence);
export const SYNTHETIC_FOLDED: readonly OccurrenceRef[] = file.presets.folded!;

const VIEW = buildSyntheticView(file);

/** Every `layoutScene` input but the fold state. */
export const syntheticSceneBase = (): Omit<SceneLayoutInput, "collapsed"> => ({
  document: file.document,
  view: VIEW,
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  presentation: file.presentation,
  measureLines: pinnedMeasurer,
  targetWidth: 1440,
  hints: file.hints,
  depthParityStart: file.depthParityStart,
});

export const layoutSynthetic = (collapsed: readonly OccurrenceRef[]) =>
  layoutScene({ ...syntheticSceneBase(), collapsed });

export interface FoldState {
  readonly label: string;
  readonly collapsed: readonly OccurrenceRef[];
}

/**
 * The 45 fold states the fold-click budgets are measured on, in this order:
 * the three exported presets (all folded, the `components` preset that opens
 * 17 of the 23 containers, all open), then one click per container from the
 * all-folded state (opening exactly one zone), then two-zone clicks until 45.
 * Every state is a fold set a user reaches with one or two clicks, never a
 * random corner of the 2^23 lattice.
 */
export function syntheticFoldStates(): readonly FoldState[] {
  const states: FoldState[] = [];
  const seen = new Set<string>();
  const push = (label: string, collapsed: readonly OccurrenceRef[]): void => {
    const key = [...collapsed].sort().join("|");
    if (seen.has(key)) return;
    seen.add(key);
    states.push({ label, collapsed });
  };
  for (const [name, preset] of Object.entries(file.presets)) push(name, preset);
  for (const container of SYNTHETIC_CONTAINERS) {
    push(`click ${container}`, SYNTHETIC_FOLDED.filter((other) => other !== container));
  }
  for (let i = 0; i < SYNTHETIC_CONTAINERS.length && states.length < 45; i += 1) {
    for (let j = i + 1; j < SYNTHETIC_CONTAINERS.length && states.length < 45; j += 1) {
      push(
        `click ${SYNTHETIC_CONTAINERS[i]}+${SYNTHETIC_CONTAINERS[j]}`,
        SYNTHETIC_FOLDED.filter((other) => other !== SYNTHETIC_CONTAINERS[i] && other !== SYNTHETIC_CONTAINERS[j]),
      );
    }
  }
  return states;
}

/** Median of a non-empty timing sample. */
export const medianOf = (times: readonly number[]): number =>
  [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
