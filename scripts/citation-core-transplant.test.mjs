// The transplant register of packages/citation-core (DESIGN cited-viewer §4,
// "Transplant rule (lot 01 only)", doctrine: byte-identical copies are not read
// line by line in review — their upstream SHA-256 is what is reviewed).
//
// Verify the checked-in bytes. Documented adaptations carry their original
// upstream hashes in addition to the local hashes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const packageDir = new URL("../packages/citation-core/", import.meta.url).pathname;
const registerPath = join(packageDir, "TRANSPLANT.sha256");

/** `sha256sum` format, exactly: "<64 hex>  <path>", one entry per non-comment line. */
function readRegister(text) {
  const entries = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    const match = line.match(/^([0-9a-f]{64}) {2}(\S+)$/);
    assert.ok(match, `TRANSPLANT.sha256: unreadable line ${JSON.stringify(line)} (expected "<64 hex>  <path>")`);
    entries.push({ sha256: match[1], path: match[2] });
  }
  return entries;
}

const register = readRegister(readFileSync(registerPath, "utf8"));

test("TRANSPLANT.sha256 names the transplanted files and nothing else", () => {
  assert.deepEqual(
    register.map((entry) => entry.path).sort(),
    [
      "src/markdownSource.ts",
      "src/quoteMatch.ts",
      "src/types.ts",
      "tests/quote-match.spec.ts",
    ],
    "the register is the inventory of the transplant: add or drop a file here in the commit that adds or drops it",
  );
});

test("every citation-core transplant matches its recorded local digest", () => {
  for (const { sha256, path } of register) {
    const absPath = join(packageDir, path);
    assert.ok(existsSync(absPath), `${path} is listed in TRANSPLANT.sha256 but missing from the package`);
    const actual = createHash("sha256").update(readFileSync(absPath)).digest("hex");
    assert.equal(
      actual,
      sha256,
      `${path} differs from TRANSPLANT.sha256. Document adaptations and preserve the original upstream digest.`,
    );
  }
});

test("the register records the upstream commit it was transplanted from", () => {
  const text = readFileSync(registerPath, "utf8");
  const commit = text.match(/^# upstream-commit {2,}(\S+)$/m);
  assert.ok(commit, "TRANSPLANT.sha256 must carry a `# upstream-commit <sha>` comment line");
  assert.match(commit[1], /^[0-9a-f]{40}$/, "the upstream commit must be a full 40-hex SHA");
});

test("citation-svelte registers and verifies the complete lot 01b inventory", () => {
  const dir = new URL("../packages/citation-svelte/", import.meta.url);
  const manifest = readFileSync(new URL("TRANSPLANT.sha256", dir), "utf8");
  assert.match(manifest, /^# upstream-commit  [0-9a-f]{40}$/m);
  const files = readRegister(manifest);
  assert.deepEqual(files.map(file => file.path).sort(), [
    "src/CitedSourceViewer.svelte", "src/bodies/MarkdownBody.svelte", "src/bodies/PdfBody.svelte",
    "src/bodies/registry.ts", "src/pdfEngine.ts", "src/pdfjs-ambient.d.ts",
    "tests/body-registry.spec.ts", "tests/pdf-geometry.spec.ts", "tests/viewer-frame.dom.spec.ts",
  ]);
  for (const { path, sha256 } of files) {
    assert.equal(createHash("sha256").update(readFileSync(new URL(path, dir))).digest("hex"), sha256, path);
  }
});

test("renamed transplants retain a distinct upstream digest", () => {
  const renamedPaths = {
    "citation-core": ["src/markdownSource.ts", "src/quoteMatch.ts", "src/types.ts", "tests/quote-match.spec.ts"],
    "citation-svelte": ["src/CitedSourceViewer.svelte", "src/pdfEngine.ts", "tests/pdf-geometry.spec.ts", "tests/viewer-frame.dom.spec.ts"],
  };
  for (const [dir, paths] of Object.entries(renamedPaths)) {
    const text = readFileSync(new URL(`../packages/${dir}/TRANSPLANT.sha256`, import.meta.url), "utf8");
    const local = new Map(readRegister(text).map(({ path, sha256 }) => [path, sha256]));
    const upstream = readRegister(text.split("\n")
      .filter(line => line.startsWith("# upstream-sha256 "))
      .map(line => line.slice("# upstream-sha256 ".length)).join("\n"));
    assert.deepEqual(upstream.map(({ path }) => path).sort(), paths);
    for (const { path, sha256 } of upstream) assert.notEqual(local.get(path), sha256, path);
  }
});
