#!/usr/bin/env node
/**
 * Regenerate the committed artifacts:
 *
 *   generated/snapshot.v1.json
 *   generated/closed-schemas.v1.json
 *   generated/component-section.v2.1.json
 *   generated/readiness.v1.json
 *
 * The generator itself is TypeScript, so it is bundled into `.focus-cache/`
 * first, exactly like the standalone builder. `--check` regenerates in memory
 * and fails when the tree differs, which is what CI runs.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const repoRoot = resolve(packageRoot, "..", "..");
const cacheDir = resolve(packageRoot, ".focus-cache");
const outfile = resolve(cacheDir, "generate.mjs");
const check = process.argv.includes("--check");

mkdirSync(cacheDir, { recursive: true });

await build({
  entryPoints: [resolve(packageRoot, "src", "generate", "index.ts")],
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

const { computeGeneratedFiles, generationSummary, buildSnapshot } = await import(pathToFileURL(outfile).href);

const files = computeGeneratedFiles({ packageDir: packageRoot, repoRoot });
let drifted = 0;

for (const [relativePath, contents] of Object.entries(files)) {
  const target = join(packageRoot, relativePath);
  if (check) {
    let current = null;
    try {
      current = readFileSync(target, "utf8");
    } catch {
      current = null;
    }
    if (current !== contents) {
      drifted += 1;
      process.stderr.write(`drift      ${relativePath}\n`);
    }
    continue;
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents, "utf8");
  process.stdout.write(`wrote      ${relativePath} (${Buffer.byteLength(contents)} B)\n`);
}

if (check) {
  if (drifted > 0) {
    process.stderr.write(`${drifted} generated file(s) drifted: run \`npm run generate\` in packages/focus-preact\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`up to date ${generationSummary({ packageDir: packageRoot, repoRoot })}\n`);
  }
} else {
  const snapshot = buildSnapshot({ packageDir: packageRoot, repoRoot });
  process.stdout.write(`snapshot   ${snapshot.id}@${snapshot.version} ${snapshot.snapshotDigest}\n`);
}
