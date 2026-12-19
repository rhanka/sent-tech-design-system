import { canonicalise } from "@sentropic/diagram-core";
import {
  assignment,
  batch,
  checkBatch,
  checkId,
  clone,
  head,
  limits,
  stage,
  type Batch,
  type Gesture,
  type ProposalOp,
} from "./commands.js";
import {
  box,
  cooperation,
  courier,
  delivery,
  digest,
  ensure,
  legacy,
  profile,
  assignmentIssue,
  occurrenceIds,
  type OccurrenceRef,
  validateProject,
  type Project,
} from "./project.js";
import { routes } from "./geometry.js";

/** Compare the exact bytes and replace the entire journal in one storage transaction.
 * null denotes an uninitialised project. A failed save must leave the old record intact. */
export interface EditorStorage {
  load(): Promise<string | null>;
  compareAndSwap(expected: string | null, next: string): Promise<boolean>;
}

export interface Receipt {
  opId: string;
  requestDigest: string;
  candidateDigest: string;
  reviewedBase: string;
  sequence: number;
  kind: "gesture" | "proposal" | "undo" | "redo";
}

export interface AuditEntry {
  receipt: Receipt;
  committedAt: number;
  reviewer: "local-author";
  after: Batch["base"];
  operations: (ProposalOp | Gesture | "undo" | "redo")[];
  pinChanges: string[];
  moved: Preview["moved"];
}

interface Journal {
  schema: "ds:cooperation-journal/1" | "ds:cooperation-journal/2";
  project: Project;
  audit: AuditEntry[];
  undo: Project[];
  redo: Project[];
}

export interface Review {
  proposalId: string;
  candidateDigest: string;
  reviewedBase: string;
}

export interface Preview {
  status: "preview";
  review: Review;
  expiresAt: number;
  candidate: Project;
  added: string[];
  moved: { id: OccurrenceRef; from: ReturnType<typeof box>; to: ReturnType<typeof box> }[];
  rerouted: string[];
}

type Decision = { status: "accepted"; receipt: Receipt } | { status: "conflict" | "refused"; message: string };
type Response = Preview | Decision;
type Snapshot = {
  sequence: number;
  project: Project;
  base: Batch["base"];
  limits: typeof limits;
  canUndo: boolean;
  canRedo: boolean;
};
export interface ProposalPort {
  read(): Snapshot;
  propose(request: Batch): Response;
}

export interface EditorBinding {
  /** The trusted host supplies the authorised seed for the chosen storage record. */
  project: Project;
  /** Selects the supported notation. Authority comes from the host's project and storage binding. */
  profile: typeof profile;
  now?: () => number;
}

export function editorProject(binding?: EditorBinding): Project {
  ensure(!binding || binding.profile === profile, "Unauthorized editor profile");
  const project = binding ? clone(binding.project) : cooperation();
  validateProject(project);
  routes(project);
  return project;
}

function checkBinding(project: Project, initial: Project) {
  ensure(
    project.document.documentId === initial.document.documentId &&
      project.view.viewId === initial.view.viewId &&
      project.constraints.schema === initial.constraints.schema,
    "Saved drawing does not belong to this project",
  );
  if (legacy(initial)) return;
  // Gestures and proposals can move cards and add links, but cannot replace the seed model.
  const cards = (p: Project) => Object.fromEntries(Object.entries(p.view.entityOccurrences).map(
    ([id, { geometry: { x, y, ...size }, ...card }]) => [id, { ...card, size }],
  ));
  const retains = (seed: Record<string, unknown>, saved: Record<string, unknown>) =>
    Object.entries(seed).every(([id, value]) => Object.hasOwn(saved, id) && digest(saved[id]) === digest(value));
  ensure(
    digest(project.document.entities) === digest(initial.document.entities) &&
      digest(cards(project)) === digest(cards(initial)) &&
      retains(initial.document.relations, project.document.relations) &&
      retains(initial.view.relationOccurrences, project.view.relationOccurrences) &&
      retains(initial.constraints.glue, project.constraints.glue),
    "Saved drawing does not match the host model",
  );
}

function decode(raw: string | null, initial: Project): Journal {
  const schema = legacy(initial) ? "ds:cooperation-journal/1" : "ds:cooperation-journal/2";
  if (raw === null) return { schema, project: clone(initial), undo: [], redo: [], audit: [] };
  const journal: Journal = JSON.parse(raw);
  checkBinding(journal.project, initial);
  const last = journal.audit.at(-1);
  ensure(
    journal.schema === schema &&
      last?.receipt.sequence === journal.audit.length &&
      last.receipt.candidateDigest === digest(journal.project) &&
      digest(last.after) === digest(head(journal.project, journal.audit.length)),
    "Damaged project journal",
  );
  if (!legacy(initial)) {
    ensure(
      journal.audit[0]?.receipt.reviewedBase === head(initial, 0).projectDigest,
      "Saved drawing started from a different host project",
    );
  }
  validateProject(journal.project);
  routes(journal.project);
  return journal;
}

const conflict = { status: "conflict", message: "The drawing changed. Review a fresh proposal." } as const;
const refusal = (error: unknown) => ({
  status: "refused" as const,
  message: error instanceof Error ? error.message : "Edit refused",
});

function movements(p: Project, candidate: Project) {
  return occurrenceIds(p)
    .filter((id) => candidate.view.entityOccurrences[id])
    .map((id) => ({ id, from: box(p, id), to: box(candidate, id) }))
    .filter(({ from, to }) => from.x !== to.x || from.y !== to.y);
}

function preview(p: Project, candidate: Project, review: Review, expiresAt: number): Preview {
  const old = new Map(routes(p).map((e) => [e.occurrence, digest(e.points)]));
  return {
    status: "preview",
    review,
    expiresAt,
    candidate,
    added: Object.keys(candidate.constraints.glue).filter((id) => !p.constraints.glue[id]),
    moved: movements(p, candidate),
    rerouted: routes(candidate)
      .filter((e) => old.has(e.occurrence) && old.get(e.occurrence) !== digest(e.points))
      .map((e) => e.occurrence),
  };
}

/** Hand only `agent` to the model. Acceptance, direct gestures and history belong to the host. */
export async function openEditor(storage: EditorStorage, binding?: EditorBinding | (() => number)) {
  const host = typeof binding === "function" ? undefined : binding;
  const now = typeof binding === "function" ? binding : host?.now ?? Date.now;
  const initial = editorProject(host);
  let raw = await storage.load();
  let journal = decode(raw, initial);
  let saving = false;
  const pending = new Map<string, { preview: Preview; requestDigest: string; ops: ProposalOp[] }>();
  const rejected = new Set<string>();
  const current = () => head(journal.project, journal.audit.length);
  const read = (): Snapshot =>
    clone({
      sequence: journal.audit.length,
      project: journal.project,
      base: current(),
      limits,
      canUndo: !!journal.undo.length,
      canRedo: !!journal.redo.length,
    });
  const receiptFor = (opId: string) => journal.audit.find((entry) => entry.receipt.opId === opId)?.receipt;

  function propose(input: Batch): Response {
    try {
      checkBatch(input, initial);
      const request = clone(input);
      const { opId, base, ops } = request;
      const prior = receiptFor(opId);
      const requestDigest = digest(request);
      if (prior) {
        ensure(prior.requestDigest === requestDigest, "Operation ID already used");
        return { status: "accepted", receipt: clone(prior) };
      }
      ensure(!rejected.has(opId), "Rejected proposal. Use a fresh ID.");
      if (digest(base) !== digest(current())) return conflict;
      const previous = pending.get(opId);
      if (previous) {
        ensure(
          previous.requestDigest === requestDigest && previous.preview.expiresAt > now(),
          "Use a fresh proposal ID",
        );
        return clone(previous.preview);
      }
      const candidate = stage(journal.project, opId, ops, true);
      const review = { proposalId: opId, candidateDigest: digest(candidate), reviewedBase: base.projectDigest };
      const result = preview(journal.project, candidate, review, now() + 300000);
      if (pending.size >= 16) pending.delete(pending.keys().next().value!);
      pending.set(opId, { preview: result, requestDigest, ops });
      return clone(result);
    } catch (error) {
      return refusal(error);
    }
  }

  async function commit(
    kind: Receipt["kind"],
    opId: string,
    requestDigest: string,
    candidate: Project,
    operations: AuditEntry["operations"],
  ): Promise<Decision> {
    ensure(!saving, "A save is in progress");
    const { undo, redo, project, audit } = journal;
    const receipt: Receipt = {
      opId,
      requestDigest,
      kind,
      reviewedBase: current().projectDigest,
      candidateDigest: digest(candidate),
      sequence: audit.length + 1,
    };
    const event: AuditEntry = {
      receipt,
      operations,
      committedAt: now(),
      reviewer: "local-author",
      after: head(candidate, receipt.sequence),
      pinChanges: occurrenceIds(project).filter(
        (id) => digest(project.placement.locks[id] ?? null) !== digest(candidate.placement.locks[id] ?? null),
      ),
      moved: movements(project, candidate),
    };
    const next: Journal = {
      schema: journal.schema,
      project: candidate,
      audit: [...audit, event],
      undo: kind === "undo" ? undo.slice(0, -1) : [...undo.slice(-39), project],
      redo: kind === "undo" ? [...redo, project] : kind === "redo" ? redo.slice(0, -1) : [],
    };
    const bytes = canonicalise(next);
    saving = true;
    try {
      if (!(await storage.compareAndSwap(raw, bytes))) {
        const latest = await storage.load();
        journal = decode(latest, initial);
        raw = latest;
        pending.clear();
        const prior = receiptFor(opId);
        return prior?.requestDigest === requestDigest ? { status: "accepted", receipt: clone(prior) } : conflict;
      }
      journal = next;
      raw = bytes;
      pending.clear();
      return { status: "accepted", receipt: clone(receipt) };
    } catch (error) {
      return refusal(error);
    } finally {
      saving = false;
    }
  }

  async function accept(review: Review): Promise<Decision> {
    try {
      const id = review.proposalId;
      const prior = receiptFor(id);
      if (
        prior &&
        prior.kind === "proposal" &&
        prior.candidateDigest === review.candidateDigest &&
        prior.reviewedBase === review.reviewedBase
      )
        return { status: "accepted", receipt: clone(prior) };
      if (review.reviewedBase !== current().projectDigest) return conflict;
      const stored = pending.get(id);
      ensure(
        stored && stored.preview.expiresAt > now() && digest(stored.preview.review) === digest(review),
        "Missing, altered or expired review",
      );
      return await commit("proposal", id, stored.requestDigest, stored.preview.candidate, stored.ops);
    } catch (error) {
      return refusal(error);
    }
  }

  async function edit(opId: string, action: Gesture | "undo" | "redo"): Promise<Decision> {
    try {
      checkId(opId);
      const requestDigest = digest(action);
      const prior = receiptFor(opId);
      if (prior) {
        ensure(prior.requestDigest === requestDigest, "Operation ID already used");
        return { status: "accepted", receipt: clone(prior) };
      }
      ensure(!pending.has(opId) && !rejected.has(opId), "Operation ID already used");
      if (typeof action !== "string") {
        const candidate = stage(journal.project, opId, [clone(action)], false);
        return await commit("gesture", opId, requestDigest, candidate, [clone(action)]);
      }
      const snapshot = journal[action].at(-1);
      ensure(snapshot, "No edit to " + action);
      checkBinding(snapshot, initial);
      const candidate = clone(snapshot);
      const { document, view } = journal.project;
      const semantic = digest(document.relations) !== digest(candidate.document.relations);
      candidate.document = { ...candidate.document, revision: document.revision + Number(semantic) };
      candidate.view = { ...candidate.view, revision: view.revision + Number(semantic) };
      validateProject(candidate);
      routes(candidate);
      return await commit(action, opId, requestDigest, candidate, [action]);
    } catch (error) {
      return refusal(error);
    }
  }

  const agent: ProposalPort = { read, propose };
  return {
    agent,
    accept,
    edit,
    history: () => clone(journal.audit),
    status(id: string) {
      const receipt = receiptFor(id);
      if (receipt) return { status: "accepted" as const, receipt: clone(receipt) };
      if (rejected.has(id)) return { status: "rejected" as const };
      const item = pending.get(id);
      if (!item) return { status: "unknown" as const };
      return { status: item.preview.expiresAt > now() ? ("preview" as const) : ("expired" as const) };
    },
    reject(id: string) {
      if (pending.delete(id)) rejected.add(id);
    },
  };
}

export type Editor = Awaited<ReturnType<typeof openEditor>>;

/** Replayable local fixture. A host may substitute an agent using the same read/propose capability. */
export function tidyRequest({ project, base }: Snapshot, opId: string, selection = false) {
  const ops: ProposalOp[] = Object.values(project.placement.locks).map(({ occurrence, x, y }) => ({
    op: "test",
    target: occurrence,
    field: "lock",
    equals: { x, y },
  }));
  const nodes = project.view.entityOccurrences;
  const demoPair = legacy(project) && nodes[courier] && nodes[delivery];
  if (demoPair && !assignmentIssue(project, courier, delivery)) ops.push(assignment());
  ops.push(
    selection && demoPair
      ? { op: "layout", scope: "selection", occurrences: [delivery, courier], respectPins: true }
      : { op: "layout", scope: "view", respectPins: true },
  );
  return batch(base, opId, ops, project);
}
