// The packaging guard is the last gate before `npm publish`, so its own rules
// are pinned here with one case per defect the review found: a malformed
// semantic version, a packaged directory nobody asked for, and a dependency
// spec a consumer cannot resolve from the registry.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkPackaging } from "./package-guard.mjs";

const LICENSE = `${"MIT License\n\n".padEnd(400, "x")}`;

function fixture(overrides = {}) {
  const work = mkdtempSync(join(tmpdir(), "preact-guard-"));
  mkdirSync(join(work, "dist"), { recursive: true });
  writeFileSync(join(work, "LICENSE"), LICENSE);
  writeFileSync(join(work, "NOTICE"), "Sentropic Design System\n");
  writeFileSync(join(work, "LICENSE.THIRD-PARTY.md"), LICENSE);
  const manifest = {
    name: "@sentropic/design-system-preact",
    version: "0.1.0",
    license: "Apache-2.0",
    publishConfig: { access: "public" },
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./styles.css": "./dist/styles.css",
      "./ontology-studio": { types: "./dist/ontology-studio/index.d.ts", import: "./dist/ontology-studio/index.js" },
    },
    files: ["NOTICE", "dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    sideEffects: ["./dist/runtime.js", "./dist/signals.js", "./dist/styles.css"],
    dependencies: { "@sentropic/design-system-themes": "0.16.1", "lucide-preact": "0.562.0" },
    peerDependencies: { preact: "^10.29.8", "@preact/signals": "^2.11.4", "@sentropic/graph": ">=0.5.0" },
    peerDependenciesMeta: { "@sentropic/graph": { optional: true } },
    devDependencies: { typescript: "5.9.3" },
    ...overrides,
  };
  writeFileSync(join(work, "package.json"), JSON.stringify(manifest, null, 2));
  return work;
}

function violationsFor(overrides) {
  const work = fixture(overrides);
  try {
    return checkPackaging(work).violations;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

test("the manifest of the release passes every rule", () => {
  assert.deepEqual(violationsFor({}), []);
});

test("Studio must keep graph optional and require the Studio API", () => {
  for (const overrides of [
    { dependencies: { "@sentropic/graph": "0.5.0" } },
    { optionalDependencies: { "@sentropic/graph": "0.5.0" } },
    { peerDependenciesMeta: {} },
    { peerDependencies: { "@sentropic/graph": ">=0.3.1" } },
  ]) {
    assert.match(violationsFor(overrides).join("\n"), /graph >=0.5.0 as an optional peer only/);
  }
});

test("only Studio can import graph, including types and lazy imports", () => {
  const work = fixture();
  try {
    const src = join(work, "src");
    mkdirSync(join(src, "ontology-studio"), { recursive: true });
    writeFileSync(join(src, "ontology-studio/index.ts"), 'export type * from "@sentropic/graph/studio";');
    assert.deepEqual(checkPackaging(work).violations, []);
    for (const line of [
      'export type * from "@sentropic/graph";',
      'const load = () => import("@sentropic/graph/studio");',
      'export * from "./ontology-studio/index.js";',
    ]) {
      writeFileSync(join(src, "index.ts"), line);
      assert.match(checkPackaging(work).violations.join("\n"), /must stay inside/, line);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("malformed semantic versions are rejected, valid ones accepted", () => {
  for (const version of ["01.2.3", "1.02.3", "1.2.03", "1.2.3-", "1.2.3-01", "1.2", "v1.2.3", "1.2.3.4"]) {
    assert.match(
      violationsFor({ version }).join("\n"),
      /is not a semver release version/,
      `${version} must be rejected`,
    );
  }
  for (const version of ["0.1.0", "1.2.3-alpha.1", "2.0.0-rc.1+build.5", "1.0.0-0.3.7"]) {
    assert.deepEqual(
      violationsFor({ version }).filter((violation) => violation.includes("semver")),
      [],
      `${version} must be accepted as a semver version`,
    );
  }
  // The scaffold placeholder stays refused, prerelease or not.
  assert.match(violationsFor({ version: "0.0.0-p0.0" }).join("\n"), /scaffold placeholder/);
  assert.match(violationsFor({ version: "0.0.0-p6.0" }).join("\n"), /scaffold placeholder/);
});

test("the tarball allowlist is exact: no extra packaged directory, no broadened negation", () => {
  for (const files of [
    ["NOTICE", "dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md", "src"],
    ["NOTICE", "dist", "!dist/.srchash", "LICENSE", "README.md"],
    ["NOTICE", "dist", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    ["NOTICE", "dist", "!**/*.map", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    ["dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"],
  ]) {
    assert.match(violationsFor({ files }).join("\n"), /"files" must be exactly/, JSON.stringify(files));
  }
});

test("the packed NOTICE must exist and have content", () => {
  const work = fixture();
  try {
    writeFileSync(join(work, "NOTICE"), "");
    assert.match(checkPackaging(work).violations.join("\n"), /NOTICE: missing or empty/);
    rmSync(join(work, "NOTICE"));
    assert.match(checkPackaging(work).violations.join("\n"), /NOTICE: missing or empty/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("every public entry point is required and nothing else is exported", () => {
  const dotOnly = {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
  };
  assert.match(violationsFor({ exports: dotOnly }).join("\n"), /exports\["\.\/ontology-studio"\]\.import/);
  assert.match(violationsFor({ exports: dotOnly }).join("\n"), /exports\["\.\/styles\.css"\]/);
  assert.match(
    violationsFor({ exports: { ...dotOnly, "./runtime.js": "./dist/runtime.js" } }).join("\n"),
    /unexpected subpath exports \[\.\/runtime\.js\]/,
  );
  assert.match(
    violationsFor({ sideEffects: ["./dist/runtime.js", "./dist/signals.js"] }).join("\n"),
    /sideEffects must list \.\/dist\/styles\.css/,
  );
});

test("non-registry dependency specs are rejected in every dependency field", () => {
  for (const spec of [
    "file:../components-svelte",
    "link:../x",
    "workspace:*",
    "workspace:0.1.0",
    "git+https://github.com/rhanka/sent-tech-design-system.git",
    "git://github.com/rhanka/sent-tech-design-system.git",
    "https://example.com/x.tgz",
    "git@github.com:rhanka/sent-tech-design-system.git",
    "./local-package",
    "/abs/path",
    // Review r2, P3: the hosted-git forms npm accepts next to `git+`, and the
    // scheme-less `owner/repo` shorthand that resolved a repository clone.
    "github:rhanka/sent-tech-design-system",
    "gitlab:rhanka/sent-tech-design-system",
    "bitbucket:rhanka/sent-tech-design-system",
    "gist:11081aaa281",
    "rhanka/sent-tech-design-system",
    "rhanka/sent-tech-design-system.git",
    "rhanka/sent-tech-design-system#v0.1.0",
    "rhanka/sent-tech-design-system#semver:^0.1.0",
    // Review r4, P3: two specs npm's own parser resolves out of the registry
    // with no scheme at all, so the denylist of r3 let both through.
    "foo/bar/baz",
    "-owner/repo",
    "owner/repo/v1.2.3",
    // Review r5, P3: three specs the ALLOWLIST accepted because they are
    // spelled like a version or a tag, and npm classifies as LOCAL FILES before
    // it parses either (verified against npm-package-arg 12): an archive name
    // is a tarball on disk, `1.2.3+foo.tgz` included, because build metadata
    // may hold dots.
    "archive.tgz",
    "archive.tar.gz",
    "1.2.3+foo.tgz",
    "archive.tar",
    "Archive.TGZ",
    // Review r6, P3: `npm-package-arg` 12 reads the hyphenated `tar-gz` as the
    // same local tarball while 13 does not, so the guard refuses the suffix
    // whatever parser consumes the manifest — `1.2.3+foo.tar-gz` included.
    "archive.tar-gz",
    "1.2.3+foo.tar-gz",
    // …and a separator makes the spec a directory, which is the other local
    // shape npm reads before any version parse.
    "dist/1.2.3",
    "1.2.3/dist",
    "vendor\\1.2.3",
    // A colon is the third spelling the registry grammars cannot carry: a scheme
    // for `file:` and friends, and the scp-like `git@host:path` when the path
    // holds no separator at all.
    "git@github.com:pkg.git",
  ]) {
    assert.match(
      violationsFor({ dependencies: { "lucide-preact": spec } }).join("\n"),
      /not a registry spec/,
      `${spec} must be rejected in dependencies`,
    );
    assert.match(
      violationsFor({ devDependencies: { typescript: spec } }).join("\n"),
      /not a registry spec/,
      `${spec} must be rejected in devDependencies`,
    );
  }
});

// Review r4, P3: the allowlist states the three registry shapes. A dist-tag, a
// wider range and an `npm:` alias to a registry package all resolve from the
// registry; the alias is what the r3 denylist refused wholesale, and it must be
// refused only where the stricter runtime rule applies.
test("an npm: alias to a registry package is a registry spec, and only a registry spec", () => {
  for (const spec of ["npm:@sentropic/design-system-react@0.41.0", "npm:preact@10.29.8", "npm:typescript@^5.9.3"]) {
    assert.deepEqual(
      violationsFor({ devDependencies: { typescript: spec } }),
      [],
      `${spec} must stay accepted in devDependencies`,
    );
    assert.match(
      violationsFor({ dependencies: { "lucide-preact": spec } }).join("\n"),
      /not an exact or \^\/~ semver range/,
      `${spec} must be refused where the runtime rule applies`,
    );
  }
  // An alias is a spec like any other: its target has to be a registry name
  // plus a registry version. A path, a git URL, a hosted-git shorthand or a
  // narrowing that smuggles `foo/bar/baz` through are all refused.
  for (const spec of [
    "npm:foo/bar",
    "npm:foo/bar/baz@1.2.3",
    "npm:@scope/pkg@file:../x",
    "npm:@scope/pkg@git+https://github.com/o/r.git",
    "npm:pkg@https://example.com/x.tgz",
    "npm:pkg@latest@1.2.3",
    "npm:pkg",
    "npm:",
    "npm:@scope/",
    // Review r5, P3: the target is what npm parses, so the local-file shapes
    // are refused there too.
    "npm:pkg@1.2.3.tgz",
    "npm:pkg@1.2.3/dist",
    // Review r6, P3: the hyphenated archive suffix reaches the alias target the
    // same way.
    "npm:pkg@1.2.3.tar-gz",
  ]) {
    assert.match(
      violationsFor({ devDependencies: { typescript: spec } }).join("\n"),
      /not a registry spec/,
      `${spec} must be rejected in devDependencies`,
    );
  }
});

test("a scoped package name is never mistaken for a git shorthand, and devDependencies keep their looser range rule", () => {
  // The shorthand rule keys on the SPEC; a scoped NAME with an ordinary registry
  // range stays valid, in both fields.
  assert.deepEqual(
    violationsFor({
      dependencies: { "@sentropic/design-system-themes": "^0.16.1", "lucide-preact": "0.562.0" },
      devDependencies: { "@testing-library/preact": "3.2.6", "@types/react": "^19.3.0", typescript: "5.9.3" },
    }),
    [],
  );
  // A dev tool may carry a dist-tag or a range the consumer fields refuse:
  // both resolve from the registry, so the shorthand rule must not catch them.
  // The comparator-with-spaces and hyphen forms are node-semver ranges too.
  for (const spec of ["latest", "next", "^5.9.3", "~5.9.3", "5.x", ">=5.9.3 <6", ">= 5.9.3", "1.2.3 - 2.0.0", "1.2.x || >=2.0.0"]) {
    assert.deepEqual(
      violationsFor({ devDependencies: { typescript: spec } }),
      [],
      `${spec} must stay accepted in devDependencies`,
    );
  }
});

test("a runtime dependency must be an exact or ^/~ semver range", () => {
  for (const spec of ["latest", "next", "*", ">=1.2.3", "1.x", "^1.2.3 || ^2.0.0", "0.16"]) {
    assert.match(
      violationsFor({ dependencies: { "@sentropic/design-system-themes": spec } }).join("\n"),
      /not an exact or \^\/~ semver range/,
      `${spec} must be rejected in dependencies`,
    );
  }
  for (const spec of ["0.16.1", "^0.16.1", "~0.16.1", "^2.11.4", "0.16.1-rc.2"]) {
    assert.deepEqual(
      violationsFor({ dependencies: { "@sentropic/design-system-themes": spec } }).filter((violation) =>
        violation.includes("design-system-themes"),
      ),
      [],
      `${spec} must be accepted`,
    );
  }
});
