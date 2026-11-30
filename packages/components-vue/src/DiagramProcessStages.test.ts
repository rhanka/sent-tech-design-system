import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { describe, expect, it } from "vitest";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  m3ProfileRegistry,
  shippedExecutorBindings,
} from "../../diagram-core/dist/index.js";
import { renderSceneSvg } from "../../diagram-canvas/dist/presentation/renderSceneSvg.js";
import { cardLineMeasurer } from "../../diagram-canvas/dist/presentation/diagramCardModel.js";
import { processStageFixture14, processStageFixture6 } from "../../diagram-canvas/test-support/processStageFixtures.js";
import VueFigure from "./DiagramSceneFigure.vue";

describe("process stage lanes Vue host", () => {
  it("renders stage lanes, centred cards, thin pill arrows and role legend for 6 and 14 steps", async () => {
    for (const doc of [processStageFixture6(), processStageFixture14()]) {
      const wrapper = mount(VueFigure as any, {
        props: {
          document: doc,
          presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
          registry: m3ProfileRegistry,
          bindings: shippedExecutorBindings,
          title: doc.documentId,
        },
      });
      await nextTick();
      const root = wrapper.element as HTMLElement;
      expect(root.querySelector("[data-scene-refused]")).toBeNull();
      expect(root.querySelectorAll('[data-scene-kind="process"]').length).toBeGreaterThanOrEqual(11);
      expect(root.querySelectorAll(".st-diagramProcessBox").length).toBeGreaterThanOrEqual(6);
      expect(root.querySelectorAll('[data-scene-edge][data-connector-mode="r7"]').length).toBeGreaterThan(0);
      expect(root.querySelectorAll("[data-process-pill]").length).toBeGreaterThan(0);
      expect(root.querySelector('[data-process-legend][data-scene-legend=""]')).not.toBeNull();
      expect(root.querySelectorAll("[data-process-role]").length).toBeGreaterThanOrEqual(5);
      const svg = renderSceneSvg({
        document: doc,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
        measureLines: cardLineMeasurer(),
        collapsed: [],
        targetWidth: 1280,
      });
      expect(svg.svg).toContain("data-process-legend");
      expect(svg.scene.processLegend?.entries.length).toBe(root.querySelectorAll("[data-process-role]").length);
      wrapper.unmount();
    }
  });
});
