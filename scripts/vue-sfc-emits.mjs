/**
 * Which files in a Vue package's `dist/` are OUTPUTS of its build — asked of
 * the compiler, not inferred from filenames.
 *
 * `dist/` outlives the build that filled it. `vue-tsc` and
 * `scripts/vue-sfc-build.mjs` emit one file per source and neither deletes the
 * emit of a file that has since been removed or renamed: the pre-Vapor naming
 * left `dist/Icon.js` next to the current `dist/Icon.vue.js`, and a deleted SFC
 * keeps its `.vue.js` for good. Nothing reads them back, so they only
 * accumulate — and a CI job that restores a cached `dist/` publishes them, with
 * whatever dependency they still name. So the build clears them first.
 *
 * WHICH FILES, AND WHY NOT BY NAME. The rule this replaces derived a source
 * path from the output's stem: `dist/X.js` came from `src/X.ts` and
 * `dist/X.vue.js` from `src/X.vue`. That is a guess about the compiler's
 * mapping, and every part of it can be wrong at once:
 *
 * - the mapping is `rootDir` -> `outDir`, both configuration values, so a
 *   package whose sources live elsewhere loses every live file;
 * - the emit extension is a property of the CONFIGURATION (`sourceMap`,
 *   `declarationMap`, `declaration`, `emitDeclarationOnly`), not of the name,
 *   so toggling a map silently reclassifies files as stale (or worse, keeps
 *   stale ones as live);
 * - a `.vue` file the build does not compile (every `*.test.vue`) is still a
 *   `src/` file with a matching stem, so its old emit was never cleared.
 *
 * `ts.getOutputFileNames` answers the first two, because it is the function the
 * compiler itself uses. What it cannot answer is `.vue` sources — TypeScript
 * does not enumerate them (they are not one of its source extensions) and
 * vue-tsc maps them through `@vue/language-core` to `<stem>.vue.js`, not
 * `<stem>.js`. Those come from the SFC list this build compiles, carrying the
 * SAME emit suffixes the compiler reported for its own sources, so the two
 * halves cannot disagree about `sourceMap` or `declarationMap`.
 *
 * Everything that is not an emit shape — stylesheets, `.svelte` files,
 * `package.json`, fonts — is left alone, whoever wrote it: a non-emitted asset
 * is not this function's business.
 */
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";

/** The shapes this build emits: compiled JS and its declarations, with maps. */
const EMIT_SHAPE = /(?:\.js|\.d\.ts)(?:\.map)?$/;

/** The source extensions `ts.getOutputFileNames` maps to an emit. */
const SOURCE_SHAPE = /\.(?:ts|tsx|mts|cts|d\.ts)$/;

/** Directories regenerated wholesale by the build; never inspected here. */
export const REGENERATED_DIRECTORIES = ["vapor", "classic-3.5"];

/** `*.test.vue` and `test-support/` are not part of a published build. */
const NOT_COMPILED = /\.test\.|\/test-support\/|__fixtures__/;

function walk(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute, base, out);
    else out.push(relative(base, absolute).split(sep).join("/"));
  }
  return out.sort();
}

const posix = (value) => value.split(sep).join("/");

/** The directory tsc itself would call the common source root: all sources' prefix. */
function commonSourceDirectory(fileNames, root) {
  const directories = fileNames.map((file) => posix(dirname(file)));
  if (directories.length === 0) return "";
  let common = directories[0].split("/");
  for (const directory of directories.slice(1)) {
    const parts = directory.split("/");
    let index = 0;
    while (index < common.length && index < parts.length && common[index] === parts[index]) index += 1;
    common = common.slice(0, index);
  }
  return posix(relative(root, common.join("/")));
}

/**
 * One package's build layout, as its configuration states it: the parsed
 * tsconfig, the compiler's emit mapping for every source it enumerates, and the
 * `rootDir` -> `outDir` pair that mapping is relative to. `rootDir` defaults to
 * the common source directory, exactly as tsc resolves it when the option is
 * absent (a package with no `rootDir` would otherwise map every source to
 * `dist/src/...` and the cleanup would delete the whole build).
 */
export function buildLayout({ root, configName = "tsconfig.json" }) {
  const absoluteRoot = resolve(root);
  const configPath = join(absoluteRoot, configName);
  if (!existsSync(configPath)) throw new Error(`${configName} is missing from ${root}`);
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) {
    throw new Error(`${configName}: ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, absoluteRoot, undefined, configPath);
  const outDir = parsed.options.outDir ? posix(relative(absoluteRoot, parsed.options.outDir)) : "";
  const rootDir = parsed.options.rootDir
    ? posix(relative(absoluteRoot, parsed.options.rootDir))
    : commonSourceDirectory(parsed.fileNames, absoluteRoot);
  const emit = new Map();
  if (!parsed.options.noEmit) {
    for (const fileName of parsed.fileNames) {
      const source = posix(relative(absoluteRoot, fileName));
      const outputs = ts
        .getOutputFileNames(parsed, fileName, !ts.sys.useCaseSensitiveFileNames)
        .map((file) => posix(relative(absoluteRoot, file)));
      emit.set(source, outputs);
    }
  }
  return { parsed, emit, outDir, rootDir };
}

/** A source path, expressed inside the build's `rootDir`. */
function inRootDir(source, rootDir) {
  return rootDir && source.startsWith(`${rootDir}/`) ? source.slice(rootDir.length + 1) : source;
}

/**
 * The suffixes the configuration emits next to a source stem, read off one of
 * the compiler's own mappings (`index.ts` -> `.js`, `.js.map`, `.d.ts`,
 * `.d.ts.map`), so an SFC's outputs follow the same emit flags.
 */
export function emitSuffixes({ root, configName = "tsconfig.json" }) {
  const { parsed, emit, outDir, rootDir } = buildLayout({ root, configName });
  const fromConfig = (parsed.options.declaration ? [".d.ts"] : []).concat(parsed.options.declarationMap && parsed.options.declaration ? [".d.ts.map"] : []);
  for (const [source, outputs] of emit) {
    if (!SOURCE_SHAPE.test(source)) continue;
    const stem = inRootDir(source, rootDir).replace(SOURCE_SHAPE, "");
    const prefix = outDir ? `${outDir}/${stem}` : stem;
    const suffixes = outputs.filter((output) => output.startsWith(prefix)).map((output) => output.slice(prefix.length));
    if (suffixes.length > 0) return suffixes.sort();
  }
  return fromConfig.length > 0 ? [".js", ...fromConfig].sort() : [".js"];
}

/** The `*.vue` files this build compiles, package-root-relative. */
export function sfcSources({ root, rootDir = "src" }) {
  const sourceDir = join(root, rootDir || "src");
  if (!existsSync(sourceDir)) return [];
  return walk(sourceDir)
    .filter((file) => file.endsWith(".vue") && !NOT_COMPILED.test(file))
    .map((file) => `${rootDir || "src"}/${file}`);
}

/**
 * Every file of `dist/` the build is responsible for, package-root-relative.
 * A file outside this set was written by a build that is no longer the current
 * one (or by hand) — no `src/` file of this build produces it.
 */
export function ownedOutputs({ root, configName = "tsconfig.json", outDir = "dist" }) {
  const layout = buildLayout({ root, configName });
  const owned = new Set();
  for (const outputs of layout.emit.values()) for (const output of outputs) owned.add(output);
  const suffixes = emitSuffixes({ root, configName });
  for (const source of sfcSources({ root, rootDir: layout.rootDir })) {
    const stem = `${outDir}/${inRootDir(source, layout.rootDir)}`;
    for (const suffix of suffixes) owned.add(`${stem}${suffix}`);
  }
  return owned;
}

/**
 * The stale emits: files under `dist/` whose shape says "an emit" and that no
 * source of this build produces. Regenerated directories are skipped, and so is
 * every file whose shape is not an emit (assets stay).
 */
export function staleOutputs({ root, configName = "tsconfig.json", outDir = "dist" }) {
  const distDir = join(root, outDir);
  if (!existsSync(distDir)) return [];
  const owned = ownedOutputs({ root, configName, outDir });
  return walk(distDir)
    .map((file) => `${outDir}/${file}`)
    .filter((file) => {
      if (REGENERATED_DIRECTORIES.some((directory) => file.startsWith(`${outDir}/${directory}/`))) return false;
      if (!EMIT_SHAPE.test(file)) return false;
      return !owned.has(file);
    });
}

/** Delete them, and report what went. */
export function clearStaleOutputs({ root, configName = "tsconfig.json", outDir = "dist" }) {
  const stale = staleOutputs({ root, configName, outDir });
  for (const file of stale) rmSync(join(root, file), { force: true });
  return stale;
}
