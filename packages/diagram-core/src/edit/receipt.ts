import type { Id, Sha256, Base, ProposalEntry, OutboxItem } from "./index.js";

export type RequestKey = { workspace: Id; project: Id; principal: Id; opId: Id };

export type Request = { key: RequestKey; requestDigest: Sha256 };

export type Receipt = Request & {
  proposalId: Id;
  candidateDigest: Sha256;
  eventId: Id;
  result: Base;
  outcome: "Saved" | "Proposed";
  outboxId?: Id;
};

export type Status = { entry: ProposalEntry; receipt?: Receipt; outbox?: OutboxItem };
