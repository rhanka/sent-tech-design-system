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
import { layoutMeasured } from "../src/layout/measured.js";
import { cardLineMeasurer } from "../src/presentation/diagramCardModel.js";
import type { LayoutOptions } from "../src/layout/types.js";
import type { ScenePresentation } from "../src/presentation/diagramSceneModel.js";
import { renderDataFlowTable } from "../src/presentation/process.js";
import { renderSceneSvg } from "../src/presentation/renderSceneSvg.js";

const baseOptions = (targetWidth = 640): LayoutOptions => ({
  registry: m3ProfileRegistry,
  bindings: shippedExecutorBindings,
  measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
  measureLines: cardLineMeasurer(),
  targetWidth,
});

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

const render = (doc: SemanticDocument, targetWidth = 640) =>
  renderSceneSvg({
    document: doc,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: emptyPresentation,
    measureLines: cardLineMeasurer(),
    collapsed: [],
    targetWidth,
  });

function etlDocument(): SemanticDocument {
  const base = createDocument({ documentId: documentRef("etl-1"), profileRefs: [DATAFLOW_PROFILE_ID] });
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
  const stage = (id: string, name: string): SemanticDocument["entities"][string] => ({
    id: entityRef(id),
    profile: DATAFLOW_PROFILE_ID,
    type: "stage",
    attributes: { name: text(name) },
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
    payload?: string,
  ): SemanticDocument["relations"][string] => ({
    id: relationRef(`${from}.${to}`),
    profile: DATAFLOW_PROFILE_ID,
    type: "flow",
    endpoints: [
      { role: "source", target: entityRef(from) },
      { role: "target", target: entityRef(to) },
    ],
    attributes: {
      label: text(label),
      kind: enumeration(kind),
      ...(payload === undefined ? {} : { payload: text(payload) }),
    },
  });
  return {
    ...base,
    entities: {
      "entity:ingest": stage("ingest", "Ingest"),
      "entity:serve": stage("serve", "Serve"),
      "entity:orders-api": node("orders-api", "Orders API", "source"),
      "entity:raw-orders": node("raw-orders", "Raw orders", "store", "json"),
      "entity:conformed": node("conformed", "Conformed", "transform"),
      "entity:orders-doc": node("orders-doc", "Orders record", "document"),
      "entity:mart": node("mart", "Orders mart", "sink"),
    },
    relations: {
      "relation:ingest.orders-api": inStage("ingest", "orders-api"),
      "relation:ingest.raw-orders": inStage("ingest", "raw-orders"),
      "relation:serve.conformed": inStage("serve", "conformed"),
      "relation:serve.orders-doc": inStage("serve", "orders-doc"),
      "relation:serve.mart": inStage("serve", "mart"),
      "relation:orders-api.raw-orders": flow("orders-api", "raw-orders", "push", "stream", "order events"),
      "relation:raw-orders.conformed": flow("raw-orders", "conformed", "hourly", "batch", "order rows"),
      "relation:conformed.orders-doc": flow("conformed", "orders-doc", "emit", "stream"),
      "relation:orders-doc.mart": flow("orders-doc", "mart", "lookup", "reference"),
    },
  };
}

describe("dataflow@1 flow layout (L4d)", () => {
  it("lays out a multi-stage ETL document with stage bands and labelled flows", () => {
    const result = layoutMeasured(etlDocument(), baseOptions());
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    const entities = Object.values(result.view.entityOccurrences);
    // 5 nodes + 2 stage bands, zero crossings on the linear chain by construction.
    expect(entities).toHaveLength(7);
    // Containment relations project as stage bands, so only the 4 flows get edge occurrences.
    const relations = Object.values(result.view.relationOccurrences);
    expect(relations).toHaveLength(4);
    const dashed = relations.filter((o) => o.strokeStyle === "dashed");
    expect(dashed.map((o) => String(o.relation)).sort()).toEqual(["relation:orders-doc.mart"]);
  });

  it("keeps a fitting lineage branch band at the phone width, with no card label gutter reserved", () => {
    const base = createDocument({ documentId: documentRef("lineage-band"), profileRefs: [DATAFLOW_PROFILE_ID] });
    const node = (id: string, name: string, kind: string): SemanticDocument["entities"][string] => ({
      id: entityRef(id),
      profile: DATAFLOW_PROFILE_ID,
      type: "node",
      attributes: { name: text(name), kind: enumeration(kind) },
    });
    const link = (from: string, to: string): SemanticDocument["relations"][string] => ({
      id: relationRef(`${from}.${to}`),
      profile: DATAFLOW_PROFILE_ID,
      type: "flow",
      endpoints: [
        { role: "source", target: entityRef(from) },
        { role: "target", target: entityRef(to) },
      ],
      attributes: {},
    });
    const doc: SemanticDocument = {
      ...base,
      entities: {
        "entity:extract": node("extract", "Extraction brute", "source"),
        "entity:clean": node("clean", "Transformation A1", "transform"),
        "entity:join": node("join", "Transformation B2", "transform"),
        "entity:store": node("store", "Entrepôt", "store"),
      },
      relations: {
        "relation:extract.clean": link("extract", "clean"),
        "relation:extract.join": link("extract", "join"),
        "relation:clean.store": link("clean", "store"),
        "relation:join.store": link("join", "store"),
      },
    };
    const result = layoutMeasured(doc, baseOptions(390));
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.fit.direction).toBe("top-to-bottom");
    const clean = result.view.entityOccurrences["occurrence:e.clean"]!.geometry;
    const join = result.view.entityOccurrences["occurrence:e.join"]!.geometry;
    // The band spans 356 px: it fits the 390 px column but leaves less than the
    // 48 px a 16:9 card would reserve for its route label. A lineage box has no
    // such gutter, so the two 166 px siblings stay side by side on one band.
    const band = Math.max(clean.x + clean.width, join.x + join.width) - Math.min(clean.x, join.x);
    expect(band).toBeGreaterThan(390 - 48);
    expect(band).toBeLessThanOrEqual(390);
    expect(clean).toMatchObject({ width: 166, height: 52 });
    expect(join.y).toBe(clean.y);
    expect(join.x - (clean.x + clean.width)).toBe(24);
  });
});

describe("dataflow@1 SVG shapes (L4d)", () => {
  it("renders store cylinder, document folded corner, source/sink and transform shapes without card chrome", () => {
    const { result, svg } = render(etlDocument());
    expect(result.status).toBe("laid-out");
    expect(svg).toContain('data-process-variant="store"');
    expect(svg).toContain('data-process-variant="document"');
    expect(svg).toContain('data-process-variant="source"');
    expect(svg).toContain('data-process-variant="sink"');
    expect(svg).toContain('data-process-variant="transform"');
    // Cylinder top rim + document folded corner markers.
    expect(svg).toContain("<ellipse");
    expect(svg).toContain("data-dataflow-fold");
    // Parallelograms for source/sink.
    expect(svg).toContain("<polygon");
    // Visible flow labels and arrowheads, no component-card chrome.
    expect(svg).toContain("push");
    expect(svg).toContain('data-edge-arrowhead="arrow"');
    expect(svg).not.toContain("st-diagramCard");
    expect(svg).not.toContain("data-process-step-badge");
    // Deterministic SVG bytes across repeated runs.
    expect(render(etlDocument()).svg).toBe(svg);
  });
});

describe("dataflow@1 lineage table (L4d)", () => {
  it("renders a Stage | Source | Flow / Payload | Target table", () => {
    const html = renderDataFlowTable(etlDocument());
    expect(html).toContain("st-diagramDataFlowTable");
    expect(html).toContain("<th scope=\"col\">Stage</th>");
    expect(html).toContain("<th scope=\"col\">Source</th>");
    expect(html).toContain("<th scope=\"col\">Flow / Payload</th>");
    expect(html).toContain("<th scope=\"col\">Target</th>");
    expect(html).toContain("Orders API");
    expect(html).toContain("order events");
    expect(html).toContain("Orders mart");
    expect(html).toContain("Ingest");
    expect(html).toContain("Serve");
  });
});
