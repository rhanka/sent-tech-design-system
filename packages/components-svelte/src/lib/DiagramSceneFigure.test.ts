import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import * as canvas from "@sentropic/diagram-canvas";
import { defineHostContract } from "./DiagramSceneFigure.test-support.js";
import Dc2bContentSizeFixture from "./Dc2bContentSizeFixture.svelte";
import type { DiagramSceneSize, SceneLayoutCache, LayoutCacheConfig, LayoutCacheStats, createLayoutCache as hostCacheFactory } from "./index.js";

// The package checker compiles the actual consumer-facing barrel types.
function hostCacheTypes(config: LayoutCacheConfig, size: DiagramSceneSize): [SceneLayoutCache, LayoutCacheStats, DiagramSceneSize] {
  const create: typeof hostCacheFactory = canvas.createLayoutCache;
  const cache: SceneLayoutCache = create(config);
  return [cache, cache.stats(), size];
}
void hostCacheTypes;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MAX_DISPLAY_SCALE,
  DEFAULT_MIN_READABLE_SCALE,
  FIT_WINDOW_HEIGHT_SHARE,
  FIXED_CARD_HEIGHT,
  floorToQuantum,
  FIXED_CARD_WIDTH,
  MIN_ZOOM,
  type LayoutResult,
  type LineMeasurer,
  type Rect,
} from "@sentropic/diagram-canvas";
// The profile registry and executor bindings are host inputs of the figure.
// The design-system layering guard keeps `@sentropic/diagram-core` out of this
// package's manifest and bare imports, so the test — acting as the host —
// reads them from the built sibling workspace.
import {
  createView,
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  relationRef,
  shippedExecutorBindings,
  viewRef,
  type DsLayoutHintsV2,
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneCamera, DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "./diagramCardModel.js";
import {
  FIT_QUANTUM,
  layoutScene,
  parseDurationMs,
  parseEasing,
  resolveScene,
  scenePlacement,
  sceneFit,
  ZOOM_STEP_RATIO,
  type SceneDocument,
  type SceneLaidOut,
  type SceneOccurrenceRef,
  type ScenePresentation,
} from "@sentropic/diagram-canvas/diagramSceneModel";

/* ── scene fixtures ──────────────────────────────────────────────── */

defineHostContract({
  name: "Svelte", flush: tick,
  async mount(figureProps) {
    let size: { width: number; height: number } | undefined;
    const view = render(Dc2bContentSizeFixture, { figureProps: figureProps as unknown as DiagramSceneFigureProps, publish: value => { size = value; } });
    await tick();
    const viewport = view.container.querySelector<HTMLElement>(".st-diagramSceneFigure-viewport")!;
    return {
      viewport, size: () => size,
      toggle: async () => { await fireEvent.click(view.container.querySelector('button[aria-expanded]')!); await tick(); },
      pan: async () => { viewport.scrollLeft++; await fireEvent.scroll(viewport); },
      zoom: async () => { await fireEvent.wheel(viewport, { ctrlKey: true, deltaY: -1 }); },
      unmount: () => view.unmount(),
    };
  },
});

interface CardSpec {
  readonly id: string;
  readonly parent?: string;
  readonly container?: boolean;
}

const occurrence = (id: string): SceneOccurrenceRef => `occurrence:e.${id}` as SceneOccurrenceRef;

function sceneOf(
  name: string,
  cards: readonly CardSpec[],
  links: readonly { readonly from: string; readonly to: string; readonly label?: string }[] = [],
): { document: SceneDocument; presentation: ScenePresentation; hints: NonNullable<DiagramSceneFigureProps["hints"]> } {
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  const forms: Record<string, unknown> = {};
  const ordering: Record<string, string[]> = {};
  const rootOrder: string[] = [];
  for (const card of cards) {
    const ref = `entity:${card.id}`;
    entities[ref] = {
      id: ref,
      profile: "generic@2",
      type: card.container === true ? "container" : "node",
      attributes: { name: { kind: "text", value: card.id } },
    };
    forms[occurrence(card.id)] =
      card.container === true
        ? { form: "container", text: { kicker: "ZONE", title: `Zone ${card.id}`, subtitle: "Group" } }
        : { form: "card", text: { kicker: "CARD", title: `Card ${card.id}`, body: "Does one thing" } };
    if (card.parent === undefined) {
      rootOrder.push(ref);
      continue;
    }
    (ordering[`entity:${card.parent}`] ??= []).push(ref);
    relations[`relation:contains.${card.id}`] = {
      id: `relation:contains.${card.id}`,
      profile: "generic@2",
      type: "contains",
      endpoints: [
        { role: "parent", target: `entity:${card.parent}` },
        { role: "child", target: ref },
      ],
      attributes: {},
    };
  }
  for (const link of links) {
    const id = `relation:link.${link.from}.${link.to}`;
    relations[id] = {
      id,
      profile: "generic@2",
      type: "link",
      endpoints: [
        { role: "source", target: `entity:${link.from}` },
        { role: "target", target: `entity:${link.to}` },
      ],
      attributes: link.label === undefined ? {} : { label: { kind: "text", value: link.label } },
    };
  }
  return {
    document: {
      documentId: `document:${name}`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities,
      relations,
      ports: {},
      resources: {},
      extensions: [],
    } as unknown as SceneDocument,
    presentation: {
      contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
      entities: forms,
      legends: {},
      categoryTokens: [],
    } as unknown as ScenePresentation,
    hints: { rootOrder, ordering } as unknown as NonNullable<DiagramSceneFigureProps["hints"]>,
  };
}

const children = (zone: string, count: number): CardSpec[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${zone}${index + 1}`, parent: zone }));

/** Two zones of six cards and one free card, one labelled link: overflows any 16:9 box at 100 %. */
const WIDE = sceneOf(
  "wide",
  [
    { id: "a", container: true },
    ...children("a", 6),
    { id: "b", container: true },
    ...children("b", 6),
    { id: "c" },
  ],
  [{ from: "a1", to: "c", label: "calls" }],
);
const SINGLE = sceneOf("single", [{ id: "solo" }]);
/** Three root cards; the engine places the label of the p → r link. */
const LABELLED = sceneOf("labelled", [{ id: "p" }, { id: "q" }, { id: "r" }], [{ from: "p", to: "r", label: "ok" }]);
const EMPTY = sceneOf("empty", []);

/* ── host stubs: viewW, windowH, tokens, matchMedia ──────────────── */

let viewW = 1280;
let reducedMotion = false;
// jsdom does not inherit custom properties through getComputedStyle, so the
// theme is stubbed where the figure reads it: the computed style of its frame.
let tokens: Record<string, string> = {};
const setToken = (name: string, value: string | undefined): void => {
  if (value === undefined) delete tokens[name];
  else tokens[name] = value;
};
const TOKENS: Record<string, string> = {
  "--st-component-diagramScene-maxDisplayScale": String(DEFAULT_MAX_DISPLAY_SCALE),
  "--st-component-diagramScene-minReadableScale": String(DEFAULT_MIN_READABLE_SCALE),
  "--st-component-diagramScene-transitionDuration": "240ms",
  // Linear on purpose: interpolated rectangles are then exact midpoints.
  "--st-foundation-motion-easing": "cubic-bezier(0.25, 0.25, 0.75, 0.75)",
};

function setWindow(width: number, height: number): void {
  viewW = width;
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

beforeEach(() => {
  setWindow(1280, 720);
  reducedMotion = false;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => viewW });
  tokens = { ...TOKENS };
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = computed(element, pseudo);
    return new Proxy(style, {
      get(target, key) {
        if (key === "getPropertyValue") {
          return (name: string): string => tokens[name] ?? target.getPropertyValue(name);
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") && reducedMotion,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  vi.restoreAllMocks();
});

/* ── harness ─────────────────────────────────────────────────────── */

const cardLines = cardLineMeasurer();
/**
 * The shared card measurer, with edge labels at the DC-2a harness size
 * (9 px advance, 20 px line box): at the card body size (24 px) a one-line
 * label plus its margins is taller than the 32 px gutter cap and the engine
 * places none.
 */
const measureLines: LineMeasurer = (request) =>
  request.role === "edge-label"
    ? { lines: [request.text], width: request.text.length * 9, height: 20, overflow: false }
    : cardLines(request);

function mount(
  scene: ReturnType<typeof sceneOf>,
  extra: Partial<DiagramSceneFigureProps> = {},
) {
  const layouts: LayoutResult[] = [];
  const cameras: DiagramSceneCamera[] = [];
  const counting = vi.fn(measureLines);
  const result = render(DiagramSceneFigure, {
    props: {
      document: scene.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: scene.presentation,
      hints: scene.hints,
      measureLines: counting,
      title: "Scene",
      onLayout: (layout: LayoutResult) => layouts.push(layout),
      onCameraChange: (camera: DiagramSceneCamera) => cameras.push(camera),
      ...extra,
    },
  });
  const root = result.container;
  const figure = root.querySelector("figure") as HTMLElement;
  const viewport = root.querySelector(".st-diagramSceneFigure-viewport") as HTMLElement;
  const world = root.querySelector(".st-diagramSceneFigure-world") as HTMLElement;
  const button = (name: string): HTMLButtonElement =>
    [...root.querySelectorAll("button")].find(
      (candidate) => candidate.getAttribute("aria-label") === name || candidate.textContent?.trim() === name,
    ) as HTMLButtonElement;
  const zoom = (): number => Number(figure.dataset["zoom"]);
  const readout = (): string => (root.querySelector("output")?.textContent ?? "").trim();
  const rectOf = (id: string): Rect => {
    const node = [...root.querySelectorAll<HTMLElement>("[data-scene-occurrence]")].find(
      (candidate) => candidate.dataset["sceneOccurrence"] === occurrence(id),
    );
    if (node === undefined) throw new Error(`no node drawn for ${id}`);
    return {
      x: parseFloat(node.style.left),
      y: parseFloat(node.style.top),
      width: parseFloat(node.style.width),
      height: parseFloat(node.style.height),
    };
  };
  const drawn = (): string[] =>
    [...root.querySelectorAll<HTMLElement>("[data-scene-occurrence]")].map(
      (candidate) => candidate.dataset["sceneOccurrence"] ?? "",
    );
  const toggle = (zone: string): HTMLButtonElement => {
    const node = [...root.querySelectorAll<HTMLElement>("[data-scene-occurrence]")].find(
      (candidate) => candidate.dataset["sceneOccurrence"] === occurrence(zone),
    );
    return node?.querySelector("button[aria-expanded]") as HTMLButtonElement;
  };
  const lastLayout = (): SceneLaidOut => {
    const last = layouts[layouts.length - 1];
    if (last === undefined || last.status !== "laid-out") throw new Error("no laid-out result");
    return last;
  };
  return { ...result, root, figure, viewport, world, button, zoom, readout, rectOf, drawn, toggle, layouts, cameras, counting, lastLayout };
}

/** The scene model the engine emits for a fixture and fold state, with no figure involved. */
function modelOf(scene: ReturnType<typeof sceneOf>, collapsed: readonly string[] = []) {
  const input = {
    document: scene.document,
    registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
    bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
    presentation: scene.presentation,
    hints: scene.hints,
    measureLines,
    collapsed: collapsed.map(occurrence),
  };
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
  return { result, model: resolveScene(result, input) };
}

const resize = async (width: number, height: number): Promise<void> => {
  setWindow(width, height);
  window.dispatchEvent(new Event("resize"));
  await tick();
};

/* ── camera ──────────────────────────────────────────────────────── */

describe("DiagramSceneFigure camera", () => {
  it("Z-8 initial camera is the host fit of the scene bounds, never the layout fit.zoom", async () => {
    const view = mount(WIDE);
    await tick();
    const { result, model } = modelOf(WIDE);
    const fit = sceneFit({ bounds: model.bounds!, viewWidth: 1280, windowHeight: 720 });
    expect(view.zoom()).toBe(fit.zoom);
    // The layout report is floored at MIN_ZOOM (0.75) and written into the
    // emitted view camera: the host reads neither.
    expect(result.fit.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(result.view.presentation.camera.zoom).toBe(result.fit.zoom);
    expect(view.zoom()).toBeLessThan(result.fit.zoom);
    expect(view.zoom()).toBeLessThanOrEqual(DEFAULT_MAX_DISPLAY_SCALE);
  });

  it("Z-1 / AC-13 zoom clamps at MAX_DISPLAY_SCALE through buttons, keys, wheel and setZoom; zoom-in is disabled at the cap", async () => {
    const view = mount(SINGLE);
    await tick();
    // A single card fits: the camera already sits at the cap.
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.button("Zoom in").disabled).toBe(true);
    await fireEvent.keyDown(view.viewport, { key: "+" });
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    await fireEvent.wheel(view.viewport, { ctrlKey: true, deltaY: -4000 });
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    view.component.setZoom(3);
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    view.component.setZoom(Number.POSITIVE_INFINITY);
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);

    const wide = mount(WIDE);
    await tick();
    for (let step = 0; step < 40; step += 1) {
      if (wide.button("Zoom in").disabled) break;
      await fireEvent.click(wide.button("Zoom in"));
    }
    expect(wide.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(wide.button("Zoom in").disabled).toBe(true);
    expect(wide.button("Zoom out").disabled).toBe(false);
  });

  it("Z-1 / Z-2 a two-finger pinch zooms inside the same range", async () => {
    const view = mount(WIDE);
    await tick();
    const touch = (type: string, pointerId: number, clientX: number): Event =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId, pointerType: "touch", clientX, clientY: 0 });
    view.viewport.dispatchEvent(touch("pointerdown", 1, 0));
    view.viewport.dispatchEvent(touch("pointerdown", 2, 100));
    // Spread far beyond the cap: clamped.
    view.viewport.dispatchEvent(touch("pointermove", 2, 5000));
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    // Pinch far below the fit: clamped at the lower bound.
    view.viewport.dispatchEvent(touch("pointermove", 2, 1));
    await tick();
    expect(view.zoom()).toBe(view.component.getCamera().minZoom);
    view.viewport.dispatchEvent(touch("pointerup", 2, 1));
    view.viewport.dispatchEvent(touch("pointerup", 1, 0));
    // One finger alone scrolls and never zooms.
    view.viewport.dispatchEvent(touch("pointerdown", 3, 0));
    view.viewport.dispatchEvent(touch("pointermove", 3, 400));
    await tick();
    expect(view.zoom()).toBe(view.component.getCamera().minZoom);
  });

  it("AC-22 at readout 100 % a card renders at 460 × 200 × MAX_DISPLAY_SCALE, never at its natural size", async () => {
    const view = mount(SINGLE);
    await tick();
    expect(view.readout()).toBe("100 %");
    const rect = view.rectOf("solo");
    expect(rect.width).toBe(FIXED_CARD_WIDTH);
    expect(rect.height).toBe(FIXED_CARD_HEIGHT);
    // Geometry is untouched; the scale is the world transform alone.
    expect(view.world.style.transform).toContain(`scale(${DEFAULT_MAX_DISPLAY_SCALE})`);
    expect(rect.width * view.zoom()).toBeCloseTo(285.2, 5);
    expect(rect.height * view.zoom()).toBeCloseTo(124, 5);
    expect(view.viewport.style.getPropertyValue("--st-diagram-zoom")).toBe(String(DEFAULT_MAX_DISPLAY_SCALE));
  });

  it("Z-5 readout is round(zoom / MAX_DISPLAY_SCALE × 100), exposed with an accessible name", async () => {
    const view = mount(WIDE, { labels: { zoomLevel: (percent) => `Zoom à ${percent} %` } });
    await tick();
    const expected = Math.round((view.zoom() / DEFAULT_MAX_DISPLAY_SCALE) * 100);
    expect(expected).toBeLessThan(100);
    expect(view.readout()).toBe(`${expected} %`);
    expect(view.figure.dataset["zoomReadout"]).toBe(String(expected));
    expect(view.root.querySelector("output")?.getAttribute("aria-label")).toBe(`Zoom à ${expected} %`);
  });

  it("Z-2 / AC-14 zoom-out reaches zoomFit by control, key and Ctrl+wheel, then disables; no state offers zoom-in only", async () => {
    const view = mount(WIDE);
    await tick();
    view.component.setZoom(DEFAULT_MAX_DISPLAY_SCALE);
    await tick();
    const { model } = modelOf(WIDE);
    const fit = sceneFit({ bounds: model.bounds!, viewWidth: 1280, windowHeight: 720 });
    expect(view.button("Zoom out").disabled).toBe(false);
    await fireEvent.click(view.button("Zoom out"));
    expect(view.zoom()).toBeCloseTo(DEFAULT_MAX_DISPLAY_SCALE / ZOOM_STEP_RATIO, 10);
    await fireEvent.keyDown(view.viewport, { key: "-" });
    expect(view.zoom()).toBeCloseTo(Math.max(fit.minZoom, DEFAULT_MAX_DISPLAY_SCALE / ZOOM_STEP_RATIO ** 2), 10);
    await fireEvent.wheel(view.viewport, { ctrlKey: true, deltaY: 100000 });
    expect(view.zoom()).toBe(fit.minZoom);
    expect(view.button("Zoom out").disabled).toBe(true);
    expect(view.button("Zoom in").disabled).toBe(false);
    // A plain wheel scrolls and never zooms.
    await fireEvent.wheel(view.viewport, { deltaY: -4000 });
    expect(view.zoom()).toBe(fit.minZoom);
  });

  it("Z-3 / AC-23 fit frames the drawing on both axes of the fit box min(viewW·9/16, 0.85·windowH) × viewW, centred", async () => {
    const view = mount(WIDE);
    await tick();
    const { model } = modelOf(WIDE);
    const bounds = model.bounds!;
    for (const [width, height] of [
      [1920, 1080],
      [1280, 720],
      // A short window: 0.85 × windowH is the tighter side of the fit box.
      [1600, 500],
    ] as const) {
      await resize(width, height);
      view.component.setZoom(DEFAULT_MAX_DISPLAY_SCALE);
      await tick();
      await fireEvent.click(view.button("Fit"));
      let fitHeight = Math.min((width * 9) / 16, FIT_WINDOW_HEIGHT_SHARE * height);
      const raw = Math.min((width - 2) / bounds.width, (fitHeight - 2) / bounds.height, DEFAULT_MAX_DISPLAY_SCALE);
      // The applied fit is the quantum at or below the raw fit, never above it;
      // the cap and the readability floor (BF-2) apply as they are.
      const applied = raw >= DEFAULT_MAX_DISPLAY_SCALE ? raw : Math.max(DEFAULT_MIN_READABLE_SCALE, floorToQuantum(raw, FIT_QUANTUM));
      fitHeight = Math.min(fitHeight, Math.ceil((bounds.height * applied + 2) * 64) / 64);
      expect(view.viewport.style.height).toBe(`${fitHeight}px`);
      expect(view.zoom()).toBe(applied);
      expect(view.zoom()).toBeLessThanOrEqual(DEFAULT_MAX_DISPLAY_SCALE);
      const placed = scenePlacement(bounds, view.zoom(), { fitWidth: width, fitHeight });
      // One scale: the transform prints the camera zoom as it is.
      expect(view.world.style.transform).toBe(
        `translate(${placed.translateX}px,${placed.translateY}px) scale(${view.zoom()})`,
      );
      expect(view.viewport.style.getPropertyValue("--st-diagram-zoom")).toBe(String(view.zoom()));
      if (raw >= DEFAULT_MIN_READABLE_SCALE) {
        // Whole drawing inside the box, centred on both axes.
        expect(bounds.width * view.zoom()).toBeLessThanOrEqual(width + 1e-6);
        expect(bounds.height * view.zoom()).toBeLessThanOrEqual(fitHeight + 1e-6);
        expect(placed.translateX + bounds.x * view.zoom()).toBeCloseTo((width - bounds.width * view.zoom()) / 2, 6);
        expect(placed.translateY + bounds.y * view.zoom()).toBeCloseTo((fitHeight - bounds.height * view.zoom()) / 2, 6);
        expect(view.viewport.dataset["pans"]).toBe("false");
      } else {
        // Below the floor the box keeps its size and scrolls from its start.
        expect(view.viewport.dataset["pans"]).toBe("true");
        expect(view.viewport.scrollLeft).toBe(0);
        expect(view.viewport.scrollTop).toBe(0);
      }
    }
  });

  it("BF-7 the fit bbox is the scene bounds united with the engine's emitted label boxes", async () => {
    const { result, model } = modelOf(LABELLED);
    expect(result.warnings.filter((warning) => warning.code === "label-unplaced")).toEqual([]);
    expect(model.labels.map((entry) => entry.lines)).toEqual([["ok"]]);
    for (const entry of model.labels) expect(entry.box).toMatchObject({ width: result.labelBoxes![entry.occurrence]!.width, height: result.labelBoxes![entry.occurrence]!.height });
    const bounds = model.bounds!;
    const inside = (box: Rect): void => {
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.y).toBeGreaterThanOrEqual(bounds.y);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    };
    for (const node of model.nodes) inside(node.rect);
    for (const entry of model.labels) inside(entry.box);
    for (const edge of model.edges) for (const point of edge.points) inside({ ...point, width: 0, height: 0 });
    // The host never draws a label the engine reported unplaced, in any fold state.
    for (const folds of [[], ["a"], ["a", "b"]]) {
      const folded = modelOf(WIDE, folds);
      const unplaced = folded.result.warnings.filter((warning) => warning.code === "label-unplaced").length;
      expect(folded.model.labels.length).toBe(1 - unplaced);
      for (const entry of folded.model.labels) expect(entry.box).toMatchObject({ width: folded.result.labelBoxes![entry.occurrence]!.width, height: folded.result.labelBoxes![entry.occurrence]!.height });
    }
    // The figure draws the label at its box and fits that same bbox.
    const view = mount(LABELLED);
    await tick();
    const drawnLabel = view.root.querySelector("[data-scene-label]") as HTMLElement;
    expect(drawnLabel.textContent?.trim()).toBe("ok");
    expect(parseFloat(drawnLabel.style.left)).toBe(model.labels[0]!.box.x);
    expect(parseFloat(drawnLabel.style.top)).toBe(model.labels[0]!.box.y);
    expect(view.root.querySelectorAll("polyline[data-scene-edge]").length).toBe(1);
    expect(view.zoom()).toBe(sceneFit({ bounds, viewWidth: 1280, windowHeight: 720 }).zoom);
  });

  it("Z-4 reset returns to fit: the fit control and the 0 key share one action", async () => {
    const view = mount(WIDE);
    await tick();
    const fitZoom = view.zoom();
    await fireEvent.click(view.button("Zoom in"));
    expect(view.zoom()).toBeGreaterThan(fitZoom);
    await fireEvent.click(view.button("Fit"));
    expect(view.zoom()).toBe(fitZoom);
    await fireEvent.click(view.button("Zoom in"));
    await fireEvent.keyDown(view.viewport, { key: "0" });
    expect(view.zoom()).toBe(fitZoom);
    expect(view.component.getCamera().fitZoom).toBe(fitZoom);
  });

  it("Z-3 fit is one scale and a fixed point: repeated Fit keeps the camera while painted rects flip on the layout grid", async () => {
    // Painted rects derive from the rendered world transform, never from
    // camera state. Edges land on the 1/64 CSS px layout grid, every node
    // carries ink the model geometry lacks, and the world origin moves by
    // one LayoutUnit on every other read: two consecutive reads of the same
    // paint never agree.
    const snap = (px: number): number => Math.round(px * 64) / 64;
    const original = Element.prototype.getBoundingClientRect;
    let reads = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const world = this.closest<HTMLElement>(".st-diagramSceneFigure-world");
      if (world === null) return original.call(this);
      const [tx, ty, scale] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/
        .exec(world.style.transform)!.slice(1).map(Number) as [number, number, number];
      if (this === world) {
        reads++;
        return new DOMRect(snap(tx) - (reads % 2) / 64, snap(ty) - (reads % 2) / 64, 0, 0);
      }
      if (!(this instanceof HTMLElement) || !this.matches("[data-scene-occurrence]")) return new DOMRect();
      const x = parseFloat(this.style.left), y = parseFloat(this.style.top);
      const left = snap(tx + x * scale), top = snap(ty + (y - 40) * scale);
      return new DOMRect(left, top, snap(tx + (x + parseFloat(this.style.width)) * scale) - left,
        snap(ty + (y + parseFloat(this.style.height)) * scale) - top);
    });
    const zooms: number[] = [];
    for (const [width, height] of [[1920, 1080], [1600, 900], [600, 720]] as const) {
      setWindow(width, height);
      const view = mount(WIDE);
      await tick();
      await tick();
      const state = () => ({
        zoom: view.zoom(),
        transform: view.world.style.transform,
        viewport: view.viewport.style.cssText,
        extent: (view.root.querySelector(".st-diagramSceneFigure-extent") as HTMLElement).style.cssText,
        camera: view.cameras.at(-1),
      });
      const settled = state();
      zooms.push(settled.zoom);
      // The painted ink was read: the camera no longer frames the model bounds.
      expect(reads).toBeGreaterThan(0);
      const modelBounds = modelOf(WIDE).model.bounds!;
      const modelFit = sceneFit({ bounds: modelBounds, viewWidth: width, windowHeight: height });
      const modelPlaced = scenePlacement(modelBounds, modelFit.zoom, modelFit);
      expect(settled.transform).not.toBe(`translate(${modelPlaced.translateX}px,${modelPlaced.translateY}px) scale(${modelFit.zoom})`);
      for (let repeat = 0; repeat < 5; repeat++) {
        const before = reads;
        await fireEvent.click(view.button("Fit"));
        await tick();
        expect(reads).toBe(before + 1);
        expect(state(), `${width}: Fit ${repeat + 1}`).toEqual(settled);
      }
      // One scale: the transform, data-zoom, the camera and the CSS custom
      // property carry the same number, on the 1e-3 fit grid.
      const scale = Number(/scale\(([-\d.e+]+)\)/.exec(settled.transform)![1]);
      expect(scale).toBe(settled.zoom);
      expect(scale).toBe(Number(scale.toFixed(3)));
      expect([settled.camera!.zoom, settled.camera!.fitZoom, settled.camera!.minZoom]).toEqual([scale, scale, scale]);
      expect(view.viewport.style.getPropertyValue("--st-diagram-zoom")).toBe(String(scale));
      if (settled.zoom < DEFAULT_MAX_DISPLAY_SCALE) {
        // From an interactive zoom the read goes through another transform.
        await fireEvent.click(view.button("Zoom in"));
        expect(view.zoom()).toBeGreaterThan(settled.zoom);
        expect(view.world.style.transform.endsWith(`scale(${view.zoom()})`)).toBe(true);
        await fireEvent.click(view.button("Fit"));
        await tick();
        expect(state(), `${width}: Fit after zoom`).toEqual(settled);
      }
      view.unmount();
    }
    // The three windows cover the cap, an uncapped fit and the floor.
    expect(zooms[0]).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(zooms[1]).toBeGreaterThan(DEFAULT_MIN_READABLE_SCALE);
    expect(zooms[1]).toBeLessThan(DEFAULT_MAX_DISPLAY_SCALE);
    expect(zooms[2]).toBe(DEFAULT_MIN_READABLE_SCALE);
  });

  it("empty scene fits at 100 %", async () => {
    const view = mount(EMPTY);
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.readout()).toBe("100 %");
    expect(view.drawn()).toEqual([]);
    expect(view.button("Zoom in").disabled).toBe(true);
    expect(view.button("Zoom out").disabled).toBe(true);
  });

  it("Z-6 / AC-15 zoom, fit, reset and resize run no layout and change no rectangle or orientation", async () => {
    const view = mount(WIDE);
    await tick();
    const layoutsBefore = view.layouts.length;
    const measuresBefore = view.counting.mock.calls.length;
    const rectsBefore = view.drawn().map((id) => [id, view.rectOf(id.replace("occurrence:e.", ""))]);
    const orientations = view.lastLayout().orientations;
    await fireEvent.click(view.button("Zoom in"));
    await fireEvent.click(view.button("Zoom out"));
    await fireEvent.keyDown(view.viewport, { key: "+" });
    await fireEvent.wheel(view.viewport, { ctrlKey: true, deltaY: 300 });
    view.component.setZoom(0.5);
    await tick();
    await fireEvent.click(view.button("Fit"));
    await resize(1024, 768);
    expect(view.layouts.length).toBe(layoutsBefore);
    // No layout, and no label replay either: the measurer is never called.
    expect(view.counting.mock.calls.length).toBe(measuresBefore);
    expect(view.drawn().map((id) => [id, view.rectOf(id.replace("occurrence:e.", ""))])).toEqual(rectsBefore);
    expect(view.lastLayout().orientations).toEqual(orientations);
  });

  it("Z-7 a fold or resize refits the whole figure and resets explicit zoom and pan", async () => {
    reducedMotion = true;
    setWindow(800, 600);
    const view = mount(WIDE, { defaultFolds: [occurrence("a"), occurrence("b")] });
    await tick();
    // Folded, three cards fit at the cap with no overflow.
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.viewport.dataset["pans"]).toBe("false");
    const foldedHeight = parseFloat(view.viewport.style.height);

    // Unfolding refits immediately (zoom + viewport height) so the whole unfolded diagram fits without overflow.
    await fireEvent.click(view.toggle("a"));
    await tick();
    await tick();
    const unfoldedFit = view.zoom();
    expect(unfoldedFit).toBeGreaterThanOrEqual(DEFAULT_MIN_READABLE_SCALE);
    expect(unfoldedFit).toBeLessThan(DEFAULT_MAX_DISPLAY_SCALE);
    expect(unfoldedFit).toBe(view.component.getCamera().fitZoom);
    expect(view.viewport.dataset["pans"]).toBe("false");
    expect(parseFloat(view.viewport.style.height)).toBeGreaterThan(foldedHeight);
    // Fit is already satisfied: activating Fit keeps the exact same zoom.
    await fireEvent.click(view.button("Fit"));
    await tick();
    expect(view.zoom()).toBe(unfoldedFit);

    // The user can zoom and pan until the next resize.
    view.component.setZoom(DEFAULT_MAX_DISPLAY_SCALE);
    await tick();
    view.viewport.scrollLeft = 40;
    view.viewport.scrollTop = 20;
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.viewport.dataset["pans"]).toBe("true");
    await resize(820, 600);
    expect(view.zoom()).toBe(view.component.getCamera().fitZoom);
    expect(view.zoom()).toBeLessThan(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.viewport.scrollLeft).toBe(0);
    expect(view.viewport.scrollTop).toBe(0);

    view.component.setZoom(DEFAULT_MAX_DISPLAY_SCALE);
    await tick();
    view.viewport.scrollLeft = 40;
    view.viewport.scrollTop = 20;

    // Next fold toggle (folding back) drops the user zoom/pan and refits back to the folded scene.
    await fireEvent.click(view.toggle("a"));
    await tick();
    await tick();
    expect(view.component.getCamera().minZoom).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    expect(view.viewport.dataset["pans"]).toBe("false");
    expect(view.viewport.scrollLeft).toBe(0);
    expect(view.viewport.scrollTop).toBe(0);
    expect(parseFloat(view.viewport.style.height)).toBeCloseTo(foldedHeight, 2);
  });

  it("refits camera and frame height without overflow when unfolding the largest zone of a reference scene, and refits back on folding", async () => {
    const loadRefScene = (name: "architecture" | "ontology") => {
      const loadJson = (suffix: string) =>
        JSON.parse(
          readFileSync(
            fileURLToPath(
              new URL(`../../../diagram-canvas/tests/layout/dc2a/fixtures/h-cond/appctx-${name}.${suffix}.json`, import.meta.url),
            ).replace(/^\/@fs(?=\/)/, ""),
            "utf8",
          ),
        );
      const doc = loadJson("semantic") as SceneDocument;
      const viewDoc = loadJson(`view-${name}`) as NonNullable<DiagramSceneFigureProps["view"]> & {
        presentation: { diagram: ScenePresentation };
        groups: Record<string, { occurrence?: SceneOccurrenceRef }>;
      };
      const groups = Object.values(viewDoc.groups).flatMap((g) => (g.occurrence === undefined ? [] : [g.occurrence]));
      const prodLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
      let largestZone = groups[0]!;
      let largestArea = -1;
      for (const candidate of groups) {
        const res = layoutScene({
          document: doc,
          view: viewDoc,
          registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
          bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
          presentation: viewDoc.presentation.diagram,
          measureLines: prodLines,
          collapsed: groups.filter((id) => id !== candidate),
        });
        if (res.status !== "laid-out") continue;
        const b = resolveScene(res, {
          document: doc,
          view: viewDoc,
          presentation: viewDoc.presentation.diagram,
          measureLines: prodLines,
        }).bounds!;
        const area = b.width * b.height;
        if (area > largestArea) {
          largestArea = area;
          largestZone = candidate;
        }
      }
      return { doc, viewDoc, presentation: viewDoc.presentation.diagram, groups, largestZone };
    };

    // Simulate painted geometry on the 1/64 CSS px layout grid so measureRenderedBounds
    // and shouldRefitRenderedBounds actively run on fold/unfold settle.
    const snap = (px: number): number => Math.round(px * 64) / 64;
    const originalRect = Element.prototype.getBoundingClientRect;
    const sheet = document.createElement("style");
    sheet.textContent = ".st-diagramSceneFigure-edge { fill: none; stroke: rgb(100, 116, 139); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }";
    document.head.append(sheet);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const world = this.closest<HTMLElement>(".st-diagramSceneFigure-world");
      if (world === null) return originalRect.call(this);
      const match = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform);
      if (match === null) return new DOMRect();
      const [tx, ty, scale] = match.slice(1).map(Number) as [number, number, number];
      if (this === world) return new DOMRect(snap(tx), snap(ty), 0, 0);
      if (this.matches("[data-scene-edge]")) {
        const pts = (this.getAttribute("points") ?? "").trim().split(/\s+/).filter(Boolean).map((p) => p.split(",").map(Number) as [number, number]);
        if (pts.length === 0) return new DOMRect();
        const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
        const left = snap(tx + Math.min(...xs) * scale), top = snap(ty + Math.min(...ys) * scale);
        return new DOMRect(left, top, snap(tx + Math.max(...xs) * scale) - left, snap(ty + Math.max(...ys) * scale) - top);
      }
      if (!(this instanceof HTMLElement) || !this.matches("[data-scene-occurrence],[data-scene-label]")) return new DOMRect();
      const x = parseFloat(this.style.left), y = parseFloat(this.style.top);
      const w = parseFloat(this.style.width), h = parseFloat(this.style.height);
      const left = snap(tx + x * scale), top = snap(ty + y * scale);
      return new DOMRect(left, top, snap(tx + (x + w) * scale) - left, snap(ty + (y + h) * scale) - top);
    });

    const assertNoOverflow = (root: HTMLElement, frameW: number): { height: number; zoom: number } => {
      const figure = root.querySelector<HTMLElement>("figure")!;
      const viewport = root.querySelector<HTMLElement>(".st-diagramSceneFigure-viewport")!;
      const extent = root.querySelector<HTMLElement>(".st-diagramSceneFigure-extent")!;
      const world = root.querySelector<HTMLElement>(".st-diagramSceneFigure-world")!;
      const zoom = Number(figure.dataset["zoom"]);
      const height = parseFloat(viewport.style.height);
      const [tx, ty, scale] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform)!.slice(1).map(Number) as [number, number, number];
      expect(scale).toBe(zoom);
      expect(viewport.dataset["pans"]).toBe("false");
      expect(viewport.style.overflowX).toBe("hidden");
      expect(viewport.style.overflowY).toBe("hidden");
      expect(parseFloat(extent.style.width)).toBeLessThanOrEqual(frameW + 0.5);
      expect(parseFloat(extent.style.height)).toBeLessThanOrEqual(height + 0.5);
      for (const node of root.querySelectorAll<HTMLElement>("[data-scene-occurrence],[data-scene-label]")) {
        const x = parseFloat(node.style.left), y = parseFloat(node.style.top);
        const w = parseFloat(node.style.width), h = parseFloat(node.style.height);
        expect(tx + x * zoom).toBeGreaterThanOrEqual(-0.5);
        expect(ty + y * zoom).toBeGreaterThanOrEqual(-0.5);
        expect(tx + (x + w) * zoom).toBeLessThanOrEqual(frameW + 0.5);
        expect(ty + (y + h) * zoom).toBeLessThanOrEqual(height + 0.5);
      }
      for (const edge of root.querySelectorAll("[data-scene-edge]")) {
        for (const pt of (edge.getAttribute("points") ?? "").trim().split(/\s+/).filter(Boolean)) {
          const [px, py] = pt.split(",").map(Number) as [number, number];
          expect(tx + px * zoom).toBeGreaterThanOrEqual(-0.5);
          expect(ty + py * zoom).toBeGreaterThanOrEqual(-0.5);
          expect(tx + px * zoom).toBeLessThanOrEqual(frameW + 0.5);
          expect(ty + py * zoom).toBeLessThanOrEqual(height + 0.5);
        }
      }
      return { height, zoom };
    };

    try {
      for (const [name, width, height, animated] of [
        ["architecture", 1280, 720, true],
        ["ontology", 1440, 900, false],
      ] as const) {
        if (animated) vi.useFakeTimers();
        else vi.useRealTimers();
        reducedMotion = !animated;
        setWindow(width, height);
        const ref = loadRefScene(name);
        const view = render(DiagramSceneFigure, {
          props: {
            document: ref.doc,
            view: ref.viewDoc,
            registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
            bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
            presentation: ref.presentation,
            defaultFolds: ref.groups,
            title: `Ref ${name}`,
          },
        });
        await tick();
        await tick();
        const folded = assertNoOverflow(view.container, width);
        expect(folded.zoom).toBe(DEFAULT_MAX_DISPLAY_SCALE);

        const zoneToggle = () =>
          [...view.container.querySelectorAll<HTMLElement>("[data-scene-occurrence]")]
            .find((el) => el.dataset["sceneOccurrence"] === ref.largestZone)!
            .querySelector<HTMLButtonElement>("button[aria-expanded]")!;

        // Unfold the largest zone: refits camera and frame height with zero overflow.
        await fireEvent.click(zoneToggle());
        if (animated) await vi.advanceTimersByTimeAsync(300);
        await tick();
        await tick();
        const unfolded = assertNoOverflow(view.container, width);
        expect(unfolded.zoom).toBeGreaterThanOrEqual(DEFAULT_MIN_READABLE_SCALE);
        expect(unfolded.zoom).toBeLessThan(DEFAULT_MAX_DISPLAY_SCALE);
        expect(unfolded.zoom).toBe(view.component.getCamera().fitZoom);
        // The fit can reduce the frame height when the unfolded scene is wider.
        expect(unfolded.height).not.toBe(folded.height);
        expect(unfolded.height).toBeLessThanOrEqual(Math.min((width * 9) / 16, FIT_WINDOW_HEIGHT_SHARE * height) + 1 / 64);

        // Clicking Fit after unfold is a no-op: the unfold already achieved the settled fit.
        const fitBtn = [...view.container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Fit")!;
        const beforeFitTransform = view.container.querySelector<HTMLElement>(".st-diagramSceneFigure-world")!.style.transform;
        await fireEvent.click(fitBtn);
        await tick();
        expect(view.component.getCamera().zoom).toBe(unfolded.zoom);
        expect(view.container.querySelector<HTMLElement>(".st-diagramSceneFigure-world")!.style.transform).toBe(beforeFitTransform);

        // Explicit user zoom/pan is kept until the next fold toggle, then cleared and refitted on fold.
        view.component.setZoom(DEFAULT_MAX_DISPLAY_SCALE);
        await tick();
        const viewport = view.container.querySelector<HTMLElement>(".st-diagramSceneFigure-viewport")!;
        viewport.scrollLeft = 60;
        viewport.scrollTop = 30;
        expect(view.component.getCamera().zoom).toBe(DEFAULT_MAX_DISPLAY_SCALE);
        expect(viewport.dataset["pans"]).toBe("true");

        await fireEvent.click(zoneToggle());
        if (animated) await vi.advanceTimersByTimeAsync(300);
        await tick();
        await tick();
        const refolded = assertNoOverflow(view.container, width);
        expect(refolded.zoom).toBe(folded.zoom);
        expect(zoneToggle().getAttribute("aria-expanded")).toBe("false");
        expect(Math.abs(refolded.height - folded.height)).toBeLessThanOrEqual(0.5);
        expect(viewport.scrollLeft).toBe(0);
        expect(viewport.scrollTop).toBe(0);

        view.unmount();
      }

      // Controlled `collapsed` prop also refits on unfold and fold.
      vi.useRealTimers();
      reducedMotion = true;
      setWindow(1280, 720);
      const controlled = loadRefScene("architecture");
      const ctrlView = render(DiagramSceneFigure, {
        props: {
          document: controlled.doc,
          view: controlled.viewDoc,
          registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
          bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
          presentation: controlled.presentation,
          collapsed: controlled.groups,
          title: "Controlled ref",
        },
      });
      await tick();
      await tick();
      const ctrlFolded = assertNoOverflow(ctrlView.container, 1280);
      await ctrlView.rerender({ collapsed: controlled.groups.filter((id) => id !== controlled.largestZone) });
      await tick();
      await tick();
      const ctrlUnfolded = assertNoOverflow(ctrlView.container, 1280);
      expect(ctrlUnfolded.zoom).toBeLessThan(ctrlFolded.zoom);
      expect(ctrlUnfolded.height).toBeGreaterThan(ctrlFolded.height);
      await ctrlView.rerender({ collapsed: controlled.groups });
      await tick();
      await tick();
      const ctrlRefolded = assertNoOverflow(ctrlView.container, 1280);
      expect(ctrlRefolded.zoom).toBe(ctrlFolded.zoom);
      expect(Math.abs(ctrlRefolded.height - ctrlFolded.height)).toBeLessThanOrEqual(0.5);
      ctrlView.unmount();
    } finally {
      vi.useRealTimers();
      sheet.remove();
    }
  });

  it("refits on resize using the new fit box", async () => {
    const view = mount(WIDE);
    await tick();
    const { model } = modelOf(WIDE);
    await resize(800, 720);
    expect(view.zoom()).toBe(sceneFit({ bounds: model.bounds!, viewWidth: 800, windowHeight: 720 }).zoom);
    // Lower bound of the narrow range, then a wider frame: clamped up to the new lower bound.
    view.component.setZoom(0);
    await tick();
    const narrowMin = view.zoom();
    await resize(1920, 1080);
    const wide = sceneFit({ bounds: model.bounds!, viewWidth: 1920, windowHeight: 1080 });
    expect(wide.minZoom).toBeGreaterThan(narrowMin);
    expect(view.zoom()).toBe(wide.minZoom);
  });

  it("resolves the camera cap from the maxDisplayScale token (AC-6)", async () => {
    setToken("--st-component-diagramScene-maxDisplayScale", "0.5");
    const view = mount(SINGLE);
    await tick();
    expect(view.zoom()).toBe(0.5);
    expect(view.readout()).toBe("100 %");
  });

  // Décision du 21/11. « L'utilisateur a les boutons de zoom et autolayout. Par défaut quand on redimensionne on autolayout zoom intégral + plancher à 30 % ».
  it("pins v1 and fallback-v1 figure max size, cap and R7 zoom floor", async () => {
    // 1. Explicit v1 view and unpinned v1 scene produce identical 0.41.5 camera bounds and figure fit height.
    const completeSingle = sceneOf("complete-single", [{ id: "solo" }]);
    const completeEntity = {
      form: "card",
      text: { kicker: "KICKER", title: "Complete card", body: "Primary line", detail: "Secondary line", footer: "Footer" },
    };
    const completePres = {
      ...completeSingle.presentation,
      entities: { [occurrence("solo")]: completeEntity },
    } as unknown as ScenePresentation;
    const baseView = createView({
      viewId: viewRef("complete-v1-check"),
      semanticDocumentId: completeSingle.document.documentId,
      revision: 1,
    });
    // W1-02: createView() without explicit presentation.anatomy keeps v1 (0.41.5 default).
    expect(baseView.presentation.anatomy).toBeUndefined();
    const withOcc = (anatomy?: "v1" | "v2") => ({
      ...baseView,
      presentation: anatomy === undefined ? baseView.presentation : { ...baseView.presentation, anatomy },
      entityOccurrences: {
        [occurrence("solo")]: {
          id: occurrenceRef("e.solo"),
          entity: entityRef("solo"),
          geometry: { x: 0, y: 0, width: 460, height: 200 },
        },
      },
    }) as unknown as NonNullable<DiagramSceneFigureProps["view"]>;

    // Unpinned v1, default createView(), explicit anatomy:"v1", and opt-in anatomy:"v2" falling back to v1 all match 0.41.5 zoom/size.
    for (const hostView of [undefined, withOcc(), withOcc("v1"), withOcc("v2")] as const) {
      const mounted = mount(
        { ...completeSingle, presentation: completePres },
        hostView === undefined ? {} : { view: hostView },
      );
      await tick();
      const cam = mounted.component.getCamera();
      expect(cam).toEqual({
        zoom: 0.62,
        readout: 100,
        minZoom: 0.62,
        maxZoom: 0.62,
        fitZoom: 0.62,
        pans: false,
      });
      expect(mounted.rectOf("solo")).toMatchObject({ width: 460, height: 200 });
      expect(mounted.viewport.style.height).toBe("126px");
      expect(mounted.viewport.style.aspectRatio).toBe(String(16 / 9));
      mounted.unmount();
    }

    // W1-02 + W1-13: a compact-eligible card (title + body only) inside a default createView() stays v1 (460x200, 126px fitHeight, 0.62 zoom), NOT shrunk to v2 (352x154).
    const compactEligiblePres = {
      ...completeSingle.presentation,
      entities: { [occurrence("solo")]: { form: "card", text: { title: "Compact eligible", body: "Line" } } },
    } as unknown as ScenePresentation;
    const defaultCreateViewMounted = mount(
      { ...completeSingle, presentation: compactEligiblePres },
      { view: withOcc() },
    );
    await tick();
    expect(defaultCreateViewMounted.rectOf("solo")).toMatchObject({ width: 460, height: 200 });
    expect(defaultCreateViewMounted.viewport.style.height).toBe("126px");
    expect(defaultCreateViewMounted.component.getCamera()).toMatchObject({ zoom: 0.62, maxZoom: 0.62, readout: 100 });
    defaultCreateViewMounted.unmount();

    // 2. Wide v1 scene at narrow viewport floors at 0.30 and caps at 0.62, with nested fold hiding descendants cleanly.
    reducedMotion = true;
    const nested = sceneOf("nested-v1-zoom", [
      { id: "outer", container: true },
      { id: "inner", container: true, parent: "outer" },
      ...children("inner", 6),
      { id: "ext" },
    ]);
    setWindow(390, 844);
    const view = mount(nested, { targetWidth: 1440 });
    await tick();
    const initialCam = view.component.getCamera();
    expect(initialCam.maxZoom).toBe(0.62);
    expect(initialCam.minZoom).toBe(0.30);
    expect(initialCam.zoom).toBe(0.30);
    expect(initialCam.pans).toBe(true);
    expect(view.drawn()).toContain(occurrence("inner1"));
    // DE-1 nested fold fix stays intact: folding outer hides inner AND all 6 grandchildren,
    // and Fit returns to the 0.41.5 maxDisplayScale cap when the folded scene fits.
    await fireEvent.click(view.toggle("outer"));
    await tick();
    expect(view.drawn().sort()).toEqual([occurrence("ext"), occurrence("outer")]);
    await fireEvent.click(view.button("Fit"));
    await tick();
    expect(view.component.getCamera().maxZoom).toBe(0.62);
    expect(view.component.getCamera().minZoom).toBeGreaterThanOrEqual(0.30);
    expect(view.zoom()).toBeLessThanOrEqual(0.62);
    view.unmount();
  });
});

it.each([[390, 844], [414, 736]])("uses two cards per row on a %i × %i phone", async (width, height) => {
  setWindow(width, height);
  const view = mount(sceneOf("portrait-cards", ["a", "b", "c", "d", "e"].map(id => ({ id }))));
  await tick();

  const boxes = ["a", "b", "c", "d", "e"].map(id => view.rectOf(id));
  expect(view.figure.dataset.layoutTarget).toBe("narrow");
  expect(boxes[1]!.y).toBe(boxes[0]!.y);
  expect(boxes[3]!.y).toBe(boxes[2]!.y);
  expect(boxes[4]!.y).toBeGreaterThan(boxes[2]!.y);
  expect(view.viewport.style.overflowX).toBe("hidden");
  expect(view.zoom()).toBeGreaterThanOrEqual(DEFAULT_MIN_READABLE_SCALE);
});

it("hf-narrow Fix-2 (P1-1): the composed website scene is readable and stacked at 360, 390, 414 and 480 px", async () => {
  // One single threshold (NARROW_MAX_WIDTH = 480) governs both the host
  // forwarding and the engine restack, so every width up to 480 restacks.
  for (const width of [360, 390, 414, 480]) {
  setWindow(width, 844);
  const fixturePath = resolve(
    dirname(fileURLToPath(import.meta.url).replace(/^\/@fs(?=\/)/, "")),
    "../../../diagram-canvas/tests/layout/fixtures/hf-narrow-sentropic-tools.json",
  );
  const raw = JSON.parse(readFileSync(fixturePath, "utf8")) as {
    entities: Record<string, { id: string; type: string; attributes: Record<string, { value?: string }> }>;
    extensions: readonly { namespace: string; source: string }[];
  };
  const presentationExt = JSON.parse(
    raw.extensions.find((entry) => entry.namespace === "sentropic:diagram-presentation")!.source,
  ) as { entities: Record<string, { anatomy?: string; icon?: string; text?: { kicker?: string; body?: string; footer?: string } }> };
  const hintsV2 = JSON.parse(
    raw.extensions.find((entry) => entry.namespace === "sentropic:ds-layout-hints")!.source,
  ) as DsLayoutHintsV2;
  const entities: Record<string, unknown> = {};
  for (const entity of Object.values(raw.entities)) {
    const local = entity.id.replace(/^entity:/, "");
    const occ = occurrenceRef(`e.${local}`);
    const title = entity.attributes["name"]?.value ?? local;
    entities[occ] = entity.type === "container"
      ? { form: "container", anatomy: "v1", text: { title } }
      : {
          form: "card",
          anatomy: presentationExt.entities[entity.id]?.anatomy ?? "v1",
          icon: presentationExt.entities[entity.id]?.icon ?? "none",
          text: {
            title,
            kicker: presentationExt.entities[entity.id]?.text?.kicker ?? "",
            body: presentationExt.entities[entity.id]?.text?.body ?? "",
            footer: presentationExt.entities[entity.id]?.text?.footer ?? "",
          },
        };
  }
  const view = mount({
    document: raw as unknown as SceneDocument,
    presentation: {
      contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
      entities,
      legends: {},
      categoryTokens: [],
    } as unknown as ScenePresentation,
    hints: lowerLayoutHintsV2(hintsV2) as unknown as NonNullable<DiagramSceneFigureProps["hints"]>,
  }, { title: "Vue d'ensemble de la gouvernance de l'IA, des outils et du design system" });
  await tick();

  // Fit: the composed narrow restack wins at phone width.
  expect(view.figure.dataset.layoutTarget).toBe("narrow");
  // hf-narrow r7 L5 (design §5): the promise is no longer a fixed 0.5 scale but
  // "every visible text at least 10 CSS px". The paired drawing is wider, so it
  // paints at a smaller zoom and pays that floor on its body (24 world px): the
  // plan only accepts a pair whose scale keeps the body at 10 px or more.
  expect(view.lastLayout().fit.narrowCardAnatomy).toBe(true);
  expect(24 * view.zoom()).toBeGreaterThanOrEqual(10);
  expect(view.readout()).not.toBe("14 %");

  // Seven zones on four rows of two (design §5: « 7 zones, jusqu'à 4 rangées »).
  // The rows keep the authored band grouping; which of the two sits left is the
  // L6c barycentre choice (PR #441 L6c, design §4): the pass swaps a pair only
  // when that strictly lowers the corridor load, and on this scene it moves
  // `coordination` left of `agents` and `design` left of `decision`. The odd
  // zone keeps the last row to itself.
  const zoneOrder = ["agents", "coordination", "decision", "design", "memoire", "plateforme", "vitrine"];
  const zoneRows = new Map<number, Rect[]>();
  for (const zone of zoneOrder) {
    const rect = view.rectOf(zone);
    const key = Math.round(rect.y);
    zoneRows.set(key, [...(zoneRows.get(key) ?? []), rect]);
  }
  const rows = [...zoneRows.entries()].sort(([a], [b]) => a - b);
  expect(rows.map(([, rects]) => rects.length)).toEqual([2, 2, 2, 1]);
  for (const [, rects] of rows) {
    if (rects.length !== 2) continue;
    const [left, right] = [...rects].sort((first, second) => first.x - second.x);
    expect(right!.y).toBeCloseTo(left!.y, 5);
    expect(right!.x).toBeGreaterThanOrEqual(left!.x + left.width - 0.5);
  }
  // And the side of each pair is pinned by name, so a future pass that moves a
  // zone without lowering the corridor load fails here.
  for (const [left, right] of [["coordination", "agents"], ["design", "decision"], ["memoire", "plateforme"]] as const) {
    expect(view.rectOf(left).x, left).toBeLessThan(view.rectOf(right).x);
  }

  // No card overflows its zone.
  const containment: Record<string, readonly string[]> = {
    agents: ["cli"],
    coordination: ["h2a"],
    decision: ["track", "focus"],
    plateforme: ["mesh", "connecteurs", "pages"],
    design: ["composants", "diagrammes"],
    vitrine: ["site", "apps"],
    memoire: ["engram"],
  };
  for (const [zone, cards] of Object.entries(containment)) {
    const zoneRect = view.rectOf(zone);
    for (const card of cards) {
      const rect = view.rectOf(card);
      expect(rect.x).toBeGreaterThanOrEqual(zoneRect.x - 0.5);
      expect(rect.y).toBeGreaterThanOrEqual(zoneRect.y - 0.5);
      expect(rect.x + rect.width).toBeLessThanOrEqual(zoneRect.x + zoneRect.width + 0.5);
      expect(rect.y + rect.height).toBeLessThanOrEqual(zoneRect.y + zoneRect.height + 0.5);
    }
  }

  // Fix-3 (P1-A) kept its promise — a card is never stretched by the zone that
  // holds it — and r7 L2b/L5 pairs them: every card of the scene now paints at
  // the one width the pair plan afforded, and that width is a card, never a
  // sliver (the plan refuses below 240).
  const cardWidths = new Set(Object.values(containment).flat().map((card) => view.rectOf(card).width));
  expect([...cardWidths]).toHaveLength(1);
  expect([...cardWidths][0]).toBeGreaterThanOrEqual(240);

  // Header: title on its own row above the controls. Fix-3 (P1-C): the
  // stacked header follows the measured figure width (`data-header`), not a
  // raw-px media query (token lint); attribute selectors outrank the base
  // title and controls rules whatever their order.
  const caption = view.root.querySelector("figcaption.st-diagramSceneFigure-title");
  const controls = view.root.querySelector(".st-diagramSceneFigure-controls");
  expect(caption?.textContent?.trim()).toContain("Vue d'ensemble");
  expect(caption !== null && controls !== null && (caption.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
  expect(view.figure.dataset.header).toBe("stacked");
  const source = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url).replace(/^\/@fs(?=\/)/, "")), "DiagramSceneFigure.svelte"),
    "utf8",
  );
  expect(source).not.toContain("@media (max-width: 599px)");
  expect(source).toContain('.st-diagramSceneFigure[data-header="stacked"] .st-diagramSceneFigure-title');
  view.unmount();
  }
});

it("hf-narrow Fix-3 (P1-B): a composition with peripheral columns keeps its nominal layout on a phone", async () => {
  setWindow(390, 844);
  const tools = entityRef("tools");
  const hints = {
    composition: {
      grids: {
        root: {
          stage_columns: ["c0", "c1"],
          transverse_bands: [{ id: "b0", items: [entityRef("a"), entityRef("b")] }, { id: "b1", items: [entityRef("c")] }],
          peripheral_columns: [{ id: "side", side: "start", items: [tools] }],
          cells: { [entityRef("a")]: { column: "c0" }, [entityRef("b")]: { column: "c1" }, [entityRef("c")]: { column: "c0" } },
        },
      },
      stacks: {}, aspect: "free", fanIn: "separate", fanOut: "separate", legend: "host",
    },
  } as unknown as NonNullable<DiagramSceneFigureProps["hints"]>;
  const view = mount({ ...sceneOf("peripheral-phone", ["a", "b", "c", "tools"].map(id => ({ id }))), hints });
  await tick();
  // No narrow restack: the scene keeps its authored grid, as on main.
  expect(view.figure.dataset.sceneRefused).toBeUndefined();
  expect(view.figure.querySelector("[data-scene-occurrence]")).not.toBeNull();
  expect(view.figure.dataset.layoutTarget).toBeUndefined();
  expect(view.layouts.at(-1)?.status).toBe("laid-out");
  // The header still stacks below 600 px.
  expect(view.figure.dataset.header).toBe("stacked");
  view.unmount();
});

it("hf-narrow Fix-3 (P1-C): a wide figure keeps the shared header row", async () => {
  setWindow(1024, 768);
  const view = mount(sceneOf("wide-header", ["a", "b"].map(id => ({ id }))));
  await tick();
  expect(view.figure.dataset.header).toBeUndefined();
  view.unmount();
});

it("uses single-card rows when the theme's readability floor prevents pairing", async () => {
  setWindow(390, 844);
  // hf-narrow r7 L2b/L5 moved the card pricing off the retired 22 px kicker onto
  // the 24 px body and onto the frame: at the 0.50 floor a pair still fits
  // (24 × 0.5 = 12 px, and the measured card clears its 240 px minimum). The
  // refusal the design keeps is the one where the floor leaves no room for two
  // columns, so the test asks the theme for a 0.72 floor — a scale this frame
  // cannot pair at, and one the drawing still fits one card per row.
  setToken("--st-component-diagramScene-minReadableScale", "0.72");
  setToken("--st-component-diagramScene-maxDisplayScale", "0.72");
  const view = mount(sceneOf("portrait-readable", ["a", "b", "c"].map(id => ({ id }))));
  await tick();

  const boxes = ["a", "b", "c"].map(id => view.rectOf(id));
  expect(new Set(boxes.map(box => box.y)).size).toBe(3);
  expect(view.zoom()).toBeGreaterThanOrEqual(0.5);
  expect(view.viewport.style.overflowX).toBe("hidden");
});

/* ── folds and orientation feedback ──────────────────────────────── */

describe("DiagramSceneFigure folds", () => {
  it("re-runs the whole layout on a fold and feeds the emitted orientation record back (O-4)", async () => {
    reducedMotion = true;
    const view = mount(WIDE);
    await tick();
    expect(view.layouts.length).toBe(1);
    const first = view.lastLayout();
    expect(Object.keys(first.orientations ?? {})).toContain("root");
    expect(view.drawn()).toContain(occurrence("a1"));

    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.layouts.length).toBe(2);
    expect(view.drawn()).not.toContain(occurrence("a1"));
    expect(view.rectOf("a")).toMatchObject({ width: FIXED_CARD_WIDTH, height: FIXED_CARD_HEIGHT });
    // The second pass equals an engine call fed the first record …
    const input = {
      document: WIDE.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: WIDE.presentation,
      hints: WIDE.hints,
      measureLines,
      collapsed: [occurrence("a")],
    };
    const fed = layoutScene({ ...input, previousOrientation: first.orientations! });
    expect(view.lastLayout().orientations).toEqual((fed as SceneLaidOut).orientations);
    expect(view.lastLayout().view.entityOccurrences).toEqual((fed as SceneLaidOut).view.entityOccurrences);

    // … and a cycle A → ∅ → A keeps every level's orientation (fixed point, O-5).
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.lastLayout().orientations).toEqual(first.orientations);
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.lastLayout().orientations).toEqual((fed as SceneLaidOut).orientations);
    expect(view.layouts.length).toBe(4);
  });

  it("passes previousOrientation to the engine: a level inside the hysteresis band keeps its previous orientation", () => {
    const input = {
      document: WIDE.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: WIDE.presentation,
      hints: WIDE.hints,
      measureLines,
      collapsed: [] as SceneOccurrenceRef[],
      // A band wider than any score gap: the previous value always wins.
      rowPack: { orientationHysteresis: 1e6 },
    };
    const free = layoutScene(input) as SceneLaidOut;
    const flipped = Object.fromEntries(
      Object.entries(free.orientations ?? {}).map(([key, value]) => [key, value === "rows" ? "columns" : "rows"]),
    ) as Record<string, "rows" | "columns">;
    const held = layoutScene({ ...input, previousOrientation: flipped }) as SceneLaidOut;
    const multi = Object.keys(flipped).filter((key) => held.orientations?.[key] === flipped[key]);
    expect(multi.length).toBeGreaterThan(0);
    expect(held.orientations?.["root"]).toBe(flipped["root"]);
  });

  it("is controllable: `collapsed` drives the folds and onFoldChange reports the request", async () => {
    reducedMotion = true;
    const changes: unknown[] = [];
    const view = mount(WIDE, {
      collapsed: [occurrence("b")],
      onFoldChange: (next, change) => changes.push([next, change]),
    });
    await tick();
    expect(view.drawn()).not.toContain(occurrence("b1"));
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(changes).toEqual([[[occurrence("b"), occurrence("a")], { occurrence: occurrence("a"), collapsed: true }]]);
    // Controlled: nothing folds until the host passes the new state.
    expect(view.drawn()).toContain(occurrence("a1"));
    await view.rerender({ collapsed: [occurrence("b"), occurrence("a")] });
    expect(view.drawn()).not.toContain(occurrence("a1"));
  });

  it("names every control and returns the focus to the toggle after a fold", async () => {
    reducedMotion = true;
    const view = mount(WIDE, {
      label: "Architecture",
      labels: { zoomIn: "Zoomer", zoomOut: "Dézoomer", fit: "Ajuster", controls: "Caméra", viewport: "Schéma", collapse: (title) => `Replier ${title}`, expand: (title) => `Déplier ${title}` },
    });
    await tick();
    expect(view.figure.getAttribute("aria-label")).toBe("Architecture");
    expect(view.root.querySelector('[role="group"][aria-label="Caméra"]')).not.toBeNull();
    expect(view.button("Zoomer").tagName).toBe("BUTTON");
    expect(view.button("Dézoomer").tagName).toBe("BUTTON");
    expect(view.button("Ajuster").tagName).toBe("BUTTON");
    expect(view.viewport.getAttribute("aria-label")).toBe("Schéma");
    expect(view.viewport.tabIndex).toBe(0);
    expect(view.toggle("a").getAttribute("aria-label")).toBe("Replier Zone a");
    await fireEvent.click(view.toggle("a"));
    await tick();
    await tick();
    expect(view.toggle("a").getAttribute("aria-label")).toBe("Déplier Zone a");
    expect(document.activeElement).toBe(view.toggle("a"));
  });

  it("localizes containment relations in the accessible fallback text with default and overridden labels (DE-1b)", async () => {
    const defaultView = mount(WIDE);
    await tick();
    const defaultRows = [...defaultView.root.querySelectorAll(".st-diagramSceneFigure-fallback p")].map((p) => p.textContent);
    expect(defaultRows).toContain("a → a1 · includes");
    expect(defaultRows).toContain("a1 → c · calls");
    expect(defaultRows.some((row) => row?.includes("· contains"))).toBe(false);
    defaultView.unmount();

    const frenchView = mount(WIDE, { labels: { contains: "contient" } });
    await tick();
    const frenchRows = [...frenchView.root.querySelectorAll(".st-diagramSceneFigure-fallback p")].map((p) => p.textContent);
    expect(frenchRows).toContain("a → a1 · contient");
    expect(frenchRows).toContain("a1 → c · calls");
    expect(frenchRows.some((row) => row?.includes("· contains"))).toBe(false);
    frenchView.unmount();
  });

  it("folds and unfolds a v2 multi-container nested scene hiding all descendants, reflowing neighbours and bundling links within 1/64 px", async () => {
    reducedMotion = true;
    const base = sceneOf(
      "v2-nested-fold",
      [
        { id: "outerA", container: true },
        { id: "innerA", container: true, parent: "outerA" },
        { id: "a1", parent: "innerA" },
        { id: "a2", parent: "innerA" },
        { id: "aSibling", parent: "outerA" },
        { id: "outerB", container: true },
        { id: "b1", parent: "outerB" },
        { id: "ext" },
      ],
      [
        { from: "a1", to: "a2", label: "inner" },
        { from: "a1", to: "aSibling", label: "sibling" },
        { from: "a1", to: "b1", label: "sync1" },
        { from: "a2", to: "b1", label: "sync2" },
        { from: "aSibling", to: "b1", label: "sync3" },
        { from: "a2", to: "ext", label: "pub" },
      ],
    );
    const v2Entities = Object.fromEntries(
      Object.entries(base.presentation.entities).map(([id, entry]) => [
        id,
        entry.form === "container"
          ? { form: "container", text: { title: entry.text.title, subtitle: "Sub" }, anatomy: "v2" }
          : { form: "card", text: { title: entry.text.title, body: "Work" }, anatomy: "v2" },
      ]),
    );
    const nested = {
      ...base,
      presentation: { ...base.presentation, entities: v2Entities } as unknown as ScenePresentation,
    };

    const expectWithinUnit = (actual: Rect, expected: Rect): void => {
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(Math.abs(actual[key] - expected[key])).toBeLessThanOrEqual(1 / 64);
      }
    };

    const view = mount(nested);
    await tick();
    const initialModel = modelOf(nested, []).model;
    expect(view.drawn().sort()).toEqual([
      occurrence("a1"),
      occurrence("a2"),
      occurrence("aSibling"),
      occurrence("b1"),
      occurrence("ext"),
      occurrence("innerA"),
      occurrence("outerA"),
      occurrence("outerB"),
    ]);
    expect(view.rectOf("a1")).toMatchObject({ width: 352, height: 154 });
    expect(view.root.querySelectorAll('path[data-scene-edge][data-connector-mode="r7"]')).toHaveLength(6);
    const innerExpandedStyle = view.root.querySelector(`[data-scene-occurrence="${occurrence("innerA")}"] .st-diagramZone`)?.getAttribute("style") ?? "";
    expect(innerExpandedStyle).toContain("--st-component-diagramZone-surface2");
    for (const node of initialModel.nodes) {
      expectWithinUnit(view.rectOf(node.occurrence.replace("occurrence:e.", "")), node.rect);
    }

    // Fold innerA first: a1/a2 hide, innerA collapses to 352x154 keeping surface2, 2 cross-links bundle.
    await fireEvent.click(view.toggle("innerA"));
    await tick();
    const innerFoldModel = modelOf(nested, ["innerA"]).model;
    expect(view.drawn().sort()).toEqual([
      occurrence("aSibling"),
      occurrence("b1"),
      occurrence("ext"),
      occurrence("innerA"),
      occurrence("outerA"),
      occurrence("outerB"),
    ]);
    expect(view.rectOf("innerA")).toMatchObject({ width: 352, height: 154 });
    const innerFoldedStyle = view.root.querySelector(`[data-scene-occurrence="${occurrence("innerA")}"] .st-diagramCard`)?.getAttribute("style") ?? "";
    expect(innerFoldedStyle).toContain("--st-component-diagramZone-surface2");
    expect(view.root.querySelectorAll('path[data-scene-edge][data-connector-mode="r7"]')).toHaveLength(4);
    expect(view.root.querySelectorAll("[data-bundle-relation]")).toHaveLength(2);
    for (const node of innerFoldModel.nodes) {
      expectWithinUnit(view.rectOf(node.occurrence.replace("occurrence:e.", "")), node.rect);
    }

    // Unfold innerA, then fold outerA while innerA is expanded: ALL descendants hide (no ejected grandchildren!).
    await fireEvent.click(view.toggle("innerA"));
    await tick();
    const outerBBefore = view.rectOf("outerB");
    const extBefore = view.rectOf("ext");
    await fireEvent.click(view.toggle("outerA"));
    await tick();
    await tick();
    const outerFoldModel = modelOf(nested, ["outerA"]).model;
    expect(view.drawn().sort()).toEqual([
      occurrence("b1"),
      occurrence("ext"),
      occurrence("outerA"),
      occurrence("outerB"),
    ]);
    expect(view.rectOf("outerA")).toMatchObject({ width: 352, height: 154 });
    expect(view.toggle("outerA").getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(view.toggle("outerA"));
    const outerBAfter = view.rectOf("outerB");
    const extAfter = view.rectOf("ext");
    expect(
      outerBBefore.x !== outerBAfter.x || outerBBefore.y !== outerBAfter.y ||
      extBefore.x !== extAfter.x || extBefore.y !== extAfter.y,
    ).toBe(true);
    expect(view.root.querySelectorAll('path[data-scene-edge][data-connector-mode="r7"]')).toHaveLength(2);
    expect(view.root.querySelectorAll("[data-bundle-relation]")).toHaveLength(3);
    for (const node of outerFoldModel.nodes) {
      expectWithinUnit(view.rectOf(node.occurrence.replace("occurrence:e.", "")), node.rect);
    }

    // Unfold outerA: exact same structure, geometry, edges and depth surfaces restored.
    await fireEvent.click(view.toggle("outerA"));
    await tick();
    expect(view.drawn().sort()).toEqual(initialModel.nodes.map((n) => n.occurrence).sort());
    expect(view.root.querySelectorAll('path[data-scene-edge][data-connector-mode="r7"]')).toHaveLength(6);
    expect(view.root.querySelector(`[data-scene-occurrence="${occurrence("innerA")}"] .st-diagramZone`)?.getAttribute("style") ?? "").toContain("--st-component-diagramZone-surface2");
    for (const node of initialModel.nodes) {
      expectWithinUnit(view.rectOf(node.occurrence.replace("occurrence:e.", "")), node.rect);
    }
  });
});

/* ── transition ──────────────────────────────────────────────────── */

describe("DiagramSceneFigure transition", () => {
  const mid = (from: Rect, to: Rect, share: number): Rect => ({
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
    width: from.width + (to.width - from.width) * share,
    height: from.height + (to.height - from.height) * share,
  });
  const expectRect = (actual: Rect, expected: Rect): void => {
    for (const key of ["x", "y", "width", "height"] as const) expect(actual[key]).toBeCloseTo(expected[key], 6);
  };

  it("T-1 / T-2 / AC-18 interpolates from the previous to the new rectangles over the configured duration, then lands on the layout output", async () => {
    vi.useFakeTimers();
    const view = mount(WIDE, { cameraTransitionMs: 240 });
    await tick();
    const before = modelOf(WIDE).model;
    const after = modelOf(WIDE, ["a"]).model;
    const rectIn = (model: typeof before, id: string): Rect =>
      model.nodes.find((node) => node.occurrence === occurrence(id))!.rect;
    // The folded zone changes size even when the frozen shelves keep sibling positions.
    expect(rectIn(before, "a")).not.toEqual(rectIn(after, "a"));
    expectRect(view.rectOf("a"), rectIn(before, "a"));

    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
    // First frame: still the previous rectangles, never a jump.
    expectRect(view.rectOf("a"), rectIn(before, "a"));

    await vi.advanceTimersByTimeAsync(120);
    await tick();
    const elapsed = 120 / 240;
    // Frames tick every 16 ms: the last one before 120 ms is at 112 ms.
    const shown = view.rectOf("a");
    const low = mid(rectIn(before, "a"), rectIn(after, "a"), 96 / 240);
    const high = mid(rectIn(before, "a"), rectIn(after, "a"), elapsed);
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(shown[key]).toBeGreaterThanOrEqual(Math.min(low[key], high[key]) - 1e-6);
      expect(shown[key]).toBeLessThanOrEqual(Math.max(low[key], high[key]) + 1e-6);
    }
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");

    await vi.advanceTimersByTimeAsync(200);
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
    for (const node of after.nodes) {
      expect(view.rectOf(node.occurrence.replace("occurrence:e.", ""))).toEqual(node.rect);
    }
  });

  it("T-2 an explicit duration overrides the theme duration", async () => {
    vi.useFakeTimers();
    const view = mount(WIDE, { cameraTransitionMs: 1000 });
    await tick();
    await fireEvent.click(view.toggle("a"));
    await tick();
    await vi.advanceTimersByTimeAsync(600);
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
    await vi.advanceTimersByTimeAsync(500);
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
  });

  it("T-3 under prefers-reduced-motion the new geometry applies at once, equal to the animated end state", async () => {
    vi.useFakeTimers();
    reducedMotion = true;
    const view = mount(WIDE);
    await tick();
    const after = modelOf(WIDE, ["a"]).model;
    const frames = vi.spyOn(window, "requestAnimationFrame");
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
    // No frame is requested: no interpolation, no sequencing.
    expect(frames).not.toHaveBeenCalled();
    for (const node of after.nodes) {
      expect(view.rectOf(node.occurrence.replace("occurrence:e.", ""))).toEqual(node.rect);
    }
    // The preference is read at toggle time: turning it off animates the next toggle.
    reducedMotion = false;
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
  });

  it("T-4 a toggle during a transition retargets from the displayed rectangles to the newest geometry", async () => {
    vi.useFakeTimers();
    const view = mount(WIDE, { cameraTransitionMs: 240 });
    await tick();
    const unfolded = modelOf(WIDE).model;
    const rectIn = (id: string): Rect => unfolded.nodes.find((node) => node.occurrence === occurrence(id))!.rect;
    await fireEvent.click(view.toggle("a"));
    await tick();
    await vi.advanceTimersByTimeAsync(120);
    await tick();
    const displayed = view.rectOf("a");
    expect(displayed).not.toEqual(rectIn("a"));

    // Unfold again mid-way: the start is what was on screen, not a stale target.
    await fireEvent.click(view.toggle("a"));
    await tick();
    expectRect(view.rectOf("a"), displayed);
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
    // A full transition duration from the retarget, then the unfolded layout exactly.
    await vi.advanceTimersByTimeAsync(200);
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
    await vi.advanceTimersByTimeAsync(100);
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
    for (const node of unfolded.nodes) {
      expect(view.rectOf(node.occurrence.replace("occurrence:e.", ""))).toEqual(node.rect);
    }
    // No stale-target queue: once settled, no further frame is requested.
    const frames = vi.spyOn(window, "requestAnimationFrame");
    await vi.advanceTimersByTimeAsync(500);
    expect(frames).not.toHaveBeenCalled();
  });

  it("applies instantly when the duration token is absent (no host duration literal)", async () => {
    vi.useFakeTimers();
    setToken("--st-component-diagramScene-transitionDuration", undefined);
    const view = mount(WIDE);
    await tick();
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
  });

  it("reads durations and easings as token values", () => {
    expect(parseDurationMs("240ms")).toBe(240);
    expect(parseDurationMs("0.24s")).toBe(240);
    expect(parseDurationMs("0ms")).toBe(0);
    expect(parseDurationMs(undefined)).toBe(0);
    expect(parseDurationMs("fast")).toBe(0);
    const easeOut = parseEasing("cubic-bezier(0.16, 1, 0.3, 1)");
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    // Ease-out: ahead of linear at the midpoint, monotonic.
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(easeOut(0.75)).toBeGreaterThanOrEqual(easeOut(0.5));
    expect(parseEasing(undefined)(0.3)).toBe(0.3);
    expect(parseEasing("ease")(0.3)).toBe(0.3);
  });
});

/* ── M1 production measurer and readability floor (BF-6) ─────── */

describe("M1 production edge labels (BF-6) and readability floor", () => {
  const productionLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const edgeSample = (text: string): { readonly height: number } =>
    productionLines({ text, role: "edge-label", availableWidth: 400, allocatedLines: 1, folded: false });

  const tokenSource = (): string => {
    for (const candidate of [
      "../tokens/src/component.ts",
      "packages/tokens/src/component.ts",
      "/home/antoinefa/src/sent-tech-design-system/.dc2a-l4-wt/packages/tokens/src/component.ts",
    ]) {
      try {
        return readFileSync(candidate, "utf8");
      } catch {
        continue;
      }
    }
    throw new Error("tokens component.ts not found from DiagramSceneFigure.test.ts");
  };

  function productionModelOf(scene: ReturnType<typeof sceneOf>) {
    const input = {
      document: scene.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: scene.presentation,
      hints: scene.hints,
      measureLines: productionLines,
      collapsed: [] as SceneOccurrenceRef[],
    };
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    return { result, model: resolveScene(result, input) };
  }

  function mountDefault(scene: ReturnType<typeof sceneOf>, extra: Partial<DiagramSceneFigureProps> = {}) {
    const layouts: LayoutResult[] = [];
    const cameras: DiagramSceneCamera[] = [];
    const result = render(DiagramSceneFigure, {
      props: {
        document: scene.document,
        registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
        bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
        presentation: scene.presentation,
        hints: scene.hints,
        title: "Scene",
        onLayout: (layout: LayoutResult) => layouts.push(layout),
        onCameraChange: (camera: DiagramSceneCamera) => cameras.push(camera),
        ...extra,
      },
    });
    const root = result.container;
    const figure = root.querySelector("figure") as HTMLElement;
    const viewport = root.querySelector(".st-diagramSceneFigure-viewport") as HTMLElement;
    const world = root.querySelector(".st-diagramSceneFigure-world") as HTMLElement;
    const lastLayout = (): SceneLaidOut => {
      const last = layouts[layouts.length - 1];
      if (last === undefined || last.status !== "laid-out") throw new Error("no laid-out result");
      return last;
    };
    return { ...result, root, figure, viewport, world, layouts, cameras, lastLayout };
  }

  it("edge-label measures at the 18px token line box, fitting the 32px cap", () => {
    expect(tokenSource()).toContain('edgeLabelFontSize: "18px"');
    expect(tokenSource()).toContain('edgeLabelLineHeight: "22px"');
    expect(edgeSample("ok").height).toBe(22);
    expect(edgeSample("ok").height + 2 * 4).toBeLessThanOrEqual(32);
    expect(18 * DEFAULT_MIN_READABLE_SCALE).toBeCloseTo(5.4);
  });

  it("LABELLED and WIDE draw the engine placed set with the default measurer, readable at fit and at 100%", async () => {
    // LABELLED fits its one-line label in the capped gutter at 18px (BF-6):
    // no unplaced warning, one drawn label, readable at fit and at 100 %.
    {
      const { result, model } = productionModelOf(LABELLED);
      expect(result.warnings.filter((warning) => warning.code === "label-unplaced")).toEqual([]);
      expect(model.labels.length).toBeGreaterThan(0);
      const view = mountDefault(LABELLED);
      await tick();
      expect(view.root.querySelectorAll("[data-scene-label]").length).toBe(model.labels.length);
      for (const entry of model.labels) {
        const label = view.root.querySelector(`[data-scene-label="${entry.occurrence}"]`) as HTMLElement | null;
        expect(label).not.toBeNull();
        expect(parseFloat(label!.style.left)).toBe(entry.box.x);
        expect(parseFloat(label!.style.top)).toBe(entry.box.y);
        expect(entry.box.height * view.component.getCamera().zoom).toBeGreaterThanOrEqual(8);
        expect(18 * view.component.getCamera().zoom).toBeGreaterThanOrEqual(8);
      }
      view.component.setZoom(view.component.getCamera().maxZoom);
      await tick();
      expect(view.root.querySelector("output")?.textContent?.trim()).toBe("100 %");
      for (const entry of model.labels) {
        expect(18 * view.component.getCamera().zoom).toBeGreaterThanOrEqual(8);
      }
    }
    // WIDE proves the default path is mounted (no stub): the figure draws
    // exactly the engine's placed set with the production measurer. Its
    // "calls" bridge still needs the L2/L3 route work, so no placement count
    // is pinned here — parity plus readability of whatever is placed.
    {
      const { model } = productionModelOf(WIDE);
      const view = mountDefault(WIDE);
      await tick();
      expect(view.root.querySelectorAll("[data-scene-label]").length).toBe(model.labels.length);
      for (const entry of model.labels) {
        const label = view.root.querySelector(`[data-scene-label="${entry.occurrence}"]`) as HTMLElement | null;
        expect(label).not.toBeNull();
        expect(parseFloat(label!.style.left)).toBe(entry.box.x);
        expect(parseFloat(label!.style.top)).toBe(entry.box.y);
        expect(entry.box.height * view.component.getCamera().zoom).toBeGreaterThanOrEqual(8);
        expect(18 * view.component.getCamera().zoom).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("host turns row-pack ON by default: no rowPack prop still packs rows with orientations", async () => {
    const view = mountDefault(LABELLED);
    await tick();
    expect(Object.keys(view.lastLayout().orientations ?? {})).toContain("root");
    const base = {
      document: LABELLED.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: LABELLED.presentation,
      hints: LABELLED.hints,
      measureLines: productionLines,
      collapsed: [] as SceneOccurrenceRef[],
    };
    const implicit = layoutScene(base) as SceneLaidOut;
    const explicit = layoutScene({ ...base, rowPack: {} }) as SceneLaidOut;
    expect(implicit.orientations).toEqual(explicit.orientations);
  });
});

/* ── cheap Minors: m2 hysteresis band, m3 token re-read, m4 paint order, m5 a11y, m6 viewport width ── */

describe("DiagramSceneFigure cheap minors", () => {
  it("m2 hysteresis band: a zero band switches back to free while a huge band holds the flip", () => {
    const base = {
      document: WIDE.document,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      presentation: WIDE.presentation,
      hints: WIDE.hints,
      measureLines,
      collapsed: [] as SceneOccurrenceRef[],
    };
    const free = layoutScene({ ...base, rowPack: { orientationHysteresis: 0 } }) as SceneLaidOut;
    const flipped = Object.fromEntries(
      Object.entries(free.orientations ?? {}).map(([key, value]) => [key, value === "rows" ? "columns" : "rows"]),
    ) as Record<string, "rows" | "columns">;
    // Zero band: any score gap switches back to the free orientation.
    const switched = layoutScene({
      ...base,
      rowPack: { orientationHysteresis: 0 },
      previousOrientation: flipped,
    }) as SceneLaidOut;
    expect(switched.orientations).toEqual(free.orientations);
    // Huge band: the flipped record is held (plumbing proof at the default path).
    const held = layoutScene({
      ...base,
      rowPack: { orientationHysteresis: 1e6 },
      previousOrientation: flipped,
    }) as SceneLaidOut;
    expect(held.orientations?.["root"]).toBe(flipped["root"]);
  });

  it("m3 re-reads camera tokens before setZoom/fitToFrame (post-mount theme change)", async () => {
    const view = mount(SINGLE);
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
    setToken("--st-component-diagramScene-maxDisplayScale", "0.5");
    view.component.setZoom(3);
    await tick();
    expect(view.zoom()).toBe(0.5);
    expect(view.button("Zoom in").disabled).toBe(true);
    setToken("--st-component-diagramScene-maxDisplayScale", "0.62");
    view.component.fitToFrame();
    await tick();
    expect(view.zoom()).toBe(DEFAULT_MAX_DISPLAY_SCALE);
  });

  it("m4 edges paint before nodes and labels last", async () => {
    const view = mount(LABELLED);
    await tick();
    const world = view.root.querySelector(".st-diagramSceneFigure-world") as HTMLElement;
    const order = [...world.children];
    const edgeIndex = order.findIndex((el) => el.classList.contains("st-diagramSceneFigure-edges"));
    const firstNodeIndex = order.findIndex((el) => el.classList.contains("st-diagramSceneFigure-node"));
    const firstLabelIndex = order.findIndex((el) => el.classList.contains("st-diagramSceneFigure-edgeLabel"));
    expect(edgeIndex).toBeGreaterThanOrEqual(0);
    expect(firstNodeIndex).toBeGreaterThanOrEqual(0);
    expect(edgeIndex).toBeLessThan(firstNodeIndex);
    expect(firstLabelIndex).toBeGreaterThan(firstNodeIndex);
  });

  it("m5 keys reach the camera from non-input descendants and camera payloads are asserted", async () => {
    const view = mount(WIDE);
    await tick();
    expect(view.cameras.length).toBeGreaterThan(0);
    const last = view.cameras[view.cameras.length - 1]!;
    expect(last.zoom).toBe(view.zoom());
    expect(last.readout).toBe(Math.round((view.zoom() / last.maxZoom) * 100));
    expect(last.minZoom).toBeLessThanOrEqual(last.zoom);
    expect(last.zoom).toBeLessThanOrEqual(last.maxZoom);
    expect(typeof last.pans).toBe("boolean");
    const before = view.zoom();
    await fireEvent.keyDown(view.toggle("a"), { key: "+" });
    expect(view.zoom()).toBeGreaterThan(before);
  });

  it("m5 a refused layout renders visible text, not only the data attribute", async () => {
    const view = mount(WIDE, { rowPack: { targetAspect: 0 } });
    await tick();
    expect(view.figure.dataset["sceneRefused"]).toBe("row-pack-invalid");
    expect(view.root.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("refits in the full frame even when the previous zoom left a scrollbar", async () => {
    const view = mount(WIDE);
    await tick();
    Object.defineProperty(view.viewport, "clientWidth", { configurable: true, value: 1000 });
    await resize(1280, 720);
    const { model } = modelOf(WIDE);
    const expected = sceneFit({ bounds: model.bounds!, viewWidth: 1280, windowHeight: 720 });
    expect(view.zoom()).toBe(expected.zoom);
  });

  it("m1 a document switch starts with a fresh orientation record and refits the camera", async () => {
    reducedMotion = true;
    const view = mount(WIDE);
    await tick();
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(view.drawn()).not.toContain(occurrence("a1"));
    await view.rerender({
      document: SINGLE.document,
      presentation: SINGLE.presentation,
      hints: SINGLE.hints,
    });
    await tick();
    expect(view.drawn()).toContain(occurrence("solo"));
    expect(Object.keys(view.lastLayout().orientations ?? {})).toContain("root");
    expect(view.zoom()).toBe(view.component.getCamera().fitZoom);
  });
});



describe("DC-2b cache and content size", () => {
  it("publishes only actual size changes and performs no layout during 120 pan + 120 zoom steps and resize", async () => {
    reducedMotion = true;
    const cache = canvas.createLayoutCache();
    const dispose = vi.spyOn(cache, "dispose");
    const size = vi.fn();
    const view = mount(WIDE, { layoutCache: cache, onSizeChange: size });
    await tick();
    expect(size).toHaveBeenLastCalledWith({ width: view.lastLayout().fit.width, height: view.lastLayout().fit.height });
    size.mockClear();
    const before = cache.stats(), measurements = view.counting.mock.calls.length;
    const times: number[] = [];
    for (let step = 0; step < 120; step++) {
      const start = performance.now();
      view.viewport.scrollLeft += 1;
      view.viewport.scrollTop += 2;
      await fireEvent.scroll(view.viewport);
      await fireEvent.wheel(view.viewport, { ctrlKey: true, deltaY: step % 2 === 0 ? -10 : 10 });
      times.push(performance.now() - start);
    }
    expect(cache.stats()).toEqual(before);
    expect(view.counting).toHaveBeenCalledTimes(measurements);
    expect(size).not.toHaveBeenCalled();
    const p95 = times.sort((a, b) => a - b)[113]!;
    console.info(`DC-2b Svelte mounted camera: 120 pan + 120 zoom events, p95 ${p95.toFixed(3)} ms <= 16.7 ms; 0 layout/measurement/size emissions`);
    expect(p95).toBeLessThanOrEqual(16.7);
    await resize(1024, 768);
    expect(cache.stats()).toEqual(before);
    expect(view.counting).toHaveBeenCalledTimes(measurements);
    expect(size).not.toHaveBeenCalled();
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(size).toHaveBeenLastCalledWith({ width: view.lastLayout().fit.width, height: view.lastLayout().fit.height });
    expect(size).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(dispose).not.toHaveBeenCalled();
    cache.dispose();
  });

  it("disposes the owned cache and removes listeners through the registered elements", async () => {
    const cache = canvas.createLayoutCache();
    vi.spyOn(canvas, "createLayoutCache").mockReturnValue(cache);
    const targets = new Set<Element>();
    class FakeObserver {
      observe(element: Element) { targets.add(element); }
      disconnect() { targets.clear(); }
    }
    vi.stubGlobal("ResizeObserver", FakeObserver);
    const add = vi.spyOn(EventTarget.prototype, "addEventListener");
    const remove = vi.spyOn(EventTarget.prototype, "removeEventListener");
    const view = mount(WIDE);
    await tick();
    expect(cache.stats().entries).toBe(1);
    const wheel = add.mock.calls.findIndex(([type], index) => type === "wheel" && add.mock.contexts[index] === view.viewport);
    expect(wheel).toBeGreaterThanOrEqual(0);
    view.unmount();
    expect(cache.stats().entries).toBe(0);
    expect(targets.size).toBe(0);
    expect(remove.mock.calls.some(([type, handler], index) => type === "wheel" && handler === add.mock.calls[wheel]![1] && remove.mock.contexts[index] === view.viewport)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe("H2.8 composed scenes (Examples A & B) and free-cell legend in Svelte host", () => {
  function buildH2HostScene(
    id: string,
    fixtureName: "schema-13" | "schema-3",
    entitiesSpec: readonly { readonly id: string; readonly container?: boolean; readonly parent?: string; readonly title: string; readonly kicker?: string }[],
    relationsSpec: readonly { readonly id: string; readonly source: string; readonly target: string; readonly label?: string; readonly strokeStyle?: "solid" | "dashed" | "dotted"; readonly emphasis?: "default" | "emphasis" }[],
  ) {
    const thisDir = import.meta.url.startsWith("file://")
      ? dirname(fileURLToPath(import.meta.url).replace(/^\/@fs(?=\/)/, ""))
      : dirname(new URL(import.meta.url).pathname.replace(/^\/@fs(?=\/)/, ""));
    const fixturePath = resolve(thisDir, `../../../diagram-core/tests/fixtures/layout-hints-2/${fixtureName}.json`);
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as { hints: DsLayoutHintsV2 };
    const entities: Record<string, unknown> = {};
    const relations: Record<string, unknown> = {};
    const entityPresentations: Record<string, unknown> = {};
    const relationPresentations: Record<string, unknown> = {};
    for (const item of entitiesSpec) {
      const ref = entityRef(item.id);
      entities[ref] = {
        id: ref,
        profile: "generic@2",
        type: item.container ? "container" : "node",
        attributes: { name: { kind: "text", value: item.title } },
      };
      entityPresentations[occurrenceRef(`e.${item.id}`)] = {
        form: item.container ? "container" : "card",
        anatomy: "v2",
        text: { title: item.title, ...(item.kicker === undefined ? {} : { kicker: item.kicker }) },
      };
      if (item.parent !== undefined) {
        const relId = relationRef(`contains.${item.parent}.${item.id}`);
        relations[relId] = {
          id: relId,
          profile: "generic@2",
          type: "contains",
          endpoints: [
            { role: "parent", target: entityRef(item.parent) },
            { role: "child", target: ref },
          ],
          attributes: {},
        };
      }
    }
    for (const edge of relationsSpec) {
      const relId = relationRef(edge.id);
      relations[relId] = {
        id: relId,
        profile: "generic@2",
        type: "link",
        endpoints: [
          { role: "source", target: entityRef(edge.source) },
          { role: "target", target: entityRef(edge.target) },
        ],
        attributes: edge.label === undefined ? {} : { label: { kind: "text", value: edge.label } },
      };
      if (edge.strokeStyle !== undefined || edge.emphasis !== undefined) {
        relationPresentations[relId] = {
          ...(edge.strokeStyle === undefined ? {} : { strokeStyle: edge.strokeStyle }),
          ...(edge.emphasis === undefined ? {} : { emphasis: edge.emphasis }),
        };
      }
    }
    return {
      document: {
        documentId: documentRef(`h2-svelte-${id}`),
        schemaVersion: CURRENT_SCHEMA_VERSION,
        revision: 1,
        profileRefs: ["generic@2"],
        typeDefinitions: {},
        entities,
        relations,
        ports: {},
        resources: {},
        extensions: [],
      } as unknown as SceneDocument,
      presentation: {
        contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
        entities: entityPresentations,
        legends: {},
        categoryTokens: [],
        ...(Object.keys(relationPresentations).length === 0 ? {} : { relations: relationPresentations }),
      } as unknown as ScenePresentation,
      hints: lowerLayoutHintsV2(fixture.hints) as unknown as DiagramSceneFigureProps["hints"],
      measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    };
  }

  const buildExampleAScene = () =>
    buildH2HostScene(
      "schema-13",
      "schema-13",
      [
        { id: "p1", title: "Policy One", kicker: "Stage 1" },
        { id: "p2", title: "Policy Two", kicker: "Stage 2" },
        { id: "p3", title: "Policy Three", kicker: "Stage 3" },
        { id: "j1", title: "Job Alpha", kicker: "Core" },
        { id: "j2", title: "Job Beta", kicker: "Core" },
        { id: "j3", title: "Job Gamma", kicker: "Core" },
        { id: "m1", title: "Metric Store", kicker: "Data" },
        { id: "m2", title: "Audit Trail", kicker: "Data" },
        { id: "tools", container: true, title: "Agent Tools", kicker: "Peripheral" },
        { id: "tool-1", parent: "tools", title: "Command CLI" },
        { id: "tool-2", parent: "tools", title: "Agent One" },
        { id: "tool-3", parent: "tools", title: "Agent Two" },
        { id: "tool-4", parent: "tools", title: "Agent Three" },
      ],
      [
        { id: "e1", source: "tool-1", target: "j1", label: "dispatch" },
        { id: "e2", source: "j1", target: "j2", label: "route" },
        { id: "e3", source: "j2", target: "j3", label: "mesh" },
        { id: "e4", source: "p1", target: "j1", label: "policy", strokeStyle: "dashed" },
        { id: "e5", source: "p2", target: "j2", label: "policy", strokeStyle: "dashed" },
        { id: "e6", source: "p3", target: "j3", label: "policy", strokeStyle: "dashed" },
        { id: "e7", source: "j1", target: "m1", label: "records" },
        { id: "e8", source: "j2", target: "m2", label: "traces" },
        { id: "e9", source: "j3", target: "tool-2", label: "accounts", strokeStyle: "solid", emphasis: "emphasis" },
        { id: "e10", source: "j3", target: "tool-3", label: "accounts", strokeStyle: "solid", emphasis: "emphasis" },
        { id: "e11", source: "j3", target: "tool-4", label: "accounts", strokeStyle: "solid", emphasis: "emphasis" },
      ],
    );

  const buildExampleBScene = () =>
    buildH2HostScene(
      "schema-3",
      "schema-3",
      [
        { id: "layer-a", container: true, title: "Upper Layer", kicker: "Control" },
        { id: "ax", parent: "layer-a", title: "Coordinator" },
        { id: "ay", parent: "layer-a", title: "Observer" },
        { id: "layer-b", container: true, title: "Lower Layer", kicker: "Execution" },
        { id: "b1", parent: "layer-b", title: "Stage One" },
        { id: "b2", parent: "layer-b", title: "Stage Two" },
        { id: "b3", parent: "layer-b", title: "Stage Three" },
        { id: "b4", parent: "layer-b", title: "Stage Four" },
        { id: "b5", parent: "layer-b", title: "Stage Five" },
        { id: "c1", parent: "layer-b", title: "Step One" },
        { id: "c2", parent: "layer-b", title: "Step Two" },
        { id: "c3", parent: "layer-b", title: "Step Three" },
        { id: "c4", parent: "layer-b", title: "Step Four" },
      ],
      [
        { id: "r1", source: "ax", target: "b1", label: "governs", strokeStyle: "dashed" },
        { id: "r2", source: "ax", target: "b2", label: "governs", strokeStyle: "dashed" },
        { id: "r3", source: "ay", target: "b5", label: "monitors", strokeStyle: "dashed" },
        { id: "r4", source: "b1", target: "c1", label: "feeds" },
        { id: "r5", source: "b2", target: "c1", label: "feeds" },
        { id: "r6", source: "b3", target: "c1", label: "feeds" },
        { id: "r7", source: "b4", target: "c1", label: "feeds" },
        { id: "r8", source: "c1", target: "c2", label: "next" },
        { id: "r9", source: "c2", target: "c3", label: "next" },
        { id: "r10", source: "c3", target: "c4", label: "next" },
      ],
    );

  it("renders Example A free-cell legend in (top, tools), preserves aria-expanded and focus on fold toggle, and renders Example B inherited columns", async () => {
    reducedMotion = true;
    for (const [label, builder, toggleId, expectFreeCell] of [
      ["Example A", buildExampleAScene, "tools", true],
      ["Example B", buildExampleBScene, "layer-b", false],
    ] as const) {
      const refScene = builder();
      const layouts: LayoutResult[] = [];
      const rendered = render(DiagramSceneFigure, {
        props: {
          document: refScene.document,
          registry: m3ProfileRegistry as unknown as DiagramSceneFigureProps["registry"],
          bindings: shippedExecutorBindings as unknown as DiagramSceneFigureProps["bindings"],
          presentation: refScene.presentation,
          hints: refScene.hints,
          measureLines: refScene.measureLines,
          title: label,
          onLayout: (layout: LayoutResult) => layouts.push(layout),
        },
      });
      await tick();

      const unfoldedLayout = layouts[layouts.length - 1]!;
      expect(unfoldedLayout.status, label).toBe("laid-out");
      if (expectFreeCell && unfoldedLayout.status === "laid-out") {
        const legendEl = rendered.container.querySelector<HTMLElement>("[data-scene-legend]");
        expect(legendEl, `${label}:legend`).not.toBeNull();
        expect(legendEl!.dataset["legendAnchor"]).toBe("free-cell");
        expect(Math.abs(parseFloat(legendEl!.style.left) - unfoldedLayout.linkLegend!.rect.x)).toBeLessThanOrEqual(1 / 64);
        expect(Math.abs(parseFloat(legendEl!.style.top) - unfoldedLayout.linkLegend!.rect.y)).toBeLessThanOrEqual(1 / 64);
        expect(Math.abs(parseFloat(legendEl!.style.width) - unfoldedLayout.linkLegend!.rect.width)).toBeLessThanOrEqual(1 / 64);
        expect(Math.abs(parseFloat(legendEl!.style.height) - unfoldedLayout.linkLegend!.rect.height)).toBeLessThanOrEqual(1 / 64);
      }

      const toggleBtn = rendered.container.querySelector<HTMLButtonElement>(
        `[data-scene-occurrence="${occurrence(toggleId)}"] button[aria-expanded]`,
      );
      expect(toggleBtn, `${label}:toggle`).not.toBeNull();
      expect(toggleBtn!.getAttribute("aria-expanded")).toBe("true");
      toggleBtn!.focus();
      expect(document.activeElement).toBe(toggleBtn);

      await fireEvent.click(toggleBtn!);
      await tick();

      const afterBtn = rendered.container.querySelector<HTMLButtonElement>(
        `[data-scene-occurrence="${occurrence(toggleId)}"] button[aria-expanded]`,
      );
      expect(afterBtn, `${label}:afterToggle`).not.toBeNull();
      expect(afterBtn!.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(afterBtn);

      rendered.unmount();
    }
  });
});

/* ── « Tout voir » whole-scene and fullscreen mode (owner 21/11) ─── */

describe("DiagramSceneFigure « Tout voir » mode (owner 21/11)", () => {
  it("fits the whole scene with no readability floor and no scroll, keeps pinch/zoom controls working, and restores the 0.30 default on exit", async () => {
    setWindow(390, 844);
    const view = mount(WIDE, {
      targetWidth: 1440,
      labels: { fit: "Ajuster", viewAll: "Tout voir", fullscreen: "Plein écran" },
    });
    await tick();

    const viewAllBtn = view.button("Tout voir");
    const fullscreenBtn = view.button("Plein écran");
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("false");
    expect(fullscreenBtn.getAttribute("aria-pressed")).toBe("false");
    expect(view.figure.dataset["viewAll"]).toBeUndefined();
    expect(view.figure.dataset["fullscreen"]).toBeUndefined();

    // Default behaviour without pressing the control keeps the 0.30 floor and scrolling (REQ-R7-28).
    const defaultZoom = view.zoom();
    const defaultHeight = view.viewport.style.height;
    const defaultTransform = view.world.style.transform;
    expect(defaultZoom).toBe(DEFAULT_MIN_READABLE_SCALE);
    expect(view.viewport.dataset["pans"]).toBe("true");
    expect(view.viewport.style.overflowX).toBe("auto");

    // Activate « Tout voir »: no readability floor, no scroll, entire scene fits in the frame.
    await fireEvent.click(viewAllBtn);
    await tick();
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("true");
    expect(view.figure.dataset["viewAll"]).toBe("true");
    const viewAllZoom = view.zoom();
    expect(viewAllZoom).toBeLessThan(DEFAULT_MIN_READABLE_SCALE);
    expect(viewAllZoom).toBeGreaterThan(0);
    expect(view.viewport.dataset["pans"]).toBe("false");
    expect(view.viewport.style.overflowX).toBe("hidden");
    expect(view.viewport.style.overflowY).toBe("hidden");
    expect(view.viewport.scrollLeft).toBe(0);
    expect(view.viewport.scrollTop).toBe(0);
    expect(view.button("Zoom out").disabled).toBe(true);
    expect(view.button("Zoom in").disabled).toBe(false);

    // Every rendered node fits inside the visible viewport without clipping.
    const vpHeight = parseFloat(view.viewport.style.height);
    const [tx, ty, scale] = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/
      .exec(view.world.style.transform)!.slice(1).map(Number) as [number, number, number];
    expect(scale).toBe(viewAllZoom);
    for (const node of view.root.querySelectorAll<HTMLElement>("[data-scene-occurrence],[data-scene-label]")) {
      const x = parseFloat(node.style.left), y = parseFloat(node.style.top);
      const w = parseFloat(node.style.width), h = parseFloat(node.style.height);
      expect(tx + x * scale).toBeGreaterThanOrEqual(-0.5);
      expect(ty + y * scale).toBeGreaterThanOrEqual(-0.5);
      expect(tx + (x + w) * scale).toBeLessThanOrEqual(390 + 0.5);
      expect(ty + (y + h) * scale).toBeLessThanOrEqual(vpHeight + 0.5);
    }

    // Zoom buttons (+ / -) keep working for detail in « Tout voir » mode.
    await fireEvent.click(view.button("Zoom in"));
    await tick();
    expect(view.zoom()).toBeGreaterThan(viewAllZoom);
    expect(view.button("Zoom out").disabled).toBe(false);
    await fireEvent.click(view.button("Zoom out"));
    await tick();
    expect(view.zoom()).toBeCloseTo(viewAllZoom, 10);

    // Two-finger pinch zoom keeps working for detail from the unconstrained floor up to maxDisplayScale.
    const touch = (type: string, pointerId: number, clientX: number): Event =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId, pointerType: "touch", clientX, clientY: 0 });
    view.viewport.dispatchEvent(touch("pointerdown", 1, 0));
    view.viewport.dispatchEvent(touch("pointerdown", 2, 100));
    view.viewport.dispatchEvent(touch("pointermove", 2, 250));
    await tick();
    expect(view.zoom()).toBeGreaterThan(viewAllZoom);
    view.viewport.dispatchEvent(touch("pointerup", 2, 250));
    view.viewport.dispatchEvent(touch("pointerup", 1, 0));

    // Fit / 0 resets back to the whole-scene unconstrained fit without leaving « Tout voir ».
    await fireEvent.click(view.button("Ajuster"));
    await tick();
    expect(view.zoom()).toBe(viewAllZoom);
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("true");
    expect(view.viewport.dataset["pans"]).toBe("false");

    // Leaving « Tout voir » restores the exact default 0.30 floor fit.
    await fireEvent.click(viewAllBtn);
    await tick();
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("false");
    expect(view.figure.dataset["viewAll"]).toBeUndefined();
    expect(view.zoom()).toBe(defaultZoom);
    expect(view.viewport.style.height).toBe(defaultHeight);
    expect(view.world.style.transform).toBe(defaultTransform);
    expect(view.viewport.dataset["pans"]).toBe("true");
    expect(view.viewport.style.overflowX).toBe("auto");
  });

  it("supports native Fullscreen API and fixed-overlay fallback, Escape keyboard exit, reduced motion, and listener cleanup", async () => {
    reducedMotion = true;
    setWindow(390, 844);
    const addDoc = vi.spyOn(document, "addEventListener");
    const removeDoc = vi.spyOn(document, "removeEventListener");
    const view = mount(WIDE, {
      targetWidth: 1440,
      labels: { viewAll: "Tout voir", fullscreen: "Plein écran" },
    });
    await tick();

    const viewAllBtn = view.button("Tout voir");
    const fullscreenBtn = view.button("Plein écran");

    // Token-backed icon sizing on the controls.
    expect(viewAllBtn.querySelector("svg")?.getAttribute("width")).toContain("--st-component-diagramScene-controlIconSize");
    expect(fullscreenBtn.querySelector("svg")?.getAttribute("width")).toContain("--st-component-diagramScene-controlIconSize");

    // 1. Native Fullscreen API path.
    let activeFs: Element | null = null;
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => true });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => activeFs });
    const reqFs = vi.fn(async () => {
      activeFs = view.figure;
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    const exitFs = vi.fn(async () => {
      activeFs = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    Object.defineProperty(view.figure, "requestFullscreen", { configurable: true, value: reqFs });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exitFs });

    await fireEvent.click(viewAllBtn);
    await tick();
    await fireEvent.click(fullscreenBtn);
    await Promise.resolve();
    await tick();
    await tick();
    expect(reqFs).toHaveBeenCalledTimes(1);
    expect(fullscreenBtn.getAttribute("aria-pressed")).toBe("true");
    expect(view.figure.dataset["fullscreen"]).toBe("native");
    expect(view.figure.classList.contains("st-diagramSceneFigure--fullscreen")).toBe(true);
    expect(fullscreenBtn.querySelector("svg")?.classList.contains("lucide-minimize-2")).toBe(true);

    // Leaving « Tout voir » while in native fullscreen exits fullscreen and restores default 0.30 fit.
    await fireEvent.click(viewAllBtn);
    await Promise.resolve();
    await tick();
    await tick();
    expect(exitFs).toHaveBeenCalledTimes(1);
    expect(fullscreenBtn.getAttribute("aria-pressed")).toBe("false");
    expect(view.figure.dataset["fullscreen"]).toBeUndefined();
    expect(view.zoom()).toBe(DEFAULT_MIN_READABLE_SCALE);

    // 2. Fallback path when requestFullscreen rejects.
    const rejectingFs = vi.fn(() => Promise.reject(new Error("disallowed")));
    Object.defineProperty(view.figure, "requestFullscreen", { configurable: true, value: rejectingFs });
    await fireEvent.click(viewAllBtn);
    await tick();
    const inlineViewAllHeight = parseFloat(view.viewport.style.height);
    await fireEvent.click(fullscreenBtn);
    await Promise.resolve();
    await tick();
    await tick();
    expect(rejectingFs).toHaveBeenCalledTimes(1);
    expect(fullscreenBtn.getAttribute("aria-pressed")).toBe("true");
    expect(view.figure.dataset["fullscreen"]).toBe("fallback");
    expect(view.figure.classList.contains("st-diagramSceneFigure--fullscreenFallback")).toBe(true);
    expect(parseFloat(view.viewport.style.height)).toBeGreaterThan(inlineViewAllHeight);
    expect(view.viewport.dataset["pans"]).toBe("false");

    // Reduced motion: folding a zone inside view-all/fullscreen runs zero RAF frames.
    const frames = vi.spyOn(window, "requestAnimationFrame");
    await fireEvent.click(view.toggle("a"));
    await tick();
    expect(frames).not.toHaveBeenCalled();
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
    expect(view.viewport.dataset["pans"]).toBe("false");

    // Escape exits fallback fullscreen first, then a second Escape exits « Tout voir ».
    await fireEvent.keyDown(fullscreenBtn, { key: "Escape" });
    await tick();
    expect(fullscreenBtn.getAttribute("aria-pressed")).toBe("false");
    expect(view.figure.dataset["fullscreen"]).toBeUndefined();
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("true");

    await fireEvent.keyDown(viewAllBtn, { key: "Escape" });
    await tick();
    expect(viewAllBtn.getAttribute("aria-pressed")).toBe("false");
    expect(view.zoom()).toBe(DEFAULT_MIN_READABLE_SCALE);

    // Cleanup removes fullscreenchange listener on unmount.
    const fsCalls = addDoc.mock.calls.filter(([type]) => type === "fullscreenchange");
    expect(fsCalls.length).toBeGreaterThan(0);
    view.unmount();
    expect(removeDoc.mock.calls.some(([type, handler]) => type === "fullscreenchange" && handler === fsCalls[0]![1])).toBe(true);

    delete (document as { fullscreenEnabled?: boolean }).fullscreenEnabled;
    delete (document as { fullscreenElement?: Element | null }).fullscreenElement;
    delete (document as { exitFullscreen?: () => Promise<void> }).exitFullscreen;
  });

  it("suppresses fitToWindow max-height in fullscreen and restores it on exit", async () => {
    setWindow(1280, 720);
    const view = mount(WIDE, {
      fitToWindow: true,
      labels: { viewAll: "Tout voir", fullscreen: "Plein écran" },
    });
    await tick();

    expect(view.figure.classList.contains("st-diagramSceneFigure--fitToWindow")).toBe(true);
    expect(view.viewport.style.maxHeight).toBe("calc(100vh - 24px)");

    await fireEvent.click(view.button("Plein écran"));
    await tick();
    await tick();
    expect(view.figure.dataset["fullscreen"]).toBe("fallback");
    expect(view.viewport.style.maxHeight).toBe("");

    await fireEvent.click(view.button("Plein écran"));
    await tick();
    await tick();
    expect(view.figure.dataset["fullscreen"]).toBeUndefined();
    expect(view.viewport.style.maxHeight).toBe("calc(100vh - 24px)");
  });

  it("keeps painted-bounds fixed point and exact 0.30 exit-restore at sub-0.30 « Tout voir » scales (0.23 and 0.12)", async () => {
    reducedMotion = true;
    const snap = (px: number): number => Math.round(px * 64) / 64;
    const originalRect = Element.prototype.getBoundingClientRect;
    const sheet = document.createElement("style");
    sheet.textContent = ".st-diagramSceneFigure-edge { fill: none; stroke: rgb(100, 116, 139); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }";
    document.head.append(sheet);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const world = this.closest<HTMLElement>(".st-diagramSceneFigure-world");
      if (world === null) return originalRect.call(this);
      const match = /translate\(([-\d.e+]+)px,\s*([-\d.e+]+)px\)\s*scale\(([-\d.e+]+)\)/.exec(world.style.transform);
      if (match === null) return new DOMRect();
      const [tx, ty, scale] = match.slice(1).map(Number) as [number, number, number];
      if (this === world) return new DOMRect(snap(tx), snap(ty), 0, 0);
      if (this.matches("[data-scene-edge]")) {
        const pts = (this.getAttribute("points") ?? "").trim().split(/\s+/).filter(Boolean).map((p) => p.split(",").map(Number) as [number, number]);
        if (pts.length === 0) return new DOMRect();
        const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
        const left = snap(tx + Math.min(...xs) * scale), top = snap(ty + Math.min(...ys) * scale);
        return new DOMRect(left, top, snap(tx + Math.max(...xs) * scale) - left, snap(ty + Math.max(...ys) * scale) - top);
      }
      if (!(this instanceof HTMLElement) || !this.matches("[data-scene-occurrence],[data-scene-label]")) return new DOMRect();
      const x = parseFloat(this.style.left), y = parseFloat(this.style.top);
      const w = parseFloat(this.style.width), h = parseFloat(this.style.height);
      const left = snap(tx + x * scale), top = snap(ty + y * scale);
      return new DOMRect(left, top, snap(tx + (x + w) * scale) - left, snap(ty + (y + h) * scale) - top);
    });
    try {
      const wideScene = WIDE;
      const probe = mount(wideScene, { labels: { fit: "Ajuster", viewAll: "Tout voir", fullscreen: "Plein écran" } });
      await tick();
      const boxes = [...probe.root.querySelectorAll<HTMLElement>("[data-scene-occurrence],[data-scene-label]")].map((el) => ({
        x: parseFloat(el.style.left), y: parseFloat(el.style.top),
        w: parseFloat(el.style.width), h: parseFloat(el.style.height),
      }));
      const edgePts = [...probe.root.querySelectorAll("[data-scene-edge]")].flatMap((edge) =>
        (edge.getAttribute("points") ?? "").trim().split(/\s+/).filter(Boolean).map((p) => {
          const [x, y] = p.split(",").map(Number) as [number, number];
          return { x, y, w: 0, h: 0 };
        }),
      );
      const all = [...boxes, ...edgePts];
      const sceneWidth = Math.max(...all.map((b) => b.x + b.w)) - Math.min(...all.map((b) => b.x));
      const sceneHeight = Math.max(...all.map((b) => b.y + b.h)) - Math.min(...all.map((b) => b.y));
      probe.unmount();

      for (const targetScale of [0.23, 0.12] as const) {
        const frameWidth = Math.round(Math.max(sceneWidth * targetScale + 2, (sceneHeight * targetScale + 2) * (16 / 9)));
        const winHeight = Math.max(900, Math.ceil((frameWidth * 9 / 16) / 0.85) + 100);
        setWindow(frameWidth, winHeight);
        const view = mount(wideScene, { targetWidth: 1440, labels: { fit: "Ajuster", viewAll: "Tout voir", fullscreen: "Plein écran" } });
        await tick();
        await tick();
        const state = () => ({
          zoom: view.zoom(),
          height: view.viewport.style.height,
          transform: view.world.style.transform,
          extent: view.root.querySelector<HTMLElement>(".st-diagramSceneFigure-extent")!.style.cssText,
          pans: view.viewport.dataset["pans"],
        });
        const initial = state();
        expect(initial.zoom).toBe(DEFAULT_MIN_READABLE_SCALE);
        expect(initial.pans).toBe("true");

        await fireEvent.click(view.button("Tout voir"));
        await tick();
        await tick();
        await fireEvent.click(view.button("Ajuster"));
        await tick();
        await tick();
        const settled = state();
        expect(settled.zoom).toBeCloseTo(targetScale, 2);
        expect(settled.pans).toBe("false");

        for (let i = 0; i < 3; i++) {
          await fireEvent.click(view.button("Ajuster"));
          await tick();
          await tick();
          expect(state(), `Svelte repeat Ajuster ${i} at ${targetScale}`).toEqual(settled);
        }
        await fireEvent.click(view.button("Zoom in"));
        await tick();
        await fireEvent.click(view.button("Zoom in"));
        await tick();
        expect(view.zoom()).toBeGreaterThan(settled.zoom);
        await fireEvent.click(view.button("Ajuster"));
        await tick();
        await tick();
        expect(state(), `Svelte Ajuster after zoom-in at ${targetScale}`).toEqual(settled);

        await fireEvent.click(view.button("Tout voir"));
        await tick();
        await tick();
        expect(state(), `Svelte exact 0.30 exit-restore from ${targetScale}`).toEqual(initial);
        view.unmount();
      }
    } finally {
      sheet.remove();
    }
  });
});
