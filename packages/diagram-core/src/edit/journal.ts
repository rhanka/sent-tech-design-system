import { canonicalBytes } from "../index.js";
import { checkId, checkBase, fields, limits } from "./batch.js";
import { snapshot } from "./capabilities.js";
import { validateCandidate } from "./validate.js";
import type {
  Project,
  PlanOptions,
  Request,
  Proposal,
  ProposalEntry,
  Status,
  Receipt,
  AuditEvent,
  Step,
  Action,
  Json,
  Preview,
  Revert,
  Operation,
  Batch,
  ValidatedCommit,
  Delivery,
  OutboxItem,
  CandidateState,
  Refusal,
  Conflict,
  Scope,
} from "./index.js";
import { digest, clone, requestDigest, parseOriginal, ensure, counter } from "./batch.js";
import { planEdit } from "./plan.js";
import { revert } from "./history.js";
import { shownDigest, conflict } from "./review.js";
import { refused } from "./diagnostics.js";
import { verifyProject } from "./heads.js";

export type GestureKind = NonNullable<AuditEvent["gesture"]>["kind"];
export type Material = {
  method: string;
  originalText: string;
  request: Json;
  reviewed: Project;
  candidate: CandidateState;
};
export type RecordOfReview = { proposal: Proposal; material: Material };
export type Journal = {
  schema: "ds:edit-journal/1";
  project: Project;
  records: RecordOfReview[];
  log: ProposalEntry[];
  events: AuditEvent[];
  receipts: Receipt[];
  undo: Step[];
  redo: Step[];
  proofs: { eventId: string; originalText: string }[];
  outbox: OutboxItem[];
  deliveries: { id: string; update: Delivery }[];
};
export function newJournal(project: Project): Journal {
  verifyProject(project);
  return {
    schema: "ds:edit-journal/1",
    project,
    records: [],
    log: [],
    events: [],
    receipts: [],
    undo: [],
    redo: [],
    proofs: [],
    outbox: [],
    deliveries: [],
  };
}
export type Host = Scope & {
  workspace: string;
  project: string;
  principal: string;
  delegatedAgent?: string;
  options: PlanOptions;
  now: () => number;
  allocate: () => string;
  verifySource?: (sourceProofRef: string, item: OutboxItem, candidate: CandidateState) => boolean;
};
export const keyFor = (h: Host, opId: string) => ({
  workspace: h.workspace,
  project: h.project,
  principal: h.principal,
  opId,
});
export function checkScope(h: Host, p: Project, scope: Scope) {
  ensure(
    h.documentId === scope.documentId &&
      h.viewId === scope.viewId &&
      p.documentId === h.documentId &&
      p.viewId === h.viewId &&
      p.manifest.workspace === h.workspace &&
      p.manifest.project === h.project,
    "wrong-scope",
  );
}
export function findRecord(j: Journal, h: Host, id: string) {
  return j.records.find(
    ({ proposal: p }) =>
      p.proposalId === id && p.reviewer === h.principal && p.delegatedAgent === h.delegatedAgent,
  );
}
export function append(j: Journal, p: Proposal, status: ProposalEntry["status"], at: number, reason?: string) {
  const { proposalId, key, requestDigest, reviewer: actor } = p;
  const entry = { proposalId, request: { key, requestDigest }, status, at, actor, ...(reason ? { reason } : {}) };
  j.log.push(entry);
  return entry;
}
export function currentEntry(j: Journal, p: Proposal, now: number) {
  const entry = j.log
    .slice()
    .reverse()
    .find((e) => e.proposalId === p.proposalId)!;
  return entry.status === "pending" && now >= p.expiresAt ? append(j, p, "expired", now) : entry;
}
export function lookup(j: Journal, h: Host, opId: string): Status | null {
  const record = j.records.find(({ proposal: p }) => p.key.opId === opId && p.reviewer === h.principal);
  if (!record) {
    const receipt = j.receipts.find((r) => r.key.opId === opId && r.key.principal === h.principal);
    if (!receipt) return null;
    const original = findRecord(j, h, receipt.proposalId);
    ensure(original, "wrong-authority");
    return { entry: currentEntry(j, original.proposal, h.now()), receipt };
  }
  const p = record.proposal;
  ensure(p.delegatedAgent === h.delegatedAgent, "wrong-authority");
  const entry = currentEntry(j, p, h.now());
  const receipt = j.receipts.find((r) => r.proposalId === p.proposalId && r.key.opId === opId);
  const outbox = j.outbox.find((o) => o.id === receipt?.outboxId);
  return { entry, ...(receipt ? { receipt } : {}), ...(outbox ? { outbox } : {}) };
}
export function retry(j: Journal, h: Host, r: Request) {
  ensure(digest(r.key) === digest(keyFor(h, r.key.opId)), "wrong-scope");
  const status = lookup(j, h, r.key.opId);
  if (status) ensure((status.receipt ?? status.entry.request).requestDigest === r.requestDigest, "op-id-reused");
  return status;
}
function withdrawal(
  j: Journal,
  h: Host,
  request: Revert,
  item: OutboxItem,
  agent: boolean,
): CandidateState | Refusal | Conflict {
  fields(request, "eventId opId base");
  checkId(request.opId);
  checkBase(request.base);
  const before = j.project;
  if (digest(before.base) !== digest(request.base)) return conflict(request.base, before);
  ensure(
    j.undo.at(-1)?.eventId === item.id &&
      ["Proposed", "retry"].includes(item.status) &&
      item.request.key.principal === h.principal,
    "not-revocable",
  );
  const allowed = h.options.capabilities.check(
    snapshot(before, h.options),
    { op: "undo", targets: [item.id] },
    [],
  );
  if (!allowed.allowed) return refused(allowed.recovery, null, allowed.code);
  const candidate: CandidateState = {
    next: before,
    readSet: [item.id],
    writeSet: [item.id],
    diagnostics: [],
    withdrawal: { id: item.id, version: item.version },
    changes: {
      model: [
        {
          refs: [item.id],
          path: "outbox",
          before: { kind: "value", value: item.status },
          after: { kind: "value", value: "withdrawn" },
        },
      ],
      placement: [],
      evidence: [],
    },
  };
  candidate.diagnostics = validateCandidate(candidate, {
    before,
    staged: before,
    index: 0,
    options: h.options,
    agent,
    limits,
  });
  return candidate.diagnostics.some((d) => d.severity === "error")
    ? { kind: "refused", diagnostics: candidate.diagnostics }
    : candidate;
}
export function prepare(
  j: Journal,
  h: Host,
  method: string,
  originalText: string,
  identity?: Proposal,
): RecordOfReview | Conflict | Refusal {
  const direct = method === "gesture",
    body = parseOriginal(originalText) as { action: Action; request: Batch<Operation> | Revert };
  const action = direct
    ? body.action
    : method === "diagram.propose"
      ? "edit"
      : method === "diagram.undo"
        ? "undo"
        : "redo";
  const input = direct ? body.request : (body as unknown as Batch<Operation> | Revert);
  const reviewed = j.project;
  const item = action === "undo" ? j.outbox.find((o) => o.id === (input as Revert).eventId) : undefined;
  if (action !== "edit")
    ensure(
      j.events.some((e) => e.eventId === (input as Revert).eventId && e.key.principal === h.principal),
      "stale-reversion",
    );
  const candidate = item
    ? withdrawal(j, h, input as Revert, item, !direct)
    : action === "edit"
      ? planEdit(reviewed, input as Batch<Operation>, h.options, !direct)
      : revert(reviewed, input as Revert, action, j[action].at(-1), h.options, !direct);
  if ("kind" in candidate) return candidate;
  const { base, documentId, viewId, manifest } = reviewed;
  const { readSet, writeSet, changes, diagnostics } = candidate;
  const request = { key: keyFor(h, input.opId), requestDigest: requestDigest(method, originalText) };
  const held = candidate.sourceRequest !== undefined;
  const result = held ? base : candidate.next.base;
  const contentDigest = digest(
    held ? [candidate.next, candidate.sourceRequest] : (candidate.withdrawal ?? candidate.next),
  );
  const candidateDigest = digest([
    request.requestDigest,
    base,
    manifest.pins,
    readSet,
    writeSet,
    contentDigest,
    changes,
    diagnostics,
    result,
  ]);
  const proposalId = identity?.proposalId ?? h.allocate(),
    createdAt = identity?.createdAt ?? counter(h.now()),
    expiresAt = counter(createdAt + 300000);
  ensure(proposalId && proposalId !== input.opId, "invalid-proposal-id");
  const review: Preview = {
    kind: held ? "needs-source-review" : "preview",
    base,
    proposalId,
    candidateDigest,
    readSet,
    writeSet,
    expiresAt,
    changes,
    diagnostics,
  };
  const proposal: Proposal = {
    ...request,
    documentId,
    viewId,
    reviewer: h.principal,
    ...(h.delegatedAgent ? { delegatedAgent: h.delegatedAgent } : {}),
    base,
    proposalId,
    createdAt,
    expiresAt,
    candidateDigest,
    readSet,
    writeSet,
    requestRef: request.requestDigest,
    reviewedSnapshotRef: digest(reviewed),
    candidateRef: digest(candidate),
    review,
  };
  return { proposal, material: { method, originalText, request: body as unknown as Json, reviewed, candidate } };
}
export function verifyRecord(j: Journal, h: Host, record: RecordOfReview) {
  const { proposal: p, material: m } = record;
  if (digest(p.base) !== digest(j.project.base)) return conflict(p.base, j.project, m.reviewed, p.review.changes);
  const fresh = prepare(j, h, m.method, m.originalText, p);
  if (!("proposal" in fresh)) return fresh;
  ensure(canonicalBytes(fresh) === canonicalBytes(record), "review-changed");
  return null;
}
export function eligible(record: RecordOfReview, gesture: NonNullable<AuditEvent["gesture"]>) {
  const { proposal: p, material: m } = record;
  if (
    !["drop", "nudge", "submit", "toolbar", "undo", "redo"].includes(gesture.kind) ||
    m.candidate.withdrawal ||
    m.method !== "gesture" ||
    p.delegatedAgent ||
    p.review.kind !== "preview" ||
    gesture.shownDigest !== shownDigest(p.review)
  )
    return false;
  const { action, request } = m.request as unknown as { action: Action; request: Batch };
  if (action !== "edit") return gesture.kind === action;
  const [first, second] = request.ops;
  if (!first || request.extensions || ["undo", "redo"].includes(gesture.kind)) return false;
  if (request.ops.length === 1)
    return ["move", "unpin", "connect", "setAttribute", "addEntity"].includes(first.op);
  return (
    request.ops.length === 2 &&
    first.op === "move" &&
    second &&
    "target" in second &&
    ["group", "ungroup"].includes(second.op) &&
    first.target === second.target
  );
}

export function buildCommit(
  j: Journal,
  h: Host,
  record: RecordOfReview,
  authority: Exclude<ValidatedCommit["authority"], { kind: "incorporation" }>,
  gesture?: AuditEvent["gesture"],
): ValidatedCommit {
  const { proposal: p, material: m } = record;
  const { key, requestDigest, proposalId, candidateDigest } = p,
    request = { key, requestDigest };
  const { changes, diagnostics, sourceRequest, withdrawal } = m.candidate;
  const eventId = h.allocate(),
    held = sourceRequest !== undefined;
  ensure(eventId && !j.events.some((e) => e.eventId === eventId), "duplicate-event");
  const next = held ? j.project : m.candidate.next,
    sourceRevision = j.project.manifest.sourceRevision;
  const outbox: OutboxItem[] = held
    ? [
        {
          id: eventId,
          request,
          version: 0,
          sourceRevision,
          kind: "source-review",
          payloadRef: digest(sourceRequest),
          status: "Proposed",
          attempts: 0,
        },
      ]
    : [];
  if (withdrawal) {
    const current = j.outbox.find((item) => item.id === withdrawal.id);
    ensure(current && current.version === withdrawal.version, "stale-outbox");
    outbox.push({ ...current, status: "withdrawn", version: current.version + 1 });
  }
  const receipt: Receipt = {
    ...request,
    proposalId,
    candidateDigest,
    eventId,
    result: next.base,
    outcome: held ? "Proposed" : "Saved",
    ...(held ? { outboxId: eventId } : {}),
  };
  const validationRef = digest(diagnostics),
    inverseRef = p.reviewedSnapshotRef;
  const { action, target } = actionOf(m);
  const event: AuditEvent = {
    ...request,
    sequence: j.events.length + 1,
    eventId,
    causationId: target ?? key.opId,
    proposalId,
    authorityKind: authority.kind,
    ...(gesture ? { gesture } : {}),
    ...(p.delegatedAgent ? { delegatedAgent: p.delegatedAgent } : {}),
    proposedAt: p.createdAt,
    decidedAt: counter(h.now()),
    reviewer: p.reviewer,
    decision: action,
    sourceRevision,
    validationRef,
    versions: j.project.manifest.pins,
    before: p.base,
    after: next.base,
    operationsRef: p.requestRef,
    pinDiffRef: digest(changes.placement.filter((c) => c.path === "locks")),
    geometryDiffRef: digest(changes.placement),
    inverseRef,
    receiptRef: digest(receipt),
  };
  return {
    ...request,
    authority,
    next,
    validationRef,
    inverseRef,
    event,
    receipt,
    outbox,
    expectedOutboxVersions: withdrawal ? { [withdrawal.id]: withdrawal.version } : {},
  };
}
function actionOf(m: Material) {
  const body = JSON.parse(m.originalText);
  const action: Action =
    m.method === "gesture"
      ? body.action
      : m.method === "diagram.propose"
        ? "edit"
        : m.method === "diagram.undo"
          ? "undo"
          : "redo";
  return { action, target: action === "edit" ? undefined : (body.request ?? body).eventId };
}
export function publish(j: Journal, value: ValidatedCommit, record: RecordOfReview) {
  const { proposal: p, material } = record;
  const { event, receipt } = value;
  if (value.authority.kind === "user-gesture") {
    j.records.push(record);
    append(j, p, "pending", p.createdAt);
  }
  append(j, p, "accepted", event.decidedAt);
  const { action } = actionOf(material);
  if (material.candidate.withdrawal) {
    j.undo.pop();
    j.redo = [];
  } else if (action === "edit") {
    j.undo.push({ eventId: event.eventId, before: j.project, after: value.next as Project });
    j.redo = [];
  } else j[action === "undo" ? "redo" : "undo"].push(j[action].pop()!);
  j.events.push(event);
  j.receipts.push(receipt);
  for (const item of value.outbox) {
    const index = j.outbox.findIndex((o) => o.id === item.id);
    if (index < 0) j.outbox.push(item);
    else {
      ensure(j.outbox[index]!.version === value.expectedOutboxVersions[item.id], "stale-outbox");
      j.outbox[index] = item;
    }
  }
  j.project = value.next as Project;
  return receipt;
}
/** Incorporation can only consume the exact held image, under the original
 * mapping and a fresh proof checked by the host inside the transaction. */
export function incorporate(
  j: Journal,
  h: Host,
  original: Receipt,
  opId: string,
  version: number,
  sourceProofRef: string,
) {
  checkId(opId);
  ensure(!h.delegatedAgent && sourceProofRef && original.outcome === "Proposed", "wrong-authority");
  const originalText = canonicalBytes({ opId, original, version, sourceProofRef });
  const key = keyFor(h, opId);
  const request = { key, requestDigest: requestDigest("incorporation", originalText) };
  const prior = retry(j, h, request);
  if (prior?.receipt) return prior.receipt;
  const item = j.outbox.find((o) => o.id === original.outboxId);
  const record = findRecord(j, h, original.proposalId);
  ensure(
    !prior &&
      record &&
      item &&
      item.status === "approved" &&
      item.version === version &&
      j.undo.at(-1)?.eventId === item.id,
    "stale-outbox",
  );
  ensure(canonicalBytes(lookup(j, h, original.key.opId)?.receipt) === canonicalBytes(original), "invalid-receipt");
  const failed = verifyRecord(j, h, record);
  if (failed) return failed;
  const { candidate } = record.material;
  ensure(h.verifySource?.(sourceProofRef, clone(item), clone(candidate)), "invalid-proof");
  const next = candidate.next;
  const initial = j.events.find((e) => e.eventId === original.eventId)!;
  const eventId = h.allocate();
  ensure(eventId && !j.events.some((e) => e.eventId === eventId), "duplicate-event");
  const receipt: Receipt = {
    ...request,
    proposalId: original.proposalId,
    candidateDigest: original.candidateDigest,
    eventId,
    result: next.base,
    outcome: "Saved",
  };
  const event: AuditEvent = {
    ...initial,
    ...request,
    sequence: j.events.length + 1,
    eventId,
    causationId: original.eventId,
    authorityKind: "incorporation",
    decision: "incorporate",
    after: next.base,
    operationsRef: request.requestDigest,
    decidedAt: counter(h.now()),
    receiptRef: digest(receipt),
  };
  j.events.push(event);
  j.receipts.push(receipt);
  j.proofs.push({ eventId, originalText });
  item.version++;
  item.status = "incorporated";
  j.undo[j.undo.length - 1] = { eventId, before: j.project, after: next };
  j.redo = [];
  j.project = next;
  return receipt;
}
export function replay(checkpoint: Project, j: Journal) {
  let p = checkpoint;
  for (const [i, event] of j.events.entries()) {
    const record = j.records.find((r) => r.proposal.proposalId === event.proposalId)!;
    const { material, proposal } = record;
    const proof = j.proofs.find((p) => p.eventId === event.eventId);
    const expected =
      event.authorityKind === "incorporation"
        ? requestDigest("incorporation", proof!.originalText)
        : requestDigest(material.method, material.originalText);
    ensure(
      event.sequence === i + 1 &&
        digest(event.before) === digest(p.base) &&
        digest(p) === event.inverseRef &&
        digest(material.candidate) === proposal.candidateRef &&
        digest(j.receipts[i]) === event.receiptRef &&
        expected === event.requestDigest,
      "damaged-journal",
    );
    if (j.receipts[i]!.outcome === "Saved") p = material.candidate.next;
    verifyProject(p);
    ensure(digest(event.after) === digest(p.base), "damaged-journal");
  }
  ensure(digest(j.project) === digest(p), "damaged-journal");
  return p;
}
