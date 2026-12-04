// The transplant register of packages/citation-core (DESIGN cited-viewer §4,
// "Transplant rule (lot 01 only)", doctrine: byte-identical copies are not read
// line by line in review — their upstream SHA-256 is what is reviewed).
//
// This guard is the only thing standing between that rule and a silent drift:
// it recomputes every hash from the files actually committed here, so an edit
// to a transplanted file (even a "harmless" reformat) fails instead of quietly
// turning a verified copy into unverified authored code.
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

test("every transplanted file is byte-identical to its recorded upstream digest", () => {
  for (const { sha256, path } of register) {
    const absPath = join(packageDir, path);
    assert.ok(existsSync(absPath), `${path} is listed in TRANSPLANT.sha256 but missing from the package`);
    const actual = createHash("sha256").update(readFileSync(absPath)).digest("hex");
    assert.equal(
      actual,
      sha256,
      `${path} is no longer byte-identical to the upstream copy it was transplanted from. ` +
        "A transplant that changed is authored code: record the change in the lot and drop the line from TRANSPLANT.sha256.",
    );
  }
});

test("the register records the upstream commit it was transplanted from", () => {
  const text = readFileSync(registerPath, "utf8");
  const commit = text.match(/^# upstream-commit {2,}(\S+)$/m);
  assert.ok(commit, "TRANSPLANT.sha256 must carry a `# upstream-commit <sha>` comment line");
  assert.match(commit[1], /^[0-9a-f]{40}$/, "the upstream commit must be a full 40-hex SHA");
});
