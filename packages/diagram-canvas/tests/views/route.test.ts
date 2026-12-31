import { expect, it } from "vitest";
import { DiagramViewHost } from "../../src/views/host.js";
import { planView, type Graph } from "../../src/views/index.js";

const options = { prefix: "route-", title: "Architecture", notation: "archimate" as const };
const scene: Graph = {
  cards: [
    { id: "group", type: "grouping", title: "Publications", authored: { x: 24, y: 24, width: 688, height: 300 } },
    { id: "a", type: "business-actor", title: "Library", parent: "group", authored: { x: 56, y: 132, width: 276, height: 154 } },
    { id: "b", type: "business-role", title: "Publisher", parent: "group", authored: { x: 404, y: 132, width: 276, height: 154 } },
  ],
  links: [{ id: "ab", from: "a", to: "b", type: "assignment" }],
};

it("routes through a short clear gap between aligned retained cards in the reader and export", async () => {
  const reader = new DiagramViewHost(() => {}).render({ ...options, scene }).plan!;
  const exported = await planView(scene, options);
  expect(reader.facts).toEqual(exported.facts);
  expect(reader.facts.links[0]?.points).toEqual([{ x: 324, y: 209 }, { x: 412, y: 209 }]);
});

it.each(["simple", "atlas", "archimate"] as const)("docks links to open frames in %s", async notation => {
  for (const explicit of [false, true]) {
    const cards: Graph["cards"] = [
      { id: "first", type: "grouping", title: "First frame", rank: 0, order: 0 },
      { id: "child", type: "node", title: "Inside", parent: "first", rank: 0, order: 0 },
      { id: "second", type: "grouping", title: "Second frame", rank: 1, order: 0 },
      { id: "other", type: "node", title: "Inside", parent: "second", rank: 1, order: 0 },
      { id: "card", type: "node", title: "Outside", rank: 2, order: 0 },
    ].map(card => explicit ? { ...card, pins: { cell: true } } : card);
    const links: Graph["links"] = [
      { id: "out", from: "first", to: "card", type: "association" },
      { id: "in", from: "card", to: "second", type: "association" },
      { id: "across", from: "first", to: "second", type: "association" },
      { id: "inside", from: "child", to: "first", type: "association" },
    ];
    const { facts } = await planView({ cards, links }, { ...options, notation });
    const frames = new Map(facts.boxes.filter(box => box.container).map(box => [box.id, box.rect]));
    expect([...frames.keys()]).toEqual(["first", "second"]);
    for (const link of links) {
      const route = facts.links.find(candidate => candidate.id === link.id);
      expect.soft(route?.points.length, `${explicit}/${link.id}`).toBeGreaterThanOrEqual(2);
      if (!route?.points.length) continue;
      for (const [id, p] of [[link.from, route.points[0]!], [link.to, route.points.at(-1)!]] as const) {
        const box = frames.get(id);
        if (!box) continue;
        const dx = Math.abs(p.x - box.x - box.width / 2), dy = Math.abs(p.y - box.y - box.height / 2);
        expect.soft(Math.max(dx - box.width / 2, dy - box.height / 2), `${explicit}/${link.id}/${id}`).toBeCloseTo(0, 4);
      }
    }
  }
});
