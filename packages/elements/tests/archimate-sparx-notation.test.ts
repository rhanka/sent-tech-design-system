import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relationRoute } from "@sentropic/diagram-canvas";
import { foldToggleBox } from "@sentropic/diagram-canvas/diagramCardModel";
import { describe, expect, it } from "vitest";
import { dossierDiagramLayout, drawDossierDiagram, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

// Golden archimate@2 scenes ported from the owner-validated Sparx-faithful views (r2.1, 11/12).
const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx");
const IDS = ["information-structure", "cross-layer-relationships", "organization", "principles"] as const;
const FOCUS_GATE = ["information-structure", "organization", "principles"] as const; // the engine reports no route conflict
interface Fixture { readonly title: string; readonly scene: Record<string, unknown> & { entities: Record<string, { type: string }>; relations: Record<string, Rel> } }
interface Rel { readonly type: string; readonly endpoints: readonly { role: string; target: string }[]; readonly attributes: Record<string, { value: unknown }> }
const load = (id: string): Fixture => JSON.parse(readFileSync(join(fixtureDir, `${id}.scene.json`), "utf8")) as Fixture;

const draw = (id: string, width: number) => {
  const { title, scene } = load(id);
  const layout = { ...dossierDiagramLayout(readDossierScene(id, scene)), targetWidth: width };
  return drawDossierDiagram(id, title, layout, []);
};

const cardsOf = (svg: string) => [...svg.matchAll(/<g data-scene-occurrence="(occurrence:e\.[^"]+)"[^>]*transform="translate\(([-\d.]+) ([-\d.]+)\)"><g class="st-diagramArchimateCard([^"]*)"([^>]*)>/g)]
  .map((m) => ({ occurrence: m[1]!, x: Number(m[2]), y: Number(m[3]), zone: m[4]!.includes("Zone"), attrs: m[5]! }));
const attrOf = (attrs: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(attrs)?.[1];
const headsOf = (svg: string) => [...svg.matchAll(/data-archimate-head="([^"]+)" data-archimate-head-end="([^"]+)" data-archimate-head-relation="([^"]+)"/g)]
  .map((m) => ({ kind: m[1]!, end: m[2]!, relation: m[3]! }));
/** Painted zone frames: origin, outer rect, and the label tab box their top-left corner carries. */
const zonesOf = (svg: string) => [...svg.matchAll(/<g data-scene-occurrence="occurrence:e\.[^"]+" transform="translate\(([-\d.]+) ([-\d.]+)\)"><g class="st-diagramArchimateCard st-diagramArchimateZone"[^>]*data-archimate-tab="([\d.]+)x([\d.]+)"[^>]*><rect width="([\d.]+)" height="([\d.]+)"/g)]
  .map((m) => ({ x: Number(m[1]), y: Number(m[2]), width: Number(m[5]), height: Number(m[6]), tab: { width: Number(m[3]), height: Number(m[4]) } }));
/** Axis-aligned segments of the painted links, each tagged with its relation occurrence. */
const segmentsOf = (svg: string) => [...svg.matchAll(/<path data-scene-edge="([^"]+)"[^>]*? d="([^"]+)"/g)].flatMap((m) => {
  const points = [...m[2]!.matchAll(/(-?[\d.]+(?:\.\d+)?) (-?[\d.]+(?:\.\d+)?)/g)].map((p) => [Number(p[1]), Number(p[2])] as const);
  return points.slice(1).map((b, i) => ({ route: m[1]!, a: points[i]!, b }));
});

/** Heads a relation draws when it does not share a fan. */
const HEADS: Readonly<Record<string, readonly string[]>> = {
  composition: ["source:diamond-filled"], aggregation: ["source:diamond-hollow"], assignment: ["source:dot", "target:arrow"],
  realization: ["target:triangle"], serving: ["target:open"], influence: ["target:open"], triggering: ["target:arrow"], flow: ["target:arrow"],
  association: [], specialization: ["target:triangle"],
};
const ACCESS: Readonly<Record<string, readonly string[]>> = { write: ["target:open-sm"], read: ["source:open-sm"], "read-write": ["source:open-sm", "target:open-sm"], unspecified: [] };
const FAN = new Set(["composition", "aggregation", "specialization"]);

/** Expected head multiset of a scene: one per fan, otherwise the type's own heads. */
function expectedHeads(scene: Fixture["scene"]): string[] {
  const out: string[] = [];
  const fans = new Set<string>();
  for (const rel of Object.values(scene.relations)) {
    if (rel.type === "groupingContainment") continue;
    const source = rel.endpoints.find((e) => e.role === "source")!.target, target = rel.endpoints.find((e) => e.role === "target")!.target;
    if (FAN.has(rel.type)) {
      const hub = rel.type === "specialization" ? target : source;
      const key = `${rel.type}|${hub}`;
      if (fans.has(key)) continue;
      fans.add(key);
    }
    const list = rel.type === "access" ? ACCESS[String(rel.attributes["accessMode"]?.value)]! : HEADS[rel.type]!;
    for (const head of list) out.push(`${rel.type}:${head}`);
  }
  return out.sort();
}

/** Strict interior crossings between polylines of different relations (shared trunks and touching ends are not crossings). */
function crossings(svg: string): number {
  const paths = [...svg.matchAll(/<path data-scene-edge="([^"]+)"[^>]* d="([^"]+)"/g)].map((m) => ({
    id: m[1]!, pts: [...m[2]!.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((p) => [Number(p[1]), Number(p[2])] as const),
  }));
  const segs = paths.map((p) => ({ id: p.id, list: p.pts.slice(1).map((q, i) => [p.pts[i]!, q] as const) }));
  const cross = (a: readonly [readonly [number, number], readonly [number, number]], b: typeof a) => {
    const [[ax, ay], [bx, by]] = a, [[cx, cy], [dx, dy]] = b;
    const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    return d1 * d2 < -1e-6 && d3 * d4 < -1e-6;
  };
  let count = 0;
  for (let i = 0; i < segs.length; i += 1) for (let j = i + 1; j < segs.length; j += 1)
    for (const s of segs[i]!.list) for (const t of segs[j]!.list) if (cross(s, t)) count += 1;
  return count;
}

describe.each(IDS)("archimate@2 golden scene %s", (id) => {
  const { scene } = load(id);
  // a zone is any element that is the parent of a groupingContainment relation (a grouping, or an actor around actors)
  const parents = new Set(Object.values(scene.relations).filter((r) => r.type === "groupingContainment").map((r) => r.endpoints.find((e) => e.role === "parent")!.target));
  const leaves = Object.keys(scene.entities).filter((k) => !parents.has(k));

  it.each([992, 380])("draws every element on the 260 x 146.25 card at %i", (width) => {
    const { svg } = draw(id, width);
    const cards = cardsOf(svg).filter((c) => !c.zone);
    expect(cards.map((c) => c.occurrence.replace("occurrence:e.", "entity:")).sort()).toEqual([...leaves].sort());
    for (const c of cards) {
      expect(attrOf(c.attrs, "data-archimate-card")).toBe("260x146.25");
      expect(attrOf(c.attrs, "data-archimate-header")).toBe("44");
    }
    const kinds = cardsOf(svg).filter((c) => c.zone);
    for (const z of kinds) expect(attrOf(z.attrs, "data-archimate-zone-padding")).toBe("72 24 24 24");
  });

  it("puts the type label and the corner icon in the 44 header row of every card", () => {
    const { svg } = draw(id, 992);
    const parts = svg.split('data-scene-occurrence="occurrence:e.').slice(1);
    for (const part of parts) {
      const entity = "entity:" + part.split('"')[0];
      if (!parents.has(entity) || scene.entities[entity]!.type === "grouping") continue;
      const width = Number(/<rect width="([\d.]+)"/.exec(part)![1]);
      expect(Number(/data-archimate-icon-x="([\d.]+)"/.exec(part)![1])).toBe(width - 38 - foldToggleBox(width).size);
      expect(part).toContain('data-archimate-icon-y="8"');
    }
    const cards = parts.filter(part => part.includes("data-archimate-card=")).join("");
    const icons = [...cards.matchAll(/data-archimate-icon="([^"]+)" data-archimate-icon-x="([\d.]+)" data-archimate-icon-y="([\d.]+)"/g)];
    expect(icons).toHaveLength(leaves.length);
    for (const [, , x, y] of icons) {
      expect(Number(y)).toBeGreaterThanOrEqual(8);
      expect(Number(y) + 28).toBeLessThanOrEqual(44 + 16);
      expect(Number(x) + 28 + 10).toBeLessThanOrEqual(260);
      expect(Number(x)).toBeGreaterThan(130);
    }
    expect(parts).toHaveLength(Object.keys(scene.entities).length);
    for (const part of parts) {
      const kickers = [...part.matchAll(/data-archimate-role="kicker"[^>]* y="([\d.]+)" font-size="18"/g)];
      expect([1, 2]).toContain(kickers.length);
      const top = part.includes('data-archimate-shape="box-3d"') ? 16 : 0;
      for (const line of kickers) expect(Number(line[1]) - top).toBeLessThan(44);
    }
  });

  it("draws one head per fan and the head type of each relation", () => {
    const { svg } = draw(id, 992);
    const drawn = headsOf(svg).map((h) => `${h.relation}:${h.end}:${h.kind}`).sort();
    expect(drawn).toEqual(expectedHeads(scene));
  });

  it("gives each relation type its own dash", () => {
    const { svg } = draw(id, 992);
    const dashOf: Record<string, string | undefined> = { realization: "0.1 5", flow: "7 5", influence: "7 5", access: "0.1 5" };
    for (const m of svg.matchAll(/data-archimate-relation="([^"]+)"[^>]*? d="[^"]*" fill="none" stroke="[^"]*" stroke-width="2"( stroke-linejoin="round")?( stroke-dasharray="([^"]+)")?/g)) {
      expect(m[4]).toBe(dashOf[m[1]!]);
    }
  });
});

describe("archimate@2 grid", () => {
  it("keeps a 72 gap between neighbouring cards and a 24/72 padding in nested zones (organization)", () => {
    const { svg } = draw("organization", 992);
    const at = Object.fromEntries(cardsOf(svg).map((c) => [c.occurrence.replace("occurrence:e.", ""), c]));
    expect(at["a12"]!.x - at["a11"]!.x).toBe(260 + 72);
    // zone A.2 starts one zone height plus the 72 gap under A.1 (a zone is 72 + 146.25 + 24 high)
    expect(at["a2"]!.y - at["a1"]!.y).toBe(72 + 146.25 + 24 + 72);
    // the first row of a zone starts 72 under its top, the first column 24 from its left
    const a1 = at["a1"]!, first = at["a11"]!;
    expect(first.y - a1.y).toBe(72);
    expect(first.x - a1.x).toBe(24);
  });

  it("nests the zones: each A.i zone sits 24 from the left and 72 under the top of A", () => {
    const { svg } = draw("organization", 992);
    const at = Object.fromEntries(cardsOf(svg).map((c) => [c.occurrence.replace("occurrence:e.", ""), c]));
    expect(at["a1"]!.x - at["a"]!.x).toBe(24);
    expect(at["a1"]!.y - at["a"]!.y).toBe(72);
  });
});

describe("archimate@2 layer bands route in the corridors between the frames", () => {
  const CLEARANCE = 4;
  const wide = () => draw("cross-layer-relationships", 1440);

  it("keeps every segment at least 4 px away from a grouping frame edge", () => {
    const { svg } = wide();
    const zones = zonesOf(svg);
    expect(zones).toHaveLength(3);
    const offenders = segmentsOf(svg).flatMap((seg) => {
      const horizontal = Math.abs(seg.a[1] - seg.b[1]) < 1e-6;
      const coord = horizontal ? seg.a[1] : seg.a[0];
      const edges = zones.flatMap((z) => (horizontal ? [z.y, z.y + z.height] : [z.x, z.x + z.width]));
      const gap = Math.min(...edges.map((edge) => Math.abs(coord - edge)));
      return gap < CLEARANCE ? [`${seg.route} runs ${gap.toFixed(2)} px from a frame edge`] : [];
    });
    expect(offenders).toEqual([]);
  });

  it("keeps every route inside the frames of its stack, or the corridor between two of them", () => {
    const { svg } = wide();
    const zones = zonesOf(svg);
    // The gaps the sibling stack offers: between two frames with no third frame lying between
    // them, bounded by the overlap of the two. NOT the bounding box of the drawing — the notch
    // beside a narrower frame is not a corridor, and a route has no business in it.
    const corridors = zones.flatMap((one, index) => zones.slice(index + 1).flatMap((other) => {
      const [upper, lower] = one.y <= other.y ? [one, other] : [other, one];
      if (lower.y < upper.y + upper.height - 1e-6) return [];
      const between = zones.some((frame) => frame !== one && frame !== other
        && frame.y >= upper.y + upper.height - 1e-6 && frame.y + frame.height <= lower.y + 1e-6);
      if (between) return [];
      const x0 = Math.max(upper.x, lower.x), x1 = Math.min(upper.x + upper.width, lower.x + lower.width);
      if (x1 <= x0) return [];
      return [{ x: x0, y: upper.y + upper.height, width: x1 - x0, height: lower.y - (upper.y + upper.height) }];
    }));
    expect(zones).toHaveLength(3);
    expect(corridors).toHaveLength(2);
    const holds = (x: number, y: number) => zones.some((z) => x >= z.x - 1e-6 && x <= z.x + z.width + 1e-6 && y >= z.y - 1e-6 && y <= z.y + z.height + 1e-6)
      || corridors.some((c) => x >= c.x - 1e-6 && x <= c.x + c.width + 1e-6 && y >= c.y - 1e-6 && y <= c.y + c.height + 1e-6);
    const escapes = segmentsOf(svg).flatMap(({ route, a, b }) => {
      // Every vertex, and the midpoint of every segment: an axis-aligned run between two
      // admissible points can only leave through a frame edge or a corridor wall.
      const mid: readonly [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return [a, b, mid].every((point) => holds(point[0], point[1])) ? [] : [`${route} leaves the frames and their corridors`];
    });
    expect(escapes).toEqual([]);
    // Not vacuous: the inter-layer links do travel in the two corridors.
    const inCorridor = segmentsOf(svg).filter(({ a, b }) => corridors.some((c) =>
      Math.min(a[0], b[0]) <= c.x + c.width + 1e-6 && Math.max(a[0], b[0]) >= c.x - 1e-6
      && Math.min(a[1], b[1]) <= c.y + c.height + 1e-6 && Math.max(a[1], b[1]) >= c.y - 1e-6));
    expect(new Set(inCorridor.map(({ route }) => route)).size).toBeGreaterThan(3);
  });

  it("paints one shared head dock per fan, the repair stages included", () => {
    const { scene } = load("cross-layer-relationships");
    const hubOf = (type: string) => (type === "specialization" ? "target" : "source");
    const fans = new Map<string, { readonly end: "source" | "target"; readonly members: string[] }>();
    for (const [key, rel] of Object.entries(scene.relations)) {
      if (rel.type !== "composition" && rel.type !== "aggregation" && rel.type !== "specialization") continue;
      const end = hubOf(rel.type) as "source" | "target";
      const hub = rel.endpoints.find((point) => point.role === end)!.target;
      const fanKey = `${rel.type}|${hub}`;
      const fan = fans.get(fanKey) ?? { end, members: [] };
      fan.members.push(key.replace(/^relation:/, ""));
      fans.set(fanKey, fan);
    }
    // Every member of a fan meets its hub at the exact same point, whatever the dock and
    // route repairs did to its own far end: one head is one dock (P1-4). Archimate relations
    // declare no `label` attribute, so the label-repair path cannot run on this profile — the
    // fan guard there is defensive, and this invariant is what it must never break.
    for (const width of [1440, 1200, 992, 380]) {
      const { svg } = draw("cross-layer-relationships", width);
      const paths = [...svg.matchAll(/<path data-scene-edge="occurrence:([^"]+)"[^>]*? d="([^"]+)"/g)].map((m) => ({
        key: m[1]!.replace(/^r\./, ""),
        points: [...m[2]!.matchAll(/(-?[\d.]+(?:\.\d+)?) (-?[\d.]+(?:\.\d+)?)/g)].map((p) => [Number(p[1]), Number(p[2])] as const),
      }));
      const at = new Map(paths.map((path) => [path.key, path.points]));
      for (const [fanKey, fan] of fans) {
        if (fan.members.length < 2) continue;
        const docks = fan.members.map((member) => {
          const points = at.get(member);
          expect(points, `${fanKey}: ${member} is not painted at ${width}`).toBeDefined();
          return fan.end === "source" ? points![0]! : points!.at(-1)!;
        });
        for (const dock of docks) expect(dock, `${fanKey} at ${width}`).toEqual(docks[0]);
      }
    }
    // Four full draws of a dense scene, not an exhaustive sweep: measured 2.95, 2.96 and 2.99 s
    // of test time locally at --maxWorkers=2. The cost is the draws, and inside each one the
    // digest of the 1 MiB archimate@2 profile is derived five times — once by the scene read
    // this test starts from, four more by the draw itself (the pass's document check,
    // `readMeasuredGraph`, and both `synthesizeRetained` passes), each resolver keeping its own
    // memo — and each derivation is a BigInt FNV-1a over all 1,048,009 characters (0.46-0.86 s
    // per width). No r3 pass loops here: the same five derivations ran on the engine before
    // commit 5416160bc. The 5 s default left no headroom for the shard's contention; 30 s is
    // that measurement with room to be slow, not a blanket.
  }, 30_000);

  it("lay out byte-identically when the scene is reordered and when it is drawn twice", () => {
    const { title, scene } = load("cross-layer-relationships");
    const render = (source: Fixture["scene"]) => drawDossierDiagram(
      "cross-layer-relationships", title,
      { ...dossierDiagramLayout(readDossierScene("cross-layer-relationships", source)), targetWidth: 1440 },
      [],
    ).svg;
    const reference = render(scene);
    expect(render(scene)).toBe(reference);
    const reversed = <T,>(record: Record<string, T>): Record<string, T> =>
      Object.fromEntries(Object.entries(record).reverse());
    const shuffledScene = { ...scene, entities: reversed(scene.entities), relations: reversed(scene.relations) } as Fixture["scene"];
    expect(Object.keys(shuffledScene.relations)).not.toEqual(Object.keys(scene.relations));
    expect(render(shuffledScene)).toBe(reference);
  });

  it("never crosses a painted zone label such as « Application »", () => {
    const drawing = wide();
    const { svg, diagnostics } = drawing;
    const zones = zonesOf(svg);
    expect(svg).toContain("Application");
    for (const zone of zones) expect(zone.tab.width).toBeGreaterThan(0);
    const crossings = segmentsOf(svg).flatMap(({ route, a, b }) => {
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      return zones
        .filter((z) => x1 > z.x + 1e-6 && x0 < z.x + z.tab.width - 1e-6 && y1 > z.y + 1e-6 && y0 < z.y + z.tab.height - 1e-6)
        .map((z) => `${route} crosses the ${z.tab.width}x${z.tab.height} label of a zone`);
    });
    expect(crossings).toEqual([]);
    // P2-3: the router AND the audit read that same painted tab (`tabBoxOf`), never the full-width
    // title reserve: a link the router draws beside a tab is not a clearance conflict against a
    // reserve the painter does not draw. This dense scene does report its route spacing, but no
    // conflict of it is a link the corridor forced too close to a frame's title.
    const spacing = "routeSpacing" in drawing.result ? drawing.result.routeSpacing : undefined;
    expect((spacing?.conflicts ?? []).map((conflict) => conflict.kind)).not.toContain("link-to-border");
    expect(diagnostics.length).toBeGreaterThan(0); // the dense scene does report its own spacing
  });
});

/**
 * P1-3 / P2-1: the corridor a relation is held in comes from the docks the layout COMMITS and from
 * the frames it is really nested in — never from a bounding box — and its `route-corridor-escape`
 * diagnostic is read back from the final route. This suite re-derives the corridor from outside
 * (the scene's own `groupingContainment` ancestry, the painted frame boxes, the dock-to-dock route
 * the view carries) and requires the diagnostic to say exactly what that geometry says: no obsolete
 * warning, no silent escape — at 1440 where every link fits, and at 380 where the single column
 * really forces fourteen of them out of their stack.
 */
describe("archimate@2 corridor constraint and its escape diagnostic", () => {
  const audit = (id: string, width: number) => {
    const drawing = draw(id, width);
    if (drawing.result.status !== "laid-out") throw new Error(`${id} refused at ${width}`);
    const { view, warnings } = drawing.result;
    const { scene } = load(id);
    // The scene's own containment: a `parent` of a groupingContainment relation is a frame.
    const parentOf = new Map<string, string>();
    for (const rel of Object.values(scene.relations)) {
      if (rel.type !== "groupingContainment") continue;
      const parent = rel.endpoints.find((endpoint) => endpoint.role === "parent")!.target;
      const child = rel.endpoints.find((endpoint) => endpoint.role !== "parent")!.target;
      parentOf.set(child, parent);
    }
    const frames = new Set(parentOf.values());
    const boxOf = new Map<string, { x: number; y: number; width: number; height: number }>();
    const entityOf = new Map<string, string>();
    for (const occurrence of Object.values(view.entityOccurrences)) {
      entityOf.set(occurrence.id, occurrence.entity);
      boxOf.set(occurrence.entity, occurrence.geometry);
    }
    // Sibling groups of frames, by the parent they share: the ancestry rule, not the boxes.
    const groups: { parent: string | undefined; members: ReadonlySet<string>; box: { x: number; y: number; width: number; height: number } }[] = [];
    const byParent = new Map<string | undefined, string[]>();
    for (const frame of [...frames].sort()) {
      const parent = parentOf.get(frame);
      byParent.set(parent, [...(byParent.get(parent) ?? []), frame]);
    }
    for (const [parent, members] of byParent) {
      if (members.length < 2 || !members.every((member) => boxOf.has(member))) continue;
      const boxes = members.map((member) => boxOf.get(member)!);
      const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
      groups.push({
        parent,
        members: new Set(members),
        box: { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y },
      });
    }
    /**
     * The member frame of a group an end really sits in: the end itself when it is one of the
     * group's frames, else the innermost ancestor the group owns. An end placed straight at the
     * group's level is in NO member frame, and two ends of one frame are in the same one — neither
     * pair has an inter-frame corridor, whatever parent the two share (P2-2).
     */
    const memberFrameOf = (entity: string, members: ReadonlySet<string>): string | undefined => {
      if (members.has(entity)) return entity;
      for (let parent = parentOf.get(entity); parent !== undefined; parent = parentOf.get(parent)) {
        if (members.has(parent)) return parent;
      }
      return undefined;
    };
    const holds = (point: { x: number; y: number }, box: { x: number; y: number; width: number; height: number }) =>
      point.x >= box.x - 1e-6 && point.x <= box.x + box.width + 1e-6 && point.y >= box.y - 1e-6 && point.y <= box.y + box.height + 1e-6;
    const leaves = (route: readonly { x: number; y: number }[], box: { x: number; y: number; width: number; height: number }) =>
      route.some((point) => !holds(point, box));
    const constrained: string[] = [];
    const escaped: string[] = [];
    /** Same-frame links that leave the envelope a shared ancestor would have held them in. */
    const unconstrained: string[] = [];
    // A formed comb paints its members as one trunk, so they are not routed relations at all: the
    // layout keeps its corridor constraint for the plain edges, and so does this oracle.
    const combbed = new Set((drawing.result.combGroups ?? []).flatMap((group) => group.members.map(String)));
    for (const occurrence of Object.values(view.relationOccurrences)) {
      // containment is not a link: a groupingContainment relation paints no route
      if (scene.relations[String(occurrence.relation)]?.type === "groupingContainment") continue;
      if (combbed.has(String(occurrence.id))) continue;
      const route = relationRoute(view, occurrence.id);
      if (route === undefined || route.length < 2) continue;
      const source = entityOf.get(occurrence.endpoints.find((endpoint) => endpoint.role === "source")!.occurrence);
      const target = entityOf.get(occurrence.endpoints.find((endpoint) => endpoint.role === "target")!.occurrence);
      if (source === undefined || target === undefined) continue;
      // The corridor is the envelope of the smallest group holding a member frame around EACH end
      // whose envelope holds both docks; same-frame ends are recorded aside, since the corridor a
      // shared ancestry alone would invent for them is exactly what P2-2 forbids.
      let corridor: (typeof groups)[number]["box"] | undefined;
      let sameFrame: (typeof groups)[number]["box"] | undefined;
      for (const group of groups) {
        const sourceMember = memberFrameOf(source, group.members), targetMember = memberFrameOf(target, group.members);
        if (sourceMember === undefined || targetMember === undefined) continue;
        if (!holds(route[0]!, group.box) || !holds(route[route.length - 1]!, group.box)) continue;
        if (sourceMember === targetMember) {
          sameFrame = group.box;
          continue;
        }
        if (corridor === undefined || group.box.width * group.box.height < corridor.width * corridor.height) corridor = group.box;
      }
      if (corridor === undefined) {
        // a same-frame link the ancestry rule would have held, and the route proves the difference
        if (sameFrame !== undefined && leaves(route, sameFrame)) unconstrained.push(occurrence.id);
        continue;
      }
      constrained.push(occurrence.id);
      if (leaves(route, corridor)) escaped.push(occurrence.id);
    }
    // the warning names the relation OCCURRENCE it was raised for, like every other leg of the
    // pipeline: the id is directly comparable with the routes above
    const warned = warnings.filter((warning) => warning.code === "route-corridor-escape")
      .flatMap((warning) => warning.refs.map(String));
    const routeOf = (wanted: string) => (view.relationOccurrences[wanted as never] === undefined ? undefined : relationRoute(view, wanted as never));
    return { constrained, escaped: [...new Set(escaped)].sort(), unconstrained: [...new Set(unconstrained)].sort(), warned: [...new Set(warned)].sort(), groups, routeOf };
  };

  it("reports exactly the links that really leave their own stack at 380, and none at 1440", () => {
    const wide = audit("cross-layer-relationships", 1440);
    // the three bands are siblings at the root: ONE stack, one envelope
    expect(wide.groups).toHaveLength(1);
    expect(wide.warned).toEqual([]);
    expect(wide.escaped).toEqual([]);
    // Only the links between two DISTINCT bands carry the stack corridor: the scene's 34 routed
    // relations are 26 inside a single band and 8 across bands, and sharing an ancestor (here the
    // root every frame hangs from) is not a corridor between frames (P2-2).
    expect(wide.constrained).toHaveLength(8);
    expect(wide.constrained.every((id) => /\.(realization|serving)\./.test(id))).toBe(true);
    expect(wide.unconstrained).toEqual([]);
    // …the single column: two frames of the same stack sit between the ends of a relation, so the
    // corridor between them is not admissible and the route leaves the stack outright
    const phone = audit("cross-layer-relationships", 380);
    expect(phone.constrained).toEqual(wide.constrained);
    expect(phone.escaped).toHaveLength(8);
    expect(phone.warned).toEqual(phone.escaped);
    // P2-2, the other way round: the same-frame links really do leave the envelope a shared
    // ancestry alone would have invented for them, and no warning names any of them — where there
    // is no inter-frame corridor there is nothing to escape from.
    expect(phone.unconstrained).toHaveLength(6);
    for (const id of phone.unconstrained) expect(phone.warned).not.toContain(id);
    // the diagnostic is not a habit: each warned route really does leave the stack's envelope
    const envelope = phone.groups[0]!.box;
    const outside = (point: { x: number; y: number }) => point.x < envelope.x - 1e-6 || point.x > envelope.x + envelope.width + 1e-6
      || point.y < envelope.y - 1e-6 || point.y > envelope.y + envelope.height + 1e-6;
    for (const id of phone.warned) expect(phone.routeOf(id)!.some(outside), id).toBe(true);
  }, 120_000);

  it("holds the same bidirectionally on every scene and width", () => {
    let escapedTotal = 0;
    for (const id of [...FOCUS_GATE, "cross-layer-relationships"]) {
      for (const width of [1440, 992, 380]) {
        const result = audit(id, width);
        expect(result.warned, `${id} at ${width}`).toEqual(result.escaped);
        escapedTotal += result.escaped.length;
      }
    }
    // not vacuous: the phone column of the cross-layer scene really does lose the eight links that
    // run BETWEEN two bands — the twenty-six links inside one band have no inter-frame corridor to
    // lose (P2-2), so they never count here
    expect(escapedTotal).toBe(8);
  }, 180_000);
});

describe("archimate@2 single-column phone layouts", () => {
  it("converges a fan on one shared head: information-structure at 360 paints one composition diamond", () => {
    const { svg, diagnostics } = draw("information-structure", 360);
    expect(svg.match(/data-archimate-head="diamond-filled"/g) ?? []).toHaveLength(1);
    // The three compositions out of the same source share that one head, and the column leaves no conflict.
    expect(diagnostics).toEqual([]);
  });

  it("stacks the nested containers of organization so it fits 360 without horizontal panning", () => {
    const { svg } = draw("organization", 360);
    const viewBox = /viewBox="([^"]+)"/.exec(svg)![1]!.split(" ").map(Number);
    expect(viewBox[2]!).toBeLessThanOrEqual(360);
    expect(Number(/ width="([\d.]+)"/.exec(svg)![1])).toBeLessThanOrEqual(360);
    const at = Object.fromEntries(cardsOf(svg).map((c) => [c.occurrence.replace("occurrence:e.", ""), c]));
    // A.1, A.2, A.3 keep one column inside their actor frame: one x, growing y.
    const column = ["a1", "a2", "a3"].map((key) => at[key]!);
    for (const zone of column) expect(zone.x).toBe(column[0]!.x);
    expect(column[1]!.y).toBeGreaterThan(column[0]!.y);
    expect(column[2]!.y).toBeGreaterThan(column[1]!.y);
  });
});

describe("Focus path: archimate@2 dossier diagram at 992 and 380", () => {
  it.each(FOCUS_GATE.flatMap((id) => [[id, 992], [id, 380]] as const))("%s at %i renders the new notation through the Focus gate with labels of 8 CSS px or more", (id, width) => {
    const { title, scene } = load(id);
    const { expanded } = prepareDossierDiagram(id, title, readDossierScene(id, scene), { targetWidth: width });
    const svg = expanded.svg;
    expect(svg).toContain('class="st-diagramArchimateCard"');
    expect(svg).toContain('data-archimate-card="260x146.25"');
    expect(svg).not.toContain("data-diagram-icon");
    const scale = Number(/data-display-scale="([\d.]+)"/.exec(svg)![1]);
    const sizes = [...svg.matchAll(/<text [^>]*font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) expect(size * scale).toBeGreaterThanOrEqual(8 - 1e-9);
  });

  it("reports no crossing between the relations of the three gated scenes", () => {
    for (const id of FOCUS_GATE) expect(crossings(draw(id, 992).svg), id).toBe(0);
  });

  it("draws the cross-layer scene (dense: the engine reports route spacing, nothing is refused)", () => {
    const wide = draw("cross-layer-relationships", 992);
    expect(wide.svg).toContain("data-archimate-card");
    // The scene is dense enough to keep reporting spacing conflicts, but corridor routing sent the
    // inter-layer links through the gaps between bands instead of round the frame edges, so no
    // channel is overloaded any more and nothing is refused.
    const codes = new Set(wide.diagnostics.map((d) => (d as { code: string }).code));
    expect(codes).toContain("route-spacing-conflict");
    for (const code of codes) expect(["route-spacing-conflict", "channel-capacity-exceeded"]).toContain(code);
  });
});

describe("archimate@2 text and nesting (no filler, actors as frames)", () => {
  it.each(IDS)("%s carries no filler body: the type label is the kicker, the name the title", (id) => {
    const { scene } = load(id);
    expect(JSON.stringify(scene)).not.toContain("Couche");
    const { svg } = draw(id, 992);
    expect(svg).not.toContain('data-archimate-role="body"');
  });

  it("the Focus gate accepts a card with only a kicker and a title, and refuses none for the missing body", () => {
    for (const id of FOCUS_GATE) {
      const { title, scene } = load(id);
      expect(() => prepareDossierDiagram(id, title, readDossierScene(id, scene), { targetWidth: 992 })).not.toThrow();
    }
  });

  it("organization nests actors inside actors: a business-actor is a frame, drawn solid with its own type label", () => {
    const { scene } = load("organization");
    const parents = new Set(Object.values(scene.relations).filter((r) => r.type === "groupingContainment").map((r) => r.endpoints.find((e) => e.role === "parent")!.target));
    const actorParents = [...parents].filter((p) => scene.entities[p]!.type === "business-actor");
    expect(actorParents.length).toBeGreaterThan(0);
    const { svg } = draw("organization", 992);
    const zones = cardsOf(svg).filter((c) => c.zone);
    expect(zones.map((z) => z.occurrence.replace("occurrence:e.", "entity:")).sort()).toEqual([...parents].sort());
    for (const parent of actorParents) {
      const z = zones.find((c) => c.occurrence === `occurrence:e.${parent.slice(7)}`)!;
      expect(attrOf(z.attrs, "data-archimate-type")).toBe("business-actor");
      expect(attrOf(z.attrs, "data-archimate-nested")).toBe("true");
    }
  });
});

/** Same FNV-1a 64 as the dossier source reader, to re-seal an edited extension. */
function fnv1a64(content: string): string {
  let hash = 0xcbf2_9ce4_8422_2325n;
  for (const byte of new TextEncoder().encode(content)) hash = ((hash ^ BigInt(byte)) * 0x0000_0100_0000_01b3n) & 0xffff_ffff_ffff_ffffn;
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

describe("archimate@2 long text through the Focus path", () => {
  const long = "Enregistrement des sinistres de la région nord pour l'ensemble des agences et des partenaires courtiers du réseau";
  const withLongTitle = (title: string = long) => {
    const { scene } = load("information-structure");
    const extensions = (scene as unknown as { extensions: { namespace: string; source: string }[] }).extensions.map((ext) => {
      if (ext.namespace !== "sentropic:diagram-presentation") return ext;
      const source = JSON.parse(ext.source) as { entities: Record<string, { text: { title: string } }> };
      const first = Object.keys(source.entities)[0]!;
      source.entities[first]!.text.title = title;
      const next = JSON.stringify(source);
      return { ...ext, source: next, contentHash: fnv1a64(next) };
    });
    return { ...scene, extensions } as typeof scene;
  };

  // The primary card-overflow witness (diagnostic in the Focus result, exact hidden count
  // against the painted SVG, wide-gate refusal) lives standalone in
  // `archimate-card-overflow-focus.test.ts` so it can be read in full.

  it("propagates card-overflow with a whitespace-normalised hidden count through drawDossierDiagram diagnostics", () => {
    const separators = ["    ", "\t", "\n", "  \t  ", " "];
    const spaced = long.split(" ").map((word, index) => (index === 0 ? word : separators[index % separators.length] + word)).join("");
    const layout = { ...dossierDiagramLayout(readDossierScene("long-spaced", withLongTitle(spaced))), targetWidth: 992 };
    const drawing = drawDossierDiagram("long-spaced", "long-spaced", layout, []);
    const overflow = drawing.diagnostics.filter((d) => (d as { code?: string }).code === "card-overflow") as { slot: string; text: string; hiddenLength: number }[];
    expect(overflow.map((d) => d.slot)).toEqual(["title"]);
    expect(overflow[0]!.text).toBe(spaced);
    // the diagnostic counts exactly the source characters after the last shown word in the
    // painted SVG, whitespace runs before shown words included, through the public draw path
    const cardAt = drawing.svg.indexOf('data-archimate-truncated="title"');
    expect(cardAt).toBeGreaterThanOrEqual(0);
    const cardSvg = drawing.svg.slice(cardAt, drawing.svg.indexOf("data-scene-occurrence", cardAt));
    const titles = [...cardSvg.matchAll(/data-archimate-role="title"[^>]*>([^<]*)</g)].map((m) => m[1]!.replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
    expect(titles.at(-1)).toContain("…");
    const shownWords = titles.join(" ").replace(/…$/, "").split(" ");
    const matches = [...spaced.matchAll(/\S+/gu)];
    const lastShown = matches[shownWords.length - 1]!;
    expect(lastShown[0]).toBe(shownWords.at(-1));
    expect(overflow[0]!.hiddenLength).toBe(spaced.length - (lastShown.index + lastShown[0].length));
    expect(overflow[0]!.hiddenLength).toBeGreaterThan(0);
  });

  it("propagates a zone tab overflow through drawDossierDiagram diagnostics", () => {
    const { scene } = load("organization");
    const parent = Object.values(scene.relations).find((r) => r.type === "groupingContainment")!.endpoints.find((e) => e.role === "parent")!.target;
    const zoneLong = `${long} ${long} ${long} ${long}`;
    const withZoneLongTitle = {
      ...scene,
      extensions: (scene as unknown as { extensions: { namespace: string; source: string }[] }).extensions.map((ext) => {
        if (ext.namespace !== "sentropic:diagram-presentation") return ext;
        const source = JSON.parse(ext.source) as { entities: Record<string, { text: { title: string } }> };
        source.entities[parent]!.text.title = zoneLong;
        const next = JSON.stringify(source);
        return { ...ext, source: next, contentHash: fnv1a64(next) };
      }),
    } as typeof scene;
    const layout = { ...dossierDiagramLayout(readDossierScene("zone-long", withZoneLongTitle)), targetWidth: 992 };
    const drawing = drawDossierDiagram("zone-long", "zone-long", layout, []);
    const overflow = drawing.diagnostics.filter((d) => (d as { code?: string }).code === "zone-overflow") as { slot: string; text: string; hiddenLength: number }[];
    const title = overflow.find((d) => d.slot === "title");
    expect(title, `zone-overflow diagnostics: ${JSON.stringify(drawing.diagnostics.map((d) => (d as { code?: string }).code))}`).toBeDefined();
    expect(title!.text).toBe(zoneLong);
    expect(title!.hiddenLength).toBeGreaterThan(0);
    expect(drawing.svg).toContain('data-archimate-truncated="title"');
  });

});
