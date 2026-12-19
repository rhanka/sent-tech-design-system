import {
  ARCHIMATE2_PROFILE_ID,
  DIAGRAM_PLACEMENT_SCHEMA,
  allProfilesRegistry,
  canonicalise,
  createDocument,
  createPlacement,
  createState,
  createView,
  documentRef,
  entityRef,
  enumeration,
  expandArchimateTuples,
  occurrenceRef,
  relationRef,
  sha256Hex,
  shippedExecutorBindings,
  text,
  validateState,
  viewRef,
  type DiagramPlacement,
  type Entity,
  type EntityOccurrence,
  type Geometry,
  type OccurrenceRef,
  type Point,
  type PortSide,
  type Relation,
  type RelationOccurrence,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import { palette } from "./palette.js";
import { ARCHIMATE_CARD } from "../layout/archimateGeometry.js";

export type { Geometry, Point, PortSide, OccurrenceRef };
export const profile = ARCHIMATE2_PROFILE_ID;
export const documentId = documentRef("loans");
export const viewId = viewRef("cooperation");
export const validation = { registry: allProfilesRegistry, bindings: shippedExecutorBindings };
export const digest = (data: unknown) => sha256Hex(canonicalise(data));
export const sides: PortSide[] = ["east", "west", "north", "south"];
export const ports = { upper: 0.25, lower: 0.75 } as const;
export const geometryLimit = 100000;

export interface Dock {
  occurrence: OccurrenceRef;
  side: PortSide;
  fraction: number;
  /** Named drawing anchors only. ArchiMate has no semantic ports. */
  port?: keyof typeof ports;
}

export interface Glue {
  source: Dock;
  target: Dock;
}
export interface Project {
  document: SemanticDocument;
  view: ViewDocument;
  placement: DiagramPlacement;
  constraints: {
    schema: "ds:cooperation-constraints/1" | "ds:cooperation-constraints/2";
    glue: Record<string, Glue>;
    /** One visual frame. Membership never creates an ArchiMate fact. */
    members: OccurrenceRef[];
  };
}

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
export const occurrenceIds = (p: Project) => Object.values(p.view.entityOccurrences).map((node) => node.id);
export function selectionFor(p: Project, preferred?: OccurrenceRef): OccurrenceRef | undefined {
  return preferred && p.view.entityOccurrences[preferred] ? preferred : occurrenceIds(p)[0];
}
const owner = (p: Project, id: OccurrenceRef) => p.document.entities[p.view.entityOccurrences[id]!.entity]!;
export function typeOf(p: Project, id: OccurrenceRef) {
  const type = owner(p, id).type;
  return palette.find((row) => row.id === type)?.name ?? type;
}
export function nameOf(id: OccurrenceRef, p?: Project) {
  if (!p) return cards[ids.indexOf(id)]![1];
  const name = owner(p, id).attributes.name;
  return name?.kind === "text" && name.value ? name.value : typeOf(p, id);
}
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

export function fields(value: unknown, expected: string) {
  const keys = expected.split(" ");
  ensure(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value as object, key)),
    "Unexpected or missing fields: " + expected,
  );
}

export function checkDock(p: Project, end: Dock) {
  fields(end, "occurrence side fraction" + (end.port === undefined ? "" : " port"));
  ensure(
    Object.hasOwn(p.view.entityOccurrences, end.occurrence) &&
      sides.includes(end.side) &&
      Number.isFinite(end.fraction) &&
      end.fraction >= 0 &&
      end.fraction <= 1 &&
      (end.port === undefined || (Object.hasOwn(ports, end.port) && ports[end.port] === end.fraction)),
    "Invalid attachment",
  );
}

const assignments = expandArchimateTuples().filter((t) => t.relationType === "assignment");
export function allowsAssignment(p: Project, source: OccurrenceRef, target: OccurrenceRef) {
  const type = (id: OccurrenceRef) => p.document.entities[p.view.entityOccurrences[id]!.entity]!.type;
  return assignments.some((t) => t.sourceType === type(source) && t.targetType === type(target));
}

export function assignmentIssue(p: Project, from: OccurrenceRef, to: OccurrenceRef) {
  if (!allowsAssignment(p, from, to)) return "ArchiMate 3.2 forbids assigning " + nameOf(from, p) + " to " + nameOf(to, p);
  const entity = (id: OccurrenceRef) => p.view.entityOccurrences[id]!.entity;
  const duplicate = Object.values(p.document.relations).some(({ endpoints }) =>
    endpoints.some((e) => e.role === "source" && e.target === entity(from)) &&
    endpoints.some((e) => e.role === "target" && e.target === entity(to)),
  );
  if (duplicate) return nameOf(from, p) + " already has a relationship to " + nameOf(to, p) + ".";
}

export function relationship(
  view: ViewDocument,
  id: Relation["id"],
  occurrence: OccurrenceRef,
  type: string,
  { source, target }: Glue,
) {
  const endpoints = [source, target].map((end, i) => ({ role: i ? "target" : "source", occurrence: end.occurrence }));
  const relation: Relation = {
    id,
    type,
    profile,
    attributes: {},
    endpoints: endpoints.map((e) => ({ role: e.role, target: view.entityOccurrences[e.occurrence]!.entity })),
  };
  const drawing: RelationOccurrence = { id: occurrence, relation: id, endpoints };
  return { relation, drawing };
}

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
  const view = { ...createView({ viewId, semanticDocumentId: documentId }), entityOccurrences, relationOccurrences };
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
    constraints: { schema: "ds:cooperation-constraints/1", glue, members: [library, dispatch] },
  };
}

export const legacy = (p: Project) => p.constraints.schema === "ds:cooperation-constraints/1";

function validateCooperation({ document, view, placement }: Project) {
  const seed = cooperation();
  ensure(
    document.documentId === documentId &&
      view.viewId === viewId &&
      digest(document.entities) === digest(seed.document.entities) &&
      Object.keys(view.entityOccurrences).length === ids.length &&
      placement.layoutMode === "rank" &&
      Object.keys(document.relations).length === Object.keys(view.relationOccurrences).length,
    "Foreign cooperation drawing",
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
}

export function validateProject(p: Project) {
  const { document, view, placement, constraints } = p;
  if (legacy(p)) validateCooperation(p);
  else ensure(constraints.schema === "ds:cooperation-constraints/2", "Unknown project version");
  ensure(
    document.documentId === view.semanticDocumentId &&
      digest(document.profileRefs) === digest([profile]) &&
      placement.schema === DIAGRAM_PLACEMENT_SCHEMA &&
      (placement.layoutMode === "rank" || placement.layoutMode === "manual") &&
      placement.documentId === document.documentId &&
      placement.viewId === view.viewId,
    "Foreign drawing or placement",
  );
  ensure(!Object.keys(view.portOccurrences).length && !Object.keys(document.ports).length, "Unsupported ports");
  for (const node of Object.values(view.entityOccurrences)) {
    const { x, y, width, height } = node.geometry;
    ensure(
      [x, y, width, height].every((v) => Number.isFinite(v) && Math.abs(v) <= geometryLimit) &&
        width > 0 && height > 0,
      "Invalid card " + node.id,
    );
  }
  const active = new Set(occurrenceIds(p));
  for (const [key, lock] of Object.entries(placement.locks)) {
    ensure(
      Object.hasOwn(view.entityOccurrences, key) || Object.hasOwn(view.relationOccurrences, key),
      "Foreign drawing or placement",
    );
    fields(lock, "occurrence x y");
    ensure(
      lock.occurrence === key &&
        active.has(lock.occurrence) &&
        Number.isFinite(lock.x) &&
        Number.isFinite(lock.y) &&
        box(p, lock.occurrence).x === lock.x &&
        box(p, lock.occurrence).y === lock.y,
      "Inconsistent pin " + key,
    );
  }
  ensure(
    constraints.members.every((id) => active.has(id)) &&
      new Set(constraints.members).size === constraints.members.length,
    "Invalid desk membership",
  );
  ensure(Object.keys(constraints.glue).length === Object.keys(view.relationOccurrences).length, "Missing glue");
  for (const [id, ends] of Object.entries(constraints.glue)) {
    fields(ends, "source target");
    for (const role of ["source", "target"] as const) {
      checkDock(p, ends[role]);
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
