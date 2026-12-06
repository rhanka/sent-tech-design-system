import { describe, expect, it } from "vitest";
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
} from "@sentropic/diagram-core";
import { cardLineMeasurer } from "../src/presentation/diagramCardModel.js";
import { renderDataFlowTable } from "../src/presentation/process.js";
import { renderSceneSvg } from "../src/presentation/renderSceneSvg.js";
import { processStageFixture6 } from "../test-support/processStageFixtures.js";

const presentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
} as const;

function render(document: SemanticDocument, targetWidth = 1280) {
  return renderSceneSvg({
    legend: "top-right",
    legendMode: "expanded",
    document,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: { ...presentation },
    measureLines: cardLineMeasurer(),
    collapsed: [],
    targetWidth,
  });
}

function miniDataflow(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("merge-mini"), profileRefs: [DATAFLOW_PROFILE_ID] });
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
      "entity:api": {
        id: entityRef("api"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Orders API"), kind: enumeration("source") },
      },
      "entity:raw": {
        id: entityRef("raw"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Raw orders"), kind: enumeration("store"), format: text("json") },
      },
      "entity:mart": {
        id: entityRef("mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Orders mart"), kind: enumeration("sink") },
      },
    },
    relations: {
      "relation:ingest.api": {
        id: relationRef("ingest.api"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("ingest") },
          { role: "node", target: entityRef("api") },
        ],
        attributes: {},
      },
      "relation:serve.raw": {
        id: relationRef("serve.raw"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("serve") },
          { role: "node", target: entityRef("raw") },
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
      "relation:api.raw": {
        id: relationRef("api.raw"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("api") },
          { role: "target", target: entityRef("raw") },
        ],
        attributes: { label: text("push"), kind: enumeration("stream"), payload: text("order events") },
      },
      "relation:raw.mart": {
        id: relationRef("raw.mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("raw") },
          { role: "target", target: entityRef("mart") },
        ],
        attributes: { label: text("hourly"), kind: enumeration("batch") },
      },
    },
  };
}

describe("process lanes + dataflow merge (PR 366)", () => {
  it("still renders process@1 lanes with a role legend", () => {
    const rendered = render(processStageFixture6());
    expect(rendered.result.status).toBe("laid-out");
    expect(rendered.scene.processLegend).toBeDefined();
    expect((rendered.scene as { processConnectors?: boolean }).processConnectors).toBe(true);
    expect(rendered.svg).toContain("data-process-role=");
  });

  it("still renders dataflow@1 shapes and the lineage table", () => {
    const doc = miniDataflow();
    const rendered = render(doc, 640);
    expect(rendered.result.status).toBe("laid-out");
    expect((rendered.scene as { processConnectors?: boolean }).processConnectors).toBe(true);
    expect(rendered.svg).toContain('data-process-variant="store"');
    expect(rendered.svg).toContain('data-process-variant="source"');
    expect(rendered.svg).toContain('data-process-variant="sink"');
    expect(rendered.svg).not.toContain("st-diagramCard");
    const html = renderDataFlowTable(doc);
    expect(html).toContain("st-diagramDataFlowTable");
    expect(html).toContain("order events");
  });
});
