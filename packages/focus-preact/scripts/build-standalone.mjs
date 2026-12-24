#!/usr/bin/env node
/**
 * Bootstrap of the standalone builder.
 *
 * The builder is TypeScript; Node cannot import it as is (JSX in the DS sources,
 * `.ts` extensions in the imports). This script bundles `src/cli.ts` into
 * `.focus-cache/cli.mjs` with esbuild and calls its `main`, which keeps the
 * published command exactly `node packages/focus-preact/scripts/build-standalone.mjs`
 * with no build step for the caller.
 */

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const cacheDir = resolve(packageRoot, ".focus-cache");
const outfile = resolve(cacheDir, "cli.mjs");

mkdirSync(cacheDir, { recursive: true });

await build({
  entryPoints: [resolve(packageRoot, "src", "cli.ts")],
  bundle: true,
  outfile,
  format: "esm",
  platform: "node",
  target: "node20",
  external: ["esbuild", "preact", "preact/hooks", "preact/jsx-runtime", "@preact/signals", "lucide-preact"],
  absWorkingDir: packageRoot,
  logLevel: "warning",
  legalComments: "none",
});

const { main } = await import(pathToFileURL(outfile).href);
process.exitCode = await main({ packageRoot, argv: process.argv.slice(2) });
