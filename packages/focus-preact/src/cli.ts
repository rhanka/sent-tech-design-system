/**
 * `build-standalone` CLI.
 *
 *   node packages/focus-preact/scripts/build-standalone.mjs <dossier.json> -o <out.html>
 *
 * Exit code 0 on success, 1 on a refused dossier (codes printed, no artifact
 * written), 2 on a usage error. A refused dossier never produces a partial file:
 * the write happens once, after the whole artifact is in memory.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DECODER_LIMITS, parseStrictJson } from "./canonical.js";
import { findPackageRoot, resolvePaths } from "./root.js";
import { EMPTY_INVENTORY, readAssetInventory } from "./assets.js";
import { buildStandalone, formatSizes } from "./artifact/standalone.js";
import type { JsonValue } from "./types.js";

export interface CliOptions {
  readonly packageRoot: string;
  readonly argv: readonly string[];
}

const USAGE = "usage: build-standalone <dossier.json> -o <out.html>";

interface Parsed {
  readonly dossier: string;
  readonly out: string;
}

function parseArgs(argv: readonly string[]): Parsed | null {
  let dossier: string | null = null;
  let out: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-o" || arg === "--out") {
      out = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg.startsWith("-")) return null;
    if (dossier === null) dossier = arg;
    else return null;
  }
  if (dossier === null || out === null) return null;
  return { dossier, out };
}

export async function main(options: CliOptions): Promise<number> {
  const parsed = parseArgs(options.argv);
  if (parsed === null) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const paths = resolvePaths(options.packageRoot ?? findPackageRoot(process.cwd()));

  let dossier: JsonValue;
  try {
    // Raw bytes: a lossy `"utf8"` read would replace an invalid sequence with
    // U+FFFD before the strict decoder could refuse it (spec §2.3).
    dossier = parseStrictJson(readFileSync(parsed.dossier), { maxBytes: DECODER_LIMITS.dossierBytes });
  } catch (error) {
    process.stderr.write(`cannot read ${parsed.dossier}: ${String(error)}\n`);
    return 2;
  }

  // The trusted inventory of the package: absent, and no dossier asset resolves.
  const inventoryPath = join(paths.packageRoot, "fixtures", "assets", "inventory.v1.json");
  const assets = existsSync(inventoryPath) ? readAssetInventory(inventoryPath) : EMPTY_INVENTORY;

  try {
    const result = await buildStandalone(dossier, { paths, assets });
    writeFileSync(parsed.out, result.html, "utf8");
    process.stdout.write(`${formatSizes(result)}\n`);
    process.stdout.write(`written    ${parsed.out}\n`);
    process.stdout.write(
      `components ${result.components.join(", ")}${result.islandComponents.length === 0 ? "" : ` (islands: ${result.islandComponents.join(", ")})`}\n`,
    );
    process.stdout.write(`snapshot   ${result.manifest.contractSnapshot.id}@${result.manifest.contractSnapshot.version} ${result.manifest.contractSnapshot.digest}\n`);
    return 0;
  } catch (error) {
    const detail = error instanceof Error ? (process.env.FOCUS_DEBUG === "1" ? (error.stack ?? error.message) : error.message) : String(error);
    process.stderr.write(`${detail}\n`);
    return 1;
  }
}
