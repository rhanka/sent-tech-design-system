import {
  ARCHIMATE2_PROFILE_ID,
  allProfilesRegistry,
  createDocument,
  createPlacement,
  createState,
  createView,
  documentRef,
  entityRef,
  enumeration,
  occurrenceRef,
  relationRef,
  shippedExecutorBindings,
  text,
  validateState,
  verifyPlacementLocks,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type Geometry,
  type OccurrenceRef,
  type Point,
  type PortSide,
  type Relation,
  type RelationOccurrence,
} from "@sentropic/diagram-core";
import { ARCHIMATE_CARD, ARCHIMATE_GAP } from "@sentropic/diagram-canvas/edit-bridge";
import {
  type Drawing as Project,
  type Glue,
  type Dock,
  relationship,
  ensure,
  fields,
  checkDock,
  digest,
} from "@sentropic/diagram-core/edit";

export type { Geometry, Point, PortSide, OccurrenceRef };
export const profile = ARCHIMATE2_PROFILE_ID;
export const documentId = documentRef("loans");
export const viewId = viewRef("cooperation");
export const validation = { registry: allProfilesRegistry, bindings: shippedExecutorBindings };
export const desk = { x: 32, y: 32, width: 768, height: 288 };
export const cards = [
  ["library", "Library", "actor", 96, 96],
  ["dispatch", "Dispatch coordinator", "role", 464, 96],
  ["courier", "Courier", "actor", 96, 480],
  ["delivery", "Delivery partner", "role", 528, 480],
  ["exchange", "Loan exchange", "collaboration", 864, 288],
  ["transfer", "Parcel transfer", "interaction", 1232, 288],
] as const;
export const ids = cards.map(([key]) => occurrenceRef(key));
export const library = occurrenceRef("library");
export const dispatch = occurrenceRef("dispatch");
export const courier = occurrenceRef("courier");
export const delivery = occurrenceRef("delivery");
export const exchange = occurrenceRef("exchange");
export const transfer = occurrenceRef("transfer");

export const dock = (occurrence: OccurrenceRef, side: PortSide, fraction = 0.5): Dock => ({
  occurrence,
  side,
  fraction,
});
export const box = (project: Project, id: OccurrenceRef) => project.view.entityOccurrences[id]!.geometry;
export const nameOf = (id: OccurrenceRef) => cards[ids.indexOf(id)]![1];
export function cooperation(): Project {
  const entities: Record<string, Entity> = {};
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  for (const [key, name, kind, x, y] of cards) {
    const id = entityRef(key);
    entities[id] = {
      id,
      profile,
      type: "business-" + kind,
      attributes: { name: text(name), layer: enumeration("business") },
    };
    entityOccurrences[occurrenceRef(key)] = {
      id: occurrenceRef(key),
      entity: id,
      geometry: { ...ARCHIMATE_CARD, x, y },
    };
  }
  const relations: Record<string, Relation> = {};
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  const view = {
    ...createView({ viewId, semanticDocumentId: documentId }),
    entityOccurrences,
    relationOccurrences,
  };
  const glue: Record<string, Glue> = {};
  for (const [key, type, source, target] of [
    ["dispatch-assignment", "assignment", dock(library, "east"), dock(dispatch, "west")],
    ["dispatch-team", "aggregation", dock(exchange, "north"), dock(dispatch, "east")],
    ["delivery-team", "aggregation", dock(exchange, "south"), dock(delivery, "east")],
    ["transfer-assignment", "assignment", dock(exchange, "east"), dock(transfer, "west")],
  ] as const) {
    const occurrence = occurrenceRef(key);
    const ends = { source, target };
    const { relation, drawing } = relationship(view, relationRef(key), occurrence, type, ends);
    glue[occurrence] = ends;
    relations[relation.id] = relation;
    relationOccurrences[occurrence] = drawing;
  }
  return {
    document: { ...createDocument({ documentId, profileRefs: [profile] }), entities, relations },
    view,
    placement: createPlacement({ documentId, viewId, layoutMode: "rank" }),
    constraints: {
      schema: "ds:cooperation-constraints/1",
      glue,
      members: [library, dispatch],
      frame: desk,
      recipe: {
        gap: ARCHIMATE_GAP,
        ranks: cards.map(([key, , , x, y]) => ({
          id: occurrenceRef(key),
          x,
          y,
          ...(key === "dispatch"
            ? { alignY: library }
            : key === "delivery"
              ? { alignX: dispatch, alignY: courier }
              : key === "courier"
                ? { alignX: library, withinScope: true }
                : {}),
        })),
      },
    },
  };
}

export function validateProject(p: Project) {
  const { document, view, placement, constraints } = p;
  const seed = cooperation();
  ensure(
    document.documentId === documentId &&
      view.viewId === viewId &&
      digest(document.entities) === digest(seed.document.entities) &&
      digest(document.profileRefs) === digest([profile]) &&
      Object.keys(view.entityOccurrences).length === ids.length &&
      constraints.schema === seed.constraints.schema &&
      digest(constraints.recipe) === digest(seed.constraints.recipe) &&
      digest(constraints.frame) === digest(desk) &&
      placement.schema === seed.placement.schema &&
      placement.layoutMode === "rank" &&
      !verifyPlacementLocks(placement, view).length,
    "Foreign drawing or placement",
  );
  ensure(
    Object.keys(document.relations).length === Object.keys(view.relationOccurrences).length &&
      !Object.keys(view.portOccurrences).length &&
      !Object.keys(document.ports).length,
    "Unsupported project contents",
  );
  for (const [id, relation] of Object.entries(seed.document.relations)) {
    ensure(digest(document.relations[relation.id]) === digest(relation), "Missing original relationship " + id);
  }
  for (const id of ids) {
    const node = view.entityOccurrences[id]!;
    ensure(
      node.entity === seed.view.entityOccurrences[id]!.entity &&
        node.geometry.width === ARCHIMATE_CARD.width &&
        node.geometry.height === ARCHIMATE_CARD.height,
      "Unexpected card " + id,
    );
  }
  for (const [key, lock] of Object.entries(placement.locks)) {
    fields(lock, "occurrence x y");
    ensure(
      lock.occurrence === key &&
        ids.includes(lock.occurrence) &&
        Number.isFinite(lock.x) &&
        Number.isFinite(lock.y) &&
        box(p, lock.occurrence).x === lock.x &&
        box(p, lock.occurrence).y === lock.y,
      "Inconsistent pin " + key,
    );
  }
  ensure(
    constraints.members.every((id) => ids.includes(id)) &&
      new Set(constraints.members).size === constraints.members.length,
    "Invalid desk membership",
  );
  ensure(Object.keys(constraints.glue).length === Object.keys(view.relationOccurrences).length, "Missing glue");
  for (const [id, ends] of Object.entries(constraints.glue)) {
    fields(ends, "source target");
    for (const role of ["source", "target"] as const) {
      checkDock(ends[role], ids);
      ensure(
        view.relationOccurrences[id as OccurrenceRef]?.endpoints.find((e) => e.role === role)?.occurrence ===
          ends[role].occurrence,
        "Attachment mismatch " + id,
      );
    }
  }
  const [issue] = validateState(createState(document, [view]), validation);
  ensure(!issue, issue?.message ?? "Invalid drawing");
}
