import { setTimeout as realDelay } from "node:timers/promises";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cameraFit, createLayoutCache, DEFAULT_MAX_DISPLAY_SCALE, DEFAULT_MIN_READABLE_SCALE,
  FIT_ASPECT, FIT_PAINT_INSET, FIT_WINDOW_HEIGHT_SHARE, fitBox, floorToQuantum,
  worldToView, zoomReadout,
} from "../../src/index.js";
import * as sceneModule from "../../src/scene.js";
import * as labelsModule from "../../src/layout/labels.js";
import {
  DEFAULT_SCENE_LABELS, FIT_QUANTUM, layoutScene, resolveScene, resolveSceneAtZoom, resolveZoom, sceneContentSize, sceneFit, scenePlacement,
  type SceneEdgeModel,
  type SceneLayoutInput,
  type SceneModel,
  type SceneNodeModel,
} from "../../src/presentation/diagramSceneModel.js";
import { arrivalScene, type ArrivalSceneOptions } from "../../test-support/arrivalScene.js";
import type { DiagramSceneFigureLabels } from "../../src/presentation/diagramSceneTypes.js";
import { pinnedMeasurer, sceneInput } from "../layout/dc2a/scenes.js";

const witness = sceneInput("vue-globale", "after");
const input: SceneLayoutInput = {
  document: witness.document, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  presentation: witness.presentation, measureLines: pinnedMeasurer, collapsed: witness.collapsed,
  hints: { ordering: witness.ordering, rootOrder: witness.rootOrder },
};
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("shared scene presentation (DC-2b)", () => {
  it.each([0, 15, 20])('should keep drawing content reachable with a %i px horizontal scrollbar', (scrollbarHeight) => {
    for (const height of [200, 700, 800]) {
      const bounds = { x: -20, y: -26, width: 1500, height };
      const fit = sceneFit({ bounds, viewWidth: 390, windowHeight: 844, scrollbarHeight });
      const placement = scenePlacement(bounds, fit.zoom, fit);
      const viewportHeight = fit.fitHeight + scrollbarHeight;
      expect(fit.zoom).toBe(.30);
      expect(placement.overflowX).toBe(true);
      expect(viewportHeight).toBeLessThanOrEqual(390 * 9 / 16);
      expect(placement.overflowY).toBe(height === 800 || (height === 700 && scrollbarHeight > 0));
      if (!placement.overflowY) {
        expect(placement.translateY + bounds.y * fit.zoom + bounds.height * fit.zoom)
          .toBeLessThanOrEqual(viewportHeight - scrollbarHeight);
      }
    }
  });
  it('should floor an uncapped fit to the fit quantum, never above the fit, with the cap and the floor exact', () => {
    // 1204 / 2405.5 = 0.500519…: the applied zoom is the quantum below it.
    const bounds = { x: 0, y: 0, width: 2405.5, height: 500 };
    const fit = sceneFit({ bounds, viewWidth: 1206, windowHeight: 900 });
    expect(fit.zoomFit).toBe(1204 / 2405.5);
    expect([fit.zoom, fit.minZoom, fit.pans]).toEqual([0.5, 0.5, false]);
    expect(fit.fitHeight).toBeGreaterThanOrEqual(bounds.height * fit.zoom + 2);
    expect(fit.fitHeight).toBeLessThan(bounds.height * fit.zoom + 2 + 1 / 64);
    expect(scenePlacement(bounds, fit.zoom, fit)).toMatchObject({ overflowX: false, overflowY: false });
    // 1204 / 2672 = 0.450599…: rounding to the nearest quantum (0.451) would
    // paint 1 + 2672 × 0.451 = 1206.07 px wide in a 1206 px frame.
    const tight = sceneFit({ bounds: { x: 0, y: 0, width: 2672, height: 400 }, viewWidth: 1206, windowHeight: 900 });
    expect(tight.zoom).toBe(0.45);
    expect(tight.pans).toBe(false);
    expect(2672 * tight.zoom + 2).toBeLessThanOrEqual(1206);
    // An exact multiple stays where it is: 501 / 1000 × 1000 is not 501 in
    // floating point, and must not fall to the step below.
    expect(sceneFit({ bounds: { x: 0, y: 0, width: 1000, height: 100 }, viewWidth: 503, windowHeight: 900 }).zoom).toBe(0.501);
    for (let width = 1950; width < 2700; width += 7.3) {
      const swept = sceneFit({ bounds: { x: -3, y: -5, width, height: 300 }, viewWidth: 1206, windowHeight: 900 });
      expect(swept.zoom, String(width)).toBeLessThanOrEqual(Math.max(0.30, swept.zoomFit));
      expect(swept.zoomFit - swept.zoom, String(width)).toBeLessThan(FIT_QUANTUM);
      // On the grid: the printed scale has three decimals at most.
      expect(swept.zoom, String(width)).toBe(Number(swept.zoom.toFixed(3)));
      expect(sceneFit({ bounds: { x: -3, y: -5, width, height: 300 }, viewWidth: 1206, windowHeight: 900 })).toEqual(swept);
    }
    // Token values are not quantised: an off-grid cap or floor applies as it is.
    const capped = sceneFit({ bounds: { x: 0, y: 0, width: 460, height: 200 }, viewWidth: 1206, windowHeight: 900, maxDisplayScale: 0.6255 });
    expect([capped.zoom, capped.maxZoom]).toEqual([0.6255, 0.6255]);
    const floored = sceneFit({ bounds: { x: 0, y: 0, width: 1204 / 0.4557, height: 100 }, viewWidth: 1206, windowHeight: 900, minReadableScale: 0.4555 });
    expect(floored.zoomFit).toBeGreaterThan(0.4555);
    expect([floored.zoom, floored.pans]).toEqual([0.4555, false]);
    // The camera contract itself keeps the exact fit unless a quantum is given.
    expect(cameraFit({ bounds, viewWidth: 1206, windowHeight: 900 }).zoom).toBe(1204 / 2405.5);
    expect(floorToQuantum(0.4999999, FIT_QUANTUM)).toBe(0.499);
    expect(floorToQuantum(0.62, FIT_QUANTUM)).toBe(0.62);
    // No grid, no quantisation: a quantum that is not a finite positive
    // number hands the value back, never NaN.
    for (const quantum of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, 0, -1e-3]) {
      expect(floorToQuantum(0.5, quantum), String(quantum)).toBe(0.5);
      const unquantised = cameraFit({ bounds, viewWidth: 1206, windowHeight: 900, zoomQuantum: quantum });
      expect(unquantised, String(quantum)).toEqual(cameraFit({ bounds, viewWidth: 1206, windowHeight: 900 }));
    }
  });
  it('should shrink a width-constrained frame to painted content and scroll only the overflowing axis at the floor', () => {
    const bounds = { x: -20.015625, y: -26, width: 1200, height: 200 };
    const fit = sceneFit({ bounds, viewWidth: 660, windowHeight: 900 });
    expect(fit.zoom).toBeGreaterThan(.30);
    expect(fit.zoom).toBeLessThan(.62);
    expect(fit.fitHeight).toBeGreaterThanOrEqual(bounds.height * fit.zoom + 2);
    expect(fit.fitHeight).toBeLessThan(bounds.height * fit.zoom + 2 + 1 / 64);
    expect(scenePlacement(bounds, fit.zoom, fit)).toMatchObject({ overflowX: false, overflowY: false });
    const narrow = sceneFit({ bounds, viewWidth: 350, windowHeight: 900 });
    expect(narrow.zoom).toBe(.30);
    const placement = scenePlacement(bounds, narrow.zoom, narrow);
    expect(placement).toMatchObject({ overflowX: true, overflowY: false });
    expect(placement.translateX + bounds.x * narrow.zoom).toBe(1);
    expect(placement.contentWidth - bounds.width * narrow.zoom).toBe(2);
  });
  it("fits a wider-than-viewport scene in full when the fit clears 0.30", () => {
    const bounds = { x: 0, y: 0, width: 1000, height: 200 };
    const fit = sceneFit({ bounds, viewWidth: 390, windowHeight: 844 });
    const placement = scenePlacement(bounds, fit.zoom, fit);

    expect(fit.zoom).toBe(0.388);
    expect(fit.pans).toBe(false);
    expect(placement).toMatchObject({ overflowX: false, overflowY: false });
    expect(placement.translateX + bounds.width * fit.zoom).toBeLessThanOrEqual(389);
    expect(placement.translateY + bounds.height * fit.zoom).toBeLessThan(fit.fitHeight);
  });

  it("pans at 0.30 only when the whole-scene fit falls below 0.30", () => {
    const bounds = { x: 0, y: 0, width: 1000, height: 200 };
    const atFloor = sceneFit({ bounds, viewWidth: 302, windowHeight: 844 });
    const belowFloor = sceneFit({ bounds, viewWidth: 301, windowHeight: 844 });

    expect(atFloor).toMatchObject({ zoomFit: 0.30, zoom: 0.30, pans: false });
    expect(belowFloor).toMatchObject({ zoomFit: 0.299, zoom: 0.30, pans: true });
    expect(scenePlacement(bounds, belowFloor.zoom, belowFloor))
      .toMatchObject({ overflowX: true, overflowY: false, contentWidth: 302 });
  });

  it("should use either cache entry point and preserve the uncached result", () => {
    const cache = createLayoutCache();
    const layout = vi.spyOn(cache, "layout");
    const folded = vi.spyOn(cache, "layoutFolded");
    const first = layoutScene({ ...input, cache });
    expect(layoutScene({ ...input, cache })).toBe(first);
    expect(layoutScene(input)).toEqual(first);
    if (first.status !== "laid-out") throw new Error("reference refused");
    const retained = { ...input, view: first.view, cache };
    const next = layoutScene(retained);
    expect(layoutScene(retained)).toBe(next);
    expect(folded).toHaveBeenCalledTimes(2);
    expect(layout).toHaveBeenCalledTimes(2);
  });

  it("should preserve measured label sizes and lines while clearing connector paint without remeasuring", () => {
    const measureLines = vi.fn(pinnedMeasurer);
    const cache = createLayoutCache();
    const result = layoutScene({ ...input, cache, measureLines });
    if (result.status !== "laid-out") throw new Error("reference refused");
    expect(Object.keys(result.labelBoxes ?? {}).length).toBeGreaterThan(0);
    measureLines.mockClear();
    const place = vi.spyOn(labelsModule, "placeEdgeLabels");
    const scene = resolveScene(result, { ...input, measureLines });
    expect(scene.labels.length).toBe(Object.keys(result.labelBoxes!).length);
    for (const label of scene.labels) {
      expect(label.box).toMatchObject({ width: result.labelBoxes![label.occurrence]!.width, height: result.labelBoxes![label.occurrence]!.height });
      expect(label.lines).toBe(result.measurements!.slots.find((slot) => slot.occurrence === label.occurrence && slot.role === "edge-label")!.layout.lines);
    }
    expect(place).not.toHaveBeenCalled();
    expect(measureLines).not.toHaveBeenCalled();
    expect(layoutScene({ ...input, cache, measureLines })).toBe(result);
    expect(measureLines).not.toHaveBeenCalled();
    // Compatibility with a pre-DC-2a result still uses the legacy path.
    const { labelBoxes: _boxes, measurements: _measurements, ...legacy } = result;
    resolveScene(legacy, { ...input, measureLines });
    expect(place).toHaveBeenCalledTimes(1);
    expect(measureLines).toHaveBeenCalled();
  });

  it("should expose content size directly from layout and zero for refused, empty or absent results", () => {
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error("reference refused");
    expect(sceneContentSize(result)).toEqual({ width: result.fit.width, height: result.fit.height });
    expect(resolveScene(result, input).contentSize).toEqual(sceneContentSize(result));
    expect(sceneContentSize(undefined)).toEqual({ width: 0, height: 0 });
    expect(sceneContentSize(layoutScene({ ...input, targetWidth: 0 }))).toEqual({ width: 0, height: 0 });
    const empty = { ...input.document, entities: {}, relations: {} };
    const resultEmpty = layoutScene({ ...input, document: empty, hints: {}, presentation: { ...input.presentation, entities: {} }, collapsed: [] });
    expect(resultEmpty.status).toBe("laid-out");
    expect(sceneContentSize(resultEmpty)).toEqual({ width: 0, height: 0 });
  });

  it("should perform 120 pan and 120 zoom steps and a resize with no cache, scene or measurement work", () => {
    const cache = createLayoutCache();
    const measureLines = vi.fn(pinnedMeasurer);
    const result = layoutScene({ ...input, cache, measureLines });
    if (result.status !== "laid-out") throw new Error("reference refused");
    const scene = resolveScene(result, { ...input, measureLines });
    const before = cache.stats(), calls = measureLines.mock.calls.length;
    const build = vi.spyOn(sceneModule, "buildScene");
    const times: number[] = [];
    let scrollLeft = 0, scrollTop = 0;
    for (let n = 0; n < 240; n++) {
      const start = performance.now();
      const fit = sceneFit({ bounds: scene.bounds!, viewWidth: n === 120 ? 1024 : 1440, windowHeight: 768 });
      const zoom = resolveZoom(n < 120 ? undefined : 0.2 + (n % 12) / 10, fit);
      if (n < 120) { scrollLeft += 1; scrollTop += 2; }
      const placement = scenePlacement(scene.bounds, zoom, fit);
      const matrix = worldToView({ x: -placement.translateX / zoom, y: -placement.translateY / zoom, zoom });
      expect(matrix).toMatchObject({ a: zoom, d: zoom });
      expect(matrix.e).toBeCloseTo(placement.translateX,12);expect(matrix.f).toBeCloseTo(placement.translateY,12);
      times.push(performance.now() - start);
    }
    expect(scrollLeft).toBe(120); expect(scrollTop).toBe(240);
    expect(cache.stats()).toEqual(before);
    expect(measureLines).toHaveBeenCalledTimes(calls);
    expect(build).not.toHaveBeenCalled();
    const p95 = times.sort((a, b) => a - b)[227]!;
    console.info(`DC-2b AC-P4 model: 120 pan + 120 zoom, p95 ${p95.toFixed(3)} ms <= 16.7 ms; 0 cache/scene/measurement calls`);
    expect(p95).toBeLessThanOrEqual(16.7);
  });

  it("should stay quiet for 60 s virtual time plus 1 s real event-loop drain", async () => {
    const cache = createLayoutCache();
    layoutScene({ ...input, cache });
    const before = cache.stats();
    vi.useFakeTimers();
    const timeout = vi.spyOn(globalThis, "setTimeout"), interval = vi.spyOn(globalThis, "setInterval");
    const frame = vi.fn(), resize = vi.fn(), mutation = vi.fn(), worker = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frame);
    vi.stubGlobal("ResizeObserver", resize); vi.stubGlobal("MutationObserver", mutation); vi.stubGlobal("Worker", worker);
    await vi.advanceTimersByTimeAsync(60_000);
    await realDelay(1000);
    expect(timeout).not.toHaveBeenCalled(); expect(interval).not.toHaveBeenCalled();
    for (const callback of [frame, resize, mutation, worker]) expect(callback).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(cache.stats()).toEqual(before);
  });

  it("should keep the 600-action engine/model workload below 1800 ms with 240 stress toggles", () => {
    const cache = createLayoutCache();
    const seed = layoutScene(input);
    const seedClosed = layoutScene({ ...input,
      collapsed: [...input.collapsed, "occurrence:e.pkg-h2a" as SceneLayoutInput["collapsed"][number]],
      ...(seed.status === "laid-out" && seed.orientations !== undefined ? { previousOrientation: seed.orientations } : {}) });
    let result = layoutScene({ ...input, cache,
      ...(seedClosed.status === "laid-out" && seedClosed.orientations !== undefined ? { previousOrientation: seedClosed.orientations } : {}) });
    if (result.status !== "laid-out") throw new Error("reference refused");
    let scene = resolveScene(result, input);
    let worst = 0;
    for (let action = 0; action < 600; action++) {
      const start = performance.now();
      if (action < 240) {
        result = layoutScene({
          ...input, cache,
          collapsed: action % 2 === 0 ? [...input.collapsed, "occurrence:e.pkg-h2a" as SceneLayoutInput["collapsed"][number]] : input.collapsed,
          ...(result.status !== "laid-out" || result.orientations === undefined ? {} : { previousOrientation: result.orientations }),
        });
        if (result.status !== "laid-out") throw new Error("toggle refused");
        scene = resolveScene(result, input);
      } else {
        const before = cache.stats();
        const fit = sceneFit({ bounds: scene.bounds!, viewWidth: 1024, windowHeight: 768 });
        scenePlacement(scene.bounds, resolveZoom(0.2 + (action % 12) / 10, fit), fit);
        expect(cache.stats()).toEqual(before);
      }
      worst = Math.max(worst, performance.now() - start);
    }
    expect(cache.stats()).toMatchObject({ misses: 2, hits: 239, entries: 2, evictions: 0 });
    console.info(`DC-2b M3 engine/model: 600 actions / 240 stress toggles; worst ${worst.toFixed(3)} ms < 1800 ms`);
    expect(worst).toBeLessThan(1800);
  });

  // Décision du 21/11. « L'utilisateur a les boutons de zoom et autolayout. Par défaut quand on redimensionne on autolayout zoom intégral + plancher à 30 % ».
  it("should pin the R7 floor, v1 figure max size, cap and fit box", () => {
    // R7 floor with the original cap and frame dimensions.
    expect(DEFAULT_MAX_DISPLAY_SCALE).toBe(0.62);
    expect(DEFAULT_MIN_READABLE_SCALE).toBe(0.30);
    expect(FIT_WINDOW_HEIGHT_SHARE).toBe(0.85);
    expect(FIT_ASPECT).toBe(16 / 9);
    expect(FIT_PAINT_INSET).toBe(1);
    expect(FIT_QUANTUM).toBe(1e-3);

    // 16:9 fit box capped at 0.85 * windowHeight.
    expect(fitBox(1280, 720)).toEqual({ width: 1280, height: 612 });
    expect(fitBox(1920, 1080)).toEqual({ width: 1920, height: 918 });
    expect(fitBox(1280, 1200)).toEqual({ width: 1280, height: 720 });

    // Single v1 / fallback-v1 complete card (460 x 200) clamps at maxDisplayScale 0.62 (readout 100 %).
    const singleBounds = { x: 0, y: 0, width: 460, height: 200 };
    const singleFit = sceneFit({ bounds: singleBounds, viewWidth: 1280, windowHeight: 720 });
    expect(singleFit).toEqual({
      fitWidth: 1280,
      fitHeight: 126,
      zoomFit: 0.62,
      zoom: 0.62,
      minZoom: 0.62,
      maxZoom: 0.62,
      pans: false,
    });
    expect(zoomReadout(singleFit.zoom, singleFit.maxZoom)).toBe(100);
    expect(singleBounds.width * singleFit.zoom).toBeCloseTo(285.2, 5);
    expect(singleBounds.height * singleFit.zoom).toBeCloseTo(124, 5);

    // Wide v1 scene (witness) fits inside [0.30, 0.62] and pans below the 0.30 readability floor.
    const laidOut = layoutScene(input);
    expect(laidOut.status).toBe("laid-out");
    if (laidOut.status !== "laid-out") return;
    const scene = resolveScene(laidOut, input);
    expect(scene.bounds).toBeDefined();
    const wideDesktop = sceneFit({ bounds: scene.bounds!, viewWidth: 1280, windowHeight: 720 });
    expect(wideDesktop.maxZoom).toBe(0.62);
    expect(wideDesktop.minZoom).toBeGreaterThanOrEqual(0.30);
    expect(wideDesktop.zoom).toBeLessThanOrEqual(0.62);
    expect(wideDesktop.fitHeight).toBeLessThanOrEqual(Math.min((1280 * 9) / 16, 0.85 * 720));

    const widePhone = sceneFit({ bounds: scene.bounds!, viewWidth: 390, windowHeight: 844 });
    expect(widePhone.zoom).toBe(0.30);
    expect(widePhone.minZoom).toBe(0.30);
    expect(widePhone.maxZoom).toBe(0.62);
    expect(widePhone.pans).toBe(true);
    expect(zoomReadout(widePhone.zoom, widePhone.maxZoom)).toBe(48);

    // Explicit opt-in scale overrides still apply, while the 0.30 absolute floor never lowers.
    expect(sceneFit({ bounds: singleBounds, viewWidth: 1280, windowHeight: 720, maxDisplayScale: 0.8 }).maxZoom).toBe(0.8);
    expect(sceneFit({ bounds: scene.bounds!, viewWidth: 390, windowHeight: 844, minReadableScale: 0.2 }).minZoom).toBe(0.30);
  });

  // Owner 21/11: « Diag - je veux pour voir dit total sans limit pour vraiment tout voir sans scroll » (Track 01M7ZN6TME8E8V6BPKXXSA6SNS).
  it("fits the whole scene with no readability floor and no scroll when unconstrained (« Tout voir »)", () => {
    // Measured owner case: 5876 x 2284 scene in 1366 x 900 (fit box 1366 x 765) and 390 x 844 phone.
    const largeBounds = { x: -24, y: -18, width: 5876, height: 2284 };

    // Default fit stays floored at 0.30 and pans (REQ-R7-28).
    const defaultDesktop = sceneFit({ bounds: largeBounds, viewWidth: 1366, windowHeight: 900 });
    expect(defaultDesktop.zoom).toBe(0.30);
    expect(defaultDesktop.pans).toBe(true);
    expect(scenePlacement(largeBounds, defaultDesktop.zoom, defaultDesktop).overflowX).toBe(true);

    // Unconstrained fit drops the 0.30 floor so the whole scene fits with zero overflow.
    for (const [viewWidth, windowHeight] of [[1366, 900], [390, 844]] as const) {
      const viewAll = sceneFit({ bounds: largeBounds, viewWidth, windowHeight, unconstrained: true });
      expect(viewAll.zoom).toBeLessThan(0.30);
      expect(viewAll.zoom).toBeGreaterThan(0);
      expect(viewAll.zoom).toBeLessThanOrEqual(viewAll.zoomFit);
      expect(viewAll.minZoom).toBe(viewAll.zoom);
      expect(viewAll.maxZoom).toBe(0.62);
      expect(viewAll.pans).toBe(false);
      const placed = scenePlacement(largeBounds, viewAll.zoom, viewAll);
      expect(placed.overflowX).toBe(false);
      expect(placed.overflowY).toBe(false);
      expect(placed.contentWidth).toBeLessThanOrEqual(viewAll.fitWidth);
      expect(placed.contentHeight).toBeLessThanOrEqual(viewAll.fitHeight);
      // Zooming in for detail stays allowed from the unconstrained floor up to maxDisplayScale.
      expect(resolveZoom(0.62, viewAll)).toBe(0.62);
      expect(resolveZoom(viewAll.zoom * 1.2, viewAll)).toBeCloseTo(viewAll.zoom * 1.2, 10);
      expect(resolveZoom(0.001, viewAll)).toBe(viewAll.zoom);
    }

    // Explicit fullscreen viewHeight uses the full screen area and yields a larger scale than inline.
    const inlineMobile = sceneFit({ bounds: { x: 0, y: 0, width: 1200, height: 1800 }, viewWidth: 390, windowHeight: 844, unconstrained: true });
    const fullscreenMobile = sceneFit({ bounds: { x: 0, y: 0, width: 1200, height: 1800 }, viewWidth: 390, windowHeight: 844, viewHeight: 780, unconstrained: true });
    expect(fullscreenMobile.fitHeight).toBe(780);
    expect(fullscreenMobile.zoom).toBeGreaterThan(inlineMobile.zoom);
    expect(fullscreenMobile.pans).toBe(false);
    expect(scenePlacement({ x: 0, y: 0, width: 1200, height: 1800 }, fullscreenMobile.zoom, fullscreenMobile)).toMatchObject({
      overflowX: false,
      overflowY: false,
    });

    // Precedence of viewHeight vs fitToWindow vs unconstrained (DE-2 + « Tout voir »).
    const tallBounds = { x: 0, y: 0, width: 1200, height: 1800 };
    const fitWindowInline = sceneFit({ bounds: tallBounds, viewWidth: 800, windowHeight: 900, fitToWindow: true });
    const fitWindowFullscreen = sceneFit({ bounds: tallBounds, viewWidth: 800, windowHeight: 900, viewHeight: 820, fitToWindow: true });
    expect(fitWindowFullscreen.fitHeight).toBe(820);
    expect(fitWindowFullscreen.zoom).toBeLessThanOrEqual(fitWindowInline.zoom);
    expect(fitWindowFullscreen.pans).toBe(false);
    const composed = sceneFit({ bounds: largeBounds, viewWidth: 390, windowHeight: 844, fitToWindow: true, unconstrained: true });
    expect(composed.zoom).toBeLessThan(0.30);
    expect(composed.zoom).toBeGreaterThan(0);
    expect(composed.pans).toBe(false);
    expect(scenePlacement(largeBounds, composed.zoom, composed)).toMatchObject({ overflowX: false, overflowY: false });

    // Extreme sub-quantum scene stays strictly positive (never collapses to scale 0).
    const extreme = sceneFit({ bounds: { x: 0, y: 0, width: 1_000_000, height: 500_000 }, viewWidth: 390, windowHeight: 844, unconstrained: true });
    expect(extreme.zoom).toBeGreaterThan(0);
    expect(extreme.zoom).toBe(extreme.zoomFit);
    expect(extreme.pans).toBe(false);

    // Default labels expose viewAll/fullscreen while keeping older typed label objects compatible.
    expect(DEFAULT_SCENE_LABELS.viewAll).toBe("View all");
    expect(DEFAULT_SCENE_LABELS.fullscreen).toBe("Fullscreen");
    const legacyLabels: DiagramSceneFigureLabels = {
      navigator: "Nav",
      step: "Step",
      scenario: "Scenario",
      count: "{n}",
      node: "Node",
      previous: "Prev",
      next: "Next",
      allScenarios: "All",
      controls: "Zoom",
      zoomIn: "In",
      zoomOut: "Out",
      fit: "Fit",
      zoomLevel: (p) => `${p}%`,
      viewport: "Diagram",
      expand: (t) => t,
      collapse: (t) => t,
    };
    expect(legacyLabels.viewAll).toBeUndefined();
    expect(legacyLabels.fullscreen).toBeUndefined();
  });
});

/**
 * The r7 head and label units of lot RD-26: a `generic@2` scene keeps a
 * 14.8 x 12.4 x 13.5 head (17 x 14.3 x 15.5 emphasised) at every display
 * scale, and its labels are 18 world units above an 8 px overview floor
 * (owner ruling of 11/12, PR #440: the 7 px floor of r2 is removed).
 */
describe("r7 head and label units on an architecture scene (RD-26)", () => {
  // Owner ruling of 12/12 (Rule A): the r7 label box and its readability floor
  // belong to the scenes that explicitly ask for r7. `r7Label` authors the
  // default `arrow` head on every link, which opts the scene in without
  // changing its geometry; the head units below hold either way.
  function resolvedAt(shape: "side-by-side" | "three-zones", paintZoom: number, options: ArrivalSceneOptions = {}): SceneModel {
    const { input } = arrivalScene(shape, options);
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error("scene refused: " + JSON.stringify(result.refusals));
    return resolveSceneAtZoom(result, input, paintZoom);
  }

  const heads = (scene: SceneModel): readonly SceneEdgeModel[] => scene.edges.filter((edge) => edge.head !== undefined);

  it("keeps the world-unit head of every link at paint zoom 0.30, 0.45 and 0.62 (R26-04)", () => {
    // R26-04: the head no longer depends on the zoom — the values at 0.45 and
    // 0.62 equal those at 0.30 on every link of both scenes.
    // The remaining O-1 clamped link is recorded per zoom below, not
    // compared across zooms. Owner r3 (09/12, option D) straightens the
    // side-by-side link under the light-spacing budget, so it holds its
    // full 14.8 head at every zoom and joins the equality comparison.
    const clampedLinks = new Set(["three-zones|occurrence:r.lnk-02"]);
    for (const shape of ["side-by-side", "three-zones"] as const) {
      const base = new Map(heads(resolvedAt(shape, 0.3)).map((edge) => [edge.occurrence, edge.head!]));
      for (const paintZoom of [0.45, 0.62]) {
        for (const edge of heads(resolvedAt(shape, paintZoom))) {
          if (clampedLinks.has(`${shape}|${String(edge.occurrence)}`)) continue;
          const reference = base.get(edge.occurrence);
          expect(reference, `${shape} ${edge.occurrence} at ${paintZoom}`).toBeDefined();
          expect(edge.head!.lengthWorld, `${shape} ${edge.occurrence} lengthWorld at ${paintZoom}`).toBeCloseTo(reference!.lengthWorld, 3);
          expect(edge.head!.widthWorld, `${shape} ${edge.occurrence} widthWorld at ${paintZoom}`).toBeCloseTo(reference!.widthWorld, 3);
          expect(edge.head!.pullbackWorld, `${shape} ${edge.occurrence} pullbackWorld at ${paintZoom}`).toBeCloseTo(reference!.pullbackWorld, 3);
        }
      }
    }
    const headOf = (scene: SceneModel, occurrence: string): NonNullable<SceneEdgeModel["head"]> => {
      const edge = heads(scene).find((candidate) => candidate.occurrence === occurrence);
      if (edge?.head === undefined) throw new Error(`no headed edge ${occurrence}`);
      return edge.head;
    };
    for (const paintZoom of [0.3, 0.45, 0.62]) {
      for (const occurrence of ["occurrence:r.lnk-01", "occurrence:r.lnk-03", "occurrence:r.lnk-04"]) {
        const head = headOf(resolvedAt("three-zones", paintZoom), occurrence);
        expect(head.lengthWorld, `${occurrence} lengthWorld at ${paintZoom}`).toBeCloseTo(14.8, 3);
        expect(head.widthWorld, `${occurrence} widthWorld at ${paintZoom}`).toBeCloseTo(12.4, 3);
        expect(head.pullbackWorld, `${occurrence} pullbackWorld at ${paintZoom}`).toBeCloseTo(13.5, 3);
      }
      // OPEN O-1 (RD-26-amend-1 §7): no arrival room, the head is clamped. Recorded, not a target.
      expect(headOf(resolvedAt("three-zones", paintZoom), "occurrence:r.lnk-02")!.lengthWorld, `three-zones r.lnk-02 lengthWorld at ${paintZoom}`).toBeCloseTo(6.5, 1);
      // Owner r3 (option D): the side-by-side link straightens within the
      // light-spacing budget and holds its full head at every zoom.
      expect(headOf(resolvedAt("side-by-side", paintZoom), "occurrence:r.lnk-01")!.lengthWorld, `side-by-side r.lnk-01 lengthWorld at ${paintZoom}`).toBeCloseTo(14.8, 3);
    }
  });

  const R7: ArrivalSceneOptions = { r7Label: true };

  // The emphasised head (17 x 14.3, pullback 15.5) needs an emphasised link,
  // which view validation only accepts under the @2 pin; its world-unit size is
  // read from the head spec by T-01 (connectorHeadWorld.test.ts) instead of
  // being re-derived from a scene whose presentation pin this helper fixes.
  it("holds non-flow r7 labels at 18 world units above an 8 px floor and enlarges them below it (R26-05, owner ruling of 11/12)", () => {
    // Owner ruling of 11/12 (PR #440): the floor is 8 px again (with the 2% slip,
    // 8.16 px), so 0.62 stays at plain 18 units and 0.45 is enlarged just enough.
    expect(resolvedAt("side-by-side", 0.45, R7).overviewEdgeLabelSize).toBe(18.140625);
    expect(resolvedAt("three-zones", 0.45, R7).overviewEdgeLabelSize).toBe(18.140625);
    for (const paintZoom of [0.62]) {
      expect(resolvedAt("side-by-side", paintZoom, R7).overviewEdgeLabelSize, String(paintZoom)).toBeUndefined();
      expect(resolvedAt("three-zones", paintZoom, R7).overviewEdgeLabelSize, String(paintZoom)).toBeUndefined();
    }
    expect(resolvedAt("side-by-side", 0.3, R7).overviewEdgeLabelSize).toBe(27.203125);
    expect(resolvedAt("three-zones", 0.3, R7).overviewEdgeLabelSize).toBe(27.203125);
    // Rule A (owner ruling of 12/12): the same scene without the opt-in keeps
    // its own label boxes — no pill floor and no 18-unit enlargement.
    for (const paintZoom of [0.3, 0.45, 0.62]) {
      expect(resolvedAt("side-by-side", paintZoom).overviewEdgeLabelSize, String(paintZoom)).toBeUndefined();
      expect(resolvedAt("three-zones", paintZoom).overviewEdgeLabelSize, String(paintZoom)).toBeUndefined();
    }
  });
});

/**
 * N-2 at the scene-model level (RD-26 §6 item 8, before RD-01b gives the rule
 * a harness function): every drawn relation yields exactly one scene edge,
 * attached to both cards.
 */
describe("one edge per drawn relation, attached on both borders (T-09 / R26-07)", () => {
  function attached(result: { view: { relationOccurrences: Record<string, unknown> } }, scene: SceneModel, input: SceneLayoutInput): void {
    const rects = new Map<string, SceneNodeModel["rect"]>(
      scene.nodes.filter((node) => node.kind !== "zone").map((node) => [node.occurrence as string, node.rect]),
    );
    const onBorder = (point: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }): boolean => {
      const insideX = point.x >= rect.x - 1e-6 && point.x <= rect.x + rect.width + 1e-6;
      const insideY = point.y >= rect.y - 1e-6 && point.y <= rect.y + rect.height + 1e-6;
      const onVertical = Math.min(Math.abs(point.x - rect.x), Math.abs(point.x - (rect.x + rect.width))) <= 1e-6;
      const onHorizontal = Math.min(Math.abs(point.y - rect.y), Math.abs(point.y - (rect.y + rect.height))) <= 1e-6;
      return insideX && insideY && (onVertical || onHorizontal);
    };
    const relations = Object.keys(result.view.relationOccurrences).sort();
    for (const id of relations) {
      const drawn = scene.edges.filter((edge) => edge.occurrence === id);
      expect(drawn, id).toHaveLength(1);
      const edge = drawn[0]!;
      const occurrence = result.view.relationOccurrences[id] as {
        endpoints: readonly { role: string; occurrence: string }[];
      };
      const ends = new Map(occurrence.endpoints.map((endpoint) => [endpoint.role, endpoint.occurrence]));
      const sourceRect = rects.get(`occurrence:${ends.get("source")!.replace(/^occurrence:/, "")}`);
      const targetRect = rects.get(`occurrence:${ends.get("target")!.replace(/^occurrence:/, "")}`);
      expect(sourceRect, id).toBeDefined();
      expect(targetRect, id).toBeDefined();
      expect(onBorder(edge.points[0]!, sourceRect!), `${id} leaves its source`).toBe(true);
      if (edge.head !== undefined) expect(onBorder(edge.head.tip, targetRect!), `${id} arrives on its target`).toBe(true);
      expect(input.document.relations).toBeDefined();
    }
  }

  it("draws one edge per relation, from the source border to the target border (T-09)", () => {
    for (const shape of ["side-by-side", "three-zones"] as const) {
      const { input } = arrivalScene(shape);
      const result = layoutScene(input);
      if (result.status !== "laid-out") throw new Error("scene refused: " + JSON.stringify(result.refusals));
      attached(result, resolveScene(result, input), input);
    }
  });
});
