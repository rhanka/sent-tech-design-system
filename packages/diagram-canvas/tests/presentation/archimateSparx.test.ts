import {
  ARCHIMATE2_PROFILE_ID,
  ARCHIMATE_CATALOGUE,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  text,
  type Entity,
  type Relation,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { ARCHIMATE_CARD, ARCHIMATE_HEADER_ROW, ARCHIMATE_SCENE_METRICS, ARCHIMATE_ZONE_PADDING, withArchimateMetrics } from "../../src/layout/archimateGeometry.js";
import {
  ARCHIMATE_RELATION_STYLES,
  ARCHIMATE_SPARX_GEOMETRY,
  archimateRelationOf,
  renderArchimateEdgeSvg,
  renderArchimateSparxCard,
} from "../../src/presentation/archimate-sparx.js";
import { defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";

const profile = ARCHIMATE2_PROFILE_ID;
const measure = sceneCardMeasure(defaultCardMeasure);
const specimens = ARCHIMATE_CATALOGUE.filter(({ id }) => id !== "junction" && id !== "grouping").map(({ id, name, layer }): Entity => ({
  id: entityRef(id), profile, type: id,
  attributes: { name: text(name.replace(/([a-z])([A-Z])/g, "$1 $2")), ...(layer === "none" ? {} : { layer: enumeration(layer) }) },
}));
const document = {
  ...createDocument({ documentId: documentRef("sparx-notation"), profileRefs: [profile] }),
  entities: Object.fromEntries(specimens.map((entity) => [entity.id, entity])),
};
const card = (entity: Entity, extra: Partial<Parameters<typeof renderArchimateSparxCard>[0]> = {}) =>
  renderArchimateSparxCard({
    document, entity: entity.id, text: { title: "Name", kicker: "Type label", ...(extra.text ?? {}) },
    width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height, measure, ...extra,
  });
const attr = (svg: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(svg)?.[1];

describe("archimate@2 Sparx-faithful sizing constants", () => {
  it("fixes one 16:9 card, a 44 header row, a 72 gap and a 72/24/24/24 zone padding", () => {
    expect(ARCHIMATE_CARD).toEqual({ width: 260, height: 146.25 });
    expect(ARCHIMATE_CARD.width / ARCHIMATE_CARD.height).toBeCloseTo(16 / 9, 4);
    expect(ARCHIMATE_HEADER_ROW).toBe(44);
    expect(ARCHIMATE_ZONE_PADDING).toEqual({ top: 72, right: 24, bottom: 24, left: 24 });
    expect(ARCHIMATE_SCENE_METRICS).toMatchObject({ rowGapInline: 72, rowGapBlock: 72, zoneGutter: 72, containerPadding: 24 });
  });

  it("applies the metrics to archimate@2 documents only, under any host override", () => {
    expect(withArchimateMetrics({ profileRefs: ["generic@2"] }, undefined)).toBeUndefined();
    expect(withArchimateMetrics({ profileRefs: ["archimate@2"] }, { rowGapInline: 100 })).toMatchObject({ rowGapInline: 100, rowGapBlock: 72 });
  });
});

describe("archimate@2 element card", () => {
  it.each(specimens.map((entity) => [entity.type, entity] as const))("%s: one 260 x 146.25 card with its corner icon in the header row", (_type, entity) => {
    const svg = card(entity);
    expect(attr(svg, "data-archimate-card")).toBe("260x146.25");
    expect(attr(svg, "data-archimate-header")).toBe("44");
    const icon = /data-archimate-icon="([^"]+)" data-archimate-icon-x="([\d.]+)" data-archimate-icon-y="([\d.]+)"/.exec(svg);
    expect(icon, "icon").not.toBeNull();
    const [, , x, y] = icon!;
    const shape = attr(svg, "data-archimate-shape");
    const inset = ARCHIMATE_SPARX_GEOMETRY.inset, size = ARCHIMATE_SPARX_GEOMETRY.icon;
    // Right-aligned at the card inset, less the corner the silhouette cuts.
    const cut = shape === "rect-dogear" ? ARCHIMATE_SPARX_GEOMETRY.dogear : shape === "box-3d" ? ARCHIMATE_SPARX_GEOMETRY.bevel : shape === "rect-rounded" && (_type.endsWith("service") || _type.endsWith("event")) ? 4 : 0;
    expect(Number(x) + size + inset + cut).toBeCloseTo(260, 0);
    // Band types carry the icon in the band; every icon sits above the header rule (44) plus the bevel of a 3D box.
    expect(Number(y)).toBeGreaterThanOrEqual(inset);
    expect(Number(y) + size).toBeLessThanOrEqual(ARCHIMATE_HEADER_ROW + (shape === "box-3d" ? ARCHIMATE_SPARX_GEOMETRY.bevel : 0));
    // The type label sits on the icon line, uppercase, centred on the card.
    // (the face of a 3D box ends at the bevel: 244 wide, centre 122)
    expect(svg).toMatch(new RegExp(`data-archimate-role="kicker" x="${shape === "box-3d" ? 122 : 130}"[^>]*>TYPE LABEL<`));
  });

  it("keeps font and icon sizes constant: the ratio to the card height does not depend on the type", () => {
    const sizes = new Set(specimens.map((entity) => {
      const svg = card(entity);
      return [/data-archimate-role="kicker"[^>]*font-size="(\d+)"/.exec(svg)![1], /data-archimate-role="title"[^>]*font-size="(\d+)"/.exec(svg)![1], /scale\(([\d.]+)\)/.exec(svg)![1]].join("/");
    }));
    expect([...sizes]).toEqual(["12/20/1.5"]);
    expect(ARCHIMATE_SPARX_GEOMETRY.kicker.size / ARCHIMATE_CARD.height).toBeCloseTo(0.082, 3);
  });

  it("paints the layer colour of the type", () => {
    const business = specimens.find((entity) => entity.type === "business-actor")!;
    expect(card(business)).toContain("var(--st-component-diagramArchimate-businessFill, #fef3b5)");
    const application = specimens.find((entity) => entity.type === "application-component")!;
    expect(card(application)).toContain("var(--st-component-diagramArchimate-applicationFill, #cfe9fc)");
  });

  it("carries the type label and icon in the band of band-type objects", () => {
    const object = specimens.find((entity) => entity.type === "business-object")!;
    const svg = card(object);
    expect(svg).toContain(`M0 ${ARCHIMATE_HEADER_ROW}H260`);
    expect(attr(svg, "data-archimate-icon-y")).toBe("10");
  });

  it("wraps a long name onto several lines and never shortens it", () => {
    const actor = specimens.find((entity) => entity.type === "business-actor")!;
    const svg = card(actor, { text: { title: "Enregistrement des sinistres de la région nord", kicker: "Acteur métier" } });
    const lines = [...svg.matchAll(/data-archimate-role="title"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe("Enregistrement des sinistres de la région nord");
  });
});

describe("archimate@2 relations", () => {
  const relation = (type: string, attributes: Relation["attributes"] = {}): Relation => ({
    id: `relation:${type}` as Relation["id"], profile, type, endpoints: [], attributes,
  });
  const points = [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 200, y: 100 }];
  const heads = (svg: string) => [...svg.matchAll(/data-archimate-head="([^"]+)" data-archimate-head-end="([^"]+)"/g)].map((m) => `${m[2]}:${m[1]}`);

  it.each([
    ["composition", {}, ["source:diamond-filled"], undefined],
    ["aggregation", {}, ["source:diamond-hollow"], undefined],
    ["assignment", {}, ["source:dot", "target:arrow"], undefined],
    ["realization", {}, ["target:triangle"], "7 5"],
    ["serving", {}, ["target:open"], undefined],
    ["access", { accessMode: enumeration("write") }, ["target:open-sm"], "2 4"],
    ["access", { accessMode: enumeration("read") }, ["source:open-sm"], "2 4"],
    ["access", { accessMode: enumeration("read-write") }, ["source:open-sm", "target:open-sm"], "2 4"],
    ["influence", {}, ["target:open"], "7 5"],
    ["triggering", {}, ["target:arrow"], undefined],
    ["flow", {}, ["target:arrow"], "7 5"],
    ["association", {}, [], undefined],
    ["specialization", {}, ["target:triangle"], undefined],
  ] as const)("%s %j draws %j with dash %s", (type, attributes, expected, dash) => {
    const spec = archimateRelationOf(relation(type, attributes as Relation["attributes"]))!;
    const svg = renderArchimateEdgeSvg({ occurrence: "occurrence:r.x", points, spec });
    expect(heads(svg)).toEqual(expected);
    expect(attr(svg, "stroke-dasharray")).toBe(dash);
    expect(svg).toContain('stroke-width="2"');
    expect(svg).toContain(`data-archimate-relation="${type}"`);
  });

  it("covers every ArchiMate relationship the profile draws", () => {
    expect(Object.keys(ARCHIMATE_RELATION_STYLES).sort()).toEqual([
      "access", "aggregation", "assignment", "association", "composition", "flow", "influence", "realization", "serving", "specialization", "triggering",
    ]);
    expect(archimateRelationOf(relation("groupingContainment"))).toBeUndefined();
  });

  it("paints a shared head once: only the carrier draws it", () => {
    const spec = archimateRelationOf(relation("composition"))!;
    const carrier = renderArchimateEdgeSvg({ occurrence: "a", points, spec, drawSourceHead: true });
    const member = renderArchimateEdgeSvg({ occurrence: "b", points, spec, drawSourceHead: false });
    expect(heads(carrier)).toEqual(["source:diamond-filled"]);
    expect(heads(member)).toEqual([]);
    // The shaft of a member starts on the hub: nothing is cut back where no head is drawn.
    expect(member).toContain("d=\"M0 0");
  });
});
