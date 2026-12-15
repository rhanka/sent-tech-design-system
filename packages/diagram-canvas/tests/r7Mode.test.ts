import {
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  documentRef,
  entityRef,
  occurrenceRef,
  relationRef,
  type DiagramPresentation,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { isR7ConnectorPresentation } from "../src/r7Mode.js";

/**
 * One relation of one type, with the endpoints a relation must carry. The
 * document shape is the minimum `isR7ConnectorPresentation` reads: profiles,
 * relations (their `type`) and, when a view is given, the relation it draws.
 */
function documentOf(profile: string, types: readonly string[]): SemanticDocument {
  const relations = Object.fromEntries(types.map((type, index) => [
    relationRef(`r${index + 1}`),
    {
      id: relationRef(`r${index + 1}`),
      profile,
      type,
      endpoints: [
        { role: "source", target: entityRef("a") },
        { role: "target", target: entityRef("b") },
      ],
      attributes: {},
    },
  ]));
  return {
    documentId: documentRef(`r7-mode-${profile.replace(/[^a-z0-9-]/g, "-")}`),
    schemaVersion: 5,
    revision: 1,
    profileRefs: [profile],
    typeDefinitions: {},
    entities: {
      [entityRef("a")]: { id: entityRef("a"), profile, type: "node", attributes: {} },
      [entityRef("b")]: { id: entityRef("b"), profile, type: "node", attributes: {} },
    },
    relations,
    ports: {},
    resources: {},
    extensions: [],
  } as unknown as SemanticDocument;
}

/** A view drawing every relation of the document through two card occurrences. */
function viewOf(document: SemanticDocument): ViewDocument {
  const ids = Object.keys(document.relations);
  return {
    viewId: "main",
    semanticDocumentId: document.documentId,
    entityOccurrences: {
      [occurrenceRef("e.a")]: { id: occurrenceRef("e.a"), entity: entityRef("a"), geometry: { x: 0, y: 0, width: 100, height: 60 } },
      [occurrenceRef("e.b")]: { id: occurrenceRef("e.b"), entity: entityRef("b"), geometry: { x: 200, y: 0, width: 100, height: 60 } },
    },
    portOccurrences: {},
    relationOccurrences: Object.fromEntries(ids.map((id) => [
      occurrenceRef(`r.${id.replace(/[^a-z0-9-]/g, "-")}`),
      {
        id: occurrenceRef(`r.${id.replace(/[^a-z0-9-]/g, "-")}`),
        relation: id,
        endpoints: [
          { role: "source", occurrence: occurrenceRef("e.a") },
          { role: "target", occurrence: occurrenceRef("e.b") },
        ],
      },
    ])),
    groups: {},
  } as unknown as ViewDocument;
}

/** A v1-anatomy presentation: full cards, no authored relation style. */
const v1Presentation: DiagramPresentation = {
  contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN,
  entities: {
    [occurrenceRef("e.a")]: { form: "card", text: { title: "A" } },
    [occurrenceRef("e.b")]: { form: "card", text: { title: "B" } },
  },
  legends: {},
  categoryTokens: [],
};

describe("isR7ConnectorPresentation — every architecture scene takes the r7 route (R26-06)", () => {
  it("returns true for a generic@2 document with v1 anatomy and no relation style, with and without a view (R26-06)", () => {
    const document = documentOf("generic@2", ["association"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, document)).toBe(true);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(document), document)).toBe(true);
  });

  it("returns true for a generic@1 document with v1 anatomy and no relation style (R26-06)", () => {
    const document = documentOf("generic@1", ["association"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, document)).toBe(true);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(document), document)).toBe(true);
  });

  it("leaves erd@1, an all-numbered-flow view, an archimate@2 document and a bare presentation out (R26-06)", () => {
    const erd = documentOf("erd@1", ["association"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, erd)).toBe(false);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(erd), erd)).toBe(false);

    const flowOnly = documentOf("generic@2", ["flow-step", "contains"]);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(flowOnly), flowOnly)).toBe(false);

    const archimate = documentOf("archimate@2", ["association"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, archimate)).toBe(false);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(archimate), archimate)).toBe(false);

    expect(isR7ConnectorPresentation(v1Presentation, undefined, undefined)).toBe(false);
    expect(isR7ConnectorPresentation(undefined, undefined, undefined)).toBe(false);
  });

  it("stays true for a process@1 or dataflow@1 document and for any v2 anatomy, as before (R26-06)", () => {
    const process = documentOf("process@1", ["step"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, process)).toBe(true);
    const dataflow = documentOf("dataflow@1", ["flow"]);
    expect(isR7ConnectorPresentation(v1Presentation, undefined, dataflow)).toBe(true);

    const archimate = documentOf("archimate@2", ["association"]);
    const generic = documentOf("generic@2", ["association"]);
    const compactView = { ...viewOf(archimate), presentation: { anatomy: "v2" } } as unknown as ViewDocument;
    expect(isR7ConnectorPresentation(v1Presentation, compactView, archimate)).toBe(true);
    expect(isR7ConnectorPresentation(v1Presentation, viewOf(generic), generic)).toBe(true);
  });
});
