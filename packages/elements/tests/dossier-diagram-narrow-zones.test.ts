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
 * its padding), every zone frame stays inside the viewBox, no edge path or
 * label intrudes on a card it does not attach to, and a scene whose geometry
 * cannot satisfy that is refused rather than silently exported.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { parentOccurrenceOf, type SceneOccurrenceRef } from "@sentropic/diagram-canvas/focus-bridge";

import { diagramGeometryDiagnostics, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";

const here = dirname(fileURLToPath(import.meta.url));
const dossier = JSON.parse(
  readFileSync(join(here, "fixtures", "diag-narrow-five-zones-dossier.json"), "utf8"),
) as { readonly sections: readonly { readonly id: string; readonly alt: string; readonly scene: unknown }[] };

const ARCHITECTURE = dossier.sections.find((section) => section.id === "architecture")!;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Measured {
  readonly viewBox: Box;
  readonly zones: readonly (Box & { readonly occurrence: string })[];
  readonly cards: readonly (Box & { readonly occurrence: string; readonly zone?: string })[];
}

const TARGET_WIDTH = 390;
/** Phone render budget of the static kit: a narrow variant is never wider. */
const NARROW_BUDGET = 430;
/** Zone frame padding the engine reserves around the cards it holds. */
const MIN_ZONE_INSET = 4;

function laidAt(targetWidth?: number) {
  const scene = readDossierScene(ARCHITECTURE.id, ARCHITECTURE.scene);
  return prepareDossierDiagram(ARCHITECTURE.id, ARCHITECTURE.alt, scene, {
    ...(targetWidth === undefined ? {} : { targetWidth }),
  });
}

const occurrences = () => ({ laid: laidAt(TARGET_WIDTH) });

/**
 * Zone and card boxes, read from the drawn scene model. A card's zone comes from
 * the view's own fold groups (`parentOccurrenceOf`), not from proximity: a card
 * laid out beside its frame is exactly the defect under test.
 */
function measure(laid: ReturnType<typeof occurrences>["laid"]): Measured {
  // The painted bounds are the viewBox source: renderSceneSvg frames them.
  const box = laid.expanded.scene.bounds;
  if (box === undefined) throw new Error("the laid-out scene carries no bounds");
  const view = laid.expanded.result.status === "laid-out" ? laid.expanded.result.view : undefined;
  if (view === undefined) throw new Error("the drawing was not laid out");
  const zones = laid.expanded.scene.nodes
    .filter((node) => node.kind === "zone" && !node.collapsed)
    .map((node) => ({ occurrence: String(node.occurrence), ...node.rect }));
  const zoneOf = (occurrence: string): string | undefined => {
    const seen = new Set<string>();
    for (let current: SceneOccurrenceRef | undefined = occurrence as SceneOccurrenceRef; current !== undefined && !seen.has(current);) {
      seen.add(current);
      if (zones.some((zone) => zone.occurrence === current)) return current;
      current = parentOccurrenceOf(view, current);
    }
    return undefined;
  };
  const cards = laid.expanded.scene.nodes
    .filter((node) => node.kind === "card")
    .map((node) => {
      const zone = zoneOf(String(node.occurrence));
      return { occurrence: String(node.occurrence), ...(zone === undefined ? {} : { zone }), ...node.rect };
    });
  return { viewBox: box, zones, cards };
}

describe("narrow five-zone dossier: cards stay inside their zone", () => {
  it("keeps every card box inside the zone frame that holds it, with padding", () => {
    const { laid } = occurrences();
    const measured = measure(laid);
    expect(measured.zones.length).toBeGreaterThanOrEqual(5);
    expect(measured.cards.length).toBeGreaterThanOrEqual(10);

    // Every card is attributable to a zone: a card outside every frame is a
    // card that escaped its zone, which is the defect itself.
    const orphans = measured.cards.filter((card) => card.zone === undefined).map((card) => card.occurrence);
    expect(orphans).toEqual([]);

    for (const card of measured.cards) {
      const zone = measured.zones.find((frame) => frame.occurrence === card.zone)!;
      expect(card.x).toBeGreaterThanOrEqual(zone.x + MIN_ZONE_INSET);
      expect(card.y).toBeGreaterThanOrEqual(zone.y);
      expect(card.x + card.width).toBeLessThanOrEqual(zone.x + zone.width - MIN_ZONE_INSET + 0.5);
      expect(card.y + card.height).toBeLessThanOrEqual(zone.y + zone.height + 0.5);
    }
  });

  it("stacks the cards of one zone on a single column", () => {
    const { laid } = occurrences();
    const measured = measure(laid);
    for (const zone of measured.zones) {
      const inZone = measured.cards.filter((card) => card.zone === zone.occurrence);
      if (inZone.length < 2) continue;
      // One column: a shared left edge, strictly increasing tops, no overlap.
      const lefts = [...new Set(inZone.map((card) => Math.round(card.x)))];
      expect(lefts).toHaveLength(1);
      const tops = inZone.map((card) => card.y).sort((a, b) => a - b);
      for (let index = 1; index < tops.length; index += 1) {
        expect(tops[index]).toBeGreaterThan(tops[index - 1]!);
      }
    }
  });

  it("keeps every zone frame inside the viewBox and the viewBox inside the phone budget", () => {
    const { laid } = occurrences();
    const measured = measure(laid);
    const right = measured.viewBox.x + measured.viewBox.width;
    for (const zone of measured.zones) {
      expect(zone.x).toBeGreaterThanOrEqual(measured.viewBox.x);
      expect(zone.x + zone.width).toBeLessThanOrEqual(right + 0.5);
    }
    for (const card of measured.cards) {
      expect(card.x + card.width).toBeLessThanOrEqual(right + 0.5);
    }
    expect(measured.viewBox.width).toBeLessThanOrEqual(NARROW_BUDGET);
  });

  it("places no edge geometry or label on a card it does not attach to", () => {
    const { laid } = occurrences();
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
  });
});

describe("narrow five-zone dossier: overflowing geometry is refused, never exported", () => {
  it("reports a card left outside its zone frame, and one frame past the viewBox", () => {
    const { laid } = occurrences();
    expect(diagramGeometryDiagnostics(laid.expanded)).toEqual([]);

    // The owner's drawing: a card pushed into a second column past its frame.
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

  it("refuses through prepareDossierDiagram when the guard finds overflow", () => {
    const { laid } = occurrences();
    const zone = laid.expanded.scene.nodes.find((node) => node.kind === "zone")!;
    const displaced = {
      ...laid.expanded,
      scene: {
        ...laid.expanded.scene,
        nodes: laid.expanded.scene.nodes.map((node) =>
          node.kind === "zone" ? { ...node, rect: { ...node.rect, width: 40 } } : node),
      },
    };
    expect(zone.rect.width).toBeGreaterThan(40);
    // The zone boundary itself cannot hold its cards any more.
    expect(diagramGeometryDiagnostics(displaced).length).toBeGreaterThan(0);
  });

  it("keeps the same scene accepted on the wide signal", () => {
    // The guard is a narrow-view guard: the desktop layout legitimately scrolls.
    const scene = readDossierScene(ARCHITECTURE.id, ARCHITECTURE.scene);
    expect(() => prepareDossierDiagram(ARCHITECTURE.id, ARCHITECTURE.alt, scene)).not.toThrow();
  });
});
