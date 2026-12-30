import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { createGarden } from "../../../fixtures/studio-garden/garden.js";
import { cutGarden } from "../../../fixtures/studio-garden/cut.js";
import expected from "../../../fixtures/studio-garden/expected.json";
import { createLocalSource, StudioDataError } from "../../../src/studio/navigator/index.js";
import { codeIs, collectPages, groupLines, studioSourceConformance } from "./conformance.js";

const garden = createGarden();
const plot = cutGarden(garden, "garden");
const revision = cutGarden(createGarden(undefined, 1), "garden");
const fixture = {
  source: () => createLocalSource(plot.data),
  nextVersion: () => createLocalSource(revision.data),
  hub: garden.hub,
  hubType: "valve",
  hubName: expected.hub.name,
  hubQuery: "V-12",
  unknownObject: "absent-object",
  objectCount: expected.objects,
  typeCount: expected.types.valve,
  linkCount: expected.hub.links,
  groupCount: expected.hub.groups,
  hiddenCount: expected.hub.hidden,
  included: garden.passages.located[0]!.id,
  withheld: garden.passages.withheld.id,
  missingPlace: garden.passages.missingPlace.id,
  precision: "zone" as const,
};
let source: ReturnType<typeof createLocalSource>;
beforeAll(() => {
  source = fixture.source();
});
for (const check of studioSourceConformance(fixture)) test(check.name, check.run);

test("the seeded garden matches the independently recorded totals", async () => {
  assert.deepEqual(createGarden(), garden);
  assert.notEqual(createGarden(17).hub, garden.hub);
  const start = await source.open();
  assert.deepEqual(Object.fromEntries(Object.entries(start.types).map(([type, count]) => [type, count.value])), expected.types);
  const record = await source.read(garden.hub);
  const totals = Object.fromEntries(record.groups.map(group => [
    group.kind === "cited" ? `${group.kind}/${group.otherType}` : group.kind, group.count,
  ]));
  assert.deepEqual(totals, expected.hub.groupCounts);
  assert.equal(record.groups.find(group => group.kind === "connected")?.objects, expected.hub.cableObjects);
  const states = ["written", "deduced", "unknown", "contested", "replaced"] as const;
  for (const state of states) {
    assert.ok(record.groups.reduce((sum, group) => sum + (group.byState[state] ?? 0), 0) >= expected.hub.minimumPerState);
  }
  const pressure = record.groups.find(group => group.kind === "pressure")!;
  const deductions = await source.neighbours({ id: garden.hub, group: pressure.id, state: "deduced" });
  assert.ok(deductions.items.every(link => link.why === "The wording suggests this link with ambiguous grounding."));
  assert.equal(plot.data.objects.filter(object => object.groups.some(group => group.kind === "paired")).length, 1000);
  assert.ok(plot.data.objects.every(object => object.groups
    .filter(group => group.kind === "paired").reduce((sum, group) => sum + group.links.length, 0) <= 2));
});

test("records preserve unasserted fields, concrete alternatives and unknown reasons", async () => {
  const { fields, head, evidence } = await source.read(garden.hub);
  assert.equal(head.state, "written");
  assert.ok(evidence?.length);
  assert.deepEqual(fields.description, { value: "Vanne du jardin", inherited: true });
  assert.equal(fields.setting?.assertion?.state, "contested");
  const alternatives = fields.setting?.assertion?.others ?? [];
  assert.deepEqual(alternatives.map(other => other.value), [{ value: 4, unit: "bar" }, { value: 5, unit: "bar" }]);
  assert.notDeepEqual(alternatives[0]?.evidence, alternatives[1]?.evidence);
  assert.deepEqual(fields.inspection?.assertion?.gap, {
    reason: "not-searched", question: "When is the next inspection?", to: garden.privatePerson,
  });

  const unknown = await collectPages(page => source.search({ text: "", states: ["unknown"] }, page), head => head.id, 101);
  assert.ok(unknown.some(result => result.id === garden.hub && result.state === "written"));
  const unknownWords = unknown.filter(result => result.state === "unknown");
  assert.equal(unknownWords.length, 2);
  const future = unknownWords.find(result => result.rawState === "future-state")!;
  const absent = unknownWords.find(result => !Object.hasOwn(result, "rawState"))!;
  assert.ok(future && absent);
  for (const head of [future, absent]) {
    const { fields } = await source.read(head.id);
    assert.equal(fields.description?.assertion?.rawState, head.rawState);
    assert.deepEqual(fields.description?.assertion?.gap, { reason: "not-supplied" });
  }
});

test("finds aliases, preserves awkward names and filters beyond the first page", async () => {
  assert.equal((await source.search({ text: "gel" })).items[0]?.id, garden.hub);
  assert.equal((await source.search({ text: "<img" })).items[0]?.name, '<img src="x" onerror="garden()">');
  assert.equal((await source.search({ text: "x".repeat(120) })).items[0]?.name.length, 120);
  const twins = await source.search({ text: "document jumeau" }, { size: 1 });
  assert.deepEqual(twins.total, { value: 2, exact: true });
  assert.ok(twins.next);
  const next = await source.search({ text: "document jumeau" }, { after: twins.next });
  assert.notEqual(twins.items[0]?.hint, next.items[0]?.hint);
  assert.ok(twins.items[0]!.id < next.items[0]!.id);

  const hub = await source.read(garden.hub);
  const cables = hub.groups.find(group => group.kind === "connected")!;
  const query = { id: hub.head.id, group: cables.id, text: "cable 0260" };
  const filtered = await source.neighbours(query);
  assert.deepEqual(filtered.total, { value: 1, exact: true });
  assert.equal(filtered.items[0]?.value?.name, "Câble 0260");
  const reverse = await source.read(filtered.items[0]!.value!.id);
  const reverseConnection = reverse.groups.find(group => group.kind === cables.kind);
  assert.equal(reverseConnection?.direction, "in");
  assert.deepEqual(reverseConnection?.first.map(link => link.id), filtered.items.map(link => link.id));
});

test("tables project selected cells, sort by a field and query linked columns", async () => {
  const rules = await source.table({
    type: "rule", columns: ["review"], sort: { by: "review", down: true },
    filters: [{ by: "review", in: [true] }],
  });
  assert.deepEqual(rules.total, { value: expected.review, exact: true });
  assert.ok(rules.items.every(row => Object.keys(row.cells).join() === "review" && row.cells.review?.assertion?.value === true));
  const sorted = await source.table({ type: "rule", columns: ["review"], sort: { by: "review", down: true } });
  assert.ok(sorted.items.slice(0, expected.review).every(row => row.cells.review?.assertion?.value === true));
  assert.ok(sorted.items.slice(expected.review).every(row => row.cells.review?.assertion?.value === false));

  const linked = await source.table({
    type: "valve", columns: ["connected"], filters: [{ by: "connected", in: ["Câble 0260"] }],
  });
  assert.equal(linked.total.value, 1);
  const value = linked.items[0]?.cells.connected?.assertion?.value;
  assert.ok(value && typeof value === "object" && "object" in value);
  assert.equal(value.object.name, "Câble 0001");

  const unknown = await source.table({ type: "valve", columns: ["inspection"], filters: [{ by: "inspection", in: [null] }] });
  assert.equal(unknown.total.value, expected.types.valve);
  assert.ok(unknown.items.every(row => row.cells.inspection?.assertion?.state === "unknown"));
});

test("the second version changes exactly twelve link assertions", async () => {
  const newer = fixture.nextVersion();
  const before = await source.read(garden.hub);
  const after = await newer.read(garden.hub);
  assert.notEqual(before.version, after.version);
  const groupsAfter = new Map(after.groups.map(group => [group.id, group]));
  let changes = 0;
  for (const group of before.groups) {
    const current = groupsAfter.get(group.id)!;
    const previousLinks = await groupLines(source, garden.hub, group, before.version);
    const currentLinks = await groupLines(newer, garden.hub, current, after.version);
    assert.deepEqual(previousLinks.map(link => link.id), currentLinks.map(link => link.id));
    const changed = currentLinks.filter((link, index) => link.outOfDate !== previousLinks[index]?.outOfDate);
    changes += changed.length;
  }
  assert.equal(changes, expected.changedLinks);
  newer.close?.();
});

test("a supported minor is readable and snapshots and answers are isolated", async () => {
  const data = structuredClone(plot.data);
  data.schema = "studio-data/0.9";
  const reader = createLocalSource(data);
  data.objects.length = 0;
  const record = await reader.read(garden.hub);
  record.head.name = "Changed by consumer";
  record.groups.length = 0;
  assert.equal((await reader.read(garden.hub)).head.name, expected.hub.name);
  assert.equal((await reader.read(garden.hub)).groups.length, expected.hub.groups);
  assert.equal((await reader.open()).schema, "studio-data/0.9");
  reader.close?.();
  await assert.rejects(reader.open(), codeIs("refused"));
  const unsupported = createLocalSource({ ...plot.data, schema: "studio-data/1.0" });
  await assert.rejects(unsupported.open(), codeIs("invalid"));
  unsupported.close?.();
});

test("the retry flag follows the five data error codes", () => {
  const retry = {
    "not-found": false, refused: false, "version-changed": true, unavailable: true, invalid: false,
  } as const;
  for (const code of Object.keys(retry) as (keyof typeof retry)[]) {
    const error = new StudioDataError(code);
    assert.equal(error.code, code);
    assert.equal(error.retry, retry[code]);
  }
});

test("reads the V-12 record and group previews after opening the local source", async () => {
  const reader = fixture.source();
  await reader.open();
  const start = performance.now();
  const record = await reader.read(garden.hub);
  const elapsed = performance.now() - start;
  assert.equal(record.groups.length, expected.hub.groups);
  console.info(`V-12 local record and previews: ${elapsed.toFixed(2)} ms`);
  reader.close?.();
});

test("cursors accept reordered set filters", async () => {
  const source = createLocalSource(cutGarden(createGarden(), "garden").data);
  const first = await source.search({ text: "", types: ["valve", "reading"], states: ["written", "deduced"] }, { size: 1 });
  assert.ok(first.next);
  const next = await source.search({ text: "", types: ["reading", "valve"], states: ["deduced", "written"] }, { size: 1, after: first.next });
  assert.notEqual(next.items[0]?.id, first.items[0]?.id);
  const query = { type: "valve", columns: [], filters: [{ by: "state", in: ["written", "unknown"] }, { by: "description", in: ["Garden equipment", "Vanne du jardin"] }] };
  const table = await source.table(query, { size: 1 });
  assert.ok(table.next);
  const second = await source.table({
    ...query, filters: [...query.filters].reverse().map(filter => ({ ...filter, in: [...filter.in].reverse() })),
  }, { size: 1, after: table.next });
  assert.notEqual(second.items[0]?.head.id, table.items[0]?.head.id);
});
