import { canonicalBytes } from "@sentropic/diagram-core";
import type { Schema } from "./contract.js";

type Code = "codec-input-missing" | "codec-input-invalid" | "codec-contract-unsupported" | "codec-frame-unsupported";
export type Refusal = {
  readonly status: "refused";
  readonly diagnostics: readonly [{ kind: "refused"; code: Code; path: string; message: string }];
};

class Invalid extends Error {
  constructor(readonly path: string, message: string, readonly code: Code) { super(message); }
}

export function check(ok: unknown, path: string, message: string, code: Code = "codec-input-invalid"): asserts ok {
  if (!ok) throw new Invalid(path, message, code);
}

export function checked<T>(read: () => T): T | Refusal {
  try {
    return read();
  } catch (error) {
    const { path, message, code } = error instanceof Invalid ? error :
      new Invalid("shapes", "Invalid JSON data or incomplete projection", "codec-input-invalid");
    return { status: "refused", diagnostics: [{ kind: "refused", path, message, code }] };
  }
}

// Scan escaped strings as single tokens. JSON.parse checks the full grammar
// afterwards, once we know it cannot discard a duplicate (even an escaped key).
function parse(text: string): unknown {
  const stack: Set<string>[] = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}]/g)) {
    const token = match[0];
    if (token === "{") stack.push(new Set());
    else if (token === "}") stack.pop();
    else if (/^\s*:/.test(text.slice(match.index! + token.length))) {
      const key = JSON.parse(token) as string;
      const keys = stack.at(-1);
      check(keys && !keys.has(key), "shapes", "Duplicate JSON key");
      keys.add(key);
    }
  }
  return JSON.parse(text);
}

export function snapshot(value: unknown, path: string): unknown {
  try {
    // Core rejects accessors, sparse arrays, cycles, non-finite numbers and
    // malformed UTF-16. Keep the checked data independent of caller mutations.
    return JSON.parse(canonicalBytes(value));
  } catch {
    throw new Invalid(path, "Expected finite canonical JSON data", "codec-input-invalid");
  }
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readShapes(value: unknown): Record<string, unknown> {
  check(value !== undefined && value !== null, "shapes", "Missing shapes", "codec-input-missing");
  const data = snapshot(typeof value === "string" ? parse(value) : value, "shapes");
  check(record(data), "shapes", "Expected an object");
  return data;
}

export function validate(schema: Schema, value: unknown, path: string): void {
  switch (schema.type) {
    case "object":
      check(record(value), path, "Expected a record");
      if (schema.additionalProperties === false) {
        for (const key of schema.required) check(Object.hasOwn(value, key), path + "." + key, "Missing field");
        for (const [key, child] of Object.entries(value)) {
          check(Object.hasOwn(schema.properties, key), path + "." + key, "Unexpected field");
          validate(schema.properties[key]!, child, path + "." + key);
        }
      } else {
        for (const [key, child] of Object.entries(value)) {
          validate(schema.propertyNames, key, path);
          validate(schema.additionalProperties, child, path + "." + key);
        }
      }
      break;
    case "array":
      check(Array.isArray(value) && value.length >= schema.minItems, path, "Expected a dock-to-dock point list");
      value.forEach((item, i) => validate(schema.items, item, path + "[" + i + "]"));
      break;
    case "string":
      check(typeof value === "string" && (!schema.pattern || new RegExp(schema.pattern).test(value)) &&
        (!schema.enum || schema.enum.includes(value)) && (schema.const === undefined || value === schema.const),
      path, "Unexpected string or vocabulary value");
      break;
    case "number":
      check(typeof value === "number" && Number.isFinite(value) &&
        (schema.exclusiveMinimum === undefined || value > schema.exclusiveMinimum), path, "Invalid dimension or coordinate");
  }
}
