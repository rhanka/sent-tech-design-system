// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCENE_TARGET_WIDTH, type SceneOccurrenceRef } from "@sentropic/diagram-canvas/diagramSceneModel";
import { dossierDiagramLayout, drawDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import {
  ARCHIMATE_LIVE_HOSTS,
  extractSerializedArchimateNotation,
  mountArchimateHost,
  type MountedHost,
} from "./support/archimate-host-mount.js";

// One painter: the static / print SVG and every live host (Svelte, Vue standard, Vue numbered)
// draw archimate@2 through the same fragment builders. This pins that all DOMs agree on shapes,
// icons, heads, typography, descriptions, fold controls, folding, focus restoration, and selection.
const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx");
const IDS = ["information-structure", "cross-layer-relationships", "organization", "principles"] as const;
const load = (id: string) => JSON.parse(readFileSync(join(fixtureDir, `${id}.scene.json`), "utf8")) as { title: string; scene: Record<string, unknown> };

const SVG_NS = "http://www.w3.org/2000/svg";

/** What the notation says, read from a DOM: node shapes, icons, heads, shafts, texts, typography. */
function notationOf(root: ParentNode) {
  const q = (selector: string) => [...root.querySelectorAll(selector)];
  const nodes = q("[data-archimate-type]").map((el) =>
    [el.getAttribute("data-archimate-type"), el.getAttribute("data-archimate-shape"), el.getAttribute("data-archimate-layer"), el.getAttribute("data-archimate-zone") ?? "card", el.getAttribute("data-archimate-nested") ?? "-"].join("|")).sort();
  const icons = q("[data-archimate-icon]").map((el) => `${el.closest("[data-archimate-type]")?.getAttribute("data-archimate-type")}:${el.getAttribute("data-archimate-icon")}`).sort();
  const heads = q("[data-archimate-head]").map((el) => `${el.getAttribute("data-archimate-head-relation")}:${el.getAttribute("data-archimate-head-end")}:${el.getAttribute("data-archimate-head")}`).sort();
  const shafts = q("[data-archimate-relation]").map((el) => `${el.getAttribute("data-archimate-relation")}|${el.getAttribute("stroke-dasharray") ?? "solid"}`).sort();
  const kickers = q('[data-archimate-role="kicker"]').map((el) => `${el.getAttribute("font-size")}:${el.textContent}`).sort();
  const titles = q('[data-archimate-role="title"]').map((el) => `${el.getAttribute("font-size")}:${el.textContent}`).sort();
  const descriptions = q('[data-archimate-role="body"]').map((el) => `${el.getAttribute("font-size")}:${el.textContent}`).sort();
  const truncated = q("[data-archimate-truncated]").map((el) => `${el.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence")}:${el.getAttribute("data-archimate-truncated")}`).sort();
  return { nodes, icons, heads, shafts, kickers, titles, descriptions, truncated };
}

function parseStatic(svg: string): HTMLDivElement {
  const dom = document.createElement("div");
  dom.innerHTML = svg;
  return dom;
}

const live: MountedHost[] = [];
afterEach(() => {
  for (const instance of live.splice(0)) instance.unmount();
  document.body.replaceChildren();
});

it.each(ARCHIMATE_LIVE_HOSTS)("keeps a retained ArchiMate drawing by default and repacks on request in %s", async (host) => {
  const id = "organization";
  const { title, scene } = load(id);
  const layout = dossierDiagramLayout(readDossierScene(id, scene));
  const { result } = drawDossierDiagram(id, title, layout, []);
  if (result.status !== "laid-out") throw new Error("Organization layout refused");
  const { view } = result;
  const entityOccurrences = Object.fromEntries(Object.entries(view.entityOccurrences).map(([key, entry]) =>
    [key, { ...entry, geometry: { ...entry.geometry, x: entry.geometry.x + 125 } }]));
  const { hints: _grid, containers: _containers, ...props } = layout;
  for (const options of [{}, { authoredGeometry: false }]) {
    const mounted = await mountArchimateHost(host, {
      ...props, ...options, label: title, view: { ...view, entityOccurrences },
    });
    live.push(mounted);
    const { placements } = extractSerializedArchimateNotation(mounted.target, "live");
    const first = Object.keys(entityOccurrences)[0]!;
    const rect = entityOccurrences[first]!.geometry;
    expect(placements[first]).toBeDefined();
    if ("authoredGeometry" in options) expect(placements[first]).not.toEqual(rect);
    else expect(placements[first]).toEqual(rect);
  }
});

describe.each(IDS)("archimate@2 %s: live DOM and static SVG", (id) => {
  it.each(ARCHIMATE_LIVE_HOSTS)("draw the same node shapes, icons, edge heads, descriptions and typography in %s", async (host) => {
    const { title, scene } = load(id);
    const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: DEFAULT_SCENE_TARGET_WIDTH };
    const staticDom = parseStatic(drawDossierDiagram(id, title, layout, []).svg);

    const { containers: _containers, legendTitle: _legendTitle, flows, ...props } = layout;
    const mounted = await mountArchimateHost(host, {
      ...props,
      ...(flows === undefined ? {} : { flows }),
      label: title,
    });
    live.push(mounted);

    const expected = notationOf(staticDom);
    const actual = notationOf(mounted.target);
    expect(expected.nodes.length).toBeGreaterThan(0);
    if (id !== "organization") expect(expected.heads.length).toBeGreaterThan(0); // organization draws no relation, only nesting
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.icons).toEqual(expected.icons);
    expect(actual.heads).toEqual(expected.heads);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.kickers).toEqual(expected.kickers);
    expect(actual.titles).toEqual(expected.titles);
    expect(actual.descriptions).toEqual(expected.descriptions);
    expect(actual.truncated).toEqual(expected.truncated);
    // Exact SVG namespace for every painted ArchiMate node, shaft, and head.
    for (const el of mounted.target.querySelectorAll("[data-archimate-type], [data-archimate-relation], [data-archimate-head]")) {
      expect(el.namespaceURI).toBe(SVG_NS);
    }
    // Live hosts no longer paint generic cards, zones, diagram icons, or generic relation markers/heads for ArchiMate.
    expect(mounted.target.querySelectorAll(".st-diagramCard, .st-diagramZone, [data-diagram-icon]").length).toBe(0);
    expect(mounted.target.querySelectorAll('[data-connector-part="head"]').length).toBe(0);
    expect(mounted.target.querySelectorAll("[data-scene-edge]:not([data-archimate-relation])").length).toBe(0);
  });
});

describe.each(["organization", "cross-layer-relationships"] as const)("archimate@2 %s: fold controls, folding relayout, focus restoration, and selection", (id) => {
  it.each(ARCHIMATE_LIVE_HOSTS)("matches shared fold control positions by occurrence, folds/expands to match static oracle, restores focus, and emits selection once in %s", async (host) => {
    const { title, scene } = load(id);
    const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: DEFAULT_SCENE_TARGET_WIDTH };
    const initialStatic = parseStatic(drawDossierDiagram(id, title, layout, []).svg);
    const onSelect = vi.fn();
    const onFoldChange = vi.fn();

    const { containers: _containers, legendTitle: _legendTitle, flows, ...props } = layout;
    const mounted = await mountArchimateHost(host, {
      ...props,
      ...(flows === undefined ? {} : { flows }),
      label: title,
      onSelect,
      onFoldChange,
    });
    live.push(mounted);

    // Match painted tab dimensions per occurrence id (not just a sorted multiset).
    const paintedByOcc = Object.fromEntries(
      [...initialStatic.querySelectorAll("[data-archimate-tab]")].map((el) => [
        el.closest("[data-scene-occurrence]")!.getAttribute("data-scene-occurrence")!,
        el.getAttribute("data-archimate-tab")!,
      ]),
    );
    const liveTabs = extractSerializedArchimateNotation(mounted.target, "live").tabs;
    expect(Object.keys(paintedByOcc).length).toBeGreaterThan(0);
    expect(liveTabs).toEqual(paintedByOcc);
    // Compare each left or right live control
    // to the static glyph in that same frame, including its actual inset.
    const toggles = [...mounted.target.querySelectorAll<HTMLElement>(".st-diagramArchimate-toggle")];
    expect(toggles).toHaveLength(Object.keys(paintedByOcc).length);
    for (const toggle of toggles) {
      const owner = toggle.closest<HTMLElement>("[data-scene-occurrence]")!;
      const occurrence = owner.dataset.sceneOccurrence!;
      expect(paintedByOcc[occurrence]).toBeDefined();
      const glyph = initialStatic.querySelector(`[data-scene-occurrence="${occurrence}"] [data-toggle]`)!;
      expect(glyph.getAttribute("data-collapsed")).toBe("false");
      expect(toggle.matches("button.st-iconButton--sm.st-iconButton--ghost[aria-expanded=true]")).toBe(true);
      expect(toggle.querySelector(".lucide-minus")).not.toBeNull();
      const box = glyph.querySelector("rect")!;
      expect([box.getAttribute("width"), box.getAttribute("height")]).toEqual(["32", "32"]);
      const x = toggle.style.left ? parseFloat(toggle.style.left) : parseFloat(owner.style.width) - parseFloat(toggle.style.right) - 32;
      expect(glyph.getAttribute("transform")).toBe(`translate(${x} ${parseFloat(toggle.style.top)})`);
    }
    // Not the old fixed 54 x 54 square: a tab follows its label.
    expect(Object.values(paintedByOcc).some((tab) => tab !== "54x54")).toBe(true);

    // Selection emitted exactly once when clicking a card surface.
    const firstCard = mounted.target.querySelector<HTMLElement>('[data-scene-kind="card"] .st-diagramArchimate-svg')!;
    expect(firstCard).not.toBeNull();
    firstCard.click();
    await mounted.flush();
    expect(onSelect).toHaveBeenCalledTimes(1);

    // Fold the first zone via its fold button -> relayout -> compare with collapsed static oracle.
    const firstToggle = mounted.target.querySelector<HTMLButtonElement>(".st-diagramArchimate-toggle")!;
    const targetOccurrence = firstToggle.closest("[data-scene-occurrence]")!.getAttribute("data-scene-occurrence")!;
    firstToggle.focus();
    firstToggle.click();
    await mounted.flush();

    expect(onFoldChange).toHaveBeenCalledTimes(1);
    expect(onFoldChange.mock.calls[0]![1]).toEqual({ occurrence: targetOccurrence, collapsed: true });
    // Keyboard focus restored to the same occurrence's toggle button.
    const activeAfterFold = document.activeElement as HTMLElement | null;
    expect(activeAfterFold?.matches("button[aria-expanded]")).toBe(true);
    expect(activeAfterFold?.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence")).toBe(targetOccurrence);
    expect(activeAfterFold?.getAttribute("aria-expanded")).toBe("false");

    const collapsedStatic = parseStatic(drawDossierDiagram(id, title, layout, [targetOccurrence as SceneOccurrenceRef]).svg);
    const expectedCollapsed = extractSerializedArchimateNotation(collapsedStatic, "static");
    const actualCollapsed = extractSerializedArchimateNotation(mounted.target, "live");
    expect(actualCollapsed.nodes).toEqual(expectedCollapsed.nodes);
    expect(actualCollapsed.shafts).toEqual(expectedCollapsed.shafts);
    expect(actualCollapsed.heads).toEqual(expectedCollapsed.heads);

    // Expand back -> matches the original static oracle again and keeps focus.
    activeAfterFold!.click();
    await mounted.flush();

    expect(onFoldChange).toHaveBeenCalledTimes(2);
    expect(onFoldChange.mock.calls[1]![1]).toEqual({ occurrence: targetOccurrence, collapsed: false });
    const activeAfterExpand = document.activeElement as HTMLElement | null;
    expect(activeAfterExpand?.matches("button[aria-expanded]")).toBe(true);
    expect(activeAfterExpand?.closest("[data-scene-occurrence]")?.getAttribute("data-scene-occurrence")).toBe(targetOccurrence);
    expect(activeAfterExpand?.getAttribute("aria-expanded")).toBe("true");

    const expectedRestored = extractSerializedArchimateNotation(initialStatic, "static");
    const actualRestored = extractSerializedArchimateNotation(mounted.target, "live");
    expect(actualRestored.nodes).toEqual(expectedRestored.nodes);
    expect(actualRestored.shafts).toEqual(expectedRestored.shafts);
    expect(actualRestored.heads).toEqual(expectedRestored.heads);
  }, 20_000);
});
