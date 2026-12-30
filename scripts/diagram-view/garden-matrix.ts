import { createView, occurrenceRef, viewRef } from "@sentropic/diagram-core";
import { sourceForView, serializeView } from "@sentropic/diagram-canvas/views";
import { drawing } from "../../packages/diagram-canvas/src/views/host.js";
import { layoutNames, missingLayoutData, notationNames } from "../../packages/diagram-canvas/src/views/choices.js";
import { projectGraph } from "../../packages/diagram-canvas/src/views/project.js";
import { erdDocument } from "../../packages/diagram-canvas/src/views/fixtures/examples.js";
import type { DocumentSource, LayoutId, NotationId } from "../../packages/diagram-canvas/src/views/index.js";
import { gardenProject, gardenView } from "./garden.js";

function sources() {
  const garden = gardenProject("fr");
  const entities = Object.fromEntries(Object.entries(garden.document.entities).map(([id, entity], i) =>
    [id, { ...entity, attributes: { ...entity.attributes, createdAt: { kind: "date" as const, value: `2026-12-${10 + i}T00:00:00Z` } } }]));
  const relations = Object.fromEntries(Object.entries(garden.document.relations).map(([id, relation], i) =>
    [id, { ...relation, attributes: { ...relation.attributes, step: { kind: "quantity" as const, value: i, unit: "index" } } }]));
  const dated = sourceForView({ ...garden, document: { ...garden.document, entities, relations } }, gardenView);

  const document = erdDocument as unknown as DocumentSource["document"], viewId = viewRef("orders");
  const view = { ...createView({ viewId, semanticDocumentId: document.documentId }),
    entityOccurrences: Object.fromEntries(Object.values(document.entities).map((entity, i) => {
      const id = occurrenceRef(entity.id.slice("entity:".length));
      return [id, { id, entity: entity.id, geometry: { x: i * 320, y: 24, width: 280, height: 180 } }];
    })),
    relationOccurrences: Object.fromEntries(Object.values(document.relations).map(relation => {
      const id = occurrenceRef(relation.id.slice("relation:".length));
      return [id, { id, relation: relation.id, endpoints: relation.endpoints.map(({ role, target }) =>
        ({ role, occurrence: occurrenceRef(target.slice("entity:".length)) })) }];
    })),
  };
  return { dated, tables: sourceForView({ document, views: { [viewId]: view } }, viewId) };
}

export function matrix() {
  const { dated, tables } = sources();
  return (Object.keys(layoutNames) as LayoutId[]).flatMap(layout => (Object.keys(notationNames) as NotationId[]).map(notation => {
    const source = layout === "erd" || layout === "class" ? tables : dated;
    const input = { ...source, authored: { ...source.authored, choice: { layout, notation } } };
    const missing = missingLayoutData(layout, projectGraph(input), layout === "file");
    if (missing) throw new Error(`${layout}/${notation} requires ${missing}`);
    const plan = drawing(input, { locale: "fr", title: "Jardin partagé", prefix: "matrix-", containerWidth: 358 }, undefined, false, true, true);
    return { layout, notation, svg: serializeView(plan), bodyIds: plan.facts.boxes.filter(box => !box.container).map(box => box.id) };
  }));
}
