import assert from "node:assert/strict";
import { test } from "vitest";
import { createGarden } from "../../../fixtures/studio-garden/garden.js";
import { cutGarden } from "../../../fixtures/studio-garden/cut.js";
import { createGardenSession, gardenFetch } from "../../../fixtures/studio-garden/server.js";
import expected from "../../../fixtures/studio-garden/expected.json";
import { createLocalSource, createServiceSource, StudioDataError, type StudioDataSource } from "../../../src/studio/navigator/index.js";
import { codeIs, collectPages, groupLines, studioSourceConformance } from "./conformance.js";

const garden = createGarden();
const partner = cutGarden(garden, "partner");
const updated = cutGarden(createGarden(undefined, 1), "partner");
const forbiddenIds = new Set(garden.privateObjects.map(object => object.id));
const incidentGroups = garden.data.objects
  .filter(object => forbiddenIds.has(object.head.id))
  .flatMap(object => object.groups);
const forbidden = [
  ...garden.privateObjects.flatMap(({ id, name, aliases, code }) => [id, name, ...(aliases ?? []), ...(code ? [code] : [])]),
  ...incidentGroups.flatMap(group => [group.id, ...group.links.map(link => link.id)]),
  '"rule"', '"controlled"', '"review"', '"priority"', '"Priorité"',
  String(garden.privatePriority), "894371", garden.privatePerson, "mean(input observations)",
  "privet-appendix.txt", "The privet appendix stays in the garden archive.",
  ...Object.values(garden.passages.restricted.citation!).filter((value): value is string => typeof value === "string"),
];
const forbiddenPattern = new RegExp([...new Set(forbidden)]
  .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "u");

function inspect<T>(value: T): T {
  const bytes = JSON.stringify(value);
  assert.equal(bytes.match(forbiddenPattern)?.[0], undefined, "restricted value in partner JSON");
  return value;
}

const fixture = {
  source: () => createLocalSource(partner.data),
  nextVersion: () => createLocalSource(updated.data),
  hub: garden.hub,
  hubName: expected.hub.name,
  hubQuery: "V-12",
  hubType: "valve",
  unknownObject: "absent-object",
  objectCount: expected.partner.objects,
  typeCount: expected.types.valve,
  linkCount: expected.partner.hubLinks,
  groupCount: expected.partner.hubGroups,
  hiddenCount: expected.partner.hubHidden,
  included: garden.passages.located[0]!.id,
  withheld: garden.passages.restricted.id,
  missingPlace: garden.passages.missingPlace.id,
  precision: "zone" as const,
};
for (const check of studioSourceConformance(fixture)) test(`partner: ${check.name}`, check.run);

test("the local export bytes contain only the partner data and settings", () => {
  const serialized = JSON.stringify(inspect(partner));
  const reread = JSON.parse(serialized) as typeof partner;
  assert.equal(reread.data.objects.length, expected.partner.objects);
  assert.deepEqual(reread.data.audience, { fr: "Partenaire", en: "Partner" });
  assert.deepEqual(reread.data.leftOut, [{ fr: "Sans les documents d’origine", en: "Without original documents" }]);
  assert.deepEqual(reread.data.evidence.find(item => item.id === garden.passages.restricted.id), {
    id: garden.passages.restricted.id, excerpt: "withheld", precision: "paragraph", place: "Garden archive",
  });
  assert.equal(reread.data.evidence.find(item => item.id === garden.passages.hosted.id)?.excerpt, "withheld");
  assert.deepEqual(new Set(reread.data.evidence.map(item => item.precision)),
    new Set(["zone", "cell", "shape", "paragraph", "page", "document"]));
  assert.ok(reread.data.evidence.filter(item => item.excerpt === "withheld").every(item => !("citation" in item)));
});

async function assertPermittedResponses(source: StudioDataSource) {
  const start = inspect(await source.open());
  assert.deepEqual(start.types.sensor, { value: expected.partner.sensors, exact: true });
  const heads = await collectPages(async page => inspect(await source.search({ text: "" }, page)), head => head.id, 137);
  assert.equal(heads.length, expected.partner.objects);
  for (const type of Object.keys(start.types)) {
    const columns = partner.config.types[type]!.columns;
    const rows = await collectPages(async page => inspect(await source.table({ type, columns }, page)), row => row.head.id, 67);
    assert.equal(rows.length, start.types[type]?.value);
  }

  const linkIds = new Map<string, Set<string>>();
  for (const head of heads) {
    const record = inspect(await source.read(head.id));
    for (const group of record.groups) {
      const links = inspect(await groupLines({
        ...source,
        async neighbours(...args) { return inspect(await source.neighbours(...args)); },
      }, head.id, group, record.version));
      if (group.direction === "out") {
        const ids = linkIds.get(group.kind) ?? new Set();
        assert.ok(links.every(link => !ids.has(link.id)));
        for (const link of links) ids.add(link.id);
        linkIds.set(group.kind, ids);
      }
      if (group.hidden) {
        const rejected = inspect(await source.neighbours({ id: head.id, group: group.id, hidden: true }));
        assert.equal(rejected.total.value, group.hidden);
        assert.ok(rejected.items.every(link => link.decision?.by === undefined));
      }
    }
  }
  assert.deepEqual(start.links, Object.fromEntries(Array.from(linkIds, ([kind, ids]) => [
    kind, { value: ids.size, exact: true },
  ])));

  const passages = inspect(await source.evidence(partner.data.evidence.map(item => item.id)));
  for (const passage of passages) {
    if (passage.excerpt !== "withheld") inspect(await source.passage(passage.id));
    else await assert.rejects(source.passage(passage.id), codeIs("refused"));
  }
  const hub = inspect(await source.read(garden.hub));
  assert.equal(hub.groups.find(group => group.kind === "checked")?.count, expected.partner.hubSensors);
  assert.equal(hub.groups.reduce((sum, group) => sum + group.count, 0), expected.partner.hubLinks);
  assert.deepEqual(hub.fields.estimate, {
    assertion: { state: "unknown", value: null, evidence: [], gap: { reason: "not-supplied" } },
  });
  assert.equal(hub.fields.inspection?.assertion?.gap?.to, undefined);
  const twins = await source.search({ text: "document jumeau" });
  for (const head of twins.items) {
    const related = inspect(await source.read(head.id)).fields.related?.assertion;
    assert.equal(related?.state, "unknown");
    assert.equal(related?.others, undefined);
  }
  source.close?.();
}

test("local search, tables, records, neighbour pages and evidence serialize only permitted data",
  () => assertPermittedResponses(fixture.source()));
test("service search, tables, records, neighbour pages and evidence serialize only permitted data",
  () => assertPermittedResponses(createServiceSource({ base: "/garden", fetch: gardenFetch(createGardenSession(garden, "partner")) })));

test("removed and unknown requests are indistinguishable and a garden cursor is refused", async () => {
  const source = fixture.source();
  const gardenSource = createLocalSource(cutGarden(garden, "garden").data);
  const gardenPage = await gardenSource.search({ text: "" }, { size: 1 });
  assert.ok(gardenPage.next);
  await assert.rejects(source.search({ text: "" }, { after: gardenPage.next }), codeIs("refused"));

  async function errorOf(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (error) {
      assert.ok(error instanceof StudioDataError);
      return inspect({ code: error.code, message: error.message, retry: error.retry });
    }
    assert.fail("expected a data error");
  }
  const missing = await errorOf(source.read(fixture.unknownObject));
  assert.equal(missing.code, "not-found");
  const missingGroup = await errorOf(source.neighbours({ id: fixture.unknownObject, group: "absent-group" }));
  for (const { id, name, aliases, code } of garden.privateObjects) {
    assert.deepEqual(await errorOf(source.read(id)), missing);
    assert.deepEqual(await errorOf(source.neighbours({ id, group: "absent-group" })), missingGroup);
    for (const text of [name, ...(aliases ?? []), ...(code ? [code] : [])]) {
      assert.deepEqual(inspect(await source.search({ text })).total, { value: 0, exact: true });
    }
  }

  const missingType = await errorOf(source.table({ type: "absent-type", columns: [] }));
  assert.deepEqual(await errorOf(source.table({ type: "rule", columns: [] })), missingType);
  for (const makeQuery of [
    (by: string) => ({ type: "valve", columns: [by] }),
    (by: string) => ({ type: "valve", columns: [], filters: [{ by, in: [true] }] }),
    (by: string) => ({ type: "valve", columns: [], sort: { by } }),
  ]) {
    const missingField = await errorOf(source.table(makeQuery("absent-field")));
    assert.deepEqual(await errorOf(source.table(makeQuery(garden.privateField))), missingField);
  }
  source.close?.();
  gardenSource.close?.();
});

test("evidence referenced only by removed objects is indistinguishable from missing evidence", async () => {
  const original = createGarden();
  const removed = original.data.objects.find(object => forbiddenIds.has(object.head.id))!;
  const orphan = { ...original.passages.located[0]!, id: "removed-passage" };
  removed.evidence = [orphan.id];
  original.data.evidence.push(orphan);
  const exported = cutGarden(original, "partner");
  assert.ok(!JSON.stringify(exported).includes(orphan.id));
  const source = createLocalSource(exported.data);
  for (const id of [orphan.id, "missing-passage"]) {
    await assert.rejects(source.evidence([id]), codeIs("not-found"));
    await assert.rejects(source.passage(id), codeIs("not-found"));
  }
});

test("a private contested alternative removes the whole link in both directions", () => {
  const original = createGarden();
  const hub = original.data.objects.find(object => object.head.id === original.hub)!;
  const link = hub.groups.flatMap(group => group.links).find(link => link.state === "contested")!;
  assert.ok(link.others && link.others.length === 2);
  link.others[1]!.value = original.privateObjects[0]!.id;
  const exported = cutGarden(original, "partner");
  assert.ok(exported.data.objects.every(object =>
    object.groups.every(group => group.links.every(other => other.id !== link.id))));
});
