#!/usr/bin/env node
// Clean-consumer gate for @sentropic/design-system-citation-core (DESIGN
// cited-viewer lot 01a, "Done when: a clean consumer imports the packed
// tarball").
//
// WHY THIS IS NOT A LINE IN THE SMOKE TEMPLATE
// scripts/smoke-pack.mjs materialises scripts/smoke-pack-verify-template.mjs in
// a throwaway project by substituting `__SMOKE_*__` placeholders, so a
// multi-line fixture cannot live inside one placeholder value. This lot's claim
// is also stronger than a deep import: the package must work with the DS
// workspace nowhere in reach. The fixture is therefore a real file
// (scripts/fixtures/citation-core-consumer/check.mjs), installed from the real
// tarball into a project with no workspace and no symlink.
//
// WHAT THE FIXTURE ASSERTS, against the INSTALLED tarball's shipped dist/
//   - findCitationInPage returns the RAW interval of the quote — an engine that
//     returned [0, length) or the normalized offsets instead would fail;
//   - buildPageText's offsets land on the original accented characters;
//   - renderSourceHtml marks the quote and escapes hostile source text;
//   - the validator logic and the bundle host of lots 12 and 12b decide a
//     verdict end to end, and the `./dom` subpath resolves;
//   - every runtime function of REQUIRED_EXPORTS is called.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_NAME = "@sentropic/design-system-citation-core";
export const REQUIRED_EXPORTS = [
  "buildIntent",
  "buildPageText",
  "citedSourceRefToResolvedCitation",
  "countedFields",
  "createBundleHost",
  "entityProgress",
  "escapeHtml",
  "findCitationInPage",
  "freezeDraft",
  "guardCitations",
  "guardSourcePayload",
  "guardSources",
  "guardValidatorEntity",
  "intentTarget",
  "judgedTarget",
  "nextUnreviewedIndex",
  "normalizeForMatch",
  "projectField",
  "queueOf",
  "renderSourceHtml",
  "serializeLedger",
  "validateIntent",
];

const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const CONSUMER_SOURCE = join(root, "scripts", "fixtures", "citation-core-consumer", "check.mjs");

/**
 * Install `tarball` into a throwaway project and run the consumer fixture there.
 * Returns the fixture's stdout; throws with npm's/node's real output on failure.
 *
 * @param {string} tarball absolute path to the packed .tgz
 * @param {{ log?: (line: string) => void }} [options]
 */
export function verifyPackedCitationCore(tarball, { log = (line) => console.log(line) } = {}) {
  const project = mkdtempSync(join(tmpdir(), "sent-citation-core-consumer-"));
  try {
    writeFileSync(
      join(project, "package.json"),
      JSON.stringify({ name: "citation-core-consumer", private: true, type: "module" }, null, 2),
    );
    const install = spawnSync(
      "npm",
      ["install", "--no-audit", "--no-fund", "--ignore-scripts", tarball],
      {
        cwd: project,
        encoding: "utf8",
        // Same lane as smoke-pack.mjs: the shared user cache is a cross-process
        // write no gate has business racing on.
        env: { ...process.env, npm_config_cache: join(root, ".vite", "npm-cache") },
      },
    );
    if (install.status !== 0) {
      throw new Error(
        `npm install of ${tarball} failed (exit ${install.status}):\n${install.stdout}\n${install.stderr}`,
      );
    }

    // Copied INTO the project on purpose: a fixture executed from its repo path
    // resolves `node_modules` upward from the WORKSPACE and finds the package
    // there, which would check the monorepo and call it a clean consumer.
    copyFileSync(CONSUMER_SOURCE, join(project, "check.mjs"));
    const check = spawnSync(process.execPath, ["check.mjs"], { cwd: project, encoding: "utf8" });
    if (check.status !== 0) {
      throw new Error(
        `clean consumer of ${PACKAGE_NAME} failed (exit ${check.status}):\n${check.stdout}\n${check.stderr}`,
      );
    }
    log(`OK ${PACKAGE_NAME}: a clean consumer imports the packed tarball`);
    return check.stdout;
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tarball = process.argv[2];
  if (!tarball) {
    console.error("Usage: node scripts/verify-citation-core-consumer.mjs <tarball.tgz>");
    process.exit(2);
  }
  verifyPackedCitationCore(tarball);
}
