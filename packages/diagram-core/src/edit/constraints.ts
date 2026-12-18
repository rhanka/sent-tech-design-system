import {
  ARCHIMATE2_PROFILE_ID as profile,
  expandArchimateTuples,
  type DiagramPlacement,
  type SemanticDocument,
  type ViewDocument,
  type OccurrenceRef,
  type Geometry,
  type PortSide,
  type Relation,
  type RelationOccurrence,
} from "../index.js";
import { ensure, fields } from "./batch.js";

export type { OccurrenceRef } from "../index.js";
export const sides: PortSide[] = ["east", "west", "north", "south"];
export const ports = { upper: 0.25, lower: 0.75 } as const;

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

export interface ConstraintCompanion {
  schema: "ds:cooperation-constraints/1";
  glue: Record<string, Glue>;
  members: OccurrenceRef[];
  frame: Geometry;
  recipe: {
    gap: number;
    ranks: {
      id: OccurrenceRef;
      x: number;
      y: number;
      alignX?: OccurrenceRef;
      alignY?: OccurrenceRef;
      withinScope?: boolean;
    }[];
  };
}
export interface Drawing {
  document: SemanticDocument;
  view: ViewDocument;
  placement: DiagramPlacement;
  constraints: ConstraintCompanion;
}
export const idsOf = (p: Drawing) => p.constraints.recipe.ranks.map((r) => r.id);
export const nameOf = (p: Drawing, id: OccurrenceRef) => {
  const name = p.document.entities[p.view.entityOccurrences[id]!.entity]!.attributes.name;
  return name?.kind === "text" ? name.value : id;
};
export const dock = (occurrence: OccurrenceRef, side: PortSide, fraction = 0.5): Dock => ({
  occurrence,
  side,
  fraction,
});
export const box = (project: Drawing, id: OccurrenceRef) => project.view.entityOccurrences[id]!.geometry;
export function checkDock(end: Dock, ids: OccurrenceRef[]) {
  fields(end, "occurrence side fraction" + (end.port === undefined ? "" : " port"));
  ensure(
    ids.includes(end.occurrence) &&
      sides.includes(end.side) &&
      Number.isFinite(end.fraction) &&
      end.fraction >= 0 &&
      end.fraction <= 1 &&
      (end.port === undefined || (Object.hasOwn(ports, end.port) && ports[end.port] === end.fraction)),
    "Invalid attachment",
  );
}

const assignments = expandArchimateTuples().filter((t) => t.relationType === "assignment");
export function allowsAssignment(p: Drawing, source: OccurrenceRef, target: OccurrenceRef) {
  const type = (id: OccurrenceRef) => p.document.entities[p.view.entityOccurrences[id]!.entity]!.type;
  return assignments.some((t) => t.sourceType === type(source) && t.targetType === type(target));
}

export function relationship(
  view: ViewDocument,
  id: Relation["id"],
  occurrence: OccurrenceRef,
  type: string,
  { source, target }: Glue,
) {
  const endpoints = [source, target].map((end, i) => ({
    role: i ? "target" : "source",
    occurrence: end.occurrence,
  }));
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
