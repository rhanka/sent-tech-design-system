import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as model from "@sentropic/diagram-canvas/diagramSceneModel";
import { m3ProfileRegistry, shippedExecutorBindings } from "../../diagram-core/dist/index.js";

import DiagramSceneFigure from "./lib/DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./lib/DiagramSceneFigure.svelte";
import { buildFoldClickScene, COMPONENTS, FOLDED } from "../../diagram-canvas/tests/layout/fold-click-scene.js";

/**
 * Fold-click latency in the live Svelte host, on the synthetic congested scene
 * (10 containers, 60 cards, 39 links). The `folded -> components` preset click
 * runs the engine exactly once; its wall-time budget is asserted in the canvas
 * suite (`tests/layout/fold-click-perf.test.ts`, serialised fork) and only
 * reported here, where jsdom and the parallel package suite inflate it.
 *
 * Every later click on a fold state already computed is answered by the
 * per-fold layout memo: `layoutScene` is not called again, and the layout side
 * of the click (`layoutScene` + `resolveSceneAtPaintZoom`) stays under 50 ms
 * at the median (measured alone on the branch: 3-18 ms per click, medians
 * 15-16 ms). The rest of the click is the jsdom component-tree update
 * (~25-45 ms collapsing, ~90-110 ms expanding), which the memo does not touch:
 * it is reported, not asserted.
 */
const MEMO_LAYOUT_BUDGET_MS = 50;

const measureLines = (request: { text: string }) => ({
  lines: [request.text],
  width: request.text.length * 8,
  height: 24,
  lineCount: 1,
  overflow: false,
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

const median = (times: readonly number[]): number => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
const ms = (times: readonly number[]): string => times.map((t) => t.toFixed(1)).join(", ");

describe("DiagramSceneFigure fold-click latency (synthetic scene)", () => {
  it("lays the preset once, then serves revisited fold states from the memo", async () => {
    // Layout side of a click: the engine run (absent on a memo hit) plus the
    // paint-zoom scene resolution that follows it.
    let layoutSideMs = 0;
    const timed = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
      const started = performance.now();
      try { return fn(...args); } finally { layoutSideMs += performance.now() - started; }
    };
    const engine = timed(model.layoutScene);
    const resolve = timed(model.resolveSceneAtPaintZoom);
    const layout = vi.spyOn(model, "layoutScene").mockImplementation(engine);
    vi.spyOn(model, "resolveSceneAtPaintZoom").mockImplementation(resolve);

    const scene = buildFoldClickScene();
    const props = {
      document: scene.document,
      view: scene.view,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: scene.presentation,
      hints: scene.hints,
      measureLines,
      targetWidth: 1440,
      collapsed: FOLDED,
    } as unknown as DiagramSceneFigureProps;
    const view = render(DiagramSceneFigure, { props });
    await tick();
    expect(layout.mock.calls.length).toBeGreaterThan(0);

    // Preset click: folded -> components opens 4 containers. One engine run.
    layout.mockClear();
    layoutSideMs = 0;
    const presetStart = performance.now();
    await view.rerender({ collapsed: COMPONENTS } as never);
    await tick();
    const preset = performance.now() - presetStart;
    expect(layout).toHaveBeenCalledTimes(1);
    console.info(
      `fold-click preset (folded -> components), Svelte host: ${preset.toFixed(0)} ms (layout side ${layoutSideMs.toFixed(0)} ms)`,
    );

    // Both fold states are now computed: a click on either one is a memo hit.
    layout.mockClear();
    const layoutSide: number[] = [];
    const collapse: number[] = [];
    const expand: number[] = [];
    for (let round = 0; round < 6; round += 1) {
      layoutSideMs = 0;
      const started = performance.now();
      await view.rerender({ collapsed: (round % 2 === 0 ? FOLDED : COMPONENTS) as never });
      await tick();
      (round % 2 === 0 ? collapse : expand).push(performance.now() - started);
      layoutSide.push(layoutSideMs);
    }
    expect(layout).not.toHaveBeenCalled();
    console.info(
      `fold-click memo hits, Svelte host: layout side ${median(layoutSide).toFixed(1)} ms (${ms(layoutSide)});`
        + ` whole click collapse ${median(collapse).toFixed(1)} ms (${ms(collapse)}), expand ${median(expand).toFixed(1)} ms (${ms(expand)})`,
    );
    // Median, like the other wall-time budgets of the repo: a single revisit can
    // spike when the parallel package suite saturates the CPU.
    expect(median(layoutSide)).toBeLessThan(MEMO_LAYOUT_BUDGET_MS);
    view.unmount();
  });
});
