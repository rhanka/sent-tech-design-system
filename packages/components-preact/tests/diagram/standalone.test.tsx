/**
 * Standalone `DiagramCard` and `DiagramZone` parity: the same props mounted
 * on the Svelte and Preact components outside a figure must paint the same
 * header (ArchiMate standard mark included) and the same overflowing-title
 * truncation. The Svelte components drop `titlePriority` and `preferAtomic`
 * before the shared layout, so a host setting both must see the Svelte
 * truncation, never the title-priority cascade.
 */
import { render as mountPreact } from "preact";
import { act } from "preact/test-utils";
import { flushSync, mount as mountSvelte, unmount } from "svelte";
import { getArchimateGlyph } from "@sentropic/diagram-canvas/diagram-icons";
import { afterEach, describe, expect, it } from "vitest";
import SvelteCard from "../../../components-svelte/src/lib/DiagramCard.svelte";
import SvelteZone from "../../../components-svelte/src/lib/DiagramZone.svelte";
import { DiagramCard } from "../../src/DiagramCard.js";
import { DiagramZone } from "../../src/DiagramZone.js";

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function host() {
  const target = document.createElement("div");
  document.body.append(target);
  cleanups.push(() => target.remove());
  return target;
}

function svelte(component: never, props: Record<string, unknown>) {
  const target = host();
  const app = mountSvelte(component, { target, props: props as never });
  cleanups.push(() => void unmount(app));
  flushSync();
  return target;
}

function preact(node: never) {
  const target = host();
  act(() => mountPreact(node, target));
  cleanups.push(() => mountPreact(null, target));
  return target;
}

/** A style attribute as sorted declarations (same normalisation as `parity.test.tsx`). */
const declarations = (element: Element) =>
  (element.getAttribute("style") ?? "").split(";").map((part) => part.trim().replace(/\s*:\s*/, ":")).filter(Boolean).flatMap(sides).sort();
function sides(declaration: string): string[] {
  const colours = declaration.startsWith("border-color:") ? declaration.slice("border-color:".length).split(/\s+(?=var\()/) : [];
  return colours.length === 4 ? ["top", "right", "bottom", "left"].map((side, index) => `border-${side}-color:${colours[index]}`) : [declaration];
}
const cleanClass = (element: Element) => (element.getAttribute("class") ?? "").replace(/ ?s(velte)?-\w+/g, "");
const attrsOf = (element: Element, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, element.getAttribute(name)]));

const LINE_SELECTOR = ".st-diagramCard-kicker, .st-diagramCard-title, .st-diagramCard-line, .st-diagramCard-detail, .st-diagramCard-footerLine, .st-diagramZone-subtitle, .st-diagramZone-description, .st-diagramZone-footerLine";
const PATH_ATTRS = ["d", "fill", "stroke", "stroke-width", "stroke-linejoin", "stroke-linecap"] as const;

/** Everything painted by a standalone card or zone, except generated ids. */
function painted(target: HTMLElement) {
  return {
    lines: [...target.querySelectorAll(LINE_SELECTOR)].map((line) => [cleanClass(line), line.textContent, declarations(line)]),
    overflow: [...target.querySelectorAll("[data-card-overflow], [data-zone-overflow]")].map((node) =>
      attrsOf(node, ["data-card-overflow", "data-zone-overflow"])),
    styles: [...target.querySelectorAll("[style]")].map((element) => [cleanClass(element), declarations(element)]),
    icons: [...target.querySelectorAll("svg[data-diagram-icon]")].map((icon) => ({
      ...attrsOf(icon, ["data-diagram-icon", "viewBox", "width", "height"]),
      paths: [...icon.querySelectorAll("path")].map((path) => attrsOf(path, PATH_ATTRS)),
      texts: [...icon.querySelectorAll("text")].map((text) => [text.textContent, attrsOf(text, ["x", "y", "fill", "font-size", "font-weight"])]),
    })),
  };
}

const archimateCard = {
  entityId: "entity:planner",
  kicker: "APPLICATION",
  title: "Planner",
  body: ["Scheduling component"],
  icon: "archimate-application-component",
  iconGlyph: { face: getArchimateGlyph("archimate-application-component")!.face },
};

describe("standalone DiagramCard", () => {
  it("paints only the ArchiMate standard mark, like Svelte", () => {
    const expected = painted(svelte(SvelteCard as never, archimateCard));
    expect(expected.icons[0]?.paths.map((path) => path.d)).not.toContain("M8 53L32 44L56 53L32 62Z");
    const actual = painted(preact(<DiagramCard {...archimateCard} /> as never));
    expect(actual).toEqual(expected);
  });

  it("truncates an overflowing title even when titlePriority and preferAtomic are set, like Svelte", () => {
    const props = {
      entityId: "entity:direct",
      kicker: "COMPOSANT",
      title: "Dépôt de démonstration",
      body: ["Rôle court"],
      footer: "source",
      titlePriority: true,
      preferAtomic: true,
    };
    const expected = painted(svelte(SvelteCard as never, props));
    expect(expected.overflow[0]?.["data-card-overflow"]).toBe("title");
    expect(painted(preact(<DiagramCard {...props} /> as never))).toEqual(expected);
  });
});

describe("standalone DiagramZone", () => {
  const groupingGlyph = getArchimateGlyph("archimate-grouping")!.face;

  it("paints only the ArchiMate grouping mark in the expanded header, like Svelte", () => {
    const props = {
      entityId: "entity:grouping",
      kicker: "GROUPING",
      title: "Shared services",
      subtitle: "Two members",
      icon: "archimate-grouping",
      iconGlyph: { face: groupingGlyph },
      collapsed: false,
      x: 0,
      y: 0,
      width: 600,
      height: 320,
    };
    const expected = painted(svelte(SvelteZone as never, props));
    expect(expected.icons[0]?.paths.map((path) => path.d)).not.toContain("M8 53L32 44L56 53L32 62Z");
    expect(painted(preact(<DiagramZone {...props} /> as never))).toEqual(expected);
  });

  it("paints the ArchiMate standard mark of a collapsed zone, like Svelte", () => {
    const props = {
      ...archimateCard,
      subtitle: "Scheduling component",
      collapsed: true,
      x: 0,
      y: 0,
    };
    const { body: _body, ...zoneProps } = props;
    const expected = painted(svelte(SvelteZone as never, zoneProps));
    expect(painted(preact(<DiagramZone {...zoneProps} /> as never))).toEqual(expected);
  });
});
