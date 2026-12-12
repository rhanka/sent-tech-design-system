import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
    const icons = [...svg.matchAll(/data-archimate-icon="([^"]+)" data-archimate-icon-x="([\d.]+)" data-archimate-icon-y="([\d.]+)"/g)];
    expect(icons).toHaveLength(leaves.length);
    for (const [, , x, y] of icons) {
      expect(Number(y)).toBeGreaterThanOrEqual(10);
      expect(Number(y) + 24).toBeLessThanOrEqual(44 + 16);
      expect(Number(x) + 24 + 10).toBeLessThanOrEqual(260);
      expect(Number(x)).toBeGreaterThan(130);
    }
    const kickers = [...svg.matchAll(/data-archimate-role="kicker"/g)];
    expect(kickers).toHaveLength(leaves.length + Object.keys(scene.entities).length - leaves.length);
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
    expect(new Set(wide.diagnostics.map((d) => (d as { code: string }).code))).toEqual(new Set(["route-spacing-conflict", "channel-capacity-exceeded"]));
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

  it("keeps the card text inside the card and reports the cut as an overflow diagnostic", () => {
    const layout = { ...dossierDiagramLayout(readDossierScene("long", withLongTitle())), targetWidth: 992 };
    const drawing = drawDossierDiagram("long", "long", layout, []);
    const overflow = drawing.diagnostics.filter((d) => (d as { code?: string }).code === "card-overflow") as { slot: string; text: string; hiddenLength: number }[];
    expect(overflow.map((d) => d.slot)).toEqual(["title"]);
    expect(overflow[0]!.text).toBe(long);
    expect(overflow[0]!.hiddenLength).toBeGreaterThan(0);
    // the diagnostic reaches the draw result and counts exactly the characters after the kept prefix painted in the SVG
    const cardAt = drawing.svg.indexOf('data-archimate-truncated="title"');
    expect(cardAt).toBeGreaterThanOrEqual(0);
    const cardSvg = drawing.svg.slice(cardAt, drawing.svg.indexOf("data-scene-occurrence", cardAt));
    const titles = [...cardSvg.matchAll(/data-archimate-role="title"[^>]*>([^<]*)</g)].map((m) => m[1]!.replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
    const paintedKept = titles.join(" ").replace(/…$/, "");
    expect(titles.length).toBeGreaterThan(0);
    expect(long.startsWith(paintedKept)).toBe(true);
    expect(overflow[0]!.hiddenLength).toBe(long.length - paintedKept.length);
    expect(drawing.svg).toContain('data-archimate-truncated="title"');
    expect(drawing.svg).toContain("…");
  });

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

  it("refuses a wide drawing whose card text is cut, like any other card overflow", () => {
    expect(() => prepareDossierDiagram("long", "long", readDossierScene("long", withLongTitle()), { targetWidth: 992 })).toThrow(/card-overflow/);
  });
});
