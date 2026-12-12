import { describe, expect, it } from "vitest";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene,
  resolveSceneAtPaintZoom,
  sceneFit,
  type SceneLaidOut,
} from "../../src/presentation/diagramSceneModel.js";
import {
  RESPONSIVE_UNZOOM_FLOOR_RATIO,
  STRAIGHT_LABEL_MAX_EXTRA_GAP,
  STRAIGHT_LABEL_MAX_ZONE_GROWTH_RATIO,
  responsiveUnzoomAllowed,
} from "../../src/layout/types.js";

const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};

interface A01Options {
  /**
   * Owner ruling of 12/12 (Rule A): the r7 label box and its readability floor
   * belong to the scenes that ask for r7. `arrowhead: "arrow"` is the default
   * head, so the opt-in adds the contract and changes no geometry.
   */
  readonly r7?: boolean;
}

function a01Input(labelText: string, targetWidth: number, options: A01Options = {}) {
  const document = {
    documentId: "document:arch", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: ["generic@2"], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
    entities: {
      "entity:atelier": { id: "entity:atelier", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Atelier" } } },
      "entity:guichet": { id: "entity:guichet", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Guichet" } } },
      "entity:registre": { id: "entity:registre", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Registre" } } },
    },
    relations: {
      "relation:atelier.guichet": { id: "relation:atelier.guichet", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:guichet" }], attributes: {} },
      "relation:atelier.registre": { id: "relation:atelier.registre", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:registre" }], attributes: {} },
      "relation:guichet.registre": { id: "relation:guichet.registre", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:guichet" }, { role: "target", target: "entity:registre" }], attributes: { label: { kind: "text", value: labelText } } },
    },
  };
  const presentation = {
    align: "left",
    entities: {
      "occurrence:e.guichet": { form: "card", text: { kicker: "PORTAIL", title: "Guichet", body: "Reçoit la demande de prêt" } },
      "occurrence:e.registre": { form: "card", text: { kicker: "APPLICATION", title: "Registre", body: "Inscrit la réservation" } },
      "occurrence:e.atelier": { form: "container", text: { kicker: "ATELIER", subtitle: "Atelier" } },
    },
    ...(options.r7 === true ? { relations: { "occurrence:r.guichet.registre": { arrowhead: "arrow" } } } : {}),
  };
  return {
    document: document as never,
    presentation: presentation as never,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    collapsed: [] as never,
    targetWidth,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    metrics: THEME_METRICS,
  };
}

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 412, height: 915 },
  { width: 1440, height: 900 },
] as const;

const viewportOf = (width: number, height: number) => (
  { viewWidth: width, windowHeight: height, portrait: false, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false }
);

/** The blanket a-01 pill, measured on the DC-2a reference at every width: the
 * label sat under the route, one line, pinned to the layout zoom. */
const BLANKET_BOX = { x: 480.04, y: 351.263889, width: 117.42, height: 22 };

/**
 * The r7 a-01 pill per width, measured independently of the code under test:
 * the wrapped box on the route, one entry per `at()` width.
 */
const R7_BOXES = new Map<number, { lines: readonly string[]; overview: number | undefined; box: typeof BLANKET_BOX }>([
  [360, { lines: ["inscrit", "le", "prêt"], overview: 24.59375, box: { x: 498.422778, y: 194.1875, width: 80.654445, height: 98.375 } }],
  [412, { lines: ["inscrit", "le prêt"], overview: 21.484375, box: { x: 495.091284, y: 214.729167, width: 73.817433, height: 57.291667 } }],
  [1440, { lines: ["inscrit le", "prêt"], overview: undefined, box: { x: 491.617328, y: 219.375, width: 80.765344, height: 48 } }],
]);

const expectBox = (actual: typeof BLANKET_BOX, expected: typeof BLANKET_BOX) => {
  expect(actual.x).toBeCloseTo(expected.x, 3);
  expect(actual.y).toBeCloseTo(expected.y, 3);
  expect(actual.width).toBeCloseTo(expected.width, 3);
  expect(actual.height).toBeCloseTo(expected.height, 3);
};

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const centreOnPaintedRoute = (points: readonly { x: number; y: number }[], box: { x: number; y: number; width: number; height: number }) => {
  const painted = parseConnectorPath(connectorPath(points, 16));
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return painted.slice(1).some((b, index) => {
    const a = painted[index]!;
    return (a.y === b.y && Math.abs(cy - a.y) <= 0.5 && cx >= Math.min(a.x, b.x) - 0.5 && cx <= Math.max(a.x, b.x) + 0.5)
      || (a.x === b.x && Math.abs(cx - a.x) <= 0.5 && cy >= Math.min(a.y, b.y) - 0.5 && cy <= Math.max(a.y, b.y) + 0.5);
  });
};

/** Gap between two rects along either axis (0 when they touch, negative when they overlap). */
const rectGap = (a: { x: number; y: number; width: number; height: number }, b: typeof a): number =>
  Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));

const isStraight = (points: readonly { x: number; y: number }[]): boolean =>
  points.length >= 2 && (points.every((p) => p.y === points[0]!.y) || points.every((p) => p.x === points[0]!.x));

describe("owner r3: A then D in the Atelier zone (a-01)", () => {
  it("states the chosen budgets", () => {
    // RD-26 O-2 §4 supersedes the r3 +48/12% budget (constants retained for
    // API compatibility); the responsive unzoom floor still applies.
    expect(STRAIGHT_LABEL_MAX_EXTRA_GAP).toBe(48);
    expect(STRAIGHT_LABEL_MAX_ZONE_GROWTH_RATIO).toBe(0.12);
    expect(RESPONSIVE_UNZOOM_FLOOR_RATIO).toBe(0.85);
  });

  it.each(VIEWPORTS)("straight link, label inside the zone, no detour at $width px", ({ width, height }) => {
    const input = a01Input("inscrit le prêt", width);
    const laid = layoutScene(input) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    expect(laid.warnings.map((warning) => warning.code)).not.toContain("label-spacing-budget-exhausted");
    expect(laid.warnings.map((warning) => warning.code)).not.toContain("channel-unresolved");

    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(width, height), false);
    const edge = scene.edges.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    const zone = scene.nodes.find((node) => String(node.occurrence).includes("atelier"))!;
    const cards = scene.nodes.filter((node) => node.kind === "card");

    // Straight: two points on one horizontal run, no bayonet legs.
    expect(edge.points.length).toBe(2);
    expect(isStraight(edge.points)).toBe(true);
    expect(edge.points[0]!.y).toBe(edge.points[1]!.y);

    // The gap widened lightly (96 -> within +48) and the zone grew with it.
    const gap = Math.abs(edge.points[1]!.x - edge.points[0]!.x);
    expect(gap).toBeGreaterThan(96);
    expect(gap).toBeLessThanOrEqual(96 + STRAIGHT_LABEL_MAX_EXTRA_GAP);
    expect(zone.rect.width).toBeCloseTo(1077.5, 6);
    expect(zone.rect.width - 1048).toBeLessThanOrEqual(0.12 * 1048 + 1e-9);

    // Rule A (owner ruling of 12/12): a-01 authors no connector style, so it
    // does not ask for r7 and keeps its own recorded label box — the measured
    // one-line label of the DC-2a reference, clear of both cards, never a pill
    // on the route.
    expect(scene.r7LabelContract).toBe(false);
    expect(scene.overviewEdgeLabelSize).toBeUndefined();
    expect(label.onRoute).toBeUndefined();
    expect(label.lines).toEqual(["inscrit le prêt"]);
    expectBox(label.box, BLANKET_BOX);
    for (const card of cards) expect(overlaps(label.box, card.rect)).toBe(false);
  });

  it.each(VIEWPORTS)("r7 opt-in: wrapped pill centred on the route inside the zone at $width px", ({ width, height }) => {
    const expected = R7_BOXES.get(width)!;
    const input = a01Input("inscrit le prêt", width, { r7: true });
    const laid = layoutScene(input) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    expect(laid.warnings.map((warning) => warning.code)).not.toContain("label-spacing-budget-exhausted");

    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(width, height), false);
    const edge = scene.edges.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    const zone = scene.nodes.find((node) => String(node.occurrence).includes("atelier"))!;

    // The opt-in adds the contract, not the route: the same straight link and
    // the same widened zone as the blanket fixture.
    expect(scene.r7LabelContract).toBe(true);
    expect(edge.points.length).toBe(2);
    expect(isStraight(edge.points)).toBe(true);
    expect(zone.rect.width).toBeCloseTo(1077.5, 6);

    // Option A: the wrapped label stays on the route, inside the zone border,
    // clear of both cards, whole words preserved.
    expect(label.onRoute).toBe(true);
    expect(label.lines).toEqual(expected.lines);
    expect(label.lines.join(" ")).toBe("inscrit le prêt");
    expect(scene.overviewEdgeLabelSize === undefined ? undefined : scene.overviewEdgeLabelSize).toBe(expected.overview);
    if (expected.overview !== undefined) expect(scene.overviewEdgeLabelSize).toBeCloseTo(expected.overview, 6);
    expectBox(label.box, expected.box);
    expect(centreOnPaintedRoute(edge.points, label.box)).toBe(true);
    expect(label.box.x).toBeGreaterThanOrEqual(zone.rect.x);
    expect(label.box.y).toBeGreaterThanOrEqual(zone.rect.y);
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(zone.rect.x + zone.rect.width);
    expect(label.box.y + label.box.height).toBeLessThanOrEqual(zone.rect.y + zone.rect.height);
    for (const card of scene.nodes.filter((node) => node.kind === "card")) {
      expect(overlaps(label.box, card.rect), String(card.occurrence)).toBe(false);
    }
  });

  it("keeps the layout deterministic", () => {
    const first = layoutScene(a01Input("inscrit le prêt", 1440)) as SceneLaidOut;
    const second = layoutScene(a01Input("inscrit le prêt", 1440)) as SceneLaidOut;
    const digest = (laid: SceneLaidOut) => JSON.stringify({
      view: laid.view.entityOccurrences,
      relations: laid.view.relationOccurrences,
      labelBoxes: laid.labelBoxes,
      warnings: laid.warnings.map((warning) => warning.code),
    });
    expect(digest(second)).toBe(digest(first));
  });

  it("falls back to the detour with a diagnostic when the budget cannot pay", () => {
    const input = a01Input("inscrit le prêt à la maison de retraite prolongée", 1440);
    const laid = layoutScene(input) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    const warning = laid.warnings.find((candidate) => candidate.code === "label-spacing-budget-exhausted");
    expect(warning).toBeDefined();
    expect(warning!.refs).toEqual(["occurrence:r.guichet.registre"]);
    // RD-26 O-2 §4: the +48 budget is superseded; only the absolute 240 cap
    // remains, and this label needs more than that.
    expect(warning!.details?.reason).toBe("axis-cap");
    expect(Number(warning!.details?.neededGap)).toBeGreaterThan(240);
    expect(Number(warning!.details?.extraGap)).toBeGreaterThan(240 - Number(warning!.details?.currentGap));
    expect(Number(warning!.details?.maxExtraGap)).toBeLessThanOrEqual(240);

    // Current routing stands: the gap is unwidened and the route detours.
    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(1440, 900), false);
    const edge = scene.edges.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    expect(isStraight(edge.points)).toBe(false);
    const zone = scene.nodes.find((node) => String(node.occurrence).includes("atelier"))!;
    expect(zone.rect.width).toBe(1048);

    // Rule A: the blanket fallback keeps the measured two-line label under the
    // detour; it overhangs its zone by ~10 units, which the r7 treatment below
    // is the one that forbids.
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    expect(scene.r7LabelContract).toBe(false);
    expect(label.lines).toEqual(["inscrit le prêt à la maison de retraite", "prolongée"]);
    expectBox(label.box, { x: 329.236011, y: 377.263889, width: 323.527978, height: 44 });
    expect(label.box.y + label.box.height).toBeGreaterThan(zone.rect.y + zone.rect.height);
  });

  it("keeps the r7 pill inside its zone on the fallback route", () => {
    const input = a01Input("inscrit le prêt à la maison de retraite prolongée", 1440, { r7: true });
    const laid = layoutScene(input) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(1440, 900), false);
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    const zone = scene.nodes.find((node) => String(node.occurrence).includes("atelier"))!;
    expect(scene.r7LabelContract).toBe(true);
    expect(label.onRoute).toBe(true);
    expect(label.lines.join(" ")).toBe("inscrit le prêt à la maison de retraite prolongée");
    // Option A guard: even in fallback the pill stays inside the zone.
    expect(label.box.x).toBeGreaterThanOrEqual(zone.rect.x);
    expect(label.box.y).toBeGreaterThanOrEqual(zone.rect.y);
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(zone.rect.x + zone.rect.width);
    expect(label.box.y + label.box.height).toBeLessThanOrEqual(zone.rect.y + zone.rect.height);
  });

  it("holds the responsive unzoom floor at 360 px with readable text", () => {
    // Pure floor: at or above 0.85x the unwidened fit is allowed, below is not.
    expect(responsiveUnzoomAllowed(0.34, 0.34 * RESPONSIVE_UNZOOM_FLOOR_RATIO)).toBe(true);
    expect(responsiveUnzoomAllowed(0.34, 0.34 * 0.84)).toBe(false);
    expect(responsiveUnzoomAllowed(0, 0.3)).toBe(false);

    const blanket = a01Input("inscrit le prêt", 360);
    const laid = layoutScene(blanket) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    // Unwidened a-01 width is 1048 world units (two 460 cards, the 96 gap and
    // 32 of zone padding): its 360 px fit is (360 - 2) / 1048. The light
    // widening unzooms that fit slightly, never below the 0.85 floor.
    const unwidenedFit = (360 - 2) / 1048;
    const ratio = laid.fit.zoom / unwidenedFit;
    expect(ratio).toBeLessThan(1);
    expect(ratio).toBeGreaterThanOrEqual(RESPONSIVE_UNZOOM_FLOOR_RATIO);

    // Text stays at or above the 8 px r7 readability floor at the paint fit —
    // an r7 promise, so the scene must ask for r7 (owner ruling of 12/12).
    const input = a01Input("inscrit le prêt", 360, { r7: true });
    const r7Laid = layoutScene(input) as SceneLaidOut;
    const scene = resolveSceneAtPaintZoom(r7Laid, input, viewportOf(360, 800), false);
    if (scene.bounds === undefined) throw new Error("scene without bounds");
    const { zoom } = sceneFit({ bounds: scene.bounds, ...viewportOf(360, 800) });
    const labelCssPx = (scene.overviewEdgeLabelSize ?? 18) * zoom;
    expect(labelCssPx).toBeGreaterThanOrEqual(8);
    expect(labelCssPx).toBeLessThan(8.3);
  });

  // PR #440 r5: the pill border is thicker (link stroke width, 3.5 world units
  // painted inside the box), so the pill outer edge must keep 6 CSS px from every card.
  it.each(VIEWPORTS)("pill outer edge keeps 6 CSS px from both cards at $width px", ({ width, height }) => {
    const input = a01Input("inscrit le prêt", width, { r7: true });
    const laid = layoutScene(input) as SceneLaidOut;
    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(width, height), false);
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
    if (scene.bounds === undefined) throw new Error("scene without bounds");
    const { zoom } = sceneFit({ bounds: scene.bounds, ...viewportOf(width, height) });
    for (const card of scene.nodes.filter((node) => node.kind === "card")) {
      const gap = rectGap(label.box, card.rect);
      // Wrap, then less padding, then (last resort) no pill border.
      if (label.bare !== true) expect(gap * zoom, String(card.occurrence)).toBeGreaterThanOrEqual(6);
      else expect(gap, "bare pill never overlaps a card").toBeGreaterThan(0);
    }
    // Recorded gaps, in CSS px, at the paint fit: the wrap keeps its distance
    // at every width the owner listed.
    const recorded = new Map<number, readonly [number, number]>([
      [360, [7.444362, 7.444362]], [412, [7.254688, 12.384688]], [1440, [9.682743, 18.052743]],
    ]).get(width)!;
    const cards = scene.nodes.filter((node) => node.kind === "card");
    cards.forEach((card, index) => {
      expect(rectGap(label.box, card.rect) * zoom).toBeCloseTo(recorded[index]!, 3);
    });
  });
});
