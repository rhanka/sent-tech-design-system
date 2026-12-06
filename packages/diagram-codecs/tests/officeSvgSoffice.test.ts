/**
 * LibreOffice round trip (`OFFICE-VECTOR-1`, lot 1).
 *
 * The structural tests prove the SVG is Office-safe; this one proves a real
 * product accepts it. It runs only on a machine that has LibreOffice: CI has
 * none, so it skips there. Every file it writes goes to `tmp/` at the root of
 * the checkout — never to `/tmp`, which the owner rules out — and both `HOME`
 * and the LibreOffice profile point there, so the developer's own profile is
 * never touched.
 *
 * What the round trip shows, and what the README records: LibreOffice imports
 * the SVG as one linked picture, so the file it keeps inside the `.odg` is our
 * own bytes — every engram id and the manifest are still there and
 * `fromOfficeSvg` reads them back. Re-exporting that document to SVG, however,
 * flattens the picture: the ids and the manifest do not survive that path.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutScene, resolveScene, type SceneLayoutInput } from "@sentropic/diagram-canvas/diagramSceneModel";
import { describe, expect, it } from "vitest";

import {
  PROJECTED_CHAIN_TARGET_WIDTH,
  PROJECTED_CHAIN_WINDOW_HEIGHT,
  projectedChainFixture,
} from "../../diagram-canvas/test-support/projectedChainFixture.js";
import { fromOfficeSvg, officeGroupId, readOfficeElements, toOfficeSvg, canonicalSceneJson } from "../src/index.js";

const SOFFICE = "/usr/bin/soffice";
/** Root of the checkout this package lives in, so the scratch dir stays inside it. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const WORK = join(REPO_ROOT, "tmp", "office-vector-soffice");

/** Run soffice headless against the scratch profile; returns its exit status and output. */
function soffice(args: readonly string[]): { status: number | null; output: string } {
  const result = spawnSync(SOFFICE, ["--headless", `-env:UserInstallation=file://${join(WORK, "profile")}`, ...args], {
    cwd: WORK,
    env: { ...process.env, HOME: WORK },
    encoding: "utf8",
    timeout: 180_000,
  });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function sceneInput(): SceneLayoutInput {
  const fixture = projectedChainFixture();
  return {
    document: fixture.document,
    presentation: fixture.presentation,
    registry: fixture.registry,
    bindings: fixture.bindings,
    measureLines: fixture.measureLines,
    hints: fixture.hints,
    targetWidth: PROJECTED_CHAIN_TARGET_WIDTH,
    collapsed: [],
  };
}

describe.skipIf(!existsSync(SOFFICE))("LibreOffice round trip", () => {
  it("keeps our SVG whole inside the .odg, and flattens it on an SVG re-export", () => {
    rmSync(WORK, { recursive: true, force: true });
    mkdirSync(WORK, { recursive: true });

    const input = sceneInput();
    const laidOut = layoutScene(input);
    if (laidOut.status !== "laid-out") throw new Error(`refused: ${JSON.stringify(laidOut.refusals)}`);
    const scene = resolveScene(laidOut, input, {
      viewWidth: PROJECTED_CHAIN_TARGET_WIDTH,
      windowHeight: PROJECTED_CHAIN_WINDOW_HEIGHT,
    });
    const { svg, baseline } = toOfficeSvg(scene, { documentDigest: canonicalSceneJson(scene), revision: 1 });
    writeFileSync(join(WORK, "diagram.svg"), svg, "utf8");

    const imported = soffice(["--convert-to", "odg", join(WORK, "diagram.svg")]);
    expect(imported.status, imported.output).toBe(0);

    // Path 1 — what Draw stored. The import is a linked picture, so the picture
    // LibreOffice kept is our document byte for byte.
    const unpacked = join(WORK, "odg");
    const unzip = spawnSync("unzip", ["-o", "-q", join(WORK, "diagram.odg"), "-d", unpacked], { encoding: "utf8" });
    expect(unzip.status, unzip.stderr).toBe(0);
    const pictureDir = join(unpacked, "Pictures");
    const pictureName = existsSync(pictureDir) ? readdirSync(pictureDir).find((name) => name.endsWith(".svg")) : undefined;
    const picture = pictureName === undefined ? "" : readFileSync(join(pictureDir, pictureName), "utf8");
    const stored = readOfficeElements(picture);
    const cardIds = baseline.elements.filter((element) => element.kind === "card").map((element) => element.id);
    const survivors = cardIds.filter((id) =>
      stored.some((candidate) => candidate.id === id || candidate.groupId === officeGroupId(id) || candidate.desc === id),
    );

    // Path 2 — the SVG LibreOffice writes back out. The picture is flattened, so
    // nothing of the element identity is left.
    const exported = soffice(["--convert-to", "svg", join(WORK, "diagram.odg")]);
    expect(exported.status, exported.output).toBe(0);
    const flattened = readFileSync(join(WORK, "diagram.svg"), "utf8");
    const flattenedDiff = fromOfficeSvg(flattened, baseline);

    writeFileSync(
      join(WORK, "report.json"),
      JSON.stringify(
        {
          cardIds,
          survivorsInsideOdg: survivors,
          storedManifest: /"schema"/.test(picture),
          reExportedVerified: flattenedDiff.verified,
          reExportedChanges: flattenedDiff.changes.length,
        },
        null,
        2,
      ),
      "utf8",
    );

    expect(cardIds.length).toBeGreaterThan(0);
    // Inside the .odg our document survives intact: every card id is readable.
    expect(survivors).toEqual(cardIds);
    // The SVG re-export drops the manifest, and `fromOfficeSvg` says so.
    expect(flattenedDiff.verified).toBe(false);
  }, 240_000);
});
