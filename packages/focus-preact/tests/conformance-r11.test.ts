/**
 * Conformance of rounds r11–r12 — the two findings of the r7 ChatGPT review
 * (`scratchpad/rev/focus-f1-r7-chatgpt.md`), re-proven on the separate
 * implementation record r12 introduced.
 *
 * WHY THE RECORD MOVED (r12)
 * The h2a cross-check found an interface break: `ds-contract-snapshot/v1` is
 * frozen exactly as h2a reads it — `verifyContractSnapshot` strips
 * `snapshotDigest` and requires exactly five keys — so the Node-conditioned SSR
 * entries could not stay a sixth key. They now live in
 * `generated/ssr-node-entries.v1.json` (`focus-ssr-node-entries/v1`), a record
 * owned by this package, bound to one `snapshotDigest` and sealed by its own
 * `recordDigest`. Every guarantee r10/r11 added is re-stated against that file.
 *
 * P1 — THE SSR MEMO OUTLIVED THE APPROVAL IT WAS KEYED ON
 * `verifiedClosureDigest()` hashed the runtime digest and every adapter digest,
 * and stopped there: the Node-conditioned entries were not part of the identity.
 * Two approvals could therefore agree on `runtimeDigest` and on every
 * `adapterDigest` while disagreeing on the `signals.mjs` approval, produce the
 * same memo key, and the second load was answered by the first one's bundle —
 * returned BEFORE the approval check at the end of `loadDs` could run. The
 * identity now commits to the record (`recordDigest`) and to its entries, and
 * `loadDs` re-walks and re-approves the current SSR source closure before the
 * memo is consulted.
 *
 * P2 — THE NODE-ENTRY FILES WERE AN OPEN RECORD
 * An entry was checked for `path` and `digest` and nothing else, so a key the
 * record does not define rode along on a resealed snapshot. The record is now a
 * closed schema at both levels, and any edit that is not resealed is refused by
 * its own `recordDigest`.
 *
 * P3 — THE RECORD IS BOUND TO ONE SNAPSHOT
 * It declares the `snapshotDigest` it belongs to. A snapshot and a record are
 * only usable as a pair: the mismatched pair is refused, and `BuildOptions`
 * accepts an alternate record only together with the alternate snapshot it was
 * generated for.
 */

import { describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots, ClosureVerification } from "../src/implementation.js";
import * as dsApi from "../src/render/ds.js";
import { buildStandalone } from "../src/artifact/standalone.js";
import { admitSsrNodeEntries, admitSsrNodeEntriesFor, ssrNodeEntriesDigestOf } from "../src/ssr-node-entries.js";
import { digestOfBytes } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { readFileSync } from "node:fs";
import type { SsrNodeEntries } from "../src/types.js";
import { clone, fixture, inventory, nodeEntries, paths, snapshot } from "./helpers.js";

type Mutable = { [key: string]: unknown };

function record(value: unknown): Mutable {
  return value as Mutable;
}

function realRoots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

/** The Node-only file the two approvals of the P1 scenario disagree about. */
const SIGNALS = "node_modules/@preact/signals/dist/signals.mjs";
const HOOKS = "node_modules/preact/hooks/dist/hooks.mjs";

/** The committed record's value, mutable, with a freshly computed `recordDigest`. */
function resealedRecord(mutate: (draft: Mutable) => void): SsrNodeEntries {
  const draft = clone(nodeEntries()) as unknown as Mutable;
  mutate(draft);
  draft.recordDigest = ssrNodeEntriesDigestOf(draft as unknown as SsrNodeEntries);
  return draft as unknown as SsrNodeEntries;
}

/** Record B of the P1 scenario: the same snapshot, one Node-only approval gone. */
function withoutSignalsApproval(): SsrNodeEntries {
  return resealedRecord((draft) => {
    draft.files = (draft.files as Mutable[]).filter((file) => file.path !== SIGNALS);
  });
}

/** A record that declares another snapshot than the committed one. */
function forAnotherSnapshot(): SsrNodeEntries {
  return resealedRecord((draft) => {
    draft.snapshotDigest = `sha256:${"0".repeat(64)}`;
  });
}

function verificationOf(value: SsrNodeEntries, snapshotValue = snapshot().value): ClosureVerification {
  return implementation.verifyImplementationClosure(snapshotValue, { ...realRoots(), dsModule: dsModuleOf, nodeEntries: value });
}

/** What the exporter hands the renderer: the identity and both approved sets. */
function approvalOf(value: SsrNodeEntries): { verifiedDigest: string; closures: ReadonlyMap<string, Closure> } {
  const verification = verificationOf(value);
  expect(verification.ok).toBe(true);
  return { verifiedDigest: implementation.verifiedClosureDigest(verification), closures: verification.closures };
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

describe("P1 — the SSR identity commits to the Node-entry record it authorizes from (r11)", () => {
  it("hashes the record and its entries into the verified closure digest", () => {
    const admitted = verificationOf(nodeEntries());
    const narrowed = verificationOf(withoutSignalsApproval());

    // The precondition the bypass needed: the same browser-conditioned digests,
    // and the same snapshot — only the Node-entry record differs.
    expect(narrowed.runtimeDigest).toBe(admitted.runtimeDigest);
    expect(narrowed.adapters).toEqual(admitted.adapters);
    expect(narrowed.nodeEntries?.snapshotDigest).toBe(admitted.nodeEntries?.snapshotDigest);
    expect(narrowed.closures.get(implementation.SSR_NODE_CLOSURE_KEY)?.modules.map((module) => module.path)).not.toContain(
      SIGNALS,
    );

    // …and yet a different verified build: the record's own digest and the set it
    // approves are both part of what the memo key is computed from.
    expect(implementation.verifiedClosureDigest(narrowed)).not.toBe(implementation.verifiedClosureDigest(admitted));
  }, 120_000);

  it("refuses a memo hit whose record no longer approves a module the SSR source closure executes", async () => {
    const admittedSnapshot = snapshot().value;
    const narrowedRecord = withoutSignalsApproval();
    // A record admission accepts: its own digest was recomputed, and it still
    // belongs to the same snapshot.
    expect(admitSsrNodeEntriesFor(narrowedRecord as unknown as JsonValue, admittedSnapshot.snapshotDigest)).toMatchObject({
      ok: true,
      refusals: [],
    });

    const admitted = approvalOf(nodeEntries());
    const narrowed = approvalOf(narrowedRecord);

    // Warm the memo with record A, and prove it is warm: the second load of the
    // same identity is answered without running esbuild.
    const first = await dsApi.loadDs(paths(), admitted);
    expect(first.bundleBytes).toBeGreaterThan(0);
    const reused = await dsApi.loadDs(paths(), admitted);
    expect(reused.built).toBe(false);
    expect(reused.key).toBe(first.key);

    // Record B reaches the same source bytes; the record simply no longer
    // approves one of the files they execute.
    const refused = await refusalOf(dsApi.loadDs(paths(), narrowed));
    expect(refused.code).toBe("IMPLEMENTATION_CLOSURE_INCOMPLETE");
    expect(refused.path).toBe(`/${SIGNALS}`);
    expect(refused.message).toContain("neither the verified closure nor the snapshot's Node entries");
  }, 240_000);
});

describe("P2 — the Node-entry record is a closed schema (r11/r12)", () => {
  it("refuses an entry that carries a field the record does not define", () => {
    const value = resealedRecord((draft) => {
      const files = draft.files as Mutable[];
      files[0] = { ...files[0], unexpected: true };
    });

    const admission = admitSsrNodeEntries(value as unknown as JsonValue);
    expect(admission.ok).toBe(false);
    expect(admission.refusals.map((item) => item.code)).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);
    expect(admission.refusals.map((item) => item.path)).toEqual(["/files/0/unexpected"]);
  });

  it("refuses a field the record itself does not define", () => {
    const value = resealedRecord((draft) => {
      draft.author = "someone";
    });

    const admission = admitSsrNodeEntries(value as unknown as JsonValue);
    expect(admission.ok).toBe(false);
    expect(admission.refusals.map((item) => item.code)).toEqual(["SNAPSHOT_UNKNOWN_FIELD"]);
    expect(admission.refusals.map((item) => item.path)).toEqual(["/author"]);
  });

  it("refuses an edit that was not resealed, and admits the same bytes resealed", () => {
    // Tampering is refused by the record's own digest: the guarantee that the
    // file a caller hands over is the file this package generated.
    const tampered = clone(nodeEntries()) as unknown as Mutable;
    (tampered.files as Mutable[])[0] = { ...(tampered.files as Mutable[])[0], digest: `sha256:${"a".repeat(64)}` };
    const refused = admitSsrNodeEntries(tampered as unknown as JsonValue);
    expect(refused.ok).toBe(false);
    expect(refused.refusals.map((item) => item.code)).toEqual(["SNAPSHOT_DIGEST_MISMATCH"]);
    expect(refused.refusals.map((item) => item.path)).toEqual(["/recordDigest"]);

    // The reseal itself is not the reason for a refusal: an unchanged record
    // admits, so the edited digest is what the gate refuses.
    expect(admitSsrNodeEntries(resealedRecord(() => undefined) as unknown as JsonValue).ok).toBe(true);
  });

  it("records the bytes of every file it names, as they are installed", () => {
    for (const file of nodeEntries().files) {
      expect(file.digest).toBe(digestOfBytes(readFileSync(implementation.absoluteOfRecorded(file.path, realRoots()))));
    }
  });
});

describe("P3 — a tampered hooks.mjs is refused, whatever the record says (r11)", () => {
  it("refuses a record whose approval no longer describes the installed bytes", async () => {
    // The record approves different bytes for `hooks.mjs`: admission accepts it
    // (it is a well-formed record of this snapshot), and the LOAD still refuses,
    // because it compares the approval with the file it is about to execute.
    const tampered = resealedRecord((draft) => {
      const files = draft.files as Mutable[];
      const index = files.findIndex((file) => file.path === HOOKS);
      files[index] = { ...files[index], digest: `sha256:${"b".repeat(64)}` };
    });
    const verification = verificationOf(tampered);
    expect(verification.ok).toBe(true);

    const refused = await refusalOf(dsApi.loadDs(paths(), approvalOf(tampered)));
    expect(refused.code).toBe("IMPLEMENTATION_DIGEST_MISMATCH");
    expect(refused.path).toBe(`/${HOOKS}`);
  }, 180_000);
});

describe("P4 — the record is bound to one snapshot (r12)", () => {
  it("refuses the mismatched pair: a record that declares another snapshotDigest", () => {
    const foreign = forAnotherSnapshot();
    // Well-formed on its own: the record's own digest recomputes.
    expect(admitSsrNodeEntries(foreign as unknown as JsonValue)).toMatchObject({ ok: true, refusals: [] });

    const verification = verificationOf(foreign);
    expect(verification.ok).toBe(false);
    expect(verification.refusals.map((item) => item.code)).toEqual(["SNAPSHOT_REF_MISMATCH"]);
    expect(verification.refusals.map((item) => item.path)).toEqual(["/snapshotDigest"]);
    // Nothing is approved through a pair admission refused.
    expect(verification.closures.get(implementation.SSR_NODE_CLOSURE_KEY)?.modules).toEqual([]);
  });

  it("refuses a mismatched pair through BuildOptions, before anything is rendered", async () => {
    const options = { paths: paths(), assets: inventory() };
    const refused = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
      ...options,
      snapshot: snapshot().value,
      nodeEntries: forAnotherSnapshot(),
    }).catch((error: Error) => error);
    expect(refused).toBeInstanceOf(Error);
    expect((refused as Error).message).toContain("SNAPSHOT_REF_MISMATCH");
  }, 60_000);

  it("refuses an alternate record without the snapshot it belongs to", async () => {
    const refused = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
      paths: paths(),
      assets: inventory(),
      nodeEntries: nodeEntries(),
    }).catch((error: Error) => error);
    expect(refused).toBeInstanceOf(Error);
    expect((refused as Error).message).toContain("BuildOptions.nodeEntries");
  }, 60_000);
});
