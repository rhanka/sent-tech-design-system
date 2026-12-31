import { readFileSync } from "node:fs";
import { defaultProfileRegistry, validateDocument, type SemanticDocument } from "@sentropic/diagram-core";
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

// V.Unbound, V.PlaneCollision, V.ShortRoute
it("shows repeated drawings and unsupported geometry without blocking the file", async () => {
  const xml = `<definitions><process id="p"><task id="a" name="Review"/></process>
    ${plane("one", shape("a", 10) + shape("a", 140) + `
      <BPMNEdge bpmnElement="missing"><waypoint x="30" y="40"/><waypoint x="70" y="40"/></BPMNEdge>
      <BPMNEdge id="short" bpmnElement="absent"/>`)}
  </definitions>`;
  const file = await readBpmn(xml);
  expect(file.graph.cards.filter(card => card.title === "Review")).toHaveLength(2);
  expect(file.diagrams[0]?.occurrences.filter(item => item.semantic === "a")).toHaveLength(2);
  const svg = serializeView(await planView(file, { title: "Review", prefix: "locked-", locale: "fr" }));
  expect(svg).toContain('data-link="missing" data-locked="true"');
  expect(svg).toContain('data-card="absent"');
  expect(svg).toContain("Géométrie BPMN incomplète");
  const frame = new DiagramViewHost(() => {}).render({ scene: xml, prefix: "locked-", locale: "fr" });
  const placeholder = frame.plan?.root.children?.find(node => node.attrs["data-card"] === "absent");
  expect(placeholder?.attrs["aria-label"]).toContain("Géométrie BPMN incomplète");
});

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
  const anchor = file.positions.labels.get("f")!, painted = plan.facts.links[0]!.label!.box;
  expect(anchor.width).toBeCloseTo(40 * 2.2);
  expect(painted.width).toBeLessThan(anchor.width);
  expect(painted.x + painted.width / 2).toBeCloseTo(anchor.x + anchor.width / 2);
  expect(painted.y + painted.height / 2).toBeCloseTo(anchor.y + anchor.height / 2);
  const label = plan.root.children!.find(n => n.attrs["data-label"] === "f")!;
  expect(label.attrs["paint-order"]).toBe("stroke fill");
  expect(label.children!.map(n => n.tag)).toEqual(["text"]);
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
  let captured = false;
  const surface = { clientWidth: 358, clientHeight: 600, scrollLeft: 0, scrollTop: 0,
    setPointerCapture() { captured = true; }, hasPointerCapture: () => captured,
    releasePointerCapture() { captured = false; }, style: { setProperty() {} } };
  const show = (xml: string) => {
    const frame = host.render({ scene: xml, prefix: "test-", locale: "fr" });
    host.commit(frame, surface, () => {});
    return frame;
  };
  const first = show(scene);
  expect(first.chooser).toEqual({ label: "Diagramme", index: 0, names: ["1 · Sheet one", "2 · Sheet two"] });
  expect(first.notes?.text).toContain("Données conservées hors du dessin · process (p)");
  const pointer = { clientX: 80, clientY: 0, pointerId: 3 };
  host.down(surface, { ...pointer, button: 0, pointerType: "mouse" });
  host.move(surface, { ...pointer, clientX: 40, buttons: 1 });
  expect(captured).toBe(true);
  host.chooseDiagram(1);
  const second = show(scene);
  expect(captured).toBe(false);
  host.move(surface, { ...pointer, clientX: 20, buttons: 1 });
  expect(surface.scrollLeft).toBe(0);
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

it("clears a task icon and a flow caption without moving either task or the route on a phone", async () => {
  const name = "Get signature on contract and notify responsible department";
  const file = await readBpmn(`<definitions><process id="p"><userTask id="a" name="${name}"/><task id="b"/>
    <sequenceFlow id="f" name="Yes" sourceRef="a" targetRef="b"/></process>
    ${plane("d", shape("a", 0) + shape("b", 180) + `
      <BPMNEdge bpmnElement="f"><waypoint x="90" y="40"/><waypoint x="180" y="40"/>
      <BPMNLabel><Bounds x="35" y="15" width="100" height="12"/></BPMNLabel></BPMNEdge>`)}
    </definitions>`);
  const options = { title: "Steps", prefix: "di-" };
  const plan = await planView(file, { ...options, containerWidth: 358 });
  expect(plan.root).toEqual((await planView(file, options)).root);
  for (const b of plan.facts.boxes) expect(b.rect).toEqual(file.positions.boxes.get(b.id));
  const link = plan.facts.links[0]!;
  expect(link.points).toEqual(file.positions.routes.get("f"));
  expect(link.label!.box.x).toBeCloseTo(90 * 2.2);
  expect(file.positions.labels.get("f")!.x).toBeCloseTo(35 * 2.2);
  const task = plan.root.children!.find(n => n.attrs["data-card"] === "a")!;
  const lines = task.children!.filter(n => n.attrs["data-slot"] === "title");
  expect(lines.map(n => n.content).join(" ")).toBe(name);
  expect(Number(lines[0]!.attrs.y) - Number(lines[0]!.attrs["font-size"])).toBeGreaterThan(46);
  expect(Number(lines.at(-1)!.attrs.y)).toBeLessThan(60 * 2.2);
});

// F.bpmndi.BPMNShape.isHorizontal, F.bpmndi.BPMNShape.isExpanded, V.Label
it("reads the four XML boolean spellings and distinguishes absent drawing facts", async () => {
  const xml = `<definitions><process id="p">
    <subProcess id="a"/><subProcess id="b"/><subProcess id="c"/>
    </process>${plane("one",
      shape("a", 10).replace("<BPMNShape ", '<BPMNShape isHorizontal="true" isExpanded="1" ') +
      shape("b", 140).replace("<BPMNShape ", '<BPMNShape isHorizontal="false" isExpanded="0" ') +
      shape("c", 270),
    )}</definitions>`;
  const file = await readBpmn(xml);
  const [a, b, c] = file.diagrams[0]!.occurrences;
  expect(a).toMatchObject({ orientation: "horizontal", expanded: true, label: { x: 10, y: 20, width: 80, height: 20 } });
  expect(b).toMatchObject({ orientation: "vertical", expanded: false });
  expect(c).not.toHaveProperty("orientation");
  expect(c).not.toHaveProperty("expanded");
});

it("reopens a saved BPMN skeleton with the same drawing", async () => {
  const bytes = readFileSync(new URL("../../../diagram-core/fixtures/valid/bpmn-skeleton-document.json", import.meta.url), "utf8");
  const { document }: { document: SemanticDocument } = JSON.parse(bytes);
  expect(validateDocument(document, { registry: defaultProfileRegistry })).toEqual([]);
  const options = { title: "Workflow", prefix: "saved-" };
  const original = await planView({ document }, options);
  const reopened = await planView({ document: JSON.parse(JSON.stringify(document)) }, options);
  expect(reopened.facts.links).toHaveLength(3);
  expect(serializeView(reopened)).toBe(serializeView(original));
});
