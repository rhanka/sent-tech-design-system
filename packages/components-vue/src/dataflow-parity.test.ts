import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { render, cleanup } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDocument,
  DATAFLOW_PROFILE_ID,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  relationRef,
  shippedExecutorBindings,
  text,
  type SemanticDocument,
} from "../../diagram-core/dist/index.js";
import { renderDataFlowTable } from "../../diagram-canvas/dist/index.js";
import { renderSceneSvg } from "../../diagram-canvas/dist/presentation/renderSceneSvg.js";
import { cardLineMeasurer } from "./diagramCardModel.js";
import VueFigure from "./DiagramSceneFigure.vue";
import SvelteFigure from "../../components-svelte/src/lib/DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.types.js";

afterEach(cleanup);

function dataflowFixture(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("dataflow-parity"), profileRefs: [DATAFLOW_PROFILE_ID] });
  const node = (
    id: string,
    name: string,
    kind: "source" | "transform" | "store" | "sink" | "document",
  ): SemanticDocument["entities"][string] => ({
    id: entityRef(id),
    profile: DATAFLOW_PROFILE_ID,
    type: "node",
    attributes: { name: text(name), kind: enumeration(kind) },
  });
  const inStage = (stageId: string, nodeId: string): SemanticDocument["relations"][string] => ({
    id: relationRef(`${stageId}.${nodeId}`),
    profile: DATAFLOW_PROFILE_ID,
    type: "inStage",
    endpoints: [
      { role: "stage", target: entityRef(stageId) },
      { role: "node", target: entityRef(nodeId) },
    ],
    attributes: {},
  });
  const flow = (
    from: string,
    to: string,
    label: string,
    kind: "stream" | "batch" | "reference",
  ): SemanticDocument["relations"][string] => ({
    id: relationRef(`${from}.${to}`),
    profile: DATAFLOW_PROFILE_ID,
    type: "flow",
    endpoints: [
      { role: "source", target: entityRef(from) },
      { role: "target", target: entityRef(to) },
    ],
    attributes: { label: text(label), kind: enumeration(kind) },
  });
  return {
    ...base,
    entities: {
      "entity:ingest": { id: entityRef("ingest"), profile: DATAFLOW_PROFILE_ID, type: "stage", attributes: { name: text("Ingest") } },
      "entity:serve": { id: entityRef("serve"), profile: DATAFLOW_PROFILE_ID, type: "stage", attributes: { name: text("Serve") } },
      "entity:orders-api": node("orders-api", "Orders API", "source"),
      "entity:raw-orders": node("raw-orders", "Raw orders", "store"),
      "entity:orders-doc": node("orders-doc", "Orders record", "document"),
      "entity:mart": node("mart", "Orders mart", "sink"),
    },
    relations: {
      "relation:ingest.orders-api": inStage("ingest", "orders-api"),
      "relation:ingest.raw-orders": inStage("ingest", "raw-orders"),
      "relation:serve.orders-doc": inStage("serve", "orders-doc"),
      "relation:serve.mart": inStage("serve", "mart"),
      "relation:orders-api.raw-orders": flow("orders-api", "raw-orders", "push", "stream"),
      "relation:raw-orders.orders-doc": flow("raw-orders", "orders-doc", "emit", "batch"),
      "relation:orders-doc.mart": flow("orders-doc", "mart", "lookup", "reference"),
    },
  };
}

describe("dataflow@1 Svelte / Vue / static SVG parity (L4d)", () => {
  it("renders identical boxes, lanes, edges, and lineage table across Svelte, Vue, and renderSceneSvg", async () => {
    const doc = dataflowFixture();
    const presentation = {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {},
      legends: {},
      categoryTokens: [],
    };
    const props = {
      document: doc,
      presentation,
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as DiagramSceneFigureProps["bindings"],
      measureLines: cardLineMeasurer(),
      title: "Parity lineage",
    };

    const vue = mount(VueFigure, { props, attachTo: document.body });
    const svelte = render(SvelteFigure, props);
    try {
      await nextTick();
      await tick();

      // 4 nodes + 2 stage bands share the process paint path in both hosts.
      expect(vue.findAll('[data-scene-kind="process"]')).toHaveLength(6);
      expect(svelte.container.querySelectorAll('[data-scene-kind="process"]')).toHaveLength(6);
      for (const variant of ["source", "store", "document", "sink"] as const) {
        expect(vue.find(`[data-process-variant="${variant}"]`).exists()).toBe(true);
        expect(svelte.container.querySelector(`[data-process-variant="${variant}"]`)).not.toBeNull();
      }
      expect(vue.findAll("[data-scene-edge]")).toHaveLength(3);
      expect(svelte.container.querySelectorAll("[data-scene-edge]")).toHaveLength(3);
      expect(vue.find(".st-diagramDataFlow-fallback").html()).toContain("Data flows and lineage");
      expect(vue.findAll(".st-diagramDataFlow-fallback tbody tr")).toHaveLength(3);
      expect(svelte.container.querySelector(".st-diagramDataFlow-fallback")?.textContent).toContain("Ingest");
      expect(vue.find(".st-diagramProcess-fallback").exists()).toBe(false);

      const staticRendered = renderSceneSvg({
        document: doc,
        presentation,
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureLines: cardLineMeasurer(),
        collapsed: [],
      });
      const svgParser = new DOMParser().parseFromString(staticRendered.svg, "image/svg+xml");
      expect([...svgParser.querySelectorAll(".st-diagramProcessBox")]).toHaveLength(
        vue.element.querySelectorAll(".st-diagramProcessBox").length,
      );
      expect([...svgParser.querySelectorAll(".st-diagramProcessLane")]).toHaveLength(
        vue.element.querySelectorAll(".st-diagramProcessLane").length,
      );
      expect(vue.findAll("[data-scene-edge]")).toHaveLength(staticRendered.scene.edges.length);
      expect(staticRendered.svg).toContain('data-edge-stroke="dashed"');
      expect(vue.find('[data-edge-stroke="dashed"]').exists()).toBe(true);
      expect(renderDataFlowTable(doc)).toContain("Orders mart");
      expect(svgParser.documentElement.getAttribute("data-display-scale")).toBe("1");
      expect(vue.element.getAttribute("data-zoom")).toBe("1");
      expect(svelte.container.querySelector("figure")!.getAttribute("data-zoom")).toBe("1");
    } finally {
      vue.unmount();
    }
  });
});
