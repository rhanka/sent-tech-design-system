import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { builtins, stylesheet } from "./builtins.mjs";
import { canonical, digest, readJson, sha256 } from "./office-json.mjs";
import { makeRegistry, schemaFor, validator } from "./office-registry.mjs";

const file = (path) => new URL("../" + path, import.meta.url);
const themes = readJson(file("package.json"));
const tokens = readJson(file("../tokens/package.json"));
assert.equal(tokens.name, "@sentropic/design-system-tokens");
assert.equal(themes.dependencies[tokens.name], tokens.version, "Expected exact workspace Tokens pin");
assert.equal(realpathSync(new URL(import.meta.resolve(tokens.name))), realpathSync(file("../tokens/dist/index.js")));
const versions = { themes: themes.version, tokens: tokens.version };

const stylesheets = Object.fromEntries(builtins.map((theme) => {
  assert.equal(theme.mode, "light");
  const css = stylesheet(theme);
  assert(Buffer.from(css).equals(readFileSync(file(`css/${theme.id}.css`))), `Stale CSS: ${theme.id}`);
  return [theme.id, css];
}));
const schema = schemaFor(versions);
const registry = makeRegistry(stylesheets, versions);
validator(versions)(registry);

// Pin the compiler sources independently of Git state, paths and timestamps.
const sources = [
  "src/compile.ts", "src/schema.ts", "src/values.ts", "scripts/builtins.mjs", "scripts/build-office.mjs",
  "scripts/office-registry.mjs", "scripts/office-values.mjs", "scripts/office-json.mjs"
];
const receipt = {
  schemaPin: digest(schema),
  registrySha256: digest(registry),
  compilerRevision: digest(Object.fromEntries(sources.map((path) => [path, sha256(readFileSync(file(path)))]))),
  cssSha256: Object.fromEntries(Object.entries(stylesheets).map(([id, css]) => [id, sha256(css)]))
};

const check = process.argv.includes("--check");
if (!check) mkdirSync(file("office/v1/"), { recursive: true });
for (const [path, bytes] of [
  ["schema/office-registry-1.json", JSON.stringify(schema, null, 2) + "\n"],
  ["office/v1/registry.json", canonical(registry)],
  ["office/v1/manifest.json", canonical(receipt)]
]) {
  if (check) {
    assert(Buffer.from(bytes).equals(readFileSync(file(path))), `Stale ${path}. Run npm run build:office`);
  } else {
    writeFileSync(file(path), bytes);
  }
}
