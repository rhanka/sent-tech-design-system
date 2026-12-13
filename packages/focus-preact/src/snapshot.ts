/**
 * Admission of the approved local contract snapshot (spec §2, P1-4 / P1-9).
 *
 * WHAT THIS MODULE PROVES
 * `contractDigest` and `snapshotDigest` are recomputed here, offline, from the
 * snapshot file alone: SHA-256 over RFC 8785 canonical UTF-8 JSON of the record
 * minus its own digest field. No registry, no compiler, no DS service, no
 * network: an operator with the JSON file and this package can reproduce every
 * digest byte-for-byte, which is the whole point of pinning them.
 *
 * The document and the manifest cannot supply or extend a contract: they carry
 * `{id, version, digest}` (the document) and `{id, contractDigest}` pairs (the
 * manifest). Resolution is exact equality against this snapshot.
 */

import type { JsonValue } from "./canonical.js";
import { canonicalize, copyWithout, digestOf, escapePointer, isDigest } from "./canonical.js";
import type { Refusal } from "./codes.js";
import { compareOrdinal, admitSchema } from "./json-schema.js";
import { deriveSlotsSchema } from "./json-schema.js";
import type {
  AssetProperty,
  Check,
  Contract,
  ContractSnapshot,
  ContractStatus,
  EventDeclaration,
  ObjectSchema,
  Schema,
  SignalDeclaration,
  SlotDeclaration,
  SnapshotRef,
} from "./types.js";
import {
  CONTRACT_SNAPSHOT_FORMAT,
  DIGEST_PATTERN,
  NAME_PATTERN,
  PROTOCOL_LIMITS,
  SEMVER_PATTERN,
  SNAPSHOT_ID_PATTERN,
  componentIdOfRef,
} from "./types.js";

export interface SnapshotAdmission {
  ok: boolean;
  refusals: Refusal[];
  snapshot?: ContractSnapshot;
}

export interface SnapshotHandle {
  readonly snapshot: ContractSnapshot;
  readonly ref: SnapshotRef;
  /** Contracts by canonical component id. */
  readonly contracts: ReadonlyMap<string, Contract>;
  /** Exact `(component, contractDigest)` resolution. */
  resolve(reference: string, contractDigest: string): Contract | null;
  /** Resolve a `ComponentRef` to its canonical id, or null. */
  resolveId(reference: string): string | null;
  /** Recomputed digests, for the conformance witness. */
  readonly digests: { snapshot: string; contracts: ReadonlyMap<string, string> };
}

const STATUSES: readonly ContractStatus[] = ["admissible", "admissible-with-actions", "needs-work"];

function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refusal(code: Refusal["code"], path: string, detail: string): Refusal {
  return { code, path, detail };
}

/** Recompute one contract digest. Exported: the witness test uses it. */
export function contractDigestOf(contract: Contract | { [key: string]: JsonValue }): string {
  return digestOf(copyWithout(contract as unknown as { [key: string]: JsonValue }, "contractDigest"));
}

/** Recompute the snapshot digest. Exported: the witness test uses it. */
export function snapshotDigestOf(snapshot: ContractSnapshot | { [key: string]: JsonValue }): string {
  return digestOf(copyWithout(snapshot as unknown as { [key: string]: JsonValue }, "snapshotDigest"));
}

function admitSlot(slot: unknown, path: string, refusals: Refusal[]): void {
  if (!isRecord(slot)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "slot declaration must be an object"));
    return;
  }
  const name = slot.name;
  if (typeof name !== "string" || !NAME_PATTERN.test(name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "slot name must match the Name grammar"));
    return;
  }
  const min = slot.min;
  const max = slot.max;
  if (typeof min !== "number" || !Number.isInteger(min) || min < 0) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/min`, "min must be a non-negative integer"));
  }
  if (typeof max !== "number" || !Number.isInteger(max) || max < 0 || max > PROTOCOL_LIMITS.childrenPerSlot) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", `${path}/max`, `max must be within 0..${PROTOCOL_LIMITS.childrenPerSlot}`));
  } else if (typeof min === "number" && min > max) {
    refusals.push(refusal("SCHEMA_INVALID", path, "min exceeds max"));
  }
  const childrenValue = slot.children;
  if (
    !Array.isArray(childrenValue) ||
    childrenValue.some((child) => typeof child !== "string" || !NAME_PATTERN.test(child))
  ) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/children`, "children must be component ids"));
    return;
  }
  const children = childrenValue as string[];
  const sorted = [...children].sort(compareOrdinal);
  if (children.join("\u0000") !== sorted.join("\u0000")) {
    refusals.push(refusal("SNAPSHOT_ARRAY_ORDER", `${path}/children`, "children must be sorted ordinally"));
  }
  if (new Set(children).size !== children.length) {
    refusals.push(refusal("SNAPSHOT_DUPLICATE", `${path}/children`, "duplicate child id"));
  }
  if (typeof slot.text !== "boolean") refusals.push(refusal("SCHEMA_INVALID", `${path}/text`, "text must be a boolean"));
}

function admitSignal(signal: unknown, path: string, seen: Set<string>, refusals: Refusal[]): void {
  if (!isRecord(signal)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "signal declaration must be an object"));
    return;
  }
  if (typeof signal.name !== "string" || !NAME_PATTERN.test(signal.name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "signal name must match the Name grammar"));
    return;
  }
  if (seen.has(signal.name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, `duplicate signal ${signal.name}`));
  seen.add(signal.name);
  if (typeof signal.bind !== "string") refusals.push(refusal("SCHEMA_INVALID", `${path}/bind`, "bind must be a string"));
  refusals.push(...admitSchema(signal.schema, `${path}/schema`));
}

function admitEvent(event: unknown, path: string, seen: Set<string>, signals: SignalDeclaration[], refusals: Refusal[]): void {
  if (!isRecord(event)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "event declaration must be an object"));
    return;
  }
  if (typeof event.name !== "string" || !NAME_PATTERN.test(event.name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "event name must match the Name grammar"));
    return;
  }
  if (seen.has(event.name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, `duplicate event ${event.name}`));
  seen.add(event.name);
  refusals.push(...admitSchema(event.payloadSchema, `${path}/payloadSchema`));
  const actions = event.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/actions`, "an event needs at least one permission"));
    return;
  }
  const byName = new Map(signals.map((signal) => [signal.name, signal]));
  for (const [index, permission] of actions.entries()) {
    const at = `${path}/actions/${index}`;
    if (!isRecord(permission) || typeof permission.action !== "string") {
      refusals.push(refusal("SCHEMA_INVALID", at, "permission must be an object with an action"));
      continue;
    }
    if (permission.action === "navigateAnchor" || permission.action === "exportComments") continue;
    if (typeof permission.state !== "string" || !byName.has(permission.state)) {
      refusals.push(refusal("SCHEMA_INVALID", at, "permission state must name a declared signal"));
    }
  }
}

function admitCheck(check: unknown, path: string, refusals: Refusal[]): void {
  if (!isRecord(check) || typeof check.kind !== "string") {
    refusals.push(refusal("SCHEMA_INVALID", path, "check must be an object with a kind"));
    return;
  }
  const pointers: string[] = [];
  if (check.kind === "unique") pointers.push(String(check.path));
  else if (check.kind === "rowWidth") pointers.push(String(check.rows), String(check.columns));
  else if (check.kind === "member") pointers.push(String(check.value), String(check.array));
  else if (check.kind === "sameLength") pointers.push(String(check.left), String(check.right));
  else if (check.kind === "index") pointers.push(String(check.value), String(check.array));
  else {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/kind`, "unknown check kind"));
    return;
  }
  for (const pointer of pointers) {
    if (!/^\/(props\/values|props\/state|slots)\//.test(pointer)) {
      refusals.push(refusal("CHECK_INVALID_PATH", path, `pointer ${pointer} must originate in props or slots`));
    }
  }
}

function admitContract(value: unknown, path: string, refusals: Refusal[]): Contract | null {
  if (!isRecord(value)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "contract must be an object"));
    return null;
  }
  const id = value.id;
  if (typeof id !== "string" || !NAME_PATTERN.test(id)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/id`, "contract id must match the Name grammar"));
    return null;
  }
  if (!isDigest(value.contractDigest)) refusals.push(refusal("SCHEMA_INVALID", `${path}/contractDigest`, "invalid digest"));
  if (!isDigest(value.adapterDigest)) refusals.push(refusal("SCHEMA_INVALID", `${path}/adapterDigest`, "invalid digest"));
  if (typeof value.status !== "string" || !STATUSES.includes(value.status as ContractStatus)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/status`, "status must be admissible | admissible-with-actions | needs-work"));
  }
  if (typeof value.reason !== "string" || value.reason.length === 0) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/reason`, "every contract carries a reason"));
  }
  if (!isRecord(value.propsSchema)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/propsSchema`, "propsSchema is mandatory"));
    return null;
  }
  if (value.propsSchema.type !== "object") {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/propsSchema`, "propsSchema must accept objects only"));
  }
  refusals.push(...admitSchema(value.propsSchema, `${path}/propsSchema`));

  const slots = Array.isArray(value.slots) ? (value.slots as unknown[]) : [];
  const slotNames = new Set<string>();
  for (const [index, slot] of slots.entries()) {
    admitSlot(slot, `${path}/slots/${index}`, refusals);
    const name = (slot as { name?: unknown }).name;
    if (typeof name === "string") {
      if (slotNames.has(name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", `${path}/slots/${index}`, `duplicate slot ${name}`));
      slotNames.add(name);
    }
  }
  const slotOrder = slots.map((slot) => String((slot as { name?: unknown }).name));
  if (slotOrder.join("\u0000") !== [...slotOrder].sort(compareOrdinal).join("\u0000")) {
    refusals.push(refusal("SNAPSHOT_ARRAY_ORDER", `${path}/slots`, "slots must be sorted by name"));
  }

  const signals = Array.isArray(value.signals) ? (value.signals as unknown[]) : [];
  const signalNames = new Set<string>();
  for (const [index, signal] of signals.entries()) admitSignal(signal, `${path}/signals/${index}`, signalNames, refusals);

  const events = Array.isArray(value.events) ? (value.events as unknown[]) : [];
  const eventNames = new Set<string>();
  for (const [index, event] of events.entries()) {
    admitEvent(event, `${path}/events/${index}`, eventNames, signals as unknown as SignalDeclaration[], refusals);
  }

  const checks = Array.isArray(value.checks) ? (value.checks as unknown[]) : [];
  if (checks.length > PROTOCOL_LIMITS.checksPerContract) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", `${path}/checks`, `more than ${PROTOCOL_LIMITS.checksPerContract} checks`));
  }
  for (const [index, check] of checks.entries()) admitCheck(check, `${path}/checks/${index}`, refusals);

  const assets = Array.isArray(value.assetProps) ? (value.assetProps as unknown[]) : [];
  for (const [index, asset] of assets.entries()) {
    if (!isRecord(asset) || typeof asset.path !== "string" || !asset.path.startsWith("/props/values/")) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/assetProps/${index}`, "asset path must originate in /props/values"));
      continue;
    }
    if (!Array.isArray(asset.mediaTypes) || asset.mediaTypes.some((type) => typeof type !== "string")) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/assetProps/${index}/mediaTypes`, "mediaTypes must be strings"));
    }
  }

  return value as unknown as Contract;
}

/** Admit a snapshot value. Never reads files, never contacts a registry. */
export function admitSnapshot(value: JsonValue): SnapshotAdmission {
  const refusals: Refusal[] = [];
  if (!isRecord(value)) {
    return { ok: false, refusals: [refusal("SNAPSHOT_FORMAT", "", "snapshot must be an object")] };
  }
  if (value.format !== CONTRACT_SNAPSHOT_FORMAT) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/format", `format must be ${CONTRACT_SNAPSHOT_FORMAT}`));
  }
  if (typeof value.id !== "string" || !SNAPSHOT_ID_PATTERN.test(value.id) || value.id.length > 128) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/id", "invalid snapshot id"));
  }
  if (typeof value.version !== "string" || !SEMVER_PATTERN.test(value.version)) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/version", "version must be exact SemVer 2.0.0"));
  }
  if (typeof value.snapshotDigest !== "string" || !DIGEST_PATTERN.test(value.snapshotDigest)) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/snapshotDigest", "invalid digest"));
  }
  if (typeof value.runtimeDigest !== "string" || !DIGEST_PATTERN.test(value.runtimeDigest)) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/runtimeDigest", "invalid digest"));
  }
  const contracts = Array.isArray(value.contracts) ? (value.contracts as unknown[]) : null;
  if (contracts === null) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/contracts", "contracts must be an array"));
    return { ok: false, refusals };
  }
  if (contracts.length === 0 || contracts.length > PROTOCOL_LIMITS.contracts) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `contracts must be 1..${PROTOCOL_LIMITS.contracts}`));
  }
  const ids = contracts.map((contract) => String((contract as { id?: unknown }).id));
  if (ids.join("\u0000") !== [...ids].sort(compareOrdinal).join("\u0000")) {
    refusals.push(refusal("SNAPSHOT_ARRAY_ORDER", "/contracts", "contracts must be sorted by id"));
  }
  if (new Set(ids).size !== ids.length) refusals.push(refusal("SNAPSHOT_DUPLICATE", "/contracts", "duplicate contract id"));

  let totalChecks = 0;
  let totalBranches = 0;
  const admitted: Contract[] = [];
  for (const [index, raw] of contracts.entries()) {
    const path = `/contracts/${index}`;
    const contract = admitContract(raw, path, refusals);
    if (contract !== null) admitted.push(contract);
    totalChecks += Array.isArray((raw as { checks?: unknown }).checks) ? ((raw as { checks: unknown[] }).checks.length) : 0;
    totalBranches += countBranches((raw as { propsSchema?: unknown }).propsSchema, 0);
  }
  if (totalChecks > PROTOCOL_LIMITS.totalChecks) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", "total checks exceed the protocol budget"));
  }
  if (totalBranches > PROTOCOL_LIMITS.totalOneOfBranches) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", "total oneOf branches exceed the protocol budget"));
  }

  // Slot references must resolve inside the same snapshot (spec §5).
  const ids_ = new Set(admitted.map((contract) => contract.id));
  for (const [index, contract] of admitted.entries()) {
    for (const slot of contract.slots ?? []) {
      for (const child of slot.children) {
        if (!ids_.has(child)) {
          refusals.push(refusal("SCHEMA_INVALID", `/contracts/${index}/slots`, `slot child ${child} is absent from the snapshot`));
        }
      }
    }
  }

  if (typeof value.snapshotDigest === "string") {
    const actual = snapshotDigestOf({ ...(value as unknown as ContractSnapshot), snapshotDigest: value.snapshotDigest as string });
    if (actual !== value.snapshotDigest) {
      refusals.push(refusal("SNAPSHOT_DIGEST_MISMATCH", "/snapshotDigest", `recomputed ${actual}`));
    }
  }
  for (const [index, raw] of contracts.entries()) {
    const expected = (raw as { contractDigest?: unknown }).contractDigest;
    try {
      const actual = contractDigestOf(raw as { [key: string]: JsonValue });
      if (actual !== expected) {
        refusals.push(refusal("SNAPSHOT_DIGEST_MISMATCH", `/contracts/${index}/contractDigest`, `recomputed ${actual}`));
      }
    } catch (error) {
      refusals.push(refusal("SNAPSHOT_DIGEST_MISMATCH", `/contracts/${index}/contractDigest`, String((error as Error).message)));
    }
  }

  if (refusals.length > 0) return { ok: false, refusals };
  return { ok: true, refusals, snapshot: value as unknown as ContractSnapshot };
}

function countBranches(schema: unknown, total: number): number {
  if (typeof schema !== "object" || schema === null) return total;
  const record = schema as { oneOf?: unknown; items?: unknown; properties?: unknown };
  let count = total + (Array.isArray(record.oneOf) ? record.oneOf.length : 0);
  if (record.items !== undefined) count = countBranches(record.items, count);
  if (record.properties !== undefined && typeof record.properties === "object") {
    for (const value of Object.values(record.properties as { [key: string]: unknown })) count = countBranches(value, count);
  }
  return count;
}

/** Build the resolution handle once the snapshot is admitted. */
export function createSnapshotHandle(snapshot: ContractSnapshot): SnapshotHandle {
  const contracts = new Map<string, Contract>();
  const digests = new Map<string, string>();
  for (const contract of snapshot.contracts) {
    contracts.set(contract.id, contract);
    digests.set(contract.id, contract.contractDigest);
  }
  return {
    snapshot,
    ref: { id: snapshot.id, version: snapshot.version, digest: snapshot.snapshotDigest },
    contracts,
    digests: { snapshot: snapshot.snapshotDigest, contracts: digests },
    resolveId(reference: string): string | null {
      const id = componentIdOfRef(reference);
      if (id === null || !contracts.has(id)) return null;
      return id;
    },
    resolve(reference: string, contractDigest: string): Contract | null {
      const id = componentIdOfRef(reference);
      if (id === null) return null;
      const contract = contracts.get(id);
      if (contract === undefined) return null;
      if (contract.contractDigest !== contractDigest) return null;
      return contract;
    },
  };
}

/** Human-checkable digest witness: canonical bytes and their digest. */
export function snapshotWitness(snapshot: ContractSnapshot): {
  snapshot: { canonicalBytes: number; digest: string; declared: string };
  contracts: { id: string; canonicalBytes: number; digest: string; declared: string }[];
} {
  return {
    snapshot: {
      canonicalBytes: new TextEncoder().encode(canonicalize(copyWithout(snapshot as unknown as { [key: string]: JsonValue }, "snapshotDigest"))).length,
      digest: snapshotDigestOf(snapshot),
      declared: snapshot.snapshotDigest,
    },
    contracts: snapshot.contracts.map((contract) => ({
      id: contract.id,
      canonicalBytes: new TextEncoder().encode(canonicalize(copyWithout(contract as unknown as { [key: string]: JsonValue }, "contractDigest"))).length,
      digest: contractDigestOf(contract),
      declared: contract.contractDigest,
    })),
  };
}

export type { ObjectSchema, Schema, SlotDeclaration, Check, EventDeclaration, AssetProperty, SnapshotRef };
export { deriveSlotsSchema, escapePointer };
