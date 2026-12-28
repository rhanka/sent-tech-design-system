import { expect, it } from "vitest";
import { planView, readBpmn, serializeView, viewLimits, ViewLimitError, type Graph } from "../../src/views/index.js";

const opts = { title: "Import", prefix: "test-" };
const xml = (body: string) => `<definitions>${body}</definitions>`;
const card = (id: string, parent?: string) => ({ id, parent, type: "task", title: id });
const edge = { id: "edge", type: "flow", from: "a", to: "b" };

it("refuses oversized UTF-8, XML structures, and excessively large DI by name", async () => {
  const cases = {
    bytes: "é".repeat(viewLimits.bytes / 2),
    elements: "<x/>".repeat(viewLimits.elements),
    xmlDepth: "<subProcess>".repeat(viewLimits.xmlDepth) + "</subProcess>".repeat(viewLimits.xmlDepth),
    attributesPerElement: "<x " + Array.from({ length: viewLimits.attributesPerElement + 1 }, (_, i) => `a${i}=""`).join(" ") + "/>",
    waypoints: "<di:waypoint/>".repeat(viewLimits.waypoints + 1),
    cards: Array.from({ length: viewLimits.cards + 1 }, (_, i) => `<task id="t${i}"/>`).join(""),
    coordinate: '<BPMNShape bpmnElement="a"><Bounds x="1e12" y="0" width="1" height="1"/></BPMNShape>',
    labelLength: `<task id="a" name="${"x".repeat(viewLimits.labelLength + 1)}"/>`,
  };
  for (const [limit, body] of Object.entries(cases)) {
    const error = await readBpmn(xml(body)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ViewLimitError);
    expect(error).toMatchObject({ name: "ViewLimitError", limit });
  }
});

it("bounds raw graph walks and reports invalid plans before drawing", async () => {
  const plan = (cards: Graph["cards"], links: Graph["links"] = []) => planView({ cards, links }, opts);
  const chain = Array.from({ length: viewLimits.containment + 1 }, (_, i) => card(String(i), i ? String(i - 1) : undefined));
  for (const cards of [chain, [...chain].reverse()]) await expect(plan(cards)).rejects.toMatchObject({ limit: "containment" });
  await expect(plan(Array.from({ length: 20000 }, (_, i) => card(String(i))))).rejects.toMatchObject({ limit: "cards" });
  await expect(plan([], Array(viewLimits.links + 1).fill(edge))).rejects.toMatchObject({ limit: "links" });
  await expect(plan([card("a"), card("a")])).rejects.toThrow("Duplicate diagram id");
  await expect(plan([], [edge, edge])).rejects.toThrow("Duplicate diagram id");
  await expect(plan([card("a", "b"), card("b", "a")])).rejects.toThrow("Cyclic diagram containment");
  await expect(planView({ cards: [], links: [] }, { ...opts, layout: "file" })).rejects.toThrow("File positions required");
  await expect(planView({ cards: [], links: [] }, { ...opts, notation: "bpmn", bpmn: { fontSize: 0 } })).rejects.toThrow("Invalid BPMN fontSize");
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
