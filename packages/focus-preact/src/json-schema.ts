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
import { canonicalize, escapePointer } from "./canonical.js";
import type { Refusal } from "./codes.js";
import type {
  Contract,
  NonUnionSchema,
  ObjectSchema,
  Schema,
  Scalar,
  SlotDeclaration,
} from "./types.js";
import { PROTOCOL_LIMITS } from "./types.js";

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
      }
      for (const key of Object.keys(schema.properties)) {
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

/**
 * The closed `slots` schema of one contract: one property per declared slot,
 * `additionalProperties:false` at every level, cardinality carried by
 * minItems/maxItems.
 *
 * WHAT THE ITEM UNION SAYS
 * A slot item is a component identity or a text node. Component identity is
 * closed by `const` discriminants, so the schema itself refuses a child the
 * contract did not declare. The nested section's OWN payload is validated by
 * the gate against that child's `(component, contractDigest)` branch (spec §5,
 * "Nested component"), which is what keeps the expansion finite: the closed
 * subset has no `$ref`, so a depth-8 document schema would otherwise duplicate
 * the whole catalogue once per path.
 */
export function deriveSlotsSchema(contract: Contract): ObjectSchema {
  const properties: { [key: string]: Schema } = {};
  const required: string[] = [];
  for (const slot of contract.slots ?? []) {
    properties[slot.name] = slotItemArray(slot);
    if (slot.min > 0) required.push(slot.name);
  }
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: required.sort(compareOrdinal),
  };
}

function slotItemArray(slot: SlotDeclaration): Schema {
  const identities = [...new Set(slot.children)].sort(compareOrdinal);
  const componentBranch: ObjectSchema = {
    type: "object",
    additionalProperties: false,
    properties: {
      kind: { const: "component" },
      component: { enum: identities },
    },
    required: ["kind", "component"],
  };
  const items: Schema = slot.text
    ? {
        oneOf: [
          componentBranch,
          {
            type: "object",
            additionalProperties: false,
            properties: {
              kind: { const: "text" },
              text: { type: "string", minLength: 0, maxLength: PROTOCOL_LIMITS.stringScalars },
            },
            required: ["kind", "text"],
          },
        ],
      }
    : componentBranch;
  return {
    type: "array",
    maxItems: slot.max,
    ...(slot.min > 0 ? { minItems: slot.min } : {}),
    items,
  };
}

/** Ordinal (locale-free) comparison used for every canonical array order. */
export function compareOrdinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function isObjectSchema(schema: Schema): schema is ObjectSchema {
  return schemaKind(schema) === "object";
}
