/**
 * Interface compatibility with h2a (r12).
 *
 * WHAT BROKE
 * h2a consumes `ds-contract-snapshot/v1` with a rule that leaves no room for a
 * local extension: `packages/focus/src/contract-snapshot/index.ts` strips
 * `snapshotDigest`, then requires EXACTLY five keys — `format`, `id`, `version`,
 * `runtimeDigest`, `contracts` — with `format === "ds-contract-snapshot/v1"`,
 * and answers `INVALID_SNAPSHOT` for anything else. r10 had added a sixth key,
 * `ssrNodeEntries`, under the same frozen format, so h2a refused every F1
 * snapshot: an interface break, not a local design detail.
 *
 * WHAT THIS FILE PROVES
 * (a) the committed snapshot carries exactly the five keys of the frozen format,
 *     plus its own `snapshotDigest`, and one version of the rule h2a runs accepts
 *     it field by field;
 * (b) that rule is READ from h2a's own source, read-only, so a drift in h2a
 *     (a sixth key allowed, a different format string) fails here instead of
 *     being discovered by a cross-check later;
 * (c) the Node-conditioned SSR entries live in a separate implementation record
 *     owned by this package, and are absent from the snapshot — which is what
 *     keeps (a) true.
 *
 * The h2a repository is never written: it is read from its working tree when the
 * board is checked out there, and otherwise through `git show` on the ref the
 * cross-check names (`origin/main`).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { admitSnapshot, snapshotDigestOf } from "../src/snapshot.js";
import { admitSsrNodeEntries, admitSsrNodeEntriesFor } from "../src/ssr-node-entries.js";
import { DIGEST_PATTERN, SEMVER_PATTERN, SNAPSHOT_ID_PATTERN } from "../src/types.js";
import type { JsonValue } from "../src/canonical.js";
import { generated, nodeEntries, snapshot } from "./helpers.js";

/** The h2a checkout the cross-check names. Read-only, and never a fixture copy. */
const H2A_REPO = "/home/antoinefa/src/h2a";
const H2A_FILE = "packages/focus/src/contract-snapshot/index.ts";
const H2A_REF = "origin/main";

/** The five keys h2a requires once `snapshotDigest` is stripped. */
const V1_KEYS = ["contracts", "format", "id", "runtimeDigest", "version"];
const V1_FORMAT = "ds-contract-snapshot/v1";
const NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{0,127}$/u;

/** h2a's source, from its working tree or from the ref, or `null` when absent. */
function h2aSource(): { text: string; from: string } | null {
  const file = join(H2A_REPO, H2A_FILE);
  if (existsSync(file)) return { text: readFileSync(file, "utf8"), from: file };
  try {
    const text = execFileSync("git", ["-C", H2A_REPO, "show", `${H2A_REF}:${H2A_FILE}`], {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
    return { text, from: `git -C ${H2A_REPO} show ${H2A_REF}:${H2A_FILE}` };
  } catch {
    return null;
  }
}

/**
 * One version of h2a's `verifyContractSnapshot`, restricted to what a snapshot
 * file has to satisfy on its own: strip `snapshotDigest`, exactly five keys, the
 * frozen format, the grammar of `id`, `version` and the two digests, contracts as
 * `(id, contractDigest, adapterDigest)` records in ascending id order, and the
 * digest recomputing over the five-key body.
 */
function h2aAccepts(value: { [key: string]: unknown }): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const { snapshotDigest, ...body } = value;
  if (Object.keys(body).length !== 5) reasons.push(`body has ${Object.keys(body).length} keys, h2a requires 5`);
  if (body.format !== V1_FORMAT) reasons.push(`format is ${String(body.format)}, h2a requires ${V1_FORMAT}`);
  if (typeof body.id !== "string" || !SNAPSHOT_ID_PATTERN.test(body.id) || body.id.length > 128) reasons.push("id");
  if (typeof body.version !== "string" || !SEMVER_PATTERN.test(body.version)) reasons.push("version");
  for (const field of ["snapshotDigest", "runtimeDigest"]) {
    const digest = field === "snapshotDigest" ? snapshotDigest : body.runtimeDigest;
    if (typeof digest !== "string" || !DIGEST_PATTERN.test(digest)) reasons.push(field);
  }
  if (!Array.isArray(body.contracts)) {
    reasons.push("contracts is not an array");
    return { ok: false, reasons };
  }
  const ids: string[] = [];
  for (const item of body.contracts as unknown[]) {
    const entry = item as { [key: string]: unknown };
    if (typeof entry.id !== "string" || !NAME_PATTERN.test(entry.id)) reasons.push(`contract id ${String(entry.id)}`);
    for (const field of ["contractDigest", "adapterDigest"]) {
      const digest = entry[field];
      if (typeof digest !== "string" || !DIGEST_PATTERN.test(digest)) reasons.push(`${String(entry.id)}/${field}`);
    }
    ids.push(String(entry.id));
  }
  if (ids.some((id, index) => index > 0 && id <= (ids[index - 1] as string))) reasons.push("contracts are not in ascending id order");
  if (snapshotDigestOf(value as unknown as { [key: string]: JsonValue }) !== snapshotDigest) reasons.push("snapshotDigest does not recompute");
  return { ok: reasons.length === 0, reasons };
}

describe("the frozen v1 snapshot stays exactly as h2a reads it (r12)", () => {
  it("carries the five v1 keys plus its own snapshotDigest, and nothing else", () => {
    const value = snapshot().value as unknown as { [key: string]: unknown };
    expect(Object.keys(value).sort()).toEqual([...V1_KEYS, "snapshotDigest"].sort());
    expect(value.format).toBe(V1_FORMAT);

    // The rule, literally: strip snapshotDigest, then count.
    const { snapshotDigest: _sealed, ...body } = value;
    expect(Object.keys(body).sort()).toEqual(V1_KEYS);
    expect(Object.keys(body)).toHaveLength(5);
  });

  it("is one snapshot h2a's verifyContractSnapshot accepts", () => {
    const value = snapshot().value as unknown as { [key: string]: unknown };
    const verdict = h2aAccepts(value);
    expect(verdict.reasons).toEqual([]);
    expect(verdict.ok).toBe(true);

    // Same answer from this package's own admission and digest, so the two
    // readings agree on the file rather than on a paraphrase of it.
    expect(admitSnapshot(value as unknown as JsonValue)).toMatchObject({ ok: true, refusals: [] });
    expect(snapshotDigestOf(value as unknown as { [key: string]: JsonValue })).toBe(value.snapshotDigest);
  });
});

describe("the h2a rule is read from h2a, not assumed (r12)", () => {
  const source = h2aSource();

  it.skipIf(source === null)("enforces the key count, the format and the digest this test reproduces", () => {
    const text = (source as { text: string; from: string }).text;

    // Every clause of the rule, verbatim in h2a's source: the strip, the count,
    // the five names, the format literal and the digest recomputation.
    expect(text).toMatch(/const \{ snapshotDigest, \.\.\.snapshot \} = record\(strictJson\(/u);
    expect(text).toMatch(/Object\.keys\(snapshot\)\.length !== 5/u);
    expect(text).toMatch(/const \{ id, version, contracts, runtimeDigest, format \} = snapshot;/u);
    expect(text).toMatch(/format !== 'ds-contract-snapshot\/v1'/u);
    expect(text).toMatch(/const digest = baseDigest\(snapshot\);/u);
    expect(text).toMatch(/refuse\('SNAPSHOT_DIGEST_MISMATCH'\)/u);
  });

  it.skipIf(source === null)("still reads the five key names this file pins", () => {
    const text = (source as { text: string; from: string }).text;
    const destructured = /const \{ ([^}]*) \} = snapshot;/u.exec(text);
    expect(destructured).not.toBeNull();
    expect((destructured as RegExpExecArray)[1]?.split(",").map((name) => name.trim()).sort()).toEqual(V1_KEYS);
  });
});

describe("the Node-conditioned SSR set is a separate implementation record (r12)", () => {
  it("is not a key of the snapshot", () => {
    const value = snapshot().value as unknown as { [key: string]: unknown };
    expect(Object.keys(value)).not.toContain("ssrNodeEntries");
    // Fail-closed consequence of the move: a snapshot that still carries the key
    // is refused, it is not silently ignored.
    const legacy = { ...value, ssrNodeEntries: { format: "focus-ssr-node-entries/v1", files: [] } };
    expect(admitSnapshot(legacy as unknown as JsonValue).refusals.map((item) => item.code)).toContain("SNAPSHOT_UNKNOWN_FIELD");
  });

  it("is a record of its own format, bound to one snapshot and sealed by its own digest", () => {
    const record = nodeEntries();
    expect(record.format).toBe("focus-ssr-node-entries/v1");
    expect(record.files.length).toBeGreaterThan(0);
    expect(record.recordDigest).toMatch(DIGEST_PATTERN);

    // The file on disk is the file the tests read: admitted alone, then admitted
    // as the record OF the committed snapshot.
    const value = generated("ssr-node-entries.v1.json");
    expect(admitSsrNodeEntries(value)).toMatchObject({ ok: true, refusals: [] });
    const bound = admitSsrNodeEntriesFor(value, snapshot().value.snapshotDigest);
    expect(bound).toMatchObject({ ok: true, refusals: [] });
    expect(bound.record).toEqual(record);
  });
});
