// Packaging guard of the first public release: the manifest is publishable
// (not private, public access, a real semver version), the licence and the
// third-party notices are filed, the tarball carries exactly the allowlisted
// files, one JS entry point plus the component stylesheet, the adapter side
// effects a bundler must keep, and every dependency spec resolves from the
// registry (never a path, a link, a git URL, a workspace alias or a
// `owner/repo` shorthand), `devDependencies` included.
//
// Usage: `node scripts/package-guard.mjs --check`
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
// A dependency spec a consumer can resolve from the registry: an exact semver,
// or a caret/tilde range on one. Ranges with spaces, `||`, tags (`latest`,
// `next`) and aliases (`npm:other@1`) are refused on purpose - this package's
// runtime closure is three names, and the guard exists to keep it pinned.
const REGISTRY_SPEC_RE =
  /^(?:\^|~)?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+(?:[0-9a-zA-Z-]+)(?:\.[0-9a-zA-Z-]+)*)?$/;
// Any dependency field carrying one of these never reaches a consumer intact.
// `github:`/`gitlab:`/`bitbucket:`/`gist:` are the hosted-git schemes npm
// accepts next to `git+`; a bare `git:` is a protocol URL, not a registry
// version either.
const NON_REGISTRY_SPEC_RE =
  /^(?:file|link|portal|workspace|git|git\+[a-z]+|github|gitlab|bitbucket|gist|https?|ssh|npm|patch):|^\.{0,2}\//i;
// Hosted-git shorthand (`owner/repo`, `owner/repo#v1.2.3`, `owner/repo.git`)
// carries no scheme at all, so the rule above never saw it: npm resolves it by
// cloning the repository, which is exactly the non-reproducible install the
// guard exists to refuse. A leading `@` is excluded, so a package NAME
// (`@scope/name`, never a spec) and a `npm:` alias stay where they belong.
const GIT_SHORTHAND_SPEC_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\/[A-Za-z0-9_.-]+(?:\.git)?(?:#.*)?$/;
// The scp-like SSH form (`git@github.com:owner/repo.git`) is a git remote too:
// `user@host:path` has neither a scheme nor a leading path segment, so both
// rules above miss it. No registry version contains `@…:`, so this is safe.
const SCP_LIKE_GIT_SPEC_RE = /^[^\s/@]+@[^\s/:]+:/;

// The tarball contract, in one place: `files` must be exactly this list. A new
// packaged directory, a broadened negation or a dropped notice fails here and
// has to be added deliberately.
const FILES_ALLOWLIST = ["dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"];
// Exports: the JS barrel plus the component stylesheet, both mapped to a file
// the build writes.
const EXPORTS = {
  ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
  "./styles.css": "./dist/styles.css",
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

  // Two public entry points, both required and both mapped to a build output:
  // the JS barrel and the component stylesheet (the same `./styles.css`
  // subpath `-react`, `-vue` and `-angular` publish). The adapters stay
  // internal: component modules reach them through relative specifiers, and
  // the emission swaps the files, so no subpath export is needed for either
  // runtime.
  for (const [subpath, target] of Object.entries(EXPORTS)) {
    const actual = manifest.exports?.[subpath];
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

  // Every dependency a consumer or an installer resolves must come from the
  // registry: no `file:`, `link:`, `workspace:`, git or URL spec, no hosted-git
  // shorthand (`owner/repo`) — in `devDependencies` too, where a shorthand is
  // the usual way a workspace reference sneaks back in — and, for the fields
  // that reach a consumer, a pinned semver range rather than a tag, a `||`
  // union or a bare `*`. `devDependencies` stay looser on purpose: a developer
  // tool may carry a caret range or a dist-tag, both of which resolve from the
  // registry.
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"]) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      if (
        typeof spec !== "string" ||
        NON_REGISTRY_SPEC_RE.test(spec) ||
        GIT_SHORTHAND_SPEC_RE.test(spec) ||
        SCP_LIKE_GIT_SPEC_RE.test(spec)
      ) {
        violations.push(
          `package.json: ${field}.${name} is ${JSON.stringify(spec)}, not a registry version.`,
        );
        continue;
      }
      if (field !== "devDependencies" && !REGISTRY_SPEC_RE.test(spec)) {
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
