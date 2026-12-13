import { describe, expect, it } from "vitest";
import { distanceToPolyline } from "../../src/geometry.js";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { connectorStrokeWidth } from "../../src/presentation/connectorStyle.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure, type CardLineMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, sceneFit, type SceneLaidOut } from "../../src/presentation/diagramSceneModel.js";
import { fixture } from "../../../../tools/diagram-first-paint/fixtures.js";
import {
  connectorFindings,
  exposedSegments,
  headOverlapFindings,
  roundedElbowFindings,
  segmentInterval,
  sharedTrackCovers,
} from "../../../../tools/diagram-first-paint/geometry.mjs";
import { expectedLegendStyles, foldTargets } from "../../../../tools/diagram-first-paint/scenes.js";

const THEME_METRICS = {
  containerPadding: 16,
  zoneGutter: 96,
  gapMin: 96,
  gapMinBlock: 72,
  gapBase: 64,
  gapBaseBlock: 8,
  trackSpacing: 14,
  trackSpacingBlock: 7,
  routeSpacing: 24,
  routeBorderClearance: 15,
  labelBand: 30,
  gapMax: 240,
  bundleLabelMaxWidth: 320,
  labelMargin: 4,
  edgeCornerRadius: 16,
  linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5,
  linkEmphasisStrokeWidth: 5,
  edgeLabelSize: 18,
};

function segmentDistance(
  box: { left: number; top: number; right: number; bottom: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
) {
  if (segmentInterval(box, a, b) !== undefined) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const pointToBox = (p: { x: number; y: number }) =>
    Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right), Math.max(box.top - p.y, 0, p.y - box.bottom));
  const pointToSegment = (x: number, y: number) => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  return Math.min(pointToBox(a), pointToBox(b), ...[box.left, box.right].flatMap(x => [box.top, box.bottom].map(y => pointToSegment(x, y))));
}

function checkFirstPaintCase(
  name: string,
  width: number,
  height: number,
  collapsedOverride?: string[],
  edgeLabelSizeOverride?: number,
  measureLinesOverride?: ReturnType<typeof cardLineMeasurer>,
) {
  const f = fixture(name) as Record<string, unknown>;
  const measureLines = measureLinesOverride ?? cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const metrics = edgeLabelSizeOverride ? { ...THEME_METRICS, edgeLabelSize: edgeLabelSizeOverride } : THEME_METRICS;
  const viewWidth = width === 390 ? 374 : 1424;
  const targetWidth = (f.hints as { composition?: unknown } | undefined)?.composition !== undefined && width === 390
    ? undefined
    : viewWidth;
  const collapsed = collapsedOverride ?? (f.defaultFolds as string[] | undefined) ?? [];
  const input = {
    document: f.document as never,
    view: f.view as never,
    presentation: f.presentation as never,
    hints: f.hints as never,
    registry: f.registry as never,
    bindings: f.bindings as never,
    collapsed: collapsed as never,
    ...(targetWidth === undefined ? {} : { targetWidth }),
    measureLines,
    metrics,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  expect(laid.status, `${name} refused`).toBe("laid-out");
  const viewport = {
    viewWidth,
    windowHeight: height - 50,
    portrait: laid.fit.narrowCards === true,
    maxDisplayScale: 0.62,
    minReadableScale: 0.30,
    fitToWindow: name.startsWith("r7-"),
  };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  expect(scene.bounds, `${name} ${width}x${height} bounds`).toBeDefined();
  if (!scene.bounds) return;
  if (name === "h2-aspect-16-9" && (collapsedOverride?.length ?? 0) === 0) {
    const ratio = scene.bounds.width / scene.bounds.height;
    expect(ratio, `${name} ${width}x${height} nominal ratio`).toBeGreaterThanOrEqual(1.742);
    expect(ratio, `${name} ${width}x${height} nominal ratio`).toBeLessThanOrEqual(1.867);
  }
  const scale = sceneFit({ bounds: scene.bounds, ...viewport }).zoom;
  const nodes = scene.nodes.map(n => ({
    id: String(n.occurrence),
    left: n.rect.x,
    top: n.rect.y,
    right: n.rect.x + n.rect.width,
    bottom: n.rect.y + n.rect.height,
  }));
  const occluders = [
    ...scene.nodes
      .filter(n => n.kind !== "zone" || n.collapsed)
      .map(n => ({ left: n.rect.x + 8, top: n.rect.y + 8, right: n.rect.x + n.rect.width - 8, bottom: n.rect.y + n.rect.height - 8 })),
    ...scene.connectorCutouts.map(c => ({ left: c.x, top: c.y, right: c.x + c.width, bottom: c.y + c.height })),
  ];
  const paths = scene.edges.map(e => {
    const sw = scene.r7Connectors ? connectorStrokeWidth(e, metrics) : 1.5;
    return {
      id: String(e.occurrence),
      combCarrier: e.combCarrier,
      d: connectorPath(e.points, scene.r7Connectors ? metrics.edgeCornerRadius : 0, e.head?.pullbackWorld),
      pullbackWorld: e.head?.pullbackWorld ?? 0,
      nonScaling: !scene.r7Connectors,
      stroke: sw / 2,
      strokeWidthCss: sw,
      emphasis: e.emphasis ?? "default",
      arrowhead: e.arrowhead ?? "arrow",
      points: e.points,
    };
  });
  const errors: string[] = [];
  for (const d of connectorFindings({ paths, labels: scene.labels.map(l => String(l.occurrence)), nodes, occluders, tolerance: 1 })) {
    errors.push(`connector: ${d}`);
  }
  const styles = expectedLegendStyles(collapsedOverride?.length === 1 ? `${name}--folded:${collapsedOverride[0]}` : name);
  if (styles !== null && styles.length > 0) {
    for (const d of roundedElbowFindings({ paths, maxRadius: 16 })) errors.push(`elbow: ${d}`);
    for (const d of headOverlapFindings({
      heads: scene.edges.flatMap(e => e.head ? [{ id: String(e.occurrence), left: e.head.box.x, top: e.head.box.y, right: e.head.box.x + e.head.box.width, bottom: e.head.box.y + e.head.box.height }] : []),
    })) errors.push(`head: ${d}`);
  }
  const visiblePaths = paths.map(p => ({
    ...p,
    segments: p.points.slice(1).flatMap((pt, i) => exposedSegments(p.points[i]!, pt, occluders, p.stroke)),
  }));
  const strokeReserveScale = Math.min(1, scale / 0.45);
  for (const lbl of scene.labels) {
    if (scene.r7Connectors && !lbl.erd) {
      expect(lbl.leader, `${lbl.occurrence} leader`).toBeUndefined();
      const own = scene.edges.find(e => e.occurrence === lbl.occurrence)!;
      const painted = parseConnectorPath(connectorPath(own.points, metrics.edgeCornerRadius, own.head?.pullbackWorld));
      const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
      expect(distanceToPolyline(centre, painted), `${lbl.occurrence} on painted path`).toBeLessThan(0.5);
    }
    const ownVis = visiblePaths.find(p => p.id === String(lbl.occurrence));
    const box = { left: lbl.box.x, top: lbl.box.y, right: lbl.box.x + lbl.box.width, bottom: lbl.box.y + lbl.box.height };
    for (const p of visiblePaths) {
      if (p === ownVis) continue;
      const strokeShortfall = p.nonScaling ? p.stroke * (1 - strokeReserveScale) : 0;
      const minGap = Math.max(0, metrics.labelMargin * scale - strokeShortfall);
      for (const [a, b] of p.segments) {
        const dist = (segmentDistance(box, a, b) - p.stroke) * scale;
        if (dist + 1 / 64 < minGap) {
          if (ownVis?.combCarrier !== undefined && ownVis.combCarrier === p.combCarrier) {
            const reach = (minGap / scale) + p.stroke;
            if (sharedTrackCovers({ left: box.left - reach, top: box.top - reach, right: box.right + reach, bottom: box.bottom + reach }, a, b, ownVis.segments, 1 / 64)) continue;
          }
          errors.push(`${lbl.occurrence} clearance ${dist.toFixed(3)} < ${minGap.toFixed(3)} at ${p.id}`);
        }
      }
    }
  }
  expect(errors, errors.join("\n")).toEqual([]);
}

/**
 * RD-26 r6: the shipped theme documents a 33 px body line box at a 24 px
 * font, so an edge label paints 33 x 18/24 = 24.75 px per line, not the 22 px
 * floor of the pinned table measurer. The browser gate measured that box: a
 * refit pill on a 24.75 px line box ran onto a neighbouring connector's
 * painted ink in the folded h2 zones, which the pinned measurer never showed.
 * The cases below replay the browser box so this gate sees it too.
 */
const BROWSER_BODY_LINE_BOX = 33;
const browserLineBoxMeasure: CardLineMeasure = (text, role, availableWidth, allocatedLines) => ({
  ...defaultCardMeasure(text, role, availableWidth, allocatedLines),
  lineHeight: BROWSER_BODY_LINE_BOX,
});
const BROWSER_MEASURE_LINES = cardLineMeasurer(sceneCardMeasure(browserLineBoxMeasure));

describe("diagram first-paint regressions", () => {
  it("keeps r7-connectors clear at 24px label size and on 390x844 phone", () => {
    checkFirstPaintCase("r7-connectors", 1440, 900, [], 24);
    checkFirstPaintCase("r7-connectors", 390, 844);
    for (const target of foldTargets("r7-connectors")) {
      checkFirstPaintCase("r7-connectors", 390, 844, [target]);
    }
  });

  it("keeps narrow-card r7 scenes visible and clear on 390x844", () => {
    checkFirstPaintCase("r7-nested-styles", 390, 844);
    checkFirstPaintCase("r7-authored-legend", 390, 844);
    checkFirstPaintCase("r7-category-tone", 390, 844);
  });

  it("keeps h2-aspect-16-9 clear at 1440x900", () => {
    checkFirstPaintCase("h2-aspect-16-9", 1440, 900);
    checkFirstPaintCase("h2-aspect-16-9", 1440, 900, ["occurrence:zone-graph-json"]);
  }, 15_000);

  it("keeps h2-aspect-16-9 clear at 390x844", () => {
    checkFirstPaintCase("h2-aspect-16-9", 390, 844);
    for (const target of foldTargets("h2-aspect-16-9")) {
      checkFirstPaintCase("h2-aspect-16-9", 390, 844, [target]);
    }
  }, 30_000);

  it("keeps the folded h2 zones clear with the browser 24.75 px line box", () => {
    // RD-26 r6: the pill refit trades card clearance for route clearance, so
    // a re-wrapped pill can sit on another connector's painted ink. With the
    // 22 px pinned line box these scenes pass; at 24.75 px zone-engram put
    // rel-arch-01 on rel-arch-14 and zone-assembly rel-arch-10 on rel-arch-11.
    checkFirstPaintCase("h2-aspect-16-9", 390, 844, [], undefined, BROWSER_MEASURE_LINES);
    for (const target of foldTargets("h2-aspect-16-9")) {
      checkFirstPaintCase("h2-aspect-16-9", 390, 844, [target], undefined, BROWSER_MEASURE_LINES);
    }
  }, 60_000);
});
