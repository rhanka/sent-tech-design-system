// Run after the Core build. No registry, network or product code required.
import { build } from "esbuild";
import { Ajv2020 } from "ajv/dist/2020.js";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { deepStrictEqual, ok } from "node:assert/strict";
import { canonicalBytes } from "@sentropic/diagram-core";
import { batchSchema, toolsSchema, combineEditSchema } from "@sentropic/diagram-core/edit";
const root = resolve(import.meta.dirname, "..");
const hash = (data) => createHash("sha256").update(data).digest("hex");
const json = (value) => canonicalBytes(value) + "\n";
const read = (path) => readFileSync(path, "utf8");
const write = process.argv.includes("--write");
function deliver(name, files, versions) {
  const dir = join(root, "packages", name);
  const path = join(dir, "package.json");
  const pkg = JSON.parse(read(path));
  const hashes = Object.fromEntries(Object.entries(files).map(([key, body]) => [key, hash(body)]));
  files["schemas/edit/sha256.json"] = json({ generator: 1, ...versions, files: hashes });
  for (const [key, bytes] of Object.entries(files)) {
    const target = join(dir, key);
    if (write) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      pkg.exports["./" + key] = "./" + key;
    }
    deepStrictEqual(read(target), bytes, key);
    deepStrictEqual(pkg.exports["./" + key], "./" + key);
  }
  const paths = ["schemas/edit", "fixtures/edit"].flatMap((folder) => {
    const parent = join(dir, folder);
    if (!existsSync(parent)) return [];
    return readdirSync(parent, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => join(d.parentPath, d.name).slice(dir.length + 1));
  });
  deepStrictEqual(paths.sort(), Object.keys(files).sort());
  {
    pkg.files = pkg.files.filter(
      (f) => f !== "schemas" && !f.startsWith("schemas/edit/") && !f.startsWith("fixtures/edit/"),
    );
    if (!pkg.files.includes("schemas/*.*")) pkg.files.push("schemas/*.*");
    pkg.files.push(...Object.keys(files));
  }
  if (write) writeFileSync(path, JSON.stringify(pkg, null, 2) + "\n");
  else deepStrictEqual(JSON.parse(read(path)).files, pkg.files);
  if (process.argv.includes("--pack")) {
    const folder = resolve(root, ".lane-tmp", "packs");
    mkdirSync(folder, { recursive: true });
    const [pack] = JSON.parse(
      execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", folder], {
        cwd: dir,
        encoding: "utf8",
      }),
    );
    const paths = pack.files.map((f) => f.path).filter((path) => /^(?:schemas|fixtures)\/edit\//.test(path));
    deepStrictEqual(paths.sort(), Object.keys(files).sort());
    for (const key of paths)
      deepStrictEqual(
        execFileSync("tar", ["-xOzf", join(folder, pack.filename), "package/" + key], { encoding: "utf8" }),
        files[key],
        key,
      );
  }
  console.log(name, Object.keys(files).length, "files verified");
}
const base = json(batchSchema());
// Replay the workspace host with fixed clock and opaque IDs.
const bundle = await build({
  entryPoints: [join(root, "examples/diagram-editor/host.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { initial, openEditor, tidyRequest } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const journal = initial();
let n = 0;
const { editor } = openEditor(
  async (work) => work(journal),
  () => 1000,
  () => "fixed-" + ++n,
);
const pin = await editor.gesture(
  await editor.inspect(),
  "pin",
  { op: "move", target: "occurrence:library", point: { x: 80, y: 112 } },
  "drop",
  async (p) => p,
);
deepStrictEqual(pin.outcome, "Saved");
const request = tidyRequest(await editor.agent.read(), "edit-094", true);
const preview = await editor.agent.propose(request);
deepStrictEqual(preview.kind, "preview");
const receipt = await editor.accept(preview);
deepStrictEqual(receipt.outcome, "Saved");
const refused = [
  { ...request, approved: true },
  { ...request, extensions: [] },
  { ...request, ops: [{ op: "layout", scope: "view", respectPins: false }] },
];
const validate = new Ajv2020({ strict: false }).compile(batchSchema());
ok(validate(request));
for (const input of refused) ok(!validate(input));
const versions = { base: hash(base), fixtures: 1 };
deliver(
  "diagram-core",
  {
    "schemas/edit/diagram-edit-1.json": base,
    "schemas/edit/diagram-tools-1.json": json(toolsSchema()),
    "fixtures/edit/e1.json": json(request),
    "fixtures/edit/refused.json": json(refused),
    "fixtures/edit/replay.json": json({ pin, preview, receipt, events: journal.events }),
    "fixtures/edit/vectors.json": json([
      { input: '{"b":2,"a":1}', hash: "43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777" },
      {
        input: '{"\uE000":1,"😀":2,"a":[-0,1e-7,1.5]}',
        hash: "1adb3cb35193af74318258f99f97edd4a18a9c7dc6037341a88b31c8c389479c",
      },
    ]),
  },
  versions,
);

// The maintainer pins the reviewed delivery separately from the supplied
// directory. Never self-certify a declaration or execute a portable build.
const studioFiles = {
  "schemas/edit/fixtures/contract-v2.json": json({
    extensions: ["engram.ontology-authoring@1"],
    ops: [
      {
        op: "rejectMatch",
        row: "pair-17",
        candidate: "entity:c17",
        canonical: "entity:k4",
        reason: "Separate registered records",
        evidence: ["e17", "e42"],
      },
    ],
  }),
};
const pinsFile = join(import.meta.dirname, "studio-edit-pins.json");
if (existsSync(pinsFile) || process.argv.includes("--studio")) {
  ok(existsSync(pinsFile), "Missing reviewed Engram pins");
  const pins = JSON.parse(read(pinsFile));
  const folder = process.argv.find((arg) => arg.startsWith("--input="))?.slice(8);
  ok(folder, "Provide the reviewed offline pack with --input=...");
  const verified = (name, expected) => {
    const bytes = read(join(folder, name));
    deepStrictEqual(hash(bytes), expected, name);
    return bytes;
  };
  const declaration = verified("ontology-authoring-1.json", pins.declaration);
  verified("index.js", pins.build);
  const input = JSON.parse(declaration);
  deepStrictEqual(input.id, "engram.ontology-authoring@1");
  deepStrictEqual(pins.base, versions.base);
  const schema = combineEditSchema(input, pins.handlers);
  const tools = toolsSchema();
  tools.methods["diagram.propose"].input = { $ref: "studio-edit-1.json" };
  const files = {
    ...studioFiles,
    "schemas/edit/ontology-authoring-1.json": declaration,
    "schemas/edit/studio-edit-1.json": json(schema),
    "schemas/edit/diagram-tools-1.json": json(tools),
  };
  ok(Object.keys(pins.cases).length);
  for (const [name, expected] of Object.entries(pins.cases)) {
    ok(/^[a-z0-9-]+\.json$/.test(name));
    ok(!Object.hasOwn(files, "schemas/edit/fixtures/" + name));
    files["schemas/edit/fixtures/" + name] = verified("fixtures/" + name, expected);
  }
  deliver("elements", files, { ...versions, build: pins.build, declaration: pins.declaration });
} else {
  deliver("elements", studioFiles, { ...versions, qualification: "contract-example-only" });
  console.log("Studio qualification pending reviewed pack. Use --studio --input=<folder> for the release check.");
}
