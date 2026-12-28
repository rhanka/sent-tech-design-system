import assert from "node:assert/strict";
import { test } from "vitest";
import { pushEngramEnv } from "../../src/processing/env.js";

test("pushEngramEnv overrides and restores only the current non-secret key", () => {
  const env = { ENGRAM_LAYOUT: "force", PREVIOUS_LAYOUT: "typed-layer" };
  const restore = pushEngramEnv("ENGRAM_LAYOUT", "PREVIOUS_LAYOUT", "time-oriented", env);
  assert.deepEqual(env, { ENGRAM_LAYOUT: "time-oriented", PREVIOUS_LAYOUT: "typed-layer" });
  restore();
  assert.deepEqual(env, { ENGRAM_LAYOUT: "force", PREVIOUS_LAYOUT: "typed-layer" });
});

test("pushEngramEnv restores an initially absent key", () => {
  const env: NodeJS.ProcessEnv = {};
  const restore = pushEngramEnv("ENGRAM_LAYOUT", undefined, "time-oriented", env);
  assert.equal(env.ENGRAM_LAYOUT, "time-oriented");
  restore();
  assert.deepEqual(env, {});
});

test("pushEngramEnv refuses secret-like keys without changing the environment", () => {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["ENGRAM_API_KEY", "ENGRAM_TOKEN", "ENGRAM_SECRET",
    "ENGRAM_NEO4J_PASSWORD", "ENGRAM_DSN", "ENGRAM_POSTGRES_URL"]) {
    assert.throws(() => pushEngramEnv(key, undefined, "secret", env), /refuses secret-carrying keys/);
  }
  assert.throws(() => pushEngramEnv("ENGRAM_LAYOUT", "PREVIOUS_TOKEN", "secret", env),
    /refuses secret-carrying keys/);
  assert.deepEqual(env, {});
});
