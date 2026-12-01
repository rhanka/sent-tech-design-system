// Byte contract for L1a: H, J, F, sourceDigest, inputKey, outputDigest.
// Follows the frozen wire: SHA-256 hex, RFC 8785 canonical JSON in UTF-8,
// stable F framing, exact 8-field inputKey with no host/tenant/filename bytes.

const textEncoder = new TextEncoder();

function isWellFormedString(value: string): boolean {
  const candidate = value as string & { isWellFormed?: () => boolean };
  if (typeof candidate.isWellFormed === "function") return candidate.isWellFormed();
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (Number.isNaN(next) || next < 0xdc00 || next > 0xdfff) return false;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function assertWellFormed(value: string, what: string): void {
  if (!isWellFormedString(value)) throw new Error(`${what} is ill-formed`);
}

export function isHex64(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/** H(bytes): SHA-256 rendered as 64 lowercase hex ASCII chars. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function canonicalize(value: unknown, path: string): JsonValue {
  if (value === null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`J rejects non-finite number at ${path}`);
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === "string") {
    assertWellFormed(value, `J string at ${path || "root"}`);
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => canonicalize(item, `${path}[${index}]`));
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const out: Record<string, JsonValue> = {};
    for (const [key, item] of sorted) {
      assertWellFormed(key, `J object key at ${path || "root"}`);
      out[key] = canonicalize(item, path ? `${path}.${key}` : key);
    }
    return out;
  }
  throw new Error(`J rejects value at ${path || "root"}`);
}

/** J(value): RFC 8785 canonical JSON encoded in UTF-8, no BOM or trailing newline. */
export function canonicalJsonBytes(value: unknown): Uint8Array {
  const canonical = canonicalize(value, "");
  return textEncoder.encode(JSON.stringify(canonical));
}

export type FileEntry = readonly [path: string, content: Uint8Array];

const PATH_PATTERN = /^[\x21-\x7E]+(?:\/[\x21-\x7E]+)*$/;

function pathBytes(path: string): Uint8Array {
  assertWellFormed(path, "file path");
  if (path.length === 0) throw new Error("empty file path");
  if (path.includes("\\")) throw new Error(`backslashes rejected in path ${path}`);
  if (path.startsWith("/")) throw new Error(`absolute path rejected: ${path}`);
  if (!PATH_PATTERN.test(path)) throw new Error(`invalid path characters: ${path}`);
  for (const segment of path.split("/")) {
    if (segment.length === 0) throw new Error(`empty path segment in ${path}`);
    if (segment === "." || segment === "..") throw new Error(`dot segment in ${path}`);
  }
  return textEncoder.encode(path);
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const x = a[index] as number;
    const y = b[index] as number;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

/**
 * F(files): stable framing for trees and emitted outputs.
 * Sorts entries by unsigned path bytes. Lengths count bytes.
 */
export function frameFiles(entries: readonly FileEntry[]): Uint8Array {
  const seen = new Set<string>();
  const keyed = entries.map(([path, content]) => {
    if (typeof path !== "string") throw new Error("file path must be a string");
    if (!(content instanceof Uint8Array)) throw new Error(`content of ${path} must be bytes`);
    if (seen.has(path)) throw new Error(`duplicate path: ${path}`);
    seen.add(path);
    const encoded = pathBytes(path);
    if (encoded.length > 0xffffffff) throw new Error(`path length overflow: ${path}`);
    if (!Number.isSafeInteger(content.length) || content.length < 0) {
      throw new Error(`content length overflow: ${path}`);
    }
    if (BigInt(content.length) > 0xffffffffffffffffn) throw new Error(`content length overflow: ${path}`);
    return { path, content, encoded };
  });
  keyed.sort((a, b) => compareBytes(a.encoded, b.encoded));

  let total = 4;
  for (const entry of keyed) {
    total += 4 + entry.encoded.length + 8 + entry.content.length;
  }
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(0, keyed.length, false);
  let offset = 4;
  for (const entry of keyed) {
    view.setUint32(offset, entry.encoded.length, false);
    offset += 4;
    out.set(entry.encoded, offset);
    offset += entry.encoded.length;
    view.setBigUint64(offset, BigInt(entry.content.length), false);
    offset += 8;
    out.set(entry.content, offset);
    offset += entry.content.length;
  }
  return out;
}

/** sourceDigest = H(UTF8(source)). Preserves BOM, CRLF, final newline and form. */
export async function sourceDigestOf(source: string): Promise<string> {
  if (typeof source !== "string") throw new Error("source must be a string");
  assertWellFormed(source, "source");
  return sha256Hex(textEncoder.encode(source));
}

const INPUT_KEY_FIELDS = [
  "allowListDigest",
  "format",
  "kitDigest",
  "profileId",
  "runtimePackDigest",
  "sourceDigest",
  "target",
  "typeBundleDigest",
] as const;

export type InputKeyRecord = {
  allowListDigest: string;
  format: string;
  kitDigest: string;
  profileId: string;
  runtimePackDigest: string;
  sourceDigest: string;
  target: string;
  typeBundleDigest: string;
};

/**
 * inputKey = H(J(record)). Exactly eight string fields in the frozen order.
 * Extra fields (host, tenant, filename, cache namespace, transport IDs)
 * contribute no bytes: they are rejected here.
 */
export async function inputKeyOf(record: Record<string, unknown>): Promise<string> {
  const keys = Object.keys(record).sort();
  const expected = [...INPUT_KEY_FIELDS].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    throw new Error(`inputKey record must hold exactly: ${INPUT_KEY_FIELDS.join(",")}`);
  }
  for (const field of INPUT_KEY_FIELDS) {
    if (typeof record[field] !== "string" || (record[field] as string).length === 0) {
      throw new Error(`inputKey field ${field} must be a non-empty string`);
    }
  }
  for (const field of ["allowListDigest", "kitDigest", "runtimePackDigest", "sourceDigest", "typeBundleDigest"] as const) {
    assertWellFormed(record[field] as string, `inputKey ${field}`);
    if (!isHex64(record[field] as string)) throw new Error(`inputKey ${field} must be hex64`);
  }
  return sha256Hex(canonicalJsonBytes(record));
}

/** outputDigest = H(F(outputs)) with ESM at main.mjs and optional CSS at main.css. */
export async function outputDigestOf(outputs: Record<string, Uint8Array>): Promise<string> {
  const keys = Object.keys(outputs).sort();
  if (!keys.includes("main.mjs")) throw new Error("outputs must include main.mjs");
  for (const key of keys) {
    if (key !== "main.mjs" && key !== "main.css") throw new Error(`unexpected output file: ${key}`);
  }
  const entries: FileEntry[] = keys.map((key) => [key, outputs[key] as Uint8Array] as const);
  return sha256Hex(frameFiles(entries));
}
