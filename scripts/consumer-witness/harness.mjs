/**
 * Consumer witness harness for the framework packages' published `dist/`.
 *
 * `packages/components-svelte/tests/packaging/` established the method: the
 * built `dist/` is staged as a real `node_modules/@sentropic/design-system-*`
 * inside a throwaway app, and a consumer-shaped toolchain has to use it. This
 * module is the shared half of the same witness for React, Vue, Angular and
 * Preact, whose components ship as `.js` rather than `.svelte`:
 *
 * - `stageConsumer` unpacks the `npm pack` tarball into a throwaway app as an
 *   installed directory — what a consumer receives, not a copy of this
 *   checkout's `dist/` — and links only the dependency closure the package
 *   declares (plus the app's own framework runtimes), so nothing is installed
 *   and nothing is simulated;
 * - `bundle` runs a real esbuild production bundle of an entry that mounts
 *   `Accordion` (with its icons), a `Button` carrying an `Icon` and a
 *   `DataTable` — the three components the consumer reports kept naming;
 * - `mountInJsdom` executes that bundle against a DOM, so the witness proves a
 *   mount rather than a parse;
 * - `packTarball` reads what `npm pack` really ships, which is the only thing a
 *   consumer ever receives.
 *
 * Deliberately NOT here: computed-style proof. jsdom has no cascade worth
 * trusting (`@layer` included), so the icon token rule is asserted on the CSS
 * bytes here and on real computed styles in `dev-mount.mjs`, which drives
 * Chromium over CDP.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The five framework dists this harness serves, keyed by framework. */
export const FRAMEWORKS = {
  react: { dir: "components-react", name: "@sentropic/design-system-react" },
  vue: { dir: "components-vue", name: "@sentropic/design-system-vue" },
  angular: { dir: "components-angular", name: "@sentropic/design-system-angular" },
  preact: { dir: "components-preact", name: "@sentropic/design-system-preact" },
  svelte: { dir: "components-svelte", name: "@sentropic/design-system-svelte" }
};

/** The witness content: one item open, two rows, one action with an icon. */
export const ITEMS = [
  { id: "one", title: "First", content: "First panel body." },
  { id: "two", title: "Second", content: "Second panel body." },
  { id: "three", title: "Third", content: "Third panel body." }
];
export const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "state", label: "State" }
];
export const ROWS = [
  { id: "r1", name: "plume", state: "open" },
  { id: "r2", name: "sillage", state: "closed" }
];

export const HTML = [
  "<!doctype html>",
  '<html lang="en">',
  "  <head>",
  '    <meta charset="utf-8" />',
  "    <title>DS consumer witness</title>",
  "  </head>",
  "  <body>",
  '    <app-root></app-root>',
  '    <div id="page"></div>',
  "  </body>",
  "</html>",
  ""
].join("\n");

/** `require` anchored at the workspace root: esbuild, babel and jsdom live there. */
export function workspaceRequire(repoRoot) {
  return createRequire(path.join(repoRoot, "package.json"));
}

/**
 * What the WITNESS APP declares, as a consumer app does: the framework runtime
 * it renders with. The package under test declares its peers, not the app's
 * own entry points, so both sides are roots of the staged closure.
 */
export const APP_RUNTIMES = {
  react: ["react", "react-dom"],
  preact: ["preact"],
  vue: ["vue"],
  angular: ["@angular/compiler", "@angular/common", "@angular/core", "@angular/platform-browser", "rxjs", "tslib"],
  svelte: ["svelte"]
};

/**
 * The witness application, as plain JavaScript: no JSX, no SFC, no decorator
 * syntax — nothing but what a consumer's bundler would hand the browser.
 */
export function appSource(framework) {
  const { name } = FRAMEWORKS[framework];
  const data = `const items = ${JSON.stringify(ITEMS)};
const columns = ${JSON.stringify(COLUMNS)};
const rows = ${JSON.stringify(ROWS)};`;

  if (framework === "react") {
    return `import React, { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { Accordion, Button, DataTable, Icon } from "${name}";
import "${name}/styles.css";

${data}

function App() {
  return h(React.Fragment, null,
    h("div", { id: "toolbar" }, h(Button, { variant: "secondary", icon: "settings" }, "Settings")),
    h("div", { id: "icon" }, h(Icon, { name: "settings", title: "Settings icon" })),
    h("div", { id: "icon-explicit" }, h(Icon, { name: "target", strokeWidth: 1.5 })),
    h("div", { id: "accordion" }, h(Accordion, { items, open: ["one"] })),
    h("div", { id: "table" }, h(DataTable, { columns, rows }))
  );
}

createRoot(document.getElementById("page")).render(h(App));
`;
  }
  if (framework === "preact") {
    return `import { h, Fragment, render } from "preact";
import { Accordion, Button, DataTable, Icon } from "${name}";
import "${name}/styles.css";

${data}

function App() {
  return h(Fragment, null,
    h("div", { id: "toolbar" }, h(Button, { variant: "secondary", icon: "settings" }, "Settings")),
    h("div", { id: "icon" }, h(Icon, { name: "settings", title: "Settings icon" })),
    h("div", { id: "icon-explicit" }, h(Icon, { name: "target", strokeWidth: 1.5 })),
    h("div", { id: "accordion" }, h(Accordion, { items, open: ["one"] })),
    h("div", { id: "table" }, h(DataTable, { columns, rows }))
  );
}

render(h(App), document.getElementById("page"));
`;
  }
  if (framework === "vue") {
    return `import { createApp, h } from "vue";
import { Accordion, Button, DataTable, Icon } from "${name}";
import "${name}/styles.css";

${data}

const App = {
  name: "WitnessApp",
  render() {
    return h("div", null, [
      h("div", { id: "toolbar" }, [h(Button, { variant: "secondary", icon: "settings" }, () => "Settings")]),
      h("div", { id: "icon" }, [h(Icon, { name: "settings", title: "Settings icon" })]),
      h("div", { id: "icon-explicit" }, [h(Icon, { name: "target", strokeWidth: 1.5 })]),
      h("div", { id: "accordion" }, [h(Accordion, { items, open: ["one"] })]),
      h("div", { id: "table" }, [h(DataTable, { columns, rows })])
    ]);
  }
};

createApp(App).mount("#page");
`;
  }
  return `import "@angular/compiler";
import { Component, provideZonelessChangeDetection } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { Accordion, Button, DataTable, Icon } from "${name}";
import "${name}/styles.css";

${data}

let App = class WitnessApp {
  items = items;
  columns = columns;
  rows = rows;
};

App = Component({
  selector: "app-root",
  standalone: true,
  imports: [Accordion, Button, DataTable, Icon],
  template: \`
    <div id="toolbar"><st-button variant="secondary" icon="settings">Settings</st-button></div>
    <div id="icon"><st-icon name="settings" title="Settings icon"></st-icon></div>
    <div id="icon-explicit"><st-icon name="target" [strokeWidth]="1.5"></st-icon></div>
    <div id="accordion"><st-accordion [items]="items" [open]="['one']"></st-accordion></div>
    <div id="table"><st-data-table [columns]="columns" [rows]="rows"></st-data-table></div>
  \`
})(App);

bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] });
`;
}

function linkModuleDir(modulesDir, name, resolvedDir) {
  const linkPath = path.join(modulesDir, name);
  if (existsSync(linkPath)) return;
  mkdirSync(path.dirname(linkPath), { recursive: true });
  symlinkSync(realpathSync(resolvedDir), linkPath);
}

/**
 * The directory the staged tree resolves `name` to — the link target under
 * `modules/`, which is the copy a consumer's own resolution meets — or null
 * when the tree holds no such name. A peer is validated here and not against a
 * namesake in whichever checkout tree happens to declare it: npm never nests a
 * peer under its declarer, so the top-level link is the only copy a consumer
 * can meet.
 */
function stagedPackageDir(modulesDir, name) {
  const linkPath = path.join(modulesDir, name);
  if (!existsSync(linkPath)) return null;
  try {
    return realpathSync(linkPath);
  } catch {
    return null;
  }
}

function resolvePackageDir(name, fromDirs) {
  for (const fromDir of fromDirs) {
    const resolved = packageDirOf(name, fromDir);
    if (resolved) return resolved;
  }
  return null;
}

/** The directory a package name resolves to from `fromDir`, or null. */
function packageDirOf(name, fromDir) {
  const requireFrom = createRequire(path.join(fromDir, "package.json"));
  try {
    return path.dirname(requireFrom.resolve(`${name}/package.json`));
  } catch {
    // Not every package exports its `package.json`; walk up from the resolved
    // entry to the nearest one whose `name` matches instead of stopping at an
    // ESM/CJS stub (`{"type":"commonjs"}`) inside a `dist/` subdirectory.
    try {
      let dir = path.dirname(requireFrom.resolve(name));
      for (;;) {
        const candidate = path.join(dir, "package.json");
        if (existsSync(candidate)) {
          try {
            if (JSON.parse(readFileSync(candidate, "utf8")).name === name) return dir;
          } catch {}
        }
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    } catch {
      // A package that exports neither `./package.json` nor a `require`
      // condition (`@sentropic/design-system-themes` exports only `import`) is
      // invisible to `require.resolve`; the directory lookup below still finds
      // it, exactly as the module loader would.
    }
  }
  let current = path.resolve(fromDir);
  for (;;) {
    const candidate = path.join(current, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

const SEMVER_VERSION_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const SEMVER_PARTIAL_RE =
  /^(?:v|=)?(0|[1-9]\d*|[xX*])(?:\.(0|[1-9]\d*|[xX*])(?:\.(0|[1-9]\d*|[xX*])(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)?)?$/;

function parseSemverPre(raw) {
  if (!raw) return [];
  const parts = raw.split(".");
  for (const part of parts) {
    if (/^\d+$/.test(part) && part.length > 1 && part[0] === "0") return null;
  }
  return parts.map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

function parseSemverVersion(raw) {
  if (typeof raw !== "string") return null;
  const match = SEMVER_VERSION_RE.exec(raw.trim());
  if (!match) return null;
  const pre = parseSemverPre(match[4]);
  if (pre === null) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), pre };
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  const length = Math.max(a.pre.length, b.pre.length);
  for (let index = 0; index < length; index++) {
    if (index >= a.pre.length) return -1;
    if (index >= b.pre.length) return 1;
    const left = a.pre[index];
    const right = b.pre[index];
    if (left === right) continue;
    if (typeof left === "number" && typeof right === "number") return left - right;
    if (typeof left === "number") return -1;
    if (typeof right === "number") return 1;
    return left < right ? -1 : 1;
  }
  return 0;
}

function parseSemverPartial(raw) {
  const match = SEMVER_PARTIAL_RE.exec(raw.trim());
  if (!match) return null;
  const toNum = (value) => (value === undefined || value === "x" || value === "X" || value === "*" ? null : Number(value));
  const major = toNum(match[1]);
  const minor = toNum(match[2]);
  const patch = toNum(match[3]);
  if (major === null && (minor !== null || patch !== null)) return null;
  if (minor === null && patch !== null) return null;
  const pre = parseSemverPre(match[4]);
  if (pre === null) return null;
  return { major, minor, patch, pre };
}

function semverTuple(major, minor, patch, pre = []) {
  return { major, minor, patch, pre };
}

function expandSemverComparator(token) {
  const match = /^(<=|>=|<|>|=|\^|~>|~)?(.+)$/.exec(token.trim());
  if (!match) return null;
  const op = match[1] === "~>" ? "~" : (match[1] ?? "");
  const partial = parseSemverPartial(match[2]);
  if (!partial) return null;
  const { major, minor, patch, pre } = partial;
  if (op === "^") {
    if (major === null) return [{ op: ">=", ver: semverTuple(0, 0, 0), hasPre: false }];
    if (minor === null) {
      return [
        { op: ">=", ver: semverTuple(major, 0, 0), hasPre: false },
        { op: "<", ver: semverTuple(major + 1, 0, 0, [0]), hasPre: false }
      ];
    }
    if (patch === null) {
      const upper = major > 0 ? semverTuple(major + 1, 0, 0, [0]) : semverTuple(0, minor + 1, 0, [0]);
      return [{ op: ">=", ver: semverTuple(major, minor, 0), hasPre: false }, { op: "<", ver: upper, hasPre: false }];
    }
    const upper =
      major > 0
        ? semverTuple(major + 1, 0, 0, [0])
        : minor > 0
          ? semverTuple(0, minor + 1, 0, [0])
          : semverTuple(0, 0, patch + 1, [0]);
    return [
      { op: ">=", ver: semverTuple(major, minor, patch, pre), hasPre: pre.length > 0 },
      { op: "<", ver: upper, hasPre: false }
    ];
  }
  if (op === "~") {
    if (major === null) return [{ op: ">=", ver: semverTuple(0, 0, 0), hasPre: false }];
    if (minor === null) {
      return [
        { op: ">=", ver: semverTuple(major, 0, 0), hasPre: false },
        { op: "<", ver: semverTuple(major + 1, 0, 0, [0]), hasPre: false }
      ];
    }
    if (patch === null) {
      return [
        { op: ">=", ver: semverTuple(major, minor, 0), hasPre: false },
        { op: "<", ver: semverTuple(major, minor + 1, 0, [0]), hasPre: false }
      ];
    }
    return [
      { op: ">=", ver: semverTuple(major, minor, patch, pre), hasPre: pre.length > 0 },
      { op: "<", ver: semverTuple(major, minor + 1, 0, [0]), hasPre: false }
    ];
  }
  if (op === "" || op === "=") {
    if (major === null) return [{ op: ">=", ver: semverTuple(0, 0, 0), hasPre: false }];
    if (minor === null) {
      return [
        { op: ">=", ver: semverTuple(major, 0, 0), hasPre: false },
        { op: "<", ver: semverTuple(major + 1, 0, 0, [0]), hasPre: false }
      ];
    }
    if (patch === null) {
      return [
        { op: ">=", ver: semverTuple(major, minor, 0), hasPre: false },
        { op: "<", ver: semverTuple(major, minor + 1, 0, [0]), hasPre: false }
      ];
    }
    return [{ op: "=", ver: semverTuple(major, minor, patch, pre), hasPre: pre.length > 0 }];
  }
  if (major === null) {
    return op === ">" || op === "<"
      ? [{ op: "<", ver: semverTuple(0, 0, 0, [0]), hasPre: false }]
      : [{ op: ">=", ver: semverTuple(0, 0, 0), hasPre: false }];
  }
  if (minor === null) {
    if (op === ">=") return [{ op: ">=", ver: semverTuple(major, 0, 0), hasPre: false }];
    if (op === ">") return [{ op: ">=", ver: semverTuple(major + 1, 0, 0), hasPre: false }];
    if (op === "<") return [{ op: "<", ver: semverTuple(major, 0, 0, [0]), hasPre: false }];
    if (op === "<=") return [{ op: "<", ver: semverTuple(major + 1, 0, 0, [0]), hasPre: false }];
  }
  if (patch === null) {
    if (op === ">=") return [{ op: ">=", ver: semverTuple(major, minor, 0), hasPre: false }];
    if (op === ">") return [{ op: ">=", ver: semverTuple(major, minor + 1, 0), hasPre: false }];
    if (op === "<") return [{ op: "<", ver: semverTuple(major, minor, 0, [0]), hasPre: false }];
    if (op === "<=") return [{ op: "<", ver: semverTuple(major, minor + 1, 0, [0]), hasPre: false }];
  }
  return [{ op, ver: semverTuple(major, minor, patch, pre), hasPre: pre.length > 0 }];
}

function parseSemverComparatorSet(raw) {
  const trimmed = raw.trim();
  if (trimmed === "") return [{ op: ">=", ver: semverTuple(0, 0, 0), hasPre: false }];
  const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(trimmed);
  if (hyphen) {
    const left = parseSemverPartial(hyphen[1]);
    const right = parseSemverPartial(hyphen[2]);
    if (!left || !right) return null;
    const lower =
      left.major === null
        ? semverTuple(0, 0, 0)
        : left.minor === null
          ? semverTuple(left.major, 0, 0)
          : left.patch === null
            ? semverTuple(left.major, left.minor, 0)
            : semverTuple(left.major, left.minor, left.patch, left.pre);
    const out = [{ op: ">=", ver: lower, hasPre: left.pre.length > 0 }];
    if (right.major === null) return out;
    if (right.minor === null) out.push({ op: "<", ver: semverTuple(right.major + 1, 0, 0, [0]), hasPre: false });
    else if (right.patch === null) out.push({ op: "<", ver: semverTuple(right.major, right.minor + 1, 0, [0]), hasPre: false });
    else out.push({ op: "<=", ver: semverTuple(right.major, right.minor, right.patch, right.pre), hasPre: right.pre.length > 0 });
    return out;
  }
  const normalized = trimmed.replace(/(<=|>=|<|>|=|\^|~>|~)\s+/g, "$1");
  const out = [];
  for (const token of normalized.split(/\s+/)) {
    const expanded = expandSemverComparator(token);
    if (!expanded) return null;
    out.push(...expanded);
  }
  return out;
}

function satisfiesSemverSet(version, comparators) {
  for (const comparator of comparators) {
    const cmp = compareSemver(version, comparator.ver);
    if (comparator.op === "=" && cmp !== 0) return false;
    if (comparator.op === ">=" && cmp < 0) return false;
    if (comparator.op === ">" && cmp <= 0) return false;
    if (comparator.op === "<=" && cmp > 0) return false;
    if (comparator.op === "<" && cmp >= 0) return false;
  }
  if (version.pre.length > 0) {
    const allowed = comparators.some(
      (comparator) =>
        comparator.hasPre &&
        comparator.ver.major === version.major &&
        comparator.ver.minor === version.minor &&
        comparator.ver.patch === version.patch
    );
    if (!allowed) return false;
  }
  return true;
}

export function satisfiesVersionRange(versionStr, rangeStr) {
  const version = parseSemverVersion(versionStr);
  if (!version || typeof rangeStr !== "string") return false;
  const sets = [];
  for (const part of rangeStr.split("||")) {
    const set = parseSemverComparatorSet(part);
    if (!set) return false;
    sets.push(set);
  }
  return sets.some((set) => satisfiesSemverSet(version, set));
}

function satisfiesDeclaredSpec(manifest, spec) {
  if (spec === null || spec === undefined) return true;
  if (typeof spec !== "string") return false;
  if (spec.startsWith("npm:")) {
    const target = spec.slice(4);
    const at = target.lastIndexOf("@");
    if (at <= 0 || at === target.length - 1) return false;
    return manifest.name === target.slice(0, at) && satisfiesVersionRange(manifest.version, target.slice(at + 1));
  }
  return satisfiesVersionRange(manifest.version, spec);
}

/**
 * Link the transitive closure of `roots` into `modules`, and nothing else.
 * Dependencies, optional dependencies and peers are followed — npm installs a
 * peer too — so the staged app resolves what an install would give it and
 * *only* that. Every resolved workspace package is validated against its
 * declared semver range before linking: `missing` names absent packages, and
 * `mismatched` names packages whose workspace version does not satisfy the
 * declared range (and leaves them unlinked).
 *
 * A peer marked optional in `peerDependenciesMeta` is not installed (npm skips
 * it), so it is not followed: the staged tree holds it only when another root
 * or dependency pulled it in. When it IS there, its version is validated all
 * the same — an optional `react@^18` beside a React 19 workspace is what a
 * consumer would meet if they installed the peer, and skipping the check left
 * both `missing` and `mismatched` empty. Peers are validated on the staged
 * top-level link itself, never on a namesake resolved from the declaring
 * package's own tree: npm never nests a peer, so a checkout's nested copy is
 * not a copy a consumer can meet.
 */
function linkClosure({ modules, repoRoot, packageDir = null, roots, skip }) {
  const baseFromDirs = packageDir ? [packageDir, repoRoot] : [repoRoot];
  const linked = new Set();
  const missing = new Set();
  const mismatched = new Set();
  const mismatchedNames = new Set();
  const declared = new Set();
  const seenDirs = new Set();
  const queue = [...roots];
  const optionalPeers = [];
  while (queue.length > 0) {
    const entry = queue.shift();
    const name = typeof entry === "string" ? entry : entry.name;
    const range = typeof entry === "string" ? null : (entry.range ?? null);
    const from = typeof entry === "string" ? "root" : (entry.from ?? "root");
    const fromDir = typeof entry === "string" ? null : (entry.fromDir ?? null);
    if (name === skip) continue;
    if (typeof entry !== "string" && entry.optionalPeer) {
      optionalPeers.push({ name, range, from });
      continue;
    }
    declared.add(name);

    const searchDirs = fromDir && !baseFromDirs.includes(fromDir) ? [fromDir, ...baseFromDirs] : baseFromDirs;
    // A dependency may nest under its declarer, so it is resolved from there
    // first and validated where it would be installed. A peer does not nest:
    // it is only ever the staged top-level copy, and searching the declarer's
    // own tree would validate a copy the staged consumer never sees.
    const dir =
      typeof entry !== "string" && entry.peer
        ? (stagedPackageDir(modules, name) ?? resolvePackageDir(name, baseFromDirs))
        : resolvePackageDir(name, searchDirs);
    if (!dir) {
      missing.add(name);
      continue;
    }

    let manifest;
    try {
      manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
    } catch {
      missing.add(name);
      continue;
    }

    if (!satisfiesDeclaredSpec(manifest, range)) {
      mismatched.add(`${from} -> ${name}@${manifest.version ?? "unknown"} (declared ${range})`);
      mismatchedNames.add(name);
      linked.delete(name);
      const linkPath = path.join(modules, name);
      if (existsSync(linkPath)) rmSync(linkPath, { recursive: true, force: true });
      continue;
    }

    if (mismatchedNames.has(name)) continue;

    linkModuleDir(modules, name, dir);
    linked.add(name);

    const visitKey = `${name}\0${dir}`;
    if (seenDirs.has(visitKey)) continue;
    seenDirs.add(visitKey);

    const parentLabel = `${name}@${manifest.version ?? "unknown"}`;
    for (const field of ["dependencies", "optionalDependencies"]) {
      for (const [dependency, depRange] of Object.entries(manifest[field] ?? {})) {
        queue.push({ name: dependency, range: depRange, from: parentLabel, fromDir: dir });
      }
    }
    // Peers are installed for a consumer, and validated: an optional peer
    // (preact's `preact-render-to-string`) is not installed by npm, so it is
    // deferred instead of followed — but a tree that ends up holding one still
    // has to hold a version the declaring package accepts.
    for (const [dependency, depRange] of Object.entries(manifest.peerDependencies ?? {})) {
      queue.push({
        name: dependency,
        range: depRange,
        from: parentLabel,
        fromDir: dir,
        peer: true,
        optionalPeer: Boolean(manifest.peerDependenciesMeta?.[dependency]?.optional)
      });
    }
  }
  // Second pass: an optional peer is not installed, but a tree that holds one
  // anyway has to hold a version the declaring package accepts — the staged
  // top-level link, which is the copy a consumer meets, never a nested namesake
  // in the declaring package's own tree. A staged peer whose manifest cannot be
  // read is reported rather than skipped: the tree holds it, so its version is
  // unverified.
  for (const peer of optionalPeers) {
    if (!linked.has(peer.name)) continue;
    declared.add(peer.name);
    const dir = stagedPackageDir(modules, peer.name);
    let manifest = null;
    if (dir) {
      try {
        manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
      } catch {
        manifest = null;
      }
    }
    if (manifest && satisfiesDeclaredSpec(manifest, peer.range)) continue;
    mismatched.add(
      manifest
        ? `${peer.from} -> ${peer.name}@${manifest.version ?? "unknown"} (declared ${peer.range})`
        : `${peer.from} -> ${peer.name} (staged copy unreadable, declared ${peer.range})`
    );
    linked.delete(peer.name);
    const linkPath = path.join(modules, peer.name);
    if (existsSync(linkPath)) rmSync(linkPath, { recursive: true, force: true });
  }
  return {
    linked: [...linked].sort(),
    missing: [...missing].sort(),
    mismatched: [...mismatched].sort(),
    declared: [...declared].sort()
  };
}

/**
 * The consumer's layout: the package AS A CONSUMER RECEIVES IT — the files
 * `npm pack` really ships, unpacked under `node_modules` — plus exactly the
 * dependency closure that package declares. Shared across all five ports
 * (React, Vue, Angular, Preact and Svelte) and both the jsdom and browser
 * witnesses.
 *
 * Two properties this staging exists to hold, both of them false when it copied
 * `dist/` and linked the whole workspace `node_modules`:
 *
 * - a file in `dist/` that the tarball does not carry (npm filters `files`, and
 *   always drops `.npmrc`-style entries) is not installed, so a broken `files`
 *   list fails here rather than in a consumer's install;
 * - an import the package forgot to declare has no file to resolve: only its
 *   `dependencies`, `optionalDependencies`, `peerDependencies` and their own
 *   transitive closure are linked — a dev tool that happens to sit in the
 *   workspace (`typescript`, `vitest`) is simply not there;
 * - every name in that closure resolves to a version inside the range its
 *   declarer asks for, and an optional peer is checked too whenever the tree
 *   holds one: skipping those left an optional `react@^18` beside a React 19
 *   workspace reporting neither `missing` nor `mismatched`.
 *
 * Internally packed tarballs and extraction directories are cleaned up as soon
 * as the consumer tree has its copy; a caller-provided `packed` stays owned by
 * the caller.
 */
export function stageConsumer({ repoRoot, packageDir, framework, workDir, packed = null, writeApp = true }) {
  const target = FRAMEWORKS[framework];
  if (!target) throw new Error(`unknown framework ${framework}`);
  const { name } = target;
  const app = path.join(workDir, "app");
  const modules = path.join(workDir, "node_modules");
  mkdirSync(app, { recursive: true });
  mkdirSync(path.join(modules, "@sentropic"), { recursive: true });

  const ownsTarball = packed === null;
  const tarball = packed ?? packTarball({ packageDir });
  const installed = path.join(modules, name);
  try {
    mkdirSync(installed, { recursive: true });
    cpSync(tarball.root, installed, { recursive: true });
  } finally {
    if (ownsTarball) tarball.cleanup();
  }
  const manifest = JSON.parse(readFileSync(path.join(installed, "package.json"), "utf8"));

  const roots = [];
  const packageLabel = `${manifest.name ?? name}@${manifest.version ?? "unknown"}`;
  for (const field of ["dependencies", "optionalDependencies"]) {
    for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
      if (dependency === name) continue;
      roots.push({ name: dependency, range, from: packageLabel, fromDir: packageDir });
    }
  }
  for (const [dependency, range] of Object.entries(manifest.peerDependencies ?? {})) {
    if (dependency === name) continue;
    // An optional peer is not installed for the witness app, so it is not a
    // required root — but it IS validated against whatever the staged tree
    // ends up holding under that name, which is how an optional `react@^18`
    // beside a React 19 workspace gets reported instead of passing silently.
    roots.push({
      name: dependency,
      range,
      from: packageLabel,
      fromDir: packageDir,
      optionalPeer: Boolean(manifest.peerDependenciesMeta?.[dependency]?.optional)
    });
  }
  for (const runtime of APP_RUNTIMES[framework] ?? []) {
    if (runtime === name) continue;
    roots.push({ name: runtime, range: null, from: `witness(${framework})`, fromDir: repoRoot });
  }
  const { linked, missing, mismatched, declared } = linkClosure({ modules, repoRoot, packageDir, roots, skip: name });

  if (writeApp) {
    writeFileSync(path.join(app, "index.html"), HTML);
    writeFileSync(path.join(app, "main.js"), appSource(framework));
  }
  return { app, modules, installed, manifest, tarball, linked, missing, mismatched, declared };
}

/** Babel plugin that runs the Angular linker, exactly as a consumer's build does. */
function angularLinker(repoRoot) {
  const require_ = workspaceRequire(repoRoot);
  const babel = require_("@babel/core");
  const { createEs2015LinkerPlugin } = require_("@angular/compiler-cli/linker/babel");
  const logger = { level: 0, debug() {}, info() {}, warn() {}, error() {} };
  const fileSystem = { exists: () => false, readFile: () => null, resolve: (file) => file };
  return (code, filename) => {
    const plugin = createEs2015LinkerPlugin({ fileSystem, logger, sourceMapping: false, unknownDeclarationVersionHandling: "error" });
    return babel.transformSync(code, { filename, babelrc: false, configFile: false, sourceMaps: false, plugins: [plugin] }).code;
  };
}

/**
 * A real production bundle of the witness app, plus the metafile that says
 * which files a consumer's bundler actually read.
 */
export async function bundle({ repoRoot, app, framework, format = "iife", write = false }) {
  const esbuild = workspaceRequire(repoRoot)("esbuild");
  const plugins = [];
  if (framework === "angular") {
    const link = angularLinker(repoRoot);
    plugins.push({
      name: "angular-linker",
      setup(build) {
        build.onLoad({ filter: /design-system-angular[\\/]dist[\\/].*\.js$/ }, (args) => ({
          contents: link(readFileSync(args.path, "utf8"), args.path),
          loader: "js",
          resolveDir: path.dirname(args.path)
        }));
      }
    });
  }
  const result = await esbuild.build({
    absWorkingDir: app,
    entryPoints: [path.join(app, "main.js")],
    bundle: true,
    write,
    outdir: path.join(app, "dist"),
    format,
    platform: "browser",
    target: "es2022",
    metafile: true,
    logLevel: "silent",
    define: {
      __VUE_OPTIONS_API__: "true",
      __VUE_PROD_DEVTOOLS__: "false",
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
      "process.env.NODE_ENV": '"production"'
    },
    plugins
  });
  const js = result.outputFiles?.find((file) => file.path.endsWith(".js"));
  const css = result.outputFiles?.find((file) => file.path.endsWith(".css"));
  return {
    errors: result.errors.map((error) => `${error.location?.file ?? "?"}: ${error.text}`),
    warnings: result.warnings.map((warning) => warning.text),
    inputs: Object.keys(result.metafile.inputs).map((input) => input.replaceAll("\\", "/")),
    js: js ? js.text : null,
    css: css ? css.text : null
  };
}

/** Execute the bundled witness against a DOM and hand back the document. */
export async function mountInJsdom({ repoRoot, code, html = HTML }) {
  const loaded = await import(pathToFileURL(workspaceRequire(repoRoot).resolve("jsdom")).href);
  const { JSDOM } = loaded.JSDOM ? loaded : loaded.default;
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.eval(code);
  await new Promise((resolve) => setTimeout(resolve, 50));
  return dom.window.document;
}

/** `npm pack` the package and read the tarball a consumer really gets. */
export function packTarball({ packageDir }) {
  const destination = mkdtempSync(path.join(tmpdir(), "st-pack-"));
  const output = execFileSync("npm", ["pack", "--silent", "--pack-destination", destination], {
    cwd: packageDir,
    encoding: "utf8",
    env: { ...process.env, npm_config_update_notifier: "false" }
  }).trim();
  const tarball = path.join(destination, output.split("\n").pop().trim());
  const extract = mkdtempSync(path.join(tmpdir(), "st-unpack-"));
  execFileSync("tar", ["-xzf", tarball, "-C", extract]);
  return {
    root: path.join(extract, "package"),
    tarball,
    cleanup() {
      rmSync(destination, { recursive: true, force: true });
      rmSync(extract, { recursive: true, force: true });
    }
  };
}

/** Every file under `dir`, package-relative. */
export function listFiles(dir, base = dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listFiles(absolute, base));
    else found.push(path.relative(base, absolute));
  }
  return found.sort();
}

/**
 * A throwaway directory for one witness run. Under the OS temp dir on purpose:
 * a fresh CI checkout has no `tmp/`, and a gate that only passes because a
 * developer happened to have one is not a gate (it failed CI that way once).
 */
export function temporaryWorkdir() {
  return mkdtempSync(path.join(tmpdir(), "st-consumer-witness-"));
}

/* ---------------------------------------------------------------- audit */

/**
 * The #448 defect class, at file level: a shipped source a consumer's bundler
 * cannot read without a TypeScript (or SFC) toolchain. `*.d.ts` is a
 * declaration, not a source, so it is excluded.
 */
export function typescriptSourceOffenders(files) {
  return files.filter((file) => /\.(ts|tsx|mts|cts|vue|svelte)$/.test(file) && !file.endsWith(".d.ts"));
}

/**
 * Parse every shipped `.js`, `.mjs`, or `.cjs` file the way a bundler does:
 * esbuild's `js` loader rejects TypeScript syntax, which is exactly what a
 * consumer's build meets.
 */
export async function javascriptParseOffenders({ repoRoot, root, files }) {
  const esbuild = workspaceRequire(repoRoot)("esbuild");
  const offenders = [];
  for (const file of files) {
    const absolute = path.join(root, file);
    try {
      await esbuild.transform(readFileSync(absolute, "utf8"), {
        loader: "js",
        format: file.endsWith(".cjs") ? "cjs" : "esm"
      });
    } catch (error) {
      offenders.push(`${file}: ${String(error.message).split("\n")[0]}`);
    }
  }
  return offenders;
}

/** What the shipped stylesheet carries about the icon token rules. */
export function iconStylesheetFacts(cssText) {
  return {
    hasTokenRule: cssText.includes("--st-component-icon-strokeWidth"),
    hasIconLayer: /@layer\s+st-icon/.test(cssText),
    // The rule only fires on the DS default stroke, so the selector matters.
    hasDefaultStrokeSelector: /\.st-icon\[stroke-width=["']?2\.25["']?\]/.test(cssText),
    bytes: Buffer.byteLength(cssText, "utf8")
  };
}

/**
 * The shape of a third-party icon dependency's shipped entry: the question is
 * never "is lucide installed" but "does what it ships parse without a
 * TypeScript toolchain" (the `@lucide/svelte` 0.562.0 answer was no: 1667
 * `<script lang="ts">` files and no JavaScript counterpart).
 */
export async function iconDependencyShape({ repoRoot, name }) {
  const manifestPath = path.join(repoRoot, "node_modules", name, "package.json");
  if (!existsSync(manifestPath)) return { name, installed: false };
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const dir = path.dirname(manifestPath);
  const files = listFiles(dir);
  const entry = manifest.module ?? manifest.main ?? null;
  let entryParses = null;
  if (entry && existsSync(path.join(dir, entry)) && /\.(?:js|mjs|cjs)$/.test(entry)) {
    const esbuild = workspaceRequire(repoRoot)("esbuild");
    try {
      await esbuild.transform(readFileSync(path.join(dir, entry), "utf8"), {
        loader: "js",
        format: entry.endsWith(".cjs") ? "cjs" : "esm"
      });
      entryParses = true;
    } catch {
      entryParses = false;
    }
  }
  return {
    name,
    installed: true,
    version: manifest.version,
    entry,
    entryParses,
    tsSourceFiles: files.filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith(".d.ts")).length,
    svelteSourceFiles: files.filter((file) => file.endsWith(".svelte")).length,
    cssFiles: files.filter((file) => file.endsWith(".css")).length
  };
}

/**
 * The structural pins every framework's witness asserts: the three components
 * mounted, their icons, and the attributes the stylesheet keys on.
 */
export function witnessPins(document) {
  const text = (selector) => document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? null;
  const attribute = (selector, name) => document.querySelector(selector)?.getAttribute(name) ?? null;
  return {
    accordionTriggers: document.querySelectorAll("#accordion .st-accordion__trigger").length,
    accordionOpenItems: document.querySelectorAll("#accordion .st-accordion__item--open").length,
    accordionPanel: text("#accordion .st-accordion__panel"),
    chevrons: document.querySelectorAll("#accordion svg").length,
    chevronWidth: attribute("#accordion svg", "width"),
    chevronPath: document.querySelector("#accordion svg path")?.getAttribute("d") ?? null,
    buttons: document.querySelectorAll("#toolbar button.st-button").length,
    buttonIcons: document.querySelectorAll("#toolbar button.st-button svg").length,
    buttonLabel: text("#toolbar button"),
    bareIconStroke: attribute("#icon svg", "stroke-width"),
    bareIconClass: attribute("#icon svg", "class"),
    bareIconRole: attribute("#icon svg", "role"),
    bareIconLabel: attribute("#icon svg", "aria-label"),
    explicitStroke: attribute("#icon-explicit svg", "stroke-width"),
    explicitMarker: attribute("#icon-explicit svg", "data-st-icon-stroke"),
    tableRows: document.querySelectorAll("#table tbody tr").length,
    tableCells: document.querySelectorAll("#table tbody tr td").length,
    firstRow: text("#table tbody tr")
  };
}
