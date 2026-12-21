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
import { ARCHIMATE_CARD, ARCHIMATE_HEADER_ROW, ARCHIMATE_SCENE_METRICS, ARCHIMATE_ZONE_PADDING, ARCHIMATE_ZONE_TAB, withArchimateMetrics } from "../../src/layout/archimateGeometry.js";
import {
  ARCHIMATE_LINE_PATTERNS,
  ARCHIMATE_RELATION_STYLES,
  ARCHIMATE_SPARX_GEOMETRY,
  archimateEdgeDiagnostics,
  archimateRelationOf,
  archimateTextOverflow,
  archimateZoneTab,
  renderArchimateEdgeSvg,
  renderArchimateHeadLayer,
  renderArchimateShaftLayer,
  renderArchimateShaftSvg,
  renderArchimateShaftsByOccurrence,
  renderArchimateSparxCard,
  type ArchimateRelationSpec,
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
    expect(Number(y)).toBeGreaterThanOrEqual((ARCHIMATE_HEADER_ROW - size) / 2);
    expect(Number(y) + size).toBeLessThanOrEqual(ARCHIMATE_HEADER_ROW + (shape === "box-3d" ? ARCHIMATE_SPARX_GEOMETRY.bevel : 0));
    // The type label sits on the icon line, uppercase, centred on the card.
    // (the face of a 3D box ends at the bevel: 244 wide, centre 122)
    expect(svg).toMatch(new RegExp(`data-archimate-role="kicker" x="${shape === "box-3d" ? 122 : shape === "rect-split-band" ? 65 : 130}"[^>]*>TYPE LABEL<`));
  });

  it("keeps font and icon sizes constant: the ratio to the card height does not depend on the type", () => {
    const sizes = new Set(specimens.map((entity) => {
      const svg = card(entity);
      return [/data-archimate-role="kicker"[^>]*font-size="(\d+)"/.exec(svg)![1], /data-archimate-role="title"[^>]*font-size="(\d+)"/.exec(svg)![1], /scale\(([\d.]+)\)/.exec(svg)![1]].join("/");
    }));
    expect([...sizes]).toEqual(["18/26/1.75"]);
    expect(ARCHIMATE_SPARX_GEOMETRY.kicker.size / ARCHIMATE_CARD.height).toBeCloseTo(0.123, 3);
  });

  it.each(["product", "node"])("%s reserves the painted icon and two lines above the children", type => {
    const entity = specimens.find(e => e.type === type)!;
    const input = { document, entity: entity.id, text: { title: "Portail régional de prêt", kicker: type },
      width: 280, height: 280, zone: true, measure };
    const svg = renderArchimateSparxCard(input);
    const tab = archimateZoneTab(input)!;
    const x = Number(attr(svg, "data-archimate-icon-x")), y = Number(attr(svg, "data-archimate-icon-y"));
    expect(tab.icon).toEqual({ x, y, width: 28, height: 28 });
    const baselines = [...svg.matchAll(/data-archimate-role="title"[^>]* y="([\d.]+)"/g)].map(m => Number(m[1]));
    expect(baselines).toHaveLength(2);
    expect(Math.max(...baselines) + 5).toBeLessThan(ARCHIMATE_ZONE_PADDING.top);
    expect(y + 28).toBeLessThan(ARCHIMATE_ZONE_PADDING.top);
    const single = renderArchimateSparxCard({ ...input, text: { title: "Prêt", kicker: type } });
    expect(Number(attr(single, "data-archimate-icon-y"))).toBe(type === "product" ? 8 : 24);
  });

  it.each(["stakeholder", "representation", "business-event"])("centres a short %s name on the whole card", type => {
    const svg = card(specimens.find(e => e.type === type)!, { text: { title: "Prêt", kicker: "Type" } });
    const baseline = Number(/data-archimate-role="title"[^>]* y="([\d.]+)"/.exec(svg)![1]);
    expect(baseline - 26 * 0.35).toBeCloseTo(ARCHIMATE_CARD.height / 2, 1);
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
    expect(attr(svg, "data-archimate-icon-y")).toBe("8");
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
    const d = / d="([^"]+)"/.exec(svg);
    if (d === null) return []; // no shaft painted at all
    const nums = [...d[1]!.matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!]);
    return pts;
  };
  const polygonPoints = (svg: string): [number, number][] =>
    [...svg.matchAll(/<polygon points="([^"]+)"/g)].flatMap((m) => m[1]!.split(" ").map((point) => point.split(",").map(Number) as [number, number]));
  const dist = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ---- painted head silhouettes ----------------------------------------------------------
  // Read back from the SVG the painter emitted, never from the painter's own geometry helpers: a
  // convex polygon (arrow, triangle, diamond) or the dot's disc. `depthIn` is how deep a point lies
  // inside a silhouette (0 on or outside its outline), and `penetration` the deepest point of a
  // shaft polyline: 0 means no shaft segment enters a head, which is the property under test.
  type Shape =
    | { readonly kind: "poly"; readonly points: readonly (readonly [number, number])[] }
    | { readonly kind: "disc"; readonly centre: readonly [number, number]; readonly radius: number };
  const headShapes = (svg: string): Shape[] => [
    ...[...svg.matchAll(/<polygon points="([^"]+)"/g)].map((m): Shape => ({
      kind: "poly",
      points: m[1]!.trim().split(" ").map((point) => point.split(",").map(Number) as [number, number]),
    })),
    ...[...svg.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/g)].map((m): Shape => ({
      kind: "disc", centre: [Number(m[1]), Number(m[2])], radius: Number(m[3]),
    })),
  ];
  type Poly = Extract<Shape, { readonly kind: "poly" }>;
  type Disc = Extract<Shape, { readonly kind: "disc" }>;
  const isPoly = (shape: Shape): shape is Poly => shape.kind === "poly";
  const isDisc = (shape: Shape): shape is Disc => shape.kind === "disc";
  const depthIn = (shape: Shape, p: readonly [number, number]): number => {
    if (shape.kind === "disc") return shape.radius - Math.hypot(p[0] - shape.centre[0], p[1] - shape.centre[1]);
    let side = 0;
    let depth = Number.POSITIVE_INFINITY;
    for (let index = 0; index < shape.points.length; index += 1) {
      const a = shape.points[index]!, b = shape.points[(index + 1) % shape.points.length]!;
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const cross = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / (Math.hypot(ex, ey) || 1);
      if (Math.abs(cross) <= 1e-9) return 0; // on the outline
      const sign = cross > 0 ? 1 : -1;
      if (side === 0) side = sign;
      else if (sign !== side) return 0; // outside
      depth = Math.min(depth, Math.abs(cross));
    }
    return depth === Number.POSITIVE_INFINITY ? 0 : depth;
  };
  const penetration = (shaft: readonly (readonly [number, number])[], shapes: readonly Shape[], steps = 240): number => {
    let worst = 0;
    for (let index = 0; index + 1 < shaft.length; index += 1) {
      const a = shaft[index]!, b = shaft[index + 1]!;
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        const point: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        for (const shape of shapes) worst = Math.max(worst, depthIn(shape, point));
      }
    }
    return worst;
  };
  /** Distance from `p` to the outline of a silhouette: 0 means the point sits on the head's edge. */
  const outlineDistance = (shape: Shape, p: readonly [number, number]): number => {
    if (shape.kind === "disc") return Math.abs(Math.hypot(p[0] - shape.centre[0], p[1] - shape.centre[1]) - shape.radius);
    let best = Number.POSITIVE_INFINITY;
    for (let index = 0; index < shape.points.length; index += 1) {
      const a = shape.points[index]!, b = shape.points[(index + 1) % shape.points.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const length = dx * dx + dy * dy;
      const t = length <= 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
      best = Math.min(best, Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t)));
    }
    return best;
  };
  /** Distance from `p` to the nearest painted head outline (0: attached to a head). */
  const headDistance = (shapes: readonly Shape[], p: readonly [number, number]) => Math.min(...shapes.map((shape) => outlineDistance(shape, p)));
  /** A disc against a polygon: inside its area, or straddling its outline by less than its radius. */
  const discClash = (disc: Disc, other: Shape): boolean =>
    isPoly(other) && (depthIn(other, disc.centre) > 0 || outlineDistance(other, disc.centre) < disc.radius - 1e-9);
  /**
   * True when two painted silhouettes share an AREA (touching is not sharing). Read on the numbers
   * the SVG carries, so a 0.1 px overlap — the dot's `r1` radius against the arrow's `r1` base — is
   * a clash: an exact-geometry test would call the two heads apart.
   */
  const clash = (a: Shape, b: Shape): boolean => {
    if (isDisc(a) && isDisc(b)) {
      return Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) < a.radius + b.radius - 1e-9;
    }
    if (isDisc(a)) return discClash(a, b);
    if (isDisc(b)) return discClash(b, a);
    // Separating axis theorem over the edges of both polygons.
    for (const [poly, other] of [[a.points, b.points], [b.points, a.points]] as const) {
      for (let index = 0; index < poly.length; index += 1) {
        const p = poly[index]!, q = poly[(index + 1) % poly.length]!;
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const nx = -(q[1] - p[1]) / length, ny = (q[0] - p[0]) / length;
        const project = (points: readonly (readonly [number, number])[]) => points.reduce(
          (box, point) => [Math.min(box[0], point[0] * nx + point[1] * ny), Math.max(box[1], point[0] * nx + point[1] * ny)] as const,
          [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const,
        );
        const left = project(poly), right = project(other);
        if (Math.min(left[1], right[1]) - Math.max(left[0], right[0]) <= 1e-9) return false;
      }
    }
    return true;
  };
  /** Deepest overlap of every shaft of `members` with every head the fan paints: 0 is clean. */
  const fanPenetration = (members: readonly { occurrence: string; spec: ArchimateRelationSpec; points: readonly { x: number; y: number }[] }[]): number => {
    const shafts = renderArchimateShaftsByOccurrence(members.map((member) => ({ ...member, radius: 0 })));
    const shapes = headShapes(renderArchimateHeadLayer(members));
    return Math.max(0, ...[...shafts.entries()].map(([, svg]) => (svg === "" ? 0 : penetration(pathPoints(svg), shapes))));
  };
  // The shaft is a `M`/`L` polyline whose elbows may be rounded with a `Q` arc. `pathPoints` pairs
  // the numbers in the `d` blindly, which is enough to bound the STRAIGHT part of a shaft but not to
  // say where a rounded elbow sweeps; these two helpers read the drawing commands and sample each
  // arc at its exact quadratic Bezier, so a corner that enters a head is measured, not guessed.
  interface Arc { readonly control: readonly [number, number]; readonly from: readonly [number, number]; readonly to: readonly [number, number] }
  const pathOf = (svg: string): string | undefined => / d="([^"]+)"/.exec(svg)?.[1];
  const arcsOf = (svg: string): Arc[] => {
    const d = pathOf(svg);
    if (d === undefined) return [];
    const arcs: Arc[] = [];
    let current: [number, number] = [0, 0];
    for (const token of d.match(/[MLQ][^MLQ]*/g) ?? []) {
      const nums = (token.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      if (token[0] !== "Q") {
        current = [nums[0]!, nums[1]!];
        continue;
      }
      const control: [number, number] = [nums[0]!, nums[1]!];
      const to: [number, number] = [nums[2]!, nums[3]!];
      arcs.push({ control, from: current, to });
      current = to;
    }
    return arcs;
  };
  /** The full painted outline of a shaft, every arc sampled along its quadratic Bezier. */
  const pathOutline = (svg: string, steps = 8): [number, number][] => {
    const d = pathOf(svg);
    if (d === undefined) return [];
    const outline: [number, number][] = [];
    let current: [number, number] = [0, 0];
    for (const token of d.match(/[MLQ][^MLQ]*/g) ?? []) {
      const nums = (token.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      if (token[0] !== "Q") {
        current = [nums[0]!, nums[1]!];
        outline.push(current);
        continue;
      }
      const control: [number, number] = [nums[0]!, nums[1]!];
      const end: [number, number] = [nums[2]!, nums[3]!];
      const from = current;
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps, u = 1 - t;
        outline.push([
          u * u * from[0] + 2 * u * t * control[0] + t * t * end[0],
          u * u * from[1] + 2 * u * t * control[1] + t * t * end[1],
        ]);
      }
      current = end;
    }
    return outline;
  };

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
    // the shaft stops inside the same terminal segment, on the triangle's own outline (the 13 * scale
    // base edge at the bend), not around the bend and never inside the head
    const shaftSvg = renderArchimateShaftSvg({ occurrence: "occurrence:r.t", points: route, spec, radius: 0 });
    const shaft = pathPoints(shaftSvg);
    const end = shaft[shaft.length - 1]!;
    expect(end[0]).toBeCloseTo(100, 0);
    expect(end[1]).toBeGreaterThanOrEqual(0);
    expect(end[1]).toBeLessThanOrEqual(2);
    expect(Math.abs(dist(end, [100, 2]) - 13 * (2 / 13))).toBeLessThan(0.15);
    expect(penetration(shaft, headShapes(svg))).toBeLessThan(0.15);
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
    const shaftSvg = renderArchimateShaftSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 100 }, { x: 4, y: 100 }], spec, radius: 0 });
    const shaft = pathPoints(shaftSvg);
    expect(shaft[0]![1]).toBe(0);
    expect(shaft[0]![0]).toBeGreaterThanOrEqual(0);
    expect(shaft[0]![0]).toBeLessThanOrEqual(2);
    expect(shaft[shaft.length - 1]![1]).toBe(100);
    expect(shaft[shaft.length - 1]![0]).toBeGreaterThanOrEqual(2);
    expect(penetration(shaft, headShapes(svg))).toBeLessThan(0.15);
    // short total route (10 < the 10.5 the two minimum heads need together): the shaft
    // reservation shrinks to nothing first, then both heads shrink equally to 10/21 so their
    // combined length is the route itself — their outlines meet on it, never overlap — and no
    // shaft is left between them (a shaft cut at both outlines would be a single point)
    const shortRoute = [{ x: 0, y: 0 }, { x: 0, y: 10 }];
    const short = renderArchimateEdgeSvg({ occurrence: "x", points: shortRoute, spec });
    for (const point of polygonPoints(short)) {
      expect(point[1]).toBeGreaterThanOrEqual(-1e-9);
      expect(point[1]).toBeLessThanOrEqual(10 + 1e-9);
    }
    const shortDot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(short)!;
    expect(Number(shortDot[3])).toBeCloseTo(4.5 * (10 / 21), 1);
    expect(Number(shortDot[2]) + Number(shortDot[3])).toBeLessThanOrEqual(Math.min(...polygonPoints(short).map((point) => point[1])) + 0.15);
    expect(renderArchimateShaftSvg({ occurrence: "x", points: shortRoute, spec })).toBe("");
  });

  it("trims every shared-fan member at the one canonical head geometry, whatever the order or carrier ids", () => {
    const spec = archimateRelationOf(relation("specialization"))!;
    // unequal members: route lengths 240 / 150 / 298, terminal runs 40 / 10 / 2 -> admissible scales 1, 10/13, 2/13
    const routes = [
      [{ x: 0, y: 100 }, { x: 0, y: 160 }, { x: 100, y: 160 }, { x: 100, y: 200 }],
      [{ x: 100, y: 60 }, { x: 100, y: 190 }, { x: 100, y: 200 }],
      [{ x: 0, y: 0 }, { x: 0, y: 198 }, { x: 100, y: 198 }, { x: 100, y: 200 }],
    ];
    const canonical = 2 / 13, cut = 13 * canonical, tip: [number, number] = [100, 200];
    const member = (id: string, points: (typeof routes)[number]) => ({ occurrence: id, spec, points });
    const geometryOf = (members: ReturnType<typeof member>[]) => {
      const shafts = renderArchimateShaftsByOccurrence(members);
      const layer = renderArchimateHeadLayer(members);
      const paths = members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)?.[1] ?? "(no shaft)"}`).sort();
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
    const spec = archimateRelationOf(relation("triggering"))!; // arrow: length 12, cut 12 (its whole base)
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
    // the shaft at the minimum: the arrow's base (12 * 0.5 = 6) is the route's own start, so no
    // shaft is painted between them — the head alone fills the route
    expect(renderArchimateShaftSvg({ occurrence: "x", points: [{ x: 0, y: 0 }, { x: 0, y: 6 }], spec })).toBe("");
  });

  it("does not let a short fan member shrink the shared head its long members can carry", () => {
    const spec = archimateRelationOf(relation("specialization"))!; // triangle: length 13, cut 13 (its whole base)
    const tip: [number, number] = [100, 200];
    const longRoute = [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 200 }];
    const member = (id: string, points: readonly { x: number; y: number }[]) => ({ occurrence: id, spec, points });
    const byRoute = (members: ReturnType<typeof member>[]): string => {
      const shafts = renderArchimateShaftsByOccurrence(members);
      return members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)?.[1] ?? "(no shaft)"}`).sort().join("\n");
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
      // the long member trims to that head's base (cut 13)
      const longEnd = pathPoints(shafts.get("occurrence:r.z")!);
      expect(Math.abs(dist(longEnd[longEnd.length - 1]!, tip) - 13), `short ${shortLength}`).toBeLessThan(0.15);
      // the short member's whole route lies inside that head: none of its shaft would stay outside
      // the silhouette, so the head alone is painted and nothing of the shaft enters it
      expect(shafts.get("occurrence:r.a"), `short ${shortLength}`).toBe("");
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
      return members.map((item) => `${JSON.stringify(item.points)}=${/ d="([^"]+)"/.exec(shafts.get(item.occurrence)!)?.[1] ?? "(no shaft)"}`).sort().join("\n");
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
    // every member's shaft stops at the canonical base: cut 13 measured back from the canonical tip
    const shafts = renderArchimateShaftsByOccurrence(members);
    const ends = members.map((item) => pathPoints(shafts.get(item.occurrence)!).at(-1)!);
    for (const [index, end] of ends.entries()) {
      expect(Math.abs(dist(end, canonicalTip) - 13), members[index]!.occurrence).toBeLessThan(0.15);
      // identical coordinates, not merely the same distance: one canonical base point for the fan
      expect(end, members[index]!.occurrence).toEqual(ends[0]);
    }
    // swapped occurrence ids and reversed order: the painted head is the same canonical geometry
    const swapped = [member("occurrence:r.b", routeA), member("occurrence:r.a", routeB)];
    expect(renderArchimateHeadLayer(swapped)).toBe(layer);
    expect(renderArchimateHeadLayer([...members].reverse())).toBe(layer);
    expect(byRoute(swapped)).toBe(byRoute(members));
  });

  it("keeps every short bent fan member attached to the shared head, without drawing through it (L and Z shapes)", () => {
    const spec = archimateRelationOf(relation("specialization"))!; // triangle: length 13, cut 13 (its whole base)
    const tip: [number, number] = [100, 200];
    const base: [number, number] = [100, 187]; // canonical base at the long member's scale 1
    const longRoute = [{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 200 }];
    // L-shaped short member: total 12.25, terminal run 1 — the canonical cut (13) cannot be walked
    // back inside the terminal segment, so its own bend already sits inside the shared head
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
    const shafts = renderArchimateShaftsByOccurrence(members.map((item) => ({ ...item, radius: 0 })));
    const shapes = headShapes(layer);
    // the long member reaches the canonical base centre: its own route stays outside the head
    expect(pathPoints(shafts.get("occurrence:r.long")!).at(-1)).toEqual(base);
    // no shaft — long, L-shaped or Z-shaped — draws through the shared silhouette
    for (const item of members) {
      const pts = pathPoints(shafts.get(item.occurrence)!);
      expect(penetration(pts, shapes), item.occurrence).toBeLessThan(0.15);
      expect(pts).not.toContainEqual(tip);
    }
    // the L member keeps its horizontal run and its bend, then stops on the head's left flank
    // instead of walking back to (89, 199) — disconnected — or straight through the triangle
    const lPts = pathPoints(shafts.get("occurrence:r.l")!);
    expect(lPts).toContainEqual([88.8, 199]);
    expect(lPts).not.toContainEqual([89, 199]);
    expect(lPts.at(-1)![1]).toBeCloseTo(199, 0);
    expect(lPts.at(-1)![0]).toBeGreaterThan(99);
    expect(lPts.at(-1)![0]).toBeLessThan(100);
    // the Z member keeps both of its bends, then stops on the same flank
    const zPts = pathPoints(shafts.get("occurrence:r.z")!);
    expect(zPts).toContainEqual([94, 196]);
    expect(zPts).toContainEqual([97, 196]);
    expect(zPts).toContainEqual([97, 199]);
    expect(zPts.at(-1)![1]).toBeCloseTo(199, 0);
    // both short members stay attached: their shaft ends ON the head's outline, never short of it
    // and never past its tip
    for (const id of ["occurrence:r.l", "occurrence:r.z"]) {
      const end = pathPoints(shafts.get(id)!).at(-1)!;
      expect(headDistance(shapes, end), id).toBeLessThan(0.2);
      expect(dist(end, tip), id).toBeLessThan(13);
      expect(dist(end, tip), id).toBeGreaterThan(0);
    }
    // reversed order: the same one head and the same exact endpoints
    const reversed = renderArchimateShaftsByOccurrence([...members].reverse().map((item) => ({ ...item, radius: 0 })));
    expect(renderArchimateHeadLayer([...members].reverse())).toBe(layer);
    for (const item of members) expect(pathPoints(reversed.get(item.occurrence)!).at(-1), item.occurrence).toEqual(pathPoints(shafts.get(item.occurrence)!).at(-1));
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
    // the two heads share their cut point, so no shaft is painted between them: the heads meet
    // instead of one drawing into the other
    expect(renderArchimateShaftSvg(six.edge)).toBe("");
    expect(archimateEdgeDiagnostics([six.edge])).toMatchObject([{ code: "edge-heads-too-short", occurrence: "occurrence:r.two", relationType: "assignment", severity: "info", reason: "below-minimum-head-scale", allocatedPx: 6, neededPx: 10.5 }]);
    expect(archimateEdgeDiagnostics([six.edge])[0]!.scale).toBeCloseTo(6 / 21, 2);
    // at the two minimum heads together (10.5): minimum scale exactly, no reservation, no report
    const atMinimum = probe(10.5);
    expect(atMinimum.scale).toBeCloseTo(0.5, 1);
    expect(atMinimum.cy + atMinimum.r).toBeLessThanOrEqual(atMinimum.arrowBaseY + 0.15);
    expect(archimateEdgeDiagnostics([atMinimum.edge])).toEqual([]);
    // just above: minimum scale with the whole reservation right at the start (16.5 = 10.5 + SHAFT_MIN)
    const reserved = probe(16.5);
    expect(reserved.scale).toBeCloseTo(0.5, 1);
    const reservedShaft = pathPoints(renderArchimateShaftSvg(reserved.edge));
    expect(reservedShaft).toHaveLength(2);
    expect(dist(reservedShaft[0]!, reservedShaft[1]!)).toBeCloseTo(6, 0);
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
    const shaft = pathPoints(renderArchimateShaftSvg({ ...bentEdge, radius: 0 }));
    expect(shaft[0]).toEqual([3, 0]); // dot cut 9/3 along the first run
    expect(shaft.at(-1)).toEqual([5, 0]); // arrow cut 12/3 along the terminal run, on the bend
    expect(penetration(shaft, headShapes(svg))).toBeLessThan(0.15);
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

  it("constrains both heads of a bent two-headed route by their real 2D silhouettes, not only by their lengths", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot, target arrow
    // The counterexample: total 8.4 and terminal runs 3.6 and 4.8. Along the route each head fits
    // (dot cut 3.6 = the bend, arrow cut 4.8 = the bend), so a one-dimensional check is happy while
    // the DOT's disc and the ARROW's triangle overlap in the corner: they are only apart once both
    // are shrunk below the minimum recognisable scale, which the diagnostic must report.
    const corner = { occurrence: "occurrence:r.corner", points: [{ x: 0, y: 0 }, { x: 3.6, y: 0 }, { x: 3.6, y: 4.8 }], spec };
    const svg = renderArchimateEdgeSvg(corner);
    const shapes = headShapes(svg);
    expect(shapes).toHaveLength(2);
    const disc = shapes.find((shape) => shape.kind === "disc");
    const wedge = shapes.find(isPoly);
    expect(disc?.kind).toBe("disc");
    expect(wedge?.kind).toBe("poly");
    // the two silhouettes are disjoint (touching is allowed, sharing an area is not): sample the
    // triangle's inside and check none of it lies in the disc
    const [a, b, c] = wedge!.points as readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
    let shared = 0;
    for (let i = 0; i <= 48; i += 1) {
      for (let j = 0; i + j <= 48; j += 1) {
        const u = i / 48, v = j / 48;
        const inside: [number, number] = [a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v];
        if (depthIn(disc!, inside) > 1e-6) shared += 1;
      }
    }
    expect(shared).toBe(0);
    // both heads pay for it together, below the recognisable minimum, and the report says so
    const dot = /<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/.exec(svg)!;
    const painted = Number(dot[3]) / 4.5;
    expect(painted).toBeLessThan(0.5);
    expect(painted).toBeGreaterThan(0.2);
    const [diagnostic] = archimateEdgeDiagnostics([corner]);
    expect(diagnostic).toMatchObject({ code: "edge-heads-too-short", occurrence: "occurrence:r.corner", allocatedPx: 8.4 });
    // reported at the scale actually painted (the SVG rounds to 0.1, hence the loose precision)
    expect(diagnostic!.scale).toBeCloseTo(painted, 1);
    // no shaft enters either silhouette, and the two heads stay at one equal scale
    const shaft = pathPoints(renderArchimateShaftSvg({ ...corner, radius: 0 }));
    expect(penetration(shaft, shapes)).toBeLessThan(0.15);
    // the arrow head is that same shrunk scale: 12 * painted from its own tip to its base centre
    const corners = polygonPoints(svg);
    const arrowTip = corners[0]!;
    const arrowBase = corners.filter((point) => point[0] !== arrowTip[0] || point[1] !== arrowTip[1]);
    const arrowBaseCentre: [number, number] = [(arrowBase[0]![0] + arrowBase[1]![0]) / 2, (arrowBase[0]![1] + arrowBase[1]![1]) / 2];
    expect(dist(arrowTip, arrowBaseCentre) / 12).toBeCloseTo(painted, 1);
    // the same geometry, whatever the order of the relation list
    expect(renderArchimateEdgeSvg({ ...corner })).toBe(svg);
  });

  it("never lets a shaft enter a head it plugs into, across every head kind and every short route shape", () => {
    const routes: readonly { readonly x: number; readonly y: number }[][] = [
      [{ x: 0, y: 0 }, { x: 0, y: 100 }],
      [{ x: 0, y: 0 }, { x: 0, y: 10 }],
      [{ x: 0, y: 0 }, { x: 0, y: 6 }],
      [{ x: 0, y: 0 }, { x: 0, y: 3 }],
      [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 200, y: 100 }],
      [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }],
      [{ x: 0, y: 0 }, { x: 3.6, y: 0 }, { x: 3.6, y: 4.8 }],
      [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 100 }, { x: 4, y: 100 }],
      [{ x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }, { x: 0, y: 140 }],
      [{ x: 0, y: 0 }, { x: 0, y: 198 }, { x: 100, y: 198 }, { x: 100, y: 200 }],
      [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 40, y: 1 }, { x: 40, y: 2 }, { x: 200, y: 2 }],
    ];
    const cases: readonly (readonly [string, Relation["attributes"]])[] = [
      ...Object.keys(ARCHIMATE_RELATION_STYLES).map((type) => [type, {}] as const),
      ["association", { directed: { kind: "boolean", value: true } } as Relation["attributes"]],
      ["access", { accessMode: { kind: "enum", value: "read-write" } } as Relation["attributes"]],
    ];
    for (const [type, attributes] of cases) {
      const spec = archimateRelationOf(relation(type, attributes))!;
      for (const points of routes) {
        const edge = { occurrence: `occurrence:r.${type}`, points, spec, radius: 0 };
        const svg = renderArchimateEdgeSvg(edge);
        expect(svg, `${type} ${JSON.stringify(points)}`).not.toMatch(/NaN|Infinity/);
        const shapes = headShapes(svg);
        if (shapes.length === 0) continue;
        const shaft = pathPoints(renderArchimateShaftSvg(edge));
        expect(penetration(shaft, shapes), `${type} ${JSON.stringify(points)}`).toBeLessThan(0.15);
        // every painted head still belongs to one of the route's ends: its tip for a polygon, its
        // disc for the dot, which touches the end at one radius
        for (const shape of shapes) {
          const gap = shape.kind === "poly"
            ? Math.min(...points.map((q) => dist([q.x, q.y], shape.points[0]!)))
            : Math.min(...points.map((q) => Math.abs(dist([q.x, q.y], shape.centre) - shape.radius)));
          expect(gap, `${type} ${JSON.stringify(points)}`).toBeLessThan(1);
        }
      }
    }
  });

  it("keeps a rounded corner out of the head it plugs into: (93,210)->(93,188)->(100,188)->(100,201)", () => {
    const spec = archimateRelationOf(relation("realization"))!; // one target triangle, 13 long
    // The counterexample: the elbow sits 13 px above the head's tip, so the triangle's base is ON
    // the elbow's row. An unconstrained 9 px arc would sweep from (91,188) down to (100,197) —
    // straight through the triangle, whose base runs (93,188)-(107,188).
    const corner = { occurrence: "occurrence:r.corner", points: [{ x: 93, y: 210 }, { x: 93, y: 188 }, { x: 100, y: 188 }, { x: 100, y: 201 }], spec };
    const svg = renderArchimateEdgeSvg(corner);
    const shapes = headShapes(svg);
    expect(shapes).toHaveLength(1);
    const triangle = shapes.find(isPoly)!;
    expect(triangle.kind).toBe("poly");
    // the canonical attachment is untouched: the head's tip is still the route's own last point,
    // and its base is the row the shaft must stop on
    expect(triangle.points[0]).toEqual([100, 201]);
    const base = triangle.points.slice(1);
    expect(base.every((point) => point[1] === base[0]![1])).toBe(true);
    expect(Math.min(...base.map((point) => point[0]))).toBeLessThanOrEqual(100);
    expect(Math.max(...base.map((point) => point[0]))).toBeGreaterThanOrEqual(100);
    // the radius at that elbow is clamped to nothing: no arc is painted into the head, and the
    // shaft ends exactly on the head's own outline
    const shaft = renderArchimateShaftSvg(corner);
    expect(arcsOf(shaft)).toEqual([]);
    const outline = pathOutline(shaft);
    expect(outline.at(-1)).toEqual([100, 188]);
    expect(penetration(outline, shapes)).toBe(0);
    // …and the far end of the route is unchanged: trimming is never what saved the corner
    expect(outline[0]).toEqual([93, 210]);
    expect(pathOutline(renderArchimateShaftSvg({ ...corner, radius: 0 }))).toEqual(outline);
    expect(archimateEdgeDiagnostics([corner])).toEqual([]);
    // the elbow one long run away from the head keeps the full 9 px rounding, on both elbows
    const far = { occurrence: "occurrence:r.far", points: [{ x: 93, y: 210 }, { x: 93, y: 100 }, { x: 120, y: 100 }, { x: 120, y: 260 }], spec };
    const farArcs = arcsOf(renderArchimateShaftSvg(far));
    expect(farArcs).toHaveLength(2);
    for (const arc of farArcs) {
      expect(dist(arc.control, arc.from)).toBeCloseTo(9, 1);
      expect(dist(arc.control, arc.to)).toBeCloseTo(9, 1);
    }
    // the clamped corner is a property of the heads, not of one head kind: no shaft any relation
    // type paints may enter the silhouette it plugs into, on this exact route
    for (const type of Object.keys(ARCHIMATE_RELATION_STYLES)) {
      const edge = { occurrence: `occurrence:r.${type}`, points: corner.points, spec: archimateRelationOf(relation(type))! };
      const heads = headShapes(renderArchimateEdgeSvg(edge));
      if (heads.length === 0) continue;
      const painted = pathOutline(renderArchimateShaftSvg(edge));
      expect(penetration(painted, heads), type).toBe(0);
      // the shaft still leaves the start of the route (cut behind its own head, never displaced)
      expect(painted[0]![0], type).toBeCloseTo(93, 6);
      expect(painted[0]![1], type).toBeGreaterThanOrEqual(188);
      expect(painted[0]![1], type).toBeLessThanOrEqual(210);
    }
  });

  it("resolves a collision between TWO shared heads across both canonical groups, and diagnoses it", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot, target arrow
    // The counterexample P1-2 names: a fan of dots converges on (0,0) and a fan of arrows on
    // (2,0.5), 2.06 px apart, joined by a relation whose two ends are BOTH a shared head — so
    // `planEdge` may not shrink either (every member of a fan must agree). On its own, each fan's
    // routes are 90 and 89.5 long and admit the full scale 1; only the other group's silhouette
    // forces the pair below the recognisable minimum.
    const edges = [
      { occurrence: "occurrence:r.dot", points: [{ x: 0, y: 0 }, { x: 0, y: 90 }], spec },
      { occurrence: "occurrence:r.arrow", points: [{ x: 2, y: 90 }, { x: 2, y: 0.5 }], spec },
      { occurrence: "occurrence:r.bent", points: [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 2, y: 20 }, { x: 2, y: 0.5 }], spec },
    ];
    const layer = renderArchimateHeadLayer(edges);
    const shapes = headShapes(layer);
    expect(shapes).toHaveLength(4); // one per canonical group: two shared, two single
    const disc = shapes.find((shape) => shape.kind === "disc" && shape.centre[0] === 0)!;
    const wedge = shapes.find((shape): shape is Poly => isPoly(shape) &&
      shape.points[0]![1] === 1)!;
    expect(disc.kind).toBe("disc");
    // one scale for the two groups: the dot's radius and the arrow's length agree on it
    const dotRadius = disc.kind === "disc" ? disc.radius : 0;
    const [tip, left, right] = wedge.points as readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
    const arrowLength = Math.hypot((left[0] + right[0]) / 2 - tip[0], (left[1] + right[1]) / 2 - tip[1]);
    const scale = dotRadius / 4.5;
    expect(scale).toBeCloseTo(arrowLength / 12, 1);
    // bounded by the OTHER group's geometry, not by this fan's length: below the minimum, and
    // far below what either member's own route admits
    expect(scale).toBeLessThan(0.5);
    expect(scale).toBeGreaterThan(0.2);
    // the two silhouettes are apart: no vertex of the arrow lies inside the dot, and the dot's
    // centre lies outside the arrow (touching is allowed, sharing an area is not)
    for (const point of wedge.points) expect(depthIn(disc, point), JSON.stringify(point)).toBeLessThanOrEqual(1e-6);
    expect(depthIn(wedge, disc.kind === "disc" ? disc.centre : [0, 0])).toBeLessThanOrEqual(1e-6);
    // every relation reports the loss at the painted scale, with the geometric reason: the route
    // is long enough, an elbow is what brought the silhouettes together
    const diagnostics = archimateEdgeDiagnostics(edges);
    expect(diagnostics.map((item) => item.occurrence)).toEqual(["occurrence:r.dot", "occurrence:r.arrow", "occurrence:r.bent"]);
    for (const item of diagnostics) {
      expect(item.reason).toBe("heads-collide-in-2d");
      expect(item.scale).toBeCloseTo(scale, 1);
      expect(item.allocatedPx).toBeGreaterThan(item.neededPx * 3); // long routes: not the length
    }
    // nothing about the answer depends on the order the relations arrive in
    expect(renderArchimateHeadLayer([...edges].reverse())).toBe(layer);
    const shafts = renderArchimateShaftsByOccurrence(edges);
    const reversed = renderArchimateShaftsByOccurrence([...edges].reverse());
    for (const edge of edges) expect(reversed.get(edge.occurrence)).toBe(shafts.get(edge.occurrence));
    // and no shaft enters either shared head, the bent member included
    expect(penetration(pathOutline(shafts.get("occurrence:r.bent")!), shapes)).toBe(0);
  });

  it("validates the SERIALISED silhouettes: the r3 counterexample, tips (0,0) and (12,0)", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot, target arrow
    // The counterexample P1 names. A fan of dots converges on (0,0) and a fan of arrows on (12,0),
    // and a bent relation joins the two shared heads. In EXACT arithmetic the solver stops at scale
    // 4/7 = 0.5714: the disc reaches 9 * 4/7 = 5.1428 and the arrow starts at 12 - 12 * 4/7 =
    // 5.1428, so the two silhouettes touch and do not overlap. The DOCUMENT rounds every coordinate
    // to 0.1: the circle is painted cx = 2.6, r = 2.6 (out to 5.2) and the polygon base sits at 5.1
    // — a silent 0.1 px overlap, with neither the minimum-scale nor the allocated-length diagnostic
    // firing. `headShape` therefore serialises like the painter: the solver decides on these numbers.
    const edges = [
      { occurrence: "occurrence:r.bent", points: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 1 }, { x: 7, y: 1 }, { x: 7, y: 0 }, { x: 12, y: 0 }], spec },
      { occurrence: "occurrence:r.dot", points: [{ x: 0, y: 0 }, { x: 40, y: 0 }], spec },
      { occurrence: "occurrence:r.arrow", points: [{ x: -20, y: 0 }, { x: 12, y: 0 }], spec },
    ];
    const layer = renderArchimateHeadLayer(edges);
    const shapes = headShapes(layer);
    expect(shapes).toHaveLength(4); // one per canonical group: the two shared, the two single
    const disc = shapes.find((shape) => shape.kind === "disc" && shape.centre[0] < 6);
    expect(disc?.kind).toBe("disc");
    const wedge = shapes.find((shape): shape is Poly => isPoly(shape) && shape.points[0]![0] === 12);
    expect(wedge).toBeDefined();
    const dot = disc as Extract<Shape, { readonly kind: "disc" }>;
    // the property the review names: the dot does not reach past the arrow's own base
    expect(dot.centre[0] + dot.radius).toBeLessThanOrEqual(Math.min(...wedge!.points.map((point) => point[0])) + 1e-9);
    // and, as painted, no two heads share an area — in this configuration or any other
    for (let i = 0; i < shapes.length; i += 1) {
      for (let j = i + 1; j < shapes.length; j += 1) expect(clash(shapes[i]!, shapes[j]!), `${i}/${j}`).toBe(false);
    }
    // the bent member still ends on the canonical base of each head, and draws through neither
    const shafts = renderArchimateShaftsByOccurrence(edges);
    expect(penetration(pathOutline(shafts.get("occurrence:r.bent")!), shapes)).toBe(0);
    const reversed = renderArchimateShaftsByOccurrence([...edges].reverse());
    expect(renderArchimateHeadLayer([...edges].reverse())).toBe(layer);
    for (const edge of edges) expect(reversed.get(edge.occurrence)).toBe(shafts.get(edge.occurrence));
  });

  it("resolves a pair of shared heads jointly, and leaves a single head to the relation that paints it", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot, target arrow
    // Three members of ONE dot fan at (0,0), all leaving along +y so they share a canonical head:
    // two long routes that admit the full scale, and one short route whose own arrow at (0,14) lands
    // inside the shared dot. That short relation is a fan member, but its far head is painted by no
    // other relation, so it is the one `planEdge` may resize: the fan keeps scale 1 and only the
    // arrow shrinks (to 5/12). Resolving the pair across the canonical groups would have dragged the
    // whole fan down to 2/3 for a collision one head could solve on its own (P2-1).
    const edges = [
      { occurrence: "occurrence:r.long", points: [{ x: 0, y: 0 }, { x: 0, y: 80 }], spec },
      { occurrence: "occurrence:r.bent", points: [{ x: 0, y: 0 }, { x: 0, y: 40 }, { x: 60, y: 40 }], spec },
      { occurrence: "occurrence:r.short", points: [{ x: 0, y: 0 }, { x: 0, y: 14 }], spec },
    ];
    const shapes = headShapes(renderArchimateHeadLayer(edges));
    const disc = shapes.find((shape): shape is Extract<Shape, { readonly kind: "disc" }> => shape.kind === "disc");
    expect(disc).toBeDefined();
    const wedge = shapes.find((shape): shape is Poly => isPoly(shape) && shape.points[0]![0] === 0 && shape.points[0]![1] === 14);
    expect(wedge).toBeDefined();
    // the fan keeps the scale its own members carry, untouched by the single head beside it
    expect(disc!.radius).toBe(4.5);
    expect(disc!.centre[1]).toBeCloseTo(4.5, 6);
    // the single head is the one that gave way: 5/12 of its nominal length, base clear of the dot
    const base = Math.min(...wedge!.points.map((point) => point[1]));
    expect(base).toBeGreaterThanOrEqual(disc!.centre[1] + disc!.radius - 1e-9);
    expect(14 - base).toBeCloseTo(5, 6);
    // it is reported, at the painted scale, as the short head it is
    const diagnostics = archimateEdgeDiagnostics(edges);
    expect(diagnostics.map((item) => [item.occurrence, item.reason])).toEqual([["occurrence:r.short", "below-minimum-head-scale"]]);
    expect(diagnostics[0]!.scale).toBeCloseTo(5 / 12, 3);
    // and the answer does not depend on the order the relations arrive in
    expect(renderArchimateHeadLayer([...edges].reverse())).toBe(renderArchimateHeadLayer(edges));
  });

  it("ends a resized single head's shaft on its own painted base, not on the fan's scale", () => {
    const spec = archimateRelationOf(relation("assignment"))!; // source dot (9), target arrow (12)
    // Two assignments share the dot at (0,0), so the dot is a fan head at scale 1 and neither
    // relation may resize it. The short member's arrow at (10,12) is painted by no other relation:
    // `planEdge` resizes that head alone, and its base then sits 12 * the RESOLVED scale from the
    // tip. Reading the canonical scale for the shaft end stopped the shaft on (10,0) instead — 4 px
    // short of the arrow it plugs into, with the two heads still apart (P1-r4).
    const tip: [number, number] = [10, 12];
    const edges = [
      { occurrence: "occurrence:r.long", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], spec },
      { occurrence: "occurrence:r.short", points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: -20 }, { x: 10, y: -20 }, { x: 10, y: 12 }], spec },
    ];
    const layer = renderArchimateHeadLayer(edges);
    const shapes = headShapes(layer);
    // the shared dot keeps the scale its long member carries, untouched
    const disc = shapes.find((shape): shape is Disc => isDisc(shape));
    expect(disc).toBeDefined();
    expect(disc!.radius).toBe(4.5);
    // the single arrow is the head that gave way: read its painted base from the SVG
    const arrow = shapes.find((shape): shape is Poly => isPoly(shape) && shape.points[0]![0] === tip[0] && shape.points[0]![1] === tip[1]);
    expect(arrow).toBeDefined();
    const base = arrow!.points.slice(1);
    const baseCentre: [number, number] = [(base[0]![0] + base[1]![0]) / 2, (base[0]![1] + base[1]![1]) / 2];
    const painted = dist(tip, baseCentre) / 12;
    expect(painted).toBeGreaterThan(0.5);
    expect(painted).toBeLessThan(0.9);
    // the shaft ends ON that painted base: attached to the head, never left short of it and never
    // drawn through it
    const shafts = renderArchimateShaftsByOccurrence(edges.map((edge) => ({ ...edge, radius: 0 })));
    const shaft = pathPoints(shafts.get("occurrence:r.short")!);
    expect(shaft.length).toBeGreaterThan(1);
    expect(dist(shaft.at(-1)!, baseCentre)).toBeLessThan(0.15);
    expect(headDistance(shapes, shaft.at(-1)!)).toBeLessThan(0.2);
    for (const point of shaft) expect(depthIn(arrow!, point), JSON.stringify(point)).toBeLessThanOrEqual(1e-6);
    // the long member is untouched: its shaft runs from the dot's outline to the arrow's base
    expect(pathPoints(shafts.get("occurrence:r.long")!)).toEqual([[9, 0], [88, 0]]);
    // and the order the relations arrive in changes nothing
    const reversed = renderArchimateShaftsByOccurrence([...edges].reverse().map((edge) => ({ ...edge, radius: 0 })));
    for (const edge of edges) expect(reversed.get(edge.occurrence)).toBe(shafts.get(edge.occurrence));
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
    for (const line of titles) expect(widthOf(line, 26, "title", true)).toBeLessThanOrEqual(240 + 0.5);
    for (const line of bodies) expect(widthOf(line, 15, "body")).toBeLessThanOrEqual(240 + 0.5);
    expect(titles.length * 28 + (bodies.length ? 4 + bodies.length * 19 : 0)).toBeLessThanOrEqual(ARCHIMATE_CARD.height - 4);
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
    expect(widthOf(line!, 26, "title", true)).toBeLessThanOrEqual(240 + 0.5);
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
    // a name wider than the tab wraps onto two lines and the tab grows to 76: the two lines
    // paint at the 26 bold font line height (28), so the tab intentionally exceeds the 72 zone
    // padding and the scene engine grows the header floor past it (measured.ts). The invariant
    // that matters is the line-2 ink inside the tab, not tab < 72.
    const wrapped = zone(false, 260, 400, "Gestion des relations clients et des partenaires de distribution");
    expect(attr(wrapped, "data-archimate-tab")).toMatch(/^\d+x76$/);
    const titleLines = linesOf(wrapped, "title");
    expect(titleLines.length).toBe(2);
    for (const line of titleLines) expect(widthOf(line, 26, "title", true)).toBeLessThanOrEqual(260 - 26 + 0.5);
    expect(Number(attr(wrapped, "data-archimate-tab")!.split("x")[0])).toBeLessThanOrEqual(260);
    // line-2 bbox bottom above the tab's bottom border: baselines 41 + 28 = 69, and the tab
    // reserves 76 − 69 = 7 px below the last baseline — more than the Chromium-measured Inter
    // em-box descent at 26 px bold (6.0–6.25 px), so the line-2 ink stays inside the tab.
    const titleYs = [...wrapped.matchAll(/data-archimate-role="title"[^>]*y="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(titleYs).toEqual([41, 69]);
    expect(76 - titleYs.at(-1)!).toBeGreaterThanOrEqual(7);
    // a name that needs three lines ends with an ellipsis and is reported
    const cut = zone(false, 260, 400, "Gestion des relations clients et des partenaires de distribution sur tous les territoires et canaux");
    expect(linesOf(cut, "title").at(-1)!.endsWith("…")).toBe(true);
    expect(attr(cut, "data-archimate-truncated")).toContain("title");
    expect(archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: "Gestion des relations clients et des partenaires de distribution sur tous les territoires et canaux", kicker: "Grouping" }, width: 260, height: 400, zone: true, measure }).map((item) => [item.code, item.slot])).toEqual([["zone-overflow", "title"]]);
    // The folded card uses its full face below the kicker instead of a frame tab.
    const folded = zone(true, 260, 146.25, "Domaine", description);
    const notes = linesOf(folded, "body");
    expect(notes.length).toBeGreaterThan(1);
    expect(folded).toContain('data-archimate-card="260x146.25"');
    expect(folded).toContain('data-toggle="true" data-collapsed="true"');
    expect(folded).not.toMatch(/data-archimate-tab|role="button"|tabindex=|onclick=/);
    expect(notes.length).toBe(3);
    for (const line of notes) expect(widthOf(line, 15, "body")).toBeLessThanOrEqual(260 - 24 + 0.5);
    expect(notes.at(-1)!.endsWith("…")).toBe(true);
    for (const m of folded.matchAll(/data-archimate-role="body"[^>]* y="([\d.]+)"/g)) expect(Number(m[1])).toBeLessThan(146.25);
  });

  it("measures the tab it paints, so the router and the audit go round the box the drawing folds", () => {
    // P2-4: ONE function owns the tab geometry — the kicker's uppercase, its 0.5 px letter spacing,
    // the 1.07 bold correction and the two-line wrap — and the layout reads its boxes from it
    // (`tabBoxOf`, for the corridor between bands and for the obstacle the audit checks). The
    // numbers the layout engine imports are therefore the painter's own, not a second derivation of
    // them, and the tab reported beside a route is the tab drawn beside it.
    expect({
      tab: ARCHIMATE_SPARX_GEOMETRY.tab,
      twoLines: ARCHIMATE_SPARX_GEOMETRY.tabTwoLines,
      kickerSize: ARCHIMATE_SPARX_GEOMETRY.tabKicker,
      titleSize: ARCHIMATE_SPARX_GEOMETRY.tabTitle,
      padding: ARCHIMATE_SPARX_GEOMETRY.tabPadding,
    }).toEqual({
      tab: ARCHIMATE_ZONE_TAB.tab,
      twoLines: ARCHIMATE_ZONE_TAB.twoLines,
      kickerSize: ARCHIMATE_ZONE_TAB.kickerSize,
      titleSize: ARCHIMATE_ZONE_TAB.titleSize,
      padding: ARCHIMATE_ZONE_TAB.padding,
    });
    const grouping = { ...specimens[0]!, id: entityRef("grp"), type: "grouping", attributes: { name: text("g") } } as Entity;
    const doc = { ...document, entities: { ...document.entities, [grouping.id]: grouping } };
    const cases = [
      { title: "Domaine", width: 600, height: 400 },
      { title: "Gestion des relations clients et des partenaires de distribution", width: 260, height: 400 },
      { title: "Gestion des relations clients et des partenaires de distribution sur tous les territoires", width: 260, height: 400 },
      { title: "Domaine", width: 60, height: 40 },
    ];
    for (const { title, width, height } of cases) {
      const input = { document: doc, entity: grouping.id, text: { title, kicker: "Grouping" }, width, height, zone: true, measure } as const;
      const tab = archimateZoneTab(input);
      expect(tab, title).toBeDefined();
      // exactly the box the card paints, at both tab heights and under the frame's own width cap
      expect(`${tab!.width}x${tab!.height}`, title).toBe(attr(renderArchimateSparxCard(input), "data-archimate-tab"));
    }
  });

  it("paints nothing (not even an ellipsis) when one character plus the ellipsis does not fit the smallest width", () => {
    const unbreakable = "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll";
    const svg = card(actor, { text: { title: unbreakable, kicker: "Type" }, width: 28, height: ARCHIMATE_CARD.height });
    expect(svg).not.toContain("…");
    for (const line of linesOf(svg, "title")) expect(widthOf(line, 26, "title", true)).toBeLessThanOrEqual(8 + 0.5);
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
    expect(spaced(kickerLine!, 18)).toBeLessThanOrEqual(120 - 26 + 0.5);
    const tabWidth = Number(attr(zone, "data-archimate-tab")!.split("x")[0]);
    expect(tabWidth).toBeLessThanOrEqual(120);
    expect(spaced(kickerLine!, 18)).toBeLessThanOrEqual(tabWidth - 26 + 1);
    const zoneOverflow = archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: "Domaine", kicker: longKicker }, width: 120, height: 200, zone: true, measure });
    const kickerReport = zoneOverflow.find((item) => item.slot === "kicker")!;
    expect(kickerReport).toMatchObject({ code: "zone-overflow", text: longKicker.toUpperCase() });
    expect(kickerReport.hiddenLength).toBe(longKicker.length - (kickerLine!.length - 1));
    // the card painter carries the same letter-spacing on its kicker
    const narrowCard = card(actor, { text: { title: "Client", kicker: longKicker }, width: 120, height: ARCHIMATE_CARD.height });
    const [cardKicker] = linesOf(narrowCard, "kicker");
    expect(spaced(cardKicker!, 18)).toBeLessThanOrEqual(120 - 20 - 28 - 10 + 0.5);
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
    // two hidden lines then a shown one ("i" fits the 12-unit line): the hidden count runs to the
    // end of the second hidden token — its leading and separating whitespace is hidden with it,
    // the whitespace before the shown "i" is shown with it
    const thenShown = `  ${longW}    ${longW}   i`;
    const svg2 = card(actor, { text: { title: thenShown, kicker: "Type" }, width: 32, height: ARCHIMATE_CARD.height });
    expect(linesOf(svg2, "title")).toEqual(["", "", "i"]);
    const shown = archimateTextOverflow({ document, entity: actor.id, text: { title: thenShown, kicker: "Type" }, width: 32, height: ARCHIMATE_CARD.height, measure }).find((item) => item.slot === "title")!;
    expect(shown.hiddenLength).toBe(thenShown.lastIndexOf(longW) + longW.length);
  });

  it("contains a long unbreakable label at the smallest zone geometry", () => {
    const grouping = { ...specimens[0]!, id: entityRef("grp3"), type: "grouping", attributes: { name: text("g") } } as Entity;
    const doc = { ...document, entities: { ...document.entities, [grouping.id]: grouping } };
    const unbreakable = "ExtremelyLongUnbrokenIdentifierWithoutAnySeparatorAtAll";
    const zone = renderArchimateSparxCard({
      document: doc, entity: grouping.id, text: { title: unbreakable, kicker: "GroupingLabelWithoutSpacesAtAll" }, width: 60, height: 80, zone: true, measure,
    });
    for (const line of linesOf(zone, "title")) expect(widthOf(line, 26, "title", true)).toBeLessThanOrEqual(60 - 26 + 0.5);
    for (const line of linesOf(zone, "kicker")) expect(widthOf(line, 18, "kicker") + 0.5 * [...line].length).toBeLessThanOrEqual(60 - 26 + 0.5);
    expect(Number(attr(zone, "data-archimate-tab")!.split("x")[0])).toBeLessThanOrEqual(60);
    expect(archimateTextOverflow({ document: doc, entity: grouping.id, text: { title: unbreakable, kicker: "GroupingLabelWithoutSpacesAtAll" }, width: 60, height: 80, zone: true, measure }).map((item) => item.slot).sort()).toEqual(["kicker", "title"]);
  });
});
