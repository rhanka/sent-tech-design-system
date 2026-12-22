// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { shippedSceneBindings, shippedSceneRegistry, validateSceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { createDossierDiagram } from "../src/element/dom/engines/dossier-diagrams.js";
import { buildDocumentedEvalLineage, buildEvalLineage, type EvalLineage, type EvalLineageProjection } from "../src/focus-diagrams/eval-lineage.js";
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

const lineageInput = {
  label: "Provenance",
  nodes: [
    { id: "prompt", kind: "prompt", label: "Consigne", evidenceId: "prompt-ref" },
    { id: "run", kind: "run", label: "Extraction", evidenceId: "run-a" },
    { id: "score", kind: "result", label: "Score", evidenceId: "score" },
  ],
  edges: [
    { from: "prompt", to: "run", relation: "uses", evidenceId: "run-a" },
    { from: "run", to: "score", relation: "produces", evidenceId: "score" },
  ],
} as const satisfies EvalLineage;

function mountLineage(projection: EvalLineageProjection) {
  const live = createDossierDiagram(document, inlineSection("lineage", projection.scene as never) as never, undefined, projection, "fr");
  document.body.append(live.root);
  live.connect();
  const viewport = live.root.querySelector<HTMLElement>(".st-diagramSceneFigure-viewport")!;
  return {
    root: live.root,
    viewport,
    readout: () => live.root.querySelector('[role="status"]')!.textContent,
    active: () => [...live.root.querySelectorAll("[data-lineage-active]")],
    press: (key: string) => viewport.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
    destroy() { live.destroy(); live.root.remove(); },
  };
}

describe("Focus evaluation lineage", () => {
  it("mounts the live figure like every other dossier diagram, with a print fallback", () => {
    const lineage = mountLineage(buildEvalLineage(lineageInput));
    expect(lineage.root.querySelectorAll(".st-dossier__diagramLive .st-diagramSceneFigure")).toHaveLength(1);
    expect(lineage.root.querySelectorAll("[data-scene-occurrence]")).toHaveLength(3);
    expect(lineage.root.querySelectorAll('img[data-st-diagram-print="lineage"]')).toHaveLength(1);
    expect([...lineage.root.querySelectorAll("[data-scene-label]")].map((label) => label.textContent?.trim()).sort())
      .toEqual(["produces", "used by"]);
    expect(lineage.root.querySelector('[aria-label="Zoom avant"]')).not.toBeNull();
    expect(lineage.root.querySelector("[data-scene-kind] button[aria-expanded]")).toBeNull();
    expect(lineage.viewport.getAttribute("aria-label")).toMatch(/^Provenance\. Parcourez la provenance/);
    lineage.destroy();
  });

  it("explores nodes and their relationships by keyboard and pointer", () => {
    const lineage = mountLineage(buildEvalLineage(lineageInput));
    lineage.press("End");
    lineage.press("Enter");
    expect(lineage.readout()).toMatch(/^Score \(score\).*Extraction produces Score.*Épinglé$/);
    expect(lineage.active()).toHaveLength(2);
    expect(lineage.active().filter((mark) => mark.hasAttribute("data-scene-edge"))).toHaveLength(1);
    lineage.press("Escape");
    expect(lineage.active()).toEqual([]);
    lineage.root.querySelector('[data-lineage-node="1"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(lineage.readout()).toMatch(/^Extraction \(run\)/);
    expect(lineage.active()).toHaveLength(3);
    lineage.destroy();
  });

  it("follows a moving pointer but not a layout shift under a still one", () => {
    const lineage = mountLineage(buildEvalLineage(lineageInput));
    const node = lineage.root.querySelector('[data-lineage-node="1"]')!;
    lineage.press("End");
    node.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    expect(lineage.readout()).toMatch(/^Score /);
    node.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    expect(lineage.readout()).toMatch(/^Extraction /);
    lineage.destroy();
  });

  it("marks a node again after the figure replaces it", async () => {
    const lineage = mountLineage(buildEvalLineage(lineageInput));
    lineage.press("Home");
    const node = lineage.root.querySelector('[data-lineage-node="0"]')!;
    const replacement = node.cloneNode(true) as Element;
    replacement.removeAttribute("data-lineage-node");
    replacement.removeAttribute("data-lineage-active");
    node.replaceWith(replacement);
    await new Promise((resolve) => setTimeout(resolve));
    expect(replacement.getAttribute("data-lineage-node")).toBe("0");
    expect(replacement.hasAttribute("data-lineage-active")).toBe(true);
    lineage.destroy();
  });

  it("opens the relationship table of a documented lineage", () => {
    const documented = mountLineage(buildDocumentedEvalLineage({
      label: lineageInput.label,
      nodes: lineageInput.nodes,
      edges: [{
        ...lineageInput.edges[0], revision: "r1", relationshipLabel: "used-by", status: "observed",
        sourceLocator: { sourceId: "log", locator: { kind: "lines", start: 1, end: 1 } },
      }],
    }, { sources: [{ id: "log", mediaType: "text/plain", data: btoa("one line") }] as never }));
    expect(documented.root.querySelectorAll(".st-diagramDataFlowTable[open]")).toHaveLength(1);
    documented.destroy();
    const plain = mountLineage(buildEvalLineage(lineageInput));
    expect(plain.root.querySelector(".st-diagramDataFlowTable")?.hasAttribute("open")).toBe(false);
    plain.destroy();
  });
});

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
