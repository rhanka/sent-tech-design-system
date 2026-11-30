import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { frameFiles, inputKeyOf, sha256Hex, sourceDigestOf } from "../dist/codec.js";

const hex = (s) => Uint8Array.from(Buffer.from(s, "hex"));

describe("frozen byte vectors", () => {
  it("sourceDigest preserves BOM, CRLF and final newline", async () => {
    assert.equal(await sourceDigestOf(Buffer.from("6578706f72742064656661756c7420310a", "hex").toString("utf8")), "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858");
    const crlf = Uint8Array.from([0x65, 0x78, 0x70, 0x6f, 0x72, 0x74, 0x20, 0x64, 0x65, 0x66, 0x61, 0x75, 0x6c, 0x74, 0x20, 0x31, 0x0d, 0x0a]);
    assert.equal(await sourceDigestOf(Buffer.from(crlf).toString("utf8")), "eede6dd1b6f8172640b8a7f67395d0c8e6396530b58ea084b226157aa7d5566c");
    const bom = Buffer.from("efbbbfc3a90d0a", "hex").toString("utf8");
    assert.equal(await sourceDigestOf(bom), "aed6404f0f21739aae66e784e8eae25f73c9b3cfe4d3344df2068a9b117a7e2f");
  });

  it("inputKey uses the frozen 8-field record", async () => {
    const base = {
      allowListDigest: "11".repeat(32),
      format: "htm",
      kitDigest: "22".repeat(32),
      profileId: "preact-htm.v1",
      runtimePackDigest: "33".repeat(32),
      target: "client",
      typeBundleDigest: "44".repeat(32),
    };
    assert.equal(
      await inputKeyOf({ ...base, sourceDigest: "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858" }),
      "a75401a7c8a051a779b30a38b16af0f51dbb03bef6a3f1918d4a647a9716b38b",
    );
    assert.equal(
      await inputKeyOf({ ...base, sourceDigest: "eede6dd1b6f8172640b8a7f67395d0c8e6396530b58ea084b226157aa7d5566c" }),
      "673e61d5b5fc5c1908340e3d070cb884805bd7efb36c0fbfeedb3a888274b722",
    );
    // PLAN prints this third key with 63 chars (a nibble dropped after 29c);
    // independent recomputation (node:crypto and SubtleCrypto agree) gives the
    // 64-char value below, which the implementation asserts.
    assert.equal(
      await inputKeyOf({ ...base, sourceDigest: "aed6404f0f21739aae66e784e8eae25f73c9b3cfe4d3344df2068a9b117a7e2f" }),
      "f4dae576af1f4fade5be57a50b8325c7f29c9de7c5f5172392124a724880d5f7",
    );
  });

  it("inputKey rejects host, tenant and filename bytes", async () => {
    const record = {
      allowListDigest: "11".repeat(32),
      format: "htm",
      kitDigest: "22".repeat(32),
      profileId: "preact-htm.v1",
      runtimePackDigest: "33".repeat(32),
      sourceDigest: "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858",
      target: "client",
      typeBundleDigest: "44".repeat(32),
      host: "a",
    };
    await assert.rejects(() => inputKeyOf(record));
    await assert.rejects(() => inputKeyOf({ ...record, host: undefined, tenant: "t" }));
    await assert.rejects(() => inputKeyOf({ ...record, host: undefined, filename: "Island.mjs" }));
  });

  it("frames trees and outputs byte-identically", async () => {
    assert.equal(Buffer.from(frameFiles([])).toString("hex"), "00000000");
    assert.equal(await sha256Hex(frameFiles([])), "df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119");

    const jsOnly = frameFiles([["main.mjs", hex("410a")]]);
    assert.equal(Buffer.from(jsOnly).toString("hex"), "00000001000000086d61696e2e6d6a730000000000000002410a");
    assert.equal(await sha256Hex(jsOnly), "b15d586e7a007712a1ba6d074da718eb6962303b1bfe3f839db4b916645a8eab");

    const bothA = frameFiles([["main.mjs", hex("410a")], ["main.css", new Uint8Array(0)]]);
    const bothB = frameFiles([["main.css", new Uint8Array(0)], ["main.mjs", hex("410a")]]);
    assert.equal(Buffer.from(bothA).toString("hex"), "00000002000000086d61696e2e6373730000000000000000000000086d61696e2e6d6a730000000000000002410a");
    assert.deepEqual(Buffer.from(bothA), Buffer.from(bothB));
    assert.equal(await sha256Hex(bothA), "55cc50464e651e5ec6184732b4ebbfa100efdadf5e3d93c16d16203f0e18a80b");
  });

  it("misses on one mutated field or closure file", async () => {
    const base = {
      allowListDigest: "11".repeat(32),
      format: "htm",
      kitDigest: "22".repeat(32),
      profileId: "preact-htm.v1",
      runtimePackDigest: "33".repeat(32),
      sourceDigest: "7f91f377ddf291164013ac18d6e2098b2a9f02bacc02cfb6fc191cc205474858",
      target: "client",
      typeBundleDigest: "44".repeat(32),
    };
    const key = await inputKeyOf(base);
    assert.notEqual(await inputKeyOf({ ...base, format: "svelte" }), key);
    assert.notEqual(await inputKeyOf({ ...base, kitDigest: "23".repeat(32) }), key);
    const framed = frameFiles([["main.mjs", hex("410a")]]);
    const mutated = frameFiles([["main.mjs", hex("420a")]]);
    assert.notEqual(await sha256Hex(framed), await sha256Hex(mutated));
  });
});
