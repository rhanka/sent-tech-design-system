// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SCENE_TARGET_WIDTH } from "@sentropic/diagram-canvas/diagramSceneModel";
// The component source itself (not the package barrel, which pulls every sibling dist).
import DiagramSceneFigure from "../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { dossierDiagramLayout, drawDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

// One painter: the static / print SVG and the live Focus reader draw archimate@2 through
// the same fragment builders. This pins that the two DOMs agree on shapes, icons and heads.
const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx");
const IDS = ["information-structure", "cross-layer-relationships", "organization", "principles"] as const;
const load = (id: string) => JSON.parse(readFileSync(join(fixtureDir, `${id}.scene.json`), "utf8")) as { title: string; scene: Record<string, unknown> };

/** What the notation says, read from a DOM: node shapes and icons, edge heads and dashes. */
function notationOf(root: ParentNode) {
  const q = (selector: string) => [...root.querySelectorAll(selector)];
  const nodes = q("[data-archimate-type]").map((el) =>
    [el.getAttribute("data-archimate-type"), el.getAttribute("data-archimate-shape"), el.getAttribute("data-archimate-layer"), el.getAttribute("data-archimate-zone") ?? "card", el.getAttribute("data-archimate-nested") ?? "-"].join("|")).sort();
  const icons = q("[data-archimate-icon]").map((el) => `${el.closest("[data-archimate-type]")?.getAttribute("data-archimate-type")}:${el.getAttribute("data-archimate-icon")}`).sort();
  const heads = q("[data-archimate-head]").map((el) => `${el.getAttribute("data-archimate-head-relation")}:${el.getAttribute("data-archimate-head-end")}:${el.getAttribute("data-archimate-head")}`).sort();
  const shafts = q("[data-archimate-relation]").map((el) => `${el.getAttribute("data-archimate-relation")}|${el.getAttribute("stroke-dasharray") ?? "solid"}`).sort();
  const kickers = q('[data-archimate-role="kicker"]').map((el) => el.textContent).sort();
  const titles = q('[data-archimate-role="title"]').map((el) => el.textContent).sort();
  return { nodes, icons, heads, shafts, kickers, titles };
}

const live: ReturnType<typeof mount>[] = [];
afterEach(() => {
  for (const instance of live.splice(0)) void unmount(instance);
  document.body.replaceChildren();
});

describe.each(IDS)("archimate@2 %s: live DOM and static SVG", (id) => {
  it("draw the same node shapes, icons, edge heads and texts", async () => {
    const { title, scene } = load(id);
    const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: DEFAULT_SCENE_TARGET_WIDTH };
    const staticSvg = drawDossierDiagram(id, title, layout, []).svg;
    const staticDom = document.createElement("div");
    staticDom.innerHTML = staticSvg;

    const target = document.body.appendChild(document.createElement("div"));
    const { containers: _containers, legendTitle: _legendTitle, flows, ...props } = layout;
    live.push(mount(DiagramSceneFigure, {
      target,
      props: { ...props, ...(flows === undefined ? {} : { flows }), label: title },
      intro: false,
    }));
    await tick();

    const expected = notationOf(staticDom);
    const actual = notationOf(target);
    expect(expected.nodes.length).toBeGreaterThan(0);
    if (id !== "organization") expect(expected.heads.length).toBeGreaterThan(0); // organization draws no relation, only nesting
    expect(actual.nodes).toEqual(expected.nodes);
    expect(actual.icons).toEqual(expected.icons);
    expect(actual.heads).toEqual(expected.heads);
    expect(actual.shafts).toEqual(expected.shafts);
    expect(actual.kickers).toEqual(expected.kickers);
    expect(actual.titles).toEqual(expected.titles);
    // the live reader no longer paints the generic card with its icon for these nodes
    expect(target.querySelector(".st-diagramCard, [data-diagram-icon]")).toBeNull();
  });
});

describe.each(["organization", "cross-layer-relationships"] as const)("archimate@2 %s: the fold hitbox is the painted tab", (id) => {
  it("sizes every live toggle from the tab geometry the shared painter draws", async () => {
    const { title, scene } = load(id);
    const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: DEFAULT_SCENE_TARGET_WIDTH };
    const staticDom = document.createElement("div");
    staticDom.innerHTML = drawDossierDiagram(id, title, layout, []).svg;
    const target = document.body.appendChild(document.createElement("div"));
    const { containers: _containers, legendTitle: _legendTitle, flows, ...props } = layout;
    live.push(mount(DiagramSceneFigure, { target, props: { ...props, ...(flows === undefined ? {} : { flows }), label: title }, intro: false }));
    await tick();
    const painted = [...staticDom.querySelectorAll("[data-archimate-tab]")].map((el) => el.getAttribute("data-archimate-tab")!).sort();
    const toggles = [...target.querySelectorAll<HTMLElement>(".st-diagramArchimate-toggle")]
      .map((el) => `${parseFloat(el.style.width)}x${parseFloat(el.style.height)}`).sort();
    expect(painted.length).toBeGreaterThan(0);
    expect(toggles).toEqual(painted);
    // not the old fixed 54 x 54 square: a tab follows its label
    expect(painted.some((tab) => tab !== "54x54")).toBe(true);
  });
});
