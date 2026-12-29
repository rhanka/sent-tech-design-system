import { describe, expect, it } from "vitest";
import { occurrenceRef, relationRef } from "@sentropic/diagram-core";
import { placeArchitectureLabels } from "../../src/presentation/architectureLabels.js";
import { measureBundleLabel } from "../../src/layout/bundleLabel.js";
import { preservesEdgeLabelWords } from "../../src/layout/measure.js";
import { distanceToPolyline, rectContainsRect, rectsIntersect } from "../../src/geometry.js";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { connectorStrokeWidth } from "../../src/presentation/connectorStyle.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, resolveSceneAtZoom, sceneFit, type SceneLaidOut, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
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

function firstPaintInput(name: string, width: number, collapsedOverride?: string[], edgeLabelSizeOverride?: number) {
  const f = fixture(name) as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const metrics = edgeLabelSizeOverride ? { ...THEME_METRICS, edgeLabelSize: edgeLabelSizeOverride } : THEME_METRICS;
  const viewWidth = width === 390 ? 374 : 1424;
  const targetWidth = (f.hints as { composition?: unknown } | undefined)?.composition !== undefined && width === 390
    ? undefined
    : viewWidth;
  const collapsed = collapsedOverride ?? (f.defaultFolds as string[] | undefined) ?? [];
  return {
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
}

function checkFirstPaintCase(
  name: string,
  width: number,
  height: number,
  collapsedOverride?: string[],
  edgeLabelSizeOverride?: number,
) {
  const input = firstPaintInput(name, width, collapsedOverride, edgeLabelSizeOverride);
  const { metrics } = input;
  const viewWidth = width === 390 ? 374 : 1424;
  const laid = layoutScene(input) as SceneLaidOut;
  expect(laid.status, `${name} refused`).toBe("laid-out");
  if (name === "h2-example-a") {
    expect(laid.routeSpacing?.conflictCount).toBe(0);
    expect(laid.warnings.filter(w => w.code === "route-obstructed")).toEqual([]);
  }
  const viewport = {
    viewWidth,
    windowHeight: height - 50,
    portrait: laid.fit.narrowCards === true,
    architecture: true,
    maxDisplayScale: 0.62,
    minReadableScale: 0.30,
    fitToWindow: name.startsWith("r7-"),
  };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  if (name === "h2-example-a") {
    expect(scene.labels.filter(l => l.leader).map(l => l.occurrence).sort(), `${name} ${width}px`)
      .toEqual(["occurrence:r.e4", "occurrence:r.e5"]);
  }
  if (name === "h2-example-a" && width === 390) {
    expect(scene.labels.find(label => label.occurrence === "occurrence:r.e1")?.lines).toEqual(["dispatch"]);
    expect(scene.labels.find(label => label.occurrence === "occurrence:r.e10")?.lines).toEqual(["accounts"]);
  }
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
      const own = scene.edges.find(e => e.occurrence === lbl.occurrence)!;
      const painted = parseConnectorPath(connectorPath(own.points, metrics.edgeCornerRadius, own.head?.pullbackWorld));
      const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
      if ((lbl.bundle?.groups.length || name === "h2-example-a") && lbl.leader) {
        // A folded list or a crossing in a fixed grid can need a callout. It
        // runs from the painted shaft to the outside of the list.
        expect(lbl.leader).toHaveLength(2);
        expect(distanceToPolyline(lbl.leader[0]!, painted)).toBeLessThan(0.5);
        const end = lbl.leader[1]!;
        expect(Math.abs(end.x - centre.x)).toBeLessThanOrEqual(lbl.box.width / 2 + 1e-6);
        expect(Math.abs(end.y - centre.y)).toBeLessThanOrEqual(lbl.box.height / 2 + 1e-6);
        for (const node of scene.nodes.filter(n => n.collapsed || n.kind === "card")) {
          const r = node.rect;
          expect(lbl.box.x >= r.x + r.width || lbl.box.x + lbl.box.width <= r.x ||
            lbl.box.y >= r.y + r.height || lbl.box.y + lbl.box.height <= r.y).toBe(true);
        }
      } else {
        expect(lbl.leader, `${lbl.occurrence} leader`).toBeUndefined();
        expect(distanceToPolyline(centre, painted), `${lbl.occurrence} on painted path`).toBeLessThan(0.5);
      }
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

  it("fits full R7 arrivals in the fixed H2 grid without obstructing another track", () => {
    checkFirstPaintCase("h2-example-a", 1440, 900);
    checkFirstPaintCase("h2-example-a", 390, 844);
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
});

it("fits the live font inside architecture pills when browser advances exceed the pinned fallback", () => {
  const base = firstPaintInput("architecture-unfolded", 1440);
  const measureLines = Object.assign(base.measureLines, {
    version: "computed-font:wide",
  });
  const input = { ...base, measureLines };
  const laid = layoutScene(input) as SceneLaidOut;
  const scene = resolveSceneAtPaintZoom(laid, input, { viewWidth: 1424, windowHeight: 850, architecture: true }, false);
  const scale = (scene.overviewEdgeLabelSize ?? 18) / 18;
  const pill = scene.labels.find(label => label.occurrence === "occurrence:rel-arch-09")!;
  for (const text of pill.lines) {
    const ink = measureLines({ role: "edge-label", text, availableWidth: Infinity, allocatedLines: 1, folded: false });
    expect(pill.box.width).toBeGreaterThanOrEqual((ink.width + 12) * scale);
  }
});

it("moves a measured architecture pill to a callout only when allowed to leave its straight run", () => {
  const id = occurrenceRef("r.measured");
  const labels = [{
    occurrence: id, lines: ["Service publication"], box: { x: 20, y: 40, width: 140, height: 22 },
  }];
  const links = [
    { occurrence: id, pairKey: "a-b", points: [{ x: 20, y: 50 }, { x: 160, y: 50 }], strokeWidth: 3.5, cornerRadius: 16 },
    { occurrence: "occurrence:r.foreign", pairKey: "c-d", points: [{ x: 0, y: 52 }, { x: 180, y: 52 }], strokeWidth: 3.5, cornerRadius: 16 },
  ] as const;
  const measure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  expect(placeArchitectureLabels(labels, links, [], 1, false, false, measure)[0]?.onRoute).toBe(true);
  const [label] = placeArchitectureLabels(labels, links, [], 1, false, false, measure, false, false, true);
  expect(label?.onRoute).toBeUndefined();
  expect(label?.leader).toBeDefined();
  const { x, y, width, height } = label!.box;
  expect(segmentDistance({ left: x, right: x + width, top: y, bottom: y + height }, { x: 0, y: 52 }, { x: 180, y: 52 }))
    .toBeGreaterThan(THEME_METRICS.labelMargin);
});

it("widens a folded bundle for a complete long word and its row padding", () => {
  const measure = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const word = "inventairecartographiqueintercommunal";
  const chip = measureBundleLabel([word, "signale le départ"], measure, 160);
  const ink = measure({ text: word, role: "edge-label", availableWidth: Infinity,
    allocatedLines: 1, folded: false });
  expect(chip.groups[0]?.lines).toEqual([word]);
  expect(chip.groups[1]?.lines.join(" ")).toBe("signale le départ");
  expect(chip.layout.width).toBeGreaterThanOrEqual(ink.width + 24);
});

function relayInput(text: string, composed: boolean): SceneLayoutInput {
  const { hints, ...input } = firstPaintInput("h2-example-a", 1440) as SceneLayoutInput;
  const relation = input.document.relations[relationRef("e1")]!;
  return {
    ...input,
    ...(composed && hints !== undefined ? { hints } : {}),
    document: {
      ...input.document,
      relations: {
        ...input.document.relations,
        [relation.id]: { ...relation, attributes: { ...relation.attributes, label: { kind: "text", value: text } } },
      },
    },
  };
}

it.each([
  ["composed generic@2", "generic@2", true],
  ["automatic generic@2", "generic@2", false],
  ["automatic generic@1", "generic@1", false],
] as const)("keeps words whole at every paint zoom on %s", (_name, profile, composed) => {
  const text = "Interoperabilitecartographique recensementdemographique";
  const seed = relayInput(text, composed);
  const input: SceneLayoutInput = profile === "generic@2" ? seed : {
    ...seed,
    document: {
      ...seed.document,
      profileRefs: [profile],
      entities: Object.fromEntries(Object.entries(seed.document.entities).map(([id, entity]) => [id, { ...entity, profile }])),
      relations: Object.fromEntries(Object.entries(seed.document.relations).map(([id, relation]) => [id, { ...relation, profile }])),
    },
  };
  const laid = layoutScene(input);
  if (laid.status !== "laid-out") throw new Error("Expected a laid-out drawing");
  for (const [frame, zoom] of [[390, 0.25], [600, 0.55], [768, 0.62], [1024, 0.7], [1440, 1]] as const) {
    const scene = resolveSceneAtZoom(laid, input, zoom, frame);
    const reference = resolveSceneAtZoom(laid, {
      ...input, presentation: { ...input.presentation, edgeLabelWrap: "legacy" },
    }, zoom, frame);
    expect(scene.edges.map(edge => edge.points), `frame ${frame}, zoom ${zoom} routes`)
      .toEqual(reference.edges.map(edge => edge.points));
    const label = scene.labels.find(label => label.occurrence === "occurrence:r.e1");
    expect(label, `frame ${frame}, zoom ${zoom}`).toBeDefined();
    expect(preservesEdgeLabelWords(text, label!.lines), `frame ${frame}, zoom ${zoom}`).toBe(true);
  }
});

it("keeps a clear label when a retained route has no clear on-route seat", () => {
  const text = "W".repeat(100);
  const input = relayInput(text, true);
  const laid = layoutScene(input);
  if (laid.status !== "laid-out") throw new Error("Expected a laid-out drawing");
  const scene = resolveSceneAtZoom(laid, { ...input, view: laid.view, onRouteLabels: true }, 0.6, 600);
  const label = scene.labels.find(label => label.occurrence === "occurrence:r.e1")!;
  expect(label.lines).toEqual([text]);
  expect(label.leader).toBeDefined();
  const obstructions = [...scene.nodes.filter(node => node.kind === "card").map(node => node.rect),
    ...scene.edges.flatMap(edge => edge.head ? [edge.head.box] : []),
    ...scene.labels.filter(other => label !== other).map(other => other.box)];
  expect(obstructions.some(box => rectsIntersect(box, label.box))).toBe(false);
});

it("does not grow a pill that is already wider than the fitted frame", () => {
  const text = `Publie ${"W".repeat(100)} au registre`;
  const input = relayInput(text, true);
  const laid = layoutScene(input);
  if (laid.status !== "laid-out") throw new Error("Expected a laid-out drawing");
  const retained = { ...input, view: laid.view };
  const widths = [0.12, 0.06].map(zoom => {
    const scene = resolveSceneAtZoom(laid, retained, zoom, 360);
    const label = scene.labels.find(label => label.occurrence === "occurrence:r.e1")!;
    expect(label.lines).toEqual(["Publie", "W".repeat(100), "au registre"]);
    expect(rectContainsRect(scene.bounds!, label.box)).toBe(true);
    return label.box.width;
  });
  expect(widths[0]).toBeCloseTo(widths[1]!, 5);
});

it("wraps a breakable fitted label before it exceeds the card width limit", () => {
  const text = "propose une décision au propriétaire";
  const input = relayInput(text, true);
  const laid = layoutScene(input);
  if (laid.status !== "laid-out") throw new Error("Expected a laid-out drawing");
  const scene = resolveSceneAtZoom(laid, input, 0.115, 320);
  const label = scene.labels.find(label => label.occurrence === "occurrence:r.e1")!;
  const narrowest = Math.min(...scene.nodes.filter(node => node.kind === "card").map(node => node.rect.width));
  expect(label.lines.length).toBeGreaterThan(1);
  expect(preservesEdgeLabelWords(text, label.lines)).toBe(true);
  expect(label.box.width).toBeLessThanOrEqual(narrowest * 1.2);
});

it("allows a legal multi-line edge label without reporting a card overflow", () => {
  const input = relayInput("Envoie au registre partagé les entrées/sorties du mois", true);
  const laid = layoutScene(input);
  if (laid.status !== "laid-out") throw new Error("Expected a laid-out drawing");
  const id = occurrenceRef("r.e1");
  const layout = laid.measurements?.slots.find(slot => slot.role === "edge-label" && slot.occurrence === id)?.layout;
  expect(layout?.lines.length).toBe(2);
  expect(laid.warnings.filter(warning => warning.code === "card-overflow" && warning.refs.includes(id))).toEqual([]);
});
