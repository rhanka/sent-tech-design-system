/**
 * Conformance of round r13 — the P1 the r9 review left open
 * (`scratchpad/rev/focus-f1-r9-chatgpt.md`).
 *
 * WHAT WAS WRONG
 * The Node-entry record was bound to the snapshot by `snapshotDigest` alone, and
 * the snapshot never named the record back: `ds-contract-snapshot/v1` is frozen
 * at five keys plus its own digest. Two independently sealed records could
 * therefore declare the same `snapshotDigest` and both were admitted, so the
 * committed snapshot plus a replacement record passed the pair guard. h2a's
 * approved snapshot identity committed to no SSR implementation in particular.
 *
 * WHAT FIXES IT
 * `runtimeDigest` — §2.2's implementation import closure, and a field the frozen
 * v1 body already carries — keeps the sorted Node-entry `(path, digest)` set in
 * its preimage. `verifyImplementationClosure` recomputes it over the entries of
 * the record it was handed, so only the canonical set reproduces the snapshot's
 * value: a replacement record, an added entry, and no record at all each
 * recompute something else and are refused. Nothing is added to the snapshot
 * shape, so h2a's key rule is untouched.
 *
 * WHAT IS PROVEN HERE
 * (a) the committed snapshot plus a replacement record — independently sealed,
 *     declaring the same `snapshotDigest` — is refused;
 * (b) the clean pair is accepted and reproduces the snapshot's `runtimeDigest`;
 * (c) the frozen six-key shape still holds and the digest still recomputes
 *     offline from the record and the snapshot alone (`interface-h2a.test.ts`
 *     proves h2a's own key rule against this tree).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { digestOfBytes } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { dsModuleOf } from "../src/adapters/index.js";
import * as implementation from "../src/implementation.js";
import type { ClosureRoots, ClosureVerification } from "../src/implementation.js";
import { admitSsrNodeEntries, admitSsrNodeEntriesFor, ssrNodeEntriesDigestOf } from "../src/ssr-node-entries.js";
import { snapshotDigestOf } from "../src/snapshot.js";
import type { SsrNodeEntries } from "../src/types.js";
import { clone, nodeEntries, paths, snapshot } from "./helpers.js";

type Mutable = { [key: string]: unknown };

function realRoots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

/** The Node-only file the two records of the scenario disagree about. */
const SIGNALS = "node_modules/@preact/signals/dist/signals.mjs";

/** A file no resolution walk of this tree adds, with a well-formed digest. */
const FOREIGN = { path: "node_modules/preact/debug/src/index.mjs", digest: `sha256:${"c".repeat(64)}` };

/** The committed record's value, mutable, with a freshly computed `recordDigest`. */
function resealedRecord(mutate: (draft: Mutable) => void): SsrNodeEntries {
  const draft = clone(nodeEntries()) as unknown as Mutable;
  mutate(draft);
  draft.recordDigest = ssrNodeEntriesDigestOf(draft as unknown as SsrNodeEntries);
  return draft as unknown as SsrNodeEntries;
}

/** A replacement record: same snapshot, one Node-only approval gone. */
function withoutSignalsApproval(): SsrNodeEntries {
  return resealedRecord((draft) => {
    draft.files = (draft.files as Mutable[]).filter((file) => file.path !== SIGNALS);
  });
}

/** A replacement record that APPROVES MORE than the canonical set. */
function withForeignApproval(): SsrNodeEntries {
  return resealedRecord((draft) => {
    const files = draft.files as Mutable[];
    files.push({ ...FOREIGN });
    files.sort((left, right) => ((left.path as string) < (right.path as string) ? -1 : 1));
  });
}

function verificationOf(record: SsrNodeEntries | undefined, snapshotValue = snapshot().value): ClosureVerification {
  return implementation.verifyImplementationClosure(snapshotValue, {
    ...realRoots(),
    dsModule: dsModuleOf,
    ...(record === undefined ? {} : { nodeEntries: record }),
  });
}

function refusalsOf(verification: ClosureVerification): string[] {
  return verification.refusals.map((item) => `${item.code} ${item.path}`);
}

describe("P1 — the snapshot identity commits to the canonical Node-entry set (r13)", () => {
  it("refuses the committed snapshot plus an independently sealed replacement record", () => {
    const committed = snapshot().value;
    const replacement = withoutSignalsApproval();

    // The precondition the bypass needed: the record is well-formed on its own,
    // and it declares THIS snapshot. r12's pair guard admits it — which is
    // exactly why the pair guard alone was not an approval identity.
    expect(admitSsrNodeEntries(replacement as unknown as JsonValue)).toMatchObject({ ok: true, refusals: [] });
    expect(replacement.snapshotDigest).toBe(committed.snapshotDigest);
    expect(admitSsrNodeEntriesFor(replacement as unknown as JsonValue, committed.snapshotDigest)).toMatchObject({
      ok: true,
      refusals: [],
    });

    // …and the pair is refused, because the replacement does not reproduce the
    // `runtimeDigest` the snapshot pins.
    const verification = verificationOf(replacement);
    expect(verification.ok).toBe(false);
    expect(refusalsOf(verification)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH /runtimeDigest"]);
    expect(verification.runtimeDigest).not.toBe(committed.runtimeDigest);

    // The recomputation is the reason: the replacement set is a different
    // runtime, not an equal one that merely lacks a file.
    expect(implementation.runtimeDigestOf(implementation.runtimeClosure(realRoots()), replacement.files)).not.toBe(
      committed.runtimeDigest,
    );
  }, 120_000);

  it("refuses a replacement record that approves MORE than the canonical set", () => {
    const committed = snapshot().value;
    const replacement = withForeignApproval();
    expect(admitSsrNodeEntries(replacement as unknown as JsonValue)).toMatchObject({ ok: true, refusals: [] });

    const verification = verificationOf(replacement);
    expect(verification.ok).toBe(false);
    expect(refusalsOf(verification)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH /runtimeDigest"]);
    expect(verification.runtimeDigest).not.toBe(committed.runtimeDigest);
  }, 120_000);

  it("accepts the clean pair, and only it reproduces the snapshot's runtimeDigest", () => {
    const committed = snapshot().value;
    const verification = verificationOf(nodeEntries());

    expect(verification.ok).toBe(true);
    expect(verification.refusals).toEqual([]);
    expect(verification.runtimeDigest).toBe(committed.runtimeDigest);
    // The approved set is the record's set, and the record's set is the runtime.
    expect(verification.closures.get(implementation.SSR_NODE_CLOSURE_KEY)?.modules).toEqual(
      nodeEntries().files.map((file) => ({ path: file.path, digest: file.digest })),
    );
    for (const file of nodeEntries().files) {
      expect(file.digest).toBe(digestOfBytes(readFileSync(implementation.absoluteOfRecorded(file.path, realRoots()))));
    }
  }, 120_000);

  it("refuses a build that supplies no record: the empty set is not the snapshot's runtime", () => {
    const verification = verificationOf(undefined);
    expect(verification.ok).toBe(false);
    expect(refusalsOf(verification)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH /runtimeDigest"]);
    expect(verification.runtimeDigest).not.toBe(snapshot().value.runtimeDigest);
  }, 120_000);
});

describe("the frozen v1 snapshot shape is untouched by the r13 commitment", () => {
  it("keeps the five v1 keys plus its own snapshotDigest, and recomputes offline", () => {
    const committed = snapshot().value as unknown as { [key: string]: unknown };
    const { snapshotDigest: _sealed, ...body } = committed;
    expect(Object.keys(body).sort()).toEqual(["contracts", "format", "id", "runtimeDigest", "version"]);
    expect(Object.keys(body)).toHaveLength(5);
    expect(typeof body.runtimeDigest).toBe("string");
    expect(snapshotDigestOf(committed as unknown as { [key: string]: JsonValue })).toBe(String(_sealed));
  });

  it("recomputes runtimeDigest from the record and the closure, with no other input", () => {
    // The witness a third party can reproduce: the closure the tree yields, the
    // record's entries, and the §2.2 payload shape.
    const computed = implementation.runtimeDigestOf(implementation.runtimeClosure(realRoots()), nodeEntries().files);
    expect(computed).toBe(snapshot().value.runtimeDigest);
  }, 120_000);
});
