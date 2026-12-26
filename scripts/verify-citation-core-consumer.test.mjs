// Guards for the citation-core clean-consumer gate
// (scripts/verify-citation-core-consumer.mjs + its fixture) and for the three
// places smoke-pack.mjs has to know the new package.
//
// The consumer gate itself needs a packed tarball and a real `npm install`, so
// it runs where tarballs exist (smoke-pack, and the lot's own verification).
// What is measured here is the plumbing that makes it RUNNABLE at all — both
// ways: a gate nothing calls is not a gate, and a fixture that stopped calling
// the engine would pass while proving nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { CONSUMER_SOURCE, PACKAGE_NAME, REQUIRED_EXPORTS } from "./verify-citation-core-consumer.mjs";
import { collectViolations } from "./verify-publishable-licensing.mjs";

// Same root idiom as the other scripts/*.test.mjs guards.
const root = new URL("../", import.meta.url).pathname;
const scripts = join(root, "scripts");
const packageDir = join(root, "packages/citation-core");
const read = (...parts) => readFileSync(join(...parts), "utf8");

test("the clean-consumer fixture exists and imports the package by its published name", () => {
  assert.ok(existsSync(CONSUMER_SOURCE), `${CONSUMER_SOURCE} is missing: the consumer gate would be vacuous`);
  assert.ok(
    read(CONSUMER_SOURCE).includes(`import("${PACKAGE_NAME}")`),
    `the fixture must import ${PACKAGE_NAME} — the name a consumer actually installs`,
  );
});

test("the fixture still calls every runtime export the smoke template lists", () => {
  const fixture = read(CONSUMER_SOURCE);
  for (const name of REQUIRED_EXPORTS) {
    assert.ok(fixture.includes(`core.${name}(`), `the consumer no longer calls core.${name}(...)`);
  }
  // The template writes its export list as indented string literals, one per
  // line, between the moment it starts checking functions and its first call.
  const template = read(scripts, "smoke-pack-verify-template.mjs");
  const block = template.split("async function verifyCitationCore() {")[1]?.split("\n  ]")[0] ?? "";
  const templateNames = [...block.matchAll(/"([A-Za-z]+)"/g)].map(([, name]) => name);
  assert.deepEqual(
    templateNames.sort(),
    [...REQUIRED_EXPORTS].sort(),
    "the runtime-export list in scripts/smoke-pack-verify-template.mjs drifted from REQUIRED_EXPORTS",
  );
});

test("citation-core is a publishable, licensed workspace", () => {
  const manifest = JSON.parse(read(packageDir, "package.json"));
  assert.equal(manifest.name, PACKAGE_NAME);
  assert.equal(manifest.private, undefined, "a publishable package must not be private: true");
  assert.equal(manifest.license, "Apache-2.0 AND MIT");
  for (const file of ["LICENSE", "NOTICE", "LICENSE.THIRD-PARTY.md"]) {
    assert.ok(existsSync(join(packageDir, file)), `${file} is missing from packages/citation-core`);
  }
  const publishable = collectViolations(root).packages.map(({ manifest: m }) => m.name);
  assert.ok(publishable.includes(PACKAGE_NAME), "the licensing gate does not see citation-core as publishable");
});

test("smoke-pack, the CI planner and the invariants test all know citation-core", () => {
  assert.ok(
    read(scripts, "smoke-pack.mjs").includes("citation-core"),
    "scripts/smoke-pack.mjs never packs citation-core",
  );
  assert.ok(
    read(scripts, "ci-affected-workspaces.mjs").includes(`"${PACKAGE_NAME}"`),
    "scripts/ci-affected-workspaces.mjs must list citation-core in smokePackWorkspaces — otherwise its shard never runs pack-smoke",
  );
  assert.ok(
    read(scripts, "verify-workflow-invariants.test.mjs").includes(`"${PACKAGE_NAME}"`),
    "the planner guard in scripts/verify-workflow-invariants.test.mjs does not cover citation-core",
  );
  assert.ok(
    read(scripts, "smoke-pack.mjs").includes("verify-citation-core-consumer.mjs"),
    "smoke-pack must reach the clean-consumer gate, or the lot's 'clean consumer' claim is never verified in CI",
  );
});
