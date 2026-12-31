import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { gardenTypeKey } from "../../packages/diagram-canvas/tests/views/type-key-fixture.ts";

// Run with node --experimental-transform-types --test against the checkout.
// The TS sources use the relative .js specifiers of the published packages.
const packages = new URL("../../packages/", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@sentropic/diagram-core") {
      return next(new URL("diagram-core/src/index.ts", packages).href, context);
    }
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.startsWith(packages.href)) {
      const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(source)) return next(source.href, context);
    }
    return next(specifier, context);
  },
});

const { planView, serializeView } = await import("../../packages/diagram-canvas/src/views/index.ts");
const { viewExamples: viewFixtures } = await import("../../packages/diagram-canvas/src/views/fixtures/gallery.ts");
const garden = gardenTypeKey("fr");
const note = {
  cards: [
    { id: "note", type: "note", title: "Standalone note" },
    { id: "child", type: "task", parent: "note", title: "Follow up" },
  ],
  links: [],
};
const fixtures = [
  ...viewFixtures,
  { id: "garden", layout: "architecture", graph: garden, note: "notes" },
  { id: "garden-lane", layout: "workflow", graph: garden, note: "notes" },
  { id: "note", layout: "architecture", graph: note, note: "note" },
];

for (const { id, layout, graph, label, title = id, note } of fixtures) {
  for (const notation of ["simple", "atlas", "archimate"]) {
    test(`${id} renders in ${notation} with or without the type key`, async () => {
      for (const typeKey of [false, true]) {
        const options = { layout, notation, title, label, locale: "fr", prefix: "test-", typeKey };
        const open = await planView(graph, { ...options, collapsed: [] });
        const folded = await planView(graph, { ...options, collapsed: open.containers });
        const openSvg = serializeView(open);
        const foldedSvg = serializeView(folded);
        assert.match(openSvg, /data-card="/);
        assert.match(foldedSvg, /data-card="/);
        if (note) {
          const card = new RegExp(`data-card="${note}"`);
          assert.match(openSvg, card);
          assert.match(foldedSvg, card);
        }
        if (open.containers.length) {
          assert.match(openSvg, /data-container="open"/);
          assert.match(foldedSvg, /data-container="folded"/);
        }
        if (id === "garden") {
          assert.equal(openSvg.includes("data-type-key-entry"), typeKey);
          assert.equal(foldedSvg.includes("data-type-key-entry"), typeKey);
        }
      }
    });
  }
}
