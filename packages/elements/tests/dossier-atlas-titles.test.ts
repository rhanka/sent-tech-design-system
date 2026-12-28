import { expect, it } from "vitest";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "@sentropic/diagram-canvas/diagramCardModel";
import { atlasTitles } from "../../diagram-canvas/test-support/atlasTitles.js";
import { drawDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { diagramFallbackUrl } from "../src/focus-diagrams/diagram-svg.js";

for (const locale of ["fr", "en"] as const) {
  it.each([320, 390, 1440])(`${locale} keeps full-size Atlas titles in the print image at %i px`, targetWidth => {
    const scene = atlasTitles(locale);
    const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));
    const drawing = drawDossierDiagram("mesh", "Cluster mesh", { ...scene, measureLines, containers: [], targetWidth }, []);
    const url = diagramFallbackUrl(drawing.svg);
    const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
    for (const [id, entry] of Object.entries(scene.presentation.entities)) {
      const card = svg.split(`data-scene-occurrence="${id}"`)[1]?.split("</svg>")[0];
      const lines = [...card!.matchAll(/<text class="st-diagramCard-title"[^>]*font-size="([^"]+)"[^>]*>([^<]+)<\/text>/g)];
      expect(lines.map(line => line[2]).join(" ")).toBe(entry.text.title);
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) expect(line[1]).toBe("32");
    }
  });
}
