/**
 * The trusted asset inventory (spec §7.3, §10).
 *
 * WHO CHECKS WHAT
 * §7.3 splits the obligation in two on purpose:
 *
 *  - the GATE resolves an `assetId` against the inventory and checks the
 *    declared media types. It "MUST NOT fetch or hash asset bytes";
 *  - the EXPORTER "MUST verify actual asset bytes against their inventory
 *    digests" before embedding them.
 *
 * The inventory is therefore a record of what a build trusts — id, media type,
 * digest, bytes — and the two checks are separate functions. `createInventory`
 * validates the record shape; `verifyAssetBytes` recomputes every digest and is
 * only ever called by the exporter; `resolveAssets` is the read the gate makes.
 *
 * WHY DATA URLS
 * The artifact is one file that opens from `file://` with a CSP of
 * `default-src 'none'; img-src data:`. An asset is embedded as a `data:` URL,
 * so the picture travels inside the document and the zero-network promise holds
 * for images as it does for CSS and JavaScript.
 */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { base64, digestOfBytes, parseStrictJson, sha256, utf8Encode } from "./canonical.js";
import type { JsonValue } from "./canonical.js";
import type { Refusal } from "./codes.js";
import { DIGEST_PATTERN } from "./types.js";
import { escapePointer } from "./canonical.js";
import type { AssetProperty, ComponentSection, Contract } from "./types.js";
import { resolvePointer } from "./pointer.js";

export const ASSET_INVENTORY_FORMAT = "focus-asset-inventory/v1";

/** Media types a dossier may reference. Closed: an unknown type is refused. */
export const MEDIA_TYPES = ["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"] as const;

export type MediaType = (typeof MEDIA_TYPES)[number];

export function isMediaType(value: string): value is MediaType {
  return (MEDIA_TYPES as readonly string[]).includes(value);
}

export interface AssetRecord {
  readonly id: string;
  readonly mediaType: MediaType;
  readonly digest: string;
  readonly bytes: Uint8Array;
}

export interface AssetInventory {
  /** The trusted record for an id, or null. Never a network or filesystem read. */
  get(id: string): AssetRecord | null;
  has(id: string): boolean;
  ids(): string[];
}

/** Trusted table: the build supplies it, admission never widens it. */
export function createInventory(records: readonly AssetRecord[]): AssetInventory {
  const byId = new Map<string, AssetRecord>();
  for (const record of records) {
    if (!DIGEST_PATTERN.test(record.digest)) throw new Error(`asset ${record.id} has no sha256 digest`);
    if (!isMediaType(record.mediaType)) throw new Error(`asset ${record.id} has an unsupported media type ${record.mediaType}`);
    if (byId.has(record.id)) throw new Error(`asset ${record.id} is declared twice`);
    byId.set(record.id, record);
  }
  return {
    get: (id: string) => byId.get(id) ?? null,
    has: (id: string) => byId.has(id),
    ids: () => [...byId.keys()].sort(),
  };
}

export const EMPTY_INVENTORY: AssetInventory = createInventory([]);

/** The `data:` URL of one verified asset, for an `<img src>`. */
export function assetDataUrl(record: AssetRecord): string {
  return `data:${record.mediaType};base64,${base64(record.bytes)}`;
}

/** The digest an inventory record must declare for its own bytes. */
export function assetDigestOf(bytes: Uint8Array): string {
  return digestOfBytes(bytes);
}

/**
 * Exporter-side verification (§7.3): every record's digest must equal the
 * digest of the bytes it carries. Returns the ids that did not match.
 */
export function verifyAssetBytes(inventory: AssetInventory): { ok: boolean; mismatched: string[] } {
  const mismatched: string[] = [];
  for (const id of inventory.ids()) {
    const record = inventory.get(id) as AssetRecord;
    if (assetDigestOf(record.bytes) !== record.digest) mismatched.push(id);
  }
  return { ok: mismatched.length === 0, mismatched };
}

export interface AssetResolution {
  readonly path: string;
  readonly assetId: string;
  readonly mediaType: string;
}

/**
 * Gate-side resolution (§7.3), one instance at a time.
 *
 * An absent optional asset property is permitted; a present reference must be a
 * closed `{assetId}` object, must resolve in the inventory, and its inventory
 * media type must be one the contract declares. Bytes are never read here.
 */
export function resolveAssets(
  contract: Contract,
  section: ComponentSection,
  inventory: AssetInventory,
  at: string,
  refusals: Refusal[],
): AssetResolution[] {
  const resolved: AssetResolution[] = [];
  for (const asset of contract.assetProps ?? []) {
    const pointer = resolvePointer(section as unknown as JsonValue, asset.path);
    if (!pointer.found) continue;
    const value = pointer.value;
    // The refusal path is the document path of the reference, `/props` included.
    const path = `${at}/props${asset.path.slice("/props".length)}`;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      refusals.push({ code: "COMPONENT_ASSET_INVALID", path, detail: "an asset property must be a closed {assetId} object" });
      continue;
    }
    const record = value as { [key: string]: JsonValue };
    const extra = Object.keys(record).filter((key) => key !== "assetId");
    if (extra.length > 0) {
      refusals.push({ code: "COMPONENT_ASSET_INVALID", path: `${path}/${escapePointer(extra[0] as string)}`, detail: "an asset reference carries assetId only" });
      continue;
    }
    const assetId = record.assetId;
    if (typeof assetId !== "string" || assetId === "") {
      refusals.push({ code: "COMPONENT_ASSET_INVALID", path, detail: "an asset reference must carry an assetId" });
      continue;
    }
    const entry = inventory.get(assetId);
    if (entry === null) {
      refusals.push({ code: "COMPONENT_ASSET_INVALID", path, detail: `asset "${assetId}" is absent from the local inventory` });
      continue;
    }
    if (!asset.mediaTypes.includes(entry.mediaType)) {
      refusals.push({
        code: "COMPONENT_ASSET_INVALID",
        path,
        detail: `asset "${assetId}" is ${entry.mediaType}, not one of ${asset.mediaTypes.join(", ")}`,
      });
      continue;
    }
    resolved.push({ path, assetId, mediaType: entry.mediaType });
  }
  return resolved;
}

/** The assets one instance actually references, for the embedding closure. */
export function referencedAssets(contract: Contract, section: ComponentSection, inventory: AssetInventory): AssetResolution[] {
  const refusals: Refusal[] = [];
  return resolveAssets(contract, section, inventory, "", refusals);
}

interface InventoryFile {
  readonly format?: unknown;
  readonly assets?: unknown;
}

/**
 * Load a committed inventory file: `{format, assets: [{id, mediaType, file,
 * digest}]}`. Raw bytes, strict decode, and the digest in the file is the
 * declaration the exporter verifies — the loader never repairs one.
 */
export function readAssetInventory(inventoryPath: string): AssetInventory {
  const directory = resolve(inventoryPath, "..");
  const value = parseStrictJson(readFileSync(inventoryPath)) as unknown as InventoryFile;
  if (value.format !== ASSET_INVENTORY_FORMAT) throw new Error(`${inventoryPath} is not a ${ASSET_INVENTORY_FORMAT} file`);
  if (!Array.isArray(value.assets)) throw new Error(`${inventoryPath} carries no assets array`);
  const records: AssetRecord[] = [];
  for (const [index, raw] of (value.assets as unknown[]).entries()) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`asset ${index} is not a record`);
    const entry = raw as { [key: string]: unknown };
    const keys = Object.keys(entry).sort();
    if (keys.join(",") !== "digest,file,id,mediaType") throw new Error(`asset ${index} is not a closed {id, mediaType, file, digest}`);
    if (typeof entry.id !== "string" || typeof entry.file !== "string") throw new Error(`asset ${index} has no id or file`);
    if (typeof entry.digest !== "string" || !DIGEST_PATTERN.test(entry.digest)) throw new Error(`asset ${entry.id} has no sha256 digest`);
    if (typeof entry.mediaType !== "string" || !isMediaType(entry.mediaType)) {
      throw new Error(`asset ${entry.id} has an unsupported media type`);
    }
    records.push({
      id: entry.id,
      mediaType: entry.mediaType,
      digest: entry.digest,
      bytes: readFileSync(join(directory, entry.file)),
    });
  }
  return createInventory(records);
}

/** Canonical inventory witness used by the report: digest of the declared table. */
export function inventoryWitness(inventory: AssetInventory): { ids: string[]; digest: string } {
  const entries = inventory.ids().map((id) => {
    const record = inventory.get(id) as AssetRecord;
    return { id, mediaType: record.mediaType, digest: record.digest, bytes: record.bytes.length };
  });
  return { ids: inventory.ids(), digest: digestOfBytes(utf8Encode(JSON.stringify(entries))) };
}

/** The declared media types of a contract, sorted, for a readable refusal. */
export function declaredMediaTypes(assets: readonly AssetProperty[]): string[] {
  return [...new Set(assets.flatMap((asset) => asset.mediaTypes))].sort();
}

export { sha256 };
