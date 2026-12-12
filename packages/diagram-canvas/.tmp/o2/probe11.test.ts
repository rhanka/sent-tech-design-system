import { it } from "vitest";
import { appendFileSync } from "node:fs";
import { connectorStrokeWidth } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/connectorStyle.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramCardModel.js";
import { layoutScene, resolveSceneAtPaintZoom, sceneFit, type SceneLaidOut } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/packages/diagram-canvas/src/presentation/diagramSceneModel.js";
import { fixture } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/fixtures.js";
import { exposedSegments, segmentInterval } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/geometry.mjs";
import { foldTargets } from "/home/antoinefa/src/sent-tech-design-system/tmp/wt-rd-26/tools/diagram-first-paint/scenes.js";
const log = (s: string) => appendFileSync(process.env.O2_OUT!, s + "\n");
const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
} as never;
function segmentDistance(box: any, a: any, b: any) {
  if (segmentInterval(box, a, b) !== undefined) return 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const pointToBox = (p: any) => Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right), Math.max(box.top - p.y, 0, p.y - box.bottom));
  const pointToSegment = (x: number, y: number) => {
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  return Math.min(pointToBox(a), pointToBox(b), ...[box.left, box.right].flatMap((x: number) => [box.top, box.bottom].map((y: number) => pointToSegment(x, y))));
}
it("probe11", () => {
  const f = fixture("h2-aspect-16-9") as Record<string, unknown>;
  const variants: (string[] | undefined)[] = [undefined, ...foldTargets("h2-aspect-16-9").map((t: string) => [t])];
  for (const collapsedOverride of variants) {
    const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
    const collapsed = collapsedOverride ?? (f.defaultFolds as string[] | undefined) ?? [];
    const input = {
      document: f.document as never, view: f.view as never, presentation: f.presentation as never,
      hints: f.hints as never, registry: f.registry as never, bindings: f.bindings as never,
      collapsed: collapsed as never, measureLines, metrics: THEME_METRICS,
    };
    const laid = layoutScene(input) as SceneLaidOut;
    const viewport = { viewWidth: 374, windowHeight: 794, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false };
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    const scale = sceneFit({ bounds: scene.bounds!, ...viewport }).zoom;
    const occluders = [
      ...scene.nodes.filter((n: any) => n.kind !== "zone" || n.collapsed).map((n: any) => ({ left: n.rect.x + 8, top: n.rect.y + 8, right: n.rect.x + n.rect.width - 8, bottom: n.rect.y + n.rect.height - 8 })),
      ...scene.connectorCutouts.map((c: any) => ({ left: c.x, top: c.y, right: c.x + c.width, bottom: c.y + c.height })),
    ];
    const visiblePaths = scene.edges.map((e: any) => {
      const sw = connectorStrokeWidth(e, THEME_METRICS);
      return { id: String(e.occurrence), stroke: sw / 2, segments: e.points.slice(1).flatMap((pt: any, i: number) => exposedSegments(e.points[i], pt, occluders, sw / 2)) };
    });
    const strokeReserveScale = Math.min(1, scale / 0.45);
    for (const lbl of scene.labels) {
      const box = { left: lbl.box.x, top: lbl.box.y, right: lbl.box.x + lbl.box.width, bottom: lbl.box.y + lbl.box.height };
      for (const p of visiblePaths) {
        if (p.id === String(lbl.occurrence)) continue;
        const minGap = Math.max(0, 4 * scale);
        for (const [a, b] of p.segments) {
          const dist = (segmentDistance(box, a, b) - p.stroke) * scale;
          if (dist + 1 / 64 < minGap) log(`collapsed=${JSON.stringify(collapsedOverride)} ${lbl.occurrence} clearance ${dist.toFixed(3)} < ${minGap.toFixed(3)} at ${p.id} box=${JSON.stringify(lbl.box)} seg=${JSON.stringify([a, b])}`);
        }
      }
    }
    log(`done collapsed=${JSON.stringify(collapsedOverride)} scale=${scale}`);
  }
});
