import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorPath, parseConnectorPath } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorPath.js";
import { connectorStrokeWidth } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorStyle.js";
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
function segDist(box: any, a: any, b: any): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const ptSeg = (px: number, py: number) => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
  };
  const ptBox = (p: any) => Math.hypot(Math.max(box.x - p.x, 0, p.x - (box.x + box.width)), Math.max(box.y - p.y, 0, p.y - (box.y + box.height)));
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a.x - box.x], [dx, box.x + box.width - a.x], [-dy, a.y - box.y], [dy, box.y + box.height - a.y]] as const) {
    if (p === 0) { if (q < 0) return Math.min(ptBox(a), ptBox(b)); }
    else { const r = q / p; if (p < 0) { if (r > t1) return Math.min(ptBox(a), ptBox(b)); t0 = Math.max(t0, r); } else { if (r < t0) return Math.min(ptBox(a), ptBox(b)); t1 = Math.min(t1, r); } }
  }
  if (t0 <= t1) return 0;
  return Math.min(ptBox(a), ptBox(b), ptSeg(box.x, box.y), ptSeg(box.x + box.width, box.y), ptSeg(box.x, box.y + box.height), ptSeg(box.x + box.width, box.y + box.height));
}
it("probe10", () => {
  const f = fixture("h2-aspect-16-9") as Record<string, unknown>;
  const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
  const input = {
    document: f.document as never, view: f.view as never, presentation: f.presentation as never,
    hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
    collapsed: ["occurrence:zone-immo"] as never, measureLines, metrics: THEME_METRICS,
  };
  const laid = layoutScene(input) as SceneLaidOut;
  const viewport = { viewWidth: 374, windowHeight: 794, portrait: false, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false };
  const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
  const lbl = scene.labels.find((l: any) => String(l.occurrence).includes("rel-arch-02"))!;
  log(`final box=${JSON.stringify(lbl.box)} lines=${JSON.stringify(lbl.lines)}`);
  const candidates: [string, any][] = [
    ["orig", lbl.box],
    ["vert-hi 228,1047 w445", { x: 228 - 445.26 / 2, y: 1047 - 78.59 / 2, width: 445.26, height: 78.59 }],
    ["vert-mid 228,841 w445", { x: 228 - 445.26 / 2, y: 841 - 78.59 / 2, width: 445.26, height: 78.59 }],
    ["y595 c333 w445", { x: 333 - 445.26 / 2, y: 595.27 - 78.59 / 2, width: 445.26, height: 78.59 }],
    ["y620 c333 w300 h78", { x: 333 - 150, y: 620.67 - 39.29, width: 300, height: 78.59 }],
    ["y620 c450 w300", { x: 450 - 150, y: 620.67 - 39.29, width: 300, height: 78.59 }],
    ["vert-hi w300", { x: 228 - 150, y: 1047 - 39.29, width: 300, height: 78.59 }],
    ["orig-1line w470 h39", { x: 523.5 - 235, y: 620.67 - 19.6, width: 470, height: 39.3 }],
    ["y620 c371 w170 h118", { x: 371 - 85, y: 620.67 - 59, width: 170, height: 118 }],
    ["y620 c450 w170 h118", { x: 450 - 85, y: 620.67 - 59, width: 170, height: 118 }],
    ["y620 c371 w230 h78", { x: 371 - 115, y: 620.67 - 39.3, width: 230, height: 78.59 }],
    ["y595 c371 w170 h118", { x: 371 - 85, y: 595.27 - 59, width: 170, height: 118 }],
    ["y620 c450 w230 h39 1line", { x: 450 - 235, y: 620.67 - 19.6, width: 470, height: 39.3 }],
  ];
  for (const [name, box] of candidates) {
    const hits: string[] = [];
    for (const e of scene.edges) {
      if (String(e.occurrence) === String(lbl.occurrence)) continue;
      const painted = parseConnectorPath(connectorPath(e.points, 16, e.head?.pullbackWorld));
      const sw = connectorStrokeWidth(e as never, THEME_METRICS as never);
      const need = 4 + sw / 2 + 1;
      let best = Infinity;
      for (let i = 1; i < painted.length; i++) best = Math.min(best, segDist(box, painted[i - 1], painted[i]));
      if (best < need) hits.push(`${e.occurrence}@${best.toFixed(1)}<${need}`);
    }
    const cardGap = Math.min(...scene.nodes.filter((n: any) => n.kind === "card").map((n: any) => {
      const r = n.rect;
      return Math.max(r.x - (box.x + box.width), box.x - (r.x + r.width), r.y - (box.y + box.height), box.y - (r.y + r.height));
    }));
    log(`${name}: cardGap=${cardGap.toFixed(1)} routeHits=${hits.join(" ")}`);
  }
});
