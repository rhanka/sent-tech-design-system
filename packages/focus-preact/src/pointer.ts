/**
 * RFC 6901 over declared own properties (spec §7.2).
 *
 * Kept in its own module because three callers need the same walk and must not
 * disagree: the gate's relational checks, the asset resolver, and the closure
 * verifier. It never indexes an array (§7.2 forbids the notation) and never
 * reads an inherited property.
 */

import type { JsonValue } from "./canonical.js";

export function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function resolvePointer(root: JsonValue, pointer: string): { found: boolean; value: JsonValue } {
  if (pointer === "") return { found: true, value: root };
  if (!pointer.startsWith("/")) return { found: false, value: null };
  let current: JsonValue = root;
  for (const raw of pointer.slice(1).split("/")) {
    if (/~(?![01])/.test(raw)) return { found: false, value: null };
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, token)) return { found: false, value: null };
    current = current[token] as JsonValue;
  }
  return { found: true, value: current };
}
