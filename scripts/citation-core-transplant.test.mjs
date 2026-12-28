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
import { readFileSync } from "node:fs";

const upstreamCommit = "97fe9f53e8079694e35771227c11544ce8658316";
// Keep these pins independent of the local register. They identify the bytes
// at the recorded upstream commit, including the files adapted for the rename.
const upstreamDigests = {
  "citation-core": `
3a24957b64200fd697af1a20473acd623b5225a57496fa86040b460d0f58d266  src/markdownSource.ts
25f892cbd6f1d3cf602555b4e2313ee99cdd2ade3e8406e9d4260b4fb3203e84  src/quoteMatch.ts
b287b89e2f2dba1a49011f27e33e861918a37d293e316820aed8d8c6290645d0  src/types.ts
0be4b029fde45ce32a5194782641fffd9121de13458587122ce088bae9f769a6  tests/quote-match.spec.ts
`,
  "citation-svelte": `
87118f6eaab1a0f1a5b036297dabbbc51f68c2bc9f952eb3d1d7f9e5fcd568dc  src/bodies/MarkdownBody.svelte
4f8c2bd1eeb2fa2a003bd34aa5cfb7197ff304257375c26855d17e700ed2e117  src/bodies/PdfBody.svelte
812e9e729cf7cd0e0e870cdf50e7fbe29d949fc65913a8065b4c93d6f37098e1  src/bodies/registry.ts
00ab4f489baa7e10a8e1d243573bcdb3f4a581bdba262cb87deed27999b2598e  src/CitedSourceViewer.svelte
4355a87df7c37a8f55f01fc6799742f56e7f6383d604e6aa200f1d51c412e24e  src/pdfEngine.ts
9b7931142911dbacda17f38a76c935ab01b5e7740355b4213e7bed13486377d4  src/pdfjs-ambient.d.ts
c662443e64878dd4f0421798cbf7c384378c5465522e130a672080885c61f5a8  tests/body-registry.spec.ts
86f14df7e6bc5e0e04ff55d69d77f53653059d37d968201b346bfc3f81ead078  tests/pdf-geometry.spec.ts
4cf8a8789d74905782f65590bf8060895cde7bf2650ac99d8258fb4ce46ad0e2  tests/viewer-frame.dom.spec.ts
`,
};

const renamedPaths = {
  "citation-core": ["src/markdownSource.ts", "src/quoteMatch.ts", "src/types.ts", "tests/quote-match.spec.ts"],
  "citation-svelte": ["src/CitedSourceViewer.svelte", "src/pdfEngine.ts", "tests/pdf-geometry.spec.ts", "tests/viewer-frame.dom.spec.ts"],
};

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

const upstreamPrefix = "# upstream-sha256 ";
for (const [pkg, pinnedDigests] of Object.entries(upstreamDigests)) {
  test(`${pkg}: verify transplant inventory and upstream and local digests`, () => {
    const dir = new URL(`../packages/${pkg}/`, import.meta.url);
    const manifest = readFileSync(new URL("TRANSPLANT.sha256", dir), "utf8");
    assert.equal(manifest.match(/^# upstream-commit {2,}(\S+)$/m)?.[1], upstreamCommit);
    const upstream = readRegister(pinnedDigests);
    const local = readRegister(manifest);
    const documentedAdaptations = readRegister(manifest.split("\n")
      .filter(line => line.startsWith(upstreamPrefix))
      .map(line => line.slice(upstreamPrefix.length)).join("\n"));
    const renamed = renamedPaths[pkg];
    assert.deepEqual(local.map(({ path }) => path).sort(), upstream.map(({ path }) => path).sort());
    assert.deepEqual(documentedAdaptations.map(({ path }) => path).sort(), renamed);
    const localByPath = new Map(local.map(({ path, sha256 }) => [path, sha256]));
    const adaptedByPath = new Map(documentedAdaptations.map(({ path, sha256 }) => [path, sha256]));
    for (const { path, sha256 } of upstream) {
      const actual = createHash("sha256").update(readFileSync(new URL(path, dir))).digest("hex");
      assert.equal(actual, localByPath.get(path), `${path}: local digest`);
      if (renamed.includes(path)) {
        assert.equal(adaptedByPath.get(path), sha256, `${path}: upstream digest`);
        assert.notEqual(actual, sha256, `${path}: expected a rename`);
      } else {
        assert.equal(actual, sha256, `${path}: bytes differ from upstream`);
      }
    }
  });
}
