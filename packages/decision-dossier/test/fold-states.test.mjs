import assert from "node:assert/strict";
import test from "node:test";
import { crc32, gunzipSync } from "node:zlib";
import { build, buildResult, verify } from "../index.mjs";
import { nextStates, packStates, stateKey, unpackStates } from "../renderer/fold-states.js";
import { nestedZones } from "./fixtures/nested-zones.mjs";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { pageLimit } from "../page.mjs";
import example from "../example/greenhouse.json" with { type: "json" };

const images = { imageBaseDir: fileURLToPath(new URL("../example/", import.meta.url)) };

test("fold states come back from their shared pieces unchanged, and a refused state stays refused", () => {
  const states = new Map([["00", '<svg><g a="1">A &lt; B</g></svg>'], ["10", '<svg><g a="2">A &lt; B</g></svg>'], ["11", null]]);
  assert.deepEqual(unpackStates(JSON.parse(JSON.stringify(packStates(states)))), states);
});

test("a page stores the drawing it shows and every drawing one click away", async () => {
  const page = await build(nestedZones(), images);
  assert(verify(page).ok);
  const { folds, envelope } = JSON.parse(/<script id="dossier-data"[^>]*>([^\n]+)<\/script>/.exec(page)[1]);
  const visuals = envelope.root.document.context.visuals;
  for (const visual of visuals) for (const variant of ["wide", "phone"]) {
    const prefix = `dossier-drawing-${visual.id}-${variant}`;
    const stored = JSON.parse(gunzipSync(Buffer.from(folds[prefix], "base64")));
    const states = unpackStates(stored);
    // A plan made in the page would hold back the first fold that is not stored.
    if (prefix === "dossier-drawing-garden-places-wide") assert(stored.fixed.plan, prefix + " stores its composition plan");
    const containers = visual.collapsed;
    const shown = states.get(stateKey(containers, containers));
    assert(page.includes(shown), prefix + " stores the drawing of the page");
    for (const collapsed of nextStates(visual, { svg: shown, containers, collapsed: containers })) {
      assert(states.get(stateKey(containers, collapsed)), prefix + " stores " + JSON.stringify(collapsed));
    }
  }
});

test("a page near its byte limit reports when stored folds are omitted", async () => {
  const input = nestedZones();
  const image = structuredClone(example.root.document.context.visuals[1]);
  input.root.document.context.visuals.push(image);
  const full = await build(input, images);

  // Add an ancillary PNG chunk. The image data appears in both markup and page data.
  const png = readFileSync(new URL("../example/greenhouse-reservoir.png", import.meta.url));
  const padding = Buffer.alloc(Math.ceil((pageLimit - Buffer.byteLength(full)) * 3 / 8) + 1024);
  const chunk = Buffer.alloc(12 + padding.length);
  chunk.writeUInt32BE(padding.length);
  chunk.write("paDd", 4);
  padding.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  image.data.src = "data:image/png;base64," + Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]).toString("base64");
  const { html, warnings } = await buildResult(input, images);

  assert(verify(html).ok);
  assert(Buffer.byteLength(html) < pageLimit);
  assert(!JSON.parse(/<script id="dossier-data"[^>]*>([^\n]+)<\/script>/.exec(html)[1]).folds);
  assert.equal(warnings.filter(warning => warning.code === "fold-states-omitted").length, 1);
});
