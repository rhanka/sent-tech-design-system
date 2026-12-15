import { describe, expect, it } from "vitest";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entityRef,
  m3ProfileRegistry,
  shippedExecutorBindings,
  validateDocument,
} from "@sentropic/diagram-core";
import { layoutMeasured } from "../../src/layout/measured.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import {
  assignProcessCategorySwatches,
  declaredProcessCategorySwatch,
  processCardTint,
} from "../../src/presentation/process.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { processStageFixture14, processStageFixture6 } from "../../test-support/processStageFixtures.js";

const baseOptions = (targetWidth: number) => ({
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText: (value: string) => ({ width: value.length * 7.5, height: 18 }),
  measureLines: cardLineMeasurer(),
  targetWidth,
});

function crossingsOf(view: { relationOccurrences: Record<string, { id: string; waypoints?: readonly { x: number; y: number }[] }> }): number {
  const routes = Object.values(view.relationOccurrences).map((o) => {
    const w = (o as { waypoints?: readonly { x: number; y: number }[] }).waypoints ?? [];
    return w as readonly { x: number; y: number }[];
  });
  let total = 0;
  const same = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
  const ccw = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
    (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < routes.length; i += 1) {
    for (let j = i + 1; j < routes.length; j += 1) {
      const r1 = routes[i]!;
      const r2 = routes[j]!;
      for (let a = 0; a + 1 < r1.length; a += 1) {
        for (let b = 0; b + 1 < r2.length; b += 1) {
          if (same(r1[a]!, r1[a + 1]!) || same(r2[b]!, r2[b + 1]!)) continue;
          if (same(r1[a]!, r2[b]!) || same(r1[a]!, r2[b + 1]!) || same(r1[a + 1]!, r2[b]!) || same(r1[a + 1]!, r2[b + 1]!)) continue;
          const d1 = ccw(r1[a]!, r1[a + 1]!, r2[b]!);
          const d2 = ccw(r1[a]!, r1[a + 1]!, r2[b + 1]!);
          const d3 = ccw(r2[b]!, r2[b + 1]!, r1[a]!);
          const d4 = ccw(r2[b]!, r2[b + 1]!, r1[a + 1]!);
          if (((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) && ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))) total += 1;
        }
      }
    }
  }
  return total;
}

describe("process stage lanes (synthetic 6 and 14 steps, 5 stages)", () => {
  it("validates both fixtures", () => {
    for (const doc of [processStageFixture6(), processStageFixture14()]) {
      expect(validateDocument(doc, { registry: m3ProfileRegistry, bindings: shippedExecutorBindings })).toEqual([]);
    }
    expect(Object.keys(processStageFixture6().entities)).toHaveLength(11);
    expect(Object.keys(processStageFixture14().entities)).toHaveLength(19);
  });

  it("keeps horizontal stage lanes at 1280px with five bands", () => {
    for (const doc of [processStageFixture6(), processStageFixture14()]) {
      const result = layoutMeasured(doc, baseOptions(1280));
      expect(result.status).toBe("laid-out");
      if (result.status !== "laid-out") continue;
      expect(result.fit.direction).toBe("left-to-right");
      const lanes = Object.values(result.view.entityOccurrences).filter((o) => o.entity.includes("stage"));
      expect(lanes).toHaveLength(5);
      const ys = lanes.map((l) => l.geometry.y).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i += 1) expect(ys[i]).toBeGreaterThan(ys[i - 1]!);
      const xs = lanes.map((l) => l.geometry.x);
      for (const x of xs) expect(Math.abs(x - xs[0]!)).toBeLessThan(1);
    }
  });

  it("keeps horizontal stage lanes at 390px", () => {
    const doc = processStageFixture14();
    const result = layoutMeasured(doc, baseOptions(390));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.fit.direction).toBe("left-to-right");
  });

  it("ranks steps inside their lane with few crossings", () => {
    const doc = processStageFixture14();
    const result = layoutMeasured(doc, baseOptions(1280));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(crossingsOf(result.view)).toBeLessThanOrEqual(1);
  });

  it("assigns distinct first-seen slots without hashing", () => {
    const assigned = assignProcessCategorySwatches(["read", "collect", "read", "measure"]);
    expect([...assigned.keys()]).toEqual(["read", "collect", "measure"]);
    expect(assigned.get("read")).not.toEqual(assigned.get("collect"));
    expect(assigned.get("read")).not.toEqual(assigned.get("measure"));
    expect(assigned.get("collect")).not.toEqual(assigned.get("measure"));
    // A fallback slot frames the card but never declares a palette: no tint.
    expect(assigned.get("read")!.declared).toBe(false);
    const configured = new Map([
      [
        "collect",
        declaredProcessCategorySwatch({ swatchFill: "var(--st-semantic-data-category1, #4e79a7)", accent: "#4e79a7" }),
      ],
    ]);
    const withPalette = assignProcessCategorySwatches(["read", "collect"], configured);
    expect(withPalette.get("collect")).toMatchObject({
      fill: "var(--st-semantic-data-category1, #4e79a7)",
      stroke: "#4e79a7",
      declared: true,
    });
    expect(withPalette.get("collect")!.tint).toBe(processCardTint("var(--st-semantic-data-category1, #4e79a7)"));
    expect(withPalette.get("read")).toEqual(assigned.get("read"));
  });

  it("gives every flagship role its own colour, shared by boxes and legend", () => {
    const doc = processStageFixture14();
    const rendered = renderSceneSvg({
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {},
        legends: {},
        categoryTokens: [],
      },
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1280,
    });
    expect(rendered.result.status).toBe("laid-out");
    const legend = rendered.scene.processLegend;
    expect(legend).toBeDefined();
    const entries = legend!.entries;
    expect(entries.map((entry) => entry.category).sort()).toEqual(["collect", "decide", "measure", "read", "share"]);
    expect(new Set(entries.map((entry) => entry.fill))).toHaveLength(entries.length);
    expect(new Set(entries.map((entry) => entry.stroke))).toHaveLength(entries.length);
    const byCategory = new Map(entries.map((entry) => [entry.category, entry] as const));
    for (const node of rendered.scene.nodes) {
      const box = node.processBox;
      if (box?.category === undefined) continue;
      const entry = byCategory.get(box.category);
      expect(entry).toBeDefined();
      expect(box.categoryFill).toBe(entry!.fill);
      expect(box.categoryStroke).toBe(entry!.stroke);
    }
    for (const entry of entries) {
      expect(rendered.svg).toContain(`data-process-role="${entry.category}"`);
    }
  });

  it("honours the configurable category palette when present", () => {
    const doc = processStageFixture14();
    const rendered = renderSceneSvg({
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {},
        legends: {},
        categoryTokens: [{ legendRef: entityRef("s2-stage2"), category: "read", token: "accent.primary" }],
      },
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1280,
    });
    expect(rendered.result.status).toBe("laid-out");
    const entries = rendered.scene.processLegend!.entries;
    const byCategory = new Map(entries.map((entry) => [entry.category, entry] as const));
    expect(byCategory.get("read")!.fill).toBe("var(--st-semantic-action-primary, #2563eb)");
    expect(new Set(entries.map((entry) => entry.fill)).size).toBe(entries.length);
  });

  it("renders centred cards without icon, thin labelled arrows and a role legend", () => {
    const doc = processStageFixture14();
    const rendered = renderSceneSvg({
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
        entities: {},
        legends: {},
        categoryTokens: [],
      },
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 1280,
    });
    expect(rendered.result.status).toBe("laid-out");
    expect(rendered.svg).toContain('text-anchor="middle"');
    expect(rendered.svg).not.toContain("st-diagramCard-icon");
    expect(rendered.svg).toContain('data-process-step-badge=""');
    expect(rendered.svg).toContain('data-connector-mode="r7"');
    expect(rendered.svg).toContain('data-scene-legend');
  });
});
