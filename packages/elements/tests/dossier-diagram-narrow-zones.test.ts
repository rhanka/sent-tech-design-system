/**
 * Narrow (phone) containment for a five-zone dossier diagram.
 *
 * Owner report (03/12): at a 412 px viewport the zone frames stayed sized for
 * one column while the cards kept their two-column arrangement, so the second
 * column ran past its frame and past the viewport, identifiers were clipped and
 * the numbered flows crossed cards. The shipped drawing declared
 * `data-viewport-width="390"` yet carried an 885 px viewBox rendered at 30 %.
 *
 * This suite pins the geometry contract instead of a byte-for-byte drawing:
 * in the narrow variant every card box sits inside its own zone frame (inside
 * its padding), every zone frame stays inside the viewBox on all four edges, no
 * zone title escapes its frame, no edge path or label intrudes on a card it
 * does not attach to, and a scene whose geometry cannot satisfy that is refused
 * rather than silently exported.
 *
 * Both fixtures share the owner's shape (five zones, two to four cards each,
 * numbered cross-zone flows, long identifiers). They differ in one respect
 * only, the one review 420 turned up: `diag-narrow-five-zones-dossier.json`
 * carries authored `stacks` hints per zone, while
 * `diag-narrow-five-zones-no-stacks-dossier.json` carries none, like the
 * owner's real dossier. The narrow variant must stack on one column either way;
 * an authored hint still wins over the derived order.
 *
 * Review 420 R2 left one defect open: the drawing itself stayed 1251 px wide on
 * the owner's dossier because the routing channels of the cross-zone numbered
 * flows were laid outside the single column, so a 390 px phone scaled it to
 * 31 %. The suite therefore pins the viewBox width to the narrow width, not to a
 * loose render budget: every edge and every label of the narrow variant lives
 * inside that box. Routing those channels inside a 390 px column is a
 * `@sentropic/diagram-canvas` change (zone gutters are fixed by
 * `resolveBoundaryGap`, edge labels are laid in a 400 px band), so what this
 * module can enforce is the refusal: a narrow drawing wider than the width it
 * asked for never ships scaled down. The fixture below is the narrow column at
 * its budget — its stacked zones span 0..380 with the folded bypass edges in the
 * 15 px gutters beside them (bounds -8..388, viewBox 400) — and the guard admits
 * it, while the displaced channel of the last test is refused.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { SceneOccurrenceRef } from "@sentropic/diagram-canvas/focus-bridge";

import { diagramGeometryDiagnostics, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

interface DossierFixture {
  readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: unknown }[];
}

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): DossierFixture =>
  JSON.parse(readFileSync(join(here, "fixtures", name), "utf8")) as DossierFixture;

/** The authored hints fixture: every zone declares `stacks: { axis: "column" }`. */
const AUTHORED = fixture("diag-narrow-five-zones-dossier.json");
/** The owner-shaped fixture: the same scene with the `stacks` hints removed. */
const DERIVED = fixture("diag-narrow-five-zones-no-stacks-dossier.json");

/**
 * Wide bytes pinned at the head that carries the latest desktop geometry (the
 * published canvas 0.30.0 engine, not a hand-edited golden). The narrow fix
 * owns the narrow variant; this pin fails the day a channel change leaks into
 * the wide one.
 */
const WIDE_SHA256: Record<string, { readonly expanded: string; readonly folded: string }> = {
  "authored stacks hints": { expanded: "e1d4146da3dfe210", folded: "aae7f489d1b90635" },
  "no stacks hints (owner-shaped dossier)": { expanded: "3f0859123c6b825d", folded: "aae7f489d1b90635" },
};

/** First 16 hex digits of the drawing's SHA-256, to keep the pin readable. */
function sha256(svg: string): string {
  return createHash("sha256").update(svg, "utf8").digest("hex").slice(0, 16);
}

const sectionOf = (dossier: DossierFixture) => dossier.sections.find((section) => section.id === "architecture")!;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Measured {
  readonly viewBox: Box;
  readonly zones: readonly (Box & { readonly occurrence: string; readonly title?: string })[];
  readonly cards: readonly (Box & { readonly occurrence: string; readonly zone?: string })[];
  readonly labels: readonly (Box & { readonly occurrence: string })[];
  readonly edges: readonly (Box & { readonly occurrence: string; readonly points: readonly { readonly x: number; readonly y: number }[] })[];
}

const TARGET_WIDTH = 390;
/**
 * Widest viewBox a 390 px variant may declare, in world px: the narrow column,
 * the 380 px zone frame and the folded bypass routes beside it, plus the margin
 * the renderer adds on each side. A drawing past it is the owner's 1251 px
 * viewBox painted at 31 % on a phone, which is the defect.
 */
const NARROW_BUDGET = 400;
/** Zone frame padding the engine reserves around the cards it holds. */
const MIN_ZONE_INSET = 4;

function laidFrom(dossier: DossierFixture, targetWidth?: number) {
  const section = sectionOf(dossier);
  const scene = readDossierScene(section.id, section.scene);
  return prepareDossierDiagram(section.id, section.alt, scene, {
    ...(targetWidth === undefined ? {} : { targetWidth }),
  });
}

/** A `Prepared` as `prepareDossierDiagram` returns it. */
type Prepared = ReturnType<typeof laidFrom>;

/**
 * Zone and card boxes, read from the drawn scene model. A card's zone comes from
 * the view's own fold groups, not from proximity: a card
 * laid out beside its frame is exactly the defect under test.
 */
function measure(laid: Prepared): Measured {
  // The painted bounds are the viewBox source: renderSceneSvg frames them.
  const box = laid.expanded.scene.bounds;
  if (box === undefined) throw new Error("the laid-out scene carries no bounds");
  const view = laid.expanded.result.status === "laid-out" ? laid.expanded.result.view : undefined;
  if (view === undefined) throw new Error("the drawing was not laid out");
  const zones = laid.expanded.scene.nodes
    .filter((node) => node.kind === "zone" && !node.collapsed)
    .map((node) => ({
      occurrence: String(node.occurrence),
      ...(node.presentation?.text?.title === undefined ? {} : { title: node.presentation.text.title }),
      ...node.rect,
    }));
  const zoneOf = (occurrence: string): string | undefined => {
    const parentOf = (id: SceneOccurrenceRef): SceneOccurrenceRef | undefined => {
      const entity = view.entityOccurrences[id];
      const group = entity?.group === undefined ? undefined : view.groups[entity.group];
      const parent = group?.occurrence;
      return parent === undefined || view.entityOccurrences[parent] === undefined ? undefined : parent;
    };
    const seen = new Set<string>();
    for (let current: SceneOccurrenceRef | undefined = occurrence as SceneOccurrenceRef; current !== undefined && !seen.has(current);) {
      seen.add(current);
      if (zones.some((zone) => zone.occurrence === current)) return current;
      current = parentOf(current);
    }
    return undefined;
  };
  const cards = laid.expanded.scene.nodes
    .filter((node) => node.kind === "card")
    .map((node) => {
      const zone = zoneOf(String(node.occurrence));
      return { occurrence: String(node.occurrence), ...(zone === undefined ? {} : { zone }), ...node.rect };
    });
  const labels = laid.expanded.scene.labels.map((label) => ({ occurrence: String(label.occurrence), ...label.box }));
  const edges = laid.expanded.scene.edges.map((edge) => ({
    occurrence: String(edge.occurrence),
    points: edge.points,
    // The route's painted extent: the bend boxes are built from its points.
    ...extentOf(edge.points),
  }));
  return { viewBox: box, zones, cards, labels, edges };
}

/** Bounding box of a polyline; an empty route has no extent. */
function extentOf(points: readonly { readonly x: number; readonly y: number }[]): Box {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Assert every card sits inside the frame that holds it, with the engine's padding. */
function expectCardsInsideZones(measured: Measured): void {
  // Every card is attributable to a zone: a card outside every frame is a card
  // that escaped its zone, which is the defect itself.
  const orphans = measured.cards.filter((card) => card.zone === undefined).map((card) => card.occurrence);
  expect(orphans).toEqual([]);
  for (const card of measured.cards) {
    const zone = measured.zones.find((frame) => frame.occurrence === card.zone)!;
    expect({ card: card.occurrence, left: card.x >= zone.x + MIN_ZONE_INSET }).toEqual({ card: card.occurrence, left: true });
    expect({ card: card.occurrence, top: card.y >= zone.y }).toEqual({ card: card.occurrence, top: true });
    expect({ card: card.occurrence, right: card.x + card.width <= zone.x + zone.width - MIN_ZONE_INSET + 0.5 })
      .toEqual({ card: card.occurrence, right: true });
    expect({ card: card.occurrence, bottom: card.y + card.height <= zone.y + zone.height + 0.5 })
      .toEqual({ card: card.occurrence, bottom: true });
  }
}

/** Assert one column per zone: a shared left edge, strictly increasing tops, no overlap. */
function expectSingleColumnPerZone(measured: Measured): void {
  let stackedZones = 0;
  for (const zone of measured.zones) {
    const inZone = measured.cards.filter((card) => card.zone === zone.occurrence);
    if (inZone.length < 2) continue;
    stackedZones += 1;
    const lefts = [...new Set(inZone.map((card) => Math.round(card.x)))];
    expect({ zone: zone.occurrence, lefts }).toEqual({ zone: zone.occurrence, lefts: [lefts[0]!] });
    const tops = inZone.map((card) => card.y).sort((a, b) => a - b);
    for (let index = 1; index < tops.length; index += 1) {
      expect({ zone: zone.occurrence, increasing: tops[index]! > tops[index - 1]! })
        .toEqual({ zone: zone.occurrence, increasing: true });
    }
    // A stacked column shares its left edge AND its width: a card left at its
    // authored width would leave the frame a second column cannot explain.
    const widths = [...new Set(inZone.map((card) => Math.round(card.width)))];
    expect(widths.length).toBe(1);
    expect(inZone[0]!.x + inZone[0]!.width).toBeLessThanOrEqual(zone.x + zone.width - MIN_ZONE_INSET + 0.5);
  }
  expect(stackedZones).toBeGreaterThanOrEqual(5);
}

/** Assert every zone frame, card and label stays inside all four viewBox edges. */
function expectInsideViewBox(measured: Measured): void {
  const left = measured.viewBox.x;
  const top = measured.viewBox.y;
  const right = measured.viewBox.x + measured.viewBox.width;
  const bottom = measured.viewBox.y + measured.viewBox.height;
  for (const zone of measured.zones) {
    expect({ zone: zone.occurrence, left: zone.x >= left - 0.5 }).toEqual({ zone: zone.occurrence, left: true });
    expect({ zone: zone.occurrence, top: zone.y >= top - 0.5 }).toEqual({ zone: zone.occurrence, top: true });
    expect({ zone: zone.occurrence, right: zone.x + zone.width <= right + 0.5 }).toEqual({ zone: zone.occurrence, right: true });
    expect({ zone: zone.occurrence, bottom: zone.y + zone.height <= bottom + 0.5 }).toEqual({ zone: zone.occurrence, bottom: true });
  }
  for (const card of measured.cards) {
    expect({ card: card.occurrence, left: card.x >= left - 0.5 }).toEqual({ card: card.occurrence, left: true });
    expect({ card: card.occurrence, top: card.y >= top - 0.5 }).toEqual({ card: card.occurrence, top: true });
    expect({ card: card.occurrence, right: card.x + card.width <= right + 0.5 }).toEqual({ card: card.occurrence, right: true });
    expect({ card: card.occurrence, bottom: card.y + card.height <= bottom + 0.5 }).toEqual({ card: card.occurrence, bottom: true });
  }
  for (const label of measured.labels) {
    expect({ label: label.occurrence, left: label.x >= left - 0.5 }).toEqual({ label: label.occurrence, left: true });
    expect({ label: label.occurrence, right: label.x + label.width <= right + 0.5 }).toEqual({ label: label.occurrence, right: true });
  }
  // A route that leaves the box is a flow the phone cannot follow, whichever
  // way it left: the narrow variant routes its channels inside the drawing.
  for (const edge of measured.edges) {
    expect({ edge: edge.occurrence, left: edge.x >= left - 0.5 }).toEqual({ edge: edge.occurrence, left: true });
    expect({ edge: edge.occurrence, top: edge.y >= top - 0.5 }).toEqual({ edge: edge.occurrence, top: true });
    expect({ edge: edge.occurrence, right: edge.x + edge.width <= right + 0.5 }).toEqual({ edge: edge.occurrence, right: true });
    expect({ edge: edge.occurrence, bottom: edge.y + edge.height <= bottom + 0.5 }).toEqual({ edge: edge.occurrence, bottom: true });
  }
  expect(measured.viewBox.x).toBeGreaterThanOrEqual(-8);
  expect(measured.viewBox.x + measured.viewBox.width).toBeLessThanOrEqual(NARROW_BUDGET);
}

/** Assert no zone title escapes the frame that paints it. */
function expectZoneTitlesInsideFrames(measured: Measured): void {
  const titled = measured.zones.filter((zone) => zone.title !== undefined);
  expect(titled.length).toBeGreaterThanOrEqual(5);
  for (const zone of titled) {
    expect(zone.title!.trim().length).toBeGreaterThan(0);
    // The header is painted inside the frame's own box: a title that needs more
    // room than the frame gives it is clipped, which is the shipped defect.
    const labels = measured.labels.filter((label) => label.occurrence.includes(zone.occurrence));
    for (const label of labels) {
      expect({ zone: zone.occurrence, label: label.occurrence, right: label.x + label.width <= zone.x + zone.width + 0.5 })
        .toEqual({ zone: zone.occurrence, label: label.occurrence, right: true });
      expect({ zone: zone.occurrence, label: label.occurrence, bottom: label.y + label.height <= zone.y + zone.height + 0.5 })
        .toEqual({ zone: zone.occurrence, label: label.occurrence, bottom: true });
    }
  }
}

/** Assert no edge geometry or label lands on a card it does not attach to. */
function expectNoIntrusion(laid: Prepared): void {
  const scene = laid.expanded.scene;
  const cardBoxes = scene.nodes
    .filter((node) => node.kind === "card")
    .map((node) => ({ occurrence: node.occurrence, entity: node.entity, ...node.rect }));

  /** Shrink a box so a route that only touches a border is not an intrusion. */
  const inner = (box: Box, inset: number): Box => ({
    x: box.x + inset,
    y: box.y + inset,
    width: box.width - 2 * inset,
    height: box.height - 2 * inset,
  });
  const contains = (box: Box, point: { readonly x: number; readonly y: number }): boolean =>
    point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height;
  const intersects = (a: Box, b: Box): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  // Cards an edge attaches to: the occurrences its route docks on.
  const docked = new Map<string, ReadonlySet<string>>();
  for (const edge of scene.edges) {
    const points = edge.points;
    const ends = [points[0], points[points.length - 1]].filter((point) => point !== undefined);
    const attached = new Set(
      cardBoxes
        .filter((card) => ends.some((end) => contains(inner(card, -MIN_ZONE_INSET), end)))
        .map((card) => card.occurrence),
    );
    docked.set(edge.occurrence, attached);
  }

  // Edges: a route crossing a card it does not dock on runs over its text.
  for (const edge of scene.edges) {
    const attached = docked.get(edge.occurrence) ?? new Set<string>();
    for (const card of cardBoxes) {
      if (attached.has(card.occurrence)) continue;
      const box = inner(card, MIN_ZONE_INSET * 3);
      if (box.width <= 0 || box.height <= 0) continue;
      const crossing = edge.points.filter((point) => contains(box, point));
      expect({ edge: edge.occurrence, card: card.occurrence, crossing: crossing.length }).toEqual({
        edge: edge.occurrence,
        card: card.occurrence,
        crossing: 0,
      });
    }
  }

  // Labels: a label box painted over a card hides its text.
  for (const label of scene.labels) {
    for (const card of cardBoxes) {
      const box = inner(card, MIN_ZONE_INSET * 3);
      if (box.width <= 0 || box.height <= 0) continue;
      expect({ label: label.occurrence, card: card.occurrence, crossing: intersects(label.box, box) }).toEqual({
        label: label.occurrence,
        card: card.occurrence,
        crossing: false,
      });
    }
  }
}

describe.each([
  ["authored stacks hints", AUTHORED],
  ["no stacks hints (owner-shaped dossier)", DERIVED],
])("narrow five-zone dossier with %s", (_label, dossier) => {
  it("keeps every card box inside the zone frame that holds it, with padding", () => {
    const measured = measure(laidFrom(dossier, TARGET_WIDTH));
    expect(measured.zones.length).toBeGreaterThanOrEqual(5);
    expect(measured.cards.length).toBeGreaterThanOrEqual(10);
    expectCardsInsideZones(measured);
  });

  it("stacks the cards of one zone on a single column", () => {
    expectSingleColumnPerZone(measure(laidFrom(dossier, TARGET_WIDTH)));
  });

  it("keeps every zone, card and label inside all four viewBox edges", () => {
    expectInsideViewBox(measure(laidFrom(dossier, TARGET_WIDTH)));
  });

  it("keeps the whole drawing, routing channels included, within the narrow width", () => {
    // The open defect of review 420 R2: the column stacked, but the channels
    // of the cross-zone numbered flows were laid outside it, so the drawing
    // stayed 1251 px wide on the owner's dossier and a 390 px phone scaled it
    // to 31 %. The narrow variant may use the gutters beside its 380 px column;
    // it may not grow past the width it declares — and a drawing that cannot
    // (the owner's, see the guard suite below) is refused by
    // `prepareDossierDiagram` rather than shipped scaled down.
    const measured = measure(laidFrom(dossier, TARGET_WIDTH));
    expect(measured.viewBox.x + measured.viewBox.width).toBeLessThanOrEqual(NARROW_BUDGET);
    // Every flow keeps a painted route: no channel is dropped to buy width.
    expect(measured.edges.length).toBe(8);
    for (const edge of measured.edges) expect(edge.points.length).toBeGreaterThanOrEqual(2);
    expectInsideViewBox(measured);
  });

  it("refuses a width too narrow for its own column", () => {
    // The variant announces a width the drawing cannot honour: at 395 px the
    // engine stops restacking and draws the authored five-column grid (2844 px)
    // while the host would paint a 395 px frame. The guard names it instead of
    // painting it scaled down.
    expect(() => laidFrom(dossier, TARGET_WIDTH + 5))
      .toThrowError(/viewbox-over-target-width/);
  });

  it("keeps every zone title inside the frame that paints it", () => {
    expectZoneTitlesInsideFrames(measure(laidFrom(dossier, TARGET_WIDTH)));
  });

  it("places no edge geometry or label on a card it does not attach to", () => {
    expectNoIntrusion(laidFrom(dossier, TARGET_WIDTH));
  });

  it("passes the geometry guard, and the guard still catches a displaced card", () => {
    const laid = laidFrom(dossier, TARGET_WIDTH);
    // The wider-than-requested viewBox is the channel defect: the guard knows
    // the width the variant asked for, and the fix keeps the drawing inside it.
    expect(diagramGeometryDiagnostics(laid.expanded, { targetWidth: TARGET_WIDTH })).toEqual([]);

    // The shipped defect: a card pushed into a second column past its frame.
    const { bounds } = laid.expanded.scene;
    if (bounds === undefined) throw new Error("the laid-out scene carries no bounds");
    const displaced = {
      ...laid.expanded,
      scene: {
        ...laid.expanded.scene,
        nodes: laid.expanded.scene.nodes.map((node) =>
          node.kind === "card" ? { ...node, rect: { ...node.rect, x: node.rect.x + 400 } } : node),
        bounds: { ...bounds, width: bounds.width + 400 },
      },
    };
    const diagnostics = diagramGeometryDiagnostics(displaced);
    expect([...new Set(diagnostics.map((diagnostic) => diagnostic.code))]).toEqual(["card-outside-zone"]);
    // Every card it moved is reported, with the zone that lost it.
    expect(diagnostics.length).toBe(laid.expanded.scene.nodes.filter((node) => node.kind === "card").length);
  });

  it("keeps the same scene accepted on the wide signal", () => {
    // The guard is a narrow-view guard: the desktop layout legitimately scrolls.
    expect(() => laidFrom(dossier)).not.toThrow();
  });

  it("leaves the wide drawing byte-identical", () => {
    // The whole narrow fix is a property of the narrow variant: the desktop
    // variant is pinned by its bytes, so a channel change cannot leak into it.
    const wide = laidFrom(dossier);
    expect(sha256(wide.expanded.svg)).toBe(WIDE_SHA256[_label]!.expanded);
    expect(sha256(wide.folded.svg)).toBe(WIDE_SHA256[_label]!.folded);
  });
});

describe("narrow geometry guard: every edge, and the real refusal branch", () => {
  it("reports a zone past any of the four viewBox edges, not only the right one", () => {
    const laid = laidFrom(DERIVED, TARGET_WIDTH);
    const { bounds } = laid.expanded.scene;
    if (bounds === undefined) throw new Error("the laid-out scene carries no bounds");
    const firstZone = laid.expanded.scene.nodes.find((node) => node.kind === "zone")!;

    const displacedTo = (delta: { readonly dx?: number; readonly dy?: number }) => ({
      ...laid.expanded,
      scene: {
        ...laid.expanded.scene,
        nodes: laid.expanded.scene.nodes.map((node) =>
          node.kind === "zone" && node.occurrence === firstZone.occurrence
            ? { ...node, rect: { ...node.rect, x: node.rect.x + (delta.dx ?? 0), y: node.rect.y + (delta.dy ?? 0) } }
            : node),
      },
    });
    const codesOf = (drawing: ReturnType<typeof displacedTo>) =>
      [...new Set(diagramGeometryDiagnostics(drawing).map((diagnostic) => diagnostic.code))];

    // East: the edge the first guard covered.
    expect(codesOf(displacedTo({ dx: bounds.x + bounds.width }))).toContain("zone-outside-viewbox");
    // West, north, south: a frame painted outside the declared viewport.
    expect(codesOf(displacedTo({ dx: -bounds.width }))).toContain("zone-outside-viewbox");
    expect(codesOf(displacedTo({ dy: -(bounds.y + bounds.height) }))).toContain("zone-outside-viewbox");
    expect(codesOf(displacedTo({ dy: bounds.y + bounds.height }))).toContain("zone-outside-viewbox");
  });

  it("refuses through prepareDossierDiagram when the page width cannot hold the cards", () => {
    // A drawing that cannot stack in the phone budget must refuse, not shrink:
    // drive the real narrow branch with the authored hints fixture.
    const section = sectionOf(AUTHORED);
    const scene = readDossierScene(section.id, section.scene);
    // A target width too small for a single card column: the engine cannot fit
    // the zone frames, so the guard must turn that into a refusal.
    expect(() => prepareDossierDiagram(section.id, section.alt, scene, { targetWidth: 40 }))
      .toThrowError(/does not fit its viewport|refused the scene|reported/i);
  });

  it("reports a drawing wider than the width the variant asked for", () => {
    const laid = laidFrom(DERIVED, TARGET_WIDTH);
    const { bounds } = laid.expanded.scene;
    if (bounds === undefined) throw new Error("the laid-out scene carries no bounds");
    // Review 420 R2: the owner's narrow drawing is 1251 px wide while asking
    // for 390. Widening the box past the asked width, keeping every box
    // inside it, is the channel defect the guard has to name.
    const stretching = (growth: number) => ({
      ...laid.expanded,
      scene: {
        ...laid.expanded.scene,
        bounds: { ...bounds, x: bounds.x - growth / 2, width: bounds.width + growth },
      },
    });
    const inBudget = diagramGeometryDiagnostics(stretching(0), { targetWidth: TARGET_WIDTH });
    expect(inBudget).toEqual([]);
    const codes = [...new Set(diagramGeometryDiagnostics(stretching(300), { targetWidth: TARGET_WIDTH })
      .map((diagnostic) => diagnostic.code))];
    expect(codes).toEqual(["viewbox-over-target-width"]);
    // Without a target width the guard stays the narrower-only check the wide
    // variant already runs: the desktop drawing legitimately scrolls.
    expect(diagramGeometryDiagnostics(stretching(300))).toEqual([]);
  });
});
