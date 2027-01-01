/**
 * The package has no DOM, no framework, no renderer, and exactly ONE bare import
 * specifier: `@sentropic/diagram-core`, the edge the target DAG declares.
 *
 * Four guards, failing at four different moments:
 *   1. THE COMPILER. `tsconfig.json` gives src `lib: ["ES2022"]` and `types: []`,
 *      so `document`, `window` and every node builtin are unresolvable names
 *      there. A module reaching for one fails `npm run build`. Asserted here by
 *      reading the configuration, so a widened `lib` is caught too.
 *   2. THE RUNTIME. This suite runs in vitest's `node` environment with no jsdom,
 *      and exercises the barrel with a throwing proxy installed under both names.
 *   3. THE SOURCE. Every module reachable from the barrel is read and its import
 *      specifiers checked against the one allowed bare name.
 *   4. THE MANIFEST. The promises the repository's layering guard and its
 *      licensing gate rely on: publishable (DC-2a BF-5), one dependency,
 *      that dependency pinned exact and public.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import * as canvas from "../src/index.js";
import { VIEW, sampleState } from "./fixtures.js";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = join(here, "..");
const srcDir = join(packageDir, "src");

/** The one bare specifier this package may name. Everything else must be relative. */
const ALLOWED_BARE = "@sentropic/diagram-core";

function sourceFiles(dir: string): readonly string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

function importSpecifiers(source: string): readonly string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) found.push(match[1] as string);
  for (const match of source.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) found.push(match[1] as string);
  return found;
}

describe("no DOM at runtime", () => {
  it("imports the whole barrel in Node with no DOM present", () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
    expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
    expect(typeof canvas.buildScene).toBe("function");
    expect(typeof canvas.hitTest).toBe("function");
    expect(typeof canvas.worldToDevice).toBe("function");
  });

  it("fails loudly if a DOM global is ever touched, rather than silently degrading", () => {
    const trap = new Proxy(
      {},
      {
        get: () => {
          throw new Error("a DOM global was read by @sentropic/diagram-canvas");
        },
      },
    );
    const globals = globalThis as unknown as Record<string, unknown>;
    globals["document"] = trap;
    globals["window"] = trap;
    globals["devicePixelRatio"] = trap;
    try {
      // The whole pipeline, not one function: build a scene, hit it in world
      // space and in device space, and run a marquee over it.
      const frame = canvas.buildScene(sampleState(), VIEW);
      expect(frame.items.length).toBeGreaterThan(0);
      expect(canvas.hitTest(frame, { x: 20, y: 10 })).toBeDefined();
      expect(
        canvas.hitTestAtDevicePoint(frame, { x: 0, y: 0, zoom: 2 }, { cssWidth: 100, cssHeight: 100, devicePixelRatio: 2 }, { x: 80, y: 40 }),
      ).toBeDefined();
      expect(canvas.hitTestRegion(frame, { x: -10, y: -10, width: 100, height: 100 }, { mode: "intersect" }).length).toBeGreaterThan(0);
    } finally {
      delete globals["document"];
      delete globals["window"];
      delete globals["devicePixelRatio"];
    }
  });
});

describe("no DOM, no framework, one declared dependency in the source", () => {
  const files = sourceFiles(srcDir);

  it("sees every source module", () => {
    // A floor, so a moved folder empties the set and fails instead of passing.
    expect(files.length).toBeGreaterThanOrEqual(6);
  });

  it("introduces no background work, listeners, observers or workers", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
      if (/\b(setTimeout|setInterval|requestAnimationFrame|addEventListener|ResizeObserver|MutationObserver|Worker)\s*\(/.test(code)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("imports nothing but its own relative modules and @sentropic/diagram-core", () => {
    const offenders: string[] = [];
    for (const file of files) {
      for (const specifier of importSpecifiers(readFileSync(file, "utf8"))) {
        if (specifier.startsWith("./") || specifier.startsWith("../")) continue;
        if (specifier === ALLOWED_BARE) continue;
        offenders.push(`${file.slice(packageDir.length + 1)} -> ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("really does import the one allowed dependency, so the rule above is not vacuous", () => {
    const bare = files.flatMap((file) =>
      importSpecifiers(readFileSync(file, "utf8")).filter((specifier) => !specifier.startsWith(".")),
    );
    expect(new Set(bare)).toEqual(new Set([ALLOWED_BARE]));
    expect(bare.length).toBeGreaterThanOrEqual(3);
  });

  it("names no renderer, webgl, framework or design system module", () => {
    const forbidden = /(^|\/)(renderer|webgl-[^/]*)(\.js)?$|@sentropic\/(design-system|dataviz|graph)|^(svelte|react|vue|@angular)/;
    const offenders: string[] = [];
    for (const file of files) {
      for (const specifier of importSpecifiers(readFileSync(file, "utf8"))) {
        if (forbidden.test(specifier)) offenders.push(`${file.slice(packageDir.length + 1)} -> ${specifier}`);
      }
    }
    // `@sentropic/graph` is in that pattern on purpose. The DAG declares the edge
    // `diagram-canvas -> graph`, and this slice does NOT pose it: the scene is
    // built from persisted view geometry, so it needs no layout and no render
    // geometry. See README, "The graph edge this slice does not pose".
    expect(offenders).toEqual([]);
  });

  it("writes no DOM global in executable code", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "$1")
        .replace(/"(?:[^"\\]|\\.)*"/g, '""')
        .replace(/'(?:[^'\\]|\\.)*'/g, "''")
        .replace(/`(?:[^`\\]|\\.)*`/g, "``");
      for (const name of ["document", "window", "navigator", "globalThis", "process", "require", "devicePixelRatio"]) {
        if (new RegExp(`\\b${name}\\b`).test(code)) offenders.push(`${file.slice(packageDir.length + 1)} -> ${name}`);
      }
    }
    // `document` is a LOCAL name throughout this package (it consumes semantic
    // documents), and `devicePixelRatio` is a FIELD of `Viewport`. Both are ours;
    // the point of the scan is the globals that are not.
    const ours = (entry: string) => entry.endsWith("-> document") || entry.endsWith("-> devicePixelRatio");
    expect(offenders.filter((entry) => !ours(entry))).toEqual([]);
  });
});

describe("the manifest keeps the promises the repository's guards rely on", () => {
  const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as {
    readonly name: string;
    readonly version: string;
    readonly private?: boolean;
    readonly publishConfig?: { readonly access?: string };
    readonly files?: readonly string[];
    readonly dependencies?: Readonly<Record<string, string>>;
    readonly devDependencies?: Readonly<Record<string, string>>;
    readonly peerDependencies?: Readonly<Record<string, string>>;
    readonly optionalDependencies?: Readonly<Record<string, string>>;
  };

  it("is publishable, like the public dependency it names (DC-2a BF-5)", () => {
    expect(manifest.name).toBe("@sentropic/diagram-canvas");
    expect(manifest.version).toBe("0.40.0");
    // DC-2a BF-5: `@sentropic/design-system-svelte` depends on this package for
    // the scene host (`DiagramSceneFigure`), and a PUBLISHED package naming a
    // private one installs broken for everyone. The manifest therefore drops
    // the `private` flag and ships `dist` only, with the same `files` shape
    // as `@sentropic/diagram-core`. The publishable count is pinned by
    // `scripts/verify-publishable-licensing.test.mjs`, not restated here.
    expect(manifest.private).toBeUndefined();
    expect(manifest.publishConfig?.access).toBe("public");
    expect(manifest.files).toEqual(["dist", "!dist/**/*.map", "!dist/.srchash", "contracts"]);
  });

  it("declares exactly one dependency, and no dependency of any other kind", () => {
    expect(manifest.dependencies).toEqual({ "@sentropic/diagram-core": "0.25.0" });
    expect(manifest.devDependencies).toBeUndefined();
    expect(manifest.peerDependencies).toBeUndefined();
    expect(manifest.optionalDependencies).toBeUndefined();
  });

  it("aligns the released versions and workspace pins", () => {
    const root = join(packageDir, "..", "..");
    const entries = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")).packages;
    const footerChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — Two-line package footers[\s\S]*?(?=^## )/m)?.[0];
    const footerGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### Two-line package footers[\s\S]*?(?=^### )/m)?.[0];
    const dossierChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — Dossier diagram preset[\s\S]*?(?=^## )/m)?.[0];
    const dossierGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### Dossier diagram preset[\s\S]*?(?=^### )/m)?.[0];
    const siteChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — Site marketing primitives[\s\S]*?(?=^## )/m)?.[0];
    const siteGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### Site marketing primitives[\s\S]*?(?=^### )/m)?.[0];
    for (const [version, tag, note, guide] of [
      ["0.28.0", "diagram-canvas", footerChangelog, footerGuide],
      ["0.71.0", "svelte", dossierChangelog, dossierGuide],
      ["0.65.0-next.0", "vue", siteChangelog, siteGuide],
    ] as const) {
      expect(note).toContain(version);
      expect(guide).toContain(`${tag}-v${version}`);
    }
    const sequenceChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — Sequence diagrams and lifecycle state machines[\s\S]*?(?=^## )/m)?.[0];
    const sequenceGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### Sequence diagrams and lifecycle state machines[\s\S]*?(?=^### )/m)?.[0];
    for (const [version, tag, note, guide] of [
      ["0.29.0", "diagram-canvas", sequenceChangelog, sequenceGuide],
      ["0.72.0", "svelte", sequenceChangelog, sequenceGuide],
      ["0.66.0-next.0", "vue", sequenceChangelog, sequenceGuide],
      ["0.20.0", "elements", sequenceChangelog, sequenceGuide],
      ["0.8.0", "dataviz-svelte", sequenceChangelog, sequenceGuide],
      ["0.11.0-next.0", "dataviz-vue", sequenceChangelog, sequenceGuide],
    ] as const) {
      expect(note).toContain(version);
      expect(guide).toContain(`${tag}-v${version}`);
    }
    const erdChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — ERD card quality[\s\S]*?(?=^## )/m)?.[0];
    const erdGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### ERD card quality[\s\S]*?(?=^### )/m)?.[0];
    for (const [version, tag, note, guide] of [
      ["0.28.0", "diagram-canvas", erdChangelog, erdGuide],
    ] as const) {
      expect(note).toContain(version);
      expect(guide).toContain(`${tag}-v${version}`);
    }
    const onLinkChangelog = readFileSync(join(root, "CHANGELOG.md"), "utf8").match(/^## Unreleased — On-link labels[\s\S]*?(?=^## )/m)?.[0];
    const onLinkGuide = readFileSync(join(root, "docs/release.md"), "utf8").match(/^### `r7` on-link labels[\s\S]*?(?=^### )/m)?.[0];
    for (const [version, tag] of [
      ["0.28.0", "diagram-canvas"],
      ["0.71.0", "svelte"],
      ["0.65.0-next.0", "vue"],
      ["0.19.0", "elements"],
      ["0.8.0", "diagram-codecs"],
    ] as const) {
      expect(onLinkChangelog).toContain(version);
      expect(onLinkGuide).toContain(`${tag}-v${version}`);
    }
    // Check each package against the changelog and guide for its own release.
    const sections = (file: string, level: string): readonly string[] =>
      readFileSync(join(root, file), "utf8").split(new RegExp(`^(?=${level} )`, "m"));
    const section = (file: string, level: string, title: string): string | undefined =>
      sections(file, level).find((entry) => entry.startsWith(level) && entry.split("\n")[0]!.includes(title));
    const releases = [
      ["packages/diagram-canvas", "0.40.0", "diagram-canvas", "BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0", "BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0"],
      ["packages/elements", "0.30.0", "elements", "Comment screens of Pages in Svelte", "Comment screens of Pages in Svelte"],
      ["packages/components-svelte", "0.80.0", "svelte", "Comment screens of Pages in Svelte", "Comment screens of Pages in Svelte"],
      ["packages/components-vue", "0.70.0-next.2", "vue", "Comment screens of Pages in Svelte", "Comment screens of Pages in Svelte"],
      ["packages/diagram-core", "0.25.0", "diagram-core", "BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0", "BPMN editing, Diagram Core 0.25.0 and Diagram Canvas 0.40.0"],
      ["packages/components-react", "0.44.0", "react", "BPMN editing in the component packages", "BPMN editing in the component packages"],
      ["packages/components-preact", "0.5.0", "preact", "BPMN editing in the component packages", "BPMN editing in the component packages"],
      ["packages/components-angular", "0.44.0", "angular", "BPMN editing in the component packages", "BPMN editing in the component packages"],
      ["packages/diagram-codecs", "0.11.1", "diagram-codecs", "Diagram Codecs 0.11.1", "Diagram Codecs 0.11.1"],
      ["packages/dataviz-svelte", "0.8.0", "dataviz-svelte", "Sequence diagrams and lifecycle state machines", "Sequence diagrams and lifecycle state machines"],
      ["packages/dataviz-vue", "0.11.0-next.0", "dataviz-vue", "Sequence diagrams and lifecycle state machines", "Sequence diagrams and lifecycle state machines"],
    ] as const;
    const [canvas, elements, svelte, vue, core, react, preact, angular] = releases.map(([, version]) => version);
    for (const [path, version, tag, changelogTitle, guideTitle] of releases) {
      const workspace = JSON.parse(readFileSync(join(root, path, "package.json"), "utf8"));
      expect(workspace.version, path).toBe(version);
      expect(entries[path].version, path).toBe(version);
      const changelog = section("CHANGELOG.md", "##", changelogTitle);
      expect(changelog, `${path} has no CHANGELOG section titled ${changelogTitle}`).toBeDefined();
      expect(changelog).toContain(version);
      const guide = section("docs/release.md", "###", guideTitle);
      expect(guide, `${path} has no release-guide section titled ${guideTitle}`).toBeDefined();
      expect(guide).toContain(`${tag}-v${version}`);
    }
    // Earlier releases that the current versions supersede keep their own
    // CHANGELOG and release-guide sections.
    for (const [version, tag, title] of [
      ["0.23.0", "diagram-core", "Diagram Core 0.23.0: retype command and placement size locks"],
      ["0.24.0", "diagram-core", "DiagramView and diagram display sizes"],
      ["0.39.0", "diagram-canvas", "Svelte 0.78.0, Diagram Canvas 0.39.0 and badge colours"],
      ["0.38.0", "diagram-canvas", "DiagramView and diagram display sizes"],
      ["0.79.0", "svelte", "BPMN editing in the component packages"],
      ["0.29.0", "elements", "BPMN editing in the component packages"],
      ["0.70.0-next.1", "vue", "BPMN editing in the component packages"],
      ["0.78.0", "svelte", "Svelte 0.78.0, Diagram Canvas 0.39.0 and badge colours"],
      ["0.28.0", "elements", "DiagramView and diagram display sizes"],
      ["0.70.0-next.0", "vue", "DiagramView and diagram display sizes"],
      ["0.43.0", "react", "DiagramView and diagram display sizes"],
      ["0.4.0", "preact", "DiagramView and diagram display sizes"],
      ["0.43.0", "angular", "DiagramView and diagram display sizes"],
      ["0.77.0", "svelte", "DiagramView and diagram display sizes"],
      ["0.37.0", "diagram-canvas", "Bilingual diagrams and complete Atlas titles"],
      ["0.76.0", "svelte", "Bilingual diagrams and complete Atlas titles"],
      ["0.69.0-next.0", "vue", "Bilingual diagrams and complete Atlas titles"],
      ["0.42.0", "react", "Bilingual diagrams and complete Atlas titles"],
      ["0.3.0", "preact", "Bilingual diagrams and complete Atlas titles"],
      ["0.42.0", "angular", "Bilingual diagrams and complete Atlas titles"],
      ["0.27.0", "elements", "Bilingual diagrams and complete Atlas titles"],
      ["0.36.0", "diagram-canvas", "Diagram Canvas 0.36.0: shared notation adapters and headless decision dossier"],
      ["0.26.0", "elements", "Elements 0.26.0: Portrait 9:16 dossier mount and public layout subpath"],
      ["0.75.2", "svelte", "Button labels"],
      ["0.68.1-next.0", "vue", "Button labels"],
      ["0.35.0", "diagram-canvas", "Diagram Canvas 0.35.0: Portrait 9:16, folding and ArchiMate v2 routing"],
      ["0.34.0", "diagram-canvas", "Diagram Canvas 0.34.0: legible ArchiMate sheets"],
      ["0.24.3", "elements", "Diagram Canvas 0.34.0: legible ArchiMate sheets"],
      ["0.33.2", "diagram-canvas", "Folded Focus diagram labels"],
      ["0.24.2", "elements", "Folded Focus diagram labels"],
      ["0.68.0-next.0", "vue", "Vue 0.68.0-next.0: ontology-studio, Portrait 9:16 and ArchiMate parity"],
    ] as const) {
      const changelog = section("CHANGELOG.md", "##", title);
      expect(changelog, `no CHANGELOG section titled ${title}`).toBeDefined();
      expect(changelog).toContain(version);
      const guide = section("docs/release.md", "###", title);
      expect(guide, `no release-guide section titled ${title}`).toBeDefined();
      expect(guide).toContain(`${tag}-v${version}`);
    }
    expect(entries["packages/elements"].dependencies).not.toHaveProperty("@sentropic/diagram-core");
    const pins = [
      ["apps/docs", "dependencies", "@sentropic/diagram-core", core],
      ["packages/diagram-canvas", "dependencies", "@sentropic/diagram-core", core],
      ["apps/docs", "dependencies", manifest.name, canvas],
      ["apps/docs", "dependencies", "@sentropic/design-system-svelte", svelte],
      ["apps/docs", "dependencies", "@sentropic/design-system-vue", vue],
      ["packages/artifact-shell", "peerDependencies", "@sentropic/design-system-svelte", svelte],
      ["packages/artifact-shell", "devDependencies", "@sentropic/design-system-svelte", svelte],
      ["packages/citation-svelte", "peerDependencies", "@sentropic/design-system-svelte", "^0.68.0 || ^0.72.0 || ^0.73.0 || ^0.74.0 || ^0.75.1 || ^0.76.0 || ^0.77.0 || ^0.78.0 || ^0.79.0 || ^0.80.0"],
      ["apps/docs", "dependencies", "@sentropic/design-system-preact", preact],
      ["apps/docs", "dependencies", "@sentropic/design-system-react", react],
      ["apps/docs", "dependencies", "@sentropic/design-system-angular", angular],
      ["packages/components-react", "dependencies", manifest.name, canvas],
      ["packages/components-preact", "dependencies", manifest.name, canvas],
      ["packages/components-preact", "devDependencies", "@sentropic/design-system-react", react],
      ["packages/components-angular", "dependencies", manifest.name, canvas],
      ["packages/components-angular", "dependencies", "@sentropic/design-system-preact", preact],
      ["packages/dataviz-preact", "dependencies", "@sentropic/design-system-preact", preact],
      ["packages/dataviz-preact", "devDependencies", "@sentropic/design-system-react", react],
      ["packages/dataviz-react", "dependencies", "@sentropic/design-system-react", react],
      ["packages/dataviz-angular", "dependencies", "@sentropic/design-system-angular", angular],
      ["packages/components-svelte", "dependencies", manifest.name, canvas],
      ["packages/components-vue", "dependencies", manifest.name, canvas],
      ["packages/components-vue", "peerDependencies", "@sentropic/design-system-elements", elements],
      ["packages/dataviz-svelte", "dependencies", "@sentropic/design-system-svelte", svelte],
      ["packages/dataviz-vue", "dependencies", "@sentropic/design-system-vue", vue],
      ["packages/diagram-codecs", "dependencies", manifest.name, canvas],
      ["packages/elements", "dependencies", manifest.name, canvas],
      ["packages/elements", "dependencies", "@sentropic/design-system-svelte", svelte],
    ] as const;
    for (const [path, field, dependency, version] of pins) {
      const workspace = JSON.parse(readFileSync(join(root, path, "package.json"), "utf8"));
      expect(workspace[field]?.[dependency], path).toBe(version);
      expect(entries[path][field]?.[dependency], path).toBe(version);
    }
  });

  it("pins a public dependency at the exact version the workspace holds", () => {
    const core = JSON.parse(readFileSync(join(packageDir, "..", "diagram-core", "package.json"), "utf8")) as {
      readonly version: string;
      readonly private?: boolean;
      readonly publishConfig?: { readonly access?: string };
    };
    expect(manifest.dependencies!["@sentropic/diagram-core"]).toBe(core.version);
    expect(core.private).toBeUndefined();
    expect(core.publishConfig?.access).toBe("public");
  });

  it("compiles src without the DOM lib and without ambient types", () => {
    const options = JSON.parse(
      readFileSync(join(packageDir, "tsconfig.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""),
    ) as { readonly compilerOptions: { readonly lib: readonly string[]; readonly types: readonly string[] } };
    expect(options.compilerOptions.lib).toEqual(["ES2022"]);
    expect(options.compilerOptions.types).toEqual([]);
  });
});
