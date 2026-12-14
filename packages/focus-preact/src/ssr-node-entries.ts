/**
 * The implementation record of the Node-conditioned SSR module set (r12).
 *
 * WHY IT IS NOT A SNAPSHOT FIELD
 * `ds-contract-snapshot/v1` is an interface with h2a, and h2a reads it strictly:
 * `verifyContractSnapshot` strips `snapshotDigest` and requires EXACTLY five keys
 * (`format`, `id`, `version`, `runtimeDigest`, `contracts`) with
 * `format === "ds-contract-snapshot/v1"`. r10 had recorded the Node entries as a
 * sixth key of the same format, which made every F1 snapshot `INVALID_SNAPSHOT`
 * for h2a. The set therefore lives here, in a record this package owns and
 * generates, and the frozen snapshot stays exactly what the contract says it is.
 *
 * WHAT THE RECORD IS
 * The difference between the two resolution walks of the SSR dependency closure:
 * the files a NODE resolution adds to the browser-conditioned closure the
 * snapshot already pins — `hooks.mjs` where the browser closure has
 * `hooks.module.js`, and the same for `@preact/signals`. The browser walk alone
 * left those bytes reaching the server bundle with a digest computed at load time
 * and compared with nothing. r13 closes that at the identity level: the sorted
 * set is part of `runtimeDigest`'s preimage, so the snapshot itself commits to
 * the SSR implementation and this file is the readable form of that commitment.
 *
 * THE TRUST ANCHOR, STATED
 * Three bindings hold this file, and none is a signature:
 *  - `snapshotDigest` names the ONE snapshot the record belongs to. Admission
 *    (`admitSsrNodeEntriesFor`) refuses a record whose declared digest is not the
 *    digest of the snapshot in use, so a snapshot and a record are only usable as
 *    a PAIR.
 *  - The snapshot's own `runtimeDigest` commits to the sorted `(path, digest)`
 *    set of `files` (r13). `snapshotDigest` alone bound the pair in one
 *    direction: any number of independently sealed records could declare the
 *    same digest, and the committed snapshot plus a replacement record passed
 *    every guard, so an approved snapshot identity committed to no SSR
 *    implementation in particular. With the set inside the preimage of
 *    `runtimeDigest`, the verification recomputes the digest over the entries it
 *    was handed and only the canonical set reproduces the snapshot's value: a
 *    replacement record is `IMPLEMENTATION_DIGEST_MISMATCH /runtimeDigest`, and
 *    a caller who supplies no record commits to the empty set and is refused the
 *    same way. The frozen six-key snapshot shape is untouched — the commitment
 *    rides on a field v1 already has.
 *  - `recordDigest` is SHA-256 over RFC 8785 canonical UTF-8 JSON of the record
 *    minus itself, so an edited entry, an added file or an extra key is refused
 *    unless it is resealed.
 * What this record does NOT provide is provenance. It has exactly the trust level
 * of `generated/snapshot.v1.json` and no more: both are files in the repository,
 * both carry a self-declared digest anyone can recompute, and an actor able to
 * write `generated/` can author either. The record adds no authority — it moves
 * a set that used to have NO declared identity into a named, closed,
 * digest-sealed artifact admitted at the same place and by the same rules as the
 * snapshot. What a caller can substitute through `BuildOptions` is therefore the
 * snapshot, and — only together with it, and only in the one pairing the digests
 * agree on — this record: an alternate record alone is refused, a record that
 * declares another snapshot is refused, and a record that recomputes another
 * `runtimeDigest` is refused.
 *
 * WHY ADMISSION NEVER TOUCHES THE FILESYSTEM
 * Whether the installed bytes still match `files[]` is the loader's question
 * (`render/ds.ts` compares the walked instance with the approved set before a
 * bundle exists). Admission answers only "is this the record this package
 * generated, for this snapshot".
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DECODER_LIMITS, digestOf, copyWithout, parseStrictJson } from "./canonical.js";
import type { JsonValue } from "./canonical.js";
import { formatRefusal } from "./codes.js";
import type { Refusal } from "./codes.js";
import type { FocusPaths } from "./root.js";
import { closedRecord } from "./snapshot.js";
import type { SsrNodeEntries } from "./types.js";
import { DIGEST_PATTERN, SSR_NODE_ENTRIES_FORMAT } from "./types.js";

/** The committed file, relative to `generated/`. */
export const SSR_NODE_ENTRIES_FILE = "ssr-node-entries.v1.json";

const RECORD_KEYS = ["format", "snapshotDigest", "files", "recordDigest"] as const;
const FILE_KEYS = ["digest", "path"] as const;

export interface SsrNodeEntriesAdmission {
  ok: boolean;
  refusals: Refusal[];
  /** Present only when the record was admitted. */
  record?: SsrNodeEntries;
}

function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: unknown, key: string): string {
  if (!isRecord(value)) return "";
  const field = value[key];
  return typeof field === "string" ? field : "";
}

/** Recompute the record digest. Exported: the generator and the tests use it. */
export function ssrNodeEntriesDigestOf(record: SsrNodeEntries | { [key: string]: JsonValue }): string {
  return digestOf(copyWithout(record as unknown as { [key: string]: JsonValue }, "recordDigest"));
}

/**
 * Admit the record on its own: closed schema at both levels, the format this
 * package writes, entries in recorded-path order, and the digest recomputing.
 */
export function admitSsrNodeEntries(value: JsonValue): SsrNodeEntriesAdmission {
  if (!isRecord(value)) {
    return {
      ok: false,
      refusals: [{ code: "SNAPSHOT_FORMAT", path: "", detail: "the Node-entry record must be an object" }],
    };
  }
  const refusals: Refusal[] = [];
  closedRecord(value, RECORD_KEYS, RECORD_KEYS, "", refusals);
  if (value.format !== SSR_NODE_ENTRIES_FORMAT) {
    refusals.push({ code: "SNAPSHOT_FORMAT", path: "/format", detail: `format must be ${SSR_NODE_ENTRIES_FORMAT}` });
  }
  if (typeof value.snapshotDigest !== "string" || !DIGEST_PATTERN.test(value.snapshotDigest)) {
    refusals.push({ code: "SNAPSHOT_FORMAT", path: "/snapshotDigest", detail: "invalid digest" });
  }
  if (typeof value.recordDigest !== "string" || !DIGEST_PATTERN.test(value.recordDigest)) {
    refusals.push({ code: "SNAPSHOT_FORMAT", path: "/recordDigest", detail: "invalid digest" });
  }

  const files = Array.isArray(value.files) ? (value.files as unknown[]) : null;
  if (files === null || files.length === 0) {
    refusals.push({ code: "SNAPSHOT_FORMAT", path: "/files", detail: "files must be a non-empty array" });
  } else {
    for (const [index, file] of files.entries()) {
      if (!isRecord(file)) {
        refusals.push({ code: "SCHEMA_INVALID", path: `/files/${index}`, detail: "an entry must be an object" });
        continue;
      }
      // Closed, like every record of the snapshot: an entry is exactly a
      // `(path, digest)` pair, so a key nobody defines has a name to refuse.
      closedRecord(file, FILE_KEYS, FILE_KEYS, `/files/${index}`, refusals);
      if (typeof file.path !== "string" || file.path === "") {
        refusals.push({ code: "SCHEMA_INVALID", path: `/files/${index}/path`, detail: "path must be a non-empty string" });
      }
      if (typeof file.digest !== "string" || !DIGEST_PATTERN.test(file.digest)) {
        refusals.push({ code: "SCHEMA_INVALID", path: `/files/${index}/digest`, detail: "invalid digest" });
      }
    }
    // One canonical order, so two records of one set are the same bytes.
    const entries = files.map((file) => stringField(file, "path"));
    for (const [index, path] of entries.entries()) {
      if (index === 0) continue;
      const previous = entries[index - 1] as string;
      if (path === previous) refusals.push({ code: "SNAPSHOT_DUPLICATE", path: "/files", detail: `duplicate entry ${path}` });
      else if (path < previous) refusals.push({ code: "SNAPSHOT_ARRAY_ORDER", path: "/files", detail: "entries must be sorted by path" });
    }
  }

  // The digest last: it runs on a record whose structure is known, and a
  // canonicalisation refusal (a lone surrogate) becomes a refusal, never a throw.
  if (refusals.length === 0) {
    try {
      const actual = ssrNodeEntriesDigestOf(value);
      if (actual !== value.recordDigest) {
        refusals.push({ code: "SNAPSHOT_DIGEST_MISMATCH", path: "/recordDigest", detail: `recomputed ${actual}` });
      }
    } catch (error) {
      refusals.push({ code: "SNAPSHOT_DIGEST_MISMATCH", path: "/recordDigest", detail: String((error as Error).message) });
    }
  }

  if (refusals.length > 0) return { ok: false, refusals };
  return { ok: true, refusals, record: value as unknown as SsrNodeEntries };
}

/**
 * Admit the record AS THE RECORD OF one snapshot: the binding is part of
 * admission, not a later convention.
 *
 * WHY THIS IS A REFUSAL AND NOT A WARNING
 * A record that declares another `snapshotDigest` belongs to another approval,
 * and using it with this one would be exactly the substitution this pairing
 * exists to close.
 *
 * WHY THIS IS NOT THE WHOLE BINDING (r13)
 * `snapshotDigest` names the snapshot a record *claims*; it cannot make the
 * snapshot name the record back, because the v1 key set is frozen. The
 * commitment in the other direction is `runtimeDigest`, which covers the sorted
 * entry set: `verifyImplementationClosure` recomputes it over the `files` of the
 * record it was handed and refuses a record that does not reproduce the
 * snapshot's value. This function answers the first half of the pairing; that
 * recomputation answers the half a self-declared field cannot.
 */
export function admitSsrNodeEntriesFor(value: JsonValue, snapshotDigest: string): SsrNodeEntriesAdmission {
  const admission = admitSsrNodeEntries(value);
  if (!admission.ok || admission.record === undefined) return admission;
  if (admission.record.snapshotDigest !== snapshotDigest) {
    return {
      ok: false,
      refusals: [
        {
          code: "SNAPSHOT_REF_MISMATCH",
          path: "/snapshotDigest",
          detail: `the record belongs to snapshot ${admission.record.snapshotDigest}, not ${snapshotDigest}`,
        },
      ],
    };
  }
  return admission;
}

/** Read the committed record and admit it. The pairing to a snapshot is the caller's. */
export function readSsrNodeEntries(paths: FocusPaths): SsrNodeEntries {
  const bytes = readFileSync(join(paths.generatedDir, SSR_NODE_ENTRIES_FILE));
  const value = parseStrictJson(bytes, { maxBytes: DECODER_LIMITS.snapshotBytes }) as unknown as JsonValue;
  const admission = admitSsrNodeEntries(value);
  if (!admission.ok || admission.record === undefined) {
    throw new Error(
      `generated Node-entry record is not admissible: ${admission.refusals.map(formatRefusal).join("; ")}`,
    );
  }
  return admission.record;
}
