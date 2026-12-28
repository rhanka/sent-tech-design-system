// Packaging guard of the first public release: the manifest is publishable
// (not private, public access, a real semver version), the licence and the
// third-party notices are filed, the tarball carries exactly the allowlisted
// files, both JS entries and the component stylesheet, the adapter side
// effects a bundler must keep, and every dependency spec of a registry shape
// (a semver version or range, a dist-tag, or an `npm:` alias to a registry
// package) — never a path, a link, a git URL, a workspace alias, a `owner/repo`
// shorthand, a `foo/bar/baz` directory or an archive name npm unpacks from disk
// (`archive.tgz`, `archive.tar.gz`, `archive.tar-gz`, `1.2.3+foo.tgz`) —
// `devDependencies` included.
//
// Usage: `node scripts/package-guard.mjs --check`
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isPreactStudioPeer } from "../../../scripts/preact-studio-peer.mjs";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

// Same floor as the repository licensing gate: below this a licence file is
// a placeholder, not a licence.
const MIN_LICENSE_BYTES = 300;
const MIN_NOTICES_BYTES = 300;
// The SemVer 2.0.0 grammar (semver.org), anchors included: a leading zero in a
// numeric identifier (`01.2.3`, `1.2.3-01`) is malformed, an empty identifier
// (`1.2.3-`) is malformed, and build metadata (`1.2.3+sha`) is valid. The
// looser `\d+\.\d+\.\d+`-style regex used before this line accepted all three
// malformed forms npm refuses at publish time.
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const SCAFFOLD_VERSION_PREFIX = "0.0.0-p";
// A dependency spec a consumer can resolve from the registry, under the stricter
// runtime rule: an exact semver, or a caret/tilde range on one. Ranges with
// spaces, `||`, tags (`latest`, `next`) and aliases (`npm:other@1`) are refused
// on purpose - this package's runtime closure is three names, and the guard
// exists to keep it pinned.
const PINNED_RUNTIME_SPEC_RE =
  /^(?:\^|~)?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+(?:[0-9a-zA-Z-]+)(?:\.[0-9a-zA-Z-]+)*)?$/;
// The registry-spec ALLOWLIST. A denylist of schemes was the previous shape,
// and it kept losing on the specs that carry no scheme at all: npm parses
// `foo/bar/baz` as a local directory and `-owner/repo` as a Git dependency, so
// no `file:`/`git+`/`http` rule ever saw either of them. The guard therefore
// states what a registry spec IS, and refuses everything else by construction:
//
//   1. a semver version or range, in the node-semver grammar;
//   2. a dist-tag — the name npm resolves through the registry's tag map;
//   3. an `npm:<name>@<spec>` alias whose target is a registry package name and
//      whose version part is shape 1 or 2 (`npm:@scope/pkg@1.2.3`), which npm
//      resolves from the registry like any other version.
//
// Everything outside those three shapes — `file:`, `link:`, `portal:`,
// `workspace:`, `git:`/`git+…`, `github:`/`gitlab:`/`bitbucket:`/`gist:`,
// `https?:`, `ssh:`, `patch:`, the scp-like `git@host:path`, a bare path, the
// scheme-less `owner/repo` shorthand and a `npm:` alias to any of those — is a
// non-registry spec.
//
// Two LOCAL shapes reach the allowlist and match it, because they are spelled
// like a version or a tag and npm classifies them before it parses either
// (review r5, P3; verified against npm-package-arg 12):
//
//   - an archive name: `archive.tgz`, `archive.tar.gz`, `archive.tar-gz` and
//     even `1.2.3+foo.tgz`, which the semver grammar accepts because build
//     metadata may hold dots;
//   - anything carrying a path separator (`/` or `\`) or a colon, which npm
//     reads as a directory, as it does for `1.2.3/dist`, or as a scheme, as it
//     does for the scp-like `git@host:path`.
//
// They are therefore refused BEFORE the allowlist, by `isLocalFileSpec`.
const COMPARATOR_PREFIX = "(?:<=|>=|<|>|=|\\^|~>|~)?v?";
// A version with any of its components replaced by `x`, `X` or `*` (the
// node-semver "partial"): `1.2.3`, `1.2`, `1`, `1.2.x`, `5.x`, `*`.
const PARTIAL_VERSION =
  "(?:0|[1-9]\\d*|[xX*])(?:\\.(?:0|[1-9]\\d*|[xX*])){0,2}" +
  "(?:-(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?";
const VERSION_BUILD = "(?:\\+(?:[0-9a-zA-Z-]+)(?:\\.(?:[0-9a-zA-Z-]+))*)?";
const COMPARATOR_RE = new RegExp(`^${COMPARATOR_PREFIX}${PARTIAL_VERSION}${VERSION_BUILD}$`);
const HYPHEN_RANGE_RE = new RegExp(`^${PARTIAL_VERSION}\\s+-\\s+${PARTIAL_VERSION}${VERSION_BUILD}$`);
// A dist-tag is a registry key: no scheme, no slash, no `@`, no `:`, and it
// starts with an alphanumeric so `-owner/repo` cannot pass as one.
const DIST_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;
// A registry package name, scoped or not.
const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/i;
// npm's local-file shapes, tested before the allowlist: an archive it would
// unpack from disk, and a path it would read as a directory. Case-insensitive,
// because `Archive.TGZ` is the same file on a case-insensitive file system.
// `tar-gz` is listed on purpose: `npm-package-arg` 12 classifies
// `archive.tar-gz` and `1.2.3+foo.tar-gz` as local files while 13 does not, and
// the guard has to hold under both parsers. The regex is anchored, so it tests
// the last path segment of the spec, never a suffix in the middle of it.
const LOCAL_ARCHIVE_RE = /\.(?:tgz|tar\.gz|tar-gz|tar)$/i;
// A path separator, in either spelling, or a colon — the scheme separator. npm
// reads a separator as a directory, and a colon as a scheme (`file:`,
// `git+ssh:`, `https:`) or as the scp-like `git@host:path`. Only the `npm:`
// alias prefix may carry one, and the alias branch strips it before it calls
// here.
const LOCAL_PATH_OR_SCHEME_RE = /[/\\:]/;

/**
 * A spec npm resolves from the file system rather than from the registry.
 * `npm-package-arg` classifies `archive.tgz`, `archive.tar.gz`, `archive.tar-gz`
 * and `1.2.3+foo.tgz` as local tarballs and any spec with a separator as a
 * local directory, and it does so before it parses a semver or a dist-tag — so
 * this runs before the allowlist, not after it.
 */
function isLocalFileSpec(spec) {
  return LOCAL_ARCHIVE_RE.test(spec) || LOCAL_PATH_OR_SCHEME_RE.test(spec);
}

/** Subtract a semver range in the node-semver grammar (comparator sets joined by `||`). */
function isSemverRange(spec) {
  return spec.split("||").every((set) => {
    // `>= 1.2.3` and `>=1.2.3` are the same comparator; a hyphen range keeps its
    // separating ` - `, which this replacement never touches.
    const normalized = set.trim().replace(/(<=|>=|<|>|=|\^|~>|~)\s+/g, "$1");
    if (normalized === "") return false;
    if (HYPHEN_RANGE_RE.test(normalized)) return true;
    return normalized.split(/\s+/).every((comparator) => COMPARATOR_RE.test(comparator));
  });
}

/** One semver version, one semver range, or one dist-tag. */
function isRegistryVersion(spec) {
  return isSemverRange(spec) || DIST_TAG_RE.test(spec);
}

/** Allowlisted registry spec: shapes 1-3 above, and nothing else. */
function isRegistrySpec(spec) {
  const alias = /^npm:(.+)$/.exec(spec);
  if (alias === null) return !isLocalFileSpec(spec) && isRegistryVersion(spec);
  const target = alias[1];
  const at = target.lastIndexOf("@");
  if (at <= 0 || at === target.length - 1) return false;
  // The alias TARGET is what npm parses once the `npm:` protocol is stripped,
  // so it carries the same local-file shapes: `npm:pkg@1.2.3.tgz` is a tarball.
  return (
    PACKAGE_NAME_RE.test(target.slice(0, at)) &&
    !isLocalFileSpec(target.slice(at + 1)) &&
    isRegistryVersion(target.slice(at + 1))
  );
}

// The tarball contract, in one place: `files` must be exactly this list. A new
// packaged directory, a broadened negation or a dropped notice fails here and
// has to be added deliberately.
const FILES_ALLOWLIST = ["dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"];
// The main barrel, component stylesheet and opt-in Studio and diagram entries.
const EXPORTS = {
  ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
  "./styles.css": "./dist/styles.css",
  "./diagram-view": { types: "./dist/diagram-view/index.d.ts", import: "./dist/diagram-view/index.js" },
  "./ontology-studio": { types: "./dist/ontology-studio/index.d.ts", import: "./dist/ontology-studio/index.js" },
};
const SIDE_EFFECTS = ["./dist/runtime.js", "./dist/signals.js", "./dist/styles.css"];

function fileSize(absPath) {
  try {
    const stats = statSync(absPath);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

function sameMembers(actual, expected) {
  const sortedActual = [...actual].sort();
  const sortedExpected = [...expected].sort();
  return sortedActual.length === sortedExpected.length &&
    sortedActual.every((entry, index) => entry === sortedExpected[index]);
}

export function checkPackaging(dir = packageDir) {
  const violations = [];
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

  // Publishable, and ready for `npm publish` by hand as well as by workflow:
  // npm refuses a `private: true` manifest, and a scoped package publishes as
  // restricted unless `publishConfig.access` says otherwise.
  if (manifest.private === true) {
    violations.push(`package.json: "private" is true; the package cannot be published.`);
  } else if (manifest.private !== undefined && typeof manifest.private !== "boolean") {
    violations.push(`package.json: "private" is ${JSON.stringify(manifest.private)}, expected absent or false.`);
  }
  if (manifest.publishConfig?.access !== "public") {
    violations.push(`package.json: publishConfig.access must be "public" (found ${JSON.stringify(manifest.publishConfig?.access ?? null)}).`);
  }
  if (typeof manifest.version !== "string" || !SEMVER_RE.test(manifest.version)) {
    violations.push(`package.json: version ${JSON.stringify(manifest.version)} is not a semver release version.`);
  } else if (manifest.version.startsWith(SCAFFOLD_VERSION_PREFIX)) {
    violations.push(`package.json: version ${JSON.stringify(manifest.version)} is still the scaffold placeholder.`);
  }

  // Licence declared and filed. The repository licensing gate re-derives the
  // notices from package-lock.json and the installed upstreams, and measures
  // the tarball; this guard only asserts the two files a consumer receives are
  // there at all, so it fails in the package's own `npm test` as well.
  if (typeof manifest.license !== "string" || manifest.license.trim() === "") {
    violations.push(`package.json: manifest declares no usable "license" field.`);
  }
  const licenseSize = fileSize(join(dir, "LICENSE"));
  if (licenseSize === null || licenseSize < MIN_LICENSE_BYTES) {
    violations.push(`LICENSE: missing or placeholder (${licenseSize ?? "absent"} bytes, floor ${MIN_LICENSE_BYTES}).`);
  }
  const noticesSize = fileSize(join(dir, "LICENSE.THIRD-PARTY.md"));
  if (noticesSize === null || noticesSize < MIN_NOTICES_BYTES) {
    violations.push(
      `LICENSE.THIRD-PARTY.md: missing or placeholder (${noticesSize ?? "absent"} bytes, floor ${MIN_NOTICES_BYTES}). Run: npm run notices:generate`,
    );
  }

  // Require every declared output. The emission adapters remain internal.
  for (const [subpath, target] of Object.entries(EXPORTS)) {
    const actual = manifest.exports?.[subpath];
    if (typeof target === "string") {
      if (actual !== target) violations.push(`package.json: exports[${JSON.stringify(subpath)}] must be ${target}.`);
      continue;
    }
    for (const [condition, file] of Object.entries(target)) {
      if (actual?.[condition] !== file) {
        violations.push(`package.json: exports[${JSON.stringify(subpath)}].${condition} must be ${file}.`);
      }
    }
  }
  if (manifest.main !== "./dist/index.js" || manifest.types !== "./dist/index.d.ts") {
    violations.push(`package.json: main/types must point at ./dist/index.js and ./dist/index.d.ts.`);
  }
  const extraSubpaths = Object.keys(manifest.exports ?? {}).filter((key) => !(key in EXPORTS));
  if (extraSubpaths.length > 0) {
    violations.push(
      `package.json: unexpected subpath exports [${extraSubpaths.join(", ")}]; only ${Object.keys(EXPORTS).join(" and ")} are public.`,
    );
  }

  // Tarball allowlist: exactly these entries, no extra packaged directory and
  // no quietly broadened negation.
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  if (!sameMembers(files, FILES_ALLOWLIST)) {
    const unexpected = files.filter((entry) => !FILES_ALLOWLIST.includes(entry));
    const missing = FILES_ALLOWLIST.filter((entry) => !files.includes(entry));
    violations.push(
      `package.json: "files" must be exactly [${FILES_ALLOWLIST.join(", ")}]` +
        (unexpected.length > 0 ? `; unexpected [${unexpected.join(", ")}]` : "") +
        (missing.length > 0 ? `; missing [${missing.join(", ")}]` : "") +
        ".",
    );
  }

  // Bundler contract (spike section 2): both adapter files install Preact
  // hooks on load and must survive tree-shaking even when none of their
  // exports is used; the stylesheet must survive too, so a bundler keeps it
  // when a consumer imports it for its side effect. Modules that render
  // intrinsic camelCase SVG attributes but reference runtime only via
  // `import type` (erased) carry an explicit `import "./runtime.js"`
  // side-effect import of their own (FieldCard, Rating), so no barrel entry is
  // needed: the bundler retains `./dist/runtime.js` whenever it retains such a
  // module.
  for (const entry of SIDE_EFFECTS) {
    if (!manifest.sideEffects?.includes(entry)) {
      violations.push(`package.json: sideEffects must list ${entry}.`);
    }
  }
  const straySideEffects = (manifest.sideEffects ?? []).filter((entry) => !SIDE_EFFECTS.includes(entry));
  if (straySideEffects.length > 0) {
    violations.push(`package.json: unexpected sideEffects [${straySideEffects.join(", ")}].`);
  }

  // Runtime closure: themes carry the tokens, lucide-preact the glyphs on
  // the Preact leg (lucide-react on the emitted leg). The runtimes themselves
  // stay peer dependencies so an island ships one copy.
  for (const name of ["@sentropic/design-system-themes", "lucide-preact"]) {
    if (typeof manifest.dependencies?.[name] !== "string") {
      violations.push(`package.json: missing dependency ${name}.`);
    }
  }
  for (const name of ["preact", "@preact/signals"]) {
    if (typeof manifest.peerDependencies?.[name] !== "string") {
      violations.push(`package.json: missing peerDependency ${name}.`);
    }
  }

  if (!isPreactStudioPeer(manifest, "@sentropic/graph")) {
    violations.push("package.json: ./ontology-studio requires @sentropic/graph >=0.5.0 as an optional peer only.");
  }

  // The packed import checks execute static JS imports. Also catch lazy
  // imports and type-only references before they can reach a consumer.
  const src = join(dir, "src");
  for (const file of existsSync(src) ? readdirSync(src, { recursive: true }) : []) {
    if (file.startsWith("ontology-studio" + sep) || !/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const source = readFileSync(join(src, file), "utf8");
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (/^@sentropic\/graph(?:\/|$)/.test(fileName) || /(?:^|\/)ontology-studio(?:\/|$)/.test(fileName)) {
        violations.push(`src/${file}: ${fileName} must stay inside ./ontology-studio.`);
      }
    }
  }

  // Every dependency a consumer or an installer resolves must come from the
  // registry, in `devDependencies` too, where a workspace reference or a
  // shorthand is the usual way back in. The allowlist above states the three
  // registry shapes and refuses everything else — `file:`, `link:`,
  // `workspace:`, git and hosted-git schemes, the scp-like form, a bare path,
  // the scheme-less `owner/repo` (and `foo/bar/baz`, which npm reads as a local
  // directory), an archive name npm unpacks from disk, and a `npm:` alias
  // pointing at any of those. On top of it, the fields that reach a consumer
  // keep the stricter rule: a pinned exact or `^`/`~` semver range, not a tag,
  // a `||` union or a bare `*`.
  // `devDependencies` stay looser on purpose: a developer tool may carry a
  // wider range or a dist-tag, both of which resolve from the registry.
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"]) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      if (typeof spec !== "string" || !isRegistrySpec(spec)) {
        violations.push(
          `package.json: ${field}.${name} is ${JSON.stringify(spec)}, not a registry spec (semver version or range, dist-tag, or npm: alias to a registry package).`,
        );
        continue;
      }
      if (field === "peerDependencies" && isPreactStudioPeer(manifest, name)) continue;
      if (field !== "devDependencies" && !PINNED_RUNTIME_SPEC_RE.test(spec)) {
        violations.push(
          `package.json: ${field}.${name} is ${JSON.stringify(spec)}, not an exact or ^/~ semver range.`,
        );
      }
    }
  }

  return { violations };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--check")) {
    console.log(`usage: node scripts/package-guard.mjs --check`);
    process.exit(2);
  }
  const { violations } = checkPackaging(packageDir);
  if (violations.length > 0) {
    for (const violation of violations) console.error(`[package-guard] ${violation}`);
    process.exit(1);
  }
  console.log(`[package-guard] publishable, licensed with notices, allowlisted tarball, registry-only dependencies, adapter side effects kept.`);
}
