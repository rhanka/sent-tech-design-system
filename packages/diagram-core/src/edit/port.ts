import type { ViewRef, DocumentRef, ProfileId } from "../index.js";
import type {
  Id,
  Base,
  Batch,
  Acceptance,
  Capability,
  Json,
  Refusal,
  Review,
  ProposalStatus,
  Receipt,
  Status,
  EventPage,
} from "./index.js";

export type Scope = { documentId: DocumentRef; viewId: ViewRef };

export type Page = { cursor?: string; limit: number };

export type Snapshot = Scope & {
  base: Base;
  sourceRevision: string;
  profile: ProfileId;
  extensions: readonly Id[];
  facts: readonly Json[];
  targets: readonly Id[];
  capabilities: Readonly<Record<string, Capability>>;
  limits: Readonly<Record<string, number>>;
  busy: boolean;
  truncated: boolean;
  nextCursor: string | null;
};

export type Revert = { eventId: Id; opId: Id; base: Base };

export interface DiagramPort<X extends { op: string } = never> {
  read(query: Scope & Page & { selection?: readonly Id[]; depth?: number }): Promise<Snapshot>;
  propose(batch: Batch<X>): Promise<Review>;
  accept(review: Acceptance): Promise<Receipt | Review>;
  reject(proposalId: Id): Promise<ProposalStatus | Refusal>;
  status(opId: Id): Promise<Status | null>;
  history(query: Scope & Page): Promise<EventPage>;
  undo(request: Revert): Promise<Review>;
  redo(request: Revert): Promise<Review>;
}
