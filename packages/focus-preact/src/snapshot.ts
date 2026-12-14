/**
 * Admission of the approved local contract snapshot (spec §2, §2.4, §3, §4).
 *
 * WHAT THIS MODULE PROVES
 * `contractDigest` and `snapshotDigest` are recomputed here, offline, from the
 * snapshot file alone: SHA-256 over RFC 8785 canonical UTF-8 JSON of the record
 * minus its own digest field. No registry, no compiler, no DS service, no
 * network: an operator with the JSON file and this package can reproduce every
 * digest byte-for-byte, which is the whole point of pinning them.
 *
 * WHAT IS CLOSED HERE
 * Every record of spec §2.1, §5, §6.1, §6.2, §7.1 and §7.3 is closed: an
 * unspecified field is refused (`SNAPSHOT_UNKNOWN_FIELD`), an optional
 * declaration array that is not an array is refused rather than read as absent,
 * and every set of §2.4 is checked for both order (`CONTRACT_ORDER`) and
 * duplicates (`SNAPSHOT_DUPLICATE`). Admission is the only barrier, so it is
 * exhaustive: a record that reaches the resolver is a record that was checked.
 *
 * ORDER OF WORK
 * 1. closed-record and grammar admission of every declaration;
 * 2. the cumulative budgets of spec §3, as an iterative preflight, before any
 *    recursive schema admission or digest recomputation;
 * 3. §2.4 order and duplicate refusal for every contractual set;
 * 4. relational pointer proofs (§7.2): own-property traversal only;
 * 5. digest recomputation.
 */

import type { JsonValue } from "./canonical.js";
import { canonicalize, copyWithout, digestOf, escapePointer, isDigest, scalarsOf } from "./canonical.js";
import type { Refusal, RefusalCode } from "./codes.js";
import { RefusalError, formatRefusal } from "./codes.js";
import { acceptsOnlyObjects, admitSchema, compareOrdinal, isObjectSchema, sameOrder } from "./json-schema.js";
import type { ContractLookup } from "./json-schema.js";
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
  SSR_NODE_ENTRIES_FORMAT,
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

/**
 * The identities every admitted handle carries (review P1-B).
 *
 * WHY THE SHAPE ALONE IS NOT A HANDLE
 * `SnapshotHandle` is a public structural type, so anyone can write
 * `{ contracts: new Map(), resolve: () => null }` and hand it to the exporter.
 * A consumer that recognises handles by shape therefore lets an un-admitted
 * object through the one boundary the review called mandatory.
 *
 * WHY A WeakSet AND NOT A SYMBOL PROPERTY
 * A symbol-keyed brand is a PROPERTY: `Object.assign` copies it, and
 * `Object.getOwnPropertySymbols(handle)` hands it to anyone who wants to forge a
 * handle from the real one. Module-private membership cannot be read, copied or
 * replayed — `buildHandle` is the only writer — so `isSnapshotHandle` answers
 * the actual question, "did this module admit this value".
 */
const ADMITTED_HANDLES = new WeakSet<object>();

/** True only for a handle `admitSnapshotHandle` produced. */
export function isSnapshotHandle(value: unknown): value is SnapshotHandle {
  return typeof value === "object" && value !== null && ADMITTED_HANDLES.has(value);
}

const STATUSES: readonly ContractStatus[] = ["admissible", "admissible-with-actions", "needs-work"];

/** `bind` names the trusted adapters implement (spec §6.1: never a traversal). */
export const BIND_NAMES = ["filter", "sort", "activeTab", "expanded", "selection", "value"] as const;

const SNAPSHOT_KEYS = ["format", "id", "version", "snapshotDigest", "runtimeDigest", "ssrNodeEntries", "contracts"] as const;
/** The snapshot's approved Node-conditioned SSR entries (review P1-D r10). */
const SSR_NODE_ENTRY_KEYS = ["format", "files"] as const;
const SSR_NODE_FILE_KEYS = ["digest", "path"] as const;
const CONTRACT_KEYS = [
  "id",
  "contractDigest",
  "adapterDigest",
  "status",
  "reason",
  "propsSchema",
  "slots",
  "signals",
  "events",
  "checks",
  "assetProps",
] as const;
const SLOT_KEYS = ["name", "min", "max", "children", "text"] as const;
const SIGNAL_KEYS = ["name", "bind", "schema"] as const;
const EVENT_KEYS = ["name", "payloadSchema", "actions"] as const;
const CHECK_KEYS: Record<string, readonly string[]> = {
  unique: ["kind", "path"],
  rowWidth: ["kind", "rows", "columns"],
  member: ["kind", "value", "array"],
  sameLength: ["kind", "left", "right"],
  index: ["kind", "value", "array"],
};
const PERMISSION_KEYS: Record<string, readonly string[]> = {
  set: ["action", "state"],
  toggle: ["action", "state"],
  sort: ["action", "state"],
  filter: ["action", "state"],
  navigateAnchor: ["action"],
  exportComments: ["action", "format"],
};
const ASSET_KEYS = ["path", "mediaTypes"] as const;

function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A declaration member's field, read WITHOUT assuming the member's shape.
 *
 * Admission is total (review P1-C): a declaration array may hold `null`, a
 * string or a number, and every later pass — the ordering keys of §2.4, the
 * cumulative preflight, the digest recomputation — must answer with a refusal
 * rather than a JavaScript exception. Each pass therefore reads through this
 * helper, which yields the empty string for anything that is not a record.
 */
function stringField(value: unknown, key: string): string {
  if (!isRecord(value)) return "";
  const field = value[key];
  return typeof field === "string" ? field : "";
}

function refusal(code: Refusal["code"], path: string, detail: string): Refusal {
  return { code, path, detail };
}

/** Every record of the wire grammar is closed (spec §1). */
function closedRecord(
  value: { [key: string]: JsonValue },
  allowed: readonly string[],
  required: readonly string[],
  path: string,
  refusals: Refusal[],
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      refusals.push(refusal("SNAPSHOT_UNKNOWN_FIELD", `${path}/${escapePointer(key)}`, `"${key}" is not a field of this record`));
    }
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/${escapePointer(key)}`, "mandatory field is missing"));
    }
  }
}

/**
 * §2.4: the set arrives in canonical order, or it is refused, never repaired.
 * Sets inside a contract are `CONTRACT_ORDER`; the snapshot's own arrays keep
 * `SNAPSHOT_ARRAY_ORDER`, the code consumers already key on.
 */
function checkOrder(
  keys: readonly string[],
  path: string,
  detail: string,
  refusals: Refusal[],
  code: RefusalCode = "CONTRACT_ORDER",
): void {
  if (!sameOrder(keys, [...keys].sort(compareOrdinal), (key) => key)) {
    refusals.push(refusal(code, path, detail));
  }
}

/** §2.4: duplicate set entries are refused, whatever the ordering. */
function checkDuplicates(keys: readonly string[], path: string, detail: string, refusals: Refusal[]): void {
  if (new Set(keys).size !== keys.length) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, detail));
}

function jcsKeys(values: readonly unknown[]): string[] {
  return values.map((value) => canonicalize(value as JsonValue));
}

/** An optional declaration array: present means an array of records, never "absent". */
function optionalArray(
  value: { [key: string]: JsonValue },
  key: string,
  path: string,
  refusals: Refusal[],
): unknown[] {
  const raw = value[key];
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/${key}`, `${key} must be an array when present`));
    return [];
  }
  return raw;
}

function scalarText(value: string, path: string, refusals: Refusal[]): void {
  if (scalarsOf(value) > PROTOCOL_LIMITS.stringScalars) {
    refusals.push(refusal("LIMIT_STRING", path, `string exceeds ${PROTOCOL_LIMITS.stringScalars} Unicode scalar values`));
  }
}

// ---------------------------------------------------------------------------
// Relational pointers (spec §7.2): own-property traversal only
// ---------------------------------------------------------------------------

type Operand = "array" | "table" | "integer" | "json";

const CHECK_OPERANDS: Record<string, readonly { field: string; operand: Operand }[]> = {
  unique: [{ field: "path", operand: "array" }],
  rowWidth: [
    { field: "rows", operand: "table" },
    { field: "columns", operand: "array" },
  ],
  member: [
    { field: "value", operand: "json" },
    { field: "array", operand: "array" },
  ],
  sameLength: [
    { field: "left", operand: "array" },
    { field: "right", operand: "array" },
  ],
  index: [
    { field: "value", operand: "integer" },
    { field: "array", operand: "array" },
  ],
};

/** RFC 6901 tokens: `~0` and `~1` only, never a bare `~`. */
function pointerTokens(pointer: string): string[] | null {
  if (!pointer.startsWith("/")) return null;
  const tokens: string[] = [];
  for (const raw of pointer.slice(1).split("/")) {
    if (/~(?![01])/.test(raw)) return null;
    tokens.push(raw.replace(/~1/g, "/").replace(/~0/g, "~"));
  }
  return tokens;
}

/**
 * Does `schema` accept a value of the operand's shape? A union must accept one
 * in every branch: the proof has to hold whatever the branch that matches.
 *
 * WHY EVERY READ IS GUARDED (review P1-C)
 * Admission is total: it answers with refusals for a snapshot whose nested
 * schema is `null`, a string or absent. The proof therefore runs on values that
 * are NOT schemas, and a `schema.oneOf` read on `null` is a `TypeError` out of
 * the gate — the one outcome a refusal vocabulary exists to prevent. A value
 * that is not a record supports no operand, so the proof fails closed.
 */
function schemaAcceptsOperand(schema: unknown, operand: Operand): boolean {
  if (operand === "json") return true;
  const kind = schemaKindOf(schema);
  if (kind === "oneOf") return (schema as { oneOf: unknown[] }).oneOf.every((branch) => schemaAcceptsOperand(branch, operand));
  if (kind !== "array") return operand === "integer" && kind === "integer";
  // A table is an array whose items are arrays: rowWidth reads rows of cells.
  if (operand === "table") {
    const items = (schema as { items?: unknown }).items;
    return items !== undefined && schemaAcceptsOperand(items, "array");
  }
  return operand === "array";
}

/** The kind of a schema-shaped value, or `""` when it is not a record at all. */
function schemaKindOf(schema: unknown): string {
  if (!isRecord(schema)) return "";
  const record = schema as { oneOf?: unknown; enum?: unknown; const?: unknown; type?: unknown };
  if (Array.isArray(record.oneOf)) return "oneOf";
  if (Array.isArray(record.enum)) return "enum";
  if (record.type === undefined && "const" in record) return "const";
  return typeof record.type === "string" ? record.type : "";
}

/**
 * Prove that a pointer traverses declared own object properties and ends on a
 * schema compatible with its validator operand. Array indexing, wildcards,
 * inherited properties and traversal into a nested component are refusals: the
 * grammar of §7.2 has no notation for them, so silence would be an admission.
 */
function provePointer(
  tokens: string[],
  root: unknown,
  where: string,
  pointer: string,
  operand: Operand,
  refusals: Refusal[],
): void {
  const fail = (detail: string) => refusals.push(refusal("CHECK_INVALID_PATH", where, `pointer ${pointer}: ${detail}`));

  if (tokens[0] !== "props" && tokens[0] !== "slots") {
    fail("must originate in /props/values, /props/state or /slots");
    return;
  }
  if (tokens[0] === "slots") {
    const declared = root as unknown as SlotDeclaration[];
    const slotName = tokens[1];
    if (slotName === undefined || !declared.some((slot) => isRecord(slot) && slot.name === slotName)) {
      fail(`slot "${String(slotName)}" is not declared`);
      return;
    }
    if (tokens.length > 2) {
      fail("traversal into a nested component instance is not supported");
      return;
    }
    if (operand !== "array") fail(`a slot is an array, not a ${operand}`);
    return;
  }

  if (tokens[1] === "values") {
    let schema: unknown = root;
    for (let index = 2; index < tokens.length; index += 1) {
      const step = descend(schema, tokens[index] as string);
      if (step === null) {
        fail(`"${String(tokens[index])}" is not a declared own property on the way`);
        return;
      }
      schema = step;
    }
    if (!schemaAcceptsOperand(schema, operand)) fail(`terminal schema does not accept a ${operand}`);
    return;
  }

  if (tokens[1] === "state") {
    const signals = root as unknown as SignalDeclaration[];
    const name = tokens[2];
    const signal = signals.find((candidate) => isRecord(candidate) && candidate.name === name);
    if (name === undefined || signal === undefined) {
      fail(`state "${String(name)}" is not a declared signal`);
      return;
    }
    let schema: unknown = isRecord(signal) ? signal.schema : undefined;
    for (let index = 3; index < tokens.length; index += 1) {
      const step = descend(schema, tokens[index] as string);
      if (step === null) {
        fail(`"${String(tokens[index])}" is not a declared own property on the way`);
        return;
      }
      schema = step;
    }
    if (!schemaAcceptsOperand(schema, operand)) fail(`terminal schema does not accept a ${operand}`);
    return;
  }

  fail("must originate in /props/values, /props/state or /slots");
}

/**
 * One traversal step. A union demands the step of every branch (the result is
 * the union of the branches that declare it); an array, a scalar or an
 * undeclared key is a refusal, never a lookup. A node that is not a schema — a
 * `null` branch, `properties: null`, an absent `signal.schema` — has no step
 * either, and must answer instead of throwing (review P1-C).
 */
function descend(schema: unknown, token: string): Schema | null {
  const kind = schemaKindOf(schema);
  if (kind === "oneOf") {
    const branches = (schema as { oneOf: unknown[] }).oneOf;
    const steps = branches.map((branch) => descend(branch, token));
    if (steps.some((step) => step === null)) return null;
    const unique = new Map<string, Schema>();
    for (const step of steps as Schema[]) unique.set(canonicalize(step as unknown as JsonValue), step);
    const resolved = [...unique.values()];
    return resolved.length === 1 ? (resolved[0] as Schema) : ({ oneOf: resolved } as Schema);
  }
  if (kind !== "object") return null;
  const properties = (schema as { properties?: unknown }).properties;
  if (!isRecord(properties)) return null;
  if (!Object.prototype.hasOwnProperty.call(properties, token)) return null;
  return properties[token] as unknown as Schema;
}

// ---------------------------------------------------------------------------
// Declarations
// ---------------------------------------------------------------------------

function admitSlot(slot: unknown, path: string, refusals: Refusal[]): void {
  if (!isRecord(slot)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "slot declaration must be an object"));
    return;
  }
  closedRecord(slot, SLOT_KEYS, ["name", "min", "max", "children", "text"], path, refusals);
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
  checkOrder(children, `${path}/children`, "children must be sorted ordinally", refusals);
  checkDuplicates(children, `${path}/children`, "duplicate child id", refusals);
  if (typeof slot.text !== "boolean") refusals.push(refusal("SCHEMA_INVALID", `${path}/text`, "text must be a boolean"));
}

/**
 * Admit one signal declaration; answer whether its nested schema was admitted
 * (review P1-C — the caller needs that fact to decide if a relational proof is
 * even possible, so it is returned rather than re-derived from `refusals`).
 */
function admitSignal(signal: unknown, path: string, seen: Set<string>, bindings: Set<string>, refusals: Refusal[]): boolean {
  if (!isRecord(signal)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "signal declaration must be an object"));
    return false;
  }
  closedRecord(signal, SIGNAL_KEYS, SIGNAL_KEYS, path, refusals);
  if (typeof signal.name !== "string" || !NAME_PATTERN.test(signal.name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "signal name must match the Name grammar"));
    return false;
  }
  if (seen.has(signal.name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, `duplicate signal ${signal.name}`));
  seen.add(signal.name);
  if (typeof signal.bind !== "string" || !(BIND_NAMES as readonly string[]).includes(signal.bind)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/bind`, `bind must be one of ${BIND_NAMES.join(", ")}`));
  } else {
    if (bindings.has(signal.bind)) refusals.push(refusal("SNAPSHOT_DUPLICATE", `${path}/bind`, `duplicate binding ${signal.bind}`));
    bindings.add(signal.bind);
  }
  const schemaRefusals = admitSchema(signal.schema, `${path}/schema`);
  refusals.push(...schemaRefusals);
  return schemaRefusals.length === 0;
}

function admitPermission(
  permission: unknown,
  path: string,
  signals: readonly SignalDeclaration[],
  refusals: Refusal[],
): void {
  if (!isRecord(permission) || typeof permission.action !== "string") {
    refusals.push(refusal("SCHEMA_INVALID", path, "permission must be a closed object with an action"));
    return;
  }
  const allowed = PERMISSION_KEYS[permission.action];
  if (allowed === undefined) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/action`, `"${permission.action}" is not in the closed permission grammar`));
    return;
  }
  closedRecord(permission, allowed, allowed, path, refusals);
  if (permission.action === "exportComments") {
    if (permission.format !== "json" && permission.format !== "yaml") {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/format`, "export format must be json or yaml"));
    }
    return;
  }
  if (permission.action === "navigateAnchor") return;
  if (typeof permission.state !== "string" || !signals.some((signal) => isRecord(signal) && signal.name === permission.state)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/state`, "permission state must name a declared signal"));
  }
}

/** Admit one event declaration; answers whether its payload schema was admitted (review P1-C). */
function admitEvent(
  event: unknown,
  path: string,
  seen: Set<string>,
  signals: readonly SignalDeclaration[],
  refusals: Refusal[],
): boolean {
  if (!isRecord(event)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "event declaration must be an object"));
    return false;
  }
  closedRecord(event, EVENT_KEYS, EVENT_KEYS, path, refusals);
  if (typeof event.name !== "string" || !NAME_PATTERN.test(event.name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "event name must match the Name grammar"));
    return false;
  }
  if (seen.has(event.name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, `duplicate event ${event.name}`));
  seen.add(event.name);
  const schemaRefusals = admitSchema(event.payloadSchema, `${path}/payloadSchema`);
  refusals.push(...schemaRefusals);
  const actions = event.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/actions`, "an event needs at least one permission"));
    return false;
  }
  if (actions.length > PROTOCOL_LIMITS.oneOfBranches) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", `${path}/actions`, `more than ${PROTOCOL_LIMITS.oneOfBranches} permissions`));
  }
  const permissions = jcsKeys(actions);
  checkOrder(permissions, `${path}/actions`, "permissions must be sorted by their JCS form", refusals);
  checkDuplicates(permissions, `${path}/actions`, "duplicate permission", refusals);
  for (const [index, permission] of actions.entries()) {
    admitPermission(permission, `${path}/actions/${index}`, signals, refusals);
  }
  return schemaRefusals.length === 0;
}

/**
 * Admit one check declaration (spec §2.4).
 *
 * `prove` says whether every schema the check points into was admissible. When
 * it was not, the pointer is still validated as a pointer (shape and escaping
 * are structural) but `provePointer` does not run: there is no sound schema to
 * prove against, and walking a malformed one would throw instead of refusing
 * (review P1-C). The structural half never depends on the schema, so admission
 * stays total in both directions.
 */
function admitCheck(
  check: unknown,
  path: string,
  contract: { propsSchema: Schema; signals: readonly SignalDeclaration[]; slots: readonly SlotDeclaration[] },
  refusals: Refusal[],
  prove: boolean,
): void {
  if (!isRecord(check) || typeof check.kind !== "string") {
    refusals.push(refusal("SCHEMA_INVALID", path, "check must be a closed object with a kind"));
    return;
  }
  const allowed = CHECK_KEYS[check.kind];
  const operands = CHECK_OPERANDS[check.kind];
  if (allowed === undefined || operands === undefined) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/kind`, `unknown check kind "${check.kind}"`));
    return;
  }
  closedRecord(check, allowed, allowed, path, refusals);
  for (const { field, operand } of operands) {
    const pointer = check[field];
    if (typeof pointer !== "string") {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/${field}`, "a check operand is an RFC 6901 pointer"));
      continue;
    }
    const tokens = pointerTokens(pointer);
    if (tokens === null) {
      refusals.push(refusal("CHECK_INVALID_PATH", `${path}/${field}`, `pointer ${pointer} is not RFC 6901 escaped`));
      continue;
    }
    if (!prove) continue;
    provePointer(
      tokens,
      tokens[0] === "slots" ? contract.slots : tokens[1] === "state" ? contract.signals : contract.propsSchema,
      `${path}/${field}`,
      pointer,
      operand,
      refusals,
    );
  }
}

function admitContract(value: unknown, path: string, refusals: Refusal[]): Contract | null {
  if (!isRecord(value)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "contract must be an object"));
    return null;
  }
  closedRecord(value, CONTRACT_KEYS, ["id", "contractDigest", "adapterDigest", "status", "reason", "propsSchema"], path, refusals);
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
  } else {
    scalarText(value.reason, `${path}/reason`, refusals);
  }
  if (!isRecord(value.propsSchema)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/propsSchema`, "propsSchema is mandatory"));
    return null;
  }
  const propsSchema = value.propsSchema as unknown as Schema;
  if (!acceptsOnlyObjects(propsSchema)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/propsSchema`, "propsSchema must accept object values only"));
  }
  const propsSchemaRefusals = admitSchema(propsSchema, `${path}/propsSchema`);
  refusals.push(...propsSchemaRefusals);
  // Every schema a check can point into must be structurally admissible before
  // any relational proof runs: proving a pointer against a malformed schema
  // throws instead of refusing (review P1-C). `acceptsOnlyObjects` above is a
  // semantic refusal, not a structural one, so it does not count here.
  let schemasSound = propsSchemaRefusals.length === 0;

  const slots = optionalArray(value, "slots", path, refusals) as unknown[];
  const slotNames = new Set<string>();
  for (const [index, slot] of slots.entries()) {
    admitSlot(slot, `${path}/slots/${index}`, refusals);
    const name = stringField(slot, "name");
    if (name !== "") {
      if (slotNames.has(name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", `${path}/slots/${index}`, `duplicate slot ${name}`));
      slotNames.add(name);
    }
  }
  checkOrder(
    slots.map((slot) => stringField(slot, "name")),
    `${path}/slots`,
    "slots must be sorted by name",
    refusals,
  );

  const signals = optionalArray(value, "signals", path, refusals) as unknown[];
  const signalNames = new Set<string>();
  const bindings = new Set<string>();
  for (const [index, signal] of signals.entries()) {
    if (!admitSignal(signal, `${path}/signals/${index}`, signalNames, bindings, refusals)) schemasSound = false;
  }
  checkOrder(
    signals.map((signal) => stringField(signal, "name")),
    `${path}/signals`,
    "signals must be sorted by name",
    refusals,
  );
  // Members that are not records were refused above; downstream consumers get the
  // well-formed ones only, so a null member cannot be dereferenced later.
  const declaredSignals = signals.filter(isRecord) as unknown as SignalDeclaration[];

  const events = optionalArray(value, "events", path, refusals) as unknown[];
  const eventNames = new Set<string>();
  for (const [index, event] of events.entries()) {
    if (!admitEvent(event, `${path}/events/${index}`, eventNames, declaredSignals, refusals)) schemasSound = false;
  }
  checkOrder(
    events.map((event) => stringField(event, "name")),
    `${path}/events`,
    "events must be sorted by name",
    refusals,
  );

  const checks = optionalArray(value, "checks", path, refusals) as unknown[];
  if (checks.length > PROTOCOL_LIMITS.checksPerContract) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", `${path}/checks`, `more than ${PROTOCOL_LIMITS.checksPerContract} checks`));
  }
  checkOrder(jcsKeys(checks), `${path}/checks`, "checks must be sorted by their JCS form", refusals);
  checkDuplicates(jcsKeys(checks), `${path}/checks`, "duplicate check", refusals);
  const checkTarget = {
    propsSchema,
    signals: declaredSignals,
    slots: slots.filter(isRecord) as unknown as SlotDeclaration[],
  };
  for (const [index, check] of checks.entries()) admitCheck(check, `${path}/checks/${index}`, checkTarget, refusals, schemasSound);

  const assets = optionalArray(value, "assetProps", path, refusals) as unknown[];
  for (const [index, asset] of assets.entries()) {
    if (!isRecord(asset)) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/assetProps/${index}`, "asset declaration must be an object"));
      continue;
    }
    closedRecord(asset, ASSET_KEYS, ASSET_KEYS, `${path}/assetProps/${index}`, refusals);
    if (typeof asset.path !== "string" || !asset.path.startsWith("/props/values/")) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/assetProps/${index}/path`, "asset path must originate in /props/values"));
    }
    const mediaTypes = asset.mediaTypes;
    if (!Array.isArray(mediaTypes) || mediaTypes.some((type) => typeof type !== "string")) {
      refusals.push(refusal("SCHEMA_INVALID", `${path}/assetProps/${index}/mediaTypes`, "mediaTypes must be strings"));
    } else {
      checkOrder(mediaTypes as string[], `${path}/assetProps/${index}/mediaTypes`, "mediaTypes must be sorted", refusals);
      checkDuplicates(mediaTypes as string[], `${path}/assetProps/${index}/mediaTypes`, "duplicate media type", refusals);
    }
  }
  checkOrder(
    assets.map((asset) => stringField(asset, "path")),
    `${path}/assetProps`,
    "assetProps must be sorted by path",
    refusals,
  );
  checkDuplicates(
    assets.map((asset) => stringField(asset, "path")),
    `${path}/assetProps`,
    "duplicate asset path",
    refusals,
  );

  return value as unknown as Contract;
}

// ---------------------------------------------------------------------------
// Cumulative budgets (spec §3), computed iteratively before recursive admission
// ---------------------------------------------------------------------------

interface Budget {
  nodes: number;
  oneOfBranches: number;
  checks: number;
}

export interface SchemaBudgetLimits {
  readonly branches: number;
  readonly nodes: number;
  readonly properties: number;
}

export interface SchemaCounts {
  branches: number;
  nodes: number;
  properties: number;
}

export const DEFAULT_SCHEMA_BUDGET: SchemaBudgetLimits = {
  branches: PROTOCOL_LIMITS.totalOneOfBranches,
  nodes: PROTOCOL_LIMITS.nodes,
  properties: PROTOCOL_LIMITS.propertiesPerObject,
};

/**
 * Iterative walk of one schema: no recursion, so a hostile nesting cannot turn
 * the preflight itself into the stack overflow it was meant to prevent. It
 * counts every union branch everywhere — props, items, and the branches of a
 * union — not only the top-level `oneOf` of a `propsSchema`.
 *
 * WHY REMAINING BUDGETS ARE CHECKED BEFORE ENQUEUING (review P2-D)
 * Enqueuing every `oneOf` branch or `properties` child before checking the
 * cumulative branch/node/property ceilings allocates proportional to the
 * hostile input that the preflight is supposed to refuse. Checking the
 * remaining budget first means an over-budget `oneOf` array or `properties`
 * map is refused with zero child reads and zero stack pushes.
 *
 * WHY AN OVERFLOW IS REPORTED AS `limit + 1` AND NOT AS WHAT WAS ENQUEUED (P2-H)
 * The overflow test counts what is PENDING on the stack as well as what is
 * counted, because those entries are about to be counted too. Adding only the
 * refused child back — as r8 did — can leave the counter below the ceiling it
 * just exceeded, and the caller then sees a schema that fits: the walk stops
 * early and the refusal never happens. Every overflow therefore saturates the
 * counter it overflowed at `limit + 1`, so "exhausted" is always visible in the
 * numbers the caller reads.
 */
export function countSchema(
  schema: unknown,
  acc: SchemaCounts,
  limits: SchemaBudgetLimits = DEFAULT_SCHEMA_BUDGET,
): void {
  if (acc.branches > limits.branches || acc.nodes > limits.nodes) return;
  const stack: { node: unknown; depth: number }[] = [{ node: schema, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: unknown; depth: number };
    if (!isRecord(node)) continue;
    acc.nodes += 1;
    if (acc.nodes > limits.nodes) return;
    if (depth > PROTOCOL_LIMITS.schemaDepth) continue;

    if (Array.isArray(node.oneOf)) {
      const count = node.oneOf.length;
      if (count > limits.branches - acc.branches) {
        acc.branches = Math.max(acc.branches + count, limits.branches + 1);
        return;
      }
      if (count > limits.nodes - acc.nodes - stack.length) {
        acc.nodes = limits.nodes + 1;
        return;
      }
      acc.branches += count;
      for (let index = count - 1; index >= 0; index -= 1) {
        stack.push({ node: node.oneOf[index], depth: depth + 1 });
      }
    }

    if (Array.isArray(node.enum)) {
      const count = node.enum.length;
      if (count > limits.nodes - acc.nodes) {
        acc.nodes = limits.nodes + 1;
        return;
      }
      acc.nodes += count;
    }

    if (isRecord(node.properties)) {
      const remainingNodes = limits.nodes - acc.nodes - stack.length;
      const maxKeys = Math.min(limits.properties, remainingNodes);
      const keys: string[] = [];
      let overflowProps = false;
      let overflowNodes = false;
      for (const key in node.properties) {
        if (!Object.prototype.hasOwnProperty.call(node.properties, key)) continue;
        if (keys.length >= maxKeys) {
          if (keys.length >= limits.properties) {
            acc.properties = Math.max(acc.properties, limits.properties + 1);
            overflowProps = true;
          } else {
            acc.nodes = limits.nodes + 1;
            overflowNodes = true;
          }
          break;
        }
        keys.push(key);
      }
      if (overflowNodes) return;
      if (keys.length > acc.properties) acc.properties = keys.length;
      if (!overflowProps) {
        for (let index = keys.length - 1; index >= 0; index -= 1) {
          const key = keys[index] as string;
          stack.push({ node: node.properties[key], depth: depth + 1 });
        }
      }
    }

    if (node.items !== undefined) {
      if (1 > limits.nodes - acc.nodes - stack.length) {
        acc.nodes = limits.nodes + 1;
        return;
      }
      stack.push({ node: node.items, depth: depth + 1 });
    }
  }
}

/**
 * The preflight of spec §3. Every budget here is cumulative over the whole
 * snapshot and is checked BEFORE `admitContract` recurses into a schema, so an
 * input that exhausts a global budget is refused without the gate doing the
 * unbounded work first.
 */
function preflightSnapshot(contracts: readonly unknown[]): { budget: Budget; refusals: Refusal[] } {
  const refusals: Refusal[] = [];
  const budget: Budget = { nodes: 0, oneOfBranches: 0, checks: 0 };
  if (contracts.length > PROTOCOL_LIMITS.contracts) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `more than ${PROTOCOL_LIMITS.contracts} contracts`));
    return { budget, refusals };
  }
  for (const [index, raw] of contracts.entries()) {
    const path = `/contracts/${index}`;
    if (!isRecord(raw)) continue;
    const acc: SchemaCounts = { branches: budget.oneOfBranches, nodes: budget.nodes, properties: 0 };
    countSchema(raw.propsSchema, acc);
    for (const signal of Array.isArray(raw.signals) ? raw.signals : []) {
      if (acc.branches > PROTOCOL_LIMITS.totalOneOfBranches || acc.nodes > PROTOCOL_LIMITS.nodes) break;
      if (isRecord(signal)) countSchema(signal.schema, acc);
    }
    for (const event of Array.isArray(raw.events) ? raw.events : []) {
      if (acc.branches > PROTOCOL_LIMITS.totalOneOfBranches || acc.nodes > PROTOCOL_LIMITS.nodes) break;
      if (isRecord(event)) countSchema(event.payloadSchema, acc);
    }
    budget.oneOfBranches = acc.branches;
    budget.nodes = acc.nodes;
    if (acc.properties > PROTOCOL_LIMITS.propertiesPerObject) {
      refusals.push(refusal("LIMIT_PROPS_KEYS", `${path}/propsSchema`, `an object declares more than ${PROTOCOL_LIMITS.propertiesPerObject} properties`));
    }
    const checks = Array.isArray(raw.checks) ? raw.checks.length : 0;
    budget.checks += checks;
    if (
      budget.oneOfBranches > PROTOCOL_LIMITS.totalOneOfBranches ||
      budget.nodes > PROTOCOL_LIMITS.nodes ||
      budget.checks > PROTOCOL_LIMITS.totalChecks
    ) {
      break;
    }
  }
  if (budget.oneOfBranches > PROTOCOL_LIMITS.totalOneOfBranches) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `total oneOf branches exceed ${PROTOCOL_LIMITS.totalOneOfBranches}`));
  }
  if (budget.checks > PROTOCOL_LIMITS.totalChecks) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `total checks exceed ${PROTOCOL_LIMITS.totalChecks}`));
  }
  if (budget.nodes > PROTOCOL_LIMITS.nodes) {
    refusals.push(refusal("LIMIT_NODES", "", `more than ${PROTOCOL_LIMITS.nodes} schema nodes`));
  }
  return { budget, refusals };
}

/**
 * Cumulative node, depth and string budgets of the whole decoded value (spec §3).
 *
 * WHY THE DEPTH CEILING IS HERE AND NOT ONLY IN THE SCHEMA PREFLIGHT (review P2-B)
 * `preflightSnapshot` bounds schema nesting through `countSchema`, but the raw
 * value has no such walker of its own: a document that nests 10,000 objects and
 * declares nothing would pass this preflight and only fail later, inside the
 * digest or the writer, where the failure is a stack overflow rather than a
 * refusal. Depth is therefore measured here, with the same convention as
 * `depthOf` (the root is depth 1), before anything else looks at the value.
 *
 * WHY THE CHILD LIST IS NOT ENQUEUED BLINDLY (review P2-D)
 * The queue is bounded like `countNodes`: a child list is pushed only when the
 * node budget still has room for it, so the refusal itself never allocates one
 * stack slot per element of an over-budget document.
 *
 * WHY THE KEYS ARE NOT LISTED FIRST (review P2-G)
 * `Object.keys` builds one string per property BEFORE the first budget
 * comparison, which is the array-copy defect one level down: the refusal costs
 * what the budget exists to prevent. The properties are therefore visited with
 * `for…in` plus a `hasOwn` guard, and the remaining room is re-checked after
 * each one. The budget is an argument so the bound can be exercised without a
 * million-node object.
 */
export function preflightSnapshotValue(root: JsonValue, nodeBudget: number = PROTOCOL_LIMITS.nodes): Refusal[] {
  const refusals: Refusal[] = [];
  let nodes = 0;
  const stack: { node: JsonValue; path: string; depth: number }[] = [{ node: root, path: "", depth: 1 }];
  while (stack.length > 0) {
    const { node, path, depth } = stack.pop() as { node: JsonValue; path: string; depth: number };
    nodes += 1;
    if (nodes > nodeBudget) {
      refusals.push(refusal("LIMIT_NODES", "", `more than ${nodeBudget} JSON nodes`));
      return refusals;
    }
    if (depth > PROTOCOL_LIMITS.jsonDepth) {
      refusals.push(refusal("LIMIT_DATA_DEPTH", path, `nesting exceeds ${PROTOCOL_LIMITS.jsonDepth}`));
      return refusals;
    }
    if (typeof node === "string") {
      if (scalarsOf(node) > PROTOCOL_LIMITS.stringScalars) {
        refusals.push(refusal("LIMIT_STRING", path, `string exceeds ${PROTOCOL_LIMITS.stringScalars} Unicode scalar values`));
      }
      continue;
    }
    if (Array.isArray(node)) {
      if (node.length > nodeBudget - nodes - stack.length) {
        refusals.push(refusal("LIMIT_NODES", "", `more than ${nodeBudget} JSON nodes`));
        return refusals;
      }
      for (const [index, item] of node.entries()) stack.push({ node: item, path: `${path}/${index}`, depth: depth + 1 });
      continue;
    }
    if (isRecord(node)) {
      for (const key in node) {
        if (!Object.prototype.hasOwnProperty.call(node, key)) continue;
        nodes += 1;
        if (nodes + stack.length > nodeBudget) {
          refusals.push(refusal("LIMIT_NODES", "", `more than ${nodeBudget} JSON nodes`));
          return refusals;
        }
        stack.push({ node: node[key] as JsonValue, path: `${path}/${escapePointer(key)}`, depth: depth + 1 });
      }
    }
  }
  return refusals;
}

// ---------------------------------------------------------------------------
// Snapshot admission
// ---------------------------------------------------------------------------

/**
 * Admit the approved Node-conditioned SSR entries (review P1-D r10).
 *
 * WHAT IS CHECKED AND WHY ONLY THIS
 * The record is a second approved set, not a protocol declaration: its fields are
 * closed, the format is the one this package writes, and every entry is a
 * `(path, digest)` pair whose digest has the protocol shape. Whether the files on
 * disk still match is the SSR renderer's question, asked at load time — admission
 * never touches the filesystem.
 */
function admitSsrNodeEntries(raw: JsonValue | undefined, refusals: Refusal[]): void {
  if (!isRecord(raw)) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/ssrNodeEntries", "ssrNodeEntries must be an object"));
    return;
  }
  closedRecord(raw, SSR_NODE_ENTRY_KEYS, SSR_NODE_ENTRY_KEYS, "/ssrNodeEntries", refusals);
  if (raw.format !== SSR_NODE_ENTRIES_FORMAT) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/ssrNodeEntries/format", `format must be ${SSR_NODE_ENTRIES_FORMAT}`));
  }
  const files = Array.isArray(raw.files) ? (raw.files as unknown[]) : null;
  if (files === null || files.length === 0) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/ssrNodeEntries/files", "files must be a non-empty array"));
    return;
  }
  for (const [index, file] of files.entries()) {
    if (!isRecord(file)) {
      refusals.push(refusal("SCHEMA_INVALID", `/ssrNodeEntries/files/${index}`, "an entry must be an object"));
      continue;
    }
    // Closed, like every other record of the snapshot (review P2 r11): the entry
    // is exactly a `(path, digest)` pair. Without this, a key nobody defines rode
    // along on a resealed snapshot and admission had no name for it to refuse.
    closedRecord(file, SSR_NODE_FILE_KEYS, SSR_NODE_FILE_KEYS, `/ssrNodeEntries/files/${index}`, refusals);
    if (typeof file.path !== "string" || file.path === "") {
      refusals.push(refusal("SCHEMA_INVALID", `/ssrNodeEntries/files/${index}/path`, "path must be a non-empty string"));
    }
    if (typeof file.digest !== "string" || !DIGEST_PATTERN.test(file.digest)) {
      refusals.push(refusal("SCHEMA_INVALID", `/ssrNodeEntries/files/${index}/digest`, "invalid digest"));
    }
  }
}

/** Admit a snapshot value. Never reads files, never contacts a registry. */
export function admitSnapshot(value: JsonValue): SnapshotAdmission {
  const refusals: Refusal[] = [];
  if (!isRecord(value)) {
    return { ok: false, refusals: [refusal("SNAPSHOT_FORMAT", "", "snapshot must be an object")] };
  }
  closedRecord(value, SNAPSHOT_KEYS, SNAPSHOT_KEYS, "", refusals);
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
  admitSsrNodeEntries(value.ssrNodeEntries, refusals);
  const contracts = Array.isArray(value.contracts) ? (value.contracts as unknown[]) : null;
  if (contracts === null) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/contracts", "contracts must be an array"));
    return { ok: false, refusals };
  }

  // 1. Cumulative preflight first: nothing recursive runs on an over-budget input.
  const valueRefusals = preflightSnapshotValue(value);
  refusals.push(...valueRefusals);
  // A value that already exhausted a §3 budget is not schema-counted: the
  // preflight that follows is the very work those budgets bound (review P2-B).
  if (valueRefusals.length > 0) return { ok: false, refusals };
  refusals.push(...preflightSnapshot(contracts).refusals);
  if (refusals.length > 0) return { ok: false, refusals };

  // 2. §2.4 order and duplicates for the contract set itself.
  const ids: string[] = [];
  for (const contract of contracts) {
    if (isRecord(contract) && typeof contract.id === "string") ids.push(contract.id);
  }
  checkOrder(ids, "/contracts", "contracts must be sorted by id", refusals, "SNAPSHOT_ARRAY_ORDER");
  checkDuplicates(ids, "/contracts", "duplicate contract id", refusals);
  if (contracts.length === 0 || contracts.length > PROTOCOL_LIMITS.contracts) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `contracts must be 1..${PROTOCOL_LIMITS.contracts}`));
  }

  // 3. Every declaration record, closed. The original index is kept so a
  // refused contract cannot shift the path of the next one.
  const admitted = new Map<number, Contract>();
  for (const [index, raw] of contracts.entries()) {
    const contract = admitContract(raw, `/contracts/${index}`, refusals);
    if (contract !== null) admitted.set(index, contract);
  }

  // Slot references must resolve inside the same snapshot (spec §5). The
  // traversal is defensive on purpose: admission is total, so a malformed
  // record must be refused, never throw out of the gate.
  const known = new Set([...admitted.values()].map((contract) => contract.id));
  for (const [index, contract] of admitted) {
    if (!Array.isArray(contract.slots)) continue;
    for (const slot of contract.slots as unknown[]) {
      const name = stringField(slot, "name");
      const children = isRecord(slot) ? slot.children : undefined;
      if (!Array.isArray(children)) continue;
      for (const child of children) {
        if (typeof child !== "string" || !known.has(child)) {
          refusals.push(refusal("SCHEMA_INVALID", `/contracts/${index}/slots/${escapePointer(name)}`, `slot child ${String(child)} is absent from the snapshot`));
        }
      }
    }
  }

  // 4. Digests last: the expensive part runs on an input that passed admission.
  // Canonicalisation refuses a malformed value (a lone surrogate, an undefined
  // property), so the digest step converts that throw into a refusal: the gate
  // answers every input with a refusal list.
  if (typeof value.snapshotDigest === "string") {
    try {
      const actual = snapshotDigestOf({ ...(value as unknown as ContractSnapshot), snapshotDigest: value.snapshotDigest as string });
      if (actual !== value.snapshotDigest) {
        refusals.push(refusal("SNAPSHOT_DIGEST_MISMATCH", "/snapshotDigest", `recomputed ${actual}`));
      }
    } catch (error) {
      refusals.push(refusal("SNAPSHOT_DIGEST_MISMATCH", "/snapshotDigest", String((error as Error).message)));
    }
  }
  for (const [index, raw] of contracts.entries()) {
    // A member that is not a record was already refused above; it has no
    // contractDigest to recompute, and reading one would throw.
    if (!isRecord(raw)) continue;
    const expected = raw.contractDigest;
    try {
      const actual = contractDigestOf(raw);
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

/** Recompute one contract digest. Exported: the witness test uses it. */
export function contractDigestOf(contract: Contract | { [key: string]: JsonValue }): string {
  return digestOf(copyWithout(contract as unknown as { [key: string]: JsonValue }, "contractDigest"));
}

/** Recompute the snapshot digest. Exported: the witness test uses it. */
export function snapshotDigestOf(snapshot: ContractSnapshot | { [key: string]: JsonValue }): string {
  return digestOf(copyWithout(snapshot as unknown as { [key: string]: JsonValue }, "snapshotDigest"));
}

/**
 * Detached deep copy of a JSON value.
 *
 * WHY A COPY AND NOT JUST A FREEZE (review P1-B)
 * `buildHandle` used to freeze `{...snapshot}` — a shallow copy whose children
 * were still the caller's objects. The caller kept a reference to every nested
 * value and could mutate it after admission, which rewrote what the resolver and
 * the exporter read without touching a digest. The handle therefore owns its own
 * graph: nothing it exposes aliases the argument. Admission bounds depth before
 * this runs, so recursion cannot exhaust the stack.
 */
function cloneJson<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => cloneJson(item)) as unknown as T;
  const source = value as { [key: string]: unknown };
  const prototype = Object.getPrototypeOf(source);
  const copy: { [key: string]: unknown } = Object.create(prototype === null ? null : Object.prototype);
  for (const key of Object.keys(source)) copy[key] = cloneJson(source[key]);
  return copy as unknown as T;
}

/**
 * Freeze every node of a JSON tree.
 *
 * The walk does not stop at an already-frozen node: a frozen parent that was
 * frozen shallowly says nothing about its children, and skipping it left live
 * descendants inside an "immutable" snapshot (review P1-B). Termination comes
 * from the `WeakSet` guard, not from the freeze state.
 */
function freezeDeep<T>(value: T): T {
  const pending: unknown[] = [value];
  const visited = new WeakSet<object>();
  while (pending.length > 0) {
    const node = pending.pop();
    if (node === null || typeof node !== "object" || visited.has(node)) continue;
    visited.add(node);
    for (const child of Object.values(node as { [key: string]: unknown })) pending.push(child);
    Object.freeze(node);
  }
  return value;
}

/**
 * A read-only map view, encapsulated in a closure.
 *
 * WHY NOT A `Proxy` AROUND A `Map` (review P1-B)
 * `Map.prototype.forEach` hands its callback a third argument — the map itself.
 * A proxy that binds `get` to its target therefore gave every callback the
 * mutable backing `Map`, and `ReadonlyMap` stayed a compile-time promise. This
 * view re-implements every read method over a private backing map and passes
 * itself to `forEach`, so no reference to the mutable map escapes. Every method
 * that can write simply does not exist.
 */
function readOnlyMap<K, V>(entries: Iterable<readonly [K, V]>): ReadonlyMap<K, V> {
  const backing = new Map<K, V>(entries);
  const view: ReadonlyMap<K, V> = {
    get size(): number {
      return backing.size;
    },
    get(key: K): V | undefined {
      return backing.get(key);
    },
    has(key: K): boolean {
      return backing.has(key);
    },
    entries() {
      return backing.entries();
    },
    keys() {
      return backing.keys();
    },
    values() {
      return backing.values();
    },
    [Symbol.iterator]() {
      return backing.entries();
    },
    forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
      for (const [key, value] of backing) callback.call(thisArg, value, key, view);
    },
  };
  return Object.freeze(view);
}

function buildHandle(snapshot: ContractSnapshot): SnapshotHandle {
  // Detached first, frozen second: the caller's graph is never frozen as a side
  // effect, and the handle cannot be mutated through a surviving reference.
  const detached = cloneJson({
    ...snapshot,
    contracts: snapshot.contracts.map((contract) => ({ ...contract })),
  }) as ContractSnapshot;
  const frozen = freezeDeep(detached);
  const contracts = new Map<string, Contract>();
  const digests = new Map<string, string>();
  for (const contract of frozen.contracts) {
    contracts.set(contract.id, contract);
    // The DIGEST the handle reports is the one admission recomputed, not the
    // one the file declares: by the time a handle exists the two are equal, and
    // a consumer reading this map reads a verified value.
    digests.set(contract.id, contractDigestOf(contract));
  }
  const sealed = readOnlyMap(contracts.entries());
  const declared = readOnlyMap(digests.entries());
  const ref: SnapshotRef = Object.freeze({ id: frozen.id, version: frozen.version, digest: frozen.snapshotDigest });
  const handle: SnapshotHandle = Object.freeze({
    snapshot: frozen,
    ref,
    contracts: sealed,
    digests: Object.freeze({ snapshot: snapshotDigestOf(frozen), contracts: declared }),
    resolveId(reference: string): string | null {
      const id = componentIdOfRef(reference);
      if (id === null || !sealed.has(id)) return null;
      return id;
    },
    resolve(reference: string, contractDigest: string): Contract | null {
      const id = componentIdOfRef(reference);
      if (id === null) return null;
      const contract = sealed.get(id);
      if (contract === undefined) return null;
      if (contract.contractDigest !== contractDigest) return null;
      return contract;
    },
  });
  // The ONLY writer of the brand: membership is granted after every field is in
  // place and frozen, so a handle is never observable half-admitted.
  ADMITTED_HANDLES.add(handle);
  return handle;
}

export interface HandleAdmission extends SnapshotAdmission {
  /** Present only when the snapshot was admitted. */
  handle?: SnapshotHandle;
}

/**
 * Admit a value and build its handle in ONE step (spec §2.5, review P1-B).
 *
 * WHY THE TWO ARE NOT SEPARABLE
 * A handle is the gate's view of "the approved snapshot": it is what
 * `validateDossier`, the resolver and the exporter read. A factory that takes a
 * `ContractSnapshot` on trust turns every caller into an approval authority, so
 * this is the only way to obtain one, and it answers with refusals rather than
 * with a handle when admission fails.
 */
export function admitSnapshotHandle(value: JsonValue): HandleAdmission {
  const admission = admitSnapshot(value);
  if (!admission.ok || admission.snapshot === undefined) return { ok: false, refusals: admission.refusals };
  return { ok: true, refusals: admission.refusals, snapshot: admission.snapshot, handle: buildHandle(admission.snapshot) };
}

/**
 * Build the resolution handle of an admitted snapshot.
 *
 * Admission runs again: `createSnapshotHandle` is an invariant, not a
 * trust boundary, so a value that admission refuses throws here instead of
 * producing a handle nothing verified.
 */
export function createSnapshotHandle(snapshot: ContractSnapshot): SnapshotHandle {
  const admission = admitSnapshot(snapshot as unknown as JsonValue);
  if (!admission.ok) {
    const first = admission.refusals[0];
    throw new RefusalError(
      first?.code ?? "SNAPSHOT_FORMAT",
      first?.path ?? "",
      `the snapshot is not admissible (${admission.refusals.length} refusal(s)): ${admission.refusals.map(formatRefusal).join("; ")}`,
    );
  }
  return buildHandle(snapshot);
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
export type { ContractLookup };
export { deriveSlotsSchema, escapePointer, isObjectSchema };
