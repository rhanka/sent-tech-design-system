import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Source-level guard for the diagram re-exports in the Svelte barrel.
 *
 * What this witnesses: every name `src/lib/index.ts` re-exports from
 * `@sentropic/diagram-canvas` (root and subpaths) is exported by the canvas
 * source entry that subpath resolves to, and the exact canvas pin in this
 * package's manifest equals the workspace canvas version. A re-export added
 * to the barrel without the matching canvas export, or a pin left behind a
 * canvas bump, fails here on a clean clone: no `dist/` is read.
 *
 * What this cannot witness, by construction: the r1 failure, where the
 * pinned canvas version was already published without `occurrenceRef` while
 * the workspace source of that same version carried it. Both assertions
 * above held in that state, because no source-only check can distinguish
 * "version not yet published" from "version already published with other
 * content". That distinction needs the registry and a packed tarball import,
 * which is `scripts/dist-import-closure.mjs` (`npm run dist:import-closure`,
 * run by `verify.yml`), deliberately outside `vitest run src`.
 */

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = join(here, "..");
const canvasDir = join(packageDir, "..", "diagram-canvas");

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

function namesInBraces(body: string): string[] {
  return body
    .split(",")
    .map((part) => part.trim().replace(/^type\s+/, ""))
    .filter((part) => part.length > 0)
    .map((part) => part.split(/\s+as\s+/).at(-1)!.trim());
}

function barrelReexports(): Map<string, string[]> {
  const barrel = readFileSync(join(here, "lib", "index.ts"), "utf8");
  const bySpecifier = new Map<string, string[]>();
  const pattern = /export\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"(@sentropic\/diagram-canvas(?:\/[^"]+)?)"/g;
  for (const match of barrel.matchAll(pattern)) {
    const names = bySpecifier.get(match[2]!) ?? [];
    names.push(...namesInBraces(match[1]!));
    bySpecifier.set(match[2]!, names);
  }
  return bySpecifier;
}

function canvasSourceFor(specifier: string): string {
  const manifest = readJson(join(canvasDir, "package.json"));
  const exportsMap = manifest.exports as Record<string, { import?: string } | string>;
  const key = specifier === "@sentropic/diagram-canvas" ? "." : `.${specifier.slice("@sentropic/diagram-canvas".length)}`;
  const entry = exportsMap[key];
  const target = typeof entry === "string" ? entry : entry?.import;
  if (target === undefined) throw new Error(`canvas exports map has no entry for ${key}`);
  // The published entry is `dist/**.js`; the source it is built from is the
  // same path under `src/` with a `.ts` extension.
  return join(canvasDir, target.replace(/^\.\/dist\//, "src/").replace(/\.js$/, ".ts"));
}

function exportedNames(file: string, seen: Set<string>): Set<string> {
  const names = new Set<string>();
  if (seen.has(file) || !existsSync(file)) return names;
  seen.add(file);
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const name of namesInBraces(match[1]!)) names.add(name);
  }
  for (const match of source.matchAll(
    /export\s+(?:declare\s+)?(?:abstract\s+)?(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    names.add(match[1]!);
  }
  for (const match of source.matchAll(/export\s+\*\s+from\s+"(\.[^"]+)"/g)) {
    const target = join(dirname(file), match[1]!.replace(/\.js$/, ".ts"));
    for (const name of exportedNames(target, seen)) names.add(name);
  }
  return names;
}

describe("Diagram re-exports from the Svelte barrel", () => {
  it("re-exports only names the canvas source entries export", () => {
    const reexports = barrelReexports();
    expect([...reexports.keys()].sort()).toEqual([
      "@sentropic/diagram-canvas",
      "@sentropic/diagram-canvas/diagramSceneModel",
      "@sentropic/diagram-canvas/focus-bridge",
    ]);
    for (const [specifier, names] of reexports) {
      const exported = exportedNames(canvasSourceFor(specifier), new Set());
      const missing = names.filter((name) => !exported.has(name));
      expect(missing, `${specifier} does not export: ${missing.join(", ")}`).toEqual([]);
    }
    expect(reexports.get("@sentropic/diagram-canvas/focus-bridge")).toContain("occurrenceRef");
  });

  it("pins diagram-canvas at the exact version the workspace holds", () => {
    const svelte = readJson(join(packageDir, "package.json"));
    const canvas = readJson(join(canvasDir, "package.json"));
    const dependencies = svelte.dependencies as Record<string, string>;
    expect(dependencies["@sentropic/diagram-canvas"]).toBe(canvas.version);
  });
});
