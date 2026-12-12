import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorPath, parseConnectorPath } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorPath.js";
import { distanceToPolyline } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/geometry.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, sceneFit, type SceneLaidOut } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { fixture } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/fixtures.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};
function probe(name: string, width: number, height: number, ids: string[]) {
  const f = fixture(name) as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const viewWidth = width === 390 ? 374 : 1424;
  const targetWidth = (f.hints as { composition?: unknown } | undefined)?.composition !== undefined && width === 390 ? undefined : viewWidth;
  const collapsed = (f.defaultFolds as string[] | undefined) ?? [];
  const input = {
    document: f.document as never, view: f.view as never, presentation: f.presentation as never,
    hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
    collapsed: collapsed as never, ...(targetWidth === undefined ? {} : { targetWidth }), measureLines, metrics: THEME_METRICS,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  log(`== ${name}@${width} status=${laid.status} targetWidth=${targetWidth} hintsComp=${(f.hints as any)?.composition !== undefined} fit=${JSON.stringify(laid.fit)} warnings=${JSON.stringify((laid.warnings ?? []).map((w: any) => w.code))}`);
  log(`channels slack=${JSON.stringify((laid.channels ?? []).filter((c: any) => Math.abs(c.gap - c.expected) > 0.5).map((c: any) => [c.id, c.gap, c.expected, c.n, c.labelled]))}`);
  const viewport = { viewWidth, windowHeight: height - 50, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: name.startsWith("r7-") };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  const scale = sceneFit({ bounds: scene.bounds, ...viewport }).zoom;
  log(`scene bounds=${JSON.stringify(scene.bounds)} r7=${scene.r7Connectors} overviewLabelSize=${(scene as any).overviewEdgeLabelSize} scale=${scale} effFont=${((scene as any).overviewEdgeLabelSize ?? 18) * scale}`);
  log("allLabels=" + JSON.stringify(scene.labels.map((l: any) => String(l.occurrence))) + " allEdges=" + JSON.stringify(scene.edges.map((e: any) => String(e.occurrence))));
  for (const id of ids) {
    const lbl = scene.labels.find((l: any) => String(l.occurrence).includes(id));
    const edge = scene.edges.find((e: any) => String(e.occurrence).includes(id));
    if (!lbl || !edge) { log(`${id}: missing lbl=${!!lbl} edge=${!!edge}`); continue; }
    const painted = parseConnectorPath(connectorPath(edge.points, THEME_METRICS.edgeCornerRadius, edge.head?.pullbackWorld));
    const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
    log(`${id}: labelBox=${JSON.stringify(lbl.box)} centre=${JSON.stringify(centre)} distPainted=${distanceToPolyline(centre, painted).toFixed(3)} distSharp=${distanceToPolyline(centre, edge.points).toFixed(3)} onRoute=${(lbl as any).onRoute} leader=${JSON.stringify((lbl as any).leader)} points=${JSON.stringify(edge.points)} painted=${JSON.stringify(painted)}`);
  }
  // clearance offenders for h2
  for (const lbl of scene.labels) {
    if (!String(lbl.occurrence).includes("rel-arch-0")) continue;
    log(`lbl ${lbl.occurrence} box=${JSON.stringify(lbl.box)} size=${(lbl as any).overviewEdgeLabelSize}`);
  }
  for (const e of scene.edges) {
    if (!String(e.occurrence).includes("rel-arch-0")) continue;
    log(`edge ${e.occurrence} points=${JSON.stringify(e.points)}`);
  }
}
it("probe3", () => {
  probe("r7-category-tone", 390, 844, ["passerelle-recus"]);
  probe("r7-nested-styles", 390, 844, []);
  probe("r7-authored-legend", 390, 844, []);
});
