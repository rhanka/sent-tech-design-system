/** Behaviour of the Preact figure: folds, camera, keyboard, labels, signals, refusals. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computed, signal } from "@preact/signals";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { act } from "preact/test-utils";
import { createRef } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagramSceneFigure, type DiagramSceneFigureHandle, type DiagramSceneFigureProps } from "../../src/index.js";
import { scenes } from "./scenes.js";

const { defaultFolds: folds, ...scene } = scenes["lab"];
let reducedMotion = true;

beforeEach(() => {
  reducedMotion = true;
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(props: Partial<DiagramSceneFigureProps> = {}) {
  const handle = createRef<DiagramSceneFigureHandle>();
  const tree = (extra: Partial<DiagramSceneFigureProps>) => <DiagramSceneFigure ref={handle} {...scene} defaultFolds={folds} title="Scene" {...extra} />;
  const view = render(tree(props));
  const query = <T extends Element = HTMLElement>(selector: string) => view.container.querySelector<T>(selector)!;
  const drawn = () => [...view.container.querySelectorAll<HTMLElement>("[data-scene-occurrence]")].map((node) => node.dataset["sceneOccurrence"]!);
  const node = (id: string) => query(`[data-scene-occurrence="${id}"]`);
  return {
    ...view, handle, query, drawn, node,
    update: (extra: Partial<DiagramSceneFigureProps>) => view.rerender(tree({ ...props, ...extra })),
    toggle: (id: string) => node(id).querySelector<HTMLButtonElement>("button[aria-expanded]")!,
    viewport: query(".st-diagramSceneFigure-viewport"),
    zoom: () => Number(query("figure").dataset["zoom"]),
  };
}

describe("folds", () => {
  it("starts from `defaultFolds`, unfolds a container on click and folds it back", () => {
    const onFoldChange = vi.fn();
    const view = mount({ onFoldChange });
    const folded = view.drawn();
    const [first] = folds;
    fireEvent.click(view.toggle(first));
    expect(view.drawn().length).toBeGreaterThan(folded.length);
    expect(view.toggle(first).getAttribute("aria-expanded")).toBe("true");
    expect(onFoldChange).toHaveBeenLastCalledWith(folds.slice(1), { occurrence: first, collapsed: false });
    fireEvent.click(view.toggle(first));
    expect(view.drawn()).toEqual(folded);
  });

  it("leaves the fold to the host when `collapsed` is given", () => {
    const onFoldChange = vi.fn();
    const view = mount({ collapsed: folds, onFoldChange });
    const folded = view.drawn();
    fireEvent.click(view.toggle(folds[0]));
    expect(onFoldChange).toHaveBeenCalledOnce();
    expect(view.drawn()).toEqual(folded);
    view.update({ collapsed: onFoldChange.mock.calls[0][0] });
    expect(view.drawn().length).toBeGreaterThan(folded.length);
  });

  it.each(["lab", "governance", "archimate organization"])("%s: every container has a toggle, no leaf card has one", (name) => {
    const { defaultFolds: _, ...open } = scenes[name];
    const { container } = render(<DiagramSceneFigure {...open} defaultFolds={[]} />);
    const nodes = [...container.querySelectorAll<HTMLElement>("[data-scene-kind]")];
    const kinds = (kind: string) => nodes.filter((node) => node.dataset["sceneKind"] === kind);
    expect(kinds("card").length).toBeGreaterThan(0);
    for (const card of kinds("card")) expect(card.querySelector("button")).toBeNull();
    expect(kinds("zone").filter((zone) => zone.querySelector("button[aria-expanded]")).length).toBeGreaterThan(0);
  });

  it("gives the focus back to the toggle, and names it", () => {
    const view = mount({ labels: { expand: (title) => `Ouvrir ${title}`, collapse: (title) => `Replier ${title}` } });
    const toggle = view.toggle(folds[0]);
    expect(toggle.getAttribute("aria-label")).toMatch(/^Ouvrir ./);
    toggle.focus();
    fireEvent.click(toggle);
    expect(document.activeElement).toBe(view.toggle(folds[0]));
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Replier ./);
  });

  it("moves the boxes from the old to the new rectangles, then lands on the layout", () => {
    reducedMotion = false;
    const frames: FrameRequestCallback[] = [];
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const settled = mount({ defaultFolds: folds.slice(1) }).node(folds[1]).style.cssText;
    const view = mount({ cameraTransitionMs: 100 });
    const before = view.node(folds[1]).style.cssText;
    expect(before).not.toBe(settled);
    fireEvent.click(view.toggle(folds[0]));
    const advance = (ms: number) => act(() => { now += ms; for (const run of frames.splice(0)) run(now); });
    expect(view.node(folds[1]).style.cssText).toBe(before);
    expect(view.viewport.getAttribute("aria-busy")).toBe("true");
    advance(50);
    expect([before, settled]).not.toContain(view.node(folds[1]).style.cssText);
    advance(60);
    expect(view.node(folds[1]).style.cssText).toBe(settled);
    expect(view.viewport.getAttribute("aria-busy")).toBe("false");
  });
});

describe("camera", () => {
  it("zooms with the controls, the keys, Ctrl + wheel and two fingers, inside one range", () => {
    const view = mount({ defaultFolds: [] });
    const fit = view.zoom();
    const { maxZoom, minZoom } = view.handle.current!.getCamera();
    fireEvent.click(view.getByLabelText("Zoom in"));
    const step = view.zoom();
    expect(step).toBeGreaterThan(fit);
    fireEvent.keyDown(view.viewport, { key: "+" });
    expect(view.zoom()).toBeGreaterThan(step);
    fireEvent.keyDown(view.viewport, { key: "-" });
    expect(view.zoom()).toBeCloseTo(step, 10);
    fireEvent.keyDown(view.viewport, { key: "0" });
    expect(view.zoom()).toBe(fit);
    fireEvent.wheel(view.viewport, { deltaY: -4000 });
    expect(view.zoom()).toBe(fit);
    fireEvent.wheel(view.viewport, { deltaY: -4000, ctrlKey: true });
    expect(view.zoom()).toBe(maxZoom);
    expect(view.getByLabelText<HTMLButtonElement>("Zoom in").disabled).toBe(true);

    const touch = (type: string, pointerId: number, clientX: number) => act(() => {
      view.viewport.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId, pointerType: "touch", clientX, clientY: 0 }));
    });
    touch("pointerdown", 1, 0);
    touch("pointermove", 1, 300);
    expect(view.zoom()).toBe(maxZoom);
    touch("pointerdown", 2, 5000);
    touch("pointermove", 2, 301);
    expect(view.zoom()).toBe(minZoom);
  });

  it("accumulates zooms made before a render, and `getCamera` reads them at once", () => {
    const view = mount({ defaultFolds: [] });
    const { zoom, maxZoom } = view.handle.current!.getCamera();
    act(() => {
      view.handle.current!.zoomIn();
      const once = view.handle.current!.getCamera().zoom;
      view.handle.current!.zoomIn();
      expect(once).toBeGreaterThan(zoom);
      expect(view.handle.current!.getCamera().zoom).toBeGreaterThan(once);
      view.handle.current!.setZoom(99);
    });
    expect(view.zoom()).toBe(maxZoom);
    expect(view.query("output").textContent).toBe("100 %");
  });

  it("scrolls once the drawing is larger than the frame, and refits on a fold", () => {
    const view = mount();
    const camera = vi.fn();
    view.update({ onCameraChange: camera });
    act(() => view.handle.current!.setZoom(99));
    fireEvent.click(view.toggle(folds[0]));
    expect(view.zoom()).toBe(view.handle.current!.getCamera().fitZoom);
    act(() => view.handle.current!.setZoom(99));
    expect(view.viewport.dataset["pans"]).toBe("true");
    expect(view.viewport.style.overflowX).toBe("auto");
    expect(camera).toHaveBeenLastCalledWith(expect.objectContaining({ pans: true }));
  });

  it("shows the whole scene and leaves with Escape; full screen falls back to an overlay", () => {
    const view = mount({ defaultFolds: [], labels: { viewAll: "Tout voir", fullscreen: "Plein écran" } });
    fireEvent.click(view.getByText("Tout voir"));
    expect(view.query("figure").dataset["viewAll"]).toBe("true");
    fireEvent.keyDown(view.viewport, { key: "Escape" });
    expect(view.query("figure").dataset["viewAll"]).toBeUndefined();
    fireEvent.click(view.getByLabelText("Plein écran"));
    expect(view.query("figure").dataset["fullscreen"]).toBe("fallback");
    fireEvent.keyDown(view.viewport, { key: "Escape" });
    expect(view.query("figure").dataset["fullscreen"]).toBeUndefined();
  });
});

describe("accessibility and data", () => {
  it("names the figure, the controls and the drawing region, and carries a text alternative", () => {
    const view = mount({ label: "Vue d'ensemble", labels: { controls: "Zoom du schéma", viewport: "Schéma" } });
    expect(view.getByRole("figure", { name: "Vue d'ensemble" })).toBeTruthy();
    expect(view.getByRole("group", { name: "Zoom du schéma" })).toBeTruthy();
    const region = view.getByRole("group", { name: "Schéma" });
    expect(region.tabIndex).toBe(0);
    expect(region.getAttribute("aria-keyshortcuts")).toBe("+ - 0");
    expect(view.container.querySelectorAll(".st-diagramSceneFigure-fallback p").length).toBeGreaterThan(folds.length);
  });

  it("selects the clicked entity", () => {
    const onSelect = vi.fn();
    const view = mount({ defaultFolds: [], onSelect });
    const card = view.query('[data-scene-kind="card"] .st-diagramCard');
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledWith({ entityId: card.dataset["entity"] });
  });

  it("follows signals", () => {
    const title = signal("Un");
    const collapsed = signal<readonly string[]>(folds);
    const view = mount({ title, collapsed });
    const folded = view.drawn().length;
    act(() => { title.value = "Deux"; collapsed.value = []; });
    expect(view.query("figcaption").textContent).toBe("Deux");
    expect(view.drawn().length).toBeGreaterThan(folded);
  });

  it("tells the host when the reader toggles portrait", () => {
    const portrait = signal<boolean | undefined>(undefined);
    const onPortraitChange = vi.fn();
    const view = mount({ portrait, onPortraitChange, labels: { portrait: "Portrait 9:16" } });
    fireEvent.click(view.getByText("Portrait 9:16"));
    expect(portrait.value).toBe(true);
    expect(onPortraitChange).toHaveBeenCalledWith(true);
    fireEvent.click(view.getByText("Portrait 9:16"));
    expect(portrait.value).toBe(false);
    expect(onPortraitChange).toHaveBeenLastCalledWith(false);
  });

  it("tells the host when the reader toggles portrait backed by a computed signal", () => {
    const base = signal<boolean | undefined>(undefined);
    const portrait = computed(() => base.value);
    const onPortraitChange = vi.fn();
    const view = mount({ portrait, onPortraitChange, labels: { portrait: "Portrait 9:16" } });
    fireEvent.click(view.getByText("Portrait 9:16"));
    expect(onPortraitChange).toHaveBeenCalledWith(true);
    expect(base.value).toBeUndefined();
    fireEvent.click(view.getByText("Portrait 9:16"));
    expect(onPortraitChange).toHaveBeenLastCalledWith(false);
    expect(base.value).toBeUndefined();
  });

  it("lays the scene out once per input, whatever the host renders again", () => {
    const onLayout = vi.fn();
    const view = mount({ onLayout, hints: { ...scene.hints }, labels: { legend: "Légende" } });
    const first = onLayout.mock.lastCall?.[0];
    const calls = onLayout.mock.calls.length;
    view.update({ hints: { ...scene.hints }, labels: { legend: "Légende" } });
    fireEvent.click(view.getByLabelText("Zoom in"));
    expect(onLayout).toHaveBeenCalledTimes(calls);
    expect(first.status).toBe("laid-out");
  });

  it.each([
    ["another profile", { ...scene.document, profileRefs: ["erd@1"] }, "unsupported-profile"],
    ["numbered flows", { ...scene.document, relations: { "relation:x": { type: "flow-step" } } }, "relation-type-unsupported"],
  ])("refuses %s with a visible message", (_, document, code) => {
    const view = mount({ document: document as never });
    expect(view.getByRole("alert").textContent).toBe(`Diagram unavailable (${code})`);
    expect(view.query("figure").dataset["sceneRefused"]).toBe(code);
    expect(view.drawn()).toEqual([]);
  });

  it("switches document in place", () => {
    const view = mount();
    const { defaultFolds: _, ...other } = scenes["archimate organization"];
    view.update({ ...other, view: undefined, hints: undefined });
    expect(view.container.querySelector("[data-archimate-live]")).not.toBeNull();
  });
});

it.each(["diagramRenderedBounds.ts", "diagramFontMeasure.ts"])("%s is the Svelte module, unchanged", (file) => {
  const read = (path: string) => readFileSync(resolve(import.meta.dirname, path, file), "utf8");
  expect(read("../../src/diagram")).toBe(read("../../../components-svelte/src/lib"));
});

it("resolves page language and explicit locale for atlas controls, folds and accessible relationships", () => {
  const previous = document.documentElement.lang;
  document.documentElement.lang = "fr-CA";
  try {
    const view = mount({ labels: { fit: "Cadrage", legend: "Legend" } });
    expect(view.getByRole("button", { name: "Zoom avant" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Cadrage" })).toBeTruthy();
    expect(view.toggle(folds[0]).getAttribute("aria-label")).toMatch(/^Déplier /);
    expect(view.query(".st-diagramSceneFigure-fallback").textContent).toContain("comprend");
    view.update({ locale: "en-CA" });
    expect(view.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(view.query("figure").lang).toBe("en");
    expect(view.toggle(folds[0]).getAttribute("aria-label")).toMatch(/^Expand /);
  } finally {
    document.documentElement.lang = previous;
  }
});
