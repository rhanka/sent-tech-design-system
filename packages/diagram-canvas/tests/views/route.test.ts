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
  expect(reader.facts.links[0]?.points).toEqual([{ x: 332, y: 209 }, { x: 404, y: 209 }]);
});
