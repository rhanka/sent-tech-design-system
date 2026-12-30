import assert from "node:assert/strict";
import { test } from "vitest";
import { createGarden } from "../../../fixtures/studio-garden/garden.js";
import { createGardenSession, gardenFetch } from "../../../fixtures/studio-garden/server.js";
import expected from "../../../fixtures/studio-garden/expected.json";
import { createServiceSource } from "../../../src/studio/navigator/index.js";
import { codeIs, studioSourceConformance } from "./conformance.js";

const garden = createGarden();
const newer = createGarden(undefined, 1);
const base = "/garden";

for (const audience of ["garden", "partner"] as const) {
  const partner = audience === "partner";
  const source = (plot: typeof garden) => createServiceSource({ base, fetch: gardenFetch(createGardenSession(plot, audience)) });
  for (const check of studioSourceConformance({
    source: () => source(garden), nextVersion: () => source(newer),
    hub: garden.hub, hubName: expected.hub.name, hubQuery: "V-12", hubType: "valve",
    unknownObject: "absent-object", objectCount: partner ? expected.partner.objects : expected.objects,
    typeCount: expected.types.valve, groupCount: partner ? expected.partner.hubGroups : expected.hub.groups,
    linkCount: partner ? expected.partner.hubLinks : expected.hub.links, hiddenCount: expected.hub.hidden,
    included: garden.passages.located[0].id, withheld: garden.passages.withheld.id,
    missingPlace: garden.passages.missingPlace.id, precision: "zone",
  })) test(`${audience} service: ${check.name}`, check.run);
}

test("opens a hosted excerpt on demand and checks the session again", async () => {
  let allowed = true;
  const source = createServiceSource({ base, fetch: gardenFetch(createGardenSession(garden, "garden", () => allowed)) });
  const id = garden.passages.hosted.id;
  assert.equal((await source.evidence([id]))[0]?.excerpt, "from-host");
  assert.equal((await source.passage(id)).citation.citedAnchor?.quote?.exact, "Check the dial before opening the garden valve.");
  allowed = false;
  await assert.rejects(source.passage(id), codeIs("refused"));
});

test("sends only the requested question and strips unknown response fields", async () => {
  const source = createServiceSource({ base: "/garden/", async fetch(url, init) {
    assert.equal(url, "/garden/search");
    assert.equal(init.method, "POST");
    assert.deepEqual(init.headers, { "Content-Type": "application/json" });
    assert.deepEqual(JSON.parse(init.body), { query: { text: "frost gate" } });
    return { status: 200, async json() {
      return { version: "one", total: { value: 2, exact: true, extra: true }, items: [
        { id: "one", name: "One", types: [], state: "future", extra: true },
        { id: "two", name: "Two", types: [] },
      ] };
    } };
  } });
  assert.deepEqual(await source.search({ text: "frost gate" }), {
    version: "one", total: { value: 2, exact: true }, items: [
      { id: "one", name: "One", types: [], state: "unknown", rawState: "future" },
      { id: "two", name: "Two", types: [], state: "unknown" },
    ],
  });
});

test("normalizes transport errors, code precedence, and bad shapes", async () => {
  for (const [status, body, code] of [
    [404, {}, "not-found"], [401, {}, "refused"], [403, {}, "refused"], [409, {}, "version-changed"],
    [429, {}, "unavailable"], [500, {}, "unavailable"], [200, {}, "invalid"], [503, { code: "refused" }, "refused"],
    [200, { items: [{ name: "Missing id" }], total: { value: 1, exact: true }, version: "one" }, "invalid"],
  ] as const) {
    const source = createServiceSource({ base, fetch: async () => ({ status, json: async () => body }) });
    await assert.rejects(source.search({ text: "" }), codeIs(code));
  }
  const source = createServiceSource({ base, fetch: async () => { throw new Error("offline"); } });
  await assert.rejects(source.open(), codeIs("unavailable"));
});

test("filters the complete table and review search, and pins a filter to its cursor", async () => {
  const source = createServiceSource({ base, fetch: gardenFetch(createGardenSession(garden, "garden")) });
  const query = { type: "valve", columns: [] };
  const unfiltered = await source.table(query, { size: 2 });
  const named = { ...query, filters: [{ by: "name", in: ["V-12"] }] };
  const filtered = await source.table(named);
  assert.deepEqual(filtered.total, { value: 1, exact: true });
  assert.equal(filtered.items[0]?.head.id, garden.hub);
  await assert.rejects(source.table(named, { after: unfiltered.next }), codeIs("refused"));
  const review = await source.search({ text: "", filters: [{ by: "review", in: [true] }], states: ["written"] });
  assert.deepEqual(review.total, { value: expected.review, exact: true });
});
