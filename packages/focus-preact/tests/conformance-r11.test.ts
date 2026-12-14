/**
 * Conformance of round r11 — the two findings of the r7 ChatGPT review
 * (`scratchpad/rev/focus-f1-r7-chatgpt.md`).
 *
 * P1 — THE SSR MEMO OUTLIVED THE APPROVAL IT WAS KEYED ON
 * `verifiedClosureDigest()` hashed the runtime digest and every adapter digest,
 * and stopped there: the Node-conditioned entries the snapshot records
 * (`ssrNodeEntries`, added in r10) were not part of the identity. Two snapshots
 * could therefore agree on `runtimeDigest` and on every `adapterDigest` while
 * disagreeing on the `signals.mjs` approval, produce the same memo key, and the
 * second load was answered by the first one's bundle — returned BEFORE the
 * approval check at the end of `loadDs` could run. The guarantee r10 added was
 * reachable, and bypassable through the supported alternate snapshot input.
 *
 * P2 — THE NODE-ENTRY FILES WERE AN OPEN RECORD
 * `admitSsrNodeEntries` checked `path` and `digest` and nothing else, so a key
 * the record does not define rode along on a resealed snapshot and admission had
 * no name for it. Every other record of the snapshot is closed.
 */

import { describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import type { JsonValue } from "../src/canonical.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots, ClosureVerification } from "../src/implementation.js";
import * as dsApi from "../src/render/ds.js";
import { admitSnapshot, snapshotDigestOf } from "../src/snapshot.js";
import type { ContractSnapshot } from "../src/types.js";
import { clone, paths, snapshot } from "./helpers.js";

type Mutable = { [key: string]: unknown };

function record(value: unknown): Mutable {
  return value as Mutable;
}

function realRoots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

/** The Node-only file the two snapshots of the P1 scenario disagree about. */
const SIGNALS = "node_modules/@preact/signals/dist/signals.mjs";

function verificationOf(value: ContractSnapshot): ClosureVerification {
  const verification = implementation.verifyImplementationClosure(value, { ...realRoots(), dsModule: dsModuleOf });
  expect(verification.ok).toBe(true);
  return verification;
}

/** What the exporter hands the renderer: the identity and both approved sets. */
function approvalOf(value: ContractSnapshot): { verifiedDigest: string; closures: ReadonlyMap<string, Closure> } {
  const verification = verificationOf(value);
  return { verifiedDigest: implementation.verifiedClosureDigest(verification), closures: verification.closures };
}

/** The admitted snapshot with one mutation, resealed so admission accepts it. */
function resealed(mutate: (value: Mutable) => void): ContractSnapshot {
  const value = clone(snapshot().value) as unknown as Mutable;
  mutate(value);
  value.snapshotDigest = snapshotDigestOf(value as unknown as ContractSnapshot);
  return value as unknown as ContractSnapshot;
}

/**
 * Snapshot B of the P1 scenario: identical to the committed snapshot, except
 * that the `signals.mjs` approval is gone. `runtimeDigest` and every
 * `adapterDigest` are untouched — they describe the browser-conditioned closures,
 * which never name that file — so this is a snapshot admission accepts.
 */
function withoutSignalsApproval(): ContractSnapshot {
  return resealed((value) => {
    const entries = record(value.ssrNodeEntries);
    const files = (entries.files as Mutable[]).filter((file) => file.path !== SIGNALS);
    entries.files = files;
  });
}

/** The refusal a load answered with, or a failure when it was not refused. */
async function refusalOf(run: Promise<unknown>): Promise<{ code?: string; path?: string; message: string }> {
  try {
    await run;
  } catch (error) {
    return error as { code?: string; path?: string; message: string };
  }
  throw new Error("the SSR load was not refused");
}

describe("P1 — the SSR identity commits to the Node-entry set the renderer authorizes from (r11)", () => {
  it("hashes the Node entries into the verified closure digest", () => {
    const admitted = verificationOf(snapshot().value);
    const narrowed = verificationOf(withoutSignalsApproval());

    // The precondition the bypass needed: the same browser-conditioned digests.
    expect(narrowed.runtimeDigest).toBe(admitted.runtimeDigest);
    expect(narrowed.adapters).toEqual(admitted.adapters);
    expect(narrowed.closures.get(implementation.SSR_NODE_CLOSURE_KEY)?.modules.map((module) => module.path)).not.toContain(
      SIGNALS,
    );

    // …and yet a different verified build: the approved set is part of what the
    // memo key is computed from.
    expect(implementation.verifiedClosureDigest(narrowed)).not.toBe(implementation.verifiedClosureDigest(admitted));
  }, 120_000);

  it("refuses a memo hit whose snapshot no longer approves a module the SSR source closure executes", async () => {
    const admittedSnapshot = snapshot().value;
    const narrowedSnapshot = withoutSignalsApproval();
    // A snapshot admission accepts: only a Node-only approval was dropped.
    expect(admitSnapshot(narrowedSnapshot as unknown as JsonValue)).toMatchObject({ ok: true, refusals: [] });

    const admitted = approvalOf(admittedSnapshot);
    const narrowed = approvalOf(narrowedSnapshot);

    // Warm the memo with snapshot A, and prove it is warm: the second load of the
    // same identity is answered without running esbuild.
    const first = await dsApi.loadDs(paths(), admitted);
    expect(first.bundleBytes).toBeGreaterThan(0);
    const reused = await dsApi.loadDs(paths(), admitted);
    expect(reused.built).toBe(false);
    expect(reused.key).toBe(first.key);

    // Snapshot B reaches the same source bytes; the snapshot simply no longer
    // approves one of the files they execute.
    const refused = await refusalOf(dsApi.loadDs(paths(), narrowed));
    expect(refused.code).toBe("IMPLEMENTATION_CLOSURE_INCOMPLETE");
    expect(refused.path).toBe(`/${SIGNALS}`);
    expect(refused.message).toContain("neither the verified closure nor the snapshot's Node entries");
  }, 240_000);
});

describe("P2 — a Node-entry file record is closed (r11)", () => {
  it("refuses an entry that carries a field the record does not define", () => {
    const value = resealed((draft) => {
      const entries = record(draft.ssrNodeEntries);
      const files = entries.files as Mutable[];
      files[0] = { ...files[0], unexpected: true };
    });

    const admission = admitSnapshot(value as unknown as JsonValue);
    expect(admission.ok).toBe(false);
    expect(admission.refusals.map((item) => item.code)).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);
    expect(admission.refusals.map((item) => item.path)).toEqual(["/ssrNodeEntries/files/0/unexpected"]);
  });

  it("still admits the same entries when the digest is the only thing that changed", () => {
    // The reseal itself is not the reason for the refusal above: a snapshot whose
    // entries are unchanged admits, so the extra field is what the gate refuses.
    const value = resealed(() => undefined);
    expect(admitSnapshot(value as unknown as JsonValue).ok).toBe(true);
  });
});
