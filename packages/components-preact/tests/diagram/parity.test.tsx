/**
 * The Preact figure paints the geometry of the Svelte one: both components are
 * mounted on the same scene and compared attribute by attribute, open, folded,
 * and after a fold made by the reader.
 */
import { render as mountPreact } from "preact";
import { act } from "preact/test-utils";
import { flushSync, mount as mountSvelte, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import SvelteFigure from "../../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import { DiagramSceneFigure } from "../../src/DiagramSceneFigure.js";
import { scenes } from "./scenes.js";
import { atlasTitles, expectAtlasTitles } from "../../../diagram-canvas/tests/host-support/atlasTitles.js";

it.each(["fr", "en"] as const)("%s Preact keeps the Atlas title size", locale => {
  const props = atlasTitles(locale);
  expectAtlasTitles(preact({ ...props, defaultFolds: [] }).target, props);
});

vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} }));

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function host() {
  const target = document.createElement("div");
  document.body.append(target);
  cleanups.push(() => target.remove());
  return target;
}

type Props = (typeof scenes)[string];
function svelte(props: Props) {
  const target = host();
  const app = mountSvelte(SvelteFigure as never, { target, props: props as never });
  cleanups.push(() => void unmount(app));
  flushSync();
  return { target, click: (element: HTMLElement) => flushSync(() => element.click()) };
}
function preact(props: Props) {
  const target = host();
  act(() => mountPreact(<DiagramSceneFigure {...props} />, target));
  cleanups.push(() => mountPreact(null, target));
  return { target, click: (element: HTMLElement) => act(() => element.click()) as unknown as void };
}

/** Without white space: the compilers place it differently between blocks, where it is not painted. */
const text = (element: Element) => element.textContent?.replace(/\s+/g, "");
/** A style attribute as sorted declarations: the two frameworks write them in another order. */
const declarations = (element: Element) =>
  (element.getAttribute("style") ?? "").split(";").map((part) => part.trim().replace(/\s*:\s*/, ":")).filter(Boolean).flatMap(sides).sort();
/** The port writes one border colour per side where Svelte writes the shorthand. */
function sides(declaration: string): string[] {
  const colours = declaration.startsWith("border-color:") ? declaration.slice("border-color:".length).split(/\s+(?=var\()/) : [];
  return colours.length === 4 ? ["top", "right", "bottom", "left"].map((side, index) => `border-${side}-color:${colours[index]}`) : [declaration];
}
const attributes = (element: Element, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, element.getAttribute(name)]));

/** Every painted position: boxes, their inner lines, routes, heads, markers, labels, camera. */
function geometry(target: HTMLElement) {
  const all = (selector: string) => [...target.querySelectorAll(selector)];
  const figure = target.querySelector("figure")!;
  return {
    figure: attributes(figure, ["data-zoom", "data-zoom-readout", "data-layout-target", "data-scene-refused"]),
    camera: all(".st-diagramSceneFigure-viewport, .st-diagramSceneFigure-extent, .st-diagramSceneFigure-world").map(declarations),
    boxes: all("[data-scene-occurrence]").map((node) => ({
      ...attributes(node, ["data-scene-occurrence", "data-scene-kind"]),
      style: declarations(node),
      inner: [...node.querySelectorAll("[style]")].map((element) => [element.getAttribute("class")?.replace(/ ?s(velte)?-\w+/g, ""), declarations(element)]),
      text: text(node),
      svg: [...node.querySelectorAll(".st-diagramArchimate-svg svg")].map((svg) => [svg.getAttribute("viewBox"), svg.innerHTML.replace(/<!--.*?-->/g, "")]),
    })),
    connectors: all("[data-scene-connectors] :is(path, polyline, line, rect, circle, text)").map((shape) =>
      attributes(shape, ["d", "points", "x", "y", "cx", "cy", "transform", "fill", "stroke-dasharray", "data-scene-edge", "data-head-for", "data-edge-tip", "data-edge-pullback", "data-scene-leader"])),
    cutouts: all("[data-scene-cutout]").map((cutout) => attributes(cutout, ["x", "y", "width", "height"])),
    labels: all("[data-scene-label]").map((label) => ({ id: label.getAttribute("data-scene-label"), style: declarations(label), text: text(label) })),
    legends: all("[data-scene-legend]").map((legend) => [declarations(legend), text(legend)]),
    toggles: all("button[aria-expanded]").map((toggle) => [toggle.getAttribute("aria-label"), toggle.getAttribute("aria-expanded"), declarations(toggle)]),
  };
}

describe.each(Object.keys(scenes))("%s", { timeout: 60_000 }, (name) => {
  const { defaultFolds, ...scene } = scenes[name];

  it.each([["open", []], ["folded", defaultFolds]] as const)("%s: same geometry as Svelte", (_, collapsed) => {
    const props = { ...scene, defaultFolds: collapsed } as Props;
    const expected = geometry(svelte(props).target);
    expect(expected.boxes.length).toBeGreaterThan(0);
    expect(expected.figure["data-scene-refused"]).toBeNull();
    expect(geometry(preact(props).target)).toEqual(expected);
  });

  it.runIf(defaultFolds.length > 0)("same geometry after the reader unfolds a container", () => {
    const props = { ...scene, defaultFolds } as Props;
    const [left, right] = [svelte(props), preact(props)];
    for (const { target, click } of [left, right]) click(target.querySelector<HTMLElement>("button[aria-expanded=false]")!);
    expect(geometry(right.target)).toEqual(geometry(left.target));
  });
});
