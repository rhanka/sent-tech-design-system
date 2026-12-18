import {
  applyTransaction,
  archimate2Profile,
  canonicalise,
  createState,
  familyPinForProfile,
  localIdOf,
  occurrenceRef,
  parseRef,
  pinOccurrence,
  relationRef,
  unpinOccurrence,
  type Command,
  type RelationRef,
} from "@sentropic/diagram-core";
import {
  allowsAssignment,
  box,
  checkDock,
  courier,
  delivery,
  digest,
  dock,
  documentId,
  ensure,
  fields,
  ids,
  nameOf,
  profile,
  relationship,
  validation,
  viewId,
  type Glue,
  type OccurrenceRef,
  type Point,
  type Project,
} from "./project.js";
import { overlaps, reflow, reposition, routes } from "./geometry.js";

export type Connect = Glue & { op: "connect"; type: "assignment"; relation: RelationRef; occurrence: OccurrenceRef };
export type ProposalOp =
  | Connect
  | { op: "test"; target: OccurrenceRef; field: "lock"; equals: Point }
  | ({ op: "layout"; respectPins: true } & (
      { scope: "view" } | { scope: "selection"; occurrences: OccurrenceRef[] }
    ));
export type Gesture =
  | Connect
  | { op: "move"; target: OccurrenceRef; point: Point; member?: boolean }
  | { op: "unpin"; target: OccurrenceRef };
export interface Batch {
  schema: "ds:diagram-edit/1";
  opId: string;
  documentId: typeof documentId;
  viewId: typeof viewId;
  profile: typeof profile;
  base: ReturnType<typeof head>;
  ops: ProposalOp[];
}
export const limits = { operations: 16, bytes: 16384 };
export const clone = <T>(data: T): T => JSON.parse(canonicalise(data));
const notation = familyPinForProfile(archimate2Profile);
export function head(p: Project, sequence: number) {
  const viewHead = digest({ view: p.view, placement: p.placement, constraints: p.constraints, sequence });
  return {
    revision: p.document.revision,
    projectDigest: digest({
      schema: "ds:cooperation/1",
      recipe: "rank/1",
      profile,
      notation,
      document: p.document,
      viewHead,
    }),
    viewHeads: { [viewId]: viewHead },
  };
}

export function assignment(source = dock(courier, "east"), target = dock(delivery, "west")): Connect {
  const key =
    source.occurrence === courier && target.occurrence === delivery
      ? "delivery-assignment"
      : localIdOf(source.occurrence) + "-to-" + localIdOf(target.occurrence);
  return {
    op: "connect",
    type: "assignment",
    relation: relationRef(key),
    occurrence: occurrenceRef(key),
    source,
    target,
  };
}

export function batch(base: Batch["base"], opId: string, ops: ProposalOp[]): Batch {
  return { schema: "ds:diagram-edit/1", opId, documentId, viewId, profile, base, ops };
}

export function checkId(id: string) {
  ensure(typeof id === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(id), "Invalid operation ID");
}

export function checkBatch(b: Batch) {
  fields(b, "schema opId documentId viewId profile base ops");
  checkId(b.opId);
  ensure(
    b.schema === "ds:diagram-edit/1" && b.documentId === documentId && b.viewId === viewId && b.profile === profile,
    "Wrong document, view or profile",
  );
  ensure(
    Array.isArray(b.ops) &&
      b.ops.length > 0 &&
      b.ops.length <= limits.operations &&
      encodeURIComponent(canonicalise(b)).replace(/%../g, ".").length <= limits.bytes,
    "Batch exceeds limits or is empty",
  );
}

function connect(p: Project, op: Connect, commands: Command[]) {
  fields(op, "op relation occurrence type source target");
  checkDock(op.source);
  checkDock(op.target);
  const from = op.source.occurrence,
    to = op.target.occurrence;
  ensure(
    op.type === "assignment" &&
      parseRef("relation", op.relation, "").ok &&
      parseRef("occurrence", op.occurrence, "").ok,
    "Invalid assignment",
  );
  ensure(allowsAssignment(p, from, to), "ArchiMate 3.2 forbids assigning " + nameOf(from) + " to " + nameOf(to));
  ensure(
    !ids.includes(op.occurrence) &&
      !p.constraints.glue[op.occurrence] &&
      !p.document.relations[op.relation] &&
      !Object.values(p.constraints.glue).some((g) => g.source.occurrence === from && g.target.occurrence === to),
    "Duplicate relationship or occurrence",
  );
  const { relation, drawing } = relationship(p.view, op.relation, op.occurrence, op.type, op);
  commands.push({ kind: "create-relation", relation });
  p.view = { ...p.view, relationOccurrences: { ...p.view.relationOccurrences, [drawing.id]: drawing } };
  p.constraints.glue[op.occurrence] = { source: op.source, target: op.target };
}

function move(p: Project, op: Extract<Gesture, { op: "move" }>) {
  const { target, point, member } = op;
  ensure(
    ids.includes(target) && [point.x, point.y].every((v) => Number.isFinite(v) && Math.abs(v) <= 100000),
    "Invalid move",
  );
  reposition(p, target, point);
  const hit = ids.find((id) => id !== target && overlaps(box(p, target), box(p, id)));
  if (hit) throw new Error("Overlaps " + nameOf(hit) + ". Choose a free position.");
  p.placement = pinOccurrence(p.placement, p.view, target, point.x, point.y);
  if (member !== undefined && member !== p.constraints.members.includes(target)) {
    p.constraints.members = member
      ? [...p.constraints.members, target]
      : p.constraints.members.filter((id) => id !== target);
  }
}

/** Compile a private candidate from the original base. Never feed arbitrary Core commands to the writer. */
export function stage(before: Project, opId: string, ops: (Gesture | ProposalOp)[], agent: boolean): Project {
  const p = clone(before);
  const commands: Command[] = [];
  for (const [index, op] of ops.entries()) {
    switch (op.op) {
      case "test": {
        fields(op, "op target field equals");
        fields(op.equals, "x y");
        const lock = p.placement.locks[op.target];
        ensure(
          op.field === "lock" && ids.includes(op.target) && lock && lock.x === op.equals.x && lock.y === op.equals.y,
          "Pin changed on " + op.target,
        );
        break;
      }
      case "connect":
        connect(p, op, commands);
        break;
      case "layout": {
        fields(op, "op scope respectPins" + (op.scope === "selection" ? " occurrences" : ""));
        ensure(
          index === ops.length - 1 && op.respectPins === true && (op.scope === "selection" || op.scope === "view"),
          "Layout must be last and respect pins",
        );
        const scope = op.scope === "selection" ? op.occurrences : ids;
        ensure(
          Array.isArray(scope) &&
            scope.length &&
            scope.every((id) => ids.includes(id)) &&
            new Set(scope).size === scope.length,
          "Invalid layout selection",
        );
        reflow(p, scope);
        break;
      }
      case "move":
        ensure(!agent, "Only the author can move and pin cards");
        move(p, op);
        break;
      case "unpin":
        ensure(!agent && ids.includes(op.target), "Only the author can release pins");
        p.placement = unpinOccurrence(p.placement, op.target);
        break;
      default:
        throw new Error("Unsupported edit at " + index);
    }
  }
  ensure(digest(before) !== digest(p), "No changes needed");
  commands.push({ kind: "replace-view", view: viewId, source: p.view, collapsed: [] });
  const result = applyTransaction(
    createState(before.document, [before.view]),
    {
      commandId: opId,
      baseRevision: before.document.revision,
      commands,
    },
    validation,
  );
  if (result.status === "rejected") throw new Error(result.diagnostics.map((d) => d.message).join(" · "));
  p.document = result.state.document;
  p.view = result.state.views[viewId]!;
  routes(p);
  return p;
}
