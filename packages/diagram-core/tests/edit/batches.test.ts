import { it, expect } from "vitest";
import { canonicalBytes, canonicalise } from "../../src/index.js";
import { digest, parseOriginal, requestDigest, sorted } from "../../src/edit/index.js";
import { fixture } from "./support.js";
it("shares the two signed valid vectors and refuses lossy inputs", () => {
  for (const [value, hash] of [
    [{ b: 2, a: 1 }, "43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777"],
    [
      { "\uE000": 1, "\uD83D\uDE00": 2, a: [-0, 1e-7, 1.5] },
      "1adb3cb35193af74318258f99f97edd4a18a9c7dc6037341a88b31c8c389479c",
    ],
  ] as const) {
    expect(canonicalBytes(value)).toBe(canonicalise(value));
    expect(digest(value)).toBe(hash);
  }
  expect(sorted(["😀", "\uE000"])).toEqual(["\uE000", "😀"]);
  for (const v of [{ a: undefined }, [undefined], "\ud800", NaN]) expect(() => digest(v)).toThrow();
  expect(() => parseOriginal('{"a":2,"\\u0061":1}')).toThrow();
  const l = '{"a":1,"b":2}',
    r = '{"b":2,"a":1}';
  expect(requestDigest("diagram.propose", l)).not.toBe(requestDigest("diagram.propose", r));
  expect(requestDigest("diagram.propose", l)).not.toBe(requestDigest("diagram.undo", l));
});
it("closes the envelope, including optional extensions, limits and all heads", async () => {
  const { batch, port, journal } = fixture();
  for (const extra of [
    { approved: true },
    { extensions: [] },
    { extensions: ["unknown"] },
    { extensions: ["x", "x"] },
    { ops: Array(17).fill(batch().ops[0]) },
    { base: { ...batch().base, revision: Number.MAX_SAFE_INTEGER + 1 } },
    { profile: "archimate@2" },
    { ops: [{ op: "move" }] },
    { ops: [{ op: "internalRestore" }] },
  ])
    expect(await port.propose({ ...batch(), ...extra } as ReturnType<typeof batch>)).toMatchObject({
      kind: "refused",
    });
  expect(journal().log).toEqual([]);
});
