import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorPath, parseConnectorPath } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorPath.js";
import { distanceToPolyline } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/geometry.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, type SceneLaidOut } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { fixture } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/fixtures.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};
it("probe5", () => {
  const f = fixture("h2-aspect-16-9") as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const input = {
    document: f.document as never, view: f.view as never, presentation: f.presentation as never,
    hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
    collapsed: [] as never, targetWidth: 374, measureLines, metrics: THEME_METRICS,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  log("warnings=" + JSON.stringify((laid.warnings ?? []).filter((w: any) => w.code !== "card-overflow")));
  log("channels=" + JSON.stringify((laid.channels ?? []).map((c: any) => [c.id, c.gap, c.expected, c.n, c.labelled, c.zone])));
  const viewport = { viewWidth: 374, windowHeight: 794, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  for (const lbl of scene.labels) {
    const own = scene.edges.find((e: any) => e.occurrence === lbl.occurrence)!;
    if (!own) { log(`${lbl.occurrence}: NO EDGE box=${JSON.stringify(lbl.box)}`); continue; }
    const painted = parseConnectorPath(connectorPath(own.points, THEME_METRICS.edgeCornerRadius, own.head?.pullbackWorld));
    const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
    const d = distanceToPolyline(centre, painted);
    if (d > 0.5) log(`${lbl.occurrence}: dist=${d.toFixed(1)} box=${JSON.stringify(lbl.box)} points=${JSON.stringify(own.points)}`);
  }
  log("labels=" + scene.labels.length + " edges=" + scene.edges.length);
  log("structural=" + JSON.stringify((globalThis as any).__o2s ?? null));
});
