import { expect, it } from "vitest";
import { planView, readBpmn, serializeView, type Card, type Graph, type LayoutId, type Rect } from "../../src/views/index.js";
import { viewLabels } from "../../src/views/labels.js";
import { seated } from "../../src/views/layouts/grid.js";
import { simple } from "../../src/views/notations/simple.js";
import { planScene } from "../../src/views/scene.js";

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
    code: "card-size-ignored", severity: "warning", cards: ["frame", "detail"],
    message: "Dimensions de carte ignorées pour frame, detail.",
  }]);
  expect(scene.cards[0]?.authored).toEqual(frame);
});

const frame = { id: "frame", type: "grouping", title: "Frame", container: true, rank: 2, order: 3 };
const attachment = { id: "part", type: "component", title: "Attached component", attach: "frame" };

it.each([false, true])("keeps the seat of a frame with no grid children (phone %s)", phone => {
  for (const cards of [[frame], [frame, { ...attachment, parent: frame.id }]]) {
    expect(seated({ cards, links: [] }, {}, phone).cards[0]).toEqual(frame);
  }
});

it("rejects a child that claims both layout containment and attachment", async () => {
  await expect(planView({ cards: [frame, { ...attachment, parent: frame.id }], links: [] },
    { ...options, layout: "architecture", containerWidth: 390 })).rejects.toThrow("Ambiguous diagram containment");
});

const layouts = ["architecture", "workflow", "sequence", "class", "tree", "timeline", "erd", "dataflow", "lifecycle"] as const satisfies readonly LayoutId[];
it.each(layouts.flatMap(layout => [390, 600].flatMap(width => [false, true].map(cells => [layout, width, cells] as const))))(
  "%s draws frames without layout children at %i px (cells %s)", async (layout, containerWidth, cells) => {
    const host = { ...frame, start: 30, ...(cells && { pins: { cell: true } }) };
    for (const notation of ["simple", "atlas", "archimate"] as const) {
      for (const cards of [[host], [host, attachment]]) {
        const plan = await planView({ cards, links: [] },
          { ...options, notation, layout, containerWidth });
        expect(plan.facts.boxes).toMatchObject([{ id: "frame", container: false, toggle: false }]);
        const { rect } = plan.facts.boxes[0]!;
        expect(Object.values(rect).every(Number.isFinite)).toBe(true);
        expect(rect.width).toBeGreaterThan(0);
        expect(rect.height).toBeGreaterThan(0);
        expect(serializeView(plan)).toContain('data-card="frame"');
      }
    }
  });

it.each([390, 600])("draws BPMN frames without layout children at %i px", async containerWidth => {
  for (const attached of [false, true]) {
    const file = await readBpmn(`<definitions><process id="p"><group id="frame" name="Frame"/>
      ${attached ? '<textAnnotation id="part"><text>[Component] Part</text></textAnnotation><association id="a" sourceRef="frame" targetRef="part"/>' : ""}
      </process><BPMNDiagram><BPMNPlane bpmnElement="p">
      <BPMNShape bpmnElement="frame"><Bounds x="10" y="20" width="180" height="90"/></BPMNShape>
      ${attached ? '<BPMNShape bpmnElement="part"><Bounds x="25" y="40" width="60" height="20"/></BPMNShape>' : ""}
      </BPMNPlane></BPMNDiagram></definitions>`);
    if (attached) expect(file.graph.cards).toContainEqual(expect.objectContaining({ id: "part", attach: "frame" }));
    for (const layout of ["file", "workflow"] as const) {
      const plan = await planView(file, { ...options, notation: "bpmn", layout, containerWidth });
      const host = plan.facts.boxes.find(box => box.id === "frame");
      expect(host?.rect.width).toBeGreaterThan(0);
      expect(host?.rect.height).toBeGreaterThan(0);
      if (layout === "file") expect(host?.rect).toEqual(file.positions.boxes.get("frame"));
      if (attached) expect(plan.facts.boxes).toContainEqual(expect.objectContaining({ id: "part", hung: "frame" }));
      expect(plan.diagnostics).toBeUndefined();
    }
  }
});

it("keeps scene sizing metadata when a stored size is ignored", () => {
  const adapter = { ...simple, sizeScene: (cards: readonly Card[]) => new Map(cards.map(card => [card.id,
    { ...card, title: "Scene title", footer: "Scene footer", pins: { ...card.pins, sceneSized: true } }])) };
  const plan = planScene({ cards: [{ id: "card", type: "node", title: "Original title", pins: { size: { width: 1, height: 1 } } }], links: [] }, {
    ...options, adapter, labels: viewLabels("en"), layout: { place: input => {
      expect(input.graph.cards[0]).toMatchObject({ title: "Scene title", footer: "Scene footer", pins: { sceneSized: true } });
      expect(input.graph.cards[0]?.pins?.size).toBeUndefined();
      return { boxes: new Map([["card", { x: 0, y: 0, ...input.size("card") }]]), guides: [] };
    } },
  });
  expect(serializeView(plan)).toContain("Scene title");
  expect(plan.facts.boxes[0]!.rect.width).toBeGreaterThan(1);
});

it("warns only when a drawn card's stored size differs from its final rectangle", () => {
  const size = { width: 320, height: 180 };
  const plan = planScene({ cards: [
    { id: "same-authored", type: "node", title: "Same", authored: { x: 10, y: 20, ...size } },
    { id: "same-pin", type: "node", title: "Same", pins: { size } },
    { id: "position", type: "node", title: "Position", authored: { x: 10, y: 20, width: 0, height: 0 } },
    { id: "omitted", type: "node", title: "Omitted", pins: { size: { width: 1, height: 1 } } },
    { id: "changed", type: "node", title: "Changed", pins: { size: { width: size.width, height: 1 } } },
    { id: "both", type: "node", title: "Both", authored: { x: 10, y: 20, ...size }, pins: { size: { width: 1, height: 1 } } },
  ], links: [] }, {
    ...options, adapter: simple, labels: viewLabels("en"), layout: { place: ({ graph }) => ({
      boxes: new Map(graph.cards.filter(card => card.id !== "omitted").map((card, i) => [card.id, { x: i * 400, y: 0, ...size }])), guides: [],
    }) },
  });
  expect(plan.diagnostics).toEqual([{ code: "card-size-ignored", severity: "warning", cards: ["changed", "both"],
    message: "Ignored card dimensions for changed, both." }]);
});

it("checks pinned sizes against the final phone dimensions", async () => {
  const view = { ...options, notation: "simple", layout: "architecture", containerWidth: 390 } as const;
  const cards = [{ id: "same", type: "node", title: "Short" }, { id: "changed", type: "node", title: "Short" }];
  const baseline = await planView({ cards, links: [] }, view);
  const { width, height } = baseline.facts.boxes[0]!.rect;
  const next = await planView({ cards: [
    { ...cards[0]!, pins: { size: { width, height } } },
    { ...cards[1]!, pins: { size: { width, height: height + 1 } } },
  ], links: [] }, view);
  expect(next.facts.boxes).toEqual(baseline.facts.boxes);
  expect(next.diagnostics?.[0]?.cards).toEqual(["changed"]);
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
