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
  archimateRelationOf,
  archimateTextOverflow,
  renderArchimateEdgeSvg,
  renderArchimateHeadLayer,
  renderArchimateShaftSvg,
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
});
