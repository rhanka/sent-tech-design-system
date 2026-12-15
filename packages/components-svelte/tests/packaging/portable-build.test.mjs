/**
 * The `build` script has to work on Windows as well as on POSIX.
 *
 * npm runs scripts through `cmd.exe` there, so an inline
 * `SENTROPIC_SVELTE_PACKAGE=1 svelte-package` prefix is not an environment
 * assignment: cmd looks for a program literally named
 * `SENTROPIC_SVELTE_PACKAGE=1`, and `npm run build` fails before svelte-package
 * starts. The flag is therefore set by a Node launcher (`scripts/package-dist.mjs`),
 * which also runs the binary through `process.execPath` so no
 * `node_modules/.bin` symlink or `.cmd` shim is involved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { distEnv, packageBin } from "../../scripts/package-dist.mjs";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"));

/** `VAR=value command` anywhere in a script: a POSIX-only assignment. */
const INLINE_ASSIGNMENT = /(?:^|&&|\|\||;)\s*[A-Za-z_][A-Za-z0-9_]*=\S+\s+\S/;

test("no script sets its environment inline", () => {
  for (const [name, command] of Object.entries(manifest.scripts)) {
    assert.doesNotMatch(
      command,
      INLINE_ASSIGNMENT,
      `script \`${name}\` carries a POSIX-only inline assignment: ${command}`
    );
  }
  assert.equal(manifest.scripts.build, "node scripts/package-dist.mjs");
});

test("the launcher sets the packaging flag and keeps the rest of the environment", () => {
  assert.equal(distEnv({}).SENTROPIC_SVELTE_PACKAGE, "1");

  const inherited = { PATH: "/usr/bin", HOME: "/home/dev" };
  const env = distEnv(inherited);
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.HOME, "/home/dev");
  assert.equal(inherited.SENTROPIC_SVELTE_PACKAGE, undefined, "the caller's env was mutated");
});

test("the launcher resolves the svelte-package binary from its package", () => {
  const bin = packageBin();
  assert.ok(existsSync(bin), `svelte-package entry point not found at ${bin}`);
  assert.match(bin, /@sveltejs[/\\]package/);
});
