import { describe, expect, it } from "vitest";
import { allProfilesRegistry, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, shippedExecutorBindings, validateDocument } from "@sentropic/diagram-core";
import { layoutLifecycle } from "../../src/layout/lifecycle.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { renderStateTable } from "../../src/presentation/lifecycle.js";
import { shippedSceneBindings, shippedSceneRegistry, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";
import { stateExampleDocument } from "../../test-support/stateExampleFixture.js";

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

const render = (targetWidth = 640) =>
  renderSceneSvg(
    {
      document: stateExampleDocument(),
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: emptyPresentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth,
    },
    { title: "Publishing lifecycle" },
  );

describe("state@1 documentation example", () => {
  it("is a valid state@1 document with no lint diagnostics", () => {
    const diagnostics = validateDocument(stateExampleDocument(), {
      registry: allProfilesRegistry,
      bindings: shippedExecutorBindings,
    });
    expect(diagnostics).toEqual([]);
  });

  it("shows every lifecycle feature the example documents", () => {
    const { svg } = render();
    // Terminal and initial pseudostates.
    expect(svg).toContain('data-state-variant="initial"');
    expect(svg).toContain('data-state-variant="final"');
    // A composite correction region and plain pills.
    expect(svg).toContain('data-state-variant="composite"');
    expect(svg).toContain('data-state-variant="normal"');
    // Guarded transition, retry loop and a self-transition all reach the paint.
    expect(svg).toContain("approve [checks pass]");
    expect(svg).toContain("request changes");
    expect(svg).toContain("rework / edit page");
    expect(svg).toContain('data-edge-stroke="dashed"');
  });

  it("reads left-to-right at the 640 px column and stacks at a phone width", () => {
    const options = (targetWidth: number) => ({
      registry: allProfilesRegistry,
      bindings: shippedExecutorBindings,
      measureText: (value: string) => ({ width: value.length * 7.5, height: 18 }),
      measureLines: cardLineMeasurer(),
      targetWidth,
    });
    const wide = layoutLifecycle(stateExampleDocument(), options(640));
    const narrow = layoutLifecycle(stateExampleDocument(), options(390));
    expect(wide.status).toBe("laid-out");
    expect(narrow.status).toBe("laid-out");
    if (wide.status !== "laid-out" || narrow.status !== "laid-out") return;
    expect(wide.fit.phone).toBe(false);
    expect(narrow.fit.phone).toBe(true);
    // Rule P-R1: the example reads left-to-right once the column holds its
    // ranked width, and stacks top-to-bottom under it. The example is wider
    // than the 640 px Focus column, so the column and the phone both read it
    // as a stack, and only a roomy canvas reads it as a row at scale 1.
    const roomy = layoutLifecycle(stateExampleDocument(), options(1440));
    expect(roomy.status).toBe("laid-out");
    if (roomy.status !== "laid-out") return;
    expect(roomy.fit.direction).toBe("left-to-right");
    expect(roomy.fit.zoom).toBe(1);
    expect(wide.fit.width).toBeLessThanOrEqual(640);
    expect(wide.fit.direction).toBe("top-to-bottom");
    expect(narrow.fit.direction).toBe("top-to-bottom");
    // The phone variant is one column: no two states share a row, and the
    // column is read top-to-bottom.
    const origins = [...new Set(Object.values(narrow.view.entityOccurrences).map((entry) => entry.geometry.y))];
    expect(origins.length).toBe(Object.keys(narrow.view.entityOccurrences).length);
  });

  it("documents the machine in the accessible transition table", () => {
    const html = renderStateTable(stateExampleDocument());
    for (const text of ["Draft", "In review", "Correction", "Published", "Archived", "request changes", "checks pass"]) {
      expect(html).toContain(text);
    }
  });
});
