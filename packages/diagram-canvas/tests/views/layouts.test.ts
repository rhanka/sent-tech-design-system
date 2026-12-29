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

it("draws a message on each sequence row, including a self-call", async () => {
  const graph: Graph = {
    cards: [{ id: "one", type: "participant", title: "One" }, { id: "two", type: "participant", title: "Two" }],
    links: [
      { id: "a", from: "one", to: "two", label: "Call", type: "sync" },
      { id: "b", from: "two", to: "two", label: "Retry", type: "sync" },
      { id: "c", from: "two", to: "one", label: "Return", type: "return" },
    ],
  };
  const plan = await planView(graph, { ...options, layout: "sequence" });
  expect(plan.facts.lifelines).toBe(true);
  expect(plan.facts.links.map(l => l.points.length)).toEqual([2,4,2]);
  expect(plan.facts.links[1]!.points[0]!.y).toBeGreaterThan(plan.facts.links[0]!.points[0]!.y);
});

it("keeps the timeline axis stable when the first row folds", async () => {
  const graph = example("timeline");
  const draw = (collapsed: string[]) => planView(graph, { ...options, layout: "timeline", collapsed });
  const ticks = (p: Awaited<ReturnType<typeof draw>>) => p.root.children?.filter(node => node.attrs["data-guide"] === "tick");
  expect(ticks(await draw(["release"]))).toEqual(ticks(await draw([])));
});

it("joins class implementations and draws a tree without arrowheads", async () => {
  const classes = await planView(example("class"), { ...options, layout: "class" });
  expect(classes.facts.links.some(edge => edge.joined)).toBe(true);
  const tree = await planView(example("tree"), { ...options, layout: "tree" });
  expect(tree.containers).toEqual([]);
  expect(tree.root.children?.some(n => n.attrs["data-head"])).toBe(false);
  expect(tree.facts.links.length).toBe(tree.facts.boxes.length - 1);
});

it("keeps the engine table in a domain and collapses the table separately", async () => {
  const draw = (collapsed: string[]) => planView(example("erd"), { ...options, layout: "erd", collapsed });
  const height = async (ids: string[]) => (await draw(ids)).facts.boxes.find(b => b.id === "t-client")?.rect.height;
  const closed = (await draw(["t-client"])).root.children?.find(n => n.attrs["data-card"] === "t-client");
  expect(JSON.stringify(closed)).toContain("data-erd-field-count");
  expect(JSON.stringify(closed)).not.toContain('"data-erd-field":');
  expect(await height(["accounts"])).toBeUndefined();
  expect(JSON.stringify((await draw([])).root)).toContain("data-erd-marker");
});

it("stacks only narrow Atlas steps in flow order and keeps an inline process foldable", async () => {
  const graph: Graph = {
    cards: [
      { id: "end", type: "task", title: "Send" },
      { id: "check", type: "subprocess", title: "Check" },
      { id: "start", type: "task", title: "Receive" },
      { id: "verify", type: "task", title: "Verify", parent: "check" },
      { id: "approve", type: "task", title: "Approve", parent: "check" },
    ],
    links: [
      { id: "a", type: "flow", from: "start", to: "check" },
      { id: "b", type: "flow", from: "check", to: "end" },
      { id: "c", type: "flow", from: "verify", to: "approve" },
    ],
  };
  const atlas = { ...options, layout: "workflow", notation: "atlas" } as const;
  for (const containerWidth of [390, 412]) for (const collapsed of [[], ["check"]]) {
    const { facts, containers } = await planView(graph, { ...atlas, containerWidth, collapsed });
    expect(containers).toEqual(["check"]);
    expect(facts.boxes.length).toBe(collapsed.length ? 3 : 5);
    expect(facts.links.length).toBe(collapsed.length ? 2 : 3);
    for (const link of facts.links) {
      expect(link.points).toHaveLength(2);
      expect(link.points[0]!.x).toBe(link.points[1]!.x);
      expect(link.points[0]!.y).toBeLessThan(link.points[1]!.y);
    }
    expect(facts.boxes.find(b => b.id === "check")).toMatchObject({ toggle: true, folded: !!collapsed.length });
  }
  for (const [scene, view, width] of [
    [graph, atlas, 600], [graph, { ...atlas, notation: "simple" }, 390], [example("workflow"), atlas, 390],
  ] as const) {
    const wide = await planView(scene, view);
    expect((await planView(scene, { ...view, containerWidth: width })).root).toEqual(wide.root);
  }
});

it("wraps long steps at the measured width without shrinking the lettering", async () => {
  const title = "Confirmer le rendez-vous de livraison avec le destinataire";
  const code = "ABC123".repeat(15);
  const graph: Graph = {
    cards: [
      { id: "a", type: "task", title: "Recevoir", subtitle: "Commande en ligne", marker: { kind: "number", value: "01" } },
      { id: "b", type: "task", title, subtitle: "Suivi du colis", detail: code },
    ],
    links: [{ id: "ab", type: "flow", from: "a", to: "b" }],
  };
  for (const containerWidth of [321, 358, 380]) {
    const plan = await planView(graph, { ...options, notation: "atlas", containerWidth });
    expect(plan.width).toBe(containerWidth);
    const [a, b] = plan.facts.boxes.map(box => box.rect);
    expect(a).toMatchObject({ width: containerWidth, height: 76 });
    expect(b!.height).toBeGreaterThan(a!.height);
    expect(b!.y - a!.y - a!.height).toBe(28);
    const lines = plan.root.children!.flatMap(n => n.children ?? []).filter(n => n.tag === "text");
    const titles = lines.filter(n => n.attrs["data-slot"] === "title");
    expect(titles.slice(1).map(n => n.content).join(" ")).toBe(title);
    expect(titles.length).toBeGreaterThan(2);
    const parts = lines.filter(n => n.attrs["data-slot"] === "detail");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map(n => n.content).join("")).toBe(code);
    for (const line of lines) expect(line.attrs["font-size"]).toBe(line.attrs["data-slot"] === "title" ? 16 : 13);
    expect(plan.root.children!.find(n => n.attrs["data-link"] === "ab")!.children![0]!.attrs["stroke-width"]).toBe(1.75);
  }
});

it("reserves a row above the centred title of a numbered wide Atlas step", async () => {
  const graph: Graph = { cards: [{
    id: "send", type: "task", title: "Remettre le colis au transporteur",
    subtitle: "Envoyer le numéro de suivi au client", marker: { kind: "number", value: "05" },
  }], links: [] };
  const plan = await planView(graph, { ...options, notation: "atlas", layout: "workflow", containerWidth: 1408 });
  const card = plan.root.children!.find(n => n.attrs["data-card"] === "send")!;
  const slot = (name: string) => card.children!.find(n => n.attrs["data-slot"] === name)!.attrs;
  const title = slot("title");
  expect(title["text-anchor"]).toBe("middle");
  expect(Number(title.y) - Number(title["font-size"])).toBeGreaterThan(Number(slot("marker").y) + 4);
});
