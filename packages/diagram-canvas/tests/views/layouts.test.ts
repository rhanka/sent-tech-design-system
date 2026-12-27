import { expect, it } from "vitest";
import { planView, type Graph, type LayoutId } from "../../src/views/index.js";
import { viewFixtures } from "../../src/views/fixtures/index.js";

const options = { prefix: "sample-", title: "A", notation: "simple" } as const;
const example = (layout: LayoutId) => viewFixtures.find(f => f.layout === layout)!.graph;

it("gives lanes a left column and stages a top header, keeping all steps inside", async () => {
  for (const layout of ["workflow", "dataflow"] as const) {
    const graph = example(layout);
    const plan = await planView(graph, { ...options, layout });
    const { boxes } = plan.facts;
    expect(boxes.length).toBe(graph.cards.length);
    for (const container of boxes.filter(b => b.container)) {
      expect(container.headerSide).toBe(layout === "workflow" ? "left" : "top");
      const a = container.rect;
      for (const { rect: b } of boxes.filter(n => n.parents.includes(container.id))) {
        expect(b.x).toBeGreaterThanOrEqual(a.x + (layout === "workflow" ? 220 : 0));
        expect(b.y).toBeGreaterThan(a.y);
        expect(b.x + b.width).toBeLessThan(a.x + a.width);
        expect(b.y + b.height).toBeLessThan(a.y + a.height);
      }
    }
  }
});

it("keeps a nested subprocess foldable through the fold of its parent", async () => {
  const graph = viewFixtures.find(f => f.id === "order")!.graph;
  const draw = (collapsed: string[]) => planView(graph, { ...options, layout: "workflow", collapsed });
  expect((await draw(["stock", "prepare"])).facts.boxes.find(b => b.id === "prepare")).toBeUndefined();
  expect((await draw(["prepare"])).facts.boxes.find(b => b.id === "prepare")).toMatchObject({ folded: true, toggle: true });
});

it("places a lifecycle exception below the main path, with separate outbound and return tracks", async () => {
  const graph: Graph = {
    cards: ["first","middle","last","retry"].map((id,i) => ({ id, type: "state", title: id, rank: i === 3 ? 1 : i, order: i === 3 ? 1 : 0 })),
    links: [["first","middle"],["middle","last"],["middle","retry"],["retry","middle"]].map(([from,to],i) =>
      ({ id: String(i), from: from!, to: to!, type: "flow", label: "Transition" })),
  };
  const { facts } = await planView(graph, { ...options, layout: "lifecycle" });
  const box = (id: string) => facts.boxes.find(b => b.id === id)!.rect;
  expect(box("retry").y).toBeGreaterThan(box("middle").y + box("middle").height);
  expect(facts.links).toHaveLength(4);
  expect(facts.links[2]!.points).not.toEqual([...facts.links[3]!.points].reverse());
});
