import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINK_EMPHASIS_STROKE_WIDTH,
  DEFAULT_LINK_STROKE_WIDTH,
} from "@sentropic/diagram-canvas";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "DiagramSceneFigure.svelte"), "utf8");
const linkSource = readFileSync(resolve(here, "DiagramLinkLayer.svelte"), "utf8");
const style = linkSource.split("<style>")[1]!.split("</style>")[0]!;

function ruleOf(selector: string): string {
  const match = style.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*\\}`, "s"));
  if (match === null) throw new Error(`missing CSS rule ${selector}`);
  return match[0];
}

describe("live host r7 rapport fixe (Svelte)", () => {
  it("keeps world-unit r7 shafts with the 3.5/2 and 5/2 ratios", () => {
    expect(DEFAULT_LINK_STROKE_WIDTH).toBe(3.5);
    expect(DEFAULT_LINK_EMPHASIS_STROKE_WIDTH).toBe(5);
    // Card border is 2 world units (v2 compact anatomy): the validated ratios.
    expect(DEFAULT_LINK_STROKE_WIDTH / 2).toBe(1.75);
    expect(DEFAULT_LINK_EMPHASIS_STROKE_WIDTH / 2).toBe(2.5);
  });

  it("paints r7 shafts without non-scaling-stroke while v1 keeps it (REQ-R7-28)", () => {
    expect(ruleOf(".st-diagramSceneFigure-edge")).toContain("vector-effect: non-scaling-stroke;");
    const r7 = ruleOf('.st-diagramSceneFigure-edge[data-connector-mode="r7"]');
    expect(r7).toContain("stroke-width: var(--st-diagram-link-stroke-width, var(--st-component-diagramScene-linkStrokeWidth, 3.5px));");
    expect(r7).toContain("vector-effect: none;");
    expect(r7).not.toContain("non-scaling-stroke");
  });

  it("keeps screen-constant paint on process r7 connectors", () => {
    for (const selector of [
      '.st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"]',
      '.st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"]',
    ]) {
      expect(ruleOf(selector)).toContain("vector-effect: non-scaling-stroke;");
    }
  });

  it("has no non-scaling-stroke on r7 legend swatches", () => {
    const swatches = [...source.matchAll(/<path[^>]*data-legend-swatch[^>]*>/g)].map((m) => m[0]);
    expect(swatches.length).toBeGreaterThan(0);
    for (const tag of swatches) expect(tag).not.toContain("non-scaling-stroke");
  });

  it("resolves r7 heads at the paint zoom like the static target", () => {
    expect(source).toContain("resolveSceneAtPaintZoom");
  });
});
