import { expect, it } from "vitest";
import { ranksOf } from "../../src/views/layouts/tools.js";
import { planView, readBpmn, serializeView, ViewLimitError, type Graph } from "../../src/views/index.js";

const opts = { title: "Import", prefix: "test-" };
const xml = (body: string) => `<definitions>${body}</definitions>`;
const card = (id: string, parent?: string) => ({ id, parent, type: "task", title: id });
const edge = { id: "edge", type: "flow", from: "a", to: "b" };

it("refuses oversized UTF-8, XML structures, and excessively large DI by name", async () => {
  const bytesOverLimit = 8 * 1024 * 1024 + 1;
  const cases = {
    // Each é occupies two UTF-8 bytes, and the definitions wrapper is ASCII.
    bytes: "é".repeat((bytesOverLimit - xml("").length) / 2),
    // The definitions wrapper counts as the 12,001st element.
    elements: "<x/>".repeat(12000),
    xmlDepth: "<subProcess>".repeat(64) + "</subProcess>".repeat(64),
    attributesPerElement: "<x " + Array.from({ length: 65 }, (_, i) => `a${i}=""`).join(" ") + "/>",
    coordinate: '<BPMNShape bpmnElement="a"><Bounds x="1e12" y="0" width="1" height="1"/></BPMNShape>',
  };
  for (const [limit, body] of Object.entries(cases)) {
    const error = await readBpmn(xml(body)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ViewLimitError);
    expect(error).toMatchObject({ name: "ViewLimitError", limit });
  }
});

it("accepts a 2 MiB file with 12,000 elements and a collaboration above the former limits", async () => {
  const tasks = Array.from({ length: 11999 }, (_, i) => `<task id="t${i}"/>`);
  const file = await readBpmn(xml(tasks.join("")).padEnd(2097152));
  expect(file.graph.cards).toHaveLength(11999);
  const links = Array.from({ length: 1600 }, (_, i) => `<sequenceFlow id="l${i}" sourceRef="t${i}" targetRef="t${i + 1}"/>`);
  const large = await readBpmn(xml(tasks.slice(0, 1601).join("") + links.join("") + "<waypoint/>".repeat(5000)));
  expect(large.graph.cards).toHaveLength(1601);
  expect(large.graph.links).toHaveLength(1600);
});

it("orders a flat chain at the element budget without recursive visits", async () => {
  const body = Array.from({ length: 6000 }, (_, i) =>
    `<task id="t${i}"/>` + (i ? `<sequenceFlow id="l${i}" sourceRef="t${i-1}" targetRef="t${i}"/>` : "")).join("");
  const { graph } = await readBpmn(xml(body));
  expect(ranksOf(graph.cards, graph.links).get("t5999")).toEqual(5999);
});

it("wraps the whole long annotation", async () => {
  const note = "Check the delivery details. ".repeat(200).trim();
  const file = await readBpmn(xml(`<textAnnotation id="note"><text>${note}</text></textAnnotation>`));
  const plan = await planView(file, opts);
  const lines = [...serializeView(plan).matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(match => match[1]);
  expect(lines.length).toBeGreaterThan(100);
  expect(lines.join(" ")).toBe(note);
  expect(plan.facts.boxes[0]!.rect.height).toBeGreaterThan(28 * lines.length);
});

it("does not apply reader budgets to host graphs", async () => {
  const cards = Array.from({ length: 700 }, (_, i) => card(String(i)));
  const chain = Array.from({ length: 70 }, (_, i) => card(String(i), i ? String(i - 1) : undefined));
  const links = Array.from({ length: 1200 }, (_, i) => ({ ...edge, id: String(i), from: "1", to: "2" }));
  expect((await planView({ cards, links: [] }, opts)).facts.boxes).toHaveLength(700);
  for (const ordered of [chain, [...chain].reverse()]) {
    const plan = await planView({ cards: ordered, links }, { ...opts, collapsed: ["0"] });
    expect(plan.facts.boxes.map(b => b.id)).toEqual(["0"]);
  }
});

it("reports invalid plans before drawing", async () => {
  const plan = (cards: Graph["cards"], links: Graph["links"] = []) => planView({ cards, links }, opts);
  await expect(plan([card("a"), card("a")])).rejects.toThrow("Duplicate diagram id");
  await expect(plan([], [edge, edge])).rejects.toThrow("Duplicate diagram id");
  await expect(plan([card("a", "b"), card("b", "a")])).rejects.toThrow("Cyclic diagram containment");
  await expect(planView({ cards: [], links: [] }, { ...opts, layout: "file" })).rejects.toThrow("File positions required");
  await expect(planView({ cards: [], links: [] }, { ...opts, layout: "workflow", notation: "bpmn", bpmn: { fontSize: 0 } })).rejects.toThrow("Invalid BPMN fontSize");
});

it("rejects unknown entities and non-XML literals, CDATA and numeric references", async () => {
  for (const value of ["&#0;", "&#xD800;", "&#x110000;", "&#65535;", "&#1;", "\0", "\udfff", "\ufffe", "<![CDATA[\u000b]]>"]) {
    await expect(readBpmn(xml(`<text>${value}</text>`))).rejects.toThrow("Invalid XML character");
  }
  await expect(readBpmn(xml('<task id="a" name="&missing;"/>'))).rejects.toThrow("Invalid XML entity");
  const file = await readBpmn(xml('<task id="a" name="&lt;B&gt; &amp; &#x1f600;"/>'));
  const svg = serializeView(await planView(file, opts));
  expect(svg).toContain("&lt;B&gt; &amp; 😀");
  expect(svg).not.toContain("<B>");
});

const partial = `<process id="p"><task id="a"/><task id="b"/><task id="c"/>
  <sequenceFlow id="ab" sourceRef="a" targetRef="b"/><sequenceFlow id="bc" sourceRef="b" targetRef="c"/></process>
  <BPMNShape bpmnElement="a"><Bounds x="10" y="20" width="120" height="80"/></BPMNShape>
  <BPMNShape bpmnElement="b"/><BPMNShape><Bounds/></BPMNShape><BPMNEdge><waypoint/></BPMNEdge>
  <BPMNEdge bpmnElement="ab"><waypoint x="0" y="0"/><waypoint x="1" y="1"/></BPMNEdge>`;

it("keeps tasks without Bounds or shapes and routes their flows in both layouts", async () => {
  const file = await readBpmn(xml(partial));
  expect([...file.positions.boxes.keys()]).toEqual(["a"]);
  expect([...file.positions.routes.keys()]).toEqual(["ab"]);
  for (const layout of ["file", "workflow"] as const) {
    const plan = await planView(file, { ...opts, layout });
    const boxes = plan.facts.boxes.map(b => b.rect);
    if (layout === "file") expect(boxes[0]).toEqual(file.positions.boxes.get("a"));
    expect(plan.facts.boxes.map(b => b.id)).toEqual(["a", "b", "c"]);
    expect(plan.facts.links.map(l => l.id)).toEqual(["ab", "bc"]);
    expect(plan.facts.links[0]!.points).not.toEqual(file.positions.routes.get("ab"));
    for (const [i, b] of boxes.entries()) {
      expect(b.width).toBeGreaterThan(0);
      if (i) expect(b.x).toBeGreaterThan(boxes[i - 1]!.x + boxes[i - 1]!.width);
    }
  }
});

it("arranges children inside a lane even when the lane itself lacks DI", async () => {
  for (const shape of ["", '<BPMNShape bpmnElement="l"><Bounds x="0" y="0" width="500" height="140"/></BPMNShape>']) {
    const lane = '<laneSet><lane id="l"><flowNodeRef>a</flowNodeRef><flowNodeRef>b</flowNodeRef><flowNodeRef>c</flowNodeRef></lane></laneSet>';
    const file = await readBpmn(xml(partial.replace("<task", lane + "<task") + shape));
    const { facts } = await planView(file, opts);
    expect(facts.boxes.map(b => b.id)).toEqual(["l", "a", "b", "c"]);
    expect(facts.links).toHaveLength(2);
    const [frame, ...steps] = facts.boxes.map(b => b.rect);
    for (const b of steps) expect(b.x + b.width).toBeLessThan(frame!.x + frame!.width);
  }
});

it("allows literal file RGB only, including labels and flows, and keeps calls as local ids", async () => {
  const file = await readBpmn(xml(`<callActivity id="a" calledElement="https://example.org"/><task id="b"/>
    <sequenceFlow id="ab" sourceRef="a" targetRef="b"/>
    <BPMNShape bpmnElement="a" bioc:fill="url(#other)" bioc:stroke="#A0f"><BPMNLabel c:color="var(--other)"/></BPMNShape>
    <BPMNShape bpmnElement="b" c:background-color="#123456" c:border-color="none"/>
    <BPMNEdge bpmnElement="ab" bioc:stroke="url(https://example.org)"/>`));
  expect(file.graph.cards[0]!.pins?.colour).toEqual({ stroke: "#AA00ff" });
  expect(file.graph.cards[1]!.pins?.colour).toEqual({ fill: "#123456" });
  expect(file.graph.links[0]?.colour).toBeUndefined();
  const svg = serializeView(await planView(file, opts));
  expect(svg).toContain('data-call="a"');
  expect(svg).not.toMatch(/other|example\.org/);
  await expect(readBpmn(xml('<callActivity id="https://example.org"/>'))).rejects.toThrow("Invalid BPMN call id");
  const local = await readBpmn(xml('<callActivity id="a" calledElement="étape_1"/>'));
  expect(serializeView(await planView(local, opts))).toContain('data-call="étape_1"');
});

it("reflows just the missing lane while preserving sibling and unrelated pool DI", async () => {
  const shape = (id: string, x: number, y: number, width = 120, height = 80) =>
    `<BPMNShape bpmnElement="${id}"><Bounds x="${x}" y="${y}" width="${width}" height="${height}"/></BPMNShape>`;
  const pair = (id: string, y: number) => `<task id="${id}1"/><task id="${id}2"/>
    <sequenceFlow id="${id}" sourceRef="${id}1" targetRef="${id}2"/>
    ${shape(id+"1", 100, y)}${shape(id+"2", 400, y)}
    <BPMNEdge bpmnElement="${id}"><waypoint x="220" y="${y+40}"/><waypoint x="400" y="${y+40}"/></BPMNEdge>`;
  const file = await readBpmn(xml(`<participant id="p" processRef="one"/><participant id="q" processRef="two"/>
    <process id="one"><laneSet><lane id="placed"><flowNodeRef>a1</flowNodeRef><flowNodeRef>a2</flowNodeRef></lane>
    <lane id="lost"><flowNodeRef>b1</flowNodeRef><flowNodeRef>b2</flowNodeRef></lane></laneSet>
    ${pair("a", 50)}${pair("b", 250)}</process><process id="two">${pair("c", 650)}</process>
    ${shape("p", 0, 0, 600, 500)}${shape("placed", 30, 0, 570, 200)}${shape("q", 0, 600, 600, 200)}`));
  const { facts } = await planView(file, opts);
  const boxes = new Map(facts.boxes.map(b => [b.id, b.rect]));
  for (const id of ["p", "placed", "q", "a1", "a2", "c1", "c2"])
    expect(boxes.get(id), id).toEqual(file.positions.boxes.get(id));
  for (const id of ["a", "c"])
    expect(facts.links.find(l => l.id === id)?.points).toEqual(file.positions.routes.get(id));
  const lane = boxes.get("lost")!;
  expect(lane.y).toBeGreaterThanOrEqual(boxes.get("placed")!.height);
  expect(lane.y + lane.height).toBeLessThanOrEqual(boxes.get("p")!.height);
  for (const id of ["b1", "b2"]) {
    const box = boxes.get(id)!;
    expect(box.x).toBeGreaterThan(lane.x);
    expect(box.x + box.width).toBeLessThan(lane.x + lane.width);
  }
  expect(facts.links).toHaveLength(3);
});
