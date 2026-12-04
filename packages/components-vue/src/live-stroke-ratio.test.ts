import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const base = readFileSync(resolve(here, "DiagramSceneFigureBase.vue"), "utf8");
const numbered = readFileSync(resolve(here, "DiagramNumberedScene.vue"), "utf8");
const flowNode = readFileSync(resolve(here, "DiagramFlowNode.vue"), "utf8");
const svelte = readFileSync(resolve(here, "../../components-svelte/src/lib/DiagramSceneFigure.svelte"), "utf8");

function styleOf(source: string): string {
  return source.split("<style>")[1]!.split("</style>")[0]!;
}

function ruleOf(style: string, selector: string): string {
  const match = style.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*\\}`, "s"));
  if (match === null) throw new Error(`missing CSS rule ${selector}`);
  return match[0];
}

describe("live host r7 rapport fixe (Vue)", () => {
  it("paints r7 shafts without non-scaling-stroke while v1 keeps it (REQ-R7-28)", () => {
    const style = styleOf(base);
    expect(ruleOf(style, ".st-diagramSceneFigure-edge")).toContain("vector-effect: non-scaling-stroke;");
    const r7 = ruleOf(style, '.st-diagramSceneFigure-edge[data-connector-mode="r7"]');
    expect(r7).toContain("stroke-width: var(--st-diagram-link-stroke-width, var(--st-component-diagramScene-linkStrokeWidth, 3.5px));");
    expect(r7).toContain("vector-effect: none;");
    expect(r7).not.toContain("non-scaling-stroke");
  });

  it("keeps screen-constant paint on process r7 connectors", () => {
    const style = styleOf(base);
    for (const selector of [
      '.st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"]',
      '.st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"]',
    ]) {
      expect(ruleOf(style, selector)).toContain("vector-effect: non-scaling-stroke;");
    }
  });

  it("has no non-scaling-stroke on r7 legend swatches", () => {
    for (const source of [base, numbered, flowNode]) {
      const swatches = [...source.matchAll(/<path[^>]*data-legend-swatch[^>]*>/g)].map((m) => m[0]);
      expect(swatches.length).toBeGreaterThan(0);
      for (const tag of swatches) expect(tag).not.toContain("non-scaling-stroke");
    }
  });

  it("resolves r7 heads at the paint zoom in both hosts", () => {
    expect(base).toContain("resolveSceneAtPaintZoom");
    expect(numbered).toContain("resolveSceneAtPaintZoom");
    expect(numbered).not.toMatch(/[^A-Za-z]resolveScene\(/);
  });

  it("keeps Svelte/Vue r7 edge paint in parity", () => {
    const vueR7 = ruleOf(styleOf(base), '.st-diagramSceneFigure-edge[data-connector-mode="r7"]');
    const svelteR7 = ruleOf(styleOf(svelte), '.st-diagramSceneFigure-edge[data-connector-mode="r7"]');
    expect(vueR7).toContain("vector-effect: none;");
    expect(svelteR7).toContain("vector-effect: none;");
    expect(ruleOf(styleOf(svelte), ".st-diagramSceneFigure-edge")).toBe(ruleOf(styleOf(base), ".st-diagramSceneFigure-edge"));
  });
});
