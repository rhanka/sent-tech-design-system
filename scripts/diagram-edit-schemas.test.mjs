import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { batchSchema, toolsSchema, combineEditSchema } from "@sentropic/diagram-core/edit";
const read = (path) => readFileSync(new URL("../packages/" + path, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));
test("the edit adapter is the only Canvas editing entry and views cannot import Core or Codecs", () => {
  const canvas = json("diagram-canvas/package.json");
  const core = json("diagram-core/package.json");
  const svelte = json("components-svelte/package.json");
  const elements = json("elements/package.json");
  assert.equal(canvas.exports["./editor"], undefined);
  assert.equal(svelte.exports["./diagram-editor"], undefined);
  assert.equal(canvas.dependencies[core.name], core.version);
  for (const [pkg, entry] of [
    ["diagram-core", "./edit"],
    ["diagram-canvas", "./edit-bridge"],
  ]) {
    const target = json(pkg + "/package.json").exports[entry];
    for (const field of ["types", "import"]) assert.ok(read(pkg + "/" + target[field]));
  }
  for (const pkg of [svelte, elements]) {
    assert.equal(pkg.dependencies[core.name], undefined);
    assert.equal(pkg.dependencies["@sentropic/diagram-codecs"], undefined);
    assert.equal(pkg.dependencies[canvas.name], canvas.version);
  }
  const folder = "components-svelte/src/lib/diagram-editor/";
  for (const name of readdirSync(new URL("../packages/" + folder, import.meta.url))) {
    assert.doesNotMatch(read(folder + name), /@sentropic\/diagram-(?:core|codecs|canvas\/editor)\b/);
  }
});
test("the generated base and all eight tool schemas validate the actual host results", () => {
  const ajv = new Ajv2020({ strict: false });
  const base = batchSchema();
  const { methods } = toolsSchema();
  const valid = json("diagram-core/fixtures/edit/e1.json");
  const { preview, receipt, events } = json("diagram-core/fixtures/edit/replay.json");
  ajv.addSchema(base, "diagram-edit-1.json");
  assert.equal(Object.keys(methods).length, 8);
  for (const { input, result } of Object.values(methods)) {
    ajv.compile(input);
    ajv.compile(result);
  }
  assert.ok(ajv.validate(methods["diagram.propose"].input, valid));
  assert.ok(ajv.validate(methods["diagram.propose"].result, preview));
  assert.ok(ajv.validate(methods["diagram.accept"].result, receipt));
  assert.ok(ajv.validate(methods["diagram.history"].result, { events, nextCursor: null }));
  assert.equal(ajv.validate(methods["diagram.accept"].input, { ...preview, approved: true }), false);
});
test("combination requires handlers and preserves the base branch without authorizing arbitrary extensions", () => {
  const ajv = new Ajv2020({ strict: false });
  const base = json("diagram-core/fixtures/edit/e1.json");
  const { extensions, ops } = json("elements/schemas/edit/fixtures/contract-v2.json");
  // A literal example checks the generator without inventing domain rules.
  const example = ops[0];
  const schema = {
    type: "object",
    properties: Object.fromEntries(Object.entries(example).map(([k, v]) => [k, { const: v }])),
    additionalProperties: false,
    required: Object.keys(example),
  };
  const declaration = { id: extensions[0], operations: [{ op: example.op, schema }] };
  assert.throws(() => combineEditSchema(declaration, []));
  assert.throws(() =>
    combineEditSchema({ ...declaration, operations: [...declaration.operations, ...declaration.operations] }, [
      example.op,
    ]),
  );
  const check = ajv.compile(combineEditSchema(declaration, [example.op]));
  const request = { ...base, profile: "generic@2", extensions, ops };
  assert.ok(check(base));
  assert.ok(check(request));
  for (const invalid of [[], ["other"], [...extensions, ...extensions]])
    assert.equal(check({ ...request, extensions: invalid }), false);
  assert.equal(ajv.compile(batchSchema())(request), false);
});
