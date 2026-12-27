import { describe, expect, it } from "vitest";
import { createDocument, documentRef, entityRef, text, type SemanticDocument } from "@sentropic/diagram-core";
import { processStageFixture6 } from "../../test-support/processStageFixtures.js";
import { planView, serializeView, type Graph, type Shape } from "../../src/views/index.js";
import { fixtureNotations, viewFixtures } from "../../src/views/fixtures/index.js";

const options = { title: "Test", prefix: "one-" };
const flat = (s: Shape): Shape[] => [s, ...(s.children ?? []).flatMap(flat)];

describe("host conformance", () => {
  for (const fixture of viewFixtures) for (const notation of fixtureNotations) {
    it(`${fixture.id} / ${notation} · serializable, complete and reversible`, async () => {
      const draw = (collapsed: string[]) => planView(fixture.graph, {
        ...options, layout: fixture.layout, notation, label: fixture.label, locale: "fr", collapsed,
      });
      const open = await draw([]);
      const svg = serializeView(open);
      expect(serializeView(JSON.parse(JSON.stringify(open)))).toBe(svg);
      expect(svg).not.toMatch(/NaN|Infinity|undefined|<foreignObject/);
      const nodes = flat(open.root);
      expect(nodes.filter(n => n.attrs["data-card"])).toHaveLength(open.facts.boxes.length);
      expect(nodes.filter(n => n.attrs["data-toggle"])).toHaveLength(open.containers.length);
      for (const id of open.containers) {
        const folded = await draw([id]);
        expect(folded.facts.boxes.find(b => b.id === id)).toMatchObject({ folded: true, toggle: true });
        expect(folded.facts.boxes.some(b => b.parents.includes(id))).toBe(false);
        expect(serializeView(folded)).not.toBe(svg);
      }
      expect(serializeView(await draw([]))).toBe(svg);
    });
  }
});

it("lets each view choose the notation of the same process", async () => {
  const document = processStageFixture6(), before = JSON.stringify(document);
  const simple = await planView({ document }, options);
  expect(simple.containers).toHaveLength(5);
  expect(serializeView(simple)).toContain('rx="14"');
  expect(serializeView(await planView({ document }, { ...options, notation: "atlas" }))).not.toContain('rx="14"');
  expect(JSON.stringify(document)).toBe(before);
});

it.each([["sequence@1", "participant"], ["state@1", "state"]] as const)("measures %s titles as simple boxes", async (profile, type) => {
  const id = entityRef("one");
  const document = {
    ...createDocument({ documentId: documentRef("one"), profileRefs: [] }), profileRefs: [profile],
    entities: { [id]: { id, type, profile, attributes: { name: text("Alice & Bob") } } },
  } as unknown as SemanticDocument;
  const result = await planView({ document }, { ...options, notation: "simple" });
  expect(result.facts.boxes[0]?.rect).toMatchObject({ width: 288, height: 162 });
  expect(serializeView(result)).toContain("Alice &amp; Bob");
});

it("uses the existing localized fold labels, merges redirected links and never folds a leaf", async () => {
  const graph: Graph = { cards: [
    { id: "p", title: "A", type: "zone" }, { id: "a", parent: "p", title: "<B>", type: "task" },
    { id: "b", parent: "p", title: "C", type: "task" }, { id: "c", title: "D", type: "task" },
  ], links: ["a","b"].map(from => ({ id: from, from, to: "c", type: "flow" })) };
  const draw = (locale: string) => planView(graph, { ...options, notation: "simple", collapsed: ["p","c"], locale });
  expect(serializeView(await draw("fr-CA"))).toContain("Déplier A");
  const english = await draw("en");
  expect(serializeView(english)).toContain("Expand A");
  expect(english.containers).toEqual(["p"]);
  expect(english.facts.links).toHaveLength(1);
  expect(english.facts.links[0]?.label?.text).toBe("2 links");
});
