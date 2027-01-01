import { describe, expect, it } from "vitest";
import { hashContent } from "../src/hash.js";

/** The textbook definition, one 64-bit product per byte. */
function reference(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new Uint8Array(Buffer.from(text, "utf8"))) {
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

describe("hashContent", () => {
  it("matches the published FNV-1a vectors", () => {
    expect(hashContent("")).toBe("fnv1a64:cbf29ce484222325");
    expect(hashContent("a")).toBe("fnv1a64:af63dc4c8601ec8c");
    expect(hashContent("foobar")).toBe("fnv1a64:85944171f73967e8");
  });

  it("matches the 64-bit definition on long and accented text", () => {
    let seed = 7;
    for (let length = 1; length < 4_000; length = length * 2 + 1) {
      let text = "é漢🌱";
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 48_271) % 2_147_483_647;
        text += String.fromCharCode(32 + (seed % 900));
      }
      expect(hashContent(text)).toBe(reference(text));
    }
  });
});
