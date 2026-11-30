import { describe, expect, it } from "vitest";
import {
  allProfilesRegistry,
  createDocument,
  DATAFLOW_PROFILE_ID,
  dataflowNotation,
  dataflowProfile,
  DIAGRAM_NOTATION_PIN,
  documentRef,
  entityRef,
  enumeration,
  imposedAdapterFor,
  m3ProfileRegistry,
  notationForProfile,
  relationRef,
  resolveNotation,
  SCOPED_CONSTRAINTS_ADAPTER,
  shippedExecutorBindings,
  text,
  validateDocument,
  validateNotation,
  validateProfile,
  type SemanticDocument,
} from "../src/index.js";

const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings };

function makeDataflowDocument(): SemanticDocument {
  const base = createDocument({
    documentId: documentRef("etl-1"),
    profileRefs: [DATAFLOW_PROFILE_ID],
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
      "entity:orders-api": {
        id: entityRef("orders-api"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Orders API"), kind: enumeration("source") },
      },
      "entity:raw-orders": {
        id: entityRef("raw-orders"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Raw orders"), kind: enumeration("store"), format: text("json") },
      },
      "entity:conformed": {
        id: entityRef("conformed"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Conformed"), kind: enumeration("transform") },
      },
      "entity:orders-doc": {
        id: entityRef("orders-doc"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Orders record"), kind: enumeration("document") },
      },
      "entity:mart": {
        id: entityRef("mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "node",
        attributes: { name: text("Orders mart"), kind: enumeration("sink") },
      },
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
      "relation:serve.conformed": {
        id: relationRef("serve.conformed"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("serve") },
          { role: "node", target: entityRef("conformed") },
        ],
        attributes: {},
      },
      "relation:serve.orders-doc": {
        id: relationRef("serve.orders-doc"),
        profile: DATAFLOW_PROFILE_ID,
        type: "inStage",
        endpoints: [
          { role: "stage", target: entityRef("serve") },
          { role: "node", target: entityRef("orders-doc") },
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
      "relation:raw-orders.conformed": {
        id: relationRef("raw-orders.conformed"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("raw-orders") },
          { role: "target", target: entityRef("conformed") },
        ],
        attributes: { label: text("hourly"), payload: text("order rows"), kind: enumeration("batch") },
      },
      "relation:conformed.orders-doc": {
        id: relationRef("conformed.orders-doc"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("conformed") },
          { role: "target", target: entityRef("orders-doc") },
        ],
        attributes: { label: text("emit"), kind: enumeration("stream") },
      },
      "relation:orders-doc.mart": {
        id: relationRef("orders-doc.mart"),
        profile: DATAFLOW_PROFILE_ID,
        type: "flow",
        endpoints: [
          { role: "source", target: entityRef("orders-doc") },
          { role: "target", target: entityRef("mart") },
        ],
        attributes: { label: text("lookup"), kind: enumeration("reference") },
      },
    },
  };
}

describe("dataflow@1 profile and registry (L4d)", () => {
  it("registers dataflow@1 in m3ProfileRegistry, allProfilesRegistry and shippedExecutorBindings", () => {
    expect(DATAFLOW_PROFILE_ID).toBe("dataflow@1");
    expect(dataflowProfile.completeness).toBe("complete");
    expect(m3ProfileRegistry.get(DATAFLOW_PROFILE_ID)).toBe(dataflowProfile);
    expect(allProfilesRegistry.get(DATAFLOW_PROFILE_ID)).toBe(dataflowProfile);
    expect(imposedAdapterFor(DATAFLOW_PROFILE_ID)).toBe(SCOPED_CONSTRAINTS_ADAPTER);
    expect(shippedExecutorBindings.rows.some((r) => r.profileId === DATAFLOW_PROFILE_ID)).toBe(true);
    expect(validateProfile(dataflowProfile, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([]);
  });

  it("keeps DIAGRAM_NOTATION_PIN untouched", () => {
    expect(DIAGRAM_NOTATION_PIN).toEqual({
      id: "diagram-notation",
      version: "1",
      contentDigest: "b4bfa7174a7a53ec23b8a8d7580d6bdfc3bab7f29deb1204aa2e4ce12424909f",
    });
  });

  it("marks stage without container: true so layout stays single-level", () => {
    const stage = dataflowProfile.entityTypes.find((t) => t.id === "stage");
    expect(stage?.container).toBeUndefined();
  });

  it("exposes dataflowNotation through notationForProfile", () => {
    expect(notationForProfile(DATAFLOW_PROFILE_ID)).toBe(dataflowNotation);
  });
});

describe("dataflow@1 notation executor (L4d)", () => {
  it("validates dataflowNotation against dataflowProfile", () => {
    expect(validateNotation(dataflowNotation, dataflowProfile)).toEqual([]);
  });

  it("resolves node roles/variants, stage lanes and flow encodings", () => {
    const doc = makeDataflowDocument();
    const resolved = resolveNotation(dataflowNotation, dataflowProfile, doc);
    expect(resolved.entities["entity:orders-api"]).toMatchObject({
      role: "flow-node",
      nature: "data",
      variant: "data",
    });
    expect(resolved.entities["entity:orders-doc"]).toMatchObject({
      role: "flow-node",
      nature: "data",
      variant: "document",
    });
    expect(resolved.entities["entity:ingest"]).toMatchObject({ role: "lane", nature: "responsibility" });
    expect(resolved.relations["relation:orders-api.raw-orders"]).toMatchObject({
      encoding: "arrow",
      ends: "arrow",
      provisional: false,
    });
    expect(resolved.relations["relation:orders-doc.mart"]).toMatchObject({
      encoding: "arrow",
      ends: "arrow",
      provisional: true,
    });
  });

  it("passes validateDocument on the synthetic ETL fixture", () => {
    expect(validateDocument(makeDataflowDocument(), options).filter((d) => d.severity === "error")).toEqual(
      [],
    );
  });
});
