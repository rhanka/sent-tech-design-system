import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { baselineScenes, foldStates, type BaselineScene, type BaselineState } from "./catalog.js";

/**
 * Compares one output of every scene with the digests captured before the shared card.
 *
 * `digests/<output>.json` holds one SHA-256 per scene, state and width. It is a reference, not a
 * snapshot: a mismatch is a regression to fix, never a file to refresh. To read a difference, set
 * DIAGRAM_BASELINE_DUMP to a directory here and in a worktree of the reference commit, then diff.
 * DIAGRAM_BASELINE_FULL=1 compares every scene; without it the ArchiMate loan sheets, most of the
 * run time, are reduced to three so that the suite stays in `npm test`.
 * DIAGRAM_BASELINE_CAPTURE=<dir> writes the digests; it was only used on the reference commit.
 */
const here = dirname(fileURLToPath(import.meta.url));
const captureDir = process.env["DIAGRAM_BASELINE_CAPTURE"];
const full = captureDir !== undefined || process.env["DIAGRAM_BASELINE_FULL"] !== undefined;
const SAMPLED = /^archimate-loan\/vp-(?!(?:23|39|40)$)/;
const dumpDir = process.env["DIAGRAM_BASELINE_DUMP"];

export type Draw = (scene: BaselineScene, width: number, state: { state: BaselineState; collapsed: Parameters<BaselineScene["svg"]>[1] }) => string | Promise<string>;

/** The states an output is compared in, per width. */
export type Coverage = Readonly<Partial<Record<number, readonly BaselineState[]>>>;

export function compareOutput(output: string, coverage: Coverage, draw: Draw): void {
  const file = join(captureDir ?? join(here, "digests"), `${output}.json`);
  const reference = captureDir === undefined ? JSON.parse(readFileSync(file, "utf8")) as Record<string, string> : {};
  const scenes = baselineScenes();
  const captured: Record<string, string> = {};

  describe(`${output} output of every baseline scene`, () => {
    it.each(scenes.filter(({ id }) => full || !SAMPLED.test(id)).map((scene) => [scene.id, scene] as const))("%s", async (id, scene) => {
      const actual: Record<string, string> = {};
      for (const [width, states] of Object.entries(coverage).map(([key, value]) => [Number(key), value!] as const)) {
        const folds = states.length === 1 && states[0] === "open" ? [{ state: "open" as const, collapsed: [] }] : foldStates(scene, width);
        for (const fold of folds) {
          if (!states.includes(fold.state)) continue;
          const key = `${id} ${fold.state}@${width}`;
          const content = await draw(scene, width, fold);
          if (dumpDir !== undefined) {
            mkdirSync(dumpDir, { recursive: true });
            writeFileSync(join(dumpDir, `${`${output} ${key}`.replace(/[^\w.@-]+/g, "_")}.txt`), content);
          }
          actual[key] = createHash("sha256").update(content).digest("hex").slice(0, 24);
        }
      }
      expect(Object.keys(actual)).not.toEqual([]);
      if (captureDir === undefined) expect(actual).toEqual(Object.fromEntries(Object.entries(reference).filter(([key]) => key.startsWith(`${id} `))));
      Object.assign(captured, actual);
    }, 60_000);

    it("covers every recorded drawing", () => {
      if (captureDir === undefined) expect(new Set(Object.keys(reference).map((key) => key.split(" ")[0]))).toEqual(new Set(scenes.map(({ id }) => id)));
      else {
        mkdirSync(captureDir, { recursive: true });
        writeFileSync(file, `${JSON.stringify(captured, null, 1)}\n`);
      }
    });
  });
}
