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

function a01Input(labelText: string, targetWidth: number) {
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
    expect(zone.rect.width).toBeGreaterThan(1048);
    expect(zone.rect.width - 1048).toBeLessThanOrEqual(0.12 * 1048 + 1e-9);

    // Option A: the (possibly wrapped) label stays on the route, inside the
    // zone border, clear of both cards, whole words preserved.
    expect(label.onRoute).toBe(true);
    expect(label.lines.join(" ")).toBe("inscrit le prêt");
    expect(centreOnPaintedRoute(edge.points, label.box)).toBe(true);
    expect(label.box.x).toBeGreaterThanOrEqual(zone.rect.x);
    expect(label.box.y).toBeGreaterThanOrEqual(zone.rect.y);
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(zone.rect.x + zone.rect.width);
    expect(label.box.y + label.box.height).toBeLessThanOrEqual(zone.rect.y + zone.rect.height);
    for (const card of cards) expect(overlaps(label.box, card.rect)).toBe(false);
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

    // Option A guard: even in fallback the pill stays inside the zone.
    const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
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

    const input = a01Input("inscrit le prêt", 360);
    const laid = layoutScene(input) as SceneLaidOut;
    expect(laid.status).toBe("laid-out");
    // Unwidened a-01 width is 1048 world units (two 460 cards, the 96 gap and
    // 32 of zone padding): its 360 px fit is (360 - 2) / 1048. The light
    // widening unzooms that fit slightly, never below the 0.85 floor.
    const unwidenedFit = (360 - 2) / 1048;
    const ratio = laid.fit.zoom / unwidenedFit;
    expect(ratio).toBeLessThan(1);
    expect(ratio).toBeGreaterThanOrEqual(RESPONSIVE_UNZOOM_FLOOR_RATIO);

    // Text stays at or above the 8 px r7 readability floor at the paint fit.
    const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(360, 800), false);
    if (scene.bounds === undefined) throw new Error("scene without bounds");
    const { zoom } = sceneFit({ bounds: scene.bounds, ...viewportOf(360, 800) });
    const labelCssPx = (scene.overviewEdgeLabelSize ?? 18) * zoom;
    expect(labelCssPx).toBeGreaterThanOrEqual(8);
  });

  // PR #440 r5: the pill border is thicker (link stroke width, 3.5 world units
  // painted inside the box), so the pill outer edge must keep 6 CSS px from every card.
  it.each(VIEWPORTS)("pill outer edge keeps 6 CSS px from both cards at $width px", ({ width, height }) => {
    const input = a01Input("inscrit le prêt", width);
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
  });
});
