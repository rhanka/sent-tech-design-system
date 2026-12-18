import { archimate2Profile, createState, familyPinForProfile, type OccurrenceRef } from "@sentropic/diagram-core";
import {
  acceptance,
  bindProject,
  digest,
  drawingOf,
  ensure,
  newJournal,
  projectHead,
  type Batch,
  type DrawingOp,
  type Transaction,
  type Snapshot,
} from "@sentropic/diagram-core/edit";
import {
  batch,
  assignment,
  gestureOps,
  routes,
  type Editor,
  type Dock,
} from "@sentropic/diagram-canvas/edit-bridge";
import {
  cooperation,
  documentId,
  viewId,
  validateProject,
  validation,
  courier,
  delivery,
  dock,
} from "./fixture.js";

const scope = { documentId, viewId };
const partition = { workspace: "local", project: "loans" };
const notation = digest(familyPinForProfile(archimate2Profile));
export function initial() {
  const seed = cooperation();
  return newJournal(
    projectHead(
      {
        ...scope,
        model: createState(seed.document, [seed.view]),
        retained: { [viewId]: seed.view },
        placement: { [viewId]: seed.placement },
        constraints: { [viewId]: seed.constraints },
        companions: {},
      },
      {
        ...partition,
        sourceRevision: "cooperation/1",
        generation: 0,
        sourceDigest: digest(seed),
        recipeDigest: digest(["rank/1", seed.constraints.recipe, "route/1"]),
        pins: {
          profile: notation,
          binding: "archimate@2",
          schema: "ds:cooperation-constraints/1",
          policy: "local/1",
          validator: "cooperation/1",
        },
      },
    ),
  );
}

export function openEditor(
  transaction: Transaction,
  now = Date.now,
  allocate = () => crypto.randomUUID() as string,
) {
  const session = bindProject(
    {
      ...scope,
      ...partition,
      principal: "local-author",
      now,
      allocate,
      options: {
        validation,
        capabilities: {
          check: (_, intent) =>
            ["test", "move", "unpin", "group", "ungroup", "layout", "connect", "undo", "redo"].includes(intent.op)
              ? { allowed: true }
              : { allowed: false, code: "unsupported", recovery: "Choose an available action." },
        },
        validate(candidate) {
          validateProject(drawingOf(candidate.next));
          return [];
        },
        routes: (p) => Object.fromEntries(routes(p).map((edge) => [edge.occurrence, edge.points])),
      },
    },
    transaction,
  );
  const { port } = session;
  const editor: Editor = {
    agent: {
      read: async () => {
        const state = await port.read({ ...scope, limit: 128 });
        for (const op of ["move", "unpin", "group", "ungroup"])
          Object.assign(state.capabilities, {
            [op]: { allowed: false, code: "user-only", recovery: "Ask the author to change the pin." },
          });
        return state;
      },
      propose: port.propose,
    },
    inspect: async () => {
      const { project, ...state } = await session.inspect();
      const drawing = drawingOf(project);
      validateProject(drawing);
      routes(drawing);
      return { ...state, project: drawing, base: project.base };
    },
    accept: (review) => port.accept(acceptance(review)),
    reject: port.reject,
    gesture(state, opId, action, kind, display) {
      if (typeof action === "string") {
        const eventId = state[action];
        ensure(eventId, "No edit to " + action);
        return session.commitGesture(action, { opId, eventId, base: state.base }, display);
      }
      return session.commitGesture(kind, batch(state, opId, gestureOps(state.project, action)), display);
    },
  };
  return { editor, session };
}
export function tidyRequest(snapshot: Snapshot, opId: string, selection = false): Batch {
  const facts = snapshot.facts as unknown as {
    lock: null | { occurrence: OccurrenceRef; x: number; y: number };
    glue: null | { source: Dock; target: Dock };
  }[];
  const ops: DrawingOp[] = facts.flatMap(({ lock }) =>
    lock ? [{ op: "test", target: lock.occurrence, field: "lock", equals: { x: lock.x, y: lock.y } }] : [],
  );
  if (!facts.some(({ glue }) => glue?.source.occurrence === courier && glue.target.occurrence === delivery))
    ops.push(assignment(dock(courier, "east"), dock(delivery, "west"), "delivery-assignment"));
  ops.push(
    selection
      ? { op: "layout", scope: "selection", occurrences: [delivery, courier], respectPins: true }
      : { op: "layout", scope: "view", respectPins: true },
  );
  return { schema: "ds:diagram-edit/1", opId, ...scope, profile: snapshot.profile, base: snapshot.base, ops };
}
