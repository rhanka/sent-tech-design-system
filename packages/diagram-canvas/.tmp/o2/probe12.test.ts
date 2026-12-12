import { it } from "vitest";
import { appendFileSync } from "node:fs";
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
} as never;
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
function probe(collapsed: string[], labelId: string) {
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
  const lbl = scene.labels.find((l: any) => String(l.occurrence).includes(labelId))!;
  const own = scene.edges.find((e: any) => String(e.occurrence) === String(lbl.occurrence))!;
  log(`== ${labelId} folded=${collapsed} box=${JSON.stringify(lbl.box)} lines=${JSON.stringify(lbl.lines)} own=${JSON.stringify(own.points)}`);
  const lineHeight = lbl.box.height / Math.max(1, lbl.lines.length);
  const variants: [string, number, number][] = [
    ["cur", lbl.box.width, lbl.box.height],
    ["1line", lbl.box.width * lbl.lines.length, lineHeight],
    ["half-w", lbl.box.width / 2 + 40, lineHeight * 3],
    ["cur-h", lbl.box.width, lineHeight],
    ...(labelId === "rel-arch-04" ? [["true1line527", 527, lineHeight] as [string, number, number]] : []),
    ...(labelId === "rel-arch-10" ? [["true1line330", 330, lineHeight] as [string, number, number]] : []),
  ];
  const cardGapOf = (box: any) => Math.min(...scene.nodes.filter((n: any) => n.kind === "card").map((n: any) => {
    const r = n.rect;
    return Math.max(r.x - (box.x + box.width), box.x - (r.x + r.width), r.y - (box.y + box.height), box.y - (r.y + r.height));
  }));
  const routeHits = (box: any) => {
    const hits: string[] = [];
    for (const e of scene.edges) {
      if (String(e.occurrence) === String(lbl.occurrence)) continue;
      const sw = connectorStrokeWidth(e as never, THEME_METRICS);
      const need = 4 + sw / 2 + 1;
      let best = Infinity;
      for (let i = 1; i < e.points.length; i++) best = Math.min(best, segDist(box, e.points[i - 1], e.points[i]));
      if (best < need) hits.push(`${e.occurrence}@${best.toFixed(1)}`);
    }
    return hits;
  };
  const centre = { x: lbl.box.x + lbl.box.width / 2, y: lbl.box.y + lbl.box.height / 2 };
  for (const [vname, vw, vh] of variants) {
    for (let i = 1; i < own.points.length; i++) {
      const a = own.points[i - 1], b = own.points[i];
      const horiz = a.y === b.y && a.x !== b.x;
      const vert = a.x === b.x && a.y !== b.y;
      if (!horiz && !vert) continue;
      const lo = (horiz ? Math.min(a.x, b.x) : Math.min(a.y, b.y)) + 16;
      const hi = (horiz ? Math.max(a.x, b.x) : Math.max(a.y, b.y)) - 16;
      if (hi - lo <= 0) continue;
      for (let k = 0; k <= 8; k++) {
        const c = lo + (hi - lo) * k / 8;
        const box = horiz ? { x: c - vw / 2, y: a.y - vh / 2, width: vw, height: vh } : { x: a.x - vw / 2, y: c - vh / 2, width: vw, height: vh };
        const hits = routeHits(box);
        const cg = cardGapOf(box);
        if (hits.length === 0 && cg >= 20) log(`  OK ${vname} seg${i} centre=${c.toFixed(0)} box=${JSON.stringify(box)} cardGap=${cg.toFixed(1)} dist=${Math.hypot((horiz ? c : a.x) - centre.x, (horiz ? a.y : c) - centre.y).toFixed(0)}`);
      }
    }
  }
  log(`  cards=${JSON.stringify(scene.nodes.filter((n: any) => n.kind === "card").map((n: any) => [String(n.occurrence).replace("occurrence:e.", ""), Math.round(n.rect.x), Math.round(n.rect.y), Math.round(n.rect.width), Math.round(n.rect.height)]))}`);
}
it("probe12", () => {
  probe(["occurrence:zone-engram"], "rel-arch-04");
  probe(["occurrence:zone-graph-json"], "rel-arch-10");
});
