import type { ViewRef, DiagramState, ViewDocument, DiagramPlacement } from "../index.js";
import type {
  Id,
  Base,
  Acceptance,
  Scope,
  Page,
  Json,
  Conflict,
  Refusal,
  Proposal,
  ProposalEntry,
  RequestKey,
  Request,
  Receipt,
  Status,
  AuditEvent,
  EventPage,
  OutboxItem,
  Delivery,
  CandidateState,
  ProjectManifest,
  ConstraintCompanion,
} from "./index.js";
import { canonicalBytes } from "../index.js";
import type { Journal, Host, RecordOfReview, GestureKind } from "./journal.js";
import {
  incorporate,
  append,
  buildCommit,
  checkScope,
  currentEntry,
  eligible,
  findRecord,
  keyFor,
  lookup,
  prepare,
  publish,
  retry,
  verifyRecord,
} from "./journal.js";
import type { DiagramPort, Preview, Review, Operation, Batch, Revert } from "./index.js";
import { ensure, clone, digest, fields, parseOriginal, requestDigest, counter } from "./batch.js";
import { refused } from "./diagnostics.js";
import { acceptance, shownDigest } from "./review.js";
import { pageOf } from "./history.js";
import { snapshot } from "./capabilities.js";
import { verifyProject } from "./heads.js";

export type ProjectSnapshot = Scope & {
  model: DiagramState;
  manifest: ProjectManifest;
  base: Base;
  generation: number;
  retained: Readonly<Partial<Record<ViewRef, ViewDocument>>>;
  placement: Readonly<Partial<Record<ViewRef, DiagramPlacement>>>;
  constraints: Readonly<Partial<Record<ViewRef, ConstraintCompanion>>>;
  companionRefs: readonly Id[];
  sceneRef?: Id;
};

export type ValidatedCommit = Request & {
  authority:
    | { kind: "user"; acceptance: Acceptance; proposal: Proposal }
    | { kind: "user-gesture"; proposal: Proposal }
    | { kind: "incorporation"; originalReceipt: Receipt; sourceProofRef: Id };
  next: ProjectSnapshot;
  validationRef: Id;
  inverseRef: Id;
  event: AuditEvent;
  receipt: Receipt;
  outbox: readonly OutboxItem[];
  expectedOutboxVersions: Readonly<Record<Id, number>>;
};

export interface ProjectStore {
  load(scope: Scope): Promise<ProjectSnapshot>;
  saveProposal(proposal: Proposal, supersedes?: Id): Promise<Proposal | Status | Conflict | Refusal>;
  loadProposal(id: Id): Promise<{ proposal: Proposal; entry: ProposalEntry } | null>;
  loadReviewMaterial(id: Id): Promise<{
    method: string;
    originalText: string;
    request: Json;
    reviewed: ProjectSnapshot;
    candidate: CandidateState;
  } | null>;
  rejectProposal(id: Id, reason?: string): Promise<ProposalEntry | Refusal>;
  expireProposals(now: number, limit: number): Promise<number>;
  proposalLog(page: Page): Promise<{ entries: readonly ProposalEntry[]; nextCursor: string | null }>;
  status(key: RequestKey): Promise<Status | null>;
  receipt(request: Request): Promise<Receipt | Refusal | null>;
  commit(expected: Base, value: ValidatedCommit): Promise<Receipt | Conflict | Refusal>;
  outbox(id: Id): Promise<OutboxItem | null>;
  pendingOutbox(page: Page): Promise<{ items: readonly OutboxItem[]; nextCursor: string | null }>;
  transitionOutbox(id: Id, expectedVersion: number, update: Delivery): Promise<OutboxItem | Refusal>;
  events(scope: Scope, page: Page): Promise<EventPage>;
}

// Host supplies an isolated, serializable read-modify-write. Discard the
// working journal on throw and resolve only after durable completion.
export type Transaction = <T>(work: (journal: Journal) => T) => Promise<T>;
export function bindProject<X extends Operation = never>(host: Host, transaction: Transaction) {
  const run = <T>(work: (j: Journal) => T) =>
    transaction((j) => {
      checkScope(host, j.project, host);
      verifyProject(j.project);
      const result = work(j);
      return result === undefined ? result : clone(result);
    });
  const attempt = async <T>(work: () => Promise<T>): Promise<T | Refusal> => {
    try {
      return await work();
    } catch (error) {
      return refused(error);
    }
  };
  const page = <T>(j: Journal, stream: string, items: readonly T[], query: Page, filters: unknown = null) =>
    pageOf(items, query, [keyFor(host, ""), host.delegatedAgent ?? null, j.project.generation, stream, filters]);
  const visible = (r: Request) =>
    r.key.principal === host.principal && r.key.workspace === host.workspace && r.key.project === host.project;
  const visibleBox = (j: Journal, id: string) => j.outbox.find((item) => item.id === id && visible(item.request));
  function insert(j: Journal, r: RecordOfReview, supersedes?: string) {
    const p = r.proposal;
    ensure(!j.records.some((record) => record.proposal.proposalId === p.proposalId), "duplicate-proposal");
    ensure(p.expiresAt > host.now(), "expired-proposal");
    if (supersedes) {
      const old = findRecord(j, host, supersedes);
      ensure(old && currentEntry(j, old.proposal, host.now()).status === "pending", "closed-proposal");
      append(j, old.proposal, "superseded", host.now());
    }
    j.records.push(r);
    append(j, p, "pending", p.createdAt);
    return p;
  }
  function commit(
    j: Journal,
    r: RecordOfReview,
    a: Acceptance,
    gesture?: AuditEvent["gesture"],
  ): Receipt | Conflict | Refusal {
    const p = r.proposal;
    ensure(
      digest(a) === digest(acceptance(p.review)) &&
        p.reviewer === host.principal &&
        host.delegatedAgent === p.delegatedAgent,
      "invalid-acceptance",
    );
    const prior = retry(j, host, p);
    if (prior?.receipt) {
      const e = j.events.find((e) => e.eventId === prior.receipt!.eventId)!;
      ensure(
        e.authorityKind === (gesture ? "user-gesture" : "user") &&
          digest(e.gesture ?? null) === digest(gesture ?? null) &&
          prior.receipt.proposalId === p.proposalId,
        "wrong-authority",
      );
      return prior.receipt;
    }
    if (gesture) {
      ensure(
        !prior && eligible(r, gesture) && !j.records.some((x) => x.proposal.proposalId === p.proposalId),
        "invalid-gesture",
      );
    } else if (prior?.entry.status !== "pending" || prior.entry.proposalId !== p.proposalId)
      return refused("closed-proposal");
    // Direct input was just replanned under this same lock.
    const failed = gesture ? null : verifyRecord(j, host, r);
    if (failed) return failed;
    const value = buildCommit(
      j,
      host,
      r,
      gesture ? { kind: "user-gesture", proposal: p } : { kind: "user", proposal: p, acceptance: a },
      gesture,
    );
    ensure(value.event.decidedAt < p.expiresAt, "expired-proposal");
    return publish(j, value, r);
  }
  const store: ProjectStore = {
    load: (scope) =>
      run((j) => {
        checkScope(host, j.project, scope);
        return j.project;
      }),
    saveProposal: (proposal, supersedes) =>
      attempt(() =>
        run((j) => {
          const prior = retry(j, host, proposal);
          if (prior) return prior;
          const r = staged.get(proposal.proposalId);
          ensure(r && digest(r.proposal) === digest(proposal), "missing-material");
          return verifyRecord(j, host, r) ?? insert(j, r, supersedes);
        }),
      ),
    loadProposal: (id) =>
      run((j) => {
        const p = findRecord(j, host, id)?.proposal;
        return p ? { proposal: p, entry: currentEntry(j, p, host.now()) } : null;
      }),
    loadReviewMaterial: (id) => run((j) => findRecord(j, host, id)?.material ?? null),
    rejectProposal: (id, reason) =>
      attempt(() =>
        run((j) => {
          const p = findRecord(j, host, id)?.proposal;
          ensure(p, "missing-proposal");
          const entry = currentEntry(j, p, host.now());
          return entry.status === "pending" ? append(j, p, "rejected", host.now(), reason) : entry;
        }),
      ),
    expireProposals: (now, limit) =>
      run((j) => {
        let count = 0;
        ensure(counter(now) <= host.now() && counter(limit) <= 256, "invalid-limit");
        for (const { proposal: p } of j.records) {
          if (count === limit) break;
          if (p.reviewer !== host.principal) continue;
          const length = j.log.length;
          currentEntry(j, p, now);
          if (length < j.log.length) count++;
        }
        return count;
      }),
    proposalLog: (q) =>
      run((j) => {
        const { rows, nextCursor } = page(
          j,
          "log",
          j.log.filter((e) => visible(e.request)),
          q,
        );
        return { entries: rows, nextCursor };
      }),
    status: (key) =>
      run((j) => {
        ensure(digest(key) === digest(keyFor(host, key.opId)), "wrong-scope");
        return lookup(j, host, key.opId);
      }),
    receipt: (r) => attempt(() => run((j) => retry(j, host, r)?.receipt ?? null)),
    commit: (expected, v) =>
      attempt(() =>
        run((j) => {
          // A caller cannot mint private gesture evidence through the storage API.
          if (v.authority.kind === "incorporation") {
            const { originalReceipt, sourceProofRef } = v.authority;
            const version = v.expectedOutboxVersions[originalReceipt.outboxId!];
            ensure(version !== undefined && digest(expected) === digest(originalReceipt.result), "invalid-commit");
            return incorporate(j, host, originalReceipt, v.key.opId, version, sourceProofRef);
          }
          ensure(v.authority.kind === "user", "wrong-authority");
          const r = findRecord(j, host, v.authority.proposal.proposalId);
          ensure(
            r &&
              digest(r.proposal) === digest(v.authority.proposal) &&
              digest(v.next) ===
                digest(
                  r.material.candidate.sourceRequest === undefined
                    ? r.material.candidate.next
                    : r.material.reviewed,
                ) &&
              digest(expected) === digest(r.proposal.base),
            "invalid-commit",
          );
          return commit(j, r, v.authority.acceptance);
        }),
      ),
    outbox: (id) => run((j) => visibleBox(j, id) ?? null),
    pendingOutbox: (q) =>
      run((j) => {
        const { rows, nextCursor } = page(
          j,
          "outbox",
          j.outbox.filter((o) => visible(o.request)),
          q,
        );
        return { items: rows.filter((o) => ["Proposed", "retry", "sent"].includes(o.status)), nextCursor };
      }),
    transitionOutbox: (id, expected, update) =>
      attempt(() =>
        run((j) => {
          const item = visibleBox(j, id);
          ensure(
            item &&
              update.evidenceRef &&
              ["sent", "approved", "declined", "retry", "projected"].includes(update.status),
            "invalid-delivery",
          );
          if (
            item.version === expected + 1 &&
            j.deliveries.some((d) => d.id === id && digest(d.update) === digest(update))
          )
            return item;
          ensure(
            item.version === expected &&
              ["Proposed", "sent", "retry"].includes(item.status) &&
              counter(update.attempt) >= item.attempts &&
              update.attempt > 0,
            "stale-delivery",
          );
          ensure(
            update.status === "retry" || (item.kind === "legacy-projection") === (update.status === "projected"),
            "invalid-delivery",
          );
          item.version++;
          item.status = update.status;
          item.attempts = update.attempt;
          j.deliveries.push({ id, update });
          return item;
        }),
      ),
    events: (scope, q) =>
      run((j) => {
        checkScope(host, j.project, scope);
        const { rows, nextCursor } = page(j, "events", j.events.filter(visible), q);
        return { events: rows, nextCursor };
      }),
  };
  const staged = new Map<string, RecordOfReview>();
  async function proposeText(
    method: "diagram.propose" | "diagram.undo" | "diagram.redo",
    text: string,
    supersedes?: string,
  ): Promise<Review> {
    return attempt(async () => {
      ensure(["diagram.propose", "diagram.undo", "diagram.redo"].includes(method), "unknown-method");
      const { opId } = parseOriginal(text) as { opId: string };
      const result = await run((j) => {
        const prior = retry(j, host, { key: keyFor(host, opId), requestDigest: requestDigest(method, text) });
        if (prior)
          return prior.entry.status === "pending"
            ? findRecord(j, host, prior.entry.proposalId)!.proposal.review
            : { ...refused("closed-proposal"), existing: prior };
        return prepare(j, host, method, text);
      });
      if (!("proposal" in result)) return result;
      const { proposal } = result;
      ensure(!staged.has(proposal.proposalId), "duplicate-proposal");
      staged.set(proposal.proposalId, result);
      try {
        const saved = await store.saveProposal(proposal, supersedes);
        if ("entry" in saved)
          return saved.entry.status === "pending"
            ? (await store.loadProposal(saved.entry.proposalId))!.proposal.review
            : { ...refused("closed-proposal"), existing: saved };
        return "review" in saved ? saved.review : saved;
      } finally {
        staged.delete(proposal.proposalId);
      }
    });
  }
  const port: DiagramPort<X> = {
    read: (q) =>
      run((j) => {
        checkScope(host, j.project, q);
        const state = snapshot(j.project, host.options, true);
        const { selection = [], depth = 0 } = q;
        ensure(
          Array.isArray(selection) &&
            selection.length <= 256 &&
            counter(depth) <= 8 &&
            selection.every((ref) => state.targets.includes(ref)),
          "invalid-selection",
        );
        const selected = new Set(selection);
        // Expand a bounded neighbourhood over semantic and occurrence endpoints.
        const pairs: [string, string][] = [];
        const document = j.project.model.document,
          view = j.project.retained[j.project.viewId];
        for (const r of Object.values(document.relations))
          for (const e of r.endpoints) pairs.push([r.id, e.target]);
        for (const o of Object.values(view?.entityOccurrences ?? {})) pairs.push([o.id, o.entity]);
        for (const r of Object.values(view?.relationOccurrences ?? {}))
          for (const e of r.endpoints) pairs.push([r.id, e.occurrence]);
        for (let i = 0; i < depth; i++) {
          const previous = new Set(selected);
          for (const [a, b] of pairs) {
            if (previous.has(a)) selected.add(b);
            if (previous.has(b)) selected.add(a);
          }
        }
        const facts = selection.length
          ? state.facts.filter((_, i) => selected.has(state.targets[i]!))
          : state.facts;
        if (selection.length)
          state.capabilities = Object.fromEntries(
            Object.keys(state.capabilities).map((op) => [
              op,
              host.options.capabilities.check(state, { op, targets: selection }, selection),
            ]),
          );
        const { rows, nextCursor } = page(j, "facts", facts, q, [selection, depth, state.base]);
        return {
          ...state,
          facts: rows,
          targets: rows.map((row) => (row as { ref: string }).ref),
          truncated: !!nextCursor,
          nextCursor,
        };
      }),
    propose: (b) => attempt(() => proposeText("diagram.propose", canonicalBytes(b))),
    undo: (b) => attempt(() => proposeText("diagram.undo", canonicalBytes(b))),
    redo: (b) => attempt(() => proposeText("diagram.redo", canonicalBytes(b))),
    status: async (id) => {
      const result = await store.status(keyFor(host, id));
      if (result?.outbox) result.outbox.payloadRef = "redacted";
      return result;
    },
    history: async (q) => {
      const result = await store.events(q, q);
      return {
        ...result,
        events: result.events.map((event) => ({
          ...event,
          operationsRef: "redacted",
          inverseRef: "redacted",
          pinDiffRef: "redacted",
          geometryDiffRef: "redacted",
          receiptRef: "redacted",
          validationRef: "redacted",
        })),
      };
    },
    reject: async (id) => {
      const e = await store.rejectProposal(id);
      return "status" in e ? e.status : e;
    },
    accept: (a) =>
      attempt(() => {
        const copy = clone(a);
        fields(copy, "proposalId candidateDigest reviewedBase");
        return run((j) => {
          const r = findRecord(j, host, copy.proposalId);
          ensure(r, "missing-proposal");
          return commit(j, r, copy);
        });
      }),
  };

  // Only the trusted composition root receives this function. The display
  // callback returns what was actually painted, or null on cancellation.
  function commitGesture(
    kind: GestureKind,
    input: Batch<X> | Revert,
    display: (review: Preview) => Promise<Preview | null>,
  ) {
    return attempt(async () => {
      ensure(!host.delegatedAgent, "wrong-authority");
      const action = kind === "undo" || kind === "redo" ? kind : "edit";
      const text = canonicalBytes({ action, request: input });
      const request = { key: keyFor(host, input.opId), requestDigest: requestDigest("gesture", text) };
      const start = await run((j) => {
        const existing = retry(j, host, request);
        if (existing) {
          const r = findRecord(j, host, existing.entry.proposalId)!;
          if (existing.receipt)
            return commit(j, r, acceptance(r.proposal.review), {
              kind,
              shownDigest: shownDigest(r.proposal.review),
            });
          return existing.entry.status === "pending"
            ? r.proposal.review
            : { ...refused("closed-proposal"), existing };
        }
        return prepare(j, host, "gesture", text);
      });
      if (!("proposal" in start)) return start;
      const displayed = await display(clone(start.proposal.review));
      const shown = displayed && clone(displayed);
      if (!shown) return refused("cancelled-gesture");
      const gesture = { kind, shownDigest: shownDigest(shown) };
      return run((j) => {
        const prior = retry(j, host, request);
        if (prior) {
          const r = findRecord(j, host, prior.entry.proposalId)!;
          if (prior.receipt) return commit(j, r, acceptance(r.proposal.review), gesture);
          return prior.entry.status === "pending"
            ? r.proposal.review
            : { ...refused("closed-proposal"), existing: prior };
        }
        const fresh = prepare(j, host, "gesture", text, start.proposal);
        if (!("proposal" in fresh)) return fresh;
        if (
          eligible(fresh, gesture) &&
          digest(shown) === digest(fresh.proposal.review) &&
          canonicalBytes(start) === canonicalBytes(fresh)
        )
          return commit(j, fresh, acceptance(fresh.proposal.review), gesture);
        return insert(j, fresh).review;
      });
    });
  }
  return {
    port,
    store,
    incorporate: (original: Receipt, opId: string, version: number, proof: string) =>
      attempt(() => run((j) => incorporate(j, host, original, opId, version, proof))),
    commitGesture,
    proposeText,
    inspect: () =>
      run((j) => ({
        project: j.project,
        sequence: j.events.length,
        undo: j.undo.at(-1)?.eventId ?? null,
        redo: j.redo.at(-1)?.eventId ?? null,
      })),
  };
}
