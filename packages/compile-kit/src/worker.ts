// Module worker for L1a: validates the v1 envelope, echoes the session-local
// ID, runs the Preact htm compile path and replies with {v:1,id,result}.
// The echoed ID is always the caller-supplied positive integer: messages
// without one are dropped (null) instead of answered with an invented ID.
// Cancel invalidates pending delivery of the same ID. Stale-reply dropping and
// last-good-view retention belong to the host controller (L1b, out of scope).

import { compile } from "./compile.js";
import type { CompileOutcome, WorkerOutbound } from "./types.js";

const cancelled = new Set<number>();

function refusedResult(code: string, message: string): CompileOutcome {
  return {
    status: "refused",
    code,
    diagnostics: [{ code, severity: "error", stage: "request", message, path: "Island.mjs" }],
  };
}

function refusedReply(id: number, code: string, message: string): WorkerOutbound {
  return { v: 1, id, result: refusedResult(code, message) };
}

function validId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export async function handleMessage(message: unknown): Promise<WorkerOutbound | null> {
  if (typeof message !== "object" || message === null) {
    return null;
  }
  const record = message as Record<string, unknown>;
  const { v, id, op } = record;

  if (v !== 1) {
    if (!validId(id)) return null;
    return refusedReply(id, "invalid-request", "unknown message version");
  }
  if (!validId(id)) {
    return null;
  }
  if (op !== "compile" && op !== "cancel") {
    return refusedReply(id, "invalid-request", "unknown op");
  }

  if (op === "cancel") {
    const keys = Object.keys(record).sort();
    if (keys.length !== 3 || keys[0] !== "id" || keys[1] !== "op" || keys[2] !== "v") {
      return refusedReply(id, "invalid-request", "cancel accepts exactly v, id and op");
    }
    cancelled.add(id);
    return null;
  }

  const keys = Object.keys(record).sort();
  if (keys.length !== 4 || keys[0] !== "id" || keys[1] !== "op" || keys[2] !== "request" || keys[3] !== "v") {
    return refusedReply(id, "invalid-request", "compile accepts exactly v, id, op and request");
  }
  if (cancelled.has(id)) {
    cancelled.delete(id);
    return null;
  }
  let result: CompileOutcome;
  try {
    result = await compile(record["request"]);
  } catch (error) {
    result = refusedResult("compiler_failed", error instanceof Error ? error.message : "compiler failed");
  }
  if (cancelled.has(id)) {
    cancelled.delete(id);
    return null;
  }
  return { v: 1, id, result };
}

export function resetWorkerForTests(): void {
  cancelled.clear();
}

declare const self: {
  addEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void;
  postMessage: (message: unknown) => void;
  window?: unknown;
} | undefined;

try {
  if (
    typeof self !== "undefined" &&
    typeof self.addEventListener === "function" &&
    typeof self.postMessage === "function" &&
    (self.window === undefined || self.window === null)
  ) {
    self.addEventListener("message", (event) => {
      void handleMessage(event.data).then((reply) => {
        if (reply !== null && typeof self !== "undefined") self.postMessage(reply);
      });
    });
  }
} catch {
  // Node import path: no worker global, exports only.
}
