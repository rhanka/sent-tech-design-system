import assert from "node:assert/strict";
import type {
  EvidenceId, Link, LinkGroup, ObjectId, Page, PageRequest, Precision, State,
  StudioDataErrorCode, StudioDataSource, TypeId,
} from "../../../src/studio/navigator/index.js";

interface ConformanceFixture {
  source(): StudioDataSource;
  nextVersion(): StudioDataSource;
  hub: ObjectId;
  hubName: string;
  hubQuery: string;
  hubType: TypeId;
  unknownObject: ObjectId;
  objectCount: number;
  typeCount: number;
  linkCount: number;
  groupCount: number;
  hiddenCount: number;
  included?: EvidenceId;
  withheld?: EvidenceId;
  missingPlace?: EvidenceId;
  precision: Precision;
}

export const codeIs = (code: StudioDataErrorCode) => ({ code });

export async function collectPages<T>(
  ask: (page: PageRequest) => Promise<Page<T>>,
  key: (item: T) => string,
  size: number,
  first?: Page<T>,
): Promise<T[]> {
  let page = first ?? await ask({ size });
  const { version, total } = page;
  const items = [...page.items];
  assert.equal(total.exact, true);
  const cursors = new Set<string>();
  while (page.next !== undefined) {
    assert.ok(!cursors.has(page.next), "repeated cursor");
    cursors.add(page.next);
    page = await ask({ size, after: page.next, version });
    assert.equal(page.version, version);
    assert.deepEqual(page.total, total);
    assert.ok(page.items.length > 0 && page.items.length <= size, "invalid page length");
    items.push(...page.items);
    assert.ok(items.length <= total.value, "pages already exceeded the total");
  }
  assert.equal(items.length, total.value);
  assert.equal(new Set(items.map(key)).size, items.length, "repeated item");
  return items;
}

export async function groupLines(source: StudioDataSource, id: ObjectId, group: LinkGroup, version: string): Promise<Link[]> {
  return collectPages(page => source.neighbours({ id, group: group.id }, page), link => link.id, 50, {
    version, items: group.first, total: { value: group.count, exact: true }, next: group.next,
  });
}

/** Each case owns a reader, and can run under any test runner. */
export function studioSourceConformance(fixture: ConformanceFixture) {
  const {
    hub, hubName, hubQuery, hubType, unknownObject, objectCount, typeCount, linkCount, groupCount,
    hiddenCount, included, withheld, missingPlace, precision,
  } = fixture;

  async function includedPassage(source: StudioDataSource) {
    const id = included ?? (await source.read(hub)).evidence?.[0];
    assert.ok(id);
    return id;
  }

  function check(name: string, run: (source: StudioDataSource) => Promise<void>) {
    return {
      name,
      async run() {
        const source = fixture.source();
        try {
          await run(source);
        } finally {
          source.close?.();
        }
      },
    };
  }

  return [
    check("opens asynchronously and reports the published counts", async source => {
      let answered = false;
      const opening = source.open().then(start => {
        answered = true;
        return start;
      });
      assert.equal(answered, false);
      const start = await opening;
      assert.match(start.schema, /^studio-data\/0(?:\.\d+)?$/);
      assert.ok(start.version);
      assert.ok(!Number.isNaN(Date.parse(start.made)));
      assert.deepEqual(start.types[hubType], { value: typeCount, exact: true });
      assert.ok(Object.values(start.types).every(count => count.exact));
      assert.ok(Object.values(start.links).every(count => count.exact));
      assert.equal(Object.values(start.types).reduce((sum, count) => sum + count.value, 0), objectCount);
    }),
    check("searches by code and pages in stable order", async source => {
      const best = await source.search({ text: hubQuery });
      assert.equal(best.items[0]?.id, hub);
      assert.equal(best.items[0]?.name, hubName);
      assert.equal(best.version, (await source.open()).version);
      const query = { text: "", types: [hubType] };
      const short = await collectPages(page => source.search(query, page), item => item.id, 17);
      const long = await collectPages(page => source.search(query, page), item => item.id, 113);
      assert.deepEqual(short, long);
      assert.equal(short.length, typeCount);
      const normal = await source.search({ text: "" });
      assert.equal(normal.items.length, Math.min(50, objectCount));
      const capped = await source.search({ text: "" }, { size: 300 });
      assert.equal(capped.items.length, Math.min(200, objectCount));
    }),
    check("pages a type table in the same default order as the unqualified search", async source => {
      const table = await collectPages(page => source.table({ type: hubType, columns: [] }, page), row => row.head.id, 19);
      const search = await collectPages(page => source.search({ text: "", types: [hubType] }, page), row => row.id, 13);
      assert.deepEqual(table.map(row => row.head), search);
      assert.ok(table.every(row => Object.keys(row.cells).length === 0));
    }),
    check("counts complete groups, resumes previews, and pages state and hidden filters", async source => {
      const record = await source.read(hub);
      assert.equal(record.version, (await source.open()).version);
      assert.equal(record.head.id, hub);
      assert.equal(record.groups.length, groupCount);
      assert.equal(record.groups.reduce((total, group) => total + group.count, 0), linkCount);
      assert.equal(record.groups.reduce((total, group) => total + group.hidden, 0), hiddenCount);
      for (const group of record.groups) {
        assert.equal(group.first.length, Math.min(group.count, 10));
        const links = await groupLines(source, hub, group, record.version);
        const states = new Map<State, number>();
        for (const link of links) {
          states.set(link.state, (states.get(link.state) ?? 0) + 1);
          assert.notEqual(link.decision?.action, "rejected");
          if (link.state === "written") assert.ok(link.evidence.length);
          if (link.state === "contested") {
            const alternatives = new Set(link.others?.map(other => other.value?.id).filter(Boolean));
            assert.ok(alternatives.size >= 2);
          }
        }
        assert.deepEqual(Object.fromEntries(states), group.byState);
        for (const [state, total] of states) {
          const asked = { id: hub, group: group.id, state };
          const filtered = await collectPages(page => source.neighbours(asked, page), link => link.id, 23);
          assert.equal(filtered.length, total);
          assert.deepEqual(filtered, links.filter(link => link.state === state));
        }
        if (group.hidden) {
          const asked = { id: hub, group: group.id, hidden: true as const };
          const hidden = await collectPages(page => source.neighbours(asked, page), link => link.id, 1);
          assert.equal(hidden.length, group.hidden);
          assert.ok(hidden.every(link => link.decision?.action === "rejected"));
        }
      }
    }),
    check("keeps evidence order, reports missing place and withholds source access", async source => {
      const id = await includedPassage(source);
      const ids = [missingPlace, id, withheld].filter((id): id is EvidenceId => id !== undefined);
      const passages = await source.evidence(ids);
      assert.deepEqual(passages.map(item => item.id), ids);
      if (missingPlace) assert.equal(passages.find(item => item.id === missingPlace)?.place, undefined);
      const item = passages.find(item => item.id === id);
      assert.equal(item?.precision, precision);
      assert.equal(item.excerpt, "included");
      assert.ok(item.citation);
      assert.deepEqual((await source.passage(id)).citation, item.citation);
      if (withheld) {
        const item = passages.find(item => item.id === withheld);
        assert.equal(item?.excerpt, "withheld");
        assert.equal(item.citation, undefined);
        await assert.rejects(source.passage(withheld), codeIs("refused"));
      }
      await assert.rejects(source.passage("absent-evidence"), codeIs("not-found"));
    }),
    check("cancels every data call", async source => {
      const id = await includedPassage(source);
      const calls = [
        (signal: AbortSignal) => source.open(signal),
        (signal: AbortSignal) => source.search({ text: "" }, undefined, signal),
        (signal: AbortSignal) => source.table({ type: hubType, columns: [] }, undefined, signal),
        (signal: AbortSignal) => source.read(hub, signal),
        (signal: AbortSignal) => source.neighbours({ id: hub, group: "absent-group" }, undefined, signal),
        (signal: AbortSignal) => source.evidence([id], signal),
        (signal: AbortSignal) => source.passage(id, signal),
      ];
      for (const call of calls) {
        const controller = new AbortController();
        const pending = call(controller.signal);
        controller.abort();
        await assert.rejects(pending, { name: "AbortError" });
        await assert.rejects(call(controller.signal), { name: "AbortError" });
      }
    }),
    check("returns stable errors and scopes cursors to questions and readers", async source => {
      const { next } = await source.search({ text: "" }, { size: 1 });
      assert.ok(next);
      await assert.rejects(source.search({ text: hubQuery }, { after: next }), codeIs("refused"));
      await assert.rejects(source.search({ text: "" }, { size: 0 }), codeIs("invalid"));
      await assert.rejects(source.read(unknownObject), codeIs("not-found"));
      await assert.rejects(source.neighbours({ id: hub, group: "absent-group" }), codeIs("not-found"));
      const anotherReader = fixture.source();
      try {
        await assert.rejects(anotherReader.search({ text: "" }, { after: next }), codeIs("refused"));
      } finally {
        anotherReader.close?.();
      }
    }),
    check("continues the old snapshot and refuses to mix versions", async source => {
      const before = await source.search({ text: "" }, { size: 1 });
      assert.ok(before.next);
      const newer = fixture.nextVersion();
      try {
        const oldPage = await source.search({ text: "" }, { after: before.next, version: before.version });
        assert.equal(oldPage.version, before.version);
        const { version } = await newer.open();
        assert.notEqual(version, before.version);
        await assert.rejects(newer.search({ text: "" }, { version: before.version }), codeIs("version-changed"));
        await assert.rejects(newer.search({ text: "" }, { after: before.next }), codeIs("refused"));
        assert.equal((await newer.read(hub)).version, version);
      } finally {
        newer.close?.();
      }
    }),
  ];
}
