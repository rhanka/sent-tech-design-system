/**
 * PR #443 r5 evidence, Focus/elements half (short file for the reviewer).
 * Closes:
 *
 *  - P1-1 (PARTIAL in r4): Focus exclusivity of the `processRowWrap`
 *    opt-in, now proven by a static scan of EVERY non-test source file
 *    under the src directory of every package: the only production callers enabling the
 *    option are `packages/elements/src/focus-diagrams/diagram-layout.ts`
 *    and, since PR #441 (hf-narrow, design §3/§4), the three host call sites
 *    that offer it on the phone path only, and the only files mentioning the
 *    option at all are the option's declaration, gate and forwarding in
 *    diagram-canvas plus those callers.
 *
 * (The §3 P2 routing/label/diagnostic fixes are evidenced in
 * diagram-canvas `processWrap-r5-evidence.test.ts`; the strengthened
 * P2-7 renderer containment/text-size test is in
 * `focus-r4-evidence.test.ts`.)
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const packagesDir = join(repoRoot, "packages");

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs", ".vue", ".svelte"]);
const isTestFile = (name: string): boolean =>
  /\.(test|spec)\.[^.]+$/.test(name) || name.includes(".test.") || name.includes(".spec.");

function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFilesUnder(path);
    if (!entry.isFile() || isTestFile(entry.name)) return [];
    const dot = entry.name.lastIndexOf(".");
    return dot >= 0 && CODE_EXTENSIONS.has(entry.name.slice(dot)) ? [path] : [];
  });
}

describe("r5 P1-1: processRowWrap activation is Focus-only across every packages/*/src", () => {
  it("the only production caller enabling the option is the Focus dossier layout", () => {
    const packageNames = readdirSync(packagesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const files: string[] = [];
    for (const name of packageNames) {
      const src = join(packagesDir, name, "src");
      if (existsSync(src)) files.push(...sourceFilesUnder(src));
    }
    // Sanity: the scan really covered the monorepo's production sources.
    expect(files.length).toBeGreaterThan(1000);

    const rel = (file: string): string => relative(repoRoot, file).split(sep).join("/");
    const mentions: string[] = [];
    const activations: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (!text.includes("processRowWrap")) continue;
      mentions.push(rel(file));
      if (/processRowWrap\s*:\s*true\b/.test(text)) activations.push(rel(file));
    }

    // Enabling the option: the Focus caller, plus the three host call sites
    // PR #441 (hf-narrow) adds. Each host spreads `{ processRowWrap: true }`
    // only when it already forwards a portrait scale, and the engine keeps the
    // wide wrap and the phone serpent behind its own `targetWidth` gates, so
    // desktop and the 380 px Focus dossier column keep their geometry.
    expect([...activations].sort()).toEqual([
      "packages/components-svelte/src/lib/DiagramSceneFigure.svelte",
      "packages/components-vue/src/DiagramNumberedScene.vue",
      "packages/components-vue/src/DiagramSceneFigureBase.vue",
      "packages/elements/src/focus-diagrams/diagram-layout.ts",
    ]);
    // Mentioning the option at all: only its declaration (`types.ts`),
    // its gate (`process.ts`), its scene-model forwarding
    // (`diagramSceneModel.ts`), the Focus caller and those three hosts may name
    // it. Any new consumer must update this list deliberately.
    expect([...mentions].sort()).toEqual([
      "packages/components-svelte/src/lib/DiagramSceneFigure.svelte",
      "packages/components-vue/src/DiagramNumberedScene.vue",
      "packages/components-vue/src/DiagramSceneFigureBase.vue",
      "packages/diagram-canvas/src/layout/process.ts",
      "packages/diagram-canvas/src/layout/types.ts",
      "packages/diagram-canvas/src/presentation/diagramSceneModel.ts",
      "packages/elements/src/focus-diagrams/diagram-layout.ts",
    ]);
  });
});
