import { pinOccurrence, unpinOccurrence, parseRef, type Point, type Geometry, type Command } from "../index.js";
import {
  allowsAssignment,
  box,
  checkDock,
  idsOf,
  nameOf,
  relationship,
  type Drawing,
  type OccurrenceRef,
} from "./constraints.js";
import type { Assignment as Connect, DrawingOp } from "./ops.js";
import { ensure, fields } from "./batch.js";

const inside = (p: Point, r: Geometry) =>
  p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
export function overlaps(a: Geometry, b: Geometry, gap = 0) {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

export function reposition(p: Drawing, id: OccurrenceRef, at: Point) {
  const nodes = p.view.entityOccurrences;
  const geometry = { ...box(p, id), x: at.x, y: at.y };
  p.view = { ...p.view, entityOccurrences: { ...nodes, [id]: { ...nodes[id]!, geometry } } };
}

/** Reserve the complement and pins before trying gaps in authored rank order. */
export function reflow(p: Drawing, scope: OccurrenceRef[]) {
  const ids = idsOf(p),
    {
      frame: desk,
      recipe: { gap: ARCHIMATE_GAP, ranks },
    } = p.constraints;
  const movable = ids.filter((id) => scope.includes(id) && !p.placement.locks[id]);
  const occupied = ids.filter((id) => !movable.includes(id)).map((id) => box(p, id));
  for (const id of movable) {
    const rank = ranks[ids.indexOf(id)]!;
    const preferred = { ...box(p, id), x: rank.x, y: rank.y };
    for (const axis of ["x", "y"] as const) {
      const ref = axis === "x" ? rank.alignX : rank.alignY;
      if (ref && (!rank.withinScope || scope.includes(ref))) preferred[axis] = box(p, ref)[axis];
    }
    const xs = [
      preferred.x,
      ...occupied.flatMap((r) => [r.x + r.width + ARCHIMATE_GAP, r.x - preferred.width - ARCHIMATE_GAP]),
    ];
    const ys = [
      preferred.y,
      ...occupied.flatMap((r) => [r.y + r.height + ARCHIMATE_GAP, r.y - preferred.height - ARCHIMATE_GAP]),
    ];
    const cost = (r: Point) => Math.abs(r.x - preferred.x) + Math.abs(r.y - preferred.y);
    const found = xs
      .flatMap((left) => ys.map((top) => ({ ...preferred, x: left, y: top })))
      .sort((a, b) => cost(a) - cost(b))
      .find(
        (r) =>
          !occupied.some((other) => overlaps(r, other, ARCHIMATE_GAP)) &&
          (!p.constraints.members.includes(id) || inside({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, desk)),
      );
    ensure(found, "No free gap for " + nameOf(p, id) + ". Expand the selection or release a neighbouring pin.");
    reposition(p, id, found);
    occupied.push(found);
  }
}

function connect(p: Drawing, op: Connect, commands: Command[]) {
  fields(op, "op relation occurrence type source target");
  const ids = idsOf(p);
  checkDock(op.source, ids);
  checkDock(op.target, ids);
  const from = op.source.occurrence,
    to = op.target.occurrence;
  ensure(
    op.type === "assignment" &&
      parseRef("relation", op.relation, "").ok &&
      parseRef("occurrence", op.occurrence, "").ok,
    "Invalid assignment",
  );
  ensure(
    allowsAssignment(p, from, to),
    "ArchiMate 3.2 forbids assigning " + nameOf(p, from) + " to " + nameOf(p, to),
  );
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

function move(p: Drawing, op: Extract<DrawingOp, { op: "move" }>) {
  const ids = idsOf(p);
  fields(op, "op target point");
  fields(op.point, "x y");
  const { target, point } = op;
  ensure(
    ids.includes(target) && [point.x, point.y].every((v) => Number.isFinite(v) && Math.abs(v) <= 100000),
    "Invalid move",
  );
  reposition(p, target, point);
  const hit = ids.find((id) => id !== target && overlaps(box(p, target), box(p, id)));
  if (hit) throw new Error("Overlaps " + nameOf(p, hit) + ". Choose a free position.");
  p.placement = pinOccurrence(p.placement, p.view, target, point.x, point.y);
}

export function stageDrawing(p: Drawing, op: DrawingOp, commands: Command[], agent: boolean, last: boolean) {
  const ids = idsOf(p);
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
        last && op.respectPins === true && (op.scope === "selection" || op.scope === "view"),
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
    case "group":
    case "ungroup": {
      fields(op, "op target");
      ensure(!agent && ids.includes(op.target), "Invalid membership");
      const members = p.constraints.members;
      ensure(members.includes(op.target) === (op.op === "ungroup"), "Invalid membership");
      p.constraints.members =
        op.op === "group" ? [...members, op.target] : members.filter((id) => id !== op.target);
      break;
    }
    case "unpin":
      fields(op, "op target");
      ensure(!agent && ids.includes(op.target), "Only the author can release pins");
      p.placement = unpinOccurrence(p.placement, op.target);
      break;
    default:
      throw new Error("unsupported-operation");
  }
}
