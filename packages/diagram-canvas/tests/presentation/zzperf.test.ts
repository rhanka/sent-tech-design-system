import { it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { layoutScene, resolveScene, resolveSceneAtZoom, resolveSceneAtPaintZoom, sceneFit, type SceneLaidOut } from "../../src/presentation/diagramSceneModel.js";
import { fixture } from "../../../../tools/diagram-first-paint/fixtures.js";
const M = { containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8, trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30, gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5, linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18 };
for (const [name, w] of [["architecture-unfolded", 1440], ["ontology-unfolded", 1440], ["architecture-unfolded", 390]] as const) {
  it(`${name} ${w}`, () => {
    const f = fixture(name) as any;
    const viewWidth = w === 390 ? 374 : 1424;
    const input = { document: f.document, view: f.view, presentation: f.presentation, hints: f.hints, registry: f.registry, bindings: f.bindings, collapsed: [], targetWidth: viewWidth, measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)), metrics: M };
    let t = performance.now();
    const laid = layoutScene(input as any) as SceneLaidOut;
    process.stderr.write("\n"+["PERF layout", name, w, Math.round(performance.now() - t)].join(" "));
    const vp = { viewWidth, windowHeight: 850, portrait: laid.fit.narrowCards === true, maxDisplayScale: 0.62, minReadableScale: 0.3, fitToWindow: false };
    t = performance.now(); resolveSceneAtZoom(laid, input as any); process.stderr.write("\n"+["PERF one resolveSceneAtZoom", Math.round(performance.now() - t)].join(" "));
    t = performance.now(); resolveScene(laid, input as any, vp); process.stderr.write("\n"+["PERF resolveScene", Math.round(performance.now() - t)].join(" "));
    t = performance.now(); resolveSceneAtPaintZoom(laid, input as any, vp, false); process.stderr.write("\n"+["PERF paintZoom", Math.round(performance.now() - t)].join(" "));
  }, 120000);
}
