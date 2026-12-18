import type { Id, Sha256, Base, EditDiagnostic, Scope, Request, Status } from "./index.js";
import { digest, sorted } from "./batch.js";
import type { Project } from "./heads.js";

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

export type Value = { kind: "value"; value: Json } | { kind: "absent" | "redacted" };

export type Conflict = {
  kind: "conflict";
  currentBase: Base;
  differences: readonly {
    refs: readonly Id[];
    path: string;
    base: Value;
    current: Value;
    proposed: Value;
  }[];
};

export type ChangeList = {
  model: readonly Change[];
  placement: readonly Change[];
  evidence: readonly Id[];
};

export type Change = { refs: readonly Id[]; path: string; before: Value; after: Value };

export type Refusal = { kind: "refused"; diagnostics: readonly EditDiagnostic[]; existing?: Status };

export type Review =
  | Conflict
  | Refusal
  | {
      kind: "preview" | "needs-source-review";
      proposalId: Id;
      base: Base;
      candidateDigest: Sha256;
      expiresAt: number;
      readSet: readonly Id[];
      writeSet: readonly Id[];
      changes: ChangeList;
      diagnostics: readonly EditDiagnostic[];
    };

export type Proposal = Request &
  Scope & {
    proposalId: Id;
    reviewer: Id;
    delegatedAgent?: Id;
    createdAt: number;
    expiresAt: number;
    base: Base;
    candidateDigest: Sha256;
    readSet: readonly Id[];
    writeSet: readonly Id[];
    requestRef: Id;
    reviewedSnapshotRef: Id;
    candidateRef: Id;
    review: Extract<Review, { proposalId: Id }>;
  };

export type ProposalEntry = {
  proposalId: Id;
  request: Request;
  status: ProposalStatus;
  at: number;
  actor: Id;
  reason?: string;
};

export type ProposalStatus = "pending" | "rejected" | "expired" | "superseded" | "accepted";

export type Preview = Extract<Review, { proposalId: string }>;
export const acceptance = (p: Preview) => ({
  proposalId: p.proposalId,
  candidateDigest: p.candidateDigest,
  reviewedBase: p.base.projectDigest,
});
export const shownDigest = (p: Preview) => digest([p.base, p.changes, p.diagnostics]);

function value(v: unknown): Value {
  return v === undefined ? { kind: "absent" } : { kind: "value", value: v as Json };
}
export function changesBetween(
  before: Project,
  after: Project,
  oldRoutes: Record<string, unknown> = {},
  routes: Record<string, unknown> = {},
  evidence: readonly string[] = [],
): ChangeList {
  const model: Change[] = [],
    placement: Change[] = [];
  function compare(list: Change[], path: string, a: Record<string, unknown>, b: Record<string, unknown>) {
    for (const ref of sorted([...Object.keys(a), ...Object.keys(b)])) {
      const left = value(a[ref]),
        right = value(b[ref]);
      if (digest(left) !== digest(right)) list.push({ refs: [ref], path, before: left, after: right });
    }
  }
  for (const field of ["entities", "relations"] as const)
    compare(model, field, before.model.document[field], after.model.document[field]);
  compare(model, "companions", before.companions, after.companions);
  const id = before.viewId;
  for (const field of ["entityOccurrences", "relationOccurrences"] as const)
    compare(placement, field, before.retained[id]?.[field] ?? {}, after.retained[id]?.[field] ?? {});
  compare(placement, "locks", before.placement[id]?.locks ?? {}, after.placement[id]?.locks ?? {});
  compare(placement, "glue", before.constraints[id]?.glue ?? {}, after.constraints[id]?.glue ?? {});
  const members = (p: Project) => Object.fromEntries((p.constraints[id]?.members ?? []).map((id) => [id, true]));
  compare(placement, "members", members(before), members(after));
  compare(placement, "routes", oldRoutes, routes);
  compare(placement, "scene", { [id]: before.scene?.projection }, { [id]: after.scene?.projection });
  return { model, placement, evidence };
}
export function conflict(base: Base, current: Project, reviewed?: Project, proposed?: ChangeList): Conflict {
  const changes = reviewed && changesBetween(reviewed, current);
  const all = proposed ? [...proposed.model, ...proposed.placement] : [];
  const differences = changes
    ? [...changes.model, ...changes.placement].map((c) => ({
        refs: c.refs,
        path: c.path,
        base: c.before,
        current: c.after,
        proposed: all.find((p) => p.path === c.path && p.refs[0] === c.refs[0])?.after ?? c.before,
      }))
    : [];
  if (!differences.length)
    differences.push({
      refs: [current.viewId],
      path: "base",
      base: value(base),
      current: value(current.base),
      proposed: { kind: "absent" },
    });
  return { kind: "conflict", currentBase: current.base, differences };
}
