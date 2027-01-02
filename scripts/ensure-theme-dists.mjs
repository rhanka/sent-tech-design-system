// Ensure every buildable library package under packages/ has an up-to-date dist/.
//
// Replaces the old hardcoded predev/prebuild chain in apps/docs (which rebuilt
// the 3 component packages + ~126 themes unconditionally, every dev start and
// every CI build — and had to be hand-edited each time a theme was added).
//
// Two properties matter:
//  - Auto-discovery: the list comes from the workspace graph, so adding a theme
//    needs no script edit.
//  - Incremental, by CONTENT HASH: a package is rebuilt only when the hash of
//    its sources changed since its dist was built (the hash is stored in
//    dist/.srchash). Content-based (not mtime) so it stays correct after a CI
//    `actions/cache` restore — restored files get fresh mtimes that would fool
//    an mtime check, but their content hash is unchanged, so cached dists are
//    correctly skipped and only genuinely-changed packages rebuild.
//
// --no-hash: always rebuild the selected packages and leave NO dist/.srchash
// marker behind (a stale marker is removed). Publish workflows use this: npm
// pack includes dotfiles inside an included `files` directory, so a marker
// written here would ship inside the published tarball.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { getOrderedWorkspaces } from "./run-workspaces.mjs";

const dependencyFields = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packagesDir = join(root, "packages") + sep;

// Build outputs / deps to exclude from the source hash. `css` is the themes
// package's generated stylesheet output (build:css writes there).
const SKIP = new Set(["node_modules", "dist", "css", ".turbo", ".svelte-kit"]);

// Throwaway Chrome profiles the graph golden tests create inside
// packages/graph (`.engram-cdp-prof-<pid>-<ts>`, git-ignored). They hold a
// dangling `SingletonCookie` symlink once Chrome exits, which made
// readFileSync throw ENOENT when tests ran before a build (graph-publish.yml).
const SKIP_PREFIXES = [".engram-cdp-prof-"];

// Deterministic hash of every source file (path + content) in the package,
// excluding build outputs and deps. Only regular files are hashed: symlinks,
// sockets and the like are not sources.
function sourceHash(pkgDir) {
  const files = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (SKIP.has(e.name) || SKIP_PREFIXES.some((prefix) => e.name.startsWith(prefix))) continue;
      const p = join(d, e.name);
      if (p === join(root, "packages/components-react/src/diagram-port") ||
        p === join(root, "packages/components-react/src/carousel-port")) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) files.push(p);
    }
  };
  walk(pkgDir);
  // Both consume the shared diagram styles. The React build also emits
  // the JSX figure from the Preact sources and its runtime adapters.
  if (["components-react", "components-angular"].some(name => pkgDir === join(root, "packages", name))) {
    files.push(join(root, "scripts/build-diagram-styles.mjs"), join(root, "packages/components-preact/scripts/build-styles.mjs"));
    for (const part of ["Card", "CardHeader", "FoldToggle", "Zone", "ZoneHeader", "SceneFigure", "Drawing", "LinkLayer"]) {
      files.push(join(root, "packages/components-svelte/src/lib/Diagram" + part + ".svelte"));
    }
    if (pkgDir.endsWith("components-react")) {
      const jsx = join(root, "packages/components-preact");
      walk(join(jsx, "src/diagram"));
      for (const part of ["src/DiagramCard.tsx", "src/DiagramZone.tsx", "src/DiagramSceneFigure.tsx",
        "src/Carousel.tsx", "react/runtime.ts", "react/signals.ts", "scripts/emit-react.mjs"]) files.push(join(jsx, part));
    }
  }
  // Vue builds share their compiler/lint implementation at repository level.
  // Include it in the content hash so a restored dist cannot bypass a gate
  // after only a shared script, compiler pin or base TS config changes.
  if (["components-vue", "dataviz-vue"].some((name) => pkgDir === join(root, "packages", name))) {
    for (const file of ["scripts/vue-sfc-build.mjs", "scripts/vue-vapor-source.mjs",
      "scripts/vue-vapor-lint.mjs", "scripts/vue-vapor-legacy.json", "package-lock.json",
      "tsconfig.base.json", "packages/components-vue/scripts/vapor-sfc.d.ts"]) files.push(join(root, file));
  }
  files.sort();
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f.startsWith(pkgDir + sep) ? f.slice(pkgDir.length) : "@shared" + f.slice(root.length));
    h.update("\0");
    h.update(readFileSync(f));
    h.update("\0");
  }
  return h.digest("hex");
}

function storedHash(pkgDir) {
  const f = join(pkgDir, "dist", ".srchash");
  try {
    return readFileSync(f, "utf8").trim();
  } catch {
    return null;
  }
}

// A matching source hash cannot make an incomplete restored dist reusable.
// Check concrete public entry points, including nested export conditions.
function hasPublishedEntries(workspace) {
  // The source-level parity guard also needs the emitted JSX after a cache restore.
  if (workspace.name === "@sentropic/design-system-react" &&
      ["src/diagram-port/DiagramSceneFigure.tsx", "src/carousel-port/Carousel.tsx"]
        .some(path => !existsSync(join(workspace.dir, path)))) return false;
  const targets = [];
  const collect = (value) => {
    if (typeof value === "string") targets.push(value);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  for (const field of ["main", "module", "types", "svelte", "exports"]) collect(workspace.manifest[field]);
  return targets.filter((target) => /^(?:\.\/)?dist\//.test(target) && !target.includes("*"))
    .every((target) => existsSync(join(workspace.dir, target)));
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: false });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// 1) Preserve the overlay step the old prebuild ran first.
run(process.execPath, [join(root, "scripts", "ensure-compare-local-overlays.mjs")], root);

function localDeps(manifest, localNames) {
  const deps = new Set();
  for (const field of dependencyFields) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (localNames.has(name)) deps.add(name);
    }
  }
  return deps;
}

function dependencyClosure(seedNames, workspaces) {
  if (!seedNames) return null;
  const byName = new Map(workspaces.map((workspace) => [workspace.name, workspace]));
  const localNames = new Set(byName.keys());
  const result = new Set();

  function visit(name) {
    if (result.has(name)) return;
    const workspace = byName.get(name);
    if (!workspace) return;
    for (const dep of localDeps(workspace.manifest, localNames)) visit(dep);
    result.add(name);
  }

  for (const name of seedNames) visit(name);
  return result;
}

const workspacesArg = process.argv.find((value) => value.startsWith("--workspaces="));
const selectedNames = workspacesArg
  ? new Set(workspacesArg.slice("--workspaces=".length).split(",").map((value) => value.trim()).filter(Boolean))
  : null;
const noHash = process.argv.includes("--no-hash");

// 2) Build only packages whose source hash changed (or that have no dist), in
//    dependency order. With --workspaces, include local dependencies of the
//    selected workspaces so each shard can build/test independently.
const orderedWorkspaces = getOrderedWorkspaces(root);
const buildNames = dependencyClosure(selectedNames, orderedWorkspaces);
const targets = orderedWorkspaces.filter(
  (w) =>
    (!buildNames || buildNames.has(w.name)) &&
    (w.dir + sep).startsWith(packagesDir) &&
    w.manifest.scripts?.build &&
    existsSync(join(w.dir, "src")),
);

let built = 0;
let skipped = 0;
for (const w of targets) {
  const hash = sourceHash(w.dir);
  const distDir = join(w.dir, "dist");
  const marker = join(distDir, ".srchash");
  if (!noHash && existsSync(distDir) && storedHash(w.dir) === hash && hasPublishedEntries(w)) {
    skipped += 1;
    continue;
  }
  console.log(`[ensure-theme-dists] build ${w.name}`);
  run("npm", ["run", "build"], w.dir);
  if (noHash) rmSync(marker, { force: true });
  else writeFileSync(marker, hash + "\n");
  built += 1;
}

console.log(`[ensure-theme-dists] ${built} built, ${skipped} up-to-date (of ${targets.length} packages)`);
