import type { ViewRef, DocumentRef, ProfileId } from "../index.js";
import type { EditOp } from "./index.js";
import { canonicalBytes, digestOfPreimage, sha256Hex, parseRef } from "../index.js";

export type Id = string;

export type Sha256 = string;

export type Base = {
  revision: number;
  projectDigest: Sha256;
  viewHeads: Readonly<Record<ViewRef, Sha256>>;
};

export type Batch<X extends { op: string } = never> = {
  schema: "ds:diagram-edit/1";
  opId: Id;
  documentId: DocumentRef;
  viewId: ViewRef;
  profile: ProfileId;
  extensions?: readonly Id[];
  base: Base;
  ops: readonly EditOp<X>[];
};

export type Acceptance = { proposalId: Id; candidateDigest: Sha256; reviewedBase: Sha256 };

export const digest = digestOfPreimage;
export const clone = <T>(input: T): T => JSON.parse(canonicalBytes(input));
export const limits = { operations: 16, bytes: 16384, depth: 32, expansion: 256 };
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
export function fields(input: unknown, keys: string) {
  const names = keys.split(" ");
  ensure(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).length === names.length &&
      names.every((k) => Object.hasOwn(input as object, k)),
    "Unexpected or missing fields: " + keys,
  );
}
export const sha = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function checkId(v: string) {
  ensure(typeof v === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(v), "Invalid operation ID");
}
export function counter(n: number) {
  ensure(Number.isSafeInteger(n) && n >= 0, "Invalid counter");
  return n;
}
export function checkBase(base: Base) {
  fields(base, "revision projectDigest viewHeads");
  counter(base.revision);
  ensure(
    sha(base.projectDigest) &&
      base.viewHeads &&
      !Array.isArray(base.viewHeads) &&
      Object.keys(base.viewHeads).length &&
      Object.entries(base.viewHeads).every(([id, v]) => parseRef("view", id, "").ok && sha(v)),
    "Invalid heads",
  );
}
export function checkBatch(b: Batch<{ op: string }>, extension?: string) {
  fields(
    b,
    "schema opId documentId viewId profile base ops" + (Object.hasOwn(b, "extensions") ? " extensions" : ""),
  );
  checkId(b.opId);
  checkBase(b.base);
  ensure(
    b.schema === "ds:diagram-edit/1" &&
      parseRef("document", b.documentId, "").ok &&
      parseRef("view", b.viewId, "").ok &&
      b.base.viewHeads[b.viewId] &&
      typeof b.profile === "string",
    "Invalid envelope",
  );
  ensure(
    !Object.hasOwn(b, "extensions") ||
      (extension && Array.isArray(b.extensions) && b.extensions.length === 1 && b.extensions[0] === extension),
    "extension-mismatch",
  );
  ensure(
    Array.isArray(b.ops) &&
      b.ops.length &&
      b.ops.length <= limits.operations &&
      b.ops.every((op) => typeof op?.op === "string"),
    "Invalid operations",
  );
  parseOriginal(canonicalBytes(b));
}
// JSON.parse validates syntax. Inspect the original tokens before using the
// result because JSON.parse alone silently keeps only the last duplicate.
export function parseOriginal(text: string): unknown {
  ensure(
    text.length <= limits.bytes && encodeURIComponent(text).replace(/%../g, ".").length <= limits.bytes,
    "Request too large",
  );
  const stack: Set<string>[] = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)) {
    if (token === "{" || token === "[") {
      stack.push(new Set());
      ensure(stack.length <= limits.depth, "Request too deep");
    } else if (token === "}" || token === "]") stack.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1)),
        keys = stack.at(-1);
      ensure(keys && !keys.has(key), "Duplicate JSON key");
      keys.add(key);
    }
  }
  const result = JSON.parse(text);
  canonicalBytes(result);
  return result;
}
export function requestDigest(method: string, originalText: string) {
  parseOriginal(originalText);
  return digest([method, sha256Hex(originalText)]);
}
export function sorted(ids: Iterable<string>) {
  return [...new Set(ids)].sort((a, b) => {
    const right = Array.from(b);
    for (const [i, c] of Array.from(a).entries()) {
      if (!right[i]) return 1;
      const diff = c.codePointAt(0)! - right[i]!.codePointAt(0)!;
      if (diff) return diff;
    }
    return a.length - b.length;
  });
}
