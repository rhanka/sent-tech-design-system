import { createHash } from "node:crypto";

/**
 * Deterministic occurrence and item identity helpers per design §3.1.
 *
 * - Rule 1: One expanded occurrence id per physical instance, derived deterministically
 *   from [documentId, path] when using the crosswalk digest formula.
 * - Rule 4: The converter accepts an explicit crosswalk input; it does not invent
 *   ontology ids when a crosswalk supplies them.
 * - Rule 5: In model-only mode (no ontology bound), deterministic opaque ids are derived
 *   from the source tree path and marked `provisional`.
 * - Rule 6: Bulk/anonymous instances derive refs from [parentPath, line, geometryIndex]
 *   and are flagged `anonymous`.
 */

export interface CrosswalkEntry {
  occ: string;
  item: string;
  label?: string;
  anonymous?: boolean;
}

export interface IdCrosswalk {
  documentId?: string;
  /** Map keyed by canonical JSON path or "/" joined path. */
  byPath?: Readonly<Record<string, CrosswalkEntry>>;
  /** Optional item id mapping keyed by source definition / link / mesh key. */
  itemByKey?: Readonly<Record<string, string>>;
  /** Optional human-readable label overrides keyed by source path or definition key. */
  labelByKey?: Readonly<Record<string, string>>;
}

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sha256Short(parts: readonly unknown[], length = 16): string {
  const canonical = JSON.stringify(parts);
  return sha256Hex(canonical).slice(0, length);
}

/** Canonical path key used for crosswalk lookup and duplicate checks. */
export function pathKey(path: readonly string[]): string {
  return path.join("/");
}

/**
 * Derive an expanded occurrence id from the document id and full structural path.
 * Uses length-unambiguous JSON serialization before hashing so ["a/b","c"] != ["a","b/c"].
 */
export function deriveOccurrenceId(documentId: string, path: readonly string[]): string {
  return `o-${sha256Short([documentId, path], 16)}`;
}

/** Derive an anonymous occurrence id for bulk geometry (§3.1 rule 6). */
export function deriveAnonymousOccurrenceId(
  documentId: string,
  parentPath: readonly string[],
  line: string,
  geometryIndex: number,
): string {
  return `o-${sha256Short([documentId, parentPath, line, geometryIndex], 16)}`;
}

/** Derive a provisional item id from a source definition key (§3.1 rule 5). */
export function deriveItemId(documentId: string, definitionKey: string): string {
  return `i-${sha256Short([documentId, definitionKey], 16)}`;
}

export interface ResolvedIdentity {
  occ: string;
  item: string;
  label: string;
  provisional?: true;
  anonymous?: true;
}

export function resolveOccurrenceIdentity(
  documentId: string,
  path: readonly string[],
  definitionKey: string,
  proposedLabel: string,
  crosswalk?: IdCrosswalk,
): ResolvedIdentity {
  const key = pathKey(path);
  const direct = crosswalk?.byPath?.[key];
  const fallbackLabel =
    crosswalk?.labelByKey?.[key] ??
    crosswalk?.labelByKey?.[definitionKey] ??
    (proposedLabel.trim().length > 0 ? proposedLabel.trim() : definitionKey || key || "part");

  if (direct) {
    const resolved: ResolvedIdentity = {
      occ: direct.occ,
      item: direct.item,
      label: direct.label?.trim() || fallbackLabel,
    };
    if (direct.anonymous) resolved.anonymous = true;
    return resolved;
  }

  const mappedItem = crosswalk?.itemByKey?.[definitionKey];
  const resolved: ResolvedIdentity = {
    occ: deriveOccurrenceId(crosswalk?.documentId ?? documentId, path),
    item: mappedItem ?? deriveItemId(crosswalk?.documentId ?? documentId, definitionKey),
    label: fallbackLabel,
    provisional: true,
  };
  return resolved;
}
