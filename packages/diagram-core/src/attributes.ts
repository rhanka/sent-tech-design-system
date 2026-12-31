/**
 * Typed attributes. SPEC 3.3: "attributs typés selon le schéma du profil
 * (quantité+unité, énumération, référence, texte, date, booléen, collection
 * bornée) - jamais un dictionnaire libre."
 *
 * Two consequences that shape everything below:
 *   - a VALUE carries its kind, so a number is never silently read as a
 *     quantity: a quantity without a unit is `quantity-unit-missing`, which is
 *     one of the nine named rejected cases;
 *   - a SCHEMA is required to read a value. There is no "any attribute"
 *     escape. Content a profile does not declare is not an attribute; it is an
 *     extension (see extensions in `document.ts`), preserved with its hash and
 *     never promoted to a business fact (decision D3-C).
 */

import { type Diagnostic, diagnostic } from "./diagnostics.js";
import { isExportableLocalId, type RefKind, refKindOf } from "./refs.js";

declare const __ST_FOCUS_DOSSIER__: boolean;

export type ScalarAttributeKind = "text" | "boolean" | "date" | "quantity" | "enum" | "reference" | "external-reference";
export type AttributeKind = ScalarAttributeKind | "collection" | "struct";

const SCALAR_ATTRIBUTE_KINDS: ReadonlySet<string> = new Set([
  "text", "boolean", "date", "quantity", "enum", "reference", "external-reference",
]);

/** True when `kind` is one of the scalar attribute kinds admissible inside a collection. */
export function isScalarAttributeKind(kind: unknown): kind is ScalarAttributeKind {
  return typeof kind === "string" && SCALAR_ATTRIBUTE_KINDS.has(kind);
}

export type ScalarAttributeValue =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "boolean"; readonly value: boolean }
  /** ISO-8601 calendar date or date-time, as text. No date object: the model stays serialisable. */
  | { readonly kind: "date"; readonly value: string }
  /** A magnitude AND its unit. Neither half is optional. */
  | { readonly kind: "quantity"; readonly value: number; readonly unit: string }
  | { readonly kind: "enum"; readonly value: string }
  /** A raw reference string; the namespace it must carry is declared by the schema. */
  | { readonly kind: "reference"; readonly value: string }
  | { readonly kind: "external-reference"; readonly namespace: string; readonly local: string };

export type AttributeValue =
  | ScalarAttributeValue
  | StructAttributeValue
  | { readonly kind: "collection"; readonly items: readonly ScalarAttributeValue[] };

/**
 * A structured value (K6 carrier). `type` names a profile-declared structured
 * type; `fields` carries the nested attribute values, validated against that
 * type's declared field schemas. It has no entity identity: an entity record
 * can never instantiate an abstract structured type.
 */
export type StructAttributeValue = {
  readonly kind: "struct";
  readonly type: string;
  readonly fields: Readonly<Record<string, AttributeValue>>;
};

export type TextSchema = {
  readonly kind: "text";
  readonly maxLength?: number;
  /** Minimum length. A present value below it is refused (pattern "min-length"). */
  readonly minLength?: number;
  /** Anchored ASCII RegExp source, no flags. `patternName` is required with it. */
  readonly pattern?: string;
  readonly patternName?: string;
};

export type QuantitySchema = {
  readonly kind: "quantity";
  readonly units: readonly string[];
  /** When true, only integers validate; a fraction is refused. */
  readonly integer?: boolean;
  readonly min?: number;
  readonly max?: number;
};

export type ReferenceSchema = {
  readonly kind: "reference";
  /** Allowed entity families, or allowed relation types for a relation-only slot. */
  readonly targetTypes?: readonly string[];
  /** K3: when true, an `external-reference` QName value is also accepted here. */
  readonly allowExternal?: boolean;
} & (
  | { readonly refKind: RefKind }
  | { readonly refKind: "entity-or-relation"; readonly relationTargetTypes: readonly string[] }
);

export type ExternalReferenceSchema = { readonly kind: "external-reference" };

/** A structured-value slot (K6 carrier): only the named types are allowed here. */
export type StructSchema = {
  readonly kind: "struct";
  readonly targetTypes: readonly string[];
};

export type ScalarSchema =
  | TextSchema
  | { readonly kind: "boolean" }
  | { readonly kind: "date" }
  /** The units a quantity may use. A one-unit list is how a profile pins a unit. */
  | QuantitySchema
  | { readonly kind: "enum"; readonly values: readonly string[] }
  | ReferenceSchema
  | ExternalReferenceSchema;

/**
 * A collection is ALWAYS bounded: `maxItems` is required, because "collection
 * bornée" is the contract and an unbounded list is how a schema becomes a bag.
 */
export type CollectionSchema = {
  readonly kind: "collection";
  readonly item: ScalarSchema;
  readonly maxItems: number;
  readonly minItems?: number;
};

export type AttributeSchema = { readonly name: string; readonly required?: boolean; readonly supplants?: string } & (
  | ScalarSchema
  | CollectionSchema
  | StructSchema
);

/** A schema pattern that fails to compile is a qualification refusal, not a value verdict. */
function matchesPattern(source: string, value: string): boolean {
  try {
    return new RegExp(source).test(value);
  } catch {
    return true;
  }
}

/** ISO-8601 date or date-time, with optional offset. Deliberately strict. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

function isRealDate(text: string): boolean {
  if (!ISO_8601.test(text)) return false;
  // Rejects 2026-02-30: the regexp only proves the shape.
  const [year, month, day] = text.slice(0, 10).split("-").map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

function validateScalar(
  schema: ScalarSchema,
  value: ScalarAttributeValue,
  path: string,
  attributeName: string,
): readonly Diagnostic[] {
  if (value.kind === "external-reference" && (schema.kind === "external-reference" || (schema.kind === "reference" && schema.allowExternal === true))) {
    if (
      typeof value.namespace !== "string" ||
      value.namespace.length === 0 ||
      typeof value.local !== "string" ||
      !isExportableLocalId(value.local)
    ) {
      return [diagnostic({ code: "malformed-ref", path, message: "external-reference requires a non-empty namespace URI and an XML NCName local name" })];
    }
    return [];
  }
  if (value.kind !== schema.kind) {
    return [
      diagnostic({
        code: "attribute-type-mismatch",
        path,
        message: `expected a ${schema.kind} value, got ${value.kind}`,
        details: { expectedKind: schema.kind, seenKind: value.kind },
      }),
    ];
  }

  switch (schema.kind) {
    case "text": {
      const text = (value as { readonly value: string }).value;
      if (schema.maxLength !== undefined && text.length > schema.maxLength) {
        return [
          diagnostic({
            code: "text-too-long",
            path,
            message: `text is ${text.length} characters, the schema allows ${schema.maxLength}`,
            details: { length: text.length, maxLength: schema.maxLength },
          }),
        ];
      }
      // M3 §5.8: maxLength first (retained), then one pattern failure.
      if (schema.minLength !== undefined && text.length < schema.minLength) {
        return [
          diagnostic({
            code: "text-pattern-mismatch",
            path,
            message: `value is shorter than the minimum length for ${attributeName}`,
            refs: [],
            details: { pattern: "min-length", length: text.length, minLength: schema.minLength },
          }),
        ];
      }
      if (schema.pattern !== undefined && !matchesPattern(schema.pattern, text)) {
        return [
          diagnostic({
            code: "text-pattern-mismatch",
            path,
            message: `value does not match the ${schema.patternName as string} grammar`,
            refs: [],
            details:
              schema.maxLength === undefined
                ? { pattern: schema.patternName as string, length: text.length }
                : { pattern: schema.patternName as string, length: text.length, maxLength: schema.maxLength },
          }),
        ];
      }
      return [];
    }
    case "boolean":
      return [];
    case "date": {
      const text = (value as { readonly value: string }).value;
      if (!isRealDate(text)) {
        return [
          diagnostic({
            code: "date-not-iso8601",
            path,
            message: `${JSON.stringify(text)} is not an ISO-8601 date or date-time`,
          }),
        ];
      }
      return [];
    }
    case "quantity": {
      const quantity = value as { readonly value: number; readonly unit?: string };
      const diagnostics: Diagnostic[] = [];
      // Order matters: report the missing unit even when the magnitude is also
      // wrong, because the unit is the named rejected case.
      if (typeof quantity.unit !== "string" || quantity.unit.length === 0) {
        diagnostics.push(
          diagnostic({
            code: "quantity-unit-missing",
            path,
            message: "a quantity carries a unit; none was given",
            details: { allowedUnits: schema.units.join(",") },
          }),
        );
      } else if (!schema.units.includes(quantity.unit)) {
        diagnostics.push(
          diagnostic({
            code: "quantity-unit-not-allowed",
            path,
            message: `unit ${JSON.stringify(quantity.unit)} is not one of ${schema.units.join(", ")}`,
            details: { unit: quantity.unit, allowedUnits: schema.units.join(",") },
          }),
        );
      }
      if (!Number.isFinite(quantity.value)) {
        diagnostics.push(
          diagnostic({
            code: "value-not-finite",
            path,
            message: `quantity magnitude is not finite (${String(quantity.value)})`,
          }),
        );
      }
      // M3 §5.8: the retained kind/finiteness/unit checks keep priority; then
      // one first new scalar failure in declared order.
      if (typeof quantity.value === "number" && Number.isFinite(quantity.value)) {
        if (schema.integer === true && !Number.isInteger(quantity.value)) {
          diagnostics.push(
            diagnostic({
              code: "quantity-not-integer",
              path,
              message: `value ${String(quantity.value)} is not an integer`,
              refs: [],
              details: { value: quantity.value, integer: "required" },
            }),
          );
        } else if (schema.min !== undefined && quantity.value < schema.min) {
          diagnostics.push(
            diagnostic({
              code: "quantity-below-min",
              path,
              message: `value ${String(quantity.value)} is below the minimum ${String(schema.min)}`,
              refs: [],
              details: { value: quantity.value, min: schema.min },
            }),
          );
        } else if (schema.max !== undefined && quantity.value > schema.max) {
          diagnostics.push(
            diagnostic({
              code: "quantity-above-max",
              path,
              message: `value ${String(quantity.value)} is above the maximum ${String(schema.max)}`,
              refs: [],
              details: { value: quantity.value, max: schema.max },
            }),
          );
        }
      }
      return diagnostics;
    }
    case "enum": {
      const text = (value as { readonly value: string }).value;
      if (!schema.values.includes(text)) {
        return [
          diagnostic({
            code: "enum-value-not-allowed",
            path,
            message: `${JSON.stringify(text)} is not one of ${schema.values.join(", ")}`,
            details: { value: text, allowedValues: schema.values.join(",") },
          }),
        ];
      }
      return [];
    }
    case "reference": {
      const raw = (value as { readonly value: string }).value;
      const seen = refKindOf(raw);
      if (seen === undefined) {
        return [
          diagnostic({
            code: "malformed-ref",
            path,
            message: `${JSON.stringify(raw)} carries no identity namespace`,
            details: { expectedKind: schema.refKind },
          }),
        ];
      }
      const mixed = (typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__) && schema.refKind === "entity-or-relation";
      const accepted = mixed ? seen === "entity" || seen === "relation" : seen === schema.refKind;
      if (!accepted) {
        return [
          diagnostic({
            code: "reference-type-mismatch",
            path,
            message: `expected a ${mixed ? "entity or relation" : schema.refKind} reference, got a ${seen} reference`,
            refs: [raw],
            details: { expectedKind: schema.refKind, seenKind: seen },
          }),
        ];
      }
      return [];
    }
    case "external-reference":
      return [];
    default: {
      const unexpectedKind = (schema as { readonly kind?: unknown }).kind;
      const seenKind = typeof unexpectedKind === "string" ? unexpectedKind : "unknown";
      return [
        diagnostic({
          code: "attribute-type-mismatch",
          path,
          message: `collection attribute ${attributeName} requires scalar items, got ${seenKind}`,
          details: { expectedKind: "scalar", seenKind },
        }),
      ];
    }
  }
}

/**
 * Validate ONE attribute value against its schema. Resolution of reference
 * values against the document is NOT done here (this module knows nothing about
 * documents); `validate.ts` resolves them and reports `dangling-reference`.
 */
export function validateAttributeValue(
  schema: AttributeSchema,
  value: AttributeValue,
  path: string,
): readonly Diagnostic[] {
  if (schema.kind === "collection") {
    const itemSchema = schema.item as { readonly kind?: unknown } | undefined;
    if (!isScalarAttributeKind(itemSchema?.kind)) {
      const seenKind = typeof itemSchema?.kind === "string" ? itemSchema.kind : "unknown";
      return [
        diagnostic({
          code: "attribute-type-mismatch",
          path,
          message: `collection attribute ${schema.name} requires scalar items, got ${seenKind}`,
          details: { expectedKind: "scalar", seenKind },
        }),
      ];
    }
    if (value.kind !== "collection") {
      return [
        diagnostic({
          code: "attribute-type-mismatch",
          path,
          message: `expected a collection of ${schema.item.kind}, got ${value.kind}`,
          details: { expectedKind: "collection", seenKind: value.kind },
        }),
      ];
    }
    if (!Array.isArray(value.items)) {
      return [
        diagnostic({
          code: "attribute-type-mismatch",
          path,
          message: `expected a collection items array for ${schema.name}`,
          details: { expectedKind: "collection", seenKind: typeof value.items },
        }),
      ];
    }
    const diagnostics: Diagnostic[] = [];
    const minItems = schema.minItems ?? 0;
    if (value.items.length > schema.maxItems) {
      diagnostics.push(
        diagnostic({
          code: "collection-bound-exceeded",
          path,
          message: `collection holds ${value.items.length} items, the bound is ${schema.maxItems}`,
          details: { bound: "max", items: value.items.length, maxItems: schema.maxItems },
        }),
      );
    }
    if (value.items.length < minItems) {
      diagnostics.push(
        diagnostic({
          code: "collection-bound-exceeded",
          path,
          message: `collection holds ${value.items.length} items, the minimum is ${minItems}`,
          details: { bound: "min", items: value.items.length, minItems },
        }),
      );
    }
    value.items.forEach((item, index) => {
      diagnostics.push(...validateScalar(schema.item, item, `${path}[${index}]`, schema.name));
    });
    return diagnostics;
  }

  if (value.kind === "collection") {
    return [
      diagnostic({
        code: "attribute-type-mismatch",
        path,
        message: `expected a ${schema.kind} value, got a collection`,
        details: { expectedKind: schema.kind, seenKind: "collection" },
      }),
    ];
  }

  if (schema.kind === "struct") {
    // Field validation needs the declared structured type, which lives in the
    // owning profile: `validate.ts` runs it. Here only the kind is checked, so
    // a struct in a scalar slot (and vice versa) is refused at the same stage.
    if (value.kind !== "struct") {
      return [
        diagnostic({
          code: "attribute-type-mismatch",
          path,
          message: `expected a struct value, got ${value.kind}`,
          details: { expectedKind: "struct", seenKind: value.kind },
        }),
      ];
    }
    return [];
  }

  if (value.kind === "struct") {
    return [
      diagnostic({
        code: "attribute-type-mismatch",
        path,
        message: `expected a ${schema.kind} value, got struct`,
        details: { expectedKind: schema.kind, seenKind: "struct" },
      }),
    ];
  }

  return validateScalar(schema, value, path, schema.name);
}

/** Every reference a value carries, with the namespace its schema requires. */
export function referencesOf(
  schema: AttributeSchema,
  value: AttributeValue,
): readonly { readonly raw: string; readonly refKind: RefKind; readonly index?: number }[] {
  const slot = schema.kind === "collection" ? schema.item : schema;
  if (slot?.kind !== "reference") return [];
  const found: { raw: string; refKind: RefKind; index?: number }[] = [];
  const add = (item: ScalarAttributeValue, index?: number) => {
    if (item.kind !== "reference") return;
    let refKind: RefKind | undefined;
    if (slot.refKind === "entity-or-relation") {
      if (typeof __ST_FOCUS_DOSSIER__ !== "undefined" && __ST_FOCUS_DOSSIER__) return;
      const kind = refKindOf(item.value);
      if (kind !== "entity" && kind !== "relation") return;
      refKind = kind;
    } else refKind = slot.refKind;
    if (refKind !== undefined) found.push(index === undefined ? { raw: item.value, refKind } : { raw: item.value, refKind, index });
  };
  if (schema.kind === "collection") {
    if (value.kind === "collection" && Array.isArray(value.items)) value.items.forEach(add);
  } else if (value.kind === "reference") {
    add(value);
  }
  return found;
}

/** Every external-reference a value carries, with collection indices when applicable. */
export function externalReferencesOf(
  schema: AttributeSchema,
  value: AttributeValue,
): readonly { readonly namespace: string; readonly local: string; readonly index?: number }[] {
  const slot = schema.kind === "collection" ? schema.item : schema;
  const admitsExternal =
    slot.kind === "external-reference" || (slot.kind === "reference" && slot.allowExternal === true);
  if (!admitsExternal) return [];
  const isValidExternal = (
    item: ScalarAttributeValue,
  ): item is { readonly kind: "external-reference"; readonly namespace: string; readonly local: string } =>
    item.kind === "external-reference" &&
    typeof item.namespace === "string" &&
    item.namespace.length > 0 &&
    isExportableLocalId(item.local);
  if (schema.kind === "collection" && value.kind === "collection" && Array.isArray(value.items)) {
    return value.items.flatMap((item, index) =>
      isValidExternal(item) ? [{ namespace: item.namespace, local: item.local, index }] : [],
    );
  }
  if (value.kind === "collection" || value.kind === "struct") return [];
  return isValidExternal(value) ? [{ namespace: value.namespace, local: value.local }] : [];
}

/** Convenience constructors, so fixtures and tests read as data, not as casts. */
export const text = (value: string): AttributeValue => ({ kind: "text", value });
export const boolean = (value: boolean): AttributeValue => ({ kind: "boolean", value });
export const date = (value: string): AttributeValue => ({ kind: "date", value });
export const quantity = (value: number, unit: string): AttributeValue => ({ kind: "quantity", value, unit });
export const enumeration = (value: string): AttributeValue => ({ kind: "enum", value });
export const reference = (value: string): AttributeValue => ({ kind: "reference", value });
export const externalReference = (namespace: string, local: string): AttributeValue => ({ kind: "external-reference", namespace, local });
export const collection = (items: readonly ScalarAttributeValue[]): AttributeValue => ({ kind: "collection", items });
export const structValue = (type: string, fields: Readonly<Record<string, AttributeValue>>): AttributeValue => ({
  kind: "struct",
  type,
  fields,
});
