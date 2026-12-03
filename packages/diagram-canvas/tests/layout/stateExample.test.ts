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
    expect(narrow.fit.height).toBeGreaterThan(narrow.fit.width);
  });

  it("documents the machine in the accessible transition table", () => {
    const html = renderStateTable(stateExampleDocument());
    for (const text of ["Draft", "In review", "Correction", "Published", "Archived", "request changes", "checks pass"]) {
      expect(html).toContain(text);
    }
  });
});
