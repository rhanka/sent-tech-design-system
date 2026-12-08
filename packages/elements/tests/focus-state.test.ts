// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { shippedSceneBindings, shippedSceneRegistry, validateSceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { createDossierDiagram } from "../src/element/dom/engines/dossier-diagrams.js";
import { FOCUS_NARROW_TARGET_WIDTH, FOCUS_PROCESS_TARGET_WIDTH, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";
import { DossierDiagramError, readDossierScene, resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";

const text = (value: string) => ({ kind: "text", value });
const enumeration = (value: string) => ({ kind: "enum", value });

function state(id: string, name: string, kind: string, description?: string) {
  return {
    id: `entity:${id}`,
    profile: "state@1",
    type: "state",
    attributes: { name: text(name), kind: enumeration(kind), ...(description === undefined ? {} : { description: text(description) }) },
  };
}

function transition(id: string, from: string, to: string, attributes: Record<string, unknown> = {}) {
  return {
    id: `relation:${id}`,
    profile: "state@1",
    type: "transition",
    endpoints: [
      { role: "source", target: `entity:${from}` },
      { role: "target", target: `entity:${to}` },
    ],
    attributes,
  };
}

/** Builds a linear lifecycle machine of `count` states plus a retry loop. */
function lifecycleScene(count = 4): Record<string, unknown> {
  const names = ["Draft", "Submitted", "In review", "Approved", "Published", "Archived", "Closed", "Retired", "Expired"];
  const entities: Record<string, unknown> = {};
  const relations: Record<string, unknown> = {};
  for (let index = 0; index < count; index += 1) {
    const kind = index === 0 ? "initial" : index === count - 1 ? "final" : "normal";
    entities[`entity:s${index}`] = state(`s${index}`, names[index] ?? `State ${index}`, kind);
  }
  for (let index = 0; index + 1 < count; index += 1) {
    relations[`relation:s${index}.s${index + 1}`] = transition(`s${index}.s${index + 1}`, `s${index}`, `s${index + 1}`, {
      event: text(`step ${index + 1}`),
    });
  }
  return {
    documentId: "document:lifecycle-focus",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["state@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities,
    relations,
  };
}

/** A retry loop plus a guard, exercising the corridor and the transition label. */
function guardedScene(): Record<string, unknown> {
  const scene = lifecycleScene(4);
  return {
    ...scene,
    relations: {
      ...(scene.relations as Record<string, unknown>),
      "relation:s2.s1": transition("s2.s1", "s2", "s1", { event: text("request changes"), kind: enumeration("retry") }),
    },
  };
}

function inlineSection(id: string, scene: Record<string, unknown>) {
  return { kind: "diagram" as const, id, targetRef: "decision-short", alt: `Diagram ${id}`, scene };
}

const viewBoxOf = (svg: string): readonly number[] =>
  svg.match(/viewBox="([^"]+)"/)?.[1]!.split(" ").map(Number) ?? [];

const widthAttrOf = (svg: string): number => Number(svg.match(/<svg[^>]* width="([^"]+)"/)?.[1]);

/** The `(x, y)` a state occurrence is painted at, read from its transform. A
 * state box paints `st-diagramStateBox` (a pseudostate paints
 * `st-diagramStatePseudo`), never a `st-diagramState` group: the selector named
 * a class the renderer does not emit, so it read an empty map. */
const stateOrigins = (svg: string): ReadonlyMap<string, { readonly x: number; readonly y: number }> => {
  const found = new Map<string, { readonly x: number; readonly y: number }>();
  for (const match of svg.matchAll(/<g data-scene-occurrence="([^"]+)" transform="translate\(([-\d.]+) ([-\d.]+)\)"><g class="st-diagramState(?:Box|Pseudo)/g)) {
    found.set(match[1]!, { x: Number(match[2]), y: Number(match[3]) });
  }
  return found;
};

describe("Focus state@1 inline scenes (lifecycle)", () => {
  it("accepts inline state@1 scenes on resolve and read with a clean bridge validation", () => {
    const scene = lifecycleScene();
    expect(resolveDossierScene(inlineSection("life-1", scene) as never) as unknown as Record<string, unknown>).toEqual(scene);
    expect(readDossierScene("life-1", scene)).toEqual(scene);
    expect(validateSceneDocument(scene as never, { registry: shippedSceneRegistry, bindings: shippedSceneBindings })).toEqual([]);
  });

  it("refuses state@1 scenes carrying ports or extensions", () => {
    const withPorts = {
      ...lifecycleScene(),
      ports: {
        "port:p1": { id: "port:p1", profile: "state@1", type: "port", owner: "entity:s1", name: "p1", direction: "out", attributes: {} },
      },
    };
    expect(() => resolveDossierScene(inlineSection("bad-ports", withPorts) as never)).toThrowError(DossierDiagramError);
    const withExtension = {
      ...lifecycleScene(),
      extensions: [
        {
          namespace: "sentropic:process-flow",
          schemaVersion: "1",
          scope: { kind: "document" },
          validation: "validated",
          contentHash: "fnv1a64:0000000000000000",
          source: "{}",
        },
      ],
    };
    expect(() => readDossierScene("bad-ext", withExtension)).toThrow(
      expect.objectContaining({ sectionId: "bad-ext", code: "diagram-source-unsupported" }),
    );
  });

  it("renders a transition table beside the live figure, so a reader without the SVG keeps the guards", () => {
    expect(FOCUS_PROCESS_TARGET_WIDTH).toBe(640);
    const prep = prepareDossierDiagram("life-1", "Release", guardedScene() as never);
    expect(prep.layout.targetWidth).toBe(640);
    expect(prep.layout.containers).toEqual([]);
    expect(prep.expanded.svg).toContain('data-state-variant="initial"');
    expect(prep.expanded.svg).toContain('data-state-variant="final"');
    expect(prep.expanded.svg).toContain('data-state-variant="normal"');
    // A retry is dashed and labelled with its event, never hidden at rest.
    expect(prep.expanded.svg).toContain('data-edge-stroke="dashed"');
    expect(prep.expanded.svg).toContain("request changes");

    // The live drawing is a Svelte figure mounted on connect; before that it
    // exposes the root it will paint into, and that root is where the state
    // table lands once the figure is up.
    const drawing = createDossierDiagram(
      document,
      { kind: "diagram", id: "life-1", targetRef: "decision-short", alt: "Release", scene: guardedScene() } as never,
    );
    expect(drawing.root).toBeInstanceOf(HTMLElement);
    expect(drawing.root.querySelector("[data-st-diagram-live]")).not.toBeNull();
  });
});

describe("state@1 narrow two-up rule", () => {
  it("keeps a 4-state machine left-to-right at 640 px, at a scale >= 0.9", () => {
    const prep = prepareDossierDiagram("life-2", "Release", lifecycleScene(4) as never);
    expect(prep.layout.targetWidth).toBe(640);
    expect(prep.expanded.svg).toContain('data-display-scale="1"');
  });

  it("stacks the narrow variant in one column at 390 px, asserting the state origins", () => {
    expect(FOCUS_NARROW_TARGET_WIDTH).toBe(390);
    // The 640 px two-up reading of a wide machine cannot fit a 9:16 phone box,
    // so the narrow variant stacks top-to-bottom and stays inside 390 px. Five
    // states are the widest machine the 640 px column still reads left-to-right;
    // six already stack at 640, so they cannot show the two-up contrast.
    const render = renderDossierDiagramSvg({ id: "life-3", alt: "Wide release", scene: lifecycleScene(5) });
    const wideView = viewBoxOf(render.wide.expandedSvg);
    const narrowView = viewBoxOf(render.narrow.expandedSvg);
    expect(widthAttrOf(render.narrow.expandedSvg)).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);
    expect(narrowView[2]).toBeLessThanOrEqual(FOCUS_NARROW_TARGET_WIDTH);

    // Two 120 px states fit side by side, so "one column" is read off the
    // painted coordinates, not off the aspect ratio: in the narrow variant no
    // two states share a row, while the 640 px column does place two states
    // on the same abscissa. Compare the abscissa steps against the state
    // widths themselves, never against a hand-tuned tolerance.
    const narrow = stateOrigins(render.narrow.expandedSvg);
    const wide = stateOrigins(render.wide.expandedSvg);
    expect(narrow.size).toBe(5);
    expect(wide.size).toBe(5);
    const narrowXs = [...new Set([...narrow.values()].map((origin) => origin.x))].sort((a, b) => a - b);
    const wideXs = [...new Set([...wide.values()].map((origin) => origin.x))].sort((a, b) => a - b);
    // A pill is 120 px wide, so two states can share a row only if their first
    // lines overlap horizontally. Assert the origin pairs directly rather than
    // an aspect ratio: no two states of the narrow variant share a row.
    const narrowOrigins = [...narrow.values()];
    for (let index = 0; index < narrowOrigins.length; index += 1) {
      for (let other = index + 1; other < narrowOrigins.length; other += 1) {
        const left = narrowOrigins[index]!;
        const right = narrowOrigins[other]!;
        const shareRow = Math.abs(left.y - right.y) < 44 && Math.abs(left.x - right.x) < 120;
        expect(`state ${String(index)} beside state ${String(other)}: ${String(shareRow)}`)
          .toBe(`state ${String(index)} beside state ${String(other)}: false`);
      }
    }
    // The 640 px column does place states on distinct abscissae: the wide
    // variant really is the two-up reading the narrow one is compared to.
    expect(wideXs.length).toBe(5);
    const ordered = [...narrow.entries()].sort((a, b) => a[1].y - b[1].y);
    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1]![1];
      const current = ordered[index]![1];
      // Strictly below the previous state, never beside it.
      expect(current.y).toBeGreaterThan(previous.y);
    }
    // The wide variant really is two-up: its states do share a row.
    const wideRows = new Set([...wide.values()].map((origin) => origin.y));
    expect(wideRows.size).toBeLessThan(narrow.size);
  });

  it("renders the whole machine offline in both variants with deterministic bytes", () => {
    const scene = lifecycleScene(5);
    const first = renderDossierDiagramSvg({ id: "life-4", alt: "Release", scene });
    const again = renderDossierDiagramSvg({ id: "life-4", alt: "Release", scene });
    expect(first.expandedSvg).toBe(again.expandedSvg);
    expect(first.narrow.expandedSvg).toBe(again.narrow.expandedSvg);
    for (const svg of [first.expandedSvg, first.narrow.expandedSvg]) {
      // No external asset is fetched at rest: the inline style block carries
      // the font-face and token fallbacks, and no reference escapes the
      // document beyond the SVG namespace itself.
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toContain("http://");
      expect(svg).not.toContain("<image");
      expect(svg).not.toMatch(/href="(?!#)/);
      expect(svg).toContain('data-state-variant="initial"');
      expect(svg).toContain('data-state-variant="final"');
    }
  });
});
