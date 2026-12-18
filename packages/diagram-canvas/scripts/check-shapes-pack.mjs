// Run from the compiled Canvas workspace. Check npm's inventory as well as
// package self-resolution, so a missing subpath or declaration fails locally.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { digestOfPreimage } from "@sentropic/diagram-core";
import { DIAGRAM_SHAPES_V1_PIN, validateDiagramShapesV1 } from "@sentropic/diagram-canvas/diagram-shapes-v1";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const [pack] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd, encoding: "utf8" }));
const files = new Set(pack.files.map(file => file.path));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
for (const name of ["diagram-shapes-v1", "contracts/diagram-shapes.v1.json", "contracts/slide-16x9.v1.json", "contracts/slide-16x9.v1.sha256"]) {
  const target = manifest.exports["./" + name];
  for (const path of typeof target === "string" ? [target] : [target.import, target.types]) {
    assert(files.has(path.slice(2)), "Missing from npm pack " + path);
  }
}
for (const name of ["check", "contract", "frame", "projection"]) {
  for (const ext of [".js", ".d.ts"]) assert(files.has("dist/shapes/" + name + ext));
}
const read = name => readFileSync(new URL(import.meta.resolve("@sentropic/diagram-canvas/contracts/" + name)), "utf8");
const { pin, schema, rules } = JSON.parse(read("diagram-shapes.v1.json"));
assert.deepEqual(pin, DIAGRAM_SHAPES_V1_PIN);
assert.equal(digestOfPreimage({ schema, rules }), pin.contentDigest);
const bytes = read("slide-16x9.v1.json");
assert.equal(createHash("sha256").update(bytes).digest("hex"), read("slide-16x9.v1.sha256").trim());
const { input, expected } = JSON.parse(bytes);
const result = validateDiagramShapesV1(input.shapes, expected.pivot, input.frame);
assert.deepEqual(result, expected.reader);
assert.equal(digestOfPreimage(result.placement), expected.placementDigest);
console.log("Shapes exports and packed artifacts verified", expected.placementDigest);
