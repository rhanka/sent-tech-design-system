import { threadCpuUsage } from "node:process";

import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { layoutScene } from "../../src/presentation/diagramSceneModel.js";
import { pinnedMeasurer } from "./dc2a/scenes.js";
import { buildFoldClickScene, COMPONENTS, FOLDED } from "./fold-click-scene.js";
import { layoutSynthetic, medianOf, syntheticFoldStates } from "./synthetic-fold-scene.js";

/**
 * Cold preset-click budget on the synthetic congested scene (10 containers,
 * 60 cards, 39 links; the `components` preset opens 4 of the 10 containers
 * from the all-folded state). This is the worst case a live host pays: a fold
 * state never laid out before, no orientation seed, one full engine run.
 *
 * Measured in Node 22 (this project runs in a serialised fork; median of 5
 * runs after one warm-up; 32-core dev machine at load ~9): folded 55-75 ms;
 * preset click 550-1130 ms per run (the first two runs still pay JIT), medians
 * 585-600 ms before and 602-652 ms after the south-U bound. The two are the
 * same within noise: this scene converges in 2 gutter rounds and never enters
 * the south-U-only tail. The 1000 ms budget is the target for a cold preset
 * click in Node and keeps ~35% headroom over the measured medians; it fails
 * any regression back into multi-second territory. A click that returns to a
 * fold state already computed never reaches the engine: the Svelte and Vue
 * hosts memoise the layout result per fold state
 * (`DiagramSceneFigure.foldPerf.test.ts`, layout side under 50 ms).
 */
const PRESET_CLICK_BUDGET_MS = 1000;
const FOLDED_BUDGET_MS = 600;

const base = (): Omit<Parameters<typeof layoutScene>[0], "collapsed"> => {
  const scene = buildFoldClickScene();
  return {
    document: scene.document,
    view: scene.view,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: scene.presentation,
    measureLines: pinnedMeasurer,
    targetWidth: 1440,
    hints: scene.hints,
  };
};

describe("fold-click performance (synthetic scene)", () => {
  it("keeps every state of the 23-container scene within the cold layout CPU budget", () => {
    // Each state runs without a layout cache. The synchronous layout's thread
    // CPU time excludes runner descheduling. The browser fold-click suite
    // separately measures click-to-feedback and click-to-geometry wall time.
    const budgetMs = 4000;
    const states = syntheticFoldStates();
    expect(states).toHaveLength(45);
    const timings = states.map(({ label, collapsed }) => {
      const start = performance.now();
      const cpuStart = threadCpuUsage();
      const result = layoutSynthetic(collapsed);
      const { user, system } = threadCpuUsage(cpuStart);
      const cpuMs = (user + system) / 1000;
      const wallMs = performance.now() - start;
      expect(result.status, label).toBe("laid-out");
      return { label, cpuMs, wallMs };
    });
    const slowest = [...timings].sort((a, b) => b.cpuMs - a.cpuMs)[0]!;
    console.info(
      `45 cold fold layouts: max CPU ${slowest.cpuMs.toFixed(0)} ms (${slowest.label}), `
        + `median CPU ${medianOf(timings.map(({ cpuMs }) => cpuMs)).toFixed(0)} ms, `
        + `max wall ${Math.max(...timings.map(({ wallMs }) => wallMs)).toFixed(0)} ms`,
    );
    expect(slowest.cpuMs, slowest.label).toBeLessThan(budgetMs);
  }, 180_000);

  it("runs the folded state and the preset click inside the documented budgets", () => {
    const input = base();
    // Warm-up: the first pass through this scene pays JIT and module-level
    // caches and is not what a user clicking a preset after loading a diagram
    // pays. Excluded from the measurement, kept in the report.
    const coldStart = performance.now();
    layoutScene({ ...input, collapsed: FOLDED });
    layoutScene({ ...input, collapsed: COMPONENTS });
    const cold = performance.now() - coldStart;
    const foldedTimes: number[] = [];
    const presetTimes: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const foldedStart = performance.now();
      const folded = layoutScene({ ...input, collapsed: FOLDED });
      foldedTimes.push(performance.now() - foldedStart);
      expect(folded.status).toBe("laid-out");
      // A preset click is a cold fold state: no orientation seed from a
      // previous visit, exactly what a user clicking the preset pays.
      const presetStart = performance.now();
      const preset = layoutScene({ ...input, collapsed: COMPONENTS });
      presetTimes.push(performance.now() - presetStart);
      expect(preset.status).toBe("laid-out");
    }
    const folded = medianOf(foldedTimes);
    const preset = medianOf(presetTimes);
    console.info(
      `fold-click: folded ${folded.toFixed(0)} ms, preset (folded -> components) ${preset.toFixed(0)} ms`
        + ` (median of 5: ${foldedTimes.map((t) => t.toFixed(0)).join(", ")} / ${presetTimes.map((t) => t.toFixed(0)).join(", ")};`
        + ` untouched warm-up ${cold.toFixed(0)} ms)`,
    );
    expect(folded).toBeLessThan(FOLDED_BUDGET_MS);
    expect(preset).toBeLessThan(PRESET_CLICK_BUDGET_MS);
  }, 30_000);

  it("keeps the fold result stable when the same fold state is laid out twice", () => {
    const input = base();
    const first = layoutScene({ ...input, collapsed: COMPONENTS });
    const second = layoutScene({ ...input, collapsed: COMPONENTS });
    expect(first.status).toBe("laid-out");
    expect(second.status).toBe("laid-out");
    if (first.status !== "laid-out" || second.status !== "laid-out") return;
    // Determinism is a precondition of memoising per fold state: the host
    // returns the first result for every later visit of the same fold set.
    expect(second.channels).toEqual(first.channels);
    expect(second.labelBoxes).toEqual(first.labelBoxes);
    expect(second.warnings).toEqual(first.warnings);
  });
});
