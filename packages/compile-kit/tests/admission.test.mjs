import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, getBuildDigests } from "../dist/compile.js";
import { lookupProfile } from "../dist/registry.js";
import { allowListDigestOf, buildPolicy } from "../dist/policy.js";

const fixture = (name) => readFileSync(new URL(`../fixtures/preact-htm.v1/${name}`, import.meta.url), "utf8");

describe("registry derivation", () => {
  it("derives format, target and filename from preact-htm.v1", () => {
    const entry = lookupProfile("preact-htm.v1");
    assert.equal(entry?.format, "htm");
    assert.equal(entry?.target, "client");
    assert.equal(entry?.filename, "Island.mjs");
    assert.equal(entry?.shipped, true);
  });

  it("registers later profiles as unavailable", async () => {
    for (const id of ["svelte-runes.v1", "vue-vapor.v1", "preact-jsx.v1"]) {
      const entry = lookupProfile(id);
      assert.ok(entry, id);
      assert.equal(entry.shipped, false);
      const outcome = await compile({ source: "export default 1\n", profileId: id });
      assert.equal(outcome.status, "refused");
      assert.equal(outcome.code, "profile-unavailable");
    }
  });

  it("reports unknown profiles", async () => {
    const outcome = await compile({ source: "export default 1\n", profileId: "ember.v1" });
    assert.equal(outcome.status, "refused");
    assert.equal(outcome.code, "profile-unknown");
  });
});

describe("admission corpus", () => {
  it("admits the S/M/L component bindings", async () => {
    for (const name of ["ok-badge.mjs", "ok-kpicard.mjs", "ok-datatable.mjs"]) {
      const outcome = await compile({ source: fixture(name), profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "ok", name);
      assert.ok(outcome.status === "ok" && outcome.imports.length > 0);
      assert.ok(outcome.status === "ok" && outcome.code.length > 0);
      assert.ok(outcome.status === "ok" && outcome.css === undefined);
    }
  });

  it("refuses each family with its code", async () => {
    const cases = [
      ["refused-raw-html.mjs", "svg-hand-drawn-not-allowed"],
      ["refused-svg.mjs", "svg-hand-drawn-not-allowed"],
      ["refused-jsx.mjs", "syntax-not-erasable"],
      ["refused-import.mjs", "import-not-allowed"],
      ["refused-style.mjs", "style-not-allowed"],
      ["refused-eval.mjs", "eval-not-allowed"],
      ["refused-dynamic-tag.mjs", "import-not-allowed"],
      ["refused-spread.mjs", "eval-not-allowed"],
    ];
    for (const [name, code] of cases) {
      const outcome = await compile({ source: fixture(name), profileId: "preact-htm.v1" });
      assert.equal(outcome.status, "refused", name);
      assert.equal(outcome.code, code, name);
      assert.ok(outcome.status === "refused" && outcome.diagnostics.length > 0);
    }
  });

  it("enforces versioned limits on both boundaries", async () => {
    const policy = buildPolicy();
    assert.ok(policy.limits.maxSourceBytes > 0);
    const okSource = `export default ${"1".padStart(policy.limits.maxSourceBytes - "export default \n".length, "1")}\n`;
    assert.ok(new TextEncoder().encode(okSource).length <= policy.limits.maxSourceBytes);
    const over = `export default 1\n${"//".padEnd(policy.limits.maxSourceBytes, "x")}\n`;
    assert.ok(new TextEncoder().encode(over).length > policy.limits.maxSourceBytes);
    const overOutcome = await compile({ source: over, profileId: "preact-htm.v1" });
    assert.equal(overOutcome.status, "refused");
    assert.equal(overOutcome.code, "limit-exceeded");
  });

  it("emits sorted unique imports and matching digests", async () => {
    const source = fixture("ok-datatable.mjs");
    const first = await compile({ source, profileId: "preact-htm.v1" });
    assert.equal(first.status, "ok");
    assert.deepEqual(first.imports, [...first.imports].sort());
    assert.equal(new Set(first.imports).size, first.imports.length);
    const second = await compile({ source, profileId: "preact-htm.v1" });
    assert.equal(second.status, "ok");
    assert.equal(first.inputKey, second.inputKey);
    assert.equal(first.outputDigest, second.outputDigest);
    const digests = await getBuildDigests();
    assert.match(digests.allowListDigest, /^[0-9a-f]{64}$/);
    assert.match(digests.runtimePackDigest, /^[0-9a-f]{64}$/);
    assert.match(digests.typeBundleDigest, /^[0-9a-f]{64}$/);
    assert.equal(await allowListDigestOf(), await allowListDigestOf(buildPolicy()));
  });
});
