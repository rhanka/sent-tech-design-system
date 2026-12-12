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
const segRectDist = (box: any, a: any, b: any): number => {
  const ptSeg = (px: number, py: number) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  };
  const ptBox = (p: any) => Math.hypot(Math.max(box.x - p.x, 0, p.x - (box.x + box.width)), Math.max(box.y - p.y, 0, p.y - (box.y + box.height)));
  // segment-box intersection test via sampling endpoints + corner distances is approximate; use segment vs expanded slab check
  const crosses = (() => {
    const minx = Math.min(a.x, b.x), maxx = Math.max(a.x, b.x), miny = Math.min(a.y, b.y), maxy = Math.max(a.y, b.y);
    if (maxx < box.x || minx > box.x + box.width || maxy < box.y || miny > box.y + box.height) return false;
    if (a.x >= box.x && a.x <= box.x + box.width && a.y >= box.y && a.y <= box.y + box.height) return true;
    if (b.x >= box.x && b.x <= box.x + box.width && b.y >= box.y && b.y <= box.y + box.height) return true;
    return true; // bbox overlap of axis-aligned segment implies crossing for orthogonal segments
  })();
  if (crosses) return 0;
  return Math.min(ptBox(a), ptBox(b), ...[box.x, box.x + box.width].flatMap((x) => [box.y, box.y + box.height].map((y) => ptSeg(x, y))));
};
it("probe6", () => {
  for (const collapsed of [[], ["occurrence:zone-immo"]] as string[][]) {
    const f = fixture("h2-aspect-16-9") as Record<string, unknown>;
    const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
    const input = {
      document: f.document as never, view: f.view as never, presentation: f.presentation as never,
      hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
      collapsed: collapsed as never, measureLines, metrics: THEME_METRICS,
    };
    const laid = layoutScene(input) as SceneLaidOut;
    const viewport = { viewWidth: 374, windowHeight: 794, portrait: false, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false };
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    const scale = sceneFit({ bounds: scene.bounds, ...viewport }).zoom;
    log(`== collapsed=${JSON.stringify(collapsed)} scale=${scale} labelSize=${(scene as any).overviewEdgeLabelSize} laidLabelBoxes01=${JSON.stringify((laid as any).labelBoxes?.["occurrence:rel-arch-01"])}`);
    for (const lbl of scene.labels) {
      const own = scene.edges.find((e: any) => e.occurrence === lbl.occurrence)!;
      const painted = parseConnectorPath(connectorPath(own.points, THEME_METRICS.edgeCornerRadius, own.head?.pullbackWorld));
      const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
      const d = distanceToPolyline(centre, painted);
      let worst = Infinity; let worstEdge = "";
      for (const e of scene.edges) {
        if (String(e.occurrence) === String(lbl.occurrence)) continue;
        const p = parseConnectorPath(connectorPath(e.points, THEME_METRICS.edgeCornerRadius, e.head?.pullbackWorld));
        for (let i = 1; i < p.length; i++) {
          const dd = segRectDist(lbl.box, p[i - 1], p[i]);
          if (dd < worst) { worst = dd; worstEdge = String(e.occurrence); }
        }
      }
      log(`${lbl.occurrence} dist=${d.toFixed(2)} box=${JSON.stringify(lbl.box)} nearestOther=${worst.toFixed(2)}@${worstEdge} ownPoints=${JSON.stringify(own.points)}`);
    }
  }
});
