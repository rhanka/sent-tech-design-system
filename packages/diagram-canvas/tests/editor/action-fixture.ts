import {
  createDocument, createView, documentRef, occurrenceRef, pinOccurrence, portRef, viewRef,
  type EntityOccurrence, type PortOccurrence, type SemanticPort,
} from "@sentropic/diagram-core";
import { EDITOR_PROJECT_SCHEMA, type EditorProjectV1 } from "../../src/editor/core/index.js";
import { twoViews } from "./session-fixture.js";

export function atlasDrawing() {
  const f = twoViews(), { project, viewId, groupOcc, childOcc, grandchildOcc, copy, siblingOcc } = f;
  const view = project.views[viewId]!;
  const card = view.entityOccurrences[grandchildOcc]!.entity;
  const outside = view.entityOccurrences[siblingOcc]!.entity;
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  function place(id: typeof groupOcc, x: number, y: number, width: number, height: number) {
    entityOccurrences[id] = { ...view.entityOccurrences[id]!, geometry: { x, y, width, height } };
  }
  place(groupOcc, 24, 24, 832, 492);
  place(childOcc, 66, 148, 748, 322);
  place(grandchildOcc, 100, 278, 264, 126);
  place(copy, 510, 278, 264, 126);
  place(siblingOcc, 1024, 278, 264, 126);
  const ports: Record<string, SemanticPort> = {}, portOccurrences: Record<string, PortOccurrence> = {};
  function port(local: string, ownerOccurrence: typeof groupOcc, direction: "in" | "out") {
    const port = portRef(local), id = occurrenceRef(local);
    ports[port] = { id: port, profile: project.profile, type: "port",
      owner: entityOccurrences[ownerOccurrence]!.entity, name: local, direction, attributes: {} };
    portOccurrences[id] = { id, port, ownerOccurrence, side: direction === "out" ? "east" : "west", order: 0, anchor: 0.4 };
    return id;
  }
  const output = port("output", copy, "out"), input = port("input", siblingOcc, "in");
  const placement = pinOccurrence(project.placements[viewId]!, view, grandchildOcc, 106, 290, { w: 270, h: 124 });
  const entities = { ...project.document.entities };
  for (const [id, name] of [[card, "Library"], [outside, "Publisher"], [entityOccurrences[groupOcc]!.entity, "Platform"],
    [entityOccurrences[childOcc]!.entity, "Collections"]] as const) {
    entities[id] = { ...entities[id]!, attributes: { name: { kind: "text", value: name } } };
  }
  return { ...f, card, outside, input, output, project: { ...project,
    document: { ...project.document, entities, ports }, placements: { [viewId]: placement },
    views: { ...project.views, [viewId]: { ...view, entityOccurrences, portOccurrences } } } };
}

export function archimateDrawing(): EditorProjectV1 {
  const profile = "archimate@2", documentId = documentRef("architecture"), viewId = viewRef("overview");
  return { schema: EDITOR_PROJECT_SCHEMA, projectId: "architecture", profile,
    document: createDocument({ documentId, profileRefs: [profile] }),
    views: { [viewId]: createView({ viewId, semanticDocumentId: documentId }) }, placements: {}, presentations: {}, folds: {} };
}
