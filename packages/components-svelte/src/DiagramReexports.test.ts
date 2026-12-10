import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  lowerLayoutHintsV2,
  occurrenceRef,
  shippedSceneBindings,
  shippedSceneRegistry,
} from "../dist/index.js";
import type {
  SceneDocument,
  ScenePresentation,
} from "../dist/index.js";
import { describe, expect, it } from "vitest";

describe("Diagram re-exports from DS index", () => {
  it("exports diagram-core values", () => {
    // Check that the values are defined
    expect(DIAGRAM_PRESENTATION_V2_CONTRACT_PIN).toBeDefined();
    expect(typeof lowerLayoutHintsV2).toBe("function");
    expect(typeof occurrenceRef).toBe("function");
  });

  it("exports diagram-canvas/diagramSceneModel values", () => {
    expect(shippedSceneBindings).toBeDefined();
    expect(shippedSceneRegistry).toBeDefined();
  });

  it("exports diagram-canvas/diagramSceneModel types", () => {
    // Type-only test: if this compiles, the types are correctly exported
    const _doc: SceneDocument | null = null;
    const _pres: ScenePresentation | null = null;
    // If we get here, the types compile correctly
    expect(true).toBe(true);
  });
});
