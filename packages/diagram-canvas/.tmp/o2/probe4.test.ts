import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorPath, parseConnectorPath } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorPath.js";
import { distanceToPolyline } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/geometry.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, sceneFit, type SceneLaidOut } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { fixture } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/fixtures.js";
import { foldTargets } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/scenes.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};
function probe(name: string, targetWidth: number | undefined, collapsedOverride?: string[]) {
  const f = fixture(name) as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const collapsed = collapsedOverride ?? (f.defaultFolds as string[] | undefined) ?? [];
  const input = {
    document: f.document as never, view: f.view as never, presentation: f.presentation as never,
    hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
    collapsed: collapsed as never, ...(targetWidth === undefined ? {} : { targetWidth }), measureLines, metrics: THEME_METRICS,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  const viewWidth = 374;
  const viewport = { viewWidth, windowHeight: 794, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: name.startsWith("r7-") };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  const scale = sceneFit({ bounds: scene.bounds, ...viewport }).zoom;
  let worst = 0; let worstId = "";
  for (const lbl of scene.labels) {
    if ((scene as any).r7Connectors && !(lbl as any).erd) {
      const own = scene.edges.find((e: any) => e.occurrence === lbl.occurrence)!;
      if (!own) continue;
      const painted = parseConnectorPath(connectorPath(own.points, THEME_METRICS.edgeCornerRadius, own.head?.pullbackWorld));
      const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
      const d = distanceToPolyline(centre, painted);
      if (d > worst) { worst = d; worstId = String(lbl.occurrence); }
    }
  }
  const codes = (laid.warnings ?? []).map((w: any) => w.code);
  const cnt = (c: string) => codes.filter((x: string) => x === c).length;
  log(`${name} tw=${targetWidth} collapsed=${JSON.stringify(collapsed)} fit=${laid.fit.width?.toFixed(0)}x${laid.fit.height?.toFixed(0)} zoom=${laid.fit.zoom.toFixed(3)} narrow=${laid.fit.narrowCards === true} bounds=${scene.bounds?.width.toFixed(0)}x${scene.bounds?.height.toFixed(0)} scale=${scale} labelSize=${(scene as any).overviewEdgeLabelSize} effFont=${(((scene as any).overviewEdgeLabelSize ?? 18) * scale).toFixed(2)} worstDist=${worst.toFixed(2)}@${worstId} conf=${cnt("route-spacing-conflict")} cap=${cnt("channel-capacity-exceeded")} obs=${cnt("route-obstructed")} unpl=${cnt("label-unplaced")} unres=${cnt("channel-unresolved")} slackEx=${cnt("gutter-slack-exceeded")}`);
}
it("probe4", () => {
  for (const tw of [undefined, 374]) {
    probe("r7-category-tone", tw);
    probe("r7-nested-styles", tw);
    probe("r7-authored-legend", tw);
    probe("h2-aspect-16-9", tw);
    for (const t of foldTargets("h2-aspect-16-9")) probe("h2-aspect-16-9", tw, [t]);
  }
});
