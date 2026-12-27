// `svelte-package` with the packaging flag on.
//
// The flag has to be set through the child's environment rather than as an
// inline `SENTROPIC_SVELTE_PACKAGE=1 svelte-package` prefix in package.json:
// npm runs scripts through cmd.exe on Windows, where that prefix is not an
// assignment but part of the command name, so `npm run build` fails there.
//
// The binary is resolved from its package and run through this Node, so no
// `node_modules/.bin` shim (a POSIX symlink or a `.cmd` batch file) is involved
// either.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

/** Environment the packaging config reads (`SENTROPIC_SVELTE_PACKAGE`). */
export function distEnv(env = process.env) {
  return { ...env, SENTROPIC_SVELTE_PACKAGE: "1" };
}

/** Absolute path of the `svelte-package` entry point. */
export function packageBin() {
  const manifestPath = require.resolve("@sveltejs/package/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  return join(dirname(manifestPath), manifest.bin["svelte-package"]);
}

export function main(args = process.argv.slice(2)) {
  const result = spawnSync(process.execPath, [packageBin(), ...args], {
    stdio: "inherit",
    env: distEnv()
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
  if (process.exitCode === 0 && process.argv.length === 2) await import("./build-modal.mjs");
}
