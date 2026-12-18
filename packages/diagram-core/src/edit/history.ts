import type { Id, Sha256, Base, Request } from "./index.js";
import type { Project, PlanOptions, Revert, Plan, Page } from "./index.js";
import { checkId, checkBase, fields, digest, clone, ensure, limits } from "./batch.js";
import { finishPlan } from "./plan.js";
import { snapshot } from "./capabilities.js";
import { conflict } from "./review.js";
import { refused } from "./diagnostics.js";

export type AuditEvent = Request & {
  sequence: number;
  eventId: Id;
  causationId: Id;
  delegatedAgent?: Id;
  proposalId: Id;
  authorityKind: "user" | "user-gesture" | "incorporation";
  gesture?: { kind: "drop" | "submit" | "nudge" | "toolbar" | "undo" | "redo"; shownDigest: Sha256 };
  proposedAt: number;
  decidedAt: number;
  reviewer: Id;
  decision: string;
  sourceRevision: string;
  validationRef: Id;
  versions: Readonly<Record<string, string>>;
  before: Base;
  after: Base;
  operationsRef: Id;
  pinDiffRef: Id;
  geometryDiffRef: Id;
  inverseRef: Id;
  receiptRef: Id;
};

export type EventPage = { events: readonly AuditEvent[]; nextCursor: string | null };

export type Step = { eventId: string; before: Project; after: Project };
export type Action = "edit" | "undo" | "redo";
export function revert(
  before: Project,
  request: Revert,
  action: "undo" | "redo",
  step: Step | undefined,
  options: PlanOptions,
  agent: boolean,
): Plan {
  fields(request, "eventId opId base");
  checkId(request.opId);
  checkBase(request.base);
  if (digest(before.base) !== digest(request.base)) return conflict(request.base, before);
  ensure(step && step.eventId === request.eventId, "stale-reversion");
  const allowed = options.capabilities.check(
    snapshot(before, options),
    { op: action, targets: [step.eventId] },
    [],
  );
  if (!allowed.allowed) return refused(allowed.recovery, null, allowed.code);
  const from = action === "undo" ? step.after : step.before;
  const to = action === "undo" ? step.before : step.after;
  const normalize = (p: Project) => {
    const views = Object.fromEntries(Object.entries(p.model.views).map(([id, v]) => [id, { ...v, revision: 0 }]));
    return {
      views,
      document: { ...p.model.document, revision: 0 },
      placement: p.placement,
      constraints: p.constraints,
      companions: p.companions,
      scene: p.scene ?? null,
    };
  };
  ensure(
    digest(normalize(from)) === digest(normalize(before)) &&
      before.generation === from.generation &&
      before.manifest.sourceDigest === from.manifest.sourceDigest &&
      before.manifest.sourceRevision === from.manifest.sourceRevision &&
      digest(before.manifest.pins) === digest(from.manifest.pins),
    "stale-reversion",
  );
  const staged = clone(to);
  const semantic = digest(normalize(from).document) !== digest(normalize(to).document);
  const revision = before.base.revision + Number(semantic);
  const views = Object.fromEntries(
    Object.entries(staged.model.views).map(([id, v]) => [
      id,
      { ...v, revision: semantic ? revision : before.model.views[id]!.revision },
    ]),
  );
  staged.model = { document: { ...staged.model.document, revision }, views };
  staged.retained = views;
  return finishPlan({ before, staged, index: 0, options, agent, limits });
}

export function pageOf<T>(items: readonly T[], page: Page, scope: unknown) {
  ensure(Number.isSafeInteger(page.limit) && page.limit > 0 && page.limit <= 256, "invalid-limit");
  const cursor = (offset: number) => digest([scope, offset]);
  const start = page.cursor === undefined ? 0 : items.findIndex((_, i) => cursor(i + 1) === page.cursor) + 1;
  ensure(page.cursor === undefined || start > 0, "invalid-cursor");
  const end = start + page.limit;
  return { rows: items.slice(start, end), nextCursor: end < items.length ? cursor(end) : null };
}
