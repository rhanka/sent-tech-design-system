// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { shippedSceneBindings, shippedSceneRegistry, validateSceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { createDossierDiagram } from "../src/element/dom/engines/dossier-diagrams.js";
import { FOCUS_PROCESS_TARGET_WIDTH, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { DossierDiagramError, readDossierScene, resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";

function dataflowScene(): Record<string, unknown> {
  const entity = (id: string, type: string, attributes: Record<string, unknown>) => ({
    id: `entity:${id}`,
    profile: "dataflow@1",
    type,
    attributes,
  });
  const text = (value: string) => ({ kind: "text", value });
  const enumeration = (value: string) => ({ kind: "enum", value });
  return {
    documentId: "document:etl-1",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["dataflow@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities: {
      "entity:ingest": entity("ingest", "stage", { name: text("Ingest") }),
      "entity:serve": entity("serve", "stage", { name: text("Serve") }),
      "entity:orders-api": entity("orders-api", "node", { name: text("Orders API"), kind: enumeration("source") }),
      "entity:raw-orders": entity("raw-orders", "node", {
        name: text("Raw orders"),
        kind: enumeration("store"),
        format: text("json"),
      }),
      "entity:mart": entity("mart", "node", { name: text("Orders mart"), kind: enumeration("sink") }),
    },
    relations: {
      "relation:ingest.orders-api": {
        id: "relation:ingest.orders-api",
        profile: "dataflow@1",
        type: "inStage",
        endpoints: [
          { role: "stage", target: "entity:ingest" },
          { role: "node", target: "entity:orders-api" },
        ],
        attributes: {},
      },
      "relation:ingest.raw-orders": {
        id: "relation:ingest.raw-orders",
        profile: "dataflow@1",
        type: "inStage",
        endpoints: [
          { role: "stage", target: "entity:ingest" },
          { role: "node", target: "entity:raw-orders" },
        ],
        attributes: {},
      },
      "relation:serve.mart": {
        id: "relation:serve.mart",
        profile: "dataflow@1",
        type: "inStage",
        endpoints: [
          { role: "stage", target: "entity:serve" },
          { role: "node", target: "entity:mart" },
        ],
        attributes: {},
      },
      "relation:orders-api.raw-orders": {
        id: "relation:orders-api.raw-orders",
        profile: "dataflow@1",
        type: "flow",
        endpoints: [
          { role: "source", target: "entity:orders-api" },
          { role: "target", target: "entity:raw-orders" },
        ],
        attributes: { label: text("push"), payload: text("order events"), kind: enumeration("stream") },
      },
      "relation:raw-orders.mart": {
        id: "relation:raw-orders.mart",
        profile: "dataflow@1",
        type: "flow",
        endpoints: [
          { role: "source", target: "entity:raw-orders" },
          { role: "target", target: "entity:mart" },
        ],
        attributes: { label: text("hourly"), kind: enumeration("batch") },
      },
    },
  };
}

function inlineSection(id: string, scene: Record<string, unknown>) {
  return { kind: "diagram" as const, id, targetRef: "decision-short", alt: `Diagram ${id}`, scene };
}

describe("Focus dataflow@1 inline scenes (L4d)", () => {
  it("accepts inline dataflow@1 scenes on resolve and read with a clean bridge validation", () => {
    const scene = dataflowScene();
    const resolved = resolveDossierScene(inlineSection("flow-1", scene) as never) as unknown as Record<string, unknown>;
    expect(resolved).toEqual(scene);
    expect(readDossierScene("flow-1", scene)).toEqual(scene);
    expect(
      validateSceneDocument(scene as never, { registry: shippedSceneRegistry, bindings: shippedSceneBindings }),
    ).toEqual([]);
  });

  it("refuses dataflow@1 scenes carrying ports or extensions", () => {
    const withPorts = {
      ...dataflowScene(),
      ports: {
        "port:p1": {
          id: "port:p1",
          profile: "dataflow@1",
          type: "port",
          owner: "entity:mart",
          name: "p1",
          direction: "out",
          attributes: {},
        },
      },
    };
    expect(() => resolveDossierScene(inlineSection("bad-ports", withPorts) as never)).toThrowError(
      DossierDiagramError,
    );
    const withExtension = {
      ...dataflowScene(),
      extensions: [
        {
          namespace: "sentropic:process-flow",
          schemaVersion: "1",
          scope: { kind: "document" },
          validation: "validated",
          contentHash: "fnv1a64:0000000000000000",
          source: "{}",
        },
      ],
    };
    expect(() => readDossierScene("bad-ext", withExtension)).toThrow(
      expect.objectContaining({ sectionId: "bad-ext", code: "diagram-source-unsupported" }),
    );
  });

  it("pins dataflow@1 to the 640px Focus column with flow boxes, visible labels and a lineage table", () => {
    expect(FOCUS_PROCESS_TARGET_WIDTH).toBe(640);
    const prep = prepareDossierDiagram("flow-1", "Orders lineage", dataflowScene() as never);
    expect(prep.layout.targetWidth).toBe(640);
    expect(prep.folded.svg).toBe(prep.expanded.svg);
    expect(prep.expanded.svg).toContain('data-process-variant="store"');
    expect(prep.expanded.svg).toContain('data-process-variant="source"');
    expect(prep.expanded.svg).toContain("push");
    const drawing = createDossierDiagram(
      document,
      { kind: "diagram", id: "flow-1", targetRef: "decision-short", alt: "Orders lineage", scene: dataflowScene() } as never,
    );
    document.body.append(drawing.root);
    drawing.connect();
    expect(drawing.root.querySelector(".st-diagramDataFlowTable")?.textContent).toContain("Orders mart");
    expect(drawing.root.querySelector(".st-diagramDataFlowTable")?.textContent).toContain("order events");
    drawing.destroy();
    drawing.root.remove();
  });
});
