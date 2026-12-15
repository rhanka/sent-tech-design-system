import { describe, expect, it } from "vitest";
import { connectorPath } from "../../src/presentation/connectorPath.js";
import { connectorStrokeWidth } from "../../src/presentation/connectorStyle.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure, type CardLineMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, scaleEdgeLabelMeasurer, sceneConnectorMask, sceneFit, type SceneLaidOut } from "../../src/presentation/diagramSceneModel.js";
import { pillInkFootprint, pillLineWidth } from "../../src/presentation/labelInk.js";
import { DEFAULT_EDGE_LABEL_SIZE } from "../../src/camera.js";
import { fixture } from "../../../../tools/diagram-first-paint/fixtures.js";
import {
  connectorFindings,
  exposedSegments,
  headOverlapFindings,
  roundedElbowFindings,
  segmentInterval,
  sharedTrackCovers,
  surfaceOccluders,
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

type VisiblePath = {
  readonly id: string;
  readonly nonScaling: boolean;
  readonly stroke: number;
  readonly combCarrier: string | undefined;
  readonly segments: readonly (readonly [{ x: number; y: number }, { x: number; y: number }])[];
};

/**
 * The gate's clearance predicate (RD-26 r8, P1.1/P1.2), over the exposed ink of
 * every connector except the pill's carrier: the shortest distance from the box
 * to the stroke, less half that stroke, against the label margin, with the comb
 * exemption on a shared track. Returns one line per offending piece.
 */
function foreignInkOffenders(
  box: { left: number; top: number; right: number; bottom: number },
  ownId: string,
  visiblePaths: readonly VisiblePath[],
  labelMargin: number,
  scale: number,
  strokeReserveScale: number,
): string[] {
  const ownVis = visiblePaths.find(p => p.id === ownId);
  const offenders: string[] = [];
  for (const p of visiblePaths) {
    if (p === ownVis) continue;
    const strokeShortfall = p.nonScaling ? p.stroke * (1 - strokeReserveScale) : 0;
    const minGap = Math.max(0, labelMargin * scale - strokeShortfall);
    for (const [a, b] of p.segments) {
      const dist = (segmentDistance(box, a, b) - p.stroke) * scale;
      if (dist + 1 / 64 < minGap) {
        if (ownVis?.combCarrier !== undefined && ownVis.combCarrier === p.combCarrier) {
          const reach = (minGap / scale) + p.stroke;
          if (sharedTrackCovers({ left: box.left - reach, top: box.top - reach, right: box.right + reach, bottom: box.bottom + reach }, a, b, ownVis.segments, 1 / 64)) continue;
        }
        offenders.push(`${ownId} clearance ${dist.toFixed(3)} < ${minGap.toFixed(3)} at ${p.id}`);
      }
    }
  }
  return offenders;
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
  // The gate's occlusion model (RD-26 r8, P1.1): every opaque surface painted
  // above the connector layer decomposed by its real corner radius — cards and
  // collapsed zones are square, a numbered flow badge is a pill, the link
  // legend rounds at 8 — plus the connector mask cutouts, which hide ink under
  // zone footers. `measure()` reads the cutouts off the connector group's mask
  // and `check()` appends them to the decomposed surfaces, so a twin that left
  // them out would see ink the browser hides. The previous pass used one
  // rectangle inset by 8, which hides a strict subset of what the browser
  // hides.
  const inkSurfaces = [
    ...scene.nodes
      .filter(n => n.kind === "card" || (n.kind === "zone" && n.collapsed === true))
      .map(n => ({ rect: n.rect, radius: 0 })),
    ...scene.badges.map(b => ({ rect: b.box, radius: Math.min(b.box.width, b.box.height) / 2 })),
    ...(scene.linkLegend === undefined ? [] : [{ rect: scene.linkLegend.rect, radius: 8 }]),
  ];
  const cutoutOccluders = scene.connectorCutouts.map(c => ({
    left: c.x, top: c.y, right: c.x + c.width, bottom: c.y + c.height,
  }));
  const occluders = [
    ...inkSurfaces.flatMap(s => surfaceOccluders(
      { left: s.rect.x, top: s.rect.y, right: s.rect.x + s.rect.width, bottom: s.rect.y + s.rect.height },
      s.radius)),
    ...cutoutOccluders,
  ];
  /** The gate's membership rule: a straight exposed piece of the pill's own ink under its centre. */
  const centredOnExposedStraight = (point: { x: number; y: number }, segments: readonly (readonly [{ x: number; y: number }, { x: number; y: number }])[]) =>
    segments.some(([a, b]) => (a.x === b.x || a.y === b.y)
      && segmentDistance({ left: point.x, right: point.x, top: point.y, bottom: point.y }, a, b) <= 1 / 64);
  /**
   * The gate only calls a label an on-route pill when it is not in portrait mode
   * (`r7LinkLabel` in `browser.mjs`), and it stops doing so exactly when the
   * mask cuts the pill boxes out of the connector layer: a masked pill hides its
   * own ink under itself, so there is no painted run under its centre to ask
   * about. Membership is therefore asserted only where the gate asserts it.
   */
  const maskedAt = (point: { x: number; y: number }) => cutoutOccluders.some(cutout =>
    point.x >= cutout.left && point.x <= cutout.right && point.y >= cutout.top && point.y <= cutout.bottom);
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
      const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
      // P1.2: the gate asks for a straight *exposed* piece of the pill's own ink
      // under the centre, not merely a point near the unoccluded polyline.
      const ownVisible = visiblePaths.find(p => p.id === String(lbl.occurrence))!.segments;
      if (!maskedAt(centre)) {
        expect(centredOnExposedStraight(centre, ownVisible), `${lbl.occurrence} on a straight exposed run`).toBe(true);
      }
    }
    errors.push(...foreignInkOffenders(
      { left: lbl.box.x, top: lbl.box.y, right: lbl.box.x + lbl.box.width, bottom: lbl.box.y + lbl.box.height },
      String(lbl.occurrence), visiblePaths, metrics.labelMargin, scale, strokeReserveScale));
  }
  expect(errors, errors.join("\n")).toEqual([]);
  /** The same predicate for one box, so a caller can test a seat the repair did or did not take. */
  const offendersAt = (box: { x: number; y: number; width: number; height: number }, ownId: string): string[] =>
    foreignInkOffenders({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height },
      ownId, visiblePaths, metrics.labelMargin, scale, strokeReserveScale);
  // The one ink footprint the seat search and the publication audit share
  // (P1.3): the pill box, widened to the text it really paints at this zoom.
  const measureEdgeLabel = scaleEdgeLabelMeasurer(measureLines, metrics.edgeLabelSize, DEFAULT_EDGE_LABEL_SIZE);
  const labelScale = (scene.overviewEdgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE) / DEFAULT_EDGE_LABEL_SIZE;
  const footprintOf = (box: { x: number; y: number; width: number; height: number }, lines: readonly string[]) =>
    pillInkFootprint(box, pillLineWidth(lines, line => measureEdgeLabel({
      text: line, role: "edge-label", availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false,
    }).width * labelScale));
  const linesOf = (id: string): readonly string[] =>
    scene.labels.find(label => String(label.occurrence) === id)?.lines ?? [];
  return { scene, offendersAt, footprintOf, linesOf };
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
const browserLineBoxMeasure: CardLineMeasure = (text, role, availableWidth) => ({
  ...defaultCardMeasure(text, role, availableWidth),
  lineHeight: BROWSER_BODY_LINE_BOX,
});
const BROWSER_MEASURE_LINES = cardLineMeasurer(sceneCardMeasure(browserLineBoxMeasure));

/** The gap of two boxes on their closest axis, negative when they overlap (the model's rule). */
function boxGap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  return Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));
}

/** The cards a box paints over, by index. */
function coveredCards(
  box: { x: number; y: number; width: number; height: number },
  cards: readonly { x: number; y: number; width: number; height: number }[],
): number[] {
  return cards.flatMap((card, index) => (boxGap(box, card) < -1e-6 ? [index] : []));
}

/** The model's Option A guard: a pill inside its zone, or centred on the axis it overflows. */
function insideZone(
  box: { x: number; y: number; width: number; height: number },
  zone: { x: number; y: number; width: number; height: number },
  margin: number,
): boolean {
  const centreX = box.x + box.width / 2, centreY = box.y + box.height / 2;
  const insideX = box.width > zone.width
    ? centreX >= zone.x && centreX <= zone.x + zone.width
    : box.x >= zone.x - margin - 1e-6 && box.x + box.width <= zone.x + zone.width + margin + 1e-6;
  const insideY = box.height > zone.height
    ? centreY >= zone.y && centreY <= zone.y + zone.height
    : box.y >= zone.y - margin - 1e-6 && box.y + box.height <= zone.y + zone.height + margin + 1e-6;
  return insideX && insideY;
}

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

  it("preserves an already-clear placement and re-seats only a real ink conflict", () => {
    // RD-26 r8 (P1.3, end to end): at desktop width one pill of the h2 scene
    // really sits on a neighbouring connector's painted ink and the repair
    // re-seats it; the other twelve already clear the gate and must not move.
    // `labelInkRepairs` is the observable: a pill that clears the gate has no
    // entry, so a silent repaint of an already-clear placement cannot hide.
    const checked = checkFirstPaintCase("h2-aspect-16-9", 1440, 900)!;
    const { scene, offendersAt, footprintOf, linesOf } = checked;
    const repairs = scene.labelInkRepairs ?? [];
    expect(repairs.map(repair => String(repair.occurrence))).toEqual(["occurrence:rel-arch-15"]);
    expect(scene.labelInkConflicts).toBeUndefined();
    for (const repair of repairs) {
      const id = String(repair.occurrence);
      // The seat the repair took passes the gate's predicate ...
      expect(offendersAt(repair.to, id), `${id} landed clear`).toEqual([]);
      // ... and the seat it came from does not, once the pill is measured at
      // the ink it really paints (P1.3): the repair and the audit share one
      // footprint, so a move is never spurious.
      expect(offendersAt(footprintOf(repair.from, linesOf(id)), id).length, `${id} came from a conflict`)
        .toBeGreaterThan(0);
      expect(repair.to).not.toEqual(repair.from);
    }
    const moved = new Set(repairs.map(repair => String(repair.occurrence)));
    for (const label of scene.labels) {
      if (label.leader !== undefined || moved.has(String(label.occurrence))) continue;
      // Untouched: the box the layout produced is still the box that paints.
      expect(offendersAt(label.box, String(label.occurrence)), `${label.occurrence} left alone`).toEqual([]);
    }
  });

  it("seats every repaired pill inside its zone and on no new card", () => {
    // RD-26 r8 (P2.3, P1.3): the repair may slide a pill along its own run, but
    // it may not trade containment for clearance. The previous pass relaxed the
    // zone guard whenever its truncated search found nothing and then produced
    // seats outside the zone — even outside the world. Nor may a seat paint the
    // pill over a card the measured seat left clear, and the card set it covers
    // may not grow.
    const cases: { name: string; width: number; height: number; collapsed: string[] }[] = [
      { name: "h2-aspect-16-9", width: 1440, height: 900, collapsed: [] },
      { name: "h2-aspect-16-9", width: 1440, height: 900, collapsed: ["occurrence:zone-graph-json"] },
      { name: "h2-aspect-16-9", width: 390, height: 844, collapsed: [] },
      ...foldTargets("h2-aspect-16-9").map(target => ({ name: "h2-aspect-16-9", width: 390, height: 844, collapsed: [target] })),
      { name: "r7-nested-styles", width: 390, height: 844, collapsed: [] },
    ];
    let guarded = 0, repaired = 0;
    for (const item of cases) {
      const checked = checkFirstPaintCase(item.name, item.width, item.height, item.collapsed)!;
      const { scene } = checked;
      const cards = scene.nodes.filter(node => node.kind === "card").map(node => node.rect);
      for (const repair of scene.labelInkRepairs ?? []) {
        repaired += 1;
        const id = String(repair.occurrence);
        const where = `${item.name} ${item.width}x${item.height} ${item.collapsed.join("+")} ${id}`;
        if (repair.zone !== undefined) {
          guarded += 1;
          expect(insideZone(repair.from, repair.zone, repair.margin ?? 0), `${where} came from inside the zone`).toBe(true);
          expect(insideZone(repair.to, repair.zone, repair.margin ?? 0), `${where} stays in its zone`).toBe(true);
        }
        const before = coveredCards(repair.from, cards);
        const after = coveredCards(repair.to, cards);
        expect(after.filter(index => !before.includes(index)), `${where} covers no new card`).toEqual([]);
      }
      // A pill that keeps its measured seat always has a legal one, so the
      // diagnostic list never coexists with a repair of the same pill.
      for (const conflict of scene.labelInkConflicts ?? []) {
        expect((scene.labelInkRepairs ?? []).map(repair => String(repair.occurrence)),
          `${item.name} ${item.width}x${item.height} ${conflict.occurrence} kept its seat`).not.toContain(String(conflict.occurrence));
      }
    }
    // Not a vacuous guard: on this gallery the ink repair runs and the seat it
    // takes is bounded by the zone its measured box sits in.
    expect(repaired).toBeGreaterThan(0);
    expect(guarded).toBeGreaterThan(0);
  }, 60_000);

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

  it("reads one occlusion set in repair, audit and browser mask on the r7 fixtures", () => {
    // RD-26 r9 (P1): the repair built its painted ink before the pill cutouts
    // were appended, while the audit and the browser measured the final mask.
    // A seat was therefore judged against ink the gate hides, or against ink
    // the gate shows and the repair never saw. The cutout list is now a fixed
    // point: seats are searched against the holes they will punch, and the list
    // the last pass measured is the list the scene publishes.
    //
    // A pill paints an opaque background in every mode, so every scene that
    // puts a pill on a stroke punches a hole there; these fixtures are the ones
    // that exercise both readings on the same scene.
    const cases: readonly (readonly [string, number, number, readonly string[]])[] = [
      ["r7-nested-styles", 390, 844, []],
      ["r7-nested-styles", 390, 844, ["occurrence:e.zone-core"]],
      ["r7-authored-legend", 390, 844, []],
      ["r7-connectors-folded", 390, 844, []],
    ];
    let masked = 0;
    for (const [name, width, height, folded] of cases) {
      const label = `${name} ${width}x${height} folded=${folded.join(",") || "none"}`;
      const checked = checkFirstPaintCase(name, width, height, [...folded], undefined, BROWSER_MEASURE_LINES);
      const { scene } = checked!;
      const mask = scene.labelInkMask;
      if (mask === undefined || mask.cutouts.length === 0) continue;
      masked += 1;
      const cutouts = mask.cutouts;
      // 1. Repair and audit. The audit rebuilds its ink from `connectorCutouts`,
      //    so the repair's list has to be the tail of the published one: the
      //    layout's own footer cutouts, then the pills' holes.
      expect(scene.connectorCutouts.slice(scene.connectorCutouts.length - cutouts.length), `${label} repair = audit`)
        .toEqual(cutouts);
      // 2. Browser. `measure()` reads these very rects back off the SVG mask.
      expect(sceneConnectorMask(scene)!.cutouts, `${label} audit = browser`).toBe(scene.connectorCutouts);
      // 3. No stale hole: a cutout is the published box of a pill that paints
      //    without a leader, carried outward by the mask pad, and a pill the
      //    repair re-seated is cut out where it landed, never where it came
      //    from. The pad is part of the contract: a hole cut at the bare box
      //    ends the stroke flush against the pill, which still fails the
      //    clearance the same gate measures.
      const pillKey = (box: { x: number; y: number; width: number; height: number }): string =>
        [box.x, box.y, box.width, box.height].map(value => Math.round(value * 1e6)).join(",");
      // A hole is the pill box carried outward by the pad, so the pill a hole
      // belongs to is the hole brought back inward by the same pad.
      const holeKey = (cutout: { x: number; y: number; width: number; height: number }): string => pillKey({
        x: cutout.x + mask.pad, y: cutout.y + mask.pad,
        width: cutout.width - 2 * mask.pad, height: cutout.height - 2 * mask.pad,
      });
      const painted = new Set(scene.labels.filter(candidate => candidate.leader === undefined).map(candidate => pillKey(candidate.box)));
      for (const cutout of cutouts) expect(painted.has(holeKey(cutout)), `${label} cutout has a pill`).toBe(true);
      for (const repair of scene.labelInkRepairs ?? []) {
        expect(cutouts.map(holeKey), `${label} ${repair.occurrence} cut out where it landed`).toContain(pillKey(repair.to));
        if (repair.from.x !== repair.to.x || repair.from.y !== repair.to.y) {
          expect(cutouts.map(holeKey), `${label} ${repair.occurrence} cut out where it came from`).not.toContain(pillKey(repair.from));
        }
      }
      // 4. Bounded, not only convergent.
      expect(mask.passes).toBeGreaterThanOrEqual(1);
      expect(mask.passes).toBeLessThanOrEqual(3);
    }
    // The parity above is only proved on a scene that punches pill holes.
    expect(masked).toBeGreaterThan(0);
  }, 60_000);

  it("keeps the r7-connectors-folded legend in its corner pocket regardless of host font width", () => {
    for (const widthScale of [1, 1.15, 1.3]) {
      const scaledMeasure: CardLineMeasure = (text, role, availableWidth, folded) => {
        const base = browserLineBoxMeasure(text, role, availableWidth, folded);
        return {
          ...base,
          lineWidths: (base.lineWidths ?? []).map(w => w * widthScale),
        };
      };
      const measurer = cardLineMeasurer(sceneCardMeasure(scaledMeasure));
      for (const [vw, vh] of [[1440, 900], [390, 844]] as const) {
        const checked = checkFirstPaintCase("r7-connectors-folded", vw, vh, undefined, undefined, measurer);
        expect(checked?.scene.linkLegend?.anchor, `width=${vw} scale=${widthScale}`).toBe("pocket");
      }
    }
  });
});
