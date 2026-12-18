import { localIdOf, occurrenceRef, relationRef, type OccurrenceRef } from "@sentropic/diagram-core";
import {
  clone,
  type Batch,
  type Assignment,
  type Dock,
  type Drawing,
  type DrawingOp,
  type Snapshot,
  type Review,
  type Receipt,
  type Preview,
  type ProposalStatus,
  type Refusal,
  type GestureKind,
  type Base,
} from "@sentropic/diagram-core/edit";
export type {
  DocumentRef,
  ViewRef,
  EntityRef,
  RelationRef,
  OccurrenceRef,
  Geometry,
  PortSide,
  Point,
} from "@sentropic/diagram-core";
export {
  acceptance,
  box,
  idsOf,
  nameOf,
  dock,
  sides,
  ports,
  allowsAssignment,
  type Batch,
  type Dock,
  type Drawing as Project,
  type Snapshot,
  type Review,
  type Preview,
  type ChangeList,
  type GestureKind,
  type Acceptance,
} from "@sentropic/diagram-core/edit";
export { ARCHIMATE_CARD, ARCHIMATE_GAP } from "./layout/archimateGeometry.js";
export {
  acquire,
  anchor,
  drawing,
  membership,
  routes,
  snapDefaults,
  snapMove,
  type Guides,
  type Snap,
} from "./edit-geometry.js";

export interface ProposalPort {
  read(): Promise<Snapshot>;
  propose(request: Batch): Promise<Review>;
}
export type Gesture =
  | Assignment
  | { op: "unpin"; target: OccurrenceRef }
  | { op: "move"; target: OccurrenceRef; point: { x: number; y: number }; member?: boolean };
export interface EditorState {
  project: Drawing;
  base: Base;
  sequence: number;
  undo: string | null;
  redo: string | null;
}
export interface Editor {
  agent: ProposalPort;
  inspect(): Promise<EditorState>;
  accept(review: Preview): Promise<Review | Receipt>;
  reject(id: string): Promise<ProposalStatus | Refusal>;
  gesture(
    state: EditorState,
    id: string,
    action: Gesture | "undo" | "redo",
    kind: GestureKind,
    display: (p: Preview) => Promise<Preview | null>,
  ): Promise<Review | Receipt>;
}

export function assignment(
  source: Dock,
  target: Dock,
  key = localIdOf(source.occurrence) + "-to-" + localIdOf(target.occurrence),
): Assignment {
  return {
    op: "connect",
    type: "assignment",
    source,
    target,
    occurrence: occurrenceRef(key),
    relation: relationRef(key),
  };
}
export function gestureOps(project: Drawing, action: Gesture): DrawingOp[] {
  if (action.op !== "move") return [action];
  const { member, ...move } = action;
  if (member === undefined || member === project.constraints.members.includes(move.target)) return [move];
  return [move, { op: member ? "group" : "ungroup", target: move.target }];
}
export function batch({ project, base }: EditorState, opId: string, ops: DrawingOp[]): Batch {
  return {
    schema: "ds:diagram-edit/1",
    opId,
    documentId: project.document.documentId,
    viewId: project.view.viewId,
    profile: project.document.profileRefs[0]!,
    base,
    ops,
  };
}

// Overlay only the displayed records. The port never sends the staged project.
export function overlay(project: Drawing, review: Preview) {
  const result = clone(project);
  const paths: Record<string, object> = {
    entities: result.document.entities,
    relations: result.document.relations,
    entityOccurrences: result.view.entityOccurrences,
    relationOccurrences: result.view.relationOccurrences,
    glue: result.constraints.glue,
    locks: result.placement.locks,
  };
  for (const change of [...review.changes.model, ...review.changes.placement]) {
    const id = change.refs[0]!;
    const target = paths[change.path];
    if (change.path === "members") {
      const members = result.constraints.members.filter((key) => key !== id);
      if (change.after.kind === "value") members.push(id as OccurrenceRef);
      result.constraints.members = members;
    }
    if (!target || !Object.hasOwn(paths, change.path)) continue;
    if (change.after.kind === "absent") Reflect.deleteProperty(target, id);
    if (change.after.kind === "value")
      Object.defineProperty(target, id, { value: change.after.value, enumerable: true, configurable: true });
  }
  return result;
}
