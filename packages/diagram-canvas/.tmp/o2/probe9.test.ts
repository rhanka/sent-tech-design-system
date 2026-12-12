import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorPath, parseConnectorPath } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorPath.js";
import { connectorStrokeWidth } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorStyle.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, type SceneLaidOut } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { fixture } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/fixtures.js";
import { renderSceneSvg } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/renderSceneSvg.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};
function segDist(box: any, a: any, b: any): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const ptSeg = (px: number, py: number) => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
  };
  const ptBox = (p: any) => Math.hypot(Math.max(box.x - p.x, 0, p.x - (box.x + box.width)), Math.max(box.y - p.y, 0, p.y - (box.y + box.height)));
  // intersection check via segment-box param clipping
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a.x - box.x], [dx, box.x + box.width - a.x], [-dy, a.y - box.y], [dy, box.y + box.height - a.y]] as const) {
    if (p === 0) { if (q < 0) return Math.min(ptBox(a), ptBox(b)); }
    else { const r = q / p; if (p < 0) { if (r > t1) return Math.min(ptBox(a), ptBox(b), ptSeg(box.x, box.y), ptSeg(box.x + box.width, box.y), ptSeg(box.x, box.y + box.height), ptSeg(box.x + box.width, box.y + box.height)); t0 = Math.max(t0, r); } else { if (r < t0) return Math.min(ptBox(a), ptBox(b), ptSeg(box.x, box.y), ptSeg(box.x + box.width, box.y), ptSeg(box.x, box.y + box.height), ptSeg(box.x + box.width, box.y + box.height)); t1 = Math.min(t1, r); } }
  }
  if (t0 <= t1) return 0;
  return Math.min(ptBox(a), ptBox(b), ptSeg(box.x, box.y), ptSeg(box.x + box.width, box.y), ptSeg(box.x, box.y + box.height), ptSeg(box.x + box.width, box.y + box.height));
}
function probe(name: string, collapsed: string[], targetWidth: number | undefined, labelIds: string[]) {
  const f = fixture(name) as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const input = {
    document: f.document as never, view: f.view as never, presentation: f.presentation as never,
    hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
    collapsed: collapsed as never, ...(targetWidth === undefined ? {} : { targetWidth }), measureLines, metrics: THEME_METRICS,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  const viewport = { viewWidth: 374, windowHeight: 794, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: name.startsWith("r7-") };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  log(`== ${name} collapsed=${JSON.stringify(collapsed)} labelSize=${(scene as any).overviewEdgeLabelSize}`);
  for (const id of labelIds) {
    const lbl = scene.labels.find((l: any) => String(l.occurrence).includes(id));
    if (!lbl) { log(`${id}: MISSING`); continue; }
    log(`${id} box=${JSON.stringify(lbl.box)} lines=${JSON.stringify(lbl.lines)}`);
    for (const e of scene.edges) {
      if (String(e.occurrence) === String(lbl.occurrence)) continue;
      const painted = parseConnectorPath(connectorPath(e.points, 16, e.head?.pullbackWorld));
      let best = Infinity; let bestSeg: any = null;
      for (let i = 1; i < painted.length; i++) {
        const d = segDist(lbl.box, painted[i - 1], painted[i]);
        if (d < best) { best = d; bestSeg = [painted[i - 1], painted[i]]; }
      }
      const sw = connectorStrokeWidth(e as never, THEME_METRICS as never);
      if (best < 30) log(`  vs ${e.occurrence} sw=${sw} need=${4 + sw / 2} dist=${best.toFixed(2)} seg=${JSON.stringify(bestSeg)} emph=${(e as any).emphasis} headPull=${e.head?.pullbackWorld}`);
    }
    const own = scene.edges.find((e: any) => String(e.occurrence) === String(lbl.occurrence))!;
    log(`  ownPoints=${JSON.stringify(own.points)} ownEmph=${(own as any).emphasis} ownHeadPull=${own.head?.pullbackWorld}`);
  }
  log(`nodesNear=${JSON.stringify(scene.nodes.filter((n: any) => n.kind === "card").map((n: any) => [String(n.occurrence), Math.round(n.rect.x), Math.round(n.rect.y), Math.round(n.rect.width), Math.round(n.rect.height)]))}`);
}
it("probe9", () => {
  probe("h2-aspect-16-9", ["occurrence:zone-immo"], undefined, ["rel-arch-04"]);
});
