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
} from "../../../diagram-core/dist/index.js";
import DiagramSceneFigure from "./DiagramSceneFigure.svelte";
import type { DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

afterEach(cleanup);

function dataflowFixture(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("svelte-dataflow"), profileRefs: [DATAFLOW_PROFILE_ID] });
  const node = (
    id: string,
    name: string,
    kind: "source" | "transform" | "store" | "sink" | "document",
    format?: string,
  ): SemanticDocument["entities"][string] => ({
    id: entityRef(id),
    profile: DATAFLOW_PROFILE_ID,
    type: "node",
    attributes: {
      name: text(name),
      kind: enumeration(kind),
      ...(format === undefined ? {} : { format: text(format) }),
    },
  });
  return {
    ...base,
    entities: {
      "entity:ingest": {
        id: entityRef("ingest"),
        profile: DATAFLOW_PROFILE_ID,
        type: "stage",
        attributes: { name: text("Ingest") },
      },
      "entity:serve": {
        id: entityRef("serve"),
        profile: DATAFLOW_PROFILE_ID,
        type: "stage",
        attributes: { name: text("Serve") },
      },
      "entity:orders-api": node("orders-api", "Orders API", "source"),
      "entity:raw-orders": node("raw-orders", "Raw orders", "store", "json"),
      "entity:mart": node("mart", "Orders mart", "sink"),
    },
    relations: {
      "relation:ingest.orders-api": {
        id: relationRef("ingest.orders-api"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("ingest") },
          { role: "node", target: entityRef("orders-api") },
        ],
        attributes: {},
      },
      "relation:ingest.raw-orders": {
        id: relationRef("ingest.raw-orders"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("ingest") },
          { role: "node", target: entityRef("raw-orders") },
        ],
        attributes: {},
      },
      "relation:serve.mart": {
        id: relationRef("serve.mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("serve") },
          { role: "node", target: entityRef("mart") },
        ],
        attributes: {},
      },
      "relation:orders-api.raw-orders": {
        id: relationRef("orders-api.raw-orders"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("orders-api") },
          { role: "target", target: entityRef("raw-orders") },
        ],
        attributes: { label: text("push"), payload: text("order events"), kind: enumeration("stream") },
      },
      "relation:raw-orders.mart": {
        id: relationRef("raw-orders.mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("raw-orders") },
          { role: "target", target: entityRef("mart") },
        ],
        attributes: { label: text("hourly"), kind: enumeration("batch") },
      },
    },
  };
}

describe("dataflow@1 Svelte host (L4d)", () => {
  it("renders store/source/sink shapes, stage lanes, edges, and the lineage table fallback", async () => {
    const mounted = render(DiagramSceneFigure, {
      document: dataflowFixture(),
      presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      registry: m3ProfileRegistry as DiagramSceneFigureProps["registry"],
      bindings: shippedExecutorBindings as unknown as DiagramSceneFigureProps["bindings"],
      title: "Orders lineage",
    });
    await tick();
    const root = mounted.container;
    expect(root.querySelector("[data-scene-refused]")).toBeNull();
    expect(root.querySelector("figure")?.getAttribute("data-zoom")).toBe("1");
    expect(root.querySelectorAll('[data-scene-kind="process"]')).toHaveLength(5);
    expect(root.querySelectorAll(".st-diagramProcess-svg svg .st-diagramProcessBox")).toHaveLength(3);
    expect(root.querySelectorAll(".st-diagramProcess-svg svg .st-diagramProcessLane")).toHaveLength(2);
    expect(root.querySelectorAll("[data-scene-edge]")).toHaveLength(2);
    expect(root.querySelector('[data-process-variant="store"]')).not.toBeNull();
    expect(root.querySelector('[data-process-variant="source"]')).not.toBeNull();
    expect(root.querySelector('[data-process-variant="sink"]')).not.toBeNull();
    expect(root.querySelector(".st-diagramCard-icon")).toBeNull();
    const fallback = root.querySelector(".st-diagramDataFlow-fallback");
    expect(fallback?.textContent).toContain("Orders mart");
    expect(fallback?.textContent).toContain("order events");
    expect(root.querySelector(".st-diagramProcess-fallback")).toBeNull();
  });
});
