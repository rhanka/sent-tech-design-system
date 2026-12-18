// Run after Themes and Core have both built. Only the verification job needs Core.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  canonicalBytes, digestOfPreimage, DIAGRAM_NOTATION_V2_LAYER_TOKENS, DIAGRAM_NOTATION_V2_PIN
} from "../../diagram-core/dist/index.js";
import { readJson, sha256 } from "./office-json.mjs";

const root = new URL("../", import.meta.url);
const bytes = (path) => readFileSync(new URL(path, root));
const registry = readJson(new URL("office/v1/registry.json", root));
const manifest = readJson(new URL("office/v1/manifest.json", root));
const schema = readJson(new URL("schema/office-registry-1.json", root));
assert.equal(canonicalBytes(registry), bytes("office/v1/registry.json").toString());
assert.equal(manifest.registrySha256, sha256(bytes("office/v1/registry.json")));
assert.equal(manifest.schemaPin, digestOfPreimage(schema));
for (const { pin, body } of registry) {
  assert.deepEqual(body.notationPin, DIAGRAM_NOTATION_V2_PIN);
  assert.deepEqual(Object.keys(body.layers), [...DIAGRAM_NOTATION_V2_LAYER_TOKENS].sort());
  assert.equal(pin.contentDigest, digestOfPreimage(body));
  const theme = body.source.theme;
  assert.equal(manifest.cssSha256[theme], sha256(bytes(`css/${theme}.css`)));
}

// Exercise the literal exports from an isolated consumer, outside workspace resolution.
const cache = join(homedir(), ".cache");
mkdirSync(cache, { recursive: true });
const consumer = mkdtempSync(join(cache, "office-pack-"));
try {
  const output = execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", consumer],
    { cwd: root, encoding: "utf8" });
  const [{ filename }] = JSON.parse(output);
  const target = join(consumer, "node_modules/@sentropic/design-system-themes");
  mkdirSync(target, { recursive: true });
  execFileSync("tar", ["-xzf", join(consumer, filename), "--strip-components=1", "-C", target]);
  const paths = ["office/v1/registry.json", "office/v1/manifest.json", "schema/office-registry-1.json"];
  const imported = execFileSync(process.execPath, ["--input-type=module", "-e", `
    const outputs = [];
    for (const path of ${JSON.stringify(paths)}) {
      const mod = await import("@sentropic/design-system-themes/" + path, { with: { type: "json" } });
      outputs.push(mod.default);
    }
    process.stdout.write(JSON.stringify(outputs));
  `], { cwd: consumer });
  assert.deepEqual(JSON.parse(imported), [registry, manifest, schema]);
  for (const path of paths) assert(bytes(path).equals(readFileSync(join(target, path))));
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
console.log(`Verified ${registry.length} packed Office profiles against Core: ${manifest.registrySha256}`);
