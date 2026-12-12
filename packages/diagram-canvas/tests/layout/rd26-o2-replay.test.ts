import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { layoutDocument } from "../../src/layout/engine.js";
import { layoutMeasured } from "../../src/layout/measured.js";
import { FRAME, pinnedMeasurer, sceneInput } from "./dc2a/scenes.js";
import { hCondInput } from "./dc2a/h-cond.js";

/**
 * RD-26 O-2 replay gates (design-r2 §13/§14): observable settlement outcomes
 * of the growth-only ratchet, bounded transactional trim and settled flip.
 * Pass counts are internal to the controller; these gates assert the
 * published geometry and warnings they must produce.
 */
const spacingCount = (warnings: readonly { code: string }[]): number =>
  warnings.filter((w) => w.code === "route-spacing-conflict").length;

function layCase(caseId: Parameters<typeof sceneInput>[0], viewName: string) {
  const input = sceneInput(caseId, viewName);
  return layoutDocument(input.document, {
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureText: (text, role) => {
      const layout = pinnedMeasurer({ text, role: role as never, availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false });
      return { width: layout.width, height: layout.height };
    },
    targetWidth: FRAME.width,
    presentation: input.presentation,
    measureLines: pinnedMeasurer,
    collapsed: input.collapsed,
    hints: { ordering: input.ordering, rootOrder: input.rootOrder },
  });
}

describe("RD-26 O-2 convergence replay", () => {
  it("X-3: ajout-preprod/after settles at 4111x2240 with zero gutter slack", () => {
    const result = layCase("ajout-preprod", "after");
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(Math.round(result.fit.width)).toBe(4111);
    expect(Math.round(result.fit.height)).toBe(2240);
    for (const channel of result.channels ?? []) {
      expect(Math.abs(channel.gap - channel.expected), channel.id).toBeLessThanOrEqual(0.5);
    }
    expect(result.warnings.map((w) => w.code)).not.toContain("channel-unresolved");
  });

  it("X-1: migration-cluster-mesh/after settles within A1 slack and no unresolved channels", () => {
    const result = layCase("migration-cluster-mesh", "after");
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.warnings.map((w) => w.code)).not.toContain("channel-unresolved");
    expect(result.warnings.map((w) => w.code)).not.toContain("gutter-slack-exceeded");
    for (const channel of result.channels ?? []) {
      expect(channel.gap - channel.expected, channel.id).toBeLessThanOrEqual(30.5);
    }
  });

  it.each([
    ["architecture", 1440, 0],
    ["architecture", 390, 7],
    ["ontology", 1440, 8],
    ["ontology", 390, 2],
  ] as const)("X-6: unfolded h-cond plate stays within its spacing-conflict ceiling", (name, width, ceiling) => {
    const inp: any = hCondInput(name, false);
    const out: any = layoutMeasured(inp.document, { ...inp, targetWidth: width }, inp.view);
    expect(out.status).toBe("laid-out");
    expect(spacingCount(out.warnings)).toBeLessThanOrEqual(ceiling);
  });
});
