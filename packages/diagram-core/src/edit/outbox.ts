import type { Id, Request } from "./index.js";

export type OutboxItem = {
  id: Id;
  request: Request;
  version: number;
  sourceRevision: string;
  kind: "source-review" | "legacy-projection";
  payloadRef: Id;
  status: "Proposed" | "sent" | "approved" | "incorporated" | "declined" | "withdrawn" | "retry" | "projected";
  attempts: number;
};

export type Delivery = {
  status: "sent" | "approved" | "declined" | "retry" | "projected";
  externalRef?: Id;
  evidenceRef: Id;
  attempt: number;
};
