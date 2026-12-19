import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// JSON.parse would silently keep the last occurrence. Check decoded names within
// each object first, leaving grammar validation to the native parser.
export function parseJson(text) {
  const objects = [];
  for (const [token, quoted, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")\s*(:)?|[{}]/g)) {
    if (token === "{") objects.push(new Set());
    if (token === "}") objects.pop();
    if (quoted && colon) {
      const key = JSON.parse(quoted);
      const keys = objects.at(-1);
      if (keys?.has(key)) throw new Error(`Duplicate JSON key: ${key}`);
      keys?.add(key);
    }
  }
  return JSON.parse(text);
}

export const readJson = (file) => parseJson(readFileSync(file, "utf8"));

// RFC 8785, independent of Core's build order. verify-office checks both implementations.
export function canonical(value, active = new Set()) {
  if (typeof value === "string" && !value.isWellFormed()) throw new Error("Invalid Unicode");
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Non-finite number");
  if (value === null || ["number", "boolean", "string"].includes(typeof value)) return JSON.stringify(value);
  if (typeof value !== "object" || active.has(value)) throw new Error("Invalid JSON value");

  const array = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) {
    throw new Error("Inherited JSON properties");
  }
  active.add(value);
  const keys = Reflect.ownKeys(value).filter((key) => !(array && key === "length"));
  if (array && (keys.length !== value.length || keys.some((key, i) => key !== String(i)))) {
    throw new Error("Invalid JSON array");
  }
  if (!array) keys.sort();
  const parts = keys.map((key) => {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !property.enumerable || !("value" in property)) {
      throw new Error("Invalid JSON property");
    }
    return (array ? "" : canonical(key) + ":") + canonical(property.value, active);
  });
  active.delete(value);
  return array ? `[${parts.join(",")}]` : `{${parts.join(",")}}`;
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const digest = (value) => sha256(canonical(value));
