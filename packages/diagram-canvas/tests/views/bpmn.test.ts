import { expect, it } from "vitest";
import { planView, readBpmn, serializeView, type Graph, type Shape } from "../../src/views/index.js";
import { bpmnFixtures, files, viewFixtures } from "../../src/views/fixtures/index.js";

const flat = (s: Shape): Shape[] => [s, ...(s.children ?? []).flatMap(flat)];
const base = { title: "Diagram", prefix: "a-", notation: "bpmn", layout: "workflow" } as const;
for (const fixture of bpmnFixtures) {
  it("Legend / " + fixture.id, async () => {
    const plan = await planView(fixture.graph, { ...base, ...fixture });
    expect(plan.facts.boxes).toHaveLength(fixture.graph.cards.length - (fixture.collapsed ? 1 : 0));
    expect(plan.facts.links).toHaveLength(fixture.graph.links.length);
    const svg = serializeView(plan), shapes = flat(plan.root);
    expect(svg).not.toMatch(/NaN|Infinity|<image|<foreignObject|undefined/);
    const match: Record<string, string> = {
      "task-gradient": "linearGradient", "call-activity": "externalFill", "event-rings": "eventFill", "gateway-marks": "gatewayFill",
      "data-page": "dataFill", "input-output": "externalFill", document: "docLink", "lane-column": "laneHeaderFill", "pool-strip": "poolFill",
      "notched-flow": "data-head", "red-data-link": "#b85450", "file-colours": "#132331", contrast: 'fill="#ffffff"', "outside-ink": "#223344",
      "instance-prefix": "url(#a-task-", "fold-marker": 'aria-expanded="false"', "attached-app": "appFill", "flow-name": 'data-label=',
      fontSize: 'font-size="33"', strokeWidth: 'stroke-width="4.4"', fill: "#88aacc", laneFill: "#88aacc", dataLinkArrow: "data-head",
      "open-call": 'data-call="payment"', "typed-tasks": "taskFill", "triggered-events": "eventFill", boundary: "eventFill", gateways: "gatewayFill",
      subprocess: "data-toggle", transaction: "data-toggle", "event-subprocess": 'stroke-dasharray="4 7"', group: 'stroke-dasharray="18 7 4 7"',
      store: "dataFill", annotation: "Révision annuelle", message: "stroke-dasharray", conditional: "data-head", default: "data-head",
    };
    if (match[fixture.id]) expect(svg).toContain(match[fixture.id]);
    if (fixture.id === "red-data-link") expect(svg).not.toContain("data-head");
    if (fixture.id === "open-call") expect(shapes.find(s => s.attrs["data-call"])?.attrs).toMatchObject({ role: "button", tabindex: 0 });
    if (fixture.id === "instance-prefix") expect(serializeView(await planView(fixture.graph, { ...base, prefix: "b-" }))).not.toContain("a-task-");
    if (fixture.id === "attached-app") expect(shapes.map(s => s.content).filter(Boolean).join(" ")).toContain("Suivi logistique régional");
    if (fixture.id === "boundary") {
      const [host, event] = ["a", "boundary"].map(id => plan.facts.boxes.find(b => b.id === id)!.rect);
      expect(event!.y + event!.height / 2).toBeCloseTo(host!.y + host!.height);
    }
  });
}

it("uses one shared lane edge, retains gaps for other notations, and separates pools", async () => {
  const graph = bpmnFixtures.find(f => f.id === "automatic-lanes")!.graph;
  for (const notation of ["bpmn", "atlas", "simple", "archimate"] as const) {
    for (const collapsed of [[], ["l1"], ["l2"], ["l1","l2"]]) {
      const plan = await planView(graph, { ...base, notation, collapsed });
      const a = plan.facts.boxes.find(b => b.id === "l1")!.rect;
      const b = plan.facts.boxes.find(b => b.id === "l2")!.rect;
      const gap = b.y - a.y - a.height;
      if (notation === "bpmn") {
        expect(gap).toBeCloseTo(0);
        const frames = flat(plan.root).filter(s => s.attrs["data-frame"]);
        expect(frames).toHaveLength(2);
        expect(frames[0]!.attrs.d).not.toContain(`M0 ${a.height}H`);
        expect(frames[1]!.attrs.d).toContain(`M0 0H`);
      } else expect(gap).toBeGreaterThan(0);
    }
  }
  const pools: Graph = { cards: ["first", "second"].map(id => ({ id, type: "pool", title: id })), links: [] };
  const { facts } = await planView(pools, base);
  expect(facts.boxes[1]!.rect.y - facts.boxes[0]!.rect.height).toBeCloseTo(104);
});

for (const [name, xml] of Object.entries(files)) {
  it("keeps DI on opening and restores it after Arrange / " + name, async () => {
    const file = await readBpmn(xml);
    const options = { title: name, prefix: "f-", locale: "fr" };
    const plan = await planView(file, options);
    for (const b of plan.facts.boxes) {
      if (b.hung) continue;
      expect(b.rect).toMatchObject(file.positions.boxes.get(b.id)!);
    }
    expect(plan.commands[0]).toMatchObject({ label: "Ranger", layout: "workflow" });
    const arranged = await planView(file, { ...options, layout: "workflow" });
    expect(arranged.commands[0]).toMatchObject({ layout: "file" });
    expect(serializeView(arranged)).not.toBe(serializeView(plan));
    expect(serializeView(await planView(file, options))).toBe(serializeView(plan));
  });
}
it("rejects invalid DI numbers and unsupported XML declarations", async () => {
  await expect(readBpmn('<definitions><BPMNShape bpmnElement="x"><Bounds x="NaN"/></BPMNShape></definitions>')).rejects.toThrow();
  await expect(readBpmn('<!DOCTYPE definitions><definitions/>')).rejects.toThrow();
});

it("localizes file commands and the call action and keeps token overrides per instance", async () => {
  const fixture = bpmnFixtures.find(f => f.id === "open-call")!;
  const fr = await planView(fixture.graph, { ...base, locale: "fr" });
  const en = await planView(fixture.graph, base);
  expect(serializeView(fr)).toContain('aria-label="Ouvrir Encaisser"');
  expect(serializeView(en)).toContain('aria-label="Open Encaisser"');
  const file = await readBpmn(files.commande);
  expect((await planView(file, { title: "Order", prefix: "a-" })).commands[0]?.label).toEqual("Arrange");
  expect(serializeView(en)).not.toContain("#88aacc");
});

it("reads qualified XML, named entities and file colours without a browser", async () => {
  const file = await readBpmn(`<b:definitions xmlns:b="urn:bpmn" xmlns:bioc="urn:colors">
    <b:process id="p"><b:task id="a" name="A &amp; B"/></b:process>
    <BPMNShape bpmnElement="a" bioc:fill="#132331" bioc:stroke="#123456">
      <Bounds x="10" y="20" width="120" height="80"/>
    </BPMNShape>
  </b:definitions>`);
  const plan = await planView(file, { title: "Test", prefix: "a-", bpmn: { fill: "#555555" } });
  expect(plan.facts.boxes[0]?.rect).toMatchObject({ x: 22, y: 44 });
  expect(serializeView(plan)).toContain("A &amp; B");
  expect(serializeView(plan)).toContain("#132331");
  expect(serializeView(plan)).toContain("#123456");
});

it("can arrange a process with no DI without offering unavailable file positions", async () => {
  const file = await readBpmn('<definitions><process id="p"><task id="one" name="First"/></process></definitions>');
  const plan = await planView(file, { title: "Test", prefix: "one-" });
  expect(plan.facts.boxes.map(b => b.id)).toEqual(["one"]);
  expect(plan.commands).toEqual([]);
});

it("keeps workflow labels clear of shared edges, including links between folded rows", async () => {
  const graph = viewFixtures.find(f => f.id === "workflow")!.graph;
  const lanes = graph.cards.filter(c => c.type === "lane").map(c => c.id);
  for (const collapsed of [[], ...lanes.map(id => [id]), lanes]) {
    const plan = await planView(graph, { ...base, collapsed, label: 22 });
    for (const link of plan.facts.links) {
      if (!link.label) continue;
      const p = link.label.box;
      for (const { rect: r, container, id } of plan.facts.boxes) {
        const outside = p.x > r.x + r.width || p.x + p.width < r.x || p.y > r.y + r.height || p.y + p.height < r.y;
        const inside = p.x > r.x && p.x + p.width < r.x + r.width && p.y > r.y && p.y + p.height < r.y + r.height;
        expect(outside || (container && inside), link.id + " / " + id).toBe(true);
      }
    }
  }
});
