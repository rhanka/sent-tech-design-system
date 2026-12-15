import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import {
  connectorPath,
  DEFAULT_EDGE_CORNER_RADIUS,
  parseConnectorPath,
} from "../../src/presentation/connectorPath.js";
import {
  computeNeighborArrivalSpacing,
  extractEdgeArrivalSegment,
  resolveConnectorHead,
  resolveConnectorHeadCssSpec,
} from "../../src/layout/connectorHead.js";
import { layoutScene, resolveSceneAtZoom } from "../../src/presentation/diagramSceneModel.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { nestedZoneFixture } from "../../test-support/nestedZoneFixture.js";
import { hCondInput } from "../layout/dc2a/h-cond.js";
import type { Rect, Vec2 } from "../../src/transform.js";

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

function borderDistance(point: Vec2, rect: Rect): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - rect.x - rect.width);
  const dy = Math.max(rect.y - point.y, 0, point.y - rect.y - rect.height);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(point.x - rect.x, rect.x + rect.width - point.x, point.y - rect.y, rect.y + rect.height - point.y);
}

const foldStates = [
  { label: "unfolded", folded: false },
  { label: "folded", folded: true },
] as const;

/** Builds the v1 architecture scene and its r7 twin for one fold state. */
function hCondFoldState(folded: boolean) {
  const v1Input = hCondInput("architecture", folded);
  const r7Input = {
    ...v1Input,
    view: { ...v1Input.view, presentation: { ...v1Input.view.presentation, anatomy: "v2" as const } },
    presentation: {
      ...v1Input.presentation,
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
    },
  };
  return { v1Input, r7Input };
}

describe("connectorPath — DE-2 rounded elbows", () => {
  it("draws a straight two-point route from exact start dock to exact end dock", () => {
    expect(connectorPath([{ x: 10, y: 20 }, { x: 150, y: 20 }])).toBe("M10 20 L150 20");
    expect(parseConnectorPath("M10 20 L150 20")).toEqual([{ x: 10, y: 20 }, { x: 150, y: 20 }]);
  });

  it("rounds a 90-degree elbow with the default radius of 16 world units and trims only the final L leg when endTrim > 0 (DE3-L2b)", () => {
    expect(DEFAULT_EDGE_CORNER_RADIUS).toBe(16);
    const d = connectorPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ]);
    expect(d).toBe("M0 0 L84 0 Q100 0 100 16 L100 80");
    const parsed = parseConnectorPath(d);
    expect(parsed[0]).toEqual({ x: 0, y: 0 });
    expect(parsed[parsed.length - 1]).toEqual({ x: 100, y: 80 });

    // DE3-L2b: endTrim pulls back only the final L arrival point while keeping every Q bend at untrimmed corners.
    const trimmed = connectorPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ], 16, 20);
    expect(trimmed).toBe("M0 0 L84 0 Q100 0 100 16 L100 60");
  });

  it("caps corner radius at half the shorter adjoining leg so bends never overshoot", () => {
    const d = connectorPath([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 100 },
    ]);
    // Shorter leg is 10 -> radius capped at 5 (not 12).
    expect(d).toBe("M0 0 L5 0 Q10 0 10 5 L10 100");
    const parsed = parseConnectorPath(d);
    expect(parsed[0]).toEqual({ x: 0, y: 0 });
    expect(parsed[parsed.length - 1]).toEqual({ x: 10, y: 100 });
  });

  it("keeps two adjacent bends on a short shared leg strictly non-overlapping", () => {
    // Shared middle leg has length 16 -> both bends cap at 8 and meet seamlessly at (50, 8).
    const d = connectorPath([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 16 },
      { x: 120, y: 16 },
    ]);
    expect(d).toBe("M0 0 L42 0 Q50 0 50 8 Q50 16 58 16 L120 16");
    const parsed = parseConnectorPath(d);
    expect(parsed[0]).toEqual({ x: 0, y: 0 });
    expect(parsed[parsed.length - 1]).toEqual({ x: 120, y: 16 });
  });

  it("simplifies collinear and duplicate waypoints without losing dock endpoints", () => {
    const d = connectorPath([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 60 },
    ]);
    expect(d).toBe("M0 0 L84 0 Q100 0 100 16 L100 60");
  });

  it.each(foldStates)("keeps <polyline> connectors on the v1 architecture scene — $label (REQ-R7-28)", ({ folded }) => {
    const { v1Input } = hCondFoldState(folded);
    const v1Rendered = renderSceneSvg(v1Input);
    expect(v1Rendered.svg).toContain("<polyline data-scene-edge=");
    expect(v1Rendered.svg).not.toContain('data-connector-mode="r7"');
  });

  // The unfolded architecture scene routes 16 edges across 23 nodes: its r7
  // render alone measures 2.9 s on an idle machine (folded twin: 0.17 s). The
  // former single sweep rendered all six scenes inside one test, measured
  // 3.4-4.1 s locally and overran the 10 s default on loaded CI shards
  // (PR #445 shard 5, PR #449 shard 7) with no related change. One scene per
  // test plus this explicit budget keeps ~10x headroom over the measured worst
  // case while still failing a real hang.
  it.each(foldStates)(
    "renders rounded <path> connectors (never <polyline>) touching both docks on r7 architecture scenes — $label (REQ-R7-11)",
    ({ folded }) => {
      const { r7Input } = hCondFoldState(folded);
      const { svg, scene, result } = renderSceneSvg(r7Input);
      expect(svg).not.toContain("<polyline");
      const matches = [...svg.matchAll(/<path data-scene-edge="([^"]+)" data-connector-mode="r7" d="([^"]+)"/g)];
      expect(matches).toHaveLength(scene.edges.length);
      const rects = new Map(scene.nodes.map((node) => [node.occurrence as string, node.rect]));
      let bentCount = 0;
      for (const match of matches) {
        const occurrence = match[1]!;
        const d = match[2]!;
        const edge = scene.edges.find((e) => e.occurrence === occurrence)!;
        expect(d).toBe(connectorPath(edge.points, DEFAULT_EDGE_CORNER_RADIUS, edge.head?.pullbackWorld ?? 0));
        if (d.includes("Q")) bentCount += 1;
        const parsed = parseConnectorPath(d);
        expect(parsed[0]!.x).toBeCloseTo(edge.points[0]!.x, 6);
        expect(parsed[0]!.y).toBeCloseTo(edge.points[0]!.y, 6);
        const targetDock = edge.head?.tip ?? parsed[parsed.length - 1]!;
        expect(targetDock.x).toBeCloseTo(edge.points[edge.points.length - 1]!.x, 6);
        expect(targetDock.y).toBeCloseTo(edge.points[edge.points.length - 1]!.y, 6);
        const relOcc = result.view.relationOccurrences[occurrence as keyof typeof result.view.relationOccurrences]!;
        const ends = [...relOcc.endpoints]
          .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0))
          .map((end) => result.view.portOccurrences[end.occurrence]?.ownerOccurrence ?? end.occurrence);
        expect(borderDistance(parsed[0]!, rects.get(ends[0]!)!)).toBeLessThanOrEqual(0.01);
        expect(borderDistance(targetDock, rects.get(ends[ends.length - 1]!)!)).toBeLessThanOrEqual(0.01);
      }
      expect(bentCount).toBeGreaterThan(0);
    },
    30_000,
  );

  it("re-routes the r7 nested-zone connector with rounded paths touching both docks across a fold round-trip (REQ-R7-11 / REQ-R7-28)", () => {
    const fixture = nestedZoneFixture({ outside: true });
    const view = { ...fixture.view, presentation: { ...fixture.view.presentation, anatomy: "v2" as const } };
    const unfolded = renderSceneSvg({ ...fixture, view, measureLines, collapsed: [] });
    const folded = renderSceneSvg({ ...fixture, view, measureLines, collapsed: [fixture.zones[1]!] });
    expect(unfolded.svg).not.toContain("<polyline");
    expect(folded.svg).not.toContain("<polyline");
    expect(folded.scene.edges).toHaveLength(1);
    const foldedMatch = /<path data-scene-edge="([^"]+)" data-connector-mode="r7" d="([^"]+)"/.exec(folded.svg)!;
    expect(foldedMatch).not.toBeNull();
    const foldedPoints = parseConnectorPath(foldedMatch[2]!);
    expect(foldedPoints[0]!.x).toBeCloseTo(folded.scene.edges[0]!.points[0]!.x, 6);
    expect(foldedPoints[0]!.y).toBeCloseTo(folded.scene.edges[0]!.points[0]!.y, 6);
    const foldedDock = folded.scene.edges[0]!.head?.tip ?? foldedPoints[foldedPoints.length - 1]!;
    expect(foldedDock.x).toBeCloseTo(folded.scene.edges[0]!.points[folded.scene.edges[0]!.points.length - 1]!.x, 6);
    expect(foldedDock.y).toBeCloseTo(folded.scene.edges[0]!.points[folded.scene.edges[0]!.points.length - 1]!.y, 6);
  });

  it("DE3-L2b: computes single-source clamped trimmed arrowheads across zooms 0.30, 0.50, 1.0 without swallowing bends or overlapping 24u neighbours", () => {
    const defSpec = resolveConnectorHeadCssSpec({ emphasis: "default", strokeWidthCss: 3.5 });
    expect([defSpec.lengthCss, defSpec.widthCss, defSpec.pullbackCss]).toEqual([14.8, 12.4, 13.5]);
    const emphSpec = resolveConnectorHeadCssSpec({ emphasis: "emphasis", strokeWidthCss: 5 });
    expect([emphSpec.lengthCss, emphSpec.widthCss, emphSpec.pullbackCss]).toEqual([17.0, 14.3, 15.5]);

    const longElbow = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }];
    for (const paintZoom of [0.30, 0.50, 1.0]) {
      const clearanceZoom = Math.min(0.45, paintZoom);
      const iso = resolveConnectorHead({ points: longElbow, cssSpec: defSpec, cornerRadius: 16, clearanceZoom })!;
      expect(iso).toBeDefined();
      expect(iso.tip).toEqual({ x: 100, y: 200 });
      expect(iso.widthWorld).toBeCloseTo(12.4 / clearanceZoom, 3);
      expect(iso.pullbackWorld).toBeLessThanOrEqual(200 - 16 - 1 + 1e-6);

      // Neighbour track separated by 24 u must clamp width <= 22 u so parallel heads never touch.
      const packed = resolveConnectorHead({
        points: longElbow,
        cssSpec: emphSpec,
        cornerRadius: 16,
        clearanceZoom,
        neighborSpacing: 24,
      })!;
      expect(packed.widthWorld).toBeLessThanOrEqual(22 + 1e-6);
    }

    // Short last leg (40 u with r=16): head length + pullback never swallows the Q bend!
    const shortElbow = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }];
    const clampedShort = resolveConnectorHead({
      points: shortElbow,
      cssSpec: emphSpec,
      cornerRadius: 16,
      clearanceZoom: 0.30,
    })!;
    expect(clampedShort.lengthWorld).toBeLessThanOrEqual(40 - 16 - 1 + 1e-6);
    expect(clampedShort.pullbackWorld).toBeLessThanOrEqual(40 - 16 - 1 + 1e-6);
    const shortPath = connectorPath(shortElbow, 16, clampedShort.pullbackWorld);
    expect(shortPath).toContain("Q100 0 100 16");
  });

  it("keeps unconstrained head width on desktop when two opposing arrivals are 40 apart longitudinally and 8 apart perpendicularly", () => {
    const defSpec = resolveConnectorHeadCssSpec({ emphasis: "default", strokeWidthCss: 3.5 });
    const clearanceZoom = 0.45;
    const edgeA = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const edgeB = [{ x: 160, y: 8 }, { x: 60, y: 8 }];
    const arrivalA = extractEdgeArrivalSegment("a", edgeA, 16)!;
    const arrivalB = extractEdgeArrivalSegment("b", edgeB, 16)!;

    // Desktop default (includeOpposing = false): opposing arrivals never clamp head width.
    const desktopSpacing = computeNeighborArrivalSpacing(arrivalA, [arrivalA, arrivalB]);
    expect(desktopSpacing).toBe(Infinity);
    const desktopHead = resolveConnectorHead({
      points: edgeA,
      cssSpec: defSpec,
      cornerRadius: 16,
      clearanceZoom,
      neighborSpacing: desktopSpacing,
    })!;
    expect(desktopHead.widthWorld).toBeCloseTo(defSpec.widthCss / clearanceZoom, 3);

    // Portrait (includeOpposing = true): opposing arrivals in the narrow gap clamp to 8 - 2 = 6.
    const portraitSpacing = computeNeighborArrivalSpacing(arrivalA, [arrivalA, arrivalB], undefined, true);
    expect(portraitSpacing).toBe(8);
    const portraitHead = resolveConnectorHead({
      points: edgeA,
      cssSpec: defSpec,
      cornerRadius: 16,
      clearanceZoom,
      neighborSpacing: portraitSpacing,
    })!;
    expect(portraitHead.widthWorld).toBe(6);

    // End-to-end diagramSceneModel gate: opposing arrivals on desktop stay unconstrained
    // while portrait (result.fit.narrowCards) clamps head width.
    const { r7Input } = hCondFoldState(false);
    const desktopLayout = layoutScene({ ...r7Input, targetWidth: 1440 });
    expect(desktopLayout.status).toBe("laid-out");
    if (desktopLayout.status === "laid-out") {
      expect(desktopLayout.fit.narrowCards).toBeUndefined();
      const occIds = Object.keys(desktopLayout.view.relationOccurrences).sort();
      expect(occIds.length).toBeGreaterThanOrEqual(2);
      const firstId = occIds[0]!;
      const secondId = occIds[1]!;
      const patchedView = {
        ...desktopLayout.view,
        relationOccurrences: {
          ...desktopLayout.view.relationOccurrences,
          [firstId]: { ...desktopLayout.view.relationOccurrences[firstId]!, waypoints: edgeA, arrowhead: "arrow" as const },
          [secondId]: { ...desktopLayout.view.relationOccurrences[secondId]!, waypoints: edgeB, arrowhead: "arrow" as const },
        },
      };
      const desktopScene = resolveSceneAtZoom(
        { ...desktopLayout, view: patchedView },
        r7Input,
        desktopLayout.fit.zoom,
      );
      const desktopEdge = desktopScene.edges.find((e) => e.occurrence === firstId)!;
      expect(desktopEdge.head?.widthWorld).toBeCloseTo(
        defSpec.widthCss / desktopLayout.fit.zoom,
        3,
      );

      const portraitScene = resolveSceneAtZoom(
        { ...desktopLayout, fit: { ...desktopLayout.fit, narrowCards: true }, view: patchedView },
        r7Input,
        desktopLayout.fit.zoom,
      );
      const portraitEdge = portraitScene.edges.find((e) => e.occurrence === firstId)!;
      expect(portraitEdge.head?.widthWorld).toBe(6);
    }
  });
});
