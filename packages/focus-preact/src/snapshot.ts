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
 * The brand every admitted handle carries (review P1-B).
 *
 * WHY THE SHAPE ALONE IS NOT A HANDLE
 * `SnapshotHandle` is a public structural type, so anyone can write
 * `{ contracts: new Map(), resolve: () => null }` and hand it to the exporter.
 * A consumer that recognises handles by shape therefore lets an un-admitted
 * object through the one boundary the review called mandatory. The brand is a
 * module-private symbol: `buildHandle` is its only writer, so testing it is
 * asking "did this module admit this value", which is the actual question.
 */
const ADMITTED_HANDLE = Symbol("sentropic.focus.preact/admitted-handle");

/** True only for a handle `admitSnapshotHandle` produced. */
export function isSnapshotHandle(value: unknown): value is SnapshotHandle {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { [ADMITTED_HANDLE]?: unknown })[ADMITTED_HANDLE] === true
  );
}

const STATUSES: readonly ContractStatus[] = ["admissible", "admissible-with-actions", "needs-work"];

/** `bind` names the trusted adapters implement (spec §6.1: never a traversal). */
export const BIND_NAMES = ["filter", "sort", "activeTab", "expanded", "selection", "value"] as const;

const SNAPSHOT_KEYS = ["format", "id", "version", "snapshotDigest", "runtimeDigest", "contracts"] as const;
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
 */
function schemaAcceptsOperand(schema: Schema, operand: Operand): boolean {
  if (operand === "json") return true;
  const kind = schemaKindOf(schema);
  if (kind === "oneOf") return (schema as { oneOf: Schema[] }).oneOf.every((branch) => schemaAcceptsOperand(branch, operand));
  if (kind !== "array") return operand === "integer" && kind === "integer";
  // A table is an array whose items are arrays: rowWidth reads rows of cells.
  if (operand === "table") {
    const items = (schema as { items?: Schema }).items;
    return items !== undefined && schemaAcceptsOperand(items, "array");
  }
  return operand === "array";
}

function schemaKindOf(schema: Schema): string {
  const record = schema as unknown as { oneOf?: unknown; enum?: unknown; const?: unknown; type?: unknown };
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
    let schema = root as unknown as Schema;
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
    let schema: Schema = signal.schema;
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
 * undeclared key is a refusal, never a lookup.
 */
function descend(schema: Schema, token: string): Schema | null {
  const kind = schemaKindOf(schema);
  if (kind === "oneOf") {
    const branches = (schema as { oneOf: Schema[] }).oneOf;
    const steps = branches.map((branch) => descend(branch, token));
    if (steps.some((step) => step === null)) return null;
    const unique = new Map<string, Schema>();
    for (const step of steps as Schema[]) unique.set(canonicalize(step as unknown as JsonValue), step);
    const resolved = [...unique.values()];
    return resolved.length === 1 ? (resolved[0] as Schema) : ({ oneOf: resolved } as Schema);
  }
  if (kind !== "object") return null;
  const properties = (schema as ObjectSchema).properties;
  if (!Object.prototype.hasOwnProperty.call(properties, token)) return null;
  return properties[token] as Schema;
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

function admitSignal(signal: unknown, path: string, seen: Set<string>, bindings: Set<string>, refusals: Refusal[]): void {
  if (!isRecord(signal)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "signal declaration must be an object"));
    return;
  }
  closedRecord(signal, SIGNAL_KEYS, SIGNAL_KEYS, path, refusals);
  if (typeof signal.name !== "string" || !NAME_PATTERN.test(signal.name)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/name`, "signal name must match the Name grammar"));
    return;
  }
  if (seen.has(signal.name)) refusals.push(refusal("SNAPSHOT_DUPLICATE", path, `duplicate signal ${signal.name}`));
  seen.add(signal.name);
  if (typeof signal.bind !== "string" || !(BIND_NAMES as readonly string[]).includes(signal.bind)) {
    refusals.push(refusal("SCHEMA_INVALID", `${path}/bind`, `bind must be one of ${BIND_NAMES.join(", ")}`));
  } else {
    if (bindings.has(signal.bind)) refusals.push(refusal("SNAPSHOT_DUPLICATE", `${path}/bind`, `duplicate binding ${signal.bind}`));
    bindings.add(signal.bind);
  }
  refusals.push(...admitSchema(signal.schema, `${path}/schema`));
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

function admitEvent(
  event: unknown,
  path: string,
  seen: Set<string>,
  signals: readonly SignalDeclaration[],
  refusals: Refusal[],
): void {
  if (!isRecord(event)) {
    refusals.push(refusal("SCHEMA_INVALID", path, "event declaration must be an object"));
    return;
  }
  closedRecord(event, EVENT_KEYS, EVENT_KEYS, path, refusals);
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
  if (actions.length > PROTOCOL_LIMITS.oneOfBranches) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", `${path}/actions`, `more than ${PROTOCOL_LIMITS.oneOfBranches} permissions`));
  }
  const permissions = jcsKeys(actions);
  checkOrder(permissions, `${path}/actions`, "permissions must be sorted by their JCS form", refusals);
  checkDuplicates(permissions, `${path}/actions`, "duplicate permission", refusals);
  for (const [index, permission] of actions.entries()) {
    admitPermission(permission, `${path}/actions/${index}`, signals, refusals);
  }
}

function admitCheck(
  check: unknown,
  path: string,
  contract: { propsSchema: Schema; signals: readonly SignalDeclaration[]; slots: readonly SlotDeclaration[] },
  refusals: Refusal[],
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
  refusals.push(...admitSchema(propsSchema, `${path}/propsSchema`));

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
    admitSignal(signal, `${path}/signals/${index}`, signalNames, bindings, refusals);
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
    admitEvent(event, `${path}/events/${index}`, eventNames, declaredSignals, refusals);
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
  for (const [index, check] of checks.entries()) admitCheck(check, `${path}/checks/${index}`, checkTarget, refusals);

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

/**
 * Iterative walk of one schema: no recursion, so a hostile nesting cannot turn
 * the preflight itself into the stack overflow it was meant to prevent. It
 * counts every union branch everywhere — props, items, and the branches of a
 * union — not only the top-level `oneOf` of a `propsSchema`.
 */
function countSchema(schema: unknown, acc: { branches: number; nodes: number; properties: number }): void {
  const stack: { node: unknown; depth: number }[] = [{ node: schema, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: unknown; depth: number };
    if (!isRecord(node)) continue;
    acc.nodes += 1;
    if (depth > PROTOCOL_LIMITS.schemaDepth) continue;
    if (Array.isArray(node.oneOf)) {
      acc.branches += node.oneOf.length;
      for (const branch of node.oneOf) stack.push({ node: branch, depth: depth + 1 });
    }
    if (Array.isArray(node.enum)) acc.nodes += node.enum.length;
    if (isRecord(node.properties)) {
      const keys = Object.keys(node.properties);
      if (keys.length > acc.properties) acc.properties = keys.length;
      for (const key of keys) stack.push({ node: node.properties[key], depth: depth + 1 });
    }
    if (node.items !== undefined) stack.push({ node: node.items, depth: depth + 1 });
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
  }
  for (const [index, raw] of contracts.entries()) {
    const path = `/contracts/${index}`;
    if (!isRecord(raw)) continue;
    const acc = { branches: 0, nodes: 0, properties: 0 };
    countSchema(raw.propsSchema, acc);
    for (const signal of Array.isArray(raw.signals) ? raw.signals : []) {
      if (isRecord(signal)) countSchema(signal.schema, acc);
    }
    for (const event of Array.isArray(raw.events) ? raw.events : []) {
      if (isRecord(event)) countSchema(event.payloadSchema, acc);
    }
    budget.oneOfBranches += acc.branches;
    budget.nodes += acc.nodes;
    if (acc.properties > PROTOCOL_LIMITS.propertiesPerObject) {
      refusals.push(refusal("LIMIT_PROPS_KEYS", `${path}/propsSchema`, `an object declares more than ${PROTOCOL_LIMITS.propertiesPerObject} properties`));
    }
    const checks = Array.isArray(raw.checks) ? raw.checks.length : 0;
    budget.checks += checks;
  }
  if (budget.oneOfBranches > PROTOCOL_LIMITS.totalOneOfBranches) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `total oneOf branches exceed ${PROTOCOL_LIMITS.totalOneOfBranches}`));
  }
  if (budget.checks > PROTOCOL_LIMITS.totalChecks) {
    refusals.push(refusal("SCHEMA_LIMIT_EXCEEDED", "/contracts", `total checks exceed ${PROTOCOL_LIMITS.totalChecks}`));
  }
  return { budget, refusals };
}

/** Cumulative node and string budgets of the whole decoded value (spec §3). */
function preflightValue(root: JsonValue): Refusal[] {
  const refusals: Refusal[] = [];
  let nodes = 0;
  const stack: { node: JsonValue; path: string }[] = [{ node: root, path: "" }];
  while (stack.length > 0) {
    const { node, path } = stack.pop() as { node: JsonValue; path: string };
    nodes += 1;
    if (nodes > PROTOCOL_LIMITS.nodes) {
      refusals.push(refusal("LIMIT_NODES", "", `more than ${PROTOCOL_LIMITS.nodes} JSON nodes`));
      return refusals;
    }
    if (typeof node === "string") {
      if (scalarsOf(node) > PROTOCOL_LIMITS.stringScalars) {
        refusals.push(refusal("LIMIT_STRING", path, `string exceeds ${PROTOCOL_LIMITS.stringScalars} Unicode scalar values`));
      }
      continue;
    }
    if (Array.isArray(node)) {
      for (const [index, item] of node.entries()) stack.push({ node: item, path: `${path}/${index}` });
      continue;
    }
    if (isRecord(node)) {
      for (const key of Object.keys(node)) {
        nodes += 1;
        stack.push({ node: node[key] as JsonValue, path: `${path}/${escapePointer(key)}` });
      }
    }
  }
  return refusals;
}

// ---------------------------------------------------------------------------
// Snapshot admission
// ---------------------------------------------------------------------------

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
  const contracts = Array.isArray(value.contracts) ? (value.contracts as unknown[]) : null;
  if (contracts === null) {
    refusals.push(refusal("SNAPSHOT_FORMAT", "/contracts", "contracts must be an array"));
    return { ok: false, refusals };
  }

  // 1. Cumulative preflight first: nothing recursive runs on an over-budget input.
  refusals.push(...preflightValue(value));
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

/** Recursively freeze a JSON value: an admitted snapshot never moves again. */
function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value as { [key: string]: unknown })) deepFreeze(child);
  return value;
}

/**
 * A `ReadonlyMap` that refuses mutation at runtime.
 *
 * WHY A PROXY AND NOT THE TYPE ALONE
 * `ReadonlyMap` is a compile-time promise, and the handle is the one object the
 * exporter and the gate share. A caller that can `contracts.set("Card", …)`
 * after admission can change what every later validation resolves without
 * touching a digest, so the promise is enforced where it is made.
 */
function frozenMap<K, V>(entries: Iterable<readonly [K, V]>): ReadonlyMap<K, V> {
  const target = new Map<K, V>(entries);
  const refuse = (): never => {
    throw new TypeError("the admitted snapshot handle is immutable");
  };
  return new Proxy(target, {
    get(map, property, receiver) {
      if (property === "set" || property === "delete" || property === "clear") return refuse;
      const value = Reflect.get(map, property, map);
      return typeof value === "function" ? value.bind(map) : Reflect.get(map, property, receiver);
    },
  }) as ReadonlyMap<K, V>;
}

function buildHandle(snapshot: ContractSnapshot): SnapshotHandle {
  const frozen = deepFreeze({
    ...snapshot,
    contracts: snapshot.contracts.map((contract) => deepFreeze({ ...contract })),
  } as ContractSnapshot);
  const contracts = new Map<string, Contract>();
  const digests = new Map<string, string>();
  for (const contract of frozen.contracts) {
    contracts.set(contract.id, contract);
    // The DIGEST the handle reports is the one admission recomputed, not the
    // one the file declares: by the time a handle exists the two are equal, and
    // a consumer reading this map reads a verified value.
    digests.set(contract.id, contractDigestOf(contract));
  }
  const sealed = frozenMap(contracts.entries());
  const declared = frozenMap(digests.entries());
  const ref: SnapshotRef = Object.freeze({ id: frozen.id, version: frozen.version, digest: frozen.snapshotDigest });
  return Object.freeze({
    [ADMITTED_HANDLE]: true as const,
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
