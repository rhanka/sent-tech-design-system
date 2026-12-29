import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { checkTag, verifyAsset } from "../scripts/studio-pack.mjs";
import ts from "typescript";
const source = await readFile(new URL("../src/lib/studio/decode.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { decode, decodeQueue } = await import("data:text/javascript;base64," + Buffer.from(js.outputText).toString("base64"));
import manifest from "../src/lib/studio/manifest.json" with { type: "json" };

function readStagedAsset(entry) {
  return readFile(new URL("../static/studio-data/mystery/" + manifest.revision + "/" + entry.path, import.meta.url));
}

test("reject a release that moves during staging and changes in content, kind, path or size", async () => {
  assert.throws(() => checkTag("1324512273eaa6ad1e8c54b60217308cfe4f49ce", manifest.revision));
  checkTag(manifest.revision, manifest.revision);
  const entry = manifest.assets[0];
  const bytes = await readStagedAsset(entry);
  verifyAsset(entry, bytes);
  for (const change of [{ kind: "extra" }, { path: "../graph.json" }, { size: 1 }]) {
    assert.throws(() => verifyAsset({ ...entry, ...change }, bytes));
  }
  bytes[0] ^= 1;
  assert.throws(() => verifyAsset(entry, bytes));
});

test("queue identity comes from the response and only a valid zero total means empty", () => {
  const row = { id: "r", candidate_id: "l", canonical_id: "c" };
  const q = { schema: "engram_ontology_reconciliation_candidates_response_v1", items: [row], total: 1 };
  for (const schema of [q.schema, "ontology_reconciliation_candidates_response_v1"]) {
    const page = decodeQueue({ ...q, schema });
    assert.equal(page.items[0].rowId, "r");
    assert.equal(page.items[0].leftId, "l");
    assert.equal(page.items[0].rightId, "c");
  }
  assert.equal(decodeQueue({ ...q, schema: "engram_ontology_reconciliation_candidates_response_v2" }), undefined);
  assert.equal(decodeQueue({ ...q, schema: "engram-ontology_reconciliation_candidates_response_v1" }), undefined);
  assert.deepEqual(decodeQueue({ ...q, items: [], total: 0 }), { items: [], total: 0, stale: false });
  const partial = decodeQueue({ ...q, total: 31 });
  assert.equal(partial.items.length, 1);
  assert.equal(partial.total, 31);
  assert.equal(decodeQueue(q, new Set(["l"])), undefined);
  for (const bad of [undefined, null, "invalid", {}, { ...q, stale: 0 }, { ...q, total: 1.5 }, { ...q, offset: -1 }, { ...q, offset: 1 }, { ...q, limit: 0 }, { ...q, limit: "1" },
    { ...q, items: [], total: 0, offset: 1 }, { ...q, schema: "other" }, { ...q, items: [{}] }, { ...q, total: 0 },
    { ...q, items: [row, row], total: 2 }, { ...q, items: [{ ...row, reasons: 1 }] }]) {
    assert.equal(decodeQueue(bad), undefined);
  }
});

test("the staged pack joins all sidecars and the complete citation thread", async () => {
  const files = {};
  for (const entry of manifest.assets) {
    const bytes = await readStagedAsset(entry);
    verifyAsset(entry, bytes);
    files[entry.kind] = JSON.parse(bytes);
  }
  const dataset = decode(files, manifest.revision);
  assert.equal(dataset.graph.nodes.length, 1983);
  assert.equal(dataset.queue.total, 31);
  assert.equal(dataset.graph.nodes.find(n => n.id === "character_sherlock_holmes").references.length, 89);
  const withEngramQueue = {
    ...files,
    "reconciliation-candidates": {
      ...files["reconciliation-candidates"],
      schema: "engram_ontology_reconciliation_candidates_response_v1",
    },
  };
  assert.deepEqual(decode(withEngramQueue, manifest.revision).queue, dataset.queue);
  files.scene.nodes[0].x = Infinity;
  assert.throws(() => decode(files, manifest.revision));
});
