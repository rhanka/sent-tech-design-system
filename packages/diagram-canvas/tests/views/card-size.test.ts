import { expect, it } from "vitest";
import { planView, type Graph, type Rect } from "../../src/views/index.js";

const options = { title: "Card sizes", prefix: "sizes-" };
const centre = ({ x, y, width, height }: Rect) => [x + width / 2, y + height / 2];

it.each(["simple", "atlas", "archimate"] as const)("measures %s cards and preserves their authored centres", async notation => {
  const frame = { x: 100, y: 100, width: 540, height: 380 };
  const child = { x: 120, y: 250, width: 12, height: 8 };
  const wide = { x: 800, y: 90, width: 700, height: 500 };
  const cards: Graph["cards"] = [
    { id: "frame", type: "grouping", title: "Frame", authored: frame },
    { id: "child", type: "node", title: "Leaf", parent: "frame", authored: child },
    { id: "detail", type: "node", title: "Leaf", authored: wide, subtitle: "More text for the card. ".repeat(30) },
  ];
  const scene: Graph = { cards, links: [] };
  const expanded = await planView(scene, { ...options, notation, locale: "en" });
  const boxes = new Map(expanded.facts.boxes.map(box => [box.id, box.rect]));
  expect(centre(boxes.get("child")!)).toEqual(centre(child));
  expect(centre(boxes.get("detail")!)).toEqual(centre(wide));
  expect(boxes.get("child")!.width / boxes.get("child")!.height).toBeCloseTo(16 / 9);
  expect(boxes.get("detail")!.width).toBe(boxes.get("child")!.width);
  expect(boxes.get("detail")!.height).toBeGreaterThan(boxes.get("child")!.height);
  expect(boxes.get("frame")!.x).toBeLessThanOrEqual(boxes.get("child")!.x);
  expect(boxes.get("frame")!.x + boxes.get("frame")!.width).toBeGreaterThanOrEqual(frame.x + frame.width);
  expect(expanded.diagnostics).toEqual([{
    code: "card-size-ignored", severity: "warning", cards: ["child", "detail"],
    message: "Ignored card dimensions for child, detail.",
  }]);
  const folded = await planView(scene, { ...options, notation, collapsed: ["frame"], locale: "fr-CA" });
  const closed = folded.facts.boxes.find(box => box.id === "frame")!.rect;
  expect(centre(closed)).toEqual(centre(frame));
  expect(closed.width / closed.height).toBeCloseTo(16 / 9);
  expect(folded.diagnostics).toEqual([{
    code: "card-size-ignored", severity: "warning", cards: ["frame", "child", "detail"],
    message: "Dimensions de carte ignorées pour frame, child, detail.",
  }]);
  expect(scene.cards[0]?.authored).toEqual(frame);
});

it("keeps the original footprint of a retained frame that already encloses its card", async () => {
  const frame = { x: 50, y: 80, width: 1000, height: 700 };
  const { facts } = await planView({ cards: [
    { id: "frame", title: "Frame", type: "grouping", authored: frame },
    { id: "card", parent: "frame", title: "Card", type: "node",
      authored: { x: 480, y: 400, width: 5, height: 5 } },
  ], links: [] }, { ...options, notation: "simple", containerWidth: 600 });
  expect(facts.boxes.find(box => box.id === "frame")?.rect).toEqual(frame);
});

it("keeps explicit dimensions on Simple rows and bands", async () => {
  const size = { width: 430, height: 280 };
  const { facts, diagnostics } = await planView({ cards: [
    { id: "row", title: "Rows", type: "class", rows: [{ name: "Member" }], pins: { size } },
    { id: "band", title: "Band", type: "lane", pins: { size, band: true } },
  ], links: [] }, { ...options, notation: "simple" });
  expect(facts.boxes.map(box => box.rect)).toEqual([expect.objectContaining(size), expect.objectContaining(size)]);
  expect(diagnostics).toBeUndefined();
});

it.each(["architecture", "workflow"] as const)("keeps the authored centre with a computed neighbour in %s", async layout => {
  const authored = { x: 600, y: 300, width: 90, height: 90 };
  const { facts } = await planView({ cards: [
    { id: "pinned", type: "task", title: "Placed task", authored },
    { id: "computed", type: "task", title: "Computed task" },
  ], links: [{ id: "link", from: "computed", to: "pinned", type: "flow" }] },
  { ...options, notation: "simple", layout });
  expect(facts.boxes.map(box => box.id)).toEqual(["pinned", "computed"]);
  expect(centre(facts.boxes[0]!.rect)).toEqual(centre(authored));
  expect(facts.links).toHaveLength(1);
});
