/**
 * Shared test rig: paths, fixtures and the admitted snapshot.
 *
 * Everything is read from the package itself, never from the repository cwd, so
 * the suite behaves the same under `vitest` from the package and from a CI job
 * that only has the workspace.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { admitSnapshot, createSnapshotHandle } from "../src/snapshot.js";
import type { SnapshotHandle } from "../src/snapshot.js";
import { SSR_NODE_ENTRIES_FILE, admitSsrNodeEntriesFor } from "../src/ssr-node-entries.js";
import { readAssetInventory } from "../src/assets.js";
import type { AssetInventory } from "../src/assets.js";
import { resolvePaths } from "../src/root.js";
import type { FocusPaths } from "../src/root.js";
import type { Contract, ContractDossier, ContractSnapshot, SsrNodeEntries } from "../src/types.js";

export const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));

export function paths(): FocusPaths {
  return resolvePaths(PACKAGE_DIR);
}

export function readText(path: string): string {
  return readFileSync(path, "utf8");
}

export function readJson(path: string): JsonValue {
  return parseStrictJson(readText(path));
}

/** A committed fixture dossier, decoded strictly. */
export function fixture(name: string): ContractDossier {
  return readJson(join(paths().fixturesDir, name)) as unknown as ContractDossier;
}

/** A committed generated artifact, decoded strictly. */
export function generated(name: string): JsonValue {
  return readJson(join(paths().generatedDir, name));
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

let cached: { value: ContractSnapshot; handle: SnapshotHandle } | null = null;

/** The committed snapshot, admitted once per worker. */
export function snapshot(): { value: ContractSnapshot; handle: SnapshotHandle } {
  if (cached === null) {
    const value = generated("snapshot.v1.json") as unknown as ContractSnapshot;
    const admission = admitSnapshot(value as unknown as JsonValue);
    if (!admission.ok) {
      throw new Error(`committed snapshot is not admissible: ${JSON.stringify(admission.refusals)}`);
    }
    cached = { value, handle: createSnapshotHandle(value) };
  }
  return cached;
}

let nodeEntriesCache: SsrNodeEntries | null = null;

/**
 * The committed Node-entry record, admitted as the record OF the committed
 * snapshot (r12).
 *
 * The record is a separate artifact because `ds-contract-snapshot/v1` is frozen
 * exactly as h2a reads it. It is not trusted on its own: `admitSsrNodeEntriesFor`
 * refuses it unless it declares the `snapshotDigest` of the snapshot in use, so
 * the rig that hands it to the renderer hands it over with that snapshot.
 */
export function nodeEntries(): SsrNodeEntries {
  if (nodeEntriesCache === null) {
    const value = generated(SSR_NODE_ENTRIES_FILE);
    const admission = admitSsrNodeEntriesFor(value, snapshot().value.snapshotDigest);
    if (!admission.ok || admission.record === undefined) {
      throw new Error(`committed Node-entry record is not admissible: ${JSON.stringify(admission.refusals)}`);
    }
    nodeEntriesCache = admission.record;
  }
  return nodeEntriesCache;
}

export function contract(id: string): Contract {
  const entry = snapshot().value.contracts.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`no contract ${id} in the snapshot`);
  return entry;
}

let inventoryCache: AssetInventory | null = null;

/**
 * The committed trusted inventory (spec §7.3): the table the gate resolves an
 * `assetId` against and the exporter verifies the bytes of.
 */
export function inventory(): AssetInventory {
  if (inventoryCache === null) inventoryCache = readAssetInventory(join(paths().fixturesDir, "assets", "inventory.v1.json"));
  return inventoryCache;
}

/** The three F1 elements, read off the snapshot rather than retyped. */
export function pinned(component: string): { component: string; contractDigest: string } {
  return { component, contractDigest: contract(component).contractDigest };
}
