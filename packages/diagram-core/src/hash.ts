/**
 * Content hashing, with NO dependency and NO node builtin.
 *
 * WHAT THIS IS: a 64-bit FNV-1a over the UTF-8 bytes of a string, printed as
 * `fnv1a64:<16 hex digits>`. It is stable across processes and platforms, and it
 * is what makes drift in preserved extensions and resources DETECTABLE.
 *
 * WHAT THIS IS NOT: cryptographic. It is trivially collidable by an adversary
 * and must never gate trust. The package cannot use `node:crypto` (it must load
 * in a browser too) and takes no dependency, so a real digest would have to be
 * implemented here; that belongs to the codecs lot (GD-M4), which is where a
 * hash actually crosses a trust boundary. The prefix names the algorithm so a
 * stored hash stays readable when a stronger one is added next to it.
 */

export const HASH_ALGORITHM = "fnv1a64" as const;

/**
 * `fnv1a64:<hex>`; the prefix is part of the value, so the algorithm is never guessed.
 *
 * The 64-bit state is kept in four 16-bit parts: a profile declaration is
 * hashed while a reader waits, and BigInt arithmetic is far slower. The UTF-8
 * bytes are produced in place, without TextEncoder (not in `lib: ES2022`).
 */
export function hashContent(content: string): string {
  // Offset basis 0xcbf29ce484222325, lowest part first.
  let h0 = 0x2325;
  let h1 = 0x8422;
  let h2 = 0x9ce4;
  let h3 = 0xcbf2;
  for (let index = 0; index < content.length; index += 1) {
    let codePoint = content.charCodeAt(index);
    // Surrogate pair: combine into one code point, exactly as UTF-8 requires.
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < content.length) {
      const low = content.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = (codePoint - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
        index += 1;
      }
    }
    const trailing = codePoint < 0x80 ? 0 : codePoint < 0x800 ? 1 : codePoint < 0x10000 ? 2 : 3;
    for (let left = trailing; left >= 0; left -= 1) {
      const bits = codePoint >> (6 * left);
      h0 ^= left < trailing ? 0x80 | (bits & 0x3f) : trailing === 0 ? bits : ((0xff00 >> (trailing + 1)) & 0xff) | bits;
      // Multiply by the prime 2^40 + 0x1b3, modulo 2^64.
      const p0 = h0 * 0x1b3;
      const p1 = h1 * 0x1b3 + (p0 >>> 16);
      const p2 = h2 * 0x1b3 + h0 * 0x100 + (p1 >>> 16);
      const p3 = h3 * 0x1b3 + h1 * 0x100 + (p2 >>> 16);
      h0 = p0 & 0xffff;
      h1 = p1 & 0xffff;
      h2 = p2 & 0xffff;
      h3 = p3 & 0xffff;
    }
  }
  const hex = [h3, h2, h1, h0].map((part) => part.toString(16).padStart(4, "0")).join("");
  return `${HASH_ALGORITHM}:${hex}`;
}

export const isHashOf = (content: string, hash: string): boolean => hashContent(content) === hash;
