/**
 * RFC 8785 canonicalisation and the strict decoder (spec §2.3 / §2.4).
 *
 * The digests of the whole lot rest on two properties, so they are tested
 * against an independent oracle rather than against themselves: SHA-256 and
 * Base64 are compared with `node:crypto`, UTF-8 with `TextEncoder`.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  base64,
  canonicalize,
  countNodes,
  depthOf,
  digestOf,
  digestOfText,
  escapePointer,
  parseStrictJson,
  sha256,
  utf8Decode,
  utf8Encode,
} from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { RefusalError } from "../src/codes.js";

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof RefusalError) return error.code;
    throw error;
  }
  return "no refusal";
}

describe("canonicalize (RFC 8785)", () => {
  it("sorts object keys by ordinal UTF-16 code units, recursively", () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    expect(canonicalize({ z: { y: 1, x: 2 } })).toBe('{"z":{"x":2,"y":1}}');
    expect(canonicalize({ B: 1, a: 1, "\u00e9": 1 })).toBe('{"B":1,"a":1,"\u00e9":1}');
    expect(canonicalize({ "10": 1, "2": 2 })).toBe('{"10":1,"2":2}');
  });

  it("uses ECMAScript number serialisation", () => {
    expect(canonicalize(1)).toBe("1");
    expect(canonicalize(1.5)).toBe("1.5");
    expect(canonicalize(-0)).toBe("0");
    expect(canonicalize(1.25e-7)).toBe("1.25e-7");
    expect(canonicalize(5e-324)).toBe("5e-324");
    expect(canonicalize(0.000001)).toBe("0.000001");
    expect(canonicalize(Number.MAX_SAFE_INTEGER)).toBe("9007199254740991");
  });

  it("escapes only what JSON requires and keeps non-ASCII literal", () => {
    expect(canonicalize("a\"b\\c")).toBe('"a\\"b\\\\c"');
    expect(canonicalize("\u0000\u001f\n\t")).toBe('"\\u0000\\u001f\\n\\t"');
    expect(canonicalize("\u2028\u00e9\ud83d\ude00")).toBe('"\u2028\u00e9\ud83d\ude00"');
    expect(canonicalize({ k: [1, true, null] })).toBe('{"k":[1,true,null]}');
  });

  it("refuses non-finite numbers and integral values outside the safe range", () => {
    expect(codeOf(() => canonicalize(Number.POSITIVE_INFINITY))).toBe("JSON_NON_FINITE");
    expect(codeOf(() => canonicalize(Number.NaN))).toBe("JSON_NON_FINITE");
    expect(codeOf(() => canonicalize(9007199254740993))).toBe("JSON_UNSAFE_INTEGER");
    // I-JSON: an integral double past 2^53 is refused, never silently rounded.
    expect(codeOf(() => canonicalize(1e21))).toBe("JSON_UNSAFE_INTEGER");
  });

  it("refuses an undefined member rather than emitting invalid JSON", () => {
    const value = { a: 1, b: undefined } as unknown as JsonValue;
    expect(codeOf(() => canonicalize(value))).toBe("JSON_INVALID");
  });
});

describe("sha256, base64 and utf8 agree with node:crypto", () => {
  const samples = [
    "",
    "a",
    "abc",
    "{\"x\":1}",
    "\u00e9\u2028\ud83d\ude00",
    "x".repeat(55),
    "x".repeat(56),
    "x".repeat(63),
    "x".repeat(64),
    "x".repeat(1000),
  ];

  it("hashes bytes identically to node:crypto for every block boundary", () => {
    for (const sample of samples) {
      const bytes = utf8Encode(sample);
      const expected = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
      expect(Buffer.from(sha256(bytes)).toString("hex")).toBe(expected);
      expect(digestOfText(sample)).toBe(`sha256:${expected}`);
    }
  });

  it("pads correctly at every length, including the 55 (mod 64) boundary", () => {
    // The padding bug this pins: a message of length 55 (mod 64) needs one
    // block, not two, so a hand-written padder over-allocates and hashes the
    // wrong bytes. Every digest in the lot would then be wrong but stable.
    for (let length = 0; length <= 200; length += 1) {
      const text = "x".repeat(length);
      const expected = createHash("sha256").update(text, "utf8").digest("hex");
      expect(`${length}:${Buffer.from(sha256(utf8Encode(text))).toString("hex")}`).toBe(`${length}:${expected}`);
    }
  });

  it("encodes base64 identically to node", () => {
    for (const sample of samples) {
      expect(base64(utf8Encode(sample))).toBe(Buffer.from(sample, "utf8").toString("base64"));
    }
  });

  it("encodes and decodes UTF-8, including astral plane", () => {
    for (const sample of samples) {
      expect(new TextDecoder().decode(utf8Encode(sample))).toBe(sample);
      expect(utf8Decode(new TextEncoder().encode(sample))).toBe(sample);
    }
    expect(utf8Encode("\ud83d\ude00").length).toBe(4);
  });

  it("digestOf hashes the canonical bytes, not the source order", () => {
    expect(digestOf({ b: 1, a: 2 })).toBe(digestOf({ a: 2, b: 1 }));
    expect(digestOf({ a: 2, b: 1 })).toBe(digestOfText('{"a":2,"b":1}'));
  });
});

describe("strict decoder", () => {
  it("accepts valid JSON and rejects the rest with stable codes", () => {
    expect(parseStrictJson('{"a":[1,2,{"b":null}]}')).toEqual({ a: [1, 2, { b: null }] });
    expect(codeOf(() => parseStrictJson('{"a":1,"a":2}'))).toBe("JSON_DUPLICATE_KEY");
    expect(codeOf(() => parseStrictJson('"\\ud800"'))).toBe("JSON_LONE_SURROGATE");
    expect(codeOf(() => parseStrictJson("1e400"))).toBe("JSON_NON_FINITE");
    expect(codeOf(() => parseStrictJson("9007199254740993"))).toBe("JSON_UNSAFE_INTEGER");
    expect(codeOf(() => parseStrictJson("{} trailing"))).toBe("JSON_INVALID");
    expect(codeOf(() => parseStrictJson(""))).toBe("JSON_INVALID");
    expect(codeOf(() => parseStrictJson('{"a":{"b":1}}', { maxDepth: 1 }))).toBe("JSON_DEPTH_EXCEEDED");
    expect(codeOf(() => parseStrictJson(new Uint8Array([0x22, 0xff, 0x22])))).toBe("JSON_INVALID_UTF8");
  });

  it("counts nodes and depth the same way the gate does", () => {
    expect(depthOf({ a: { b: 1 } })).toBe(3);
    expect(depthOf([1, [2, [3]]])).toBe(4);
    expect(depthOf(1)).toBe(1);
    expect(countNodes({ a: 1 })).toBe(3);
    expect(countNodes([1, 2])).toBe(3);
  });

  it("escapes JSON pointers per RFC 6901", () => {
    expect(escapePointer("a/b")).toBe("a~1b");
    expect(escapePointer("a~b")).toBe("a~0b");
    expect(escapePointer("plain")).toBe("plain");
  });
});
