import { readFileSync } from "node:fs";
import { join } from "node:path";
import { entityRef, type Point } from "@sentropic/diagram-core";
import { expect, it } from "vitest";
import { bpmnEditorProject } from "../../src/editor/controller.js";
import { createBpmnProject, readBpmn } from "../../src/views/index.js";
import { writeBpmn } from "../../src/editor/index.js";
import { BPMN_FILE_SCALE } from "../../src/views/io/bpmn-coverage.js";
import { setup } from "./session-fixture.js";

const fixtures = process.env.BPMN_MIWG;
const paths = ["A.1.0.bpmn", "A.2.0.bpmn", "A.3.0.bpmn"];

it.skipIf(!fixtures).each(paths)("deletes a task from the model, saves and restores %s", async name => {
  const file = await readBpmn(readFileSync(join(fixtures!, name), "latin1").replace('encoding="ISO-8859-1"', 'encoding="UTF-8"'));
  const project = bpmnEditorProject(await createBpmnProject(file));
  const session = await setup(project).open();
  const before = session.snapshot().project;
  expect((await writeBpmn(before)).xml).toBe(file.xml);
  const view = Object.values(before.views)[0]!;
  const task = Object.values(view.entityOccurrences).find(item => before.document.entities[item.entity]?.type === "Task")!;
  const key = before.bpmnViews![view.viewId]!.placements.find(([, id]) => id === task.id)![0];
  const incident = Object.values(view.relationOccurrences).filter(edge => edge.endpoints.some(end => end.occurrence === task.id));
  expect(incident.length).toBeGreaterThan(0);
  expect(session.perform({ kind: "delete-model", id: task.id, acknowledgeWarnings: true })).toMatchObject({ status: "accepted" });
  const deleted = session.snapshot().project;
  expect(deleted.document.entities[task.entity]).toBeUndefined();
  expect(deleted.views[view.viewId]!.entityOccurrences[task.id]).toBeUndefined();
  for (const edge of incident) expect(deleted.document.relations[edge.relation]).toBeUndefined();
  const reopened = await readBpmn((await writeBpmn(deleted)).xml);
  expect(reopened.graph.cards.some(card => card.id === key)).toBe(false);
  expect(reopened.diagrams[0]!.occurrences.some(item => item.key === key)).toBe(false);
  expect(session.undo()).toMatchObject({ status: "accepted" });
  expect(session.snapshot().project).toEqual(before);
  expect((await writeBpmn(session.snapshot().project)).xml).toBe(file.xml);
});

it.each(["keep", "delete"] as const)("can %s the contents of a deleted subprocess", async contents => {
  const file = await readBpmn(readFileSync(join(import.meta.dirname, "../../../../tools/re-harness/fixtures/bpmn/subprocess-expanded.bpmn"), "utf8"));
  const project = bpmnEditorProject(await createBpmnProject(file));
  const session = await setup(project).open();
  const before = session.snapshot().project;
  expect((await writeBpmn(before)).xml).toBe(file.xml);
  const view = Object.values(before.views)[0]!;
  const drawing = before.bpmnViews![view.viewId]!;
  const group = drawing.graph.cards.find(card => card.type === "subprocess")!;
  const children = drawing.graph.cards.filter(card => card.parent === group.id);
  expect(children.length).toBeGreaterThan(0);
  const id = new Map(drawing.placements).get(group.id)!;
  expect(session.perform({ kind: "delete-model", id })).toMatchObject({ status: "refused" });
  expect(session.perform({ kind: "delete-model", id, contents, acknowledgeWarnings: true })).toMatchObject({ status: "accepted" });
  const reopened = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  expect(reopened.graph.cards.some(card => card.id === group.id)).toBe(false);
  for (const child of children) expect(reopened.graph.cards.some(card => card.id === child.id)).toBe(contents === "keep");
  expect(session.undo()).toMatchObject({ status: "accepted" });
  expect(session.snapshot().project).toEqual(before);
});

it("writes the route of an edge that had no authored waypoints", async () => {
  const file = await readBpmn('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="urn:example" ' +
    'xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:c="http://www.omg.org/spec/DD/20100524/DC">' +
    '<process id="p"><task id="a"/><task id="b"/><sequenceFlow id="f" sourceRef="a" targetRef="b"/></process>' +
    '<d:BPMNDiagram><d:BPMNPlane bpmnElement="p">' +
    '<d:BPMNShape bpmnElement="a"><c:Bounds x="0" y="0" width="80" height="50"/></d:BPMNShape>' +
    '<d:BPMNShape bpmnElement="b"><c:Bounds x="160" y="0" width="80" height="50"/></d:BPMNShape>' +
    '<d:BPMNEdge bpmnElement="f"/></d:BPMNPlane></d:BPMNDiagram></definitions>');
  const project = bpmnEditorProject(await createBpmnProject(file));
  const session = await setup(project).open();
  const view = Object.values(project.views)[0]!;
  const edge = Object.values(view.relationOccurrences)[0]!;
  const points = [{ x: 80, y: 25 }, { x: 120, y: 60 }, { x: 160, y: 25 }];
  expect(session.perform({ kind: "route", id: edge.id, points })).toMatchObject({ status: "accepted" });
  const saved = await writeBpmn(session.snapshot().project);
  expect((await readBpmn(saved.xml)).diagrams[0]!.occurrences.find(o => o.key === "f")?.waypoints).toEqual(points);
  const bounds = { x: 110, y: 20, width: 50, height: 24 };
  expect(session.perform({ kind: "move-label", id: edge.id, bounds })).toMatchObject({ status: "accepted" });
  const withLabel = await writeBpmn(session.snapshot().project);
  expect((await readBpmn(withLabel.xml)).diagrams[0]!.occurrences.find(o => o.key === "f"))
    .toMatchObject({ waypoints: points, label: bounds });
});

it("resizes an activity with its boundary event and both authored links", async () => {
  const xml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="urn:example"
    xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:c="http://www.omg.org/spec/DD/20100524/DC"
    xmlns:i="http://www.omg.org/spec/DD/20100524/DI">
    <process id="p"><task id="a" name="Review"/><task id="b"/>
      <boundaryEvent id="timeout" attachedToRef="a"><timerEventDefinition/></boundaryEvent>
      <sequenceFlow id="normal" sourceRef="a" targetRef="b"/>
      <sequenceFlow id="expired" sourceRef="timeout" targetRef="b"/></process>
    <d:BPMNDiagram><d:BPMNPlane bpmnElement="p">
      <d:BPMNShape bpmnElement="a"><c:Bounds x="0" y="0" width="100" height="60"/></d:BPMNShape>
      <d:BPMNShape bpmnElement="b"><c:Bounds x="220" y="0" width="100" height="60"/></d:BPMNShape>
      <d:BPMNShape bpmnElement="timeout"><c:Bounds x="38" y="48" width="24" height="24"/></d:BPMNShape>
      <d:BPMNEdge bpmnElement="normal"><i:waypoint x="100" y="30"/><i:waypoint x="220" y="30"/></d:BPMNEdge>
      <d:BPMNEdge bpmnElement="expired"><i:waypoint x="62" y="60"/><i:waypoint x="220" y="50"/></d:BPMNEdge>
    </d:BPMNPlane></d:BPMNDiagram></definitions>`;
  const project = bpmnEditorProject(await createBpmnProject(await readBpmn(xml)));
  const session = await setup(project).open();
  expect((await writeBpmn(session.snapshot().project)).xml).toBe(xml);
  const drawing = Object.values(project.bpmnViews!)[0]!;
  const id = new Map(drawing.placements).get("a")!;
  expect(session.perform({ kind: "resize", id, edge: "se", delta: { x: 40 * BPMN_FILE_SCALE, y: 20 * BPMN_FILE_SCALE },
    fixedRatio: false })).toMatchObject({ status: "accepted" });
  const reopened = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  const byKey = new Map(reopened.diagrams[0]!.occurrences.map(o => [o.key, o]));
  expect(byKey.get("a")?.bounds).toEqual({ x: 0, y: 0, width: 140, height: 80 });
  expect(byKey.get("timeout")?.bounds).toEqual({ x: 58, y: 68, width: 24, height: 24 });
  expect(byKey.get("normal")?.waypoints?.[0]).toEqual({ x: 140, y: 40 });
  expect(byKey.get("expired")?.waypoints?.[0]).toEqual({ x: 82, y: 80 });
  expect(session.undo()).toMatchObject({ status: "accepted" });
  expect((await writeBpmn(session.snapshot().project)).xml).toBe(xml);
});

it("refuses reconnecting a sequence flow onto a boundary event as target while allowing it as source", async () => {
  const xml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" targetNamespace="urn:example"
    xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:c="http://www.omg.org/spec/DD/20100524/DC"
    xmlns:i="http://www.omg.org/spec/DD/20100524/DI">
    <process id="p"><task id="a"/><task id="b"/>
      <boundaryEvent id="timeout" attachedToRef="a"><timerEventDefinition/></boundaryEvent>
      <sequenceFlow id="normal" sourceRef="a" targetRef="b"/></process>
    <d:BPMNDiagram><d:BPMNPlane bpmnElement="p">
      <d:BPMNShape bpmnElement="a"><c:Bounds x="0" y="0" width="100" height="60"/></d:BPMNShape>
      <d:BPMNShape bpmnElement="b"><c:Bounds x="220" y="0" width="100" height="60"/></d:BPMNShape>
      <d:BPMNShape bpmnElement="timeout"><c:Bounds x="38" y="48" width="24" height="24"/></d:BPMNShape>
      <d:BPMNEdge bpmnElement="normal"><i:waypoint x="100" y="30"/><i:waypoint x="220" y="30"/></d:BPMNEdge>
    </d:BPMNPlane></d:BPMNDiagram></definitions>`;
  const project = bpmnEditorProject(await createBpmnProject(await readBpmn(xml)));
  const session = await setup(project).open({ locale: "en" });
  const placements = new Map(Object.values(project.bpmnViews!)[0]!.placements);
  const normal = placements.get("normal")!, timeout = placements.get("timeout")!;
  expect(session.reconnectTargets(normal, "target").find(o => o.occurrence === timeout))
    .toMatchObject({ legal: false, reasons: [{ code: "bpmn-link-direction", message: expect.stringContaining("boundary event") }] });
  expect(session.perform({ kind: "reconnect", id: normal, role: "target", to: timeout }))
    .toMatchObject({ status: "refused", reason: { code: "bpmn-link-direction" } });
  expect(session.reconnectTargets(normal, "source").find(o => o.occurrence === timeout)?.legal).toBe(true);
});

it.skipIf(!fixtures).each(paths)("saves each edit on %s and verifies the changed fields on reopen", async name => {
  const file = await readBpmn(readFileSync(join(fixtures!, name), "latin1").replace("encoding=\"ISO-8859-1\"", "encoding=\"UTF-8\""));
  const input = await createBpmnProject(file);
  const project = bpmnEditorProject(input);
  const session = await setup(project).open({ locale: "en" });
  const opened = session.snapshot().project;
  expect((await writeBpmn(opened)).xml).toBe(file.xml);

  const viewId = Object.values(opened.views)[0]!.viewId;
  const view = opened.views[viewId]!;
  const edges = Object.values(view.relationOccurrences).filter(edge => edge.waypoints && edge.waypoints.length >= 2 &&
    opened.document.relations[edge.relation]?.type === "SequenceFlow");
  const edge = edges.find(item => session.reconnectTargets(item.id, "target")
    .some(o => o.legal && o.occurrence !== item.endpoints.find(e => e.role === "target")?.occurrence))!;
  expect(edge).toBeDefined();
  const [key] = opened.bpmnViews![viewId]!.placements.find(([, id]) => id === edge.id)!;
  const first = edge.waypoints![0]!, last = edge.waypoints!.at(-1)!;
  const bend = { x: (first.x + last.x) / 2 + 12, y: (first.y + last.y) / 2 - 16 };
  const route = async (points: readonly Point[]) => {
    const before = session.snapshot();
    expect(session.perform({ kind: "route", id: edge.id, points })).toMatchObject({ status: "accepted" });
    expect(session.snapshot().sequence).toBe(before.sequence + 1);
    const saved = await writeBpmn(session.snapshot().project);
    const reopened = await readBpmn(saved.xml);
    const item = reopened.diagrams[0]!.occurrences.find(o => o.key === key)!;
    expect(item.waypoints).toEqual(points);
    const withoutSelectedRoute = (source: typeof reopened) => {
      const match = source.diagrams[0]!.occurrences.find(o => o.key === key)!;
      const node = source.elements[match.element]!;
      const children = node.content.flatMap(i => typeof i === "number" && source.elements[i]!.name.endsWith(":waypoint") ?
        [source.elements[i]!] : []);
      let xml = source.xml;
      for (const child of children.reverse()) xml = xml.slice(0, child.start) + xml.slice(child.end);
      return xml;
    };
    expect(withoutSelectedRoute(reopened)).toEqual(withoutSelectedRoute(file));
  };
  await route([first, bend, ...edge.waypoints!.slice(1)]);
  await route([first, { ...bend, y: bend.y - 8 }, ...edge.waypoints!.slice(1)]);
  await route(edge.waypoints!);

  const bounds = { x: bend.x, y: bend.y, width: 60, height: 24 };
  expect(session.perform({ kind: "move-label", id: edge.id, bounds })).toMatchObject({ status: "accepted" });
  const labelSaved = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  expect(labelSaved.diagrams[0]!.occurrences.find(o => o.key === key)?.label).toEqual(bounds);
  expect(session.perform({ kind: "rename", id: edge.id, name: "Check\nrequest" })).toMatchObject({ status: "accepted" });
  const renamed = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  expect(renamed.graph.links.find(l => l.id === key)?.label).toBe("Check\nrequest");

  const before = session.snapshot();
  const source = edge.endpoints.find(e => e.role === "source")!.occurrence;
  expect(session.perform({ kind: "reconnect", id: edge.id, role: "target", to: source })).toMatchObject({ status: "refused" });
  expect(session.snapshot()).toEqual(before);
  const to = session.reconnectTargets(edge.id, "target")
    .find(o => o.legal && o.occurrence !== edge.endpoints.find(e => e.role === "target")?.occurrence)!.occurrence;
  const expectedTarget = view.entityOccurrences[to]!.entity;
  const geometry = view.entityOccurrences[to]!.geometry;
  expect(session.perform({ kind: "reconnect", id: edge.id, role: "target", to,
    point: { x: geometry.x, y: geometry.y + geometry.height / 2 } })).toMatchObject({ status: "accepted" });
  const reconnected = await createBpmnProject(await readBpmn((await writeBpmn(session.snapshot().project)).xml));
  expect(reconnected.document.relations[edge.relation]?.endpoints).toContainEqual({ role: "target", target: expectedTarget });

  const task = Object.values(view.entityOccurrences).find(p => opened.document.entities[p.entity]?.type === "Task")!;
  const taskKey = opened.bpmnViews![viewId]!.placements.find(([, id]) => id === task.id)![0];
  expect(session.perform({ kind: "move-label", id: task.id, bounds })).toMatchObject({ status: "accepted" });
  const renameBefore = await writeBpmn(session.snapshot().project);
  expect((await readBpmn(renameBefore.xml)).diagrams[0]!.occurrences.find(o => o.key === taskKey)?.label).toEqual(bounds);
  expect(session.perform({ kind: "rename", id: task.id, name: "Review\nrequest" })).toMatchObject({ status: "accepted" });
  const reopened = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  expect(reopened.diagrams[0]!.occurrences.find(o => o.key === taskKey)?.label).toEqual(bounds);
  expect((await createBpmnProject(reopened)).document.entities[entityRef(taskKey)]?.attributes.name)
    .toEqual({ kind: "text", value: "Review\nrequest" });
  expect(session.perform({ kind: "move", ids: [task.id], delta: { x: 10 * BPMN_FILE_SCALE, y: 0 } }))
    .toMatchObject({ status: "accepted" });
  const moved = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  const shape = moved.diagrams[0]!.occurrences.find(o => o.key === taskKey)!;
  expect(shape.label).toEqual({ ...bounds, x: bounds.x + 10 });
  expect(shape.bounds).toEqual({ ...task.geometry, x: task.geometry.x + 10 });
  expect(session.perform({ kind: "resize", id: task.id, edge: "se",
    delta: { x: 30 * BPMN_FILE_SCALE, y: 20 * BPMN_FILE_SCALE }, fixedRatio: false }))
    .toMatchObject({ status: "accepted" });
  const resized = await readBpmn((await writeBpmn(session.snapshot().project)).xml);
  const { bounds: resizedBounds } = resized.diagrams[0]!.occurrences.find(o => o.key === taskKey)!;
  expect(resizedBounds?.width).toBeGreaterThan(shape.bounds!.width);
  expect(resizedBounds?.height).toBeGreaterThan(shape.bounds!.height);
});
