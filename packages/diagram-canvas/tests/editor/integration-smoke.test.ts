import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

interface PackageManifest {
  readonly exports: Readonly<Record<string, { readonly types?: string; readonly import?: string }>>;
}

function readManifest(): PackageManifest {
  return JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as PackageManifest;
}

describe("Stage 0 / C01: #478 /editor and #484 /r7-scene coexistence", () => {
  it("keeps ./editor, ./r7-scene and ./editor/core in package.json exports", () => {
    const manifest = readManifest();
    expect(manifest.exports["./editor"]).toEqual({
      types: "./dist/editor/index.d.ts",
      import: "./dist/editor/index.js",
    });
    expect(manifest.exports["./r7-scene"]).toEqual({
      types: "./dist/r7Scene.d.ts",
      import: "./dist/r7Scene.js",
    });
    expect(manifest.exports["./editor/core"]).toEqual({
      types: "./dist/editor/core/index.d.ts",
      import: "./dist/editor/core/index.js",
    });
  });

  it("loads and runs both #478 /editor and #484 /r7-scene built outputs together", async () => {
    const editorMod = await import("../../dist/editor/index.js");
    const r7Mod = await import("../../dist/r7Scene.js");
    const coreMod = await import("../../dist/editor/core/index.js");

    // #478 /editor surface
    for (const key of [
      "cooperation",
      "validateProject",
      "legacy",
      "box",
      "ids",
      "occurrenceIds",
      "selectionFor",
      "acquire",
      "anchor",
      "drawing",
      "routes",
      "snapMove",
      "assignment",
      "batch",
      "palette",
      "miniature",
      "editorProject",
      "openEditor",
      "tidyRequest",
    ]) {
      expect(typeof (editorMod as Record<string, unknown>)[key]).toBe(
        key === "ids" || key === "palette" ? "object" : "function",
      );
    }

    const project = editorMod.cooperation();
    expect(() => editorMod.validateProject(project)).not.toThrow();
    expect(editorMod.routes(project).length).toBeGreaterThan(0);
    expect(editorMod.drawing(project).nodes.length).toBeGreaterThan(0);

    // #484 /r7-scene surface (plus #503 tint helpers)
    expect(typeof r7Mod.convertR7Scene).toBe("function");
    expect(typeof r7Mod.nearestTintToken).toBe("function");
    expect(Array.isArray(r7Mod.R7_TINT_TOKEN_CANDIDATES)).toBe(true);

    const converted = r7Mod.convertR7Scene({
      schema: "r7-scene/1",
      id: "c01-smoke",
      zones: [{ id: "z1", x: 0, y: 0, w: 300, h: 200, title: "Zone" }],
      cards: [{ id: "c1", x: 24, y: 64, zone: "z1", title: "Card" }],
      links: [],
    });
    expect(converted.authoredGeometry).toBe(true);
    expect(converted.document.profileRefs).toEqual(["generic@2"]);
    expect(Object.keys(converted.view.entityOccurrences).length).toBe(2);

    // Stage 0 /editor/core surface
    expect(coreMod.EDITOR_HISTORY_LIMIT).toBe(40);
    expect(typeof coreMod.checkPackProfile).toBe("function");
    expect(typeof coreMod.collectSubtreeOccurrences).toBe("function");
    expect(typeof coreMod.planSubtreeMove).toBe("function");
  });

  it("keeps src/editor/core free of imports from the legacy #478 demo barrel", () => {
    const coreSource = [
      readFileSync(join(packageDir, "src/editor/core/contracts.ts"), "utf8"),
      readFileSync(join(packageDir, "src/editor/core/index.ts"), "utf8"),
    ].join("\n");
    expect(coreSource).not.toMatch(/from\s+["']\.\.\/(?:index|project|session|commands|geometry|palette)\.js["']/);
  });
});
