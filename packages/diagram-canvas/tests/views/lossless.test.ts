import { expect, it } from "vitest";
import { planView, readBpmn, serializeView } from "../../src/views/index.js";
import { DiagramViewHost } from "../../src/views/host.js";

// R.DataObject, R.DataRoundTrip, F.bpmn.DataAssociation.sourceRef / targetRef
it("keeps the ordered data mapping even when the visible arrow uses proxies", async () => {
  const source = `<definitions><process id="p"><dataObject id="o"/>
    <dataObjectReference id="r" dataObjectRef="o"/><task id="t" name="First">
    <ioSpecification><dataInput id="in"/><dataOutput id="out"/></ioSpecification>
    <dataInputAssociation id="a"><sourceRef>o</sourceRef><sourceRef>r</sourceRef><targetRef>in</targetRef></dataInputAssociation>
    <dataOutputAssociation id="b"><sourceRef>out</sourceRef><targetRef>o</targetRef></dataOutputAssociation>
    </task></process></definitions>`;
  for (const xml of [source, source.replace("First", "Second")]) {
    const file = await readBpmn(xml);
    expect(file.dataAssociations).toMatchObject([
      { id: "a", owner: "t", sources: ["o", "r"], target: "in" },
      { id: "b", owner: "t", sources: ["out"], target: "o" },
    ]);
    expect(file.graph.links).toMatchObject([{ from: "r", to: "t" }, { from: "t", to: "r" }]);
  }
});

const shape = (id: string, x: number) => `<BPMNShape id="s${x}" bpmnElement="${id}">
  <Bounds x="${x}" y="10" width="90" height="60"/>
  <BPMNLabel><Bounds x="${x}" y="20" width="80" height="20"/></BPMNLabel></BPMNShape>`;
const plane = (id: string, body: string) => `<BPMNDiagram id="d${id}" name="Sheet ${id}">
  <BPMNPlane id="${id}" bpmnElement="p">${body}</BPMNPlane></BPMNDiagram>`;

// V.PlaneCollision
it("keeps the same semantic key independent across named planes", async () => {
  const xml = `<definitions><process id="p"><task id="a"/><task id="b"/></process>
    ${plane("one", shape("a", 10))}${plane("two", shape("a", 400) + shape("b", 600))}</definitions>`;
  const a = await readBpmn(xml), b = await readBpmn(xml, 1);
  expect(a.graph.cards.map(c => c.id)).toEqual(["a"]);
  expect(b.graph.cards.map(c => c.id)).toEqual(["a", "b"]);
  expect(a.diagrams).toEqual(b.diagrams);
  expect(a.diagrams.map(d => d.occurrences[0]?.bounds?.x)).toEqual([10, 400]);
  expect(a.positions.boxes.get("a")?.x).toBe(22);
  expect(b.positions.boxes.get("a")?.x).toBeCloseTo(880);
  expect(b.diagrams[0]?.occurrences[0]?.label?.x).toBe(10);
  await expect(readBpmn(xml, 2)).rejects.toThrow("Unknown BPMN diagram");
});

// I.Prefix, R.CallQName, R.Unresolved, V.ShortRoute and the L1b/L1e owner records
it("retains names, qualified references, expressions, timers and opaque XML with ownership and order", async () => {
  const xml = `<definitions xmlns:x="urn:x"><process id="p"><adHocSubProcess id="sub">
    <task id="a" name="[Component] Alpha" x:flag="1"><standardLoopCharacteristics/></task>
    <callActivity id="b" calledElement="x:other"/>
    <sequenceFlow id="f" sourceRef="a" targetRef="b"><conditionExpression>i &lt; 2</conditionExpression></sequenceFlow>
    <startEvent id="e"><timerEventDefinition><timeDuration>PT1M</timeDuration></timerEventDefinition></startEvent>
    <extensionElements><x:task id="a">A<![CDATA[<hi>]]><task id="hidden"/>B</x:task></extensionElements>
    <sequenceFlow id="bad" sourceRef="a" targetRef="none"/>
    </adHocSubProcess></process><BPMNEdge bpmnElement="f"><waypoint x="1" y="2"/></BPMNEdge></definitions>`;
  const file = await readBpmn(xml);
  expect(file.xml).toBe(xml);
  const find = (name: string) => file.elements.find(e => e.name === name)!;
  expect(find("process").attributes.id).toBe("p");
  expect(find("task").attributes["x:flag"]).toBe("1");
  expect(file.elements[find("task").parent!]?.name).toBe("adHocSubProcess");
  expect(file.elements[find("standardLoopCharacteristics").parent!]).toBe(find("task"));
  expect(find("callActivity").attributes.calledElement).toBe("x:other");
  expect(find("conditionExpression").content).toEqual(["i < 2"]);
  expect(find("timeDuration").content).toEqual(["PT1M"]);
  expect(find("x:task")).toMatchObject({ namespace: "urn:x", content: ["A", "<hi>", expect.any(Number), "B"] });
  expect(file.graph.cards.map(c => c.title)).toEqual(["", "[Component] Alpha", "", ""]);
  expect(file.graph.links.map(l => l.id)).toEqual(["f"]);
  expect(file.diagnostics).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "extension", name: "x:task" }),
    expect.objectContaining({ code: "short-route" }),
    expect.objectContaining({ code: "unresolved", id: "bad" }),
    expect.objectContaining({ code: "projection", id: "b" }),
  ]));
  expect(file.diagrams[0]?.occurrences[0]?.waypoints).toEqual([{ x: 1, y: 2 }]);
});

// R.Unbound, V.ExactBoxes, V.ExactRoutes, V.Label
it("honours authored label rectangles and a DI-only stroke ending on another route", async () => {
  const xml = `<definitions><process id="p"><startEvent id="a" name="Start"/><task id="b"/>
    <sequenceFlow id="f" sourceRef="a" targetRef="b" name="Go"/></process>
    ${plane("d", shape("a", 20) + shape("b", 200) + `
      <BPMNEdge id="route" bpmnElement="f"><waypoint x="110" y="40"/><waypoint x="200" y="40"/>
      <BPMNLabel><Bounds x="120" y="5" width="40" height="20"/></BPMNLabel></BPMNEdge>
      <BPMNEdge id="stroke" sourceElement="s20" targetElement="route">
      <waypoint x="110" y="20"/><waypoint x="150" y="20"/><waypoint x="150" y="40"/></BPMNEdge>`)}
    </definitions>`;
  const file = await readBpmn(xml);
  const plan = await planView(file, { title: "Strokes", prefix: "di-" });
  expect(plan.facts.texts[0]?.box).toEqual(file.positions.labels.get("a"));
  expect(plan.facts.links[0]?.label?.box).toEqual(file.positions.labels.get("f"));
  expect(plan.facts.links[1]?.points).toEqual(file.positions.routes.get("stroke"));
  expect(serializeView(plan)).toContain('data-link="stroke"');
  expect(file.graph.links.map(l => l.id)).toEqual(["f"]);
});

it("keeps an unplaced called process out of the collaboration and gives anonymous tasks local keys", async () => {
  const file = await readBpmn(`<definitions><process id="p"><task/><task/><task id="_anon_2"/></process>
    <process id="q"><task id="private"/></process>
    <collaboration id="c"><participant id="pool" processRef="p"/></collaboration>
    <BPMNDiagram><BPMNPlane bpmnElement="c">${shape("pool", 0)}</BPMNPlane></BPMNDiagram></definitions>`);
  expect(file.graph.cards).toHaveLength(4);
  expect(new Set(file.graph.cards.map(c => c.id)).size).toBe(4);
  expect(file.elements[2]?.attributes).toEqual({});
  expect(file.diagnostics).toContainEqual(expect.objectContaining({ id: "private", code: "preserved" }));
});

it("shares the plane chooser and resets local navigation when changing the scene", () => {
  const scene = `<definitions><process id="p"><task id="a"/><task id="b"/></process>
    ${plane("one", shape("a", 10))}${plane("two", shape("b", 400))}</definitions>`;
  const host = new DiagramViewHost(() => {});
  const surface = { clientWidth: 900, clientHeight: 600, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() {}, style: { setProperty() {} } };
  const show = (xml: string) => {
    const frame = host.render({ scene: xml, prefix: "test-", locale: "fr" });
    host.commit(frame, surface, () => {});
    return frame;
  };
  const first = show(scene);
  expect(first.chooser).toEqual({ label: "Diagramme", index: 0, names: ["1 · Sheet one", "2 · Sheet two"] });
  expect(first.notes?.text).toContain("process");
  host.chooseDiagram(1);
  const second = show(scene);
  expect(second.chooser?.index).toBe(1);
  expect(second.plan?.facts.boxes.map(b => b.id)).toEqual(["b"]);
  expect(show(scene).file).toBe(second.file);
  expect(show(scene.replace("one", "new")).chooser?.index).toBe(0);
});

it("never promotes XML extension markup to a card, event handler, call URL or SVG", async () => {
  const xml = `<definitions xmlns:v="urn:vendor"><process id="p">
    <extensionElements><v:task id="fake" name="Invisible"/><v:script>unsafe()</v:script></extensionElements>
    <callActivity id="a" calledElement="v:remote" name="&lt;img&gt;" v:onclick="unsafe()"/>
    </process></definitions>`;
  const file = await readBpmn(xml);
  expect(file.elements.some(e => e.attributes["v:onclick"] === "unsafe()")).toBe(true);
  const svg = serializeView(await planView(file, { title: "Safe", prefix: "safe-" }));
  expect(svg).toContain("&lt;img&gt;");
  expect(svg).not.toMatch(/<img|unsafe|onclick|v:remote|Invisible/);
  await expect(readBpmn('<!DOCTYPE definitions [<!ENTITY a "b">]><definitions>&a;</definitions>')).rejects.toThrow();
});
