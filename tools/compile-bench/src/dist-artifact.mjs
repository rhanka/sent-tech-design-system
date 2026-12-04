// Distributable runner artifact for tenants. Stages a self-contained
// directory with the runner CLI, the pinned controls, the built kit (dist,
// fixtures, preview pages and scripts) and an ARTIFACT.json pinning the
// revision, the kit/pack digests and the playwright-core version plus
// integrity from the root lockfile. Tenant jobs install that one dependency,
// point --kit-dir at the staged kit and run with their own fixtures and
// matching kit: they need no DS checkout per view PR.

import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const runnerRoot = join(here, "..");
const repoRoot = join(here, "..", "..", "..");

import { takeValue } from "./args.mjs";

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function revision() {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
}

function lockPin() {
  const lock = JSON.parse(readFileSync(join(repoRoot, "package-lock.json"), "utf8"));
  const pinned = lock.packages?.["node_modules/playwright-core"];
  if (pinned?.version === undefined) throw new Error("playwright-core not pinned in package-lock.json");
  return { integrity: pinned.integrity, resolved: pinned.resolved, version: pinned.version };
}

export function buildArtifact({ kitDir = join(repoRoot, "packages", "compile-kit"), outDir } = {}) {
  const rev = revision();
  const digests = JSON.parse(readFileSync(join(kitDir, "dist", "kit-digests.json"), "utf8"));
  const stage = join(outDir, `compile-bench-runner-${rev.slice(0, 12)}`);
  rmSync(stage, { force: true, recursive: true });
  mkdirSync(stage, { recursive: true });
  for (const dir of ["src", "control", "fixtures", "tests"]) {
    cpSync(join(runnerRoot, dir), join(stage, "tools", "compile-bench", dir), { recursive: true });
  }
  copyFileSync(join(runnerRoot, "README.md"), join(stage, "tools", "compile-bench", "README.md"));
  for (const dir of ["dist", "fixtures", "preview", "scripts"]) {
    cpSync(join(kitDir, dir), join(stage, "packages", "compile-kit", dir), { recursive: true });
  }
  // Module resolution for the staged kit: without its package.json the
  // staged dist/*.js files load as CommonJS and the v1 driver breaks.
  copyFileSync(join(kitDir, "package.json"), join(stage, "packages", "compile-kit", "package.json"));
  const artifact = {
    created: new Date().toISOString(),
    digests,
    kind: "compile-bench-runner/1",
    playwrightCore: lockPin(),
    revision: rev,
    runnerSha256: sha256Hex(readFileSync(join(runnerRoot, "src", "run.mjs"))),
  };
  writeFileSync(join(stage, "ARTIFACT.json"), `${JSON.stringify(artifact, null, 2)}\n`);
  const tarball = join(outDir, `compile-bench-runner-${rev.slice(0, 12)}.tgz`);
  execFileSync("tar", ["-czf", tarball, "-C", outDir, `compile-bench-runner-${rev.slice(0, 12)}`]);
  console.log(`artifact: ${tarball} (${sha256Hex(readFileSync(tarball)).slice(0, 12)}…)`);
  return { artifact, stage, tarball };
}

const isMain = process.argv[1]?.endsWith("dist-artifact.mjs") ?? false;
if (isMain) {
  const outDir = takeValue(process.argv, "out");
  if (outDir === undefined) {
    console.error("usage: dist-artifact.mjs --out <dir> [--kit-dir <dir>]");
    process.exit(2);
  }
  mkdirSync(outDir, { recursive: true });
  buildArtifact({ kitDir: takeValue(process.argv, "kit-dir"), outDir });
}
