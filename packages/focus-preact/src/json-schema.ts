/**
 * The closed recursive schema subset of "DS–Focus component contracts v1.0"
 * §4, implemented twice: admission of a schema (snapshot side) and validation
 * of an instance value (gate side).
 *
 * WHY NOT AJV
 * The subset is deliberately smaller than JSON Schema: closed objects only,
 * bounded arrays and strings, mandatory numeric bounds, scalar-only enum and
 * const, and unions that must be provably disjoint. A general validator would
 * accept documents this spec refuses, so the admission rules are written out
 * here, keyword by keyword, and every refusal carries a stable code.
 */

import type { JsonValue } from "./canonical.js";
import { canonicalize, escapePointer, scalarsOf } from "./canonical.js";
import type { Refusal } from "./codes.js";
import type {
  Contract,
  NonUnionSchema,
  ObjectSchema,
  Schema,
  Scalar,
  SignalDeclaration,
  SlotDeclaration,
  UnionSchema,
} from "./types.js";
import { PROTOCOL_LIMITS, resourceIdOf } from "./types.js";

export interface ValueIssue {
  path: string;
  detail: string;
}

const ALLOWED_KEYS: Record<string, readonly string[]> = {
  object: ["type", "additionalProperties", "properties", "required"],
  array: ["type", "items", "minItems", "maxItems"],
  string: ["type", "minLength", "maxLength"],
  number: ["type", "minimum", "maximum"],
  integer: ["type", "minimum", "maximum"],
  boolean: ["type"],
  null: ["type"],
  enum: ["enum"],
  const: ["const"],
  oneOf: ["oneOf"],
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaKind(schema: unknown): string | null {
  if (!isPlainRecord(schema)) return null;
  if (Array.isArray(schema.oneOf)) return "oneOf";
  if (Array.isArray(schema.enum)) return "enum";
  if ("const" in schema && !("type" in schema)) return "const";
  const type = schema.type;
  return typeof type === "string" && type in ALLOWED_KEYS ? type : null;
}

function scalarKey(value: Scalar): string {
  return canonicalize(value as JsonValue);
}

/**
 * §2.4 order of an `enum`: ascending UTF-16 ordinal comparison of each member's
 * JCS form, not of the member itself.
 *
 * The two can disagree: a quote escapes to a two-character sequence that starts
 * with a backslash, which sorts after `[`, so `a"` precedes `a[` raw and follows
 * it canonically. Only the canonical spelling is what the protocol can reproduce
 * offline, so only it may decide the order.
 */
export function compareEnumMembers(left: Scalar, right: Scalar): number {
  return compareOrdinal(scalarKey(left), scalarKey(right));
}

/** The emitted order of an enum. The generator uses it; admission enforces it. */
export function sortEnumMembers(values: readonly Scalar[]): Scalar[] {
  return [...values].sort(compareEnumMembers);
}

/**
 * §2.4 order for the sets whose key is the complete JCS representation:
 * `checks`, `actions`, `enum`, `oneOf`. Sorting the *canonical* form is what
 * makes the order reproducible by any implementation that can hash the record.
 */
export function compareJcs(left: JsonValue, right: JsonValue): number {
  return compareOrdinal(canonicalize(left), canonicalize(right));
}

export function sortByJcs<T>(values: readonly T[]): T[] {
  return [...values].sort((left, right) => compareJcs(left as unknown as JsonValue, right as unknown as JsonValue));
}

/** §2.4 order for the sets whose key is the string value itself. */
export function sortedStrings(values: readonly string[]): string[] {
  return [...values].sort(compareOrdinal);
}

/** Equality of two arrays under one key function, for the ordering checks. */
export function sameOrder<T>(left: readonly T[], right: readonly T[], key: (value: T) => string): boolean {
  return left.map(key).join("\u0000") === right.map(key).join("\u0000");
}

function typesOf(schema: NonUnionSchema): Set<string> {
  const kind = schemaKind(schema);
  if (kind === null) return new Set(["invalid"]);
  if (kind === "enum") {
    const values = new Set<string>();
    for (const item of (schema as { enum: Scalar[] }).enum) values.add(jsonTypeOf(item));
    return values;
  }
  if (kind === "const") return new Set([jsonTypeOf((schema as { const: Scalar }).const)]);
  if (kind === "integer") return new Set(["number"]);
  return new Set([kind === "oneOf" ? "union" : kind]);
}

function jsonTypeOf(value: JsonValue | Scalar): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Admission of one schema node tree. Returns every refusal, sorted by path:
 * a snapshot is admitted only when this list is empty.
 */
export function admitSchema(schema: unknown, path = "", depth = 0): Refusal[] {
  const refusals: Refusal[] = [];
  const push = (code: Refusal["code"], at: string, detail: string) => refusals.push({ code, path: at, detail });

  if (depth > PROTOCOL_LIMITS.schemaDepth) {
    push("SCHEMA_LIMIT_EXCEEDED", path, `schema nesting depth exceeds ${PROTOCOL_LIMITS.schemaDepth}`);
    return refusals;
  }
  const kind = schemaKind(schema);
  if (kind === null || !isPlainRecord(schema)) {
    push("SCHEMA_INVALID", path, "not a schema of the closed subset");
    return refusals;
  }
  const allowed = ALLOWED_KEYS[kind] as readonly string[];
  for (const key of Object.keys(schema)) {
    if (!allowed.includes(key)) {
      push("SCHEMA_INVALID", `${path}/${escapePointer(key)}`, `keyword "${key}" is not in the closed subset`);
    }
  }

  switch (kind) {
    case "object": {
      if (schema.additionalProperties !== false) push("SCHEMA_NOT_CLOSED", path, "additionalProperties must be false");
      if (!isPlainRecord(schema.properties)) {
        push("SCHEMA_INVALID", `${path}/properties`, "properties must be an object");
        break;
      }
      const required = schema.required;
      if (!Array.isArray(required) || required.some((item) => typeof item !== "string")) {
        push("SCHEMA_INVALID", `${path}/required`, "required must be a string array");
      } else {
        if (new Set(required).size !== required.length) push("SCHEMA_INVALID", `${path}/required`, "duplicate required key");
        for (const key of required) {
          if (!(key in schema.properties)) push("SCHEMA_INVALID", `${path}/required`, `required key "${key}" is not declared`);
        }
        if (!sameOrder(required, sortedStrings(required), (key) => key)) {
          push("CONTRACT_ORDER", `${path}/required`, "required must be sorted by string value");
        }
      }
      const propertyKeys = Object.keys(schema.properties);
      if (propertyKeys.length > PROTOCOL_LIMITS.propertiesPerObject) {
        push("SCHEMA_LIMIT_EXCEEDED", `${path}/properties`, `more than ${PROTOCOL_LIMITS.propertiesPerObject} properties`);
      }
      for (const key of propertyKeys) {
        refusals.push(...admitSchema(schema.properties[key], `${path}/properties/${escapePointer(key)}`, depth + 1));
      }
      break;
    }
    case "array": {
      if (!("maxItems" in schema) || typeof schema.maxItems !== "number") {
        push("SCHEMA_NOT_CLOSED", path, "maxItems is mandatory");
      } else if (!Number.isInteger(schema.maxItems) || schema.maxItems < 0 || schema.maxItems > PROTOCOL_LIMITS.itemsPerDataArray) {
        push("SCHEMA_LIMIT_EXCEEDED", `${path}/maxItems`, `maxItems must be an integer within 0..${PROTOCOL_LIMITS.itemsPerDataArray}`);
      }
      const minItems = "minItems" in schema ? schema.minItems : 0;
      if (typeof minItems !== "number" || !Number.isInteger(minItems) || minItems < 0) {
        push("SCHEMA_INVALID", `${path}/minItems`, "minItems must be a non-negative integer");
      } else if (typeof schema.maxItems === "number" && minItems > schema.maxItems) {
        push("SCHEMA_INVALID", path, "minItems exceeds maxItems");
      }
      refusals.push(...admitSchema(schema.items, `${path}/items`, depth + 1));
      break;
    }
    case "string": {
      if (!("maxLength" in schema) || typeof schema.maxLength !== "number") {
        push("SCHEMA_NOT_CLOSED", path, "maxLength is mandatory");
      } else if (!Number.isInteger(schema.maxLength) || schema.maxLength < 0 || schema.maxLength > PROTOCOL_LIMITS.stringScalars) {
        push("SCHEMA_LIMIT_EXCEEDED", `${path}/maxLength`, `maxLength must be within 0..${PROTOCOL_LIMITS.stringScalars}`);
      }
      const minLength = "minLength" in schema ? schema.minLength : 0;
      if (typeof minLength !== "number" || !Number.isInteger(minLength) || minLength < 0) {
        push("SCHEMA_INVALID", `${path}/minLength`, "minLength must be a non-negative integer");
      } else if (typeof schema.maxLength === "number" && minLength > schema.maxLength) {
        push("SCHEMA_INVALID", path, "minLength exceeds maxLength");
      }
      break;
    }
    case "number":
    case "integer": {
      const { minimum, maximum } = schema as { minimum?: number; maximum?: number };
      if (typeof minimum !== "number" || typeof maximum !== "number" || !Number.isFinite(minimum) || !Number.isFinite(maximum)) {
        push("SCHEMA_INVALID", path, "minimum and maximum are mandatory and must be finite");
      } else if (minimum > maximum) {
        push("SCHEMA_INVALID", path, "minimum exceeds maximum");
      } else if (kind === "integer" && (!Number.isInteger(minimum) || !Number.isInteger(maximum))) {
        push("SCHEMA_INVALID", path, "integer schema bounds must be integral");
      }
      break;
    }
    case "enum": {
      const values = (schema as { enum: unknown[] }).enum;
      if (values.length === 0) push("SCHEMA_INVALID", `${path}/enum`, "enum must not be empty");
      const seen = new Set<string>();
      for (const [index, item] of values.entries()) {
        if (item !== null && typeof item === "object") {
          push("SCHEMA_INVALID", `${path}/enum/${index}`, "enum values must be scalars");
          continue;
        }
        if (typeof item === "string" && scalarsOf(item) > PROTOCOL_LIMITS.stringScalars) {
          push("SCHEMA_LIMIT_EXCEEDED", `${path}/enum/${index}`, `enum string exceeds ${PROTOCOL_LIMITS.stringScalars} scalars`);
        }
        const key = scalarKey(item as Scalar);
        if (seen.has(key)) push("SCHEMA_INVALID", `${path}/enum/${index}`, "duplicate enum value");
        seen.add(key);
      }
      const ordered = sortEnumMembers(values as Scalar[]);
      if (ordered.some((item, index) => scalarKey(item) !== scalarKey(values[index] as Scalar))) {
        push("CONTRACT_ORDER", `${path}/enum`, "enum values must be sorted by their JCS form");
      }
      break;
    }
    case "const": {
      const value = (schema as { const: unknown }).const;
      if (value !== null && typeof value === "object") push("SCHEMA_INVALID", `${path}/const`, "const must be a scalar");
      break;
    }
    case "oneOf": {
      const branches = (schema as { oneOf: unknown[] }).oneOf;
      if (branches.length < 2) push("SCHEMA_INVALID", `${path}/oneOf`, "oneOf needs at least two branches");
      if (branches.length > PROTOCOL_LIMITS.oneOfBranches) {
        push("SCHEMA_LIMIT_EXCEEDED", `${path}/oneOf`, `oneOf branches exceed ${PROTOCOL_LIMITS.oneOfBranches}`);
      }
      const forms = branches.map((branch) => canonicalize(branch as JsonValue));
      if (new Set(forms).size !== forms.length) push("SCHEMA_INVALID", `${path}/oneOf`, "duplicate union branch");
      if (!sameOrder(forms, [...forms].sort(compareOrdinal), (form) => form)) {
        push("CONTRACT_ORDER", `${path}/oneOf`, "oneOf branches must be sorted by their JCS form");
      }
      for (const [index, branch] of branches.entries()) {
        if (schemaKind(branch) === "oneOf") push("SCHEMA_INVALID", `${path}/oneOf/${index}`, "nested oneOf is not allowed");
        refusals.push(...admitSchema(branch, `${path}/oneOf/${index}`, depth + 1));
      }
      if (refusals.length === 0) assertDisjoint(branches as NonUnionSchema[], path, push);
      break;
    }
    case "boolean":
    case "null":
      break;
    default:
      push("SCHEMA_INVALID", path, "unreachable schema kind");
  }
  return refusals;
}

/** Type-disjoint or discriminated branches only (spec §4.1). */
function assertDisjoint(
  branches: NonUnionSchema[],
  path: string,
  push: (code: Refusal["code"], at: string, detail: string) => void,
): void {
  const typeSets = branches.map(typesOf);
  let typeDisjoint = true;
  for (let left = 0; left < typeSets.length && typeDisjoint; left += 1) {
    for (let right = left + 1; right < typeSets.length; right += 1) {
      const a = typeSets[left] as Set<string>;
      const b = typeSets[right] as Set<string>;
      for (const type of a) {
        if (b.has(type)) {
          typeDisjoint = false;
          break;
        }
      }
      if (!typeDisjoint) break;
    }
  }
  if (typeDisjoint) return;

  // Discriminated objects: one shared required property, distinct const values.
  const objects = branches.map((branch) => (schemaKind(branch) === "object" ? (branch as ObjectSchema) : null));
  if (objects.every((object) => object !== null)) {
    const first = objects[0] as ObjectSchema;
    const candidates = first.required.filter((key) => schemaKind(first.properties[key]) === "const");
    for (const key of candidates) {
      const seen = new Set<string>();
      let discriminated = true;
      for (const object of objects as ObjectSchema[]) {
        const property = object.properties[key];
        if (!object.required.includes(key) || schemaKind(property) !== "const") {
          discriminated = false;
          break;
        }
        const value = scalarKey((property as { const: Scalar }).const);
        if (seen.has(value)) {
          discriminated = false;
          break;
        }
        seen.add(value);
      }
      if (discriminated) return;
    }
  }
  push("SCHEMA_UNION_OVERLAP", `${path}/oneOf`, "branches are neither type-disjoint nor discriminated");
}

/** Instance validation against an admitted schema. Empty list means valid. */
export function validateValue(schema: Schema, value: JsonValue, path = ""): ValueIssue[] {
  const issues: ValueIssue[] = [];
  const kind = schemaKind(schema);
  switch (kind) {
    case "oneOf": {
      const branches = (schema as { oneOf: NonUnionSchema[] }).oneOf;
      const matching = branches.filter((branch) => validateValue(branch, value, path).length === 0);
      if (matching.length !== 1) {
        issues.push({ path, detail: matching.length === 0 ? "no union branch accepts the value" : "more than one union branch accepts the value" });
      }
      return issues;
    }
    case "const": {
      if (canonicalize(value) !== scalarKey((schema as { const: Scalar }).const)) {
        issues.push({ path, detail: `expected const ${scalarKey((schema as { const: Scalar }).const)}` });
      }
      return issues;
    }
    case "enum": {
      const allowed = new Set((schema as { enum: Scalar[] }).enum.map(scalarKey));
      if (!allowed.has(canonicalize(value))) issues.push({ path, detail: "value is not an enum member" });
      return issues;
    }
    case "object": {
      if (!isPlainRecord(value)) {
        issues.push({ path, detail: "expected an object" });
        return issues;
      }
      const objectSchema = schema as ObjectSchema;
      const keys = Object.keys(value);
      if (keys.length > PROTOCOL_LIMITS.propertiesPerObject) {
        issues.push({ path, detail: `object has more than ${PROTOCOL_LIMITS.propertiesPerObject} properties` });
      }
      for (const key of keys) {
        if (!(key in objectSchema.properties)) {
          issues.push({ path: `${path}/${escapePointer(key)}`, detail: `property "${key}" is not declared by the closed schema` });
        }
      }
      for (const key of objectSchema.required) {
        if (!(key in value)) issues.push({ path: `${path}/${escapePointer(key)}`, detail: `required property "${key}" is missing` });
      }
      for (const key of keys) {
        const property = objectSchema.properties[key];
        if (property === undefined) continue;
        issues.push(...validateValue(property, (value as { [key: string]: JsonValue })[key] as JsonValue, `${path}/${escapePointer(key)}`));
      }
      return issues;
    }
    case "array": {
      if (!Array.isArray(value)) {
        issues.push({ path, detail: "expected an array" });
        return issues;
      }
      const arraySchema = schema as { items: Schema; minItems?: number; maxItems: number };
      const minItems = arraySchema.minItems ?? 0;
      if (value.length < minItems) issues.push({ path, detail: `expected at least ${minItems} items` });
      if (value.length > arraySchema.maxItems) issues.push({ path, detail: `expected at most ${arraySchema.maxItems} items` });
      for (const [index, item] of value.entries()) {
        issues.push(...validateValue(arraySchema.items, item, `${path}/${index}`));
      }
      return issues;
    }
    case "string": {
      if (typeof value !== "string") {
        issues.push({ path, detail: "expected a string" });
        return issues;
      }
      const stringSchema = schema as { minLength?: number; maxLength: number };
      const length = [...value].length;
      if (length < (stringSchema.minLength ?? 0)) issues.push({ path, detail: `string shorter than ${stringSchema.minLength ?? 0}` });
      if (length > stringSchema.maxLength) issues.push({ path, detail: `string longer than ${stringSchema.maxLength}` });
      return issues;
    }
    case "number":
    case "integer": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        issues.push({ path, detail: "expected a finite number" });
        return issues;
      }
      if (kind === "integer" && !Number.isInteger(value)) {
        issues.push({ path, detail: "expected an integer" });
        return issues;
      }
      const numeric = schema as { minimum: number; maximum: number };
      if (value < numeric.minimum || value > numeric.maximum) {
        issues.push({ path, detail: `number outside ${numeric.minimum}..${numeric.maximum}` });
      }
      return issues;
    }
    case "boolean":
      if (typeof value !== "boolean") issues.push({ path, detail: "expected a boolean" });
      return issues;
    case "null":
      if (value !== null) issues.push({ path, detail: "expected null" });
      return issues;
    default:
      issues.push({ path, detail: "unreachable schema kind" });
      return issues;
  }
}

// ---------------------------------------------------------------------------
// Closed document branches (spec §5, §6)
// ---------------------------------------------------------------------------

/** The contract table a nested slot branch resolves against. */
export interface ContractLookup {
  get(id: string): Contract | undefined;
}

export function lookupOf(contracts: readonly Contract[]): ContractLookup {
  const byId = new Map(contracts.map((contract) => [contract.id, contract]));
  return { get: (id: string) => byId.get(id) };
}

/**
 * How many nested instance levels the PUBLISHED slot branches describe.
 *
 * WHY A BOUND AND NOT THE FULL RECURSION
 * `SlotChild ::= Component | String` (spec §5) is recursive, and the closed
 * subset of spec §4 has no `$ref`; spec §3 also forbids recursive expansion of
 * the component-reference graph. A published schema is therefore a projection
 * of that recursion, cut at a stated depth, and the gate — which walks the plan
 * instance by instance — is the authority beyond it. Every branch that IS
 * emitted is a complete instance, never an identity stub.
 */
export const SLOT_INSTANCE_DEPTH = 3;

const MAX_TEXT_SCALARS = PROTOCOL_LIMITS.stringScalars;
const MAX_NAME_SCALARS = 128;

function closedObject(properties: { [key: string]: Schema }, required: string[]): ObjectSchema {
  return { type: "object", additionalProperties: false, properties, required: sortedStrings(required) };
}

function stringSchema(maxLength: number, minLength = 0): Schema {
  return minLength > 0 ? { type: "string", minLength, maxLength } : { type: "string", maxLength };
}

/** The closed literal value schema: a literal must fit the destination. */
function valueSourceSchema(signal: SignalDeclaration): Schema {
  const fromEvent: ObjectSchema = closedObject({ from: { const: "event" } }, ["from"]);
  const fromEventField: ObjectSchema = closedObject(
    { from: { const: "event" }, field: stringSchema(MAX_NAME_SCALARS, 1) },
    ["from", "field"],
  );
  const fromState: ObjectSchema = closedObject({ from: { const: "state" }, name: stringSchema(MAX_NAME_SCALARS, 1) }, [
    "from",
    "name",
  ]);
  const fromLiteral: ObjectSchema = closedObject({ from: { const: "literal" }, value: signal.schema }, [
    "from",
    "value",
  ]);
  return { oneOf: sortByJcs<NonUnionSchema>([fromEvent, fromEventField, fromState, fromLiteral]) };
}

/**
 * The action branches an event declaration permits, one closed object each.
 * A branch exists only when the contract declares it: there is no generic
 * "action" fallback, so an undeclared target is refused structurally.
 */
function actionBranches(contract: Contract, eventName: string): NonUnionSchema[] {
  const event = (contract.events ?? []).find((candidate) => candidate.name === eventName);
  const signals = new Map((contract.signals ?? []).map((signal) => [signal.name, signal]));
  const branches: NonUnionSchema[] = [];
  for (const permission of event?.actions ?? []) {
    if (permission.action === "navigateAnchor") {
      branches.push(closedObject({ action: { const: "navigateAnchor" }, anchor: stringSchema(MAX_NAME_SCALARS, 2) }, ["action", "anchor"]));
      continue;
    }
    if (permission.action === "exportComments") {
      branches.push(
        closedObject({ action: { const: "exportComments" }, format: { enum: ["json", "yaml"] } }, ["action", "format"]),
      );
      continue;
    }
    const signal = signals.get(permission.state);
    if (signal === undefined) continue;
    if (permission.action === "toggle") {
      branches.push(closedObject({ action: { const: "toggle" }, state: { const: signal.name } }, ["action", "state"]));
      continue;
    }
    branches.push(
      closedObject(
        { action: { const: permission.action }, state: { const: signal.name }, value: valueSourceSchema(signal) },
        ["action", "state", "value"],
      ),
    );
  }
  return branches;
}

/** The closed `props` schema of one component branch. */
export function propsEnvelopeSchema(contract: Contract): ObjectSchema {
  const properties: { [key: string]: Schema } = { values: contract.propsSchema };
  const required: string[] = ["values"];
  const signals = contract.signals ?? [];
  if (signals.length > 0) {
    const stateProperties: { [key: string]: Schema } = {};
    for (const signal of [...signals].sort((left, right) => (left.name < right.name ? -1 : 1))) {
      stateProperties[signal.name] = signal.schema;
    }
    properties.state = closedObject(stateProperties, Object.keys(stateProperties).sort());
    required.push("state");
  }
  const events = contract.events ?? [];
  if (events.length > 0) {
    const onProperties: { [key: string]: Schema } = {};
    for (const event of [...events].sort((left, right) => (left.name < right.name ? -1 : 1))) {
      const branches = sortByJcs(actionBranches(contract, event.name));
      if (branches.length === 1) onProperties[event.name] = branches[0] as Schema;
      else if (branches.length > 1) onProperties[event.name] = { oneOf: branches };
    }
    properties.on = closedObject(onProperties, []);
  }
  return closedObject(properties, required);
}

/**
 * One complete `Component` instance of `contract` (spec §5), closed at every
 * level. `remaining` is the number of further nested instance levels the
 * branch describes; at zero the `slots` member is not declared, which is the
 * documented cut of `SLOT_INSTANCE_DEPTH` rather than an open fallback.
 */
export function componentInstanceSchema(contract: Contract, registry: ContractLookup, remaining: number): ObjectSchema {
  const properties: { [key: string]: Schema } = {
    kind: { const: "component" },
    id: stringSchema(MAX_NAME_SCALARS, 1),
    // A component reference is admitted in both forms (spec §1, review P1-5):
    // the canonical id and its derived `ui://` resource id, in §2.4 order.
    component: { enum: [contract.id, resourceIdOf(contract.id)].sort() },
    contractDigest: { const: contract.contractDigest },
    props: propsEnvelopeSchema(contract),
  };
  const required = ["kind", "id", "component", "contractDigest", "props"];
  if ((contract.slots ?? []).length > 0 && remaining > 0) {
    properties.slots = deriveSlotsSchema(contract, registry, remaining);
    if ((contract.slots ?? []).some((slot) => slot.min > 0)) required.push("slots");
  }
  properties.caption = stringSchema(MAX_TEXT_SCALARS);
  properties.alt = stringSchema(MAX_TEXT_SCALARS);
  properties.accessibleName = stringSchema(MAX_TEXT_SCALARS);
  return closedObject(properties, required);
}

/**
 * The closed `slots` schema of one contract, one property per declared slot.
 *
 * WHAT THE ITEM UNION SAYS
 * `SlotChild ::= Component | String`: a declared child is a COMPLETE instance
 * of that child's own branch (identity, pinned digest, its props envelope, its
 * accessibility strings), and text is a plain JSON string — the normative wire
 * form, not a `{kind:"text"}` node the spec never defines. The union is
 * discriminated by `component` constants, so a child the contract did not
 * declare is refused structurally, with no permissive fallback.
 */
export function deriveSlotsSchema(
  contract: Contract,
  registry: ContractLookup = lookupOf([contract]),
  remaining = SLOT_INSTANCE_DEPTH,
): ObjectSchema {
  const properties: { [key: string]: Schema } = {};
  const required: string[] = [];
  for (const slot of contract.slots ?? []) {
    properties[slot.name] = slotItemArray(slot, registry, remaining);
    if (slot.min > 0) required.push(slot.name);
  }
  return closedObject(properties, required);
}

function slotItemArray(slot: SlotDeclaration, registry: ContractLookup, remaining: number): Schema {
  const branches: NonUnionSchema[] = [];
  for (const childId of sortedStrings([...new Set(slot.children)])) {
    const child = registry.get(childId);
    if (child === undefined) throw new Error(`slot ${slot.name} declares ${childId}, absent from the contract table`);
    branches.push(componentInstanceSchema(child, registry, remaining - 1));
  }
  if (slot.text) branches.push(stringSchema(MAX_TEXT_SCALARS) as NonUnionSchema);
  const items: Schema = branches.length === 1 ? (branches[0] as NonUnionSchema) : ({ oneOf: sortByJcs(branches) } as UnionSchema);
  return {
    type: "array",
    maxItems: slot.max,
    ...(slot.min > 0 ? { minItems: slot.min } : {}),
    items,
  };
}

/** The closed v2.1 `component` section schema of one contract branch. */
export function sectionSchema(
  contract: Contract,
  registry: ContractLookup = lookupOf([contract]),
  remaining = SLOT_INSTANCE_DEPTH,
): ObjectSchema {
  return componentInstanceSchema(contract, registry, remaining);
}

/** Ordinal (locale-free) comparison used for every canonical array order. */
export function compareOrdinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function isObjectSchema(schema: Schema): schema is ObjectSchema {
  return schemaKind(schema) === "object";
}

/**
 * `propsSchema` MUST accept object values only (spec §4). A union is admitted
 * when every branch does, so a discriminated object union is legal and a union
 * with a string or array branch is not.
 */
export function acceptsOnlyObjects(schema: Schema): boolean {
  const kind = schemaKind(schema);
  if (kind === "object") return true;
  if (kind === "oneOf") return (schema as UnionSchema).oneOf.every((branch) => acceptsOnlyObjects(branch));
  return false;
}
