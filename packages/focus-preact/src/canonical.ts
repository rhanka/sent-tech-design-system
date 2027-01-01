/**
 * Canonical JSON for the Focus component contracts (spec §2.3, RFC 8785).
 *
 * WHY A LOCAL IMPLEMENTATION
 * `contractDigest` must be recomputable offline from the approved snapshot
 * alone, by a pure function with no clock, network, filesystem or registry.
 * A local implementation keeps that guarantee visible and makes the
 * canonicalisation the gate's own code instead of a library default. It is
 * also what the conformance vectors of spec §12 exercise directly.
 *
 * WHAT IS STRICTER THAN RFC 8785
 * - duplicate decoded keys are refused (a lossy `JSON.parse` discards that
 *   evidence, so the decoder below keeps it);
 * - lone UTF-16 surrogates are refused;
 * - mathematically integral values outside the safe range are refused, both
 *   as input tokens and as binary64 results (`9007199254740992` is refused);
 * - `-0` canonicalises to `0`.
 *
 * Text strings are never normalised: NFD and NFC spellings stay distinct,
 * which is what makes digests stable across machines.
 */

// ---------------------------------------------------------------------------
// UTF-8
// ---------------------------------------------------------------------------

/** A decoded JSON value. Objects are null-prototype: no inherited lookup. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export { RefusalError } from "./codes.js";
import { RefusalError } from "./codes.js";

export function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new RefusalError("JSON_LONE_SURROGATE", "", "lone high surrogate");
      }
      code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new RefusalError("JSON_LONE_SURROGATE", "", "lone low surrogate");
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
  }
  return Uint8Array.from(bytes);
}

/**
 * Fatal UTF-8 decoding, following the well-formed byte sequences of the
 * Unicode standard (Table 3-7) rather than "guess a length from the top bits".
 *
 * WHY THE LEAD BYTE RANGE IS EXPLICIT
 * A masked `first >= 0xf0` test reads `F8 88 80 80` as a four-byte sequence with
 * a zero lead nibble and decodes it to U+8000: a byte sequence no UTF-8 encoder
 * can produce, silently accepted at the admission boundary. Leads 0xC0, 0xC1
 * and 0xF5–0xFF are ill-formed by construction, so they are refused before any
 * continuation byte is read; the second-byte ranges (E0/ED/F0/F4) then follow
 * from the overlong, surrogate and maximum-code-point checks below.
 */
export function utf8Decode(bytes: Uint8Array): string {
  let out = "";
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index] as number;
    if (first <= 0x7f) {
      out += String.fromCharCode(first);
      index += 1;
      continue;
    }
    let size: number;
    let code: number;
    if (first >= 0xc2 && first <= 0xdf) {
      size = 2;
      code = first & 0x1f;
    } else if (first >= 0xe0 && first <= 0xef) {
      size = 3;
      code = first & 0x0f;
    } else if (first >= 0xf0 && first <= 0xf4) {
      size = 4;
      code = first & 0x07;
    } else if (first >= 0x80 && first <= 0xbf) {
      throw new RefusalError("JSON_INVALID_UTF8", "", "unexpected continuation byte");
    } else {
      throw new RefusalError("JSON_INVALID_UTF8", "", `illegal leading byte 0x${first.toString(16).padStart(2, "0")}`);
    }
    if (index + size > bytes.length) throw new RefusalError("JSON_INVALID_UTF8", "", "truncated sequence");
    for (let offset = 1; offset < size; offset += 1) {
      const next = bytes[index + offset] as number;
      if ((next & 0xc0) !== 0x80) throw new RefusalError("JSON_INVALID_UTF8", "", "invalid continuation byte");
      code = (code << 6) | (next & 0x3f);
    }
    if (size === 3 && code < 0x800) throw new RefusalError("JSON_INVALID_UTF8", "", "overlong sequence");
    if (size === 4 && code < 0x10000) throw new RefusalError("JSON_INVALID_UTF8", "", "overlong sequence");
    if (code > 0x10ffff) throw new RefusalError("JSON_INVALID_UTF8", "", "code point out of range");
    if (code >= 0xd800 && code <= 0xdfff) throw new RefusalError("JSON_INVALID_UTF8", "", "surrogate in UTF-8");
    out += String.fromCodePoint(code);
    index += size;
  }
  return out;
}

/**
 * Exact serialised UTF-8 length, without allocating the bytes and without ever
 * going through a lossy platform conversion: a lone surrogate is a refusal, not
 * a `U+FFFD`. Used by every size budget of spec §3.
 */
export function utf8ByteLength(text: string): number {
  let total = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) {
      total += 1;
      continue;
    }
    if (code < 0x800) {
      total += 2;
      continue;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new RefusalError("JSON_LONE_SURROGATE", "", "lone high surrogate");
      total += 4;
      index += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) throw new RefusalError("JSON_LONE_SURROGATE", "", "lone low surrogate");
    total += 3;
  }
  return total;
}

// ---------------------------------------------------------------------------
// SHA-256 (FIPS 180-4), no dependency
// ---------------------------------------------------------------------------

const K = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256(bytes: Uint8Array): Uint8Array {
  const bitLength = bytes.length * 8;
  // Message + 0x80 + 8 length bytes, rounded up to a whole 64-byte block.
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(padded.length - 4, bitLength >>> 0);

  const h = Uint32Array.from([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) w[index] = view.getUint32(offset + index * 4);
    for (let index = 16; index < 64; index += 1) {
      const a = w[index - 15] as number;
      const b = w[index - 2] as number;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[index] = ((w[index - 16] as number) + s0 + (w[index - 7] as number) + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = [h[0] as number, h[1] as number, h[2] as number, h[3] as number, h[4] as number, h[5] as number, h[6] as number, h[7] as number];
    for (let index = 0; index < 64; index += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + s1 + ch + (K[index] as number) + (w[index] as number)) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = ((h[0] as number) + a) >>> 0;
    h[1] = ((h[1] as number) + b) >>> 0;
    h[2] = ((h[2] as number) + c) >>> 0;
    h[3] = ((h[3] as number) + d) >>> 0;
    h[4] = ((h[4] as number) + e) >>> 0;
    h[5] = ((h[5] as number) + f) >>> 0;
    h[6] = ((h[6] as number) + g) >>> 0;
    h[7] = ((h[7] as number) + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let index = 0; index < 8; index += 1) outView.setUint32(index * 4, h[index] as number);
  return out;
}

function hex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

export function base64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] as number;
    const b = index + 1 < bytes.length ? (bytes[index + 1] as number) : undefined;
    const c = index + 2 < bytes.length ? (bytes[index + 2] as number) : undefined;
    out += alphabet[a >> 2];
    out += alphabet[((a & 0x03) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? "=" : alphabet[((b & 0x0f) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? "=" : alphabet[c & 0x3f];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Strict decoder
// ---------------------------------------------------------------------------

/**
 * Protocol maxima of spec §3 that bound decoding itself. They are duplicated
 * from `types.ts` on purpose: this module is the only dependency of everything
 * else and must not import the type model to refuse an oversized input.
 */
export const DECODER_LIMITS = {
  snapshotBytes: 16_777_216,
  dossierBytes: 67_108_864,
  manifestBytes: 1_048_576,
  nodes: 1_000_000,
  jsonDepth: 128,
  stringScalars: 16_384,
  numericTokenBytes: 256,
} as const;

export interface StrictParseOptions {
  /** Maximum raw nesting depth of the JSON text. */
  maxDepth?: number;
  /** Maximum size of the serialised input, in UTF-8 bytes. */
  maxBytes?: number;
  /** Cumulative JSON nodes: values plus object keys. */
  maxNodes?: number;
  /** Maximum Unicode scalar values in one string. */
  maxStringScalars?: number;
  /** Maximum length of one numeric token, in bytes. */
  numericTokenBytes?: number;
}

/**
 * A decoder option is a CEILING, never a permission (§3: "Contract-specific and
 * host protocol limits MAY be stricter, except that ..."). An embedder may ask
 * for a smaller budget; asking for a larger one is clamped down to the protocol
 * maximum, so `{maxNodes: Infinity}` cannot buy an unbounded decode.
 */
function clampOption(requested: number | undefined, maximum: number): number {
  if (requested === undefined) return maximum;
  if (!Number.isFinite(requested)) return maximum;
  return Math.min(Math.max(0, Math.floor(requested)), maximum);
}

/** Input token accounting kept by the decoder, before any materialisation. */
export interface StrictParseCounts {
  nodes: number;
  maxDepth: number;
}

class StrictDecoder {
  private index = 0;
  private depth = 0;
  nodes = 0;
  maxDepth = 0;
  private readonly maxDepthLimit: number;
  private readonly maxNodes: number;
  private readonly maxStringScalars: number;
  private readonly numericTokenBytes: number;
  constructor(
    private readonly text: string,
    options: StrictParseOptions,
  ) {
    this.maxDepthLimit = clampOption(options.maxDepth, DECODER_LIMITS.jsonDepth);
    this.maxNodes = clampOption(options.maxNodes, DECODER_LIMITS.nodes);
    this.maxStringScalars = clampOption(options.maxStringScalars, DECODER_LIMITS.stringScalars);
    this.numericTokenBytes = clampOption(options.numericTokenBytes, DECODER_LIMITS.numericTokenBytes);
  }

  parse(): JsonValue {
    this.skipWhitespace();
    const value = this.parseValue("");
    this.skipWhitespace();
    if (this.index !== this.text.length) throw new RefusalError("JSON_INVALID", "", "trailing content");
    return value;
  }

  private skipWhitespace(): void {
    while (this.index < this.text.length) {
      const code = this.text.charCodeAt(this.index);
      if (code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) this.index += 1;
      else break;
    }
  }

  private parseValue(path: string): JsonValue {
    this.countNode(path);
    const char = this.text[this.index];
    if (char === "{") return this.parseObject(path);
    if (char === "[") return this.parseArray(path);
    if (char === '"') return this.parseString(path);
    if (char === "t" && this.text.startsWith("true", this.index)) {
      this.index += 4;
      return true;
    }
    if (char === "f" && this.text.startsWith("false", this.index)) {
      this.index += 5;
      return false;
    }
    if (char === "n" && this.text.startsWith("null", this.index)) {
      this.index += 4;
      return null;
    }
    if (char === "-" || (char !== undefined && char >= "0" && char <= "9")) return this.parseNumber(path);
    throw new RefusalError("JSON_INVALID", path, `unexpected token at byte ${this.index}`);
  }

  private enter(path: string): void {
    this.depth += 1;
    this.maxDepth = Math.max(this.maxDepth, this.depth);
    if (this.depth > this.maxDepthLimit) throw new RefusalError("JSON_DEPTH_EXCEEDED", path, "nesting depth");
  }

  /** Values and object keys share one cumulative budget (spec §3). */
  private countNode(path: string): void {
    this.nodes += 1;
    if (this.nodes > this.maxNodes) {
      throw new RefusalError("JSON_NODE_LIMIT", path, `more than ${this.maxNodes} JSON nodes`);
    }
  }

  private parseObject(path: string): JsonValue {
    this.enter(path);
    this.index += 1;
    const result: { [key: string]: JsonValue } = Object.create(null) as { [key: string]: JsonValue };
    const seen = new Set<string>();
    this.skipWhitespace();
    if (this.text[this.index] === "}") {
      this.index += 1;
      this.depth -= 1;
      return result;
    }
    for (;;) {
      this.skipWhitespace();
      if (this.text[this.index] !== '"') throw new RefusalError("JSON_INVALID", path, "expected object key");
      const key = this.parseString(path);
      if (seen.has(key)) throw new RefusalError("JSON_DUPLICATE_KEY", `${path}/${key}`, `duplicate key ${key}`);
      seen.add(key);
      this.countNode(`${path}/${escapePointer(key)}`);
      this.skipWhitespace();
      if (this.text[this.index] !== ":") throw new RefusalError("JSON_INVALID", path, "expected ':'");
      this.index += 1;
      this.skipWhitespace();
      result[key] = this.parseValue(`${path}/${escapePointer(key)}`);
      this.skipWhitespace();
      const next = this.text[this.index];
      if (next === ",") {
        this.index += 1;
        continue;
      }
      if (next === "}") {
        this.index += 1;
        break;
      }
      throw new RefusalError("JSON_INVALID", path, "expected ',' or '}'");
    }
    this.depth -= 1;
    return result;
  }

  private parseArray(path: string): JsonValue {
    this.enter(path);
    this.index += 1;
    const result: JsonValue[] = [];
    this.skipWhitespace();
    if (this.text[this.index] === "]") {
      this.index += 1;
      this.depth -= 1;
      return result;
    }
    for (;;) {
      this.skipWhitespace();
      result.push(this.parseValue(`${path}/${result.length}`));
      this.skipWhitespace();
      const next = this.text[this.index];
      if (next === ",") {
        this.index += 1;
        continue;
      }
      if (next === "]") {
        this.index += 1;
        break;
      }
      throw new RefusalError("JSON_INVALID", path, "expected ',' or ']'");
    }
    this.depth -= 1;
    return result;
  }

  private parseString(path: string): string {
    this.index += 1;
    let out = "";
    for (;;) {
      if (this.index >= this.text.length) throw new RefusalError("JSON_INVALID", path, "unterminated string");
      const char = this.text[this.index] as string;
      if (char === '"') {
        this.index += 1;
        break;
      }
      if (char === "\\") {
        const escape = this.text[this.index + 1];
        if (escape === "u") {
          const hexCode = this.text.slice(this.index + 2, this.index + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hexCode)) throw new RefusalError("JSON_INVALID", path, "bad \\u escape");
          let code = Number.parseInt(hexCode, 16);
          this.index += 6;
          if (code >= 0xd800 && code <= 0xdbff) {
            const lowEscape = this.text.slice(this.index, this.index + 2);
            const lowHex = this.text.slice(this.index + 2, this.index + 6);
            if (lowEscape !== "\\u" || !/^[0-9a-fA-F]{4}$/.test(lowHex)) {
              throw new RefusalError("JSON_LONE_SURROGATE", path, "lone high surrogate");
            }
            const low = Number.parseInt(lowHex, 16);
            if (!(low >= 0xdc00 && low <= 0xdfff)) throw new RefusalError("JSON_LONE_SURROGATE", path, "lone high surrogate");
            code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
            this.index += 6;
          } else if (code >= 0xdc00 && code <= 0xdfff) {
            throw new RefusalError("JSON_LONE_SURROGATE", path, "lone low surrogate");
          }
          out += String.fromCodePoint(code);
          continue;
        }
        const simple = SIMPLE_ESCAPES[escape ?? ""];
        if (simple === undefined) throw new RefusalError("JSON_INVALID", path, "bad escape");
        out += simple;
        this.index += 2;
        continue;
      }
      const code = char.charCodeAt(0);
      if (code < 0x20) throw new RefusalError("JSON_INVALID", path, "control character in string");
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = this.text.charCodeAt(this.index + 1);
        if (!(next >= 0xdc00 && next <= 0xdfff)) throw new RefusalError("JSON_LONE_SURROGATE", path, "lone high surrogate");
        out += char + (this.text[this.index + 1] as string);
        this.index += 2;
        continue;
      }
      if (code >= 0xdc00 && code <= 0xdfff) throw new RefusalError("JSON_LONE_SURROGATE", path, "lone low surrogate");
      out += char;
      this.index += 1;
    }
    if (scalarsOf(out) > this.maxStringScalars) {
      throw new RefusalError("LIMIT_STRING", path, `string exceeds ${this.maxStringScalars} Unicode scalar values`);
    }
    return out;
  }

  private parseNumber(path: string): number {
    const start = this.index;
    if (this.text[this.index] === "-") this.index += 1;
    const first = this.text[this.index];
    if (first === "0") this.index += 1;
    else if (first !== undefined && first >= "1" && first <= "9") {
      while (this.index < this.text.length) {
        const char = this.text[this.index] as string;
        if (char < "0" || char > "9") break;
        this.index += 1;
      }
    } else throw new RefusalError("JSON_INVALID", path, "bad number");
    if (this.text[this.index] === ".") {
      this.index += 1;
      const digit = this.text[this.index];
      if (digit === undefined || digit < "0" || digit > "9") throw new RefusalError("JSON_INVALID", path, "bad fraction");
      while (this.index < this.text.length) {
        const char = this.text[this.index] as string;
        if (char < "0" || char > "9") break;
        this.index += 1;
      }
    }
    if (this.text[this.index] === "e" || this.text[this.index] === "E") {
      this.index += 1;
      if (this.text[this.index] === "+" || this.text[this.index] === "-") this.index += 1;
      const digit = this.text[this.index];
      if (digit === undefined || digit < "0" || digit > "9") throw new RefusalError("JSON_INVALID", path, "bad exponent");
      while (this.index < this.text.length) {
        const char = this.text[this.index] as string;
        if (char < "0" || char > "9") break;
        this.index += 1;
      }
    }
    const token = this.text.slice(start, this.index);
    if (utf8ByteLength(token) > this.numericTokenBytes) {
      throw new RefusalError("LIMIT_NUMBER_TOKEN", path, `numeric token exceeds ${this.numericTokenBytes} bytes`);
    }
    const value = Number(token);
    if (!Number.isFinite(value)) throw new RefusalError("JSON_NON_FINITE", path, "non-finite number");
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER && !/[.eE]/.test(token)) {
      throw new RefusalError("JSON_UNSAFE_INTEGER", path, "integral value outside the safe range");
    }
    if (!/[.eE]/.test(token) && !Number.isSafeInteger(value)) {
      throw new RefusalError("JSON_UNSAFE_INTEGER", path, "integral value outside the safe range");
    }
    if (Number.isInteger(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw new RefusalError("JSON_UNSAFE_INTEGER", path, "integral result outside the safe range");
    }
    return Object.is(value, -0) ? 0 : value;
  }
}

const SIMPLE_ESCAPES: Record<string, string> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
};

const ESCAPE_POINTER = /~/g;
const SLASH_POINTER = /\//g;
export function escapePointer(token: string): string {
  return token.replace(ESCAPE_POINTER, "~0").replace(SLASH_POINTER, "~1");
}

/** Unicode scalar values of a decoded string: a surrogate pair counts once. */
export function scalarsOf(text: string): number {
  let total = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) index += 1;
    total += 1;
  }
  return total;
}

/**
 * Strict decoding of JSON text (or UTF-8 bytes) into inert values.
 *
 * The size budget is checked on the *serialised* input, before a single token
 * is read: a caller holding bytes never gets a decode, and a caller holding
 * text gets the exact UTF-8 length rather than its UTF-16 length.
 */
export function parseStrictJson(input: string | Uint8Array, options: StrictParseOptions = {}): JsonValue {
  const maxBytes = clampOption(options.maxBytes, DECODER_LIMITS.dossierBytes);
  const size = typeof input === "string" ? utf8ByteLength(input) : input.length;
  if (size > maxBytes) {
    throw new RefusalError("LIMIT_INPUT_BYTES", "", `${size} serialised bytes exceed ${maxBytes}`);
  }
  const text = typeof input === "string" ? input : utf8Decode(input);
  const decoder = new StrictDecoder(text, options);
  return decoder.parse();
}

/**
 * Counts without materialising anything: values plus object keys.
 *
 * WHY ITERATIVE AND BOUNDED
 * The count is itself a budget check, so it must not be able to fail the way the
 * input is trying to: a recursive counter turns a 10,000-deep document into a
 * stack overflow instead of the `LIMIT_NODES` refusal it deserves, and an
 * unbounded one walks an over-budget input to its end before saying so. The
 * explicit stack stops as soon as the ceiling is crossed, so an over-budget
 * value costs at most `ceiling + 1` visits.
 *
 * WHY THE CHILDREN ARE NOT ENQUEUED BLINDLY (review P2-D)
 * Iteration alone does not bound the work: pushing a 10,000,000-element array
 * costs one stack slot per element before a single budget is compared, so the
 * refusal itself allocates what the ceiling exists to prevent. The remaining
 * room — `ceiling` minus what is counted and what is already queued — is
 * therefore checked BEFORE a child list is walked, and an array that cannot fit
 * is refused on its `length` alone.
 *
 * WHY THE KEYS ARE WALKED WITH `for…in` AND NOT WITH `Object.keys` (review P2-G)
 * `Object.keys` materialises one string per property of the hostile object
 * BEFORE the first budget comparison, so the refusal itself allocates
 * proportional to the input it was meant to refuse — the same defect as the
 * array copy, one level down. `for…in` plus a `hasOwn` guard visits the
 * properties one at a time and the remaining room is re-checked after each, so
 * an over-budget object costs the budget and not the object.
 */
export function countNodes(value: JsonValue, ceiling: number = DECODER_LIMITS.nodes): number {
  let total = 0;
  const stack: JsonValue[] = [value];
  while (stack.length > 0) {
    const node = stack.pop() as JsonValue;
    total += 1;
    if (total > ceiling) return total;
    // Everything still uncounted: the queue plus the children about to join it.
    const room = ceiling - total - stack.length;
    if (Array.isArray(node)) {
      if (node.length > room) return ceiling + 1;
      for (const item of node) stack.push(item);
      continue;
    }
    if (node !== null && typeof node === "object") {
      // A key and its value are both nodes (spec §3), so room is spent in pairs.
      for (const key in node) {
        if (!Object.prototype.hasOwnProperty.call(node, key)) continue;
        total += 1;
        if (total + stack.length > ceiling) return ceiling + 1;
        stack.push((node as { [key: string]: JsonValue })[key] as JsonValue);
      }
    }
  }
  return total;
}

/**
 * Maximum nesting depth, iteratively and bounded by the same reasoning as
 * `countNodes`: an over-deep document is refused, never crashed.
 *
 * The queue is bounded by the same rule as `countNodes` (review P2-D): a child
 * list is only enqueued when the protocol node budget still has room for it, so
 * a document that cannot fit is answered without one stack slot per element.
 *
 * Keys are walked the same way as `countNodes` (review P2-G): `for…in` plus
 * `hasOwn`, one property at a time, so an object with a million keys is refused
 * after the budget, not after the object.
 */
export function depthOf(
  value: JsonValue,
  ceiling: number = DECODER_LIMITS.jsonDepth,
  nodeBudget: number = DECODER_LIMITS.nodes,
): number {
  let deepest = 0;
  let visited = 0;
  const stack: { node: JsonValue; depth: number }[] = [{ node: value, depth: 1 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: JsonValue; depth: number };
    visited += 1;
    if (depth > deepest) deepest = depth;
    if (deepest > ceiling || visited > nodeBudget) return deepest;
    const room = nodeBudget - visited - stack.length;
    if (Array.isArray(node)) {
      if (node.length > room) return deepest;
      for (const item of node) stack.push({ node: item, depth: depth + 1 });
      continue;
    }
    if (node !== null && typeof node === "object") {
      for (const key in node) {
        if (!Object.prototype.hasOwnProperty.call(node, key)) continue;
        if (visited + stack.length >= nodeBudget) return deepest;
        stack.push({ node: (node as { [key: string]: JsonValue })[key] as JsonValue, depth: depth + 1 });
      }
    }
  }
  return deepest;
}

// ---------------------------------------------------------------------------
// RFC 8785 canonicalisation
// ---------------------------------------------------------------------------

const CONTROL = /[\u0000-\u001f]/;

/**
 * A canonical string is a Unicode string: a lone surrogate is not encodable, so
 * it is refused here rather than surfacing later as a UTF-8 failure somewhere
 * downstream. Strings and keys both pass through this check.
 */
function assertWellFormed(value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new RefusalError("JSON_LONE_SURROGATE", "", "lone high surrogate");
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new RefusalError("JSON_LONE_SURROGATE", "", "lone low surrogate");
    }
  }
}

function serializeString(value: string): string {
  assertWellFormed(value);
  if (!CONTROL.test(value)) return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  let out = '"';
  for (const char of value) {
    const code = char.codePointAt(0) as number;
    if (char === '"') out += '\\"';
    else if (char === "\\") out += "\\\\";
    else if (char === "\b") out += "\\b";
    else if (char === "\f") out += "\\f";
    else if (char === "\n") out += "\\n";
    else if (char === "\r") out += "\\r";
    else if (char === "\t") out += "\\t";
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else out += char;
  }
  return `${out}"`;
}

function serializeNumber(value: number): string {
  if (!Number.isFinite(value)) throw new RefusalError("JSON_NON_FINITE", "", "non-finite number");
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
    throw new RefusalError("JSON_UNSAFE_INTEGER", "", "integral value outside the safe range");
  }
  return String(value);
}

/** RFC 8785 canonical JSON: ordinal key order, ECMAScript numbers. */
export function canonicalize(value: JsonValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return serializeNumber(value);
  if (typeof value === "string") return serializeString(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const keys = Object.keys(value).sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  const parts: string[] = [];
  for (const key of keys) {
    const item = (value as { [key: string]: JsonValue })[key];
    if (item === undefined) throw new RefusalError("JSON_INVALID", escapePointer(key), "undefined value");
    parts.push(`${serializeString(key)}:${canonicalize(item)}`);
  }
  return `{${parts.join(",")}}`;
}

export interface Digest {
  readonly value: string;
}

/** `sha256:` over the RFC 8785 canonical UTF-8 bytes. */
export function digestOf(value: JsonValue): string {
  return `sha256:${hex(sha256(utf8Encode(canonicalize(value))))}`;
}

export function digestOfBytes(bytes: Uint8Array): string {
  return `sha256:${hex(sha256(bytes))}`;
}

export function digestOfText(text: string): string {
  return digestOfBytes(utf8Encode(text));
}

export function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value);
}

export function copyWithout(value: { [key: string]: JsonValue }, field: string): JsonValue {
  const copy: { [key: string]: JsonValue } = Object.create(null) as { [key: string]: JsonValue };
  for (const key of Object.keys(value)) if (key !== field) copy[key] = value[key] as JsonValue;
  return copy;
}
