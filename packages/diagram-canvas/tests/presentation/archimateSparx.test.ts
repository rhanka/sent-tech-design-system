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
  ARCHIMATE_LINE_PATTERNS,
  ARCHIMATE_RELATION_STYLES,
  ARCHIMATE_SPARX_GEOMETRY,
  archimateEdgeDiagnostics,
  archimateRelationOf,
  archimateTextOverflow,
  renderArchimateEdgeSvg,
  renderArchimateHeadLayer,
  renderArchimateShaftLayer,
  renderArchimateShaftSvg,
  renderArchimateShaftsByOccurrence,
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
    expect(withArchimateMetrics(createDocument({ documentId: documentRef("g"), profileRefs: ["generic@2"] }), undefined)).toBeUndefined();
    expect(withArchimateMetrics(document, { rowGapInline: 100 })).toMatchObject({ rowGapInline: 100, rowGapBlock: 72 });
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
  const pathPoints = (svg: string): [number, number][] => {
    const nums = [.../ d="([^"]+)"/.exec(svg)![1]!.matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!]);
    return pts;
  };
  const polygonPoints = (svg: string): [number, number][] =>
    [...svg.matchAll(/<polygon points="([^"]+)"/g)].flatMap((m) => m[1]!.split(" ").map((point) => point.split(",").map(Number) as [number, number]));
  const dist = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it.each([
    ["composition", {}, ["source:diamond-filled"], undefined],
    ["aggregation", {}, ["source:diamond-hollow"], undefined],
    ["assignment", {}, ["source:dot", "target:arrow"], undefined],
    ["realization", {}, ["target:triangle"], "0.1 5"],
    ["serving", {}, ["target:open"], undefined],
    ["access", { accessMode: enumeration("write") }, ["target:open-sm"], "0.1 5"],
    ["access", { accessMode: enumeration("read") }, ["source:open-sm"], "0.1 5"],
    ["access", { accessMode: enumeration("read-write") }, ["source:open-sm", "target:open-sm"], "0.1 5"],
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

  it("draws a directed association with a half arrowhead and an undirected one with none", () => {
    const directed = archimateRelationOf(relation("association", { directed: { kind: "boolean", value: true } as Relation["attributes"][string] }))!;
    expect(directed.style).toEqual({ target: "half" });
    const svg = renderArchimateEdgeSvg({ occurrence: "occurrence:r.d", points, spec: directed });
    expect(heads(svg)).toEqual(["target:half"]);
    // one barb: a two-point polyline from the barb to the tip, not the three points of the open head
    const polyline = /<polyline points="([^"]+)"/.exec(svg)![1]!.split(" ");
    expect(polyline).toHaveLength(2);
    expect(polyline[1]).toBe("200,100");
  });

  it("separates the dotted lines (realization, access) from the dashed ones (influence, flow)", () => {
    const dasharray = (type: string) => attr(renderArchimateShaftSvg({ occurrence: "x", points, spec: archimateRelationOf(relation(type))! }), "stroke-dasharray");
    expect(dasharray("realization")).toBe(ARCHIMATE_LINE_PATTERNS.dotted);
    expect(dasharray("access")).toBe(ARCHIMATE_LINE_PATTERNS.dotted);
    expect(dasharray("influence")).toBe(ARCHIMATE_LINE_PATTERNS.dashed);
    expect(dasharray("flow")).toBe(ARCHIMATE_LINE_PATTERNS.dashed);
    expect(ARCHIMATE_LINE_PATTERNS.dotted).not.toBe(ARCHIMATE_LINE_PATTERNS.dashed);
    for (const type of ["realization", "access"]) expect(renderArchimateShaftSvg({ occurrence: "x", points, spec: archimateRelationOf(relation(type))! })).toContain('stroke-linecap="round"');
    for (const type of ["influence", "flow"]) expect(renderArchimateShaftSvg({ occurrence: "x", points, spec: archimateRelationOf(relation(type))! })).not.toContain("stroke-linecap");
  });

  it("paints the head glyph of every variant: filled, hollow, open, half, dot", () => {
    const glyph = (type: string, attributes: Relation["attributes"] = {}) => renderArchimateHeadLayer([{ occurrence: "x", points, spec: archimateRelationOf(relation(type, attributes))! }]);
    expect(glyph("composition")).toMatch(/<polygon [^>]*fill="var\(--st-component-diagramArchimate|<polygon points="[^"]+" fill="var\(--st-component-diagramScene-linkStroke/);
    expect(glyph("aggregation")).toContain('fill="var(--st-component-diagramScene-labelSurface, #ffffff)"');
    expect(glyph("specialization")).toContain('fill="var(--st-component-diagramScene-labelSurface, #ffffff)"');
    expect(glyph("realization")).toContain('fill="var(--st-component-diagramScene-labelSurface, #ffffff)"');
    expect(glyph("assignment")).toContain("<circle");
    expect(glyph("serving")).toMatch(/<polyline points="[^"]+ [^"]+ [^"]+" fill="none"/);
    expect(glyph("triggering")).toMatch(/<polygon [^>]*fill="var\(--st-component-diagramScene-linkStroke/);
  });

  it("trims every fan member at the shared head and paints the head once, whatever the order", () => {
    const spec = (type: string) => archimateRelationOf(relation(type))!;
    for (const [type, end, kind] of [["aggregation", "source", "diamond-hollow"], ["composition", "source", "diamond-filled"], ["specialization", "target", "triangle"]] as const) {
      const hub = end === "source" ? { x: 100, y: 0 } : { x: 100, y: 200 };
      const member = (id: string, x: number) => ({
        occurrence: id, spec: spec(type),
        points: end === "source" ? [hub, { x: 100, y: 40 }, { x: x, y: 40 }, { x, y: 100 }] : [{ x, y: 100 }, { x, y: 160 }, { x: 100, y: 160 }, hub],
      });
      const members = [member("occurrence:r.c", 200), member("occurrence:r.a", 0), member("occurrence:r.b", 100)];
      const orders = [[0, 1, 2], [2, 1, 0], [1, 2, 0], [1, 0, 2]].map((order) => order.map((i) => members[i]!));
      const layers = orders.map((order) => renderArchimateHeadLayer(order));
      expect(new Set(layers).size).toBe(1); // order-independent
      expect([...layers[0]!.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
      expect(layers[0]).toContain(`data-archimate-head="${kind}" data-archimate-head-end="${end}"`);
      // every member's shaft stops at the head base: nothing of a shaft reaches inside the head
      const base = kind === "triangle" ? 12 : 17;
      for (const m of members) {
        const d = renderArchimateShaftSvg(m).match(/ d="([^"]+)"/)![1]!;
        const nums = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
        const pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!] as const);
        const end0 = end === "source" ? pts[0]! : pts[pts.length - 1]!;
        const distance = Math.hypot(end0[0] - hub.x, end0[1] - hub.y);
        expect(distance, `${type} ${m.occurrence}`).toBeGreaterThanOrEqual(base - 1);
      }
    }
  });

  it("merges duplicate points and keeps the head size inside a short terminal segment", () => {
    const spec = archimateRelationOf(relation("composition"))!;
    // duplicate consecutive points do not make a zero direction vector: heads stay finite
    const duplicated = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 50 }, { x: 0, y: 50 }, { x: 80, y: 50 }], spec });
    expect(duplicated).not.toMatch(/NaN|Infinity/);
    expect(duplicated).toContain("data-archimate-head=\"diamond-filled\"");
    // a coincident route has no direction: nothing is painted
    expect(renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 5, y: 5 }, { x: 5, y: 5 }], spec })).toBe("");
    // a 10 long route cannot hold a 18 long diamond: the head shrinks (>= 40 %) and the shaft keeps a clearance
    const short = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], spec: archimateRelationOf(relation("assignment"))! });
    const xs = [...short.matchAll(/(?:cx|cy)="(-?[\d.]+)"/g)].map((m) => Number(m[1]));
    expect(xs.length).toBeGreaterThan(0);
    const dots = [...short.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/g)];
    for (const [, , cy, r] of dots) expect(Number(r)).toBeLessThan(4.5);
    const longRun = [...short.matchAll(/<polygon points="([^"]+)"/g)].flatMap((m) => m[1]!.split(" ").map((point) => Number(point.split(",")[1])));
    for (const y of longRun) expect(y).toBeGreaterThanOrEqual(-1e-6);
    // a terminal segment shorter than the head still gets a head of its own direction at the tip
    const elbow = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 4, y: 100 }], spec: archimateRelationOf(relation("triggering"))! });
    expect(elbow).toContain("data-archimate-head=\"arrow\"");
    expect(elbow).not.toMatch(/NaN/);
  });

  it("sizes the head from the terminal run, not the total length: (0,0)->(100,0)->(100,2)", () => {
    const spec = archimateRelationOf(relation("specialization"))!;
    const route = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 2 }];
    const svg = renderArchimateEdgeSvg({ occurrence: "occurrence:r.t", points: route, spec });
    const triangle = polygonPoints(svg);
    expect(triangle).toHaveLength(3);
    expect(triangle).toContainEqual([100, 2]);
    // the triangle fits the 2 long terminal run: its base sits on the bend (y = 0), never above it
    for (const point of triangle) expect(point[1]).toBeGreaterThanOrEqual(-1e-9);
    const base = triangle.filter((point) => point[1] !== 2);
    const baseCenter: [number, number] = [(base[0]![0] + base[1]![0]) / 2, (base[0]![1] + base[1]![1]) / 2];
    expect(baseCenter[1]).toBeCloseTo(0, 1);
    expect(dist([100, 2], baseCenter)).toBeCloseTo(2, 1); // head length = terminal run, scale = 2/13
    // the shaft stops inside the same terminal segment, at the head cut (12 * scale), not around the bend
    const shaft = pathPoints(renderArchimateShaftSvg({ occurrence: "occurrence:r.t", points: route, spec }));
    const end = shaft[shaft.length - 1]!;
    expect(end[0]).toBeCloseTo(100, 0);
    expect(end[1]).toBeGreaterThanOrEqual(0);
    expect(end[1]).toBeLessThanOrEqual(2);
    expect(Math.abs(dist(end, [100, 2]) - 12 * (2 / 13))).toBeLessThan(0.15);
  });

  it("fits both heads of two-headed short connectors inside their terminal runs", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot, target arrow
    // short terminal runs (2) at both ends, long middle run: scale = min(2/9, 2/12, (104-6)/21) = 1/6
    const svg = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 100 }, { x: 4, y: 100 }], spec });
    expect(heads(svg)).toEqual(["source:dot", "target:arrow"]);
    const dot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(svg)!;
    expect(Number(dot[1]) - Number(dot[3])).toBeGreaterThanOrEqual(-1e-9);
    expect(Number(dot[1]) + Number(dot[3])).toBeLessThanOrEqual(2 + 1e-9);
    for (const point of polygonPoints(svg)) {
      expect(point[0]).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(point[0]).toBeLessThanOrEqual(4 + 1e-9);
    }
    const shaft = pathPoints(renderArchimateShaftSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 100 }, { x: 4, y: 100 }], spec }));
    expect(shaft[0]![1]).toBe(0);
    expect(shaft[0]![0]).toBeGreaterThanOrEqual(0);
    expect(shaft[0]![0]).toBeLessThanOrEqual(2);
    expect(shaft[shaft.length - 1]![1]).toBe(100);
    expect(shaft[shaft.length - 1]![0]).toBeGreaterThanOrEqual(2);
    // short total route (10 < the 10.5 the two minimum heads need together): the shaft
    // reservation shrinks to nothing first, then both heads shrink equally to 10/21 so their
    // combined length is the route itself — they meet, never overlap — and the shaft between
    // their cuts (dot cut + arrow cut at that scale) stays positive
    const short = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], spec });
    for (const point of polygonPoints(short)) {
      expect(point[1]).toBeGreaterThanOrEqual(-1e-9);
      expect(point[1]).toBeLessThanOrEqual(10 + 1e-9);
    }
    const shortDot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(short)!;
    expect(Number(shortDot[3])).toBeCloseTo(4.5 * (10 / 21), 1);
    expect(Number(shortDot[2]) + Number(shortDot[3])).toBeLessThanOrEqual(Math.min(...polygonPoints(short).map((point) => point[1])) + 0.15);
    const shortShaft = pathPoints(renderArchimateShaftSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], spec }));
    expect(dist(shortShaft[0]!, shortShaft[shortShaft.length - 1]!)).toBeCloseTo(10 - 18 * (10 / 21), 0);
  });

  it("trims every shared-fan member at the one canonical head geometry, whatever the order or carrier ids", () => {
    const spec = archimateRelationOf(relation("specialization"))!;
    // unequal members: route lengths 240 / 150 / 298, terminal runs 40 / 10 / 2 -> admissible scales 1, 10/13, 2/13
    const routes = [
      [{ x: 0, y: 100 }, { x: 0, y: 160 }, { x: 100, y: 160 }, { x: 100, y: 200 }],
      [{ x: 100, y: 60 }, { x: 100, y: 190 }, { x: 100, y: 200 }],
      [{ x: 0, y: 0 }, { x: 0, y: 198 }, { x: 100, y: 198 }, { x: 100, y: 200 }],
    ];
    const canonical = 2 / 13, cut = 12 * canonical, tip: [number, number] = [100, 200];
    const member = (id: string, points: (typeof routes)[number]) => ({ occurrence: id, spec, points });
    const geometryOf = (members: ReturnType<typeof member>[]) => {
      const shafts = renderArchimateShaftsByOccurrence(members);
      const layer = renderArchimateHeadLayer(members);
      const paths = members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)![1]}`).sort();
      return { layer, paths: paths.join("\n"), shafts };
    };
    const base = [member("occurrence:r.a", routes[0]!), member("occurrence:r.b", routes[1]!), member("occurrence:r.c", routes[2]!)];
    const first = geometryOf(base);
    // one painted head, sized by the canonical scale: its base sits 2 units behind the tip
    expect([...first.layer.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
    const triangle = polygonPoints(first.layer);
    const baseCenter: [number, number] = [(triangle[1]![0] + triangle[2]![0]) / 2, (triangle[1]![1] + triangle[2]![1]) / 2];
    expect(Math.abs(dist(tip, baseCenter) - 13 * canonical)).toBeLessThan(0.15);
    // every shaft ends at the head base cut of that one geometry, on its terminal segment
    for (const item of base) {
      const pts = pathPoints(first.shafts.get(item.occurrence)!);
      const end = pts[pts.length - 1]!;
      expect(end[0]).toBeCloseTo(100, 0);
      expect(end[1]).toBeGreaterThanOrEqual(198);
      expect(end[1]).toBeLessThanOrEqual(200);
      expect(Math.abs(dist(end, tip) - cut), item.occurrence).toBeLessThan(0.15);
    }
    // reversed / permuted ordering: identical head layer and identical shaft geometry
    for (const order of [[2, 1, 0], [1, 2, 0], [2, 0, 1]]) {
      const permuted = geometryOf(order.map((index) => base[index]!));
      expect(permuted.layer).toBe(first.layer);
      expect(permuted.paths).toBe(first.paths);
    }
    // swapped carrier ids (the tiny member no longer owns the lowest id, then owns it): identical output
    const swapped = geometryOf([member("occurrence:r.c", routes[0]!), member("occurrence:r.a", routes[1]!), member("occurrence:r.b", routes[2]!)]);
    expect(swapped.layer).toBe(first.layer);
    expect(swapped.paths).toBe(first.paths);
    expect(renderArchimateShaftLayer(base)).toContain(first.paths.split("\n")[0]!.split("=")[1]!);
  });

  it("applies the same canonical geometry to a source fan (composition diamonds)", () => {
    const spec = archimateRelationOf(relation("composition"))!;
    const routes = [
      [{ x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }, { x: 0, y: 140 }],
      [{ x: 100, y: 0 }, { x: 100, y: 2 }, { x: 0, y: 2 }, { x: 0, y: 198 }],
    ];
    const canonical = 2 / 18, cut = 17 * canonical, tip: [number, number] = [100, 0];
    const member = (id: string, points: (typeof routes)[number]) => ({ occurrence: id, spec, points });
    const members = [member("occurrence:r.z", routes[0]!), member("occurrence:r.a", routes[1]!)];
    const layer = renderArchimateHeadLayer(members);
    expect([...layer.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
    const farthest = Math.max(...polygonPoints(layer).map((point) => dist(point, tip)));
    expect(Math.abs(farthest - 18 * canonical)).toBeLessThan(0.15);
    const shafts = renderArchimateShaftsByOccurrence(members);
    for (const item of members) {
      const start = pathPoints(shafts.get(item.occurrence)!)[0]!;
      expect(start[0]).toBeCloseTo(100, 0);
      expect(Math.abs(dist(start, tip) - cut), item.occurrence).toBeLessThan(0.15);
    }
    const swapped = [member("occurrence:r.a", routes[0]!), member("occurrence:r.z", routes[1]!)];
    expect(renderArchimateHeadLayer(swapped)).toBe(layer);
    expect(renderArchimateHeadLayer([...members].reverse())).toBe(layer);
  });

  it("never lets a head scale reach zero on routes below, at and just above SHAFT_MIN", () => {
    const spec = archimateRelationOf(relation("triggering"))!; // arrow: length 12, cut 10
    const headLength = (length: number): number => {
      const svg = renderArchimateEdgeSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: length }], spec });
      expect(svg).not.toMatch(/NaN|Infinity/);
      const triangle = polygonPoints(svg);
      expect(triangle).toHaveLength(3);
      expect(triangle).toContainEqual([0, length]);
      // the head stays inside its route: no overshoot past the far end, whatever the scale
      for (const point of triangle) expect(point[1]).toBeGreaterThanOrEqual(-1e-9);
      const base = triangle.filter((point) => point[1] !== length);
      const baseCenter: [number, number] = [(base[0]![0] + base[1]![0]) / 2, (base[0]![1] + base[1]![1]) / 2];
      return dist([0, length], baseCenter);
    };
    // below SHAFT_MIN the terminal run is the binding cap: the largest head the route admits
    expect(headLength(3)).toBeCloseTo(3, 0);
    expect(headLength(5)).toBeCloseTo(5, 0);
    // at SHAFT_MIN the reservation is gone and the head holds the recognisable minimum (0.5)
    expect(headLength(6)).toBeCloseTo(6, 0);
    // just above, the reservation grows back from zero: the scale stays at the minimum
    expect(headLength(7)).toBeCloseTo(6, 0);
    expect(headLength(12)).toBeCloseTo(6, 0);
    // and reaches full size once the route carries it with the full reservation
    expect(headLength(18)).toBeCloseTo(12, 0);
    // the shaft at the minimum: cut 10 * 0.5 = 5 of the 6 units, 1 unit remains inside the route
    const shaft = pathPoints(renderArchimateShaftSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 6 }], spec }));
    expect(dist(shaft[0]!, shaft[shaft.length - 1]!)).toBeCloseTo(1, 0);
  });

  it("does not let a short fan member shrink the shared head its long members can carry", () => {
    const spec = archimateRelationOf(relation("specialization"))!; // triangle: length 13, cut 12
    const tip: [number, number] = [100, 200];
    const longRoute = [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 200 }];
    const member = (id: string, points: readonly { x: number; y: number }[]) => ({ occurrence: id, spec, points });
    const byRoute = (members: ReturnType<typeof member>[]): string => {
      const shafts = renderArchimateShaftsByOccurrence(members);
      return members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)![1]}`).sort().join("\n");
    };
    for (const shortLength of [5, 6, 7]) {
      // below, at and just above SHAFT_MIN: under the old rule this member sized the fan at
      // scale 0 ((5-6)/13 clamped) and erased the head of the long member too
      const shortRoute = [{ x: 100, y: 200 - shortLength }, { x: 100, y: 200 }];
      const members = [member("occurrence:r.a", shortRoute), member("occurrence:r.z", longRoute)];
      const layer = renderArchimateHeadLayer(members);
      expect([...layer.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
      const triangle = polygonPoints(layer);
      const base = triangle.filter((point) => point[1] !== 200);
      const baseCenter: [number, number] = [(base[0]![0] + base[1]![0]) / 2, (base[0]![1] + base[1]![1]) / 2];
      // the shared head takes the long member's scale (1): base 13 behind the tip, not the short member's
      expect(Math.abs(dist(tip, baseCenter) - 13), `short ${shortLength}`).toBeLessThan(0.15);
      const shafts = renderArchimateShaftsByOccurrence(members);
      // the long member trims to that head's base (cut 12)
      const longEnd = pathPoints(shafts.get("occurrence:r.z")!);
      expect(Math.abs(dist(longEnd[longEnd.length - 1]!, tip) - 12), `short ${shortLength}`).toBeLessThan(0.15);
      // the short member's route is shorter than the cut: its shaft is extended back along its
      // own line to the one canonical base point (cut 12 at scale 1), exactly like the long member's
      const shortShaft = pathPoints(shafts.get("occurrence:r.a")!);
      expect(shortShaft[shortShaft.length - 1]).toEqual([100, 188]);
      // swapped carrier ids (the short member no longer owns the lowest id): identical output
      const swapped = [member("occurrence:r.z", shortRoute), member("occurrence:r.a", longRoute)];
      expect(renderArchimateHeadLayer(swapped)).toBe(layer);
      expect(byRoute(swapped)).toBe(byRoute(members));
    }
  });

  it("canonicalises tip and direction with the scale: a 0.3 tip offset paints one head, invariant under swapped ids", () => {
    const spec = archimateRelationOf(relation("specialization"))!;
    // identical travel vectors, tips offset by 0.3 along x: one fan, one canonical tip (100, 200)
    const routeA = [{ x: 0, y: 100 }, { x: 100, y: 200 }];
    const routeB = [{ x: 0.3, y: 100 }, { x: 100.3, y: 200 }];
    const canonicalTip: [number, number] = [100, 200];
    const member = (id: string, points: readonly { x: number; y: number }[]) => ({ occurrence: id, spec, points });
    const byRoute = (members: ReturnType<typeof member>[]): string => {
      const shafts = renderArchimateShaftsByOccurrence(members);
      return members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)![1]}`).sort().join("\n");
    };
    const members = [member("occurrence:r.a", routeA), member("occurrence:r.b", routeB)];
    const layer = renderArchimateHeadLayer(members);
    expect([...layer.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
    const triangle = polygonPoints(layer);
    expect(triangle).toContainEqual(canonicalTip);
    expect(triangle).not.toContainEqual([100.3, 200]);
    const base = triangle.filter((point) => point[0] !== canonicalTip[0] || point[1] !== canonicalTip[1]);
    const baseCenter: [number, number] = [(base[0]![0] + base[1]![0]) / 2, (base[0]![1] + base[1]![1]) / 2];
    expect(Math.abs(dist(canonicalTip, baseCenter) - 13)).toBeLessThan(0.15);
    // every member's shaft stops at the canonical base: cut 12 measured back from the canonical tip
    const shafts = renderArchimateShaftsByOccurrence(members);
    const ends = members.map((item) => pathPoints(shafts.get(item.occurrence)!).at(-1)!);
    for (const [index, end] of ends.entries()) {
      expect(Math.abs(dist(end, canonicalTip) - 12), members[index]!.occurrence).toBeLessThan(0.15);
      // identical coordinates, not merely the same distance: one canonical base point for the fan
      expect(end, members[index]!.occurrence).toEqual(ends[0]);
    }
    // swapped occurrence ids and reversed order: the painted head is the same canonical geometry
    const swapped = [member("occurrence:r.b", routeA), member("occurrence:r.a", routeB)];
    expect(renderArchimateHeadLayer(swapped)).toBe(layer);
    expect(renderArchimateHeadLayer([...members].reverse())).toBe(layer);
    expect(byRoute(swapped)).toBe(byRoute(members));
  });

  it("ends short bent fan members at the shared head base instead of disconnecting them (L and Z shapes)", () => {
    const spec = archimateRelationOf(relation("specialization"))!; // triangle: length 13, cut 12
    const tip: [number, number] = [100, 200];
    const base: [number, number] = [100, 188]; // canonical base at the long member's scale 1
    const longRoute = [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 200 }];
    // L-shaped short member: total 12.25, terminal run 1 — the canonical cut (12) cannot be
    // walked back inside the terminal segment without leaving the shaft disconnected at the bend
    const lRoute = [{ x: 88.75, y: 199 }, { x: 100, y: 199 }, { x: 100, y: 200 }];
    // Z-shaped short member: total 10, terminal run 1, two bends before the shared tip
    const zRoute = [{ x: 94, y: 196 }, { x: 97, y: 196 }, { x: 97, y: 199 }, { x: 100, y: 199 }, { x: 100, y: 200 }];
    const member = (id: string, points: readonly { x: number; y: number }[]) => ({ occurrence: id, spec, points });
    const members = [member("occurrence:r.long", longRoute), member("occurrence:r.l", lRoute), member("occurrence:r.z", zRoute)];
    const layer = renderArchimateHeadLayer(members);
    expect([...layer.matchAll(/data-archimate-head="/g)]).toHaveLength(1);
    const triangle = polygonPoints(layer);
    const basePoints = triangle.filter((point) => point[1] !== tip[1]);
    const baseCenter: [number, number] = [(basePoints[0]![0] + basePoints[1]![0]) / 2, (basePoints[0]![1] + basePoints[1]![1]) / 2];
    expect(Math.abs(dist(tip, baseCenter) - 13)).toBeLessThan(0.15); // the long member's full scale
    const shafts = renderArchimateShaftsByOccurrence(members);
    // every shaft — long, L-shaped and Z-shaped — ends at the exact same canonical base point
    for (const item of members) {
      const pts = pathPoints(shafts.get(item.occurrence)!);
      expect(pts.at(-1), item.occurrence).toEqual(base);
      expect(dist(pts.at(-1)!, tip)).toBeCloseTo(12, 1); // stopped at the base, never crossing into the head
      expect(pts).not.toContainEqual(tip);
    }
    // the L member follows its route to the bend, then its last segment extends along its own
    // line past the bend into the base (the old trim walked back along the horizontal segment
    // and left the shaft ending near (89, 199), disconnected from the triangle)
    const lPts = pathPoints(shafts.get("occurrence:r.l")!);
    expect(lPts).toContainEqual([100, 199]);
    expect(lPts).not.toContainEqual([89, 199]);
    // the Z member keeps both bends, then redirects its last segment into the same base
    const zPts = pathPoints(shafts.get("occurrence:r.z")!);
    expect(zPts).toContainEqual([97, 199]);
    expect(zPts).toContainEqual([100, 199]);
    // reversed order: the same one head and the same exact endpoints
    const reversed = renderArchimateShaftsByOccurrence([...members].reverse());
    expect(renderArchimateHeadLayer([...members].reverse())).toBe(layer);
    for (const item of members) expect(pathPoints(reversed.get(item.occurrence)!).at(-1)).toEqual(base);
  });

  it("scales both heads of a short two-headed connector down equally so they never overlap, and reports routes below the minimum heads", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot (9, cut 8), target arrow (12, cut 10)
    const probe = (length: number) => {
      const edge = { occurrence: "occurrence:r.two", points: [{ x: 0, y: 0 }, { x: 0, y: length }], spec };
      const svg = renderArchimateEdgeSvg(edge);
      expect(heads(svg)).toEqual(["source:dot", "target:arrow"]);
      const dot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(svg)!;
      const cy = Number(dot[2]), r = Number(dot[3]);
      const arrowBaseY = Math.min(...polygonPoints(svg).map((point) => point[1]));
      return { edge, cy, r, arrowBaseY, scale: r / 4.5 };
    };
    // below the two minimum heads together (10.5): equal scale 6/21, heads meet at one point of
    // the route — dot extent ends where the arrow base starts (printed coordinates round to 0.1,
    // hence the 0.15 tolerance) — no overlap, and the loss is reported instead of hidden
    const six = probe(6);
    expect(six.cy + six.r).toBeLessThanOrEqual(six.arrowBaseY + 0.15);
    expect(six.cy - six.r).toBeGreaterThanOrEqual(-0.15);
    expect((6 - six.arrowBaseY) / 12).toBeCloseTo(six.scale, 1); // both heads at one equal scale
    expect(six.scale).toBeLessThan(0.5);
    const sixShaft = pathPoints(renderArchimateShaftSvg(six.edge));
    expect(dist(sixShaft[0]!, sixShaft.at(-1)!)).toBeGreaterThan(0.5); // a shaft still runs between the cuts
    expect(archimateEdgeDiagnostics([six.edge])).toMatchObject([{ code: "edge-heads-too-short", occurrence: "occurrence:r.two", relationType: "assignment", severity: "info", reason: "below-minimum-head-scale", allocatedPx: 6, neededPx: 10.5 }]);
    expect(archimateEdgeDiagnostics([six.edge])[0]!.scale).toBeCloseTo(6 / 21, 2);
    // at the two minimum heads together (10.5): minimum scale exactly, no reservation, no report
    const atMinimum = probe(10.5);
    expect(atMinimum.scale).toBeCloseTo(0.5, 1);
    expect(atMinimum.cy + atMinimum.r).toBeLessThanOrEqual(atMinimum.arrowBaseY + 0.15);
    expect(archimateEdgeDiagnostics([atMinimum.edge])).toEqual([]);
    // just above: minimum scale with part of the reservation (16.5 = 10.5 + SHAFT_MIN exactly)
    const reserved = probe(16.5);
    expect(reserved.scale).toBeCloseTo(0.5, 1);
    expect(reserved.arrowBaseY - (reserved.cy + reserved.r)).toBeCloseTo(6, 0);
    expect(archimateEdgeDiagnostics([reserved.edge])).toEqual([]);
    // full size once the route carries both heads with the full reservation (21 + 6)
    const full = probe(27);
    expect(full.r).toBeCloseTo(4.5, 1);
    expect(archimateEdgeDiagnostics([full.edge])).toEqual([]);
    // a single-headed relation on the same short route reports nothing: its head fits its run
    const single = { occurrence: "occurrence:r.one", points: [{ x: 0, y: 0 }, { x: 0, y: 6 }], spec: archimateRelationOf(relation("triggering"))! };
    expect(archimateEdgeDiagnostics([single])).toEqual([]);
  });

  it("keeps both heads of a short bent two-headed connector inside their terminal runs, without overlap", () => {
    const spec = archimateRelationOf(relation("assignment"))!;
    // below the minimum heads together: total 9, terminal runs 5 (dot) and 4 (arrow) — the arrow
    // run binds at scale 1/3, its base sits on the bend, the dot ends well before that bend along
    // the route, and the short route is reported
    const bentEdge = { occurrence: "occurrence:r.bent", points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }], spec };
    const svg = renderArchimateEdgeSvg(bentEdge);
    expect(heads(svg)).toEqual(["source:dot", "target:arrow"]);
    const dot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(svg)!;
    expect(Number(dot[1]) - Number(dot[3])).toBeGreaterThanOrEqual(-0.15);
    expect(Number(dot[1]) + Number(dot[3])).toBeCloseTo(3, 0); // dot extent along its run at scale 1/3
    expect(Number(dot[1]) + Number(dot[3])).toBeLessThan(5); // ends before the bend the arrow base sits on
    for (const point of polygonPoints(svg)) {
      expect(point[1]).toBeGreaterThanOrEqual(-1e-9); // arrow base on the bend (y = 0), never above it
      expect(point[0]).toBeGreaterThanOrEqual(5 - 6 / 3 - 0.15);
    }
    const shaft = pathPoints(renderArchimateShaftSvg(bentEdge));
    expect(shaft[0]).toEqual([2.7, 0]); // dot cut 8/3 along the first run
    expect(shaft.at(-1)).toEqual([5, 0.7]); // arrow cut 10/3 along the terminal run
    expect(archimateEdgeDiagnostics([bentEdge])).toMatchObject([{ code: "edge-heads-too-short", occurrence: "occurrence:r.bent", allocatedPx: 9 }]);
    // above the minimum heads together: total 14, runs 8 and 6 — minimum scale 0.5, arrow base
    // exactly on the bend, no overlap along the route and nothing to report
    const bentLongEdge = { occurrence: "occurrence:r.bent-long", points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 6 }], spec };
    const bentLong = renderArchimateEdgeSvg(bentLongEdge);
    const longDot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(bentLong)!;
    expect(Number(longDot[3])).toBeCloseTo(4.5 * 0.5, 1);
    expect(Number(longDot[1]) + Number(longDot[3])).toBeLessThan(8); // dot ends before the bend at path distance 8
    for (const point of polygonPoints(bentLong)) expect(point[1]).toBeGreaterThanOrEqual(-1e-9);
    expect(archimateEdgeDiagnostics([bentLongEdge])).toEqual([]);
  });
});

describe("archimate@2 text stays inside the fixed card", () => {
  const actor = specimens.find((entity) => entity.type === "business-actor")!;
  const object = specimens.find((entity) => entity.type === "business-object")!;
  const widthOf = (value: string, size: number, role: "title" | "body" | "kicker", bold = false) => {
    const units = Math.max(0, ...(measure(value, role, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER).lineWidths ?? [0]));
    return units * size / { kicker: 22, title: 32, body: 24 }[role] * (bold ? 1.07 : 1);
  };
  const linesOf = (svg: string, role: string) => [...svg.matchAll(new RegExp(`data-archimate-role="${role}"[^>]*>([^<]*)<`, "g"))].map((m) => m[1]!.replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
  const long = "Enregistrement des sinistres de la région nord pour l'ensemble des agences et des partenaires courtiers";
  const description = "Description très longue de la capacité métier, qui détaille chaque étape du processus de traitement, ses acteurs, ses contrôles, ses échéances et ses livrables, bien au-delà de ce que la carte peut contenir.";

  it.each([[actor, "actor"], [object, "band object"]] as const)("bounds a %s name and description by the card width and height", (entity, _label) => {
    const svg = card(entity, { text: { title: long, kicker: "Type", body: description } });
    const titles = linesOf(svg, "title"), bodies = linesOf(svg, "body");
    for (const line of titles) expect(widthOf(line, 20, "title", true)).toBeLessThanOrEqual(240 + 0.5);
    for (const line of bodies) expect(widthOf(line, 15, "body")).toBeLessThanOrEqual(240 + 0.5);
    expect(titles.length * 25 + (bodies.length ? 4 + bodies.length * 19 : 0)).toBeLessThanOrEqual(ARCHIMATE_CARD.height - 4);
    // every painted baseline is inside the card
    for (const m of svg.matchAll(/<text [^>]*? y="([\d.]+)"/g)) expect(Number(m[1])).toBeLessThanOrEqual(ARCHIMATE_CARD.height);
    expect(titles.at(-1)!.endsWith("…") || bodies.at(-1)!.endsWith("…")).toBe(true);
    expect(attr(svg, "data-archimate-truncated")).toMatch(/title|body/);
  });

  it("truncates at a whole word followed by an ellipsis, never in the middle of a word", () => {
    const svg = card(actor, { text: { title: long, kicker: "Type" } });
    const titles = linesOf(svg, "title");
    const last = titles.at(-1)!;
    expect(last.endsWith("…")).toBe(true);
    const words = new Set(long.split(" "));
    for (const word of last.slice(0, -1).split(" ").filter(Boolean)) expect(words.has(word), word).toBe(true);
    // the text that is shown is a prefix of the name
    expect(long.startsWith(titles.join(" ").replace("…", "").trim())).toBe(true);
  });

  it("is deterministic and keeps a short text untouched, with no truncation mark", () => {
    const first = card(actor, { text: { title: long, kicker: "Type", body: description } });
    expect(card(actor, { text: { title: long, kicker: "Type", body: description } })).toBe(first);
    const short = card(actor, { text: { title: "Client", kicker: "Type", body: "Une ligne" } });
    expect(short).not.toContain("data-archimate-truncated");
    expect(short).not.toContain("…");
    expect(archimateTextOverflow({ document, entity: actor.id, text: { title: "Client" }, width: 260, height: 146.25, measure })).toEqual([]);
  });

  it("shortens one unbreakable identifier with an ellipsis instead of overflowing sideways", () => {
    const svg = card(actor, { text: { title: "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll", kicker: "Type" } });
    const [line] = linesOf(svg, "title");
    expect(line!.endsWith("…")).toBe(true);
    expect(widthOf(line!, 20, "title", true)).toBeLessThanOrEqual(240 + 0.5);
  });

  it("keeps a meaningful overflow diagnostic for every slot it cuts", () => {
    const overflow = archimateTextOverflow({ document, entity: actor.id, text: { title: long, kicker: "Type", body: description }, width: 260, height: 146.25, measure });
    expect(overflow.map((item) => item.slot).sort()).toContain("title");
    for (const item of overflow) {
      expect(item).toMatchObject({ code: "card-overflow", entityId: actor.id, severity: "info", reason: "truncated" });
      expect(item.neededPx).toBeGreaterThan(item.allocatedPx);
      expect(item.hiddenLength).toBeGreaterThan(0);
      expect([long, description, "TYPE"]).toContain(item.text);
    }
  });

  it("wraps a grouping title inside its tab and its folded note inside the frame", () => {
    const grouping = { ...specimens[0]!, id: entityRef("grp"), type: "grouping", attributes: { name: text("g") } } as Entity;
    const doc = { ...document, entities: { ...document.entities, [grouping.id]: grouping } };
    const zone = (collapsed: boolean, width: number, height: number, title: string, body?: string) => renderArchimateSparxCard({
      document: doc, entity: grouping.id, text: { title, kicker: "Grouping", ...(body === undefined ? {} : { subtitle: body }) }, width, height, zone: true, collapsed, measure,
    });
    // a short name keeps the single 54 tall tab
    expect(attr(zone(false, 600, 400, "Domaine"), "data-archimate-tab")).toMatch(/x54$/);
    // a name wider than the tab wraps onto two lines and the tab grows to 66, but stays above the 72 row start
    const wrapped = zone(false, 260, 400, "Gestion des relations clients et des partenaires de distribution");
    expect(attr(wrapped, "data-archimate-tab")).toMatch(/^\d+x66$/);
    const titleLines = linesOf(wrapped, "title");
    expect(titleLines.length).toBe(2);
    for (const line of titleLines) expect(widthOf(line, 21, "title", true)).toBeLessThanOrEqual(260 - 26 + 0.5);
    expect(Number(attr(wrapped, "data-archimate-tab")!.split("x")[0])).toBeLessThanOrEqual(260);
    expect(66).toBeLessThan(ARCHIMATE_ZONE_PADDING.top);
    // a name that needs three lines ends with an ellipsis and is reported
    const cut = zone(false, 260, 400, "Gestion des relations clients et des partenaires de distribution sur tous les territoires et canaux");
    expect(linesOf(cut, "title").at(-1)!.endsWith("…")).toBe(true);
    expect(attr(cut, "data-archimate-truncated")).toContain("title");
    expect(archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: "Gestion des relations clients et des partenaires de distribution sur tous les territoires et canaux", kicker: "Grouping" }, width: 260, height: 400, zone: true, measure }).map((item) => [item.code, item.slot])).toEqual([["zone-overflow", "title"]]);
    // a folded frame wraps its note to the frame width and height
    const folded = zone(true, 260, 146.25, "Domaine", description);
    const notes = linesOf(folded, "body");
    expect(notes.length).toBeGreaterThan(1);
    expect(notes.length).toBeLessThanOrEqual(3);
    for (const line of notes) expect(widthOf(line, 15, "body")).toBeLessThanOrEqual(260 - 24 + 0.5);
    expect(notes.at(-1)!.endsWith("…")).toBe(true);
    for (const m of folded.matchAll(/data-archimate-role="body"[^>]* y="([\d.]+)"/g)) expect(Number(m[1])).toBeLessThan(146.25);
  });

  it("paints nothing (not even an ellipsis) when one character plus the ellipsis does not fit the smallest width", () => {
    const unbreakable = "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll";
    const svg = card(actor, { text: { title: unbreakable, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height });
    expect(svg).not.toContain("…");
    for (const line of linesOf(svg, "title")) expect(widthOf(line, 20, "title", true)).toBeLessThanOrEqual(8 + 0.5);
    const overflow = archimateTextOverflow({ document, entity: actor.id, text: { title: unbreakable, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height, measure });
    const title = overflow.find((item) => item.slot === "title")!;
    expect(title).toBeDefined();
    expect(title.hiddenLength).toBe(unbreakable.length);
    expect(attr(svg, "data-archimate-truncated")).toContain("title");
  });

  it("allows zero title lines when the card height leaves no room for one line", () => {
    const unbreakable = "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll";
    const svg = card(actor, { text: { title: unbreakable, kicker: "Type", body: description }, width: 260, height: 36 });
    expect(linesOf(svg, "title")).toEqual([]);
    expect(linesOf(svg, "body")).toEqual([]);
    for (const m of svg.matchAll(/<text [^>]*? y="([\d.]+)"[^>]*>([^<]*)</g)) {
      if (m[2] !== "") expect(Number(m[1])).toBeLessThanOrEqual(36);
    }
    const overflow = archimateTextOverflow({ document, entity: actor.id, text: { title: unbreakable, kicker: "Type", body: description }, width: 260, height: 36, measure });
    const title = overflow.find((item) => item.slot === "title")!;
    expect(title).toBeDefined();
    expect(title.allocatedPx).toBe(0);
    expect(title.neededPx).toBeGreaterThan(0);
    expect(title.hiddenLength).toBe(unbreakable.length);
  });

  it("measures the zone (and card) kicker with the painter's 0.5 letter-spacing per glyph", () => {
    const grouping = { ...specimens[0]!, id: entityRef("grp2"), type: "grouping", attributes: { name: text("g") } } as Entity;
    const doc = { ...document, entities: { ...document.entities, [grouping.id]: grouping } };
    const longKicker = "VeryLongKickerLabelWithoutSpaces";
    const spaced = (line: string, size: number) => widthOf(line, size, "kicker") + 0.5 * [...line].length;
    const zone = renderArchimateSparxCard({
      document: doc, entity: grouping.id, text: { title: "Domaine", kicker: longKicker }, width: 120, height: 200, zone: true, measure,
    });
    const [kickerLine] = linesOf(zone, "kicker");
    expect(kickerLine!.endsWith("…")).toBe(true);
    expect(spaced(kickerLine!, 12)).toBeLessThanOrEqual(120 - 26 + 0.5);
    const tabWidth = Number(attr(zone, "data-archimate-tab")!.split("x")[0]);
    expect(tabWidth).toBeLessThanOrEqual(120);
    expect(spaced(kickerLine!, 12)).toBeLessThanOrEqual(tabWidth - 26 + 1);
    const zoneOverflow = archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: "Domaine", kicker: longKicker }, width: 120, height: 200, zone: true, measure });
    const kickerReport = zoneOverflow.find((item) => item.slot === "kicker")!;
    expect(kickerReport).toMatchObject({ code: "zone-overflow", text: longKicker.toUpperCase() });
    expect(kickerReport.hiddenLength).toBe(longKicker.length - (kickerLine!.length - 1));
    // the card painter carries the same letter-spacing on its kicker
    const narrowCard = card(actor, { text: { title: "Client", kicker: longKicker }, width: 120, height: ARCHIMATE_CARD.height });
    const [cardKicker] = linesOf(narrowCard, "kicker");
    expect(spaced(cardKicker!, 12)).toBeLessThanOrEqual(120 - 20 - 24 - 10 + 0.5);
  });

  it("counts hidden characters as the original length minus the kept original prefix (spaces and literal ellipses included)", () => {
    const literal = "Wait… Enregistrement des sinistres de la région nord pour l'ensemble des agences et des partenaires courtiers du réseau";
    const svg = card(actor, { text: { title: literal, kicker: "Type" } });
    const titles = linesOf(svg, "title");
    expect(titles.at(-1)!.endsWith("…")).toBe(true);
    const keptPrefix = titles.join(" ").slice(0, -1);
    expect(literal.startsWith(keptPrefix)).toBe(true);
    const overflow = archimateTextOverflow({ document, entity: actor.id, text: { title: literal, kicker: "Type" }, width: 260, height: 146.25, measure });
    const title = overflow.find((item) => item.slot === "title")!;
    expect(title.text).toBe(literal);
    expect(title.hiddenLength).toBe(literal.length - keptPrefix.length);
    expect(title.hiddenLength).toBeGreaterThan(0);
  });

  it("keeps source offsets through repeated spaces, tabs and newlines when counting hidden characters", () => {
    const words = Array.from({ length: 40 }, (_, index) => `Word${index}`);
    const separators = ["    ", "\t", "\n", "  \t  ", " "];
    const literal = words.map((word, index) => (index === 0 ? word : separators[index % separators.length] + word)).join("");
    const svg = card(actor, { text: { title: literal, kicker: "Type" } });
    const titles = linesOf(svg, "title");
    expect(titles.at(-1)!.endsWith("…")).toBe(true);
    // the shown words are whole words: the last shown word's end in the source is the kept end,
    // with every whitespace run before it counted as shown (one normalised space per run)
    const shownWords = titles.join(" ").replace(/…$/, "").split(" ");
    const matches = [...literal.matchAll(/\S+/gu)];
    const lastShown = matches[shownWords.length - 1]!;
    expect(lastShown[0]).toBe(shownWords.at(-1));
    const keptEnd = lastShown.index + lastShown[0].length;
    const title = archimateTextOverflow({ document, entity: actor.id, text: { title: literal, kicker: "Type" }, width: 260, height: 146.25, measure }).find((item) => item.slot === "title")!;
    expect(title.text).toBe(literal);
    expect(title.hiddenLength).toBe(literal.length - keptEnd);
    expect(title.hiddenLength).toBeGreaterThan(0);
  });

  it("accounts for every independently clipped line, not only the first", () => {
    const longA = "A".repeat(48);
    const longB = "B".repeat(48);
    const filler = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud";
    const literal = `${longA} ${longB} ${filler}`;
    const svg = card(actor, { text: { title: literal, kicker: "Type" } });
    const titles = linesOf(svg, "title");
    expect(titles.length).toBeGreaterThanOrEqual(3);
    // the two unbreakable tokens each occupy their own line and are clipped independently,
    // while the filler lines after them are still painted
    expect(titles[0]!.endsWith("…")).toBe(true);
    expect(titles[1]!.endsWith("…")).toBe(true);
    const prefixA = titles[0]!.slice(0, -1), prefixB = titles[1]!.slice(0, -1);
    expect(longA.startsWith(prefixA) && prefixA.length < longA.length).toBe(true);
    expect(longB.startsWith(prefixB) && prefixB.length < longB.length).toBe(true);
    expect(titles[2]).not.toBe("");
    // hidden = tail after the last shown character + both intermediate clipped remainders
    const shownFillerWords = titles.slice(2).join(" ").replace(/…$/, "").split(" ").filter(Boolean);
    const matches = [...literal.matchAll(/\S+/gu)];
    const lastShown = matches[2 + shownFillerWords.length - 1]!;
    expect(lastShown[0]).toBe(shownFillerWords.at(-1));
    const keptEnd = lastShown.index + lastShown[0].length;
    const expected = (literal.length - keptEnd) + (longA.length - prefixA.length) + (longB.length - prefixB.length);
    const title = archimateTextOverflow({ document, entity: actor.id, text: { title: literal, kicker: "Type" }, width: 260, height: 146.25, measure }).find((item) => item.slot === "title")!;
    expect(title.hiddenLength).toBe(expected);
  });

  it("counts every character of completely hidden lines separated by whitespace", () => {
    const longW = "W".repeat(30); // one character plus the ellipsis is wider than the 8-unit line: painted empty
    // three entirely hidden lines, leading whitespace and multi-character separators included:
    // nothing is painted, so nothing is shown — every character is hidden
    const allHidden = `   ${longW}    ${longW}\t\n ${longW}`;
    const svg = card(actor, { text: { title: allHidden, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height });
    expect(linesOf(svg, "title")).toEqual(["", "", ""]);
    expect(svg).not.toContain("…");
    const hidden = archimateTextOverflow({ document, entity: actor.id, text: { title: allHidden, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height, measure }).find((item) => item.slot === "title")!;
    expect(hidden.text).toBe(allHidden);
    expect(hidden.hiddenLength).toBe(allHidden.length);
    // two hidden lines then a shown one ("i" fits the 8-unit line): the hidden count runs to the
    // end of the second hidden token — its leading and separating whitespace is hidden with it,
    // the whitespace before the shown "i" is shown with it
    const thenShown = `  ${longW}    ${longW}   i`;
    const svg2 = card(actor, { text: { title: thenShown, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height });
    expect(linesOf(svg2, "title")).toEqual(["", "", "i"]);
    const shown = archimateTextOverflow({ document, entity: actor.id, text: { title: thenShown, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height, measure }).find((item) => item.slot === "title")!;
    expect(shown.hiddenLength).toBe(thenShown.lastIndexOf(longW) + longW.length);
  });

  it("contains a long unbreakable label at the smallest zone geometry", () => {
    const grouping = { ...specimens[0]!, id: entityRef("grp3"), type: "grouping", attributes: { name: text("g") } } as Entity;
    const doc = { ...document, entities: { ...document.entities, [grouping.id]: grouping } };
    const unbreakable = "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll";
    const zone = renderArchimateSparxCard({
      document: doc, entity: grouping.id, text: { title: unbreakable, kicker: "GroupingLabelWithoutSpacesAtAll" }, width: 60, height: 80, zone: true, measure,
    });
    for (const line of linesOf(zone, "title")) expect(widthOf(line, 21, "title", true)).toBeLessThanOrEqual(60 - 26 + 0.5);
    for (const line of linesOf(zone, "kicker")) expect(widthOf(line, 12, "kicker") + 0.5 * [...line].length).toBeLessThanOrEqual(60 - 26 + 0.5);
    expect(Number(attr(zone, "data-archimate-tab")!.split("x")[0])).toBeLessThanOrEqual(60);
    expect(archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: unbreakable, kicker: "GroupingLabelWithoutSpacesAtAll" }, width: 60, height: 80, zone: true, measure }).map((item) => item.slot).sort()).toEqual(["kicker", "title"]);
  });
});
