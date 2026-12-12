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
  writeFileSync(join(work, "LICENSE.THIRD-PARTY.md"), LICENSE);
  const manifest = {
    name: "@sentropic/design-system-preact",
    version: "0.1.0",
    license: "MIT",
    publishConfig: { access: "public" },
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./styles.css": "./dist/styles.css",
    },
    files: ["dist", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    sideEffects: ["./dist/runtime.js", "./dist/signals.js", "./dist/styles.css"],
    dependencies: { "@sentropic/design-system-themes": "0.16.1", "lucide-preact": "0.562.0" },
    peerDependencies: { preact: "^10.29.8", "@preact/signals": "^2.11.4" },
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
    ["dist", "src", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    ["dist", "!dist/.srchash", "LICENSE", "README.md"],
    ["dist", "LICENSE", "LICENSE.THIRD-PARTY.md"],
    ["dist", "!**/*.map", "!dist/.srchash", "LICENSE", "LICENSE.THIRD-PARTY.md"],
  ]) {
    assert.match(violationsFor({ files }).join("\n"), /"files" must be exactly/, JSON.stringify(files));
  }
});

test("every public entry point is required and nothing else is exported", () => {
  const dotOnly = {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
  };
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
    "npm:@sentropic/design-system-react@0.41.0",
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
  ]) {
    assert.match(
      violationsFor({ dependencies: { "lucide-preact": spec } }).join("\n"),
      /not a registry version/,
      `${spec} must be rejected in dependencies`,
    );
    assert.match(
      violationsFor({ devDependencies: { typescript: spec } }).join("\n"),
      /not a registry version/,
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
  for (const spec of ["latest", "next", "^5.9.3", "~5.9.3", "5.x", ">=5.9.3 <6"]) {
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
