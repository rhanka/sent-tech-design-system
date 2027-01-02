import { describe, expect, it } from "vitest";
import {
  createPlacement, createState, enumeration, occurrenceRef, pinOccurrence, validateState,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { createLayoutCache } from "../../src/index.js";
import { convertR7Scene, type R7Scene } from "../../src/r7Scene.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene, shippedSceneBindings as bindings, shippedSceneRegistry as registry,
} from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const source: R7Scene = {
  schema: "r7-scene/1", id: "delivery",
  zones: [{ id: "z", x: -30.5, y: 28, w: 600, h: 490, title: "Delivery", kicker: "Service", subtitle: "Transfer files" }],
  cards: [
    { id: "a", zone: "z", x: 32, y: 221, title: "Store", body: ["First line", "Second line"] },
    { id: "b", x: 770, y: 226, title: "Blocker" },
    { id: "c", x: 1440, y: 220, title: "Archive" },
  ],
  links: [{ id: "ac", from: ["a", "r"], to: ["c", "l"], label: "sends" }],
};
const input = (scene = source) => ({
  ...convertR7Scene(scene), registry, bindings, measureLines: cardLineMeasurer(), collapsed: [],
  targetWidth: 1440, legend: "none" as const,
});
const z = occurrenceRef("e.z");
const b = occurrenceRef("e.b");

describe("authored geometry", () => {
  it.each([1440, 390])("keeps expanded rectangles and routes, then restores them at %i", targetWidth => {
    const scene = { ...input(), targetWidth };
    expect(validateState(createState(scene.document, [scene.view]), { registry, bindings })).toEqual([]);
    expect(scene.document.profileRefs).toEqual(["generic@2"]);
    expect(scene.presentation.entities["occurrence:e.a"]!.text.body).toBe("First line\nSecond line");
    const initial = JSON.stringify(scene.view);
    const open = renderSceneSvg(scene);
    for (const node of open.scene.nodes) expect(node.rect).toEqual(scene.view.entityOccurrences[node.occurrence]!.geometry);
    expect(open.scene.nodes).toHaveLength(4);
    const folded = renderSceneSvg({ ...scene, collapsed: [z] });
    expect(folded.scene.nodes.map(n => n.occurrence)).not.toContain("occurrence:e.a");
    expect(folded.result.view.entityOccurrences[z]!.geometry).toEqual({ x: -30.5, y: 28, width: 460, height: 200 });
    expect(folded.svg).toContain('class="st-diagramZoneSvg" width="460" height="200"');
    expect(folded.result.view.entityOccurrences[b]!.geometry).toEqual(scene.view.entityOccurrences[b]!.geometry);
    expect(folded.scene.edges[0]!.points[0]!.x).toBe(429.5);
    expect(renderSceneSvg(scene).svg).toBe(open.svg);
    expect(JSON.stringify(scene.view)).toBe(initial);
    expect(open.result.orientations).toEqual({});
  });

  it("keeps proposed borders in the renderer while saving valid retained and projected views", () => {
    const scene = input({ ...source, cards: source.cards.map(card => ({ ...card, proposed: true })) });
    const { result, svg } = renderSceneSvg(scene);
    expect(svg).toContain('data-proposed="true"');
    for (const view of [scene.view, result.view]) {
      expect(validateState(createState(scene.document, [view]), { registry, bindings })).toEqual([]);
    }
  });

  it("requires a retained drawing, validates rectangles and leaves automatic placement as the default", () => {
    const { view, authoredGeometry, ...rest } = input();
    expect(layoutScene({ ...rest, authoredGeometry }).status).toBe("refused");
    const invalid = { ...view, entityOccurrences: { ...view.entityOccurrences,
      [b]: { ...view.entityOccurrences[b]!, geometry: { ...view.entityOccurrences[b]!.geometry, width: 0 } },
    } };
    expect(layoutScene({ ...rest, view: invalid, authoredGeometry }).status).toBe("refused");
    const auto = renderSceneSvg({ ...rest, view });
    expect(auto.result.view.entityOccurrences[z]!.geometry).not.toEqual(view.entityOccurrences[z]!.geometry);
  });

  it("maps nested kit ids and refuses dangling and cyclic references", () => {
    const parent = { id: "zone:main", title: "Outer", x: -52, y: -200, w: 710, h: 780 };
    const nested = input({ ...source, zones: [parent, { ...source.zones[0]!, zone: parent.id }] });
    expect(validateState(createState(nested.document, [nested.view]), { registry, bindings })).toEqual([]);
    const outer = Object.values(nested.view.entityOccurrences).find(o => !o.group && o.geometry.x === -52)!;
    const folded = renderSceneSvg({ ...nested, collapsed: [outer.id] });
    expect(folded.scene.nodes.map(n => n.occurrence)).not.toContain(z);
    expect(folded.scene.edges[0]!.points[0]!.x).toBe(408);
    expect(() => input({ ...source, zones: [{ ...parent, zone: parent.id }] })).toThrow(/parent/);
    expect(() => input({ ...source, links: [{ id: "x", from: "missing", to: "c" }] })).toThrow(/endpoint/);
  });

  it("rejects unsupported link styles from untyped scenes", () => {
    for (const style of ["solid", "", null, 1]) {
      const link = { ...source.links[0]!, style } as R7Scene["links"][number];
      expect(() => convertR7Scene({ ...source, links: [link] })).toThrow(/unsupported style on ac/);
    }
  });

  it("rejects blank and non-string ids for scenes, boxes and links", () => {
    for (const id of [" \t\n", 42] as string[]) {
      expect(() => convertR7Scene({ ...source, id })).toThrow(/missing id/);
      expect(() => convertR7Scene({ ...source, zones: [{ ...source.zones[0]!, id }] })).toThrow(/missing id/);
      expect(() => convertR7Scene({ ...source, cards: [{ ...source.cards[0]!, id }] })).toThrow(/missing id/);
      expect(() => convertR7Scene({ ...source, links: [{ ...source.links[0]!, id }] })).toThrow(/missing id/);
    }
  });

  it("avoids the middle card and paints 16-unit bends, 3.5 strokes and a pill", () => {
    const { svg, scene } = renderSceneSvg(input());
    const points = scene.edges[0]!.points;
    expect(points.length).toBeGreaterThan(2);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, c = points[i]!;
      expect(a.x === c.x || a.y === c.y).toBe(true);
      expect(Math.max(a.x, c.x) <= 770 || Math.min(a.x, c.x) >= 1230 ||
        Math.max(a.y, c.y) <= 226 || Math.min(a.y, c.y) >= 426).toBe(true);
    }
    expect(svg).toMatch(/data-connector-mode="r7"[^>]*stroke-width="3.5"/);
    expect(svg).toContain("L739 321 Q755 321 755 305");
    expect(scene.labels[0]!.pill).toMatchObject({ width: 3.5 });
    expect(svg).toMatch(/data-scene-label="occurrence:r.ac"[^>]*><rect [^>]*rx="[^"]+"/);
  });

  it("uses independent rectangles and endpoint docks for repeated occurrences", () => {
    const scene = input();
    const a = occurrenceRef("e.a");
    const copy = occurrenceRef("copy");
    const view = { ...scene.view, entityOccurrences: { ...scene.view.entityOccurrences,
      [copy]: { id: copy, entity: scene.view.entityOccurrences[a]!.entity, geometry: { x: 60, y: 750, width: 510, height: 230 } },
    } };
    const { result, scene: rendered } = renderSceneSvg({ ...scene, view });
    expect(result.view.entityOccurrences[copy]!.geometry).toEqual(view.entityOccurrences[copy]!.geometry);
    expect(rendered.edges[0]!.points[0]!.y).toBe(321);
  });

  it("keeps an ungrouped copy at the root when its other occurrence belongs to a zone", () => {
    const scene = input({ ...source, links: [], cards: [{ ...source.cards[0]!, x: 1150 }], zones: [
      { id: "fold", title: "Fold", x: 0, y: 0, w: 400, h: 480 },
      { ...source.zones[0]!, x: 1100 },
    ] });
    const a = occurrenceRef("e.a");
    const copy = occurrenceRef("copy");
    const view = { ...scene.view, entityOccurrences: { ...scene.view.entityOccurrences,
      [copy]: { id: copy, entity: scene.view.entityOccurrences[a]!.entity, geometry: { x: 445, y: 0, width: 460, height: 200 } },
    } };
    const folded = renderSceneSvg({ ...scene, view, collapsed: [occurrenceRef("e.fold")] });
    expect(folded.result.view.entityOccurrences[copy]!.geometry.x).toBe(460);
    expect(folded.result.view.entityOccurrences[a]!.geometry).toEqual(view.entityOccurrences[a]!.geometry);
  });

  it("honours lock overrides, including cache changes, and refuses foreign placements", () => {
    const scene = { ...input(), cache: createLayoutCache() };
    const placement = createPlacement({ documentId: scene.document.documentId, viewId: scene.view.viewId });
    const lock = pinOccurrence(placement, scene.view, b, 810, 750);
    const sized = pinOccurrence(lock, scene.view, b, 810, 750, { w: 498, h: 205.5 });
    const first = renderSceneSvg({ ...scene, authoredGeometry: lock });
    const second = renderSceneSvg({ ...scene, authoredGeometry: sized });
    expect(first.result.view.entityOccurrences[b]!.geometry).toEqual({ x: 810, y: 750, width: 460, height: 200 });
    expect(second.svg).toContain('width="498" height="205.5" viewBox="0 0 498 205.5"');
    expect(layoutScene({ ...scene, authoredGeometry: { ...sized, viewId: "view:other" } }).status).toBe("refused");
    expect(layoutScene({ ...scene, authoredGeometry: true }).status).toBe("laid-out");
  });

  it("only pushes the overlapping sibling the necessary distance", () => {
    const scene = input({ ...source, zones: [{ ...source.zones[0]!, x: 0, y: 0, w: 400, h: 480 }],
      cards: [{ id: "a", title: "A", x: 20, y: 210, w: 360, zone: "z" },
        { id: "b", title: "B", x: 445, y: 0 }, source.cards[2]!], links: [] });
    const folded = renderSceneSvg({ ...scene, collapsed: [z] });
    expect(folded.result.view.entityOccurrences[b]!.geometry.x).toBe(460);
    expect(folded.result.view.entityOccurrences["occurrence:e.c"]!.geometry.x).toBe(1440);
    expect(renderSceneSvg(scene).result.view.entityOccurrences[b]!.geometry.x).toBe(445);
  });

  it("preserves an existing sibling overlap when a fold moves their parent before they fold", () => {
    const scene = input({ ...source, cards: [], links: [], zones: [
      { id: "a", title: "A", x: 0, y: 0, w: 400, h: 480 },
      { id: "b", title: "B", x: 440, y: 0, w: 1100, h: 600 },
      { id: "c", title: "C", zone: "b", x: 500, y: 100, w: 400, h: 400 },
      { id: "d", title: "D", zone: "b", x: 895, y: 100, w: 400, h: 400 },
    ] });
    const collapsed = [occurrenceRef("e.a"), occurrenceRef("e.c"), occurrenceRef("e.d")];
    const { result } = renderSceneSvg({ ...scene, collapsed });
    // A pushes B by 20. C and D already overlapped by 5 before either folded.
    expect(result.view.entityOccurrences[b]!.geometry.x).toBe(460);
    expect(result.view.entityOccurrences["occurrence:e.c"]!.geometry.x).toBe(520);
    expect(result.view.entityOccurrences["occurrence:e.d"]!.geometry.x).toBe(915);
  });

  it("reserves a shared comb in a clear authored corridor", () => {
    const { result } = renderSceneSvg(input({ ...source, zones: [],
      cards: [{ id: "a", title: "A", x: 0, y: 0 }, { id: "b", title: "B", x: 0, y: 360 }, { id: "c", title: "C", x: 900, y: 180 }],
      links: [{ id: "a", from: "a", to: "c" }, { id: "b", from: "b", to: "c" }] }));
    expect(result.combGroups).toMatchObject([{ kind: "fan-in", members: ["occurrence:r.a", "occurrence:r.b"] }]);
  });

  it("paints optional bridges without changing geometry", () => {
    const scene = input({ ...source, zones: [], cards: [
      { id: "a", title: "A", x: 0, y: 400 }, { id: "b", title: "B", x: 1400, y: 400 },
      { id: "c", title: "C", x: 700, y: 0 }, { id: "d", title: "D", x: 700, y: 800 },
    ], links: [{ id: "ab", from: "a", to: "b" }, { id: "cd", from: "c", to: "d" }] });
    const off = renderSceneSvg(scene);
    const on = renderSceneSvg({ ...scene, linkBridges: "on" });
    expect(on.scene).toEqual(off.scene);
    expect(on.svg).toContain("A8 8 0 0");
  });

  it.each([1440, 390])("retains an ArchiMate grouping by default and repacks only on request at %i", targetWidth => {
    const { authoredGeometry: _flag, ...scene } = input();
    const profile = "archimate@2";
    const document: SemanticDocument = { ...scene.document, profileRefs: [profile],
      entities: Object.fromEntries(Object.entries(scene.document.entities).map(([id, e]) =>
        [id, { ...e, profile, type: e.type === "container" ? "grouping" : "business-actor",
          attributes: e.type === "container" ? e.attributes : { ...e.attributes, layer: enumeration("business") } }])),
      relations: Object.fromEntries(Object.entries(scene.document.relations).map(([id, r]) =>
        [id, { ...r, profile, attributes: {}, type: r.type === "contains" ? "groupingContainment" : "association" }])),
    };
    const a = occurrenceRef("e.a");
    const presentation = { ...scene.presentation, entities: { ...scene.presentation.entities,
      [a]: { ...scene.presentation.entities[a]!, groupingEdge: "left" as const },
    } };
    const props = { ...scene, document, presentation, targetWidth, cache: createLayoutCache(), hints: { keepStageColumns: true } };
    const open = renderSceneSvg(props);
    const folded = renderSceneSvg({ ...props, collapsed: [z] });
    expect(folded.result.view.entityOccurrences[z]!.geometry).toEqual({ x: -30.5, y: 28, width: 260, height: 146.25 });
    for (const node of open.scene.nodes) expect(node.rect).toEqual(scene.view.entityOccurrences[node.occurrence]!.geometry);
    expect(open.svg).toContain('data-collapsed="false" data-fold-button="" transform="translate(560 8)"');
    expect(renderSceneSvg({ ...props, authoredGeometry: false }).result.view.entityOccurrences[z]!.geometry)
      .not.toEqual(scene.view.entityOccurrences[z]!.geometry);
    expect(renderSceneSvg(props).svg).toBe(open.svg);
  });
});
