import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { m3ProfileRegistry, serialiseState, shippedExecutorBindings, validateState } from "@sentropic/diagram-core";
import { expect, it } from "vitest";
import {
  createBpmnProject, detachBpmnSource, planView, readBpmn, saveBpmnSource, serializeView, sourceForBpmnView,
  type BpmnProject,
} from "../../src/views/index.js";

const shape = (id: string, x: number, flags = "") =>
  `<BPMNShape bpmnElement="${id}" ${flags}><Bounds x="${x}" y="20" width="90" height="60"/>
   <BPMNLabel><Bounds x="${x}" y="80" width="40" height="15"/></BPMNLabel></BPMNShape>`;
const edge = (id: string) => `<BPMNEdge bpmnElement="${id}"><waypoint x="30.5" y="40"/>
  <waypoint x="70" y="40"/><BPMNLabel><Bounds x="45" y="45" width="20" height="10"/></BPMNLabel></BPMNEdge>`;
const xml = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n<!-- kept verbatim -->
<definitions xmlns:v="urn:example"><process id="p">
  <laneSet><lane id="lane"><flowNodeRef>sub</flowNodeRef></lane></laneSet>
  <dataObjectReference id="data"/>
  <subProcess id="sub"><exclusiveGateway id="g" default="f"/><task id="t">
    <ioSpecification><dataInput id="in"/></ioSpecification>
    <dataInputAssociation id="a"><sourceRef>data</sourceRef><targetRef>in</targetRef></dataInputAssociation>
  </task><sequenceFlow id="f" sourceRef="g" targetRef="t" name="Review">
    <conditionExpression><![CDATA[count < 2]]></conditionExpression>
  </sequenceFlow></subProcess>
  <boundaryEvent id="e" attachedToRef="sub"/><v:box id="extra" name="Extra"/>
</process>
<BPMNDiagram id="first"><BPMNPlane bpmnElement="p">${shape("sub", 20.5, 'isHorizontal="0" isExpanded="1"')}
  ${shape("g", 30)}${shape("t", 70)}${shape("data", 130)}${shape("extra", 240)}${edge("f")}${edge("a")}
</BPMNPlane></BPMNDiagram>
<BPMNDiagram id="second"><BPMNPlane bpmnElement="p">${shape("sub", 120.5, 'isExpanded="false"')}</BPMNPlane></BPMNDiagram>
</definitions>`;
const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings };
const viewOptions = { title: "Review", prefix: "saved-", containerWidth: 358 };
const reopen = (project: BpmnProject): BpmnProject => JSON.parse(serialiseState(project));

// F.bpmn.FlowElementsContainer.flowElements, F.bpmn.Lane.flowNodeRef, F.bpmn.Activity.default,
// R.DataRoundTrip, V.PlaneCollision, V.ExactBoxes, V.ExactRoutes, V.Label
it("imports one validated view per diagram with independent drawing facts in file units", async () => {
  const project = reopen(await createBpmnProject(await readBpmn(xml)));
  expect(project.document.profileRefs).toEqual(["bpmn@3"]);
  expect(validateState(project, options)).toEqual([]);
  const views = Object.values(project.views);
  expect(views).toHaveLength(2);
  const subprocesses = views.map(view => Object.values(view.entityOccurrences).find(item => item.entity === "entity:sub"));
  expect(subprocesses).toMatchObject([
    { geometry: { x: 20.5, y: 20 }, orientation: "vertical", expanded: true, labelBounds: { x: 20.5, y: 80 } },
    { geometry: { x: 120.5, y: 20 }, expanded: false },
  ]);
  expect(Object.values(views[0]!.relationOccurrences).find(item => item.relation === "relation:f"))
    .toMatchObject({ waypoints: [{ x: 30.5, y: 40 }, { x: 70, y: 40 }], labelBounds: { x: 45, y: 45 } });
  expect(Object.values(views[0]!.relationOccurrences).find(item => item.relation === "relation:a"))
    .toMatchObject({ waypoints: expect.any(Array) });
  const relations = Object.values(project.document.relations);
  for (const [type, ...targets] of [
    ["Content", "entity:p", "entity:sub"], ["Content", "entity:sub", "relation:f"],
    ["LaneMember", "entity:lane", "entity:sub"], ["BorderAttachment", "entity:e", "entity:sub"],
    ["DefaultFlow", "entity:g", "relation:f"], ["DataInputAssociation", "entity:t", "entity:data", "entity:in"],
  ]) {
    expect(relations.some(relation => relation.type === type &&
      JSON.stringify(relation.endpoints.map(end => end.target)) === JSON.stringify(targets))).toBe(true);
  }
  const flow = project.document.relations["relation:f"]!;
  const condition = flow.attributes.conditionExpression;
  expect(condition?.kind).toBe("reference");
  expect(condition?.kind === "reference" && project.document.entities[condition.value]).toMatchObject({
    type: "FormalExpression", attributes: { body: { kind: "text", value: "count < 2" } },
  });
  const drawing = sourceForBpmnView(project, views[0]!.viewId);
  expect(drawing.graph.cards.find(card => card.id === "extra")).toMatchObject({ lockReason: expect.any(String) });
  const svg = serializeView(await planView(drawing, viewOptions));
  expect(svg).toContain('data-card="extra"');
  expect(svg).toContain('data-locked="true"');
});

// R.DataRoundTrip, I.Prefix
it("stores one checksummed attachment and accepts a host-provided copy after reopening", async () => {
  const embedded = await createBpmnProject(await readBpmn(xml));
  expect(embedded.document.extensions).toHaveLength(1);
  expect(embedded.document.extensions[0]).toMatchObject({ source: xml, contentHash: expect.any(String) });
  const { project, source } = detachBpmnSource(embedded);
  expect(source).toBe(xml);
  const saved = reopen(project);
  expect(saved.document.extensions[0]).not.toHaveProperty("source");
  expect(JSON.stringify(saved)).not.toContain("kept verbatim");
  expect(saveBpmnSource(saved, { source })).toBe(xml);
  expect(() => saveBpmnSource(saved)).toThrow(/attachment is missing/i);
  expect(() => saveBpmnSource(saved, { source: xml + " ", locale: "en" })).toThrow(/checksum/i);
  expect(() => saveBpmnSource(saved, { source: xml + " ", locale: "fr-CA" })).toThrow(/somme de contrôle/i);
});

it("returns the original bytes from the untouched reopened project", async () => {
  const saved = reopen(await createBpmnProject(await readBpmn(xml)));
  expect(Buffer.from(saveBpmnSource(saved), "utf8")).toEqual(Buffer.from(xml, "utf8"));
  const changed = { ...saved, document: { ...saved.document, revision: 1 } };
  expect(() => saveBpmnSource(changed)).toThrow(/untouched projects/i);
});

it("draws with saved occurrence positions while the original text is external", async () => {
  const file = await readBpmn(xml);
  const { project } = detachBpmnSource(await createBpmnProject(file));
  const saved = reopen(project);
  const [view, other] = Object.values(saved.views);
  if (!view || !other) throw new Error("Expected two independent views");
  const before = serializeView(await planView(sourceForBpmnView(saved, view.viewId), viewOptions));
  expect(before).toBe(serializeView(await planView(file, viewOptions)));
  const occurrence = Object.values(view.entityOccurrences).find(item => item.entity === "entity:t")!;
  const shifted: BpmnProject = { ...saved, views: { ...saved.views, [view.viewId]: {
    ...view, entityOccurrences: { ...view.entityOccurrences, [occurrence.id]: {
      ...occurrence, geometry: { ...occurrence.geometry, x: 95.5, width: 100.5 },
    } },
  } } };
  expect(sourceForBpmnView(shifted, view.viewId).positions.boxes.get("t")?.x).toBe(95.5 * 2.2);
  expect(sourceForBpmnView(shifted, view.viewId).graph.cards.find(card => card.id === "t")?.pins?.fileSize)
    .toEqual({ width: 100.5 * 2.2, height: 60 * 2.2 });
  expect(() => saveBpmnSource(shifted, { source: xml })).toThrow(/untouched projects/i);
  expect(sourceForBpmnView(shifted, other.viewId)).toEqual(sourceForBpmnView(saved, other.viewId));
});

it("resolves local QName endpoints and retains imported QName attributes", async () => {
  const file = await readBpmn(`<definitions targetNamespace="urn:local" xmlns:local="urn:local"
    xmlns:remote="urn:remote"><import namespace="urn:remote" location="remote.bpmn"/>
    <process id="p"><callActivity id="a" calledElement="remote:Review"/><task id="b"/>
    <sequenceFlow id="f" sourceRef="local:a" targetRef="local:b"/></process></definitions>`);
  const project = await createBpmnProject(file);
  expect(project.document.relations["relation:f"]?.endpoints).toEqual([
    { role: "source", target: "entity:a" }, { role: "target", target: "entity:b" },
  ]);
  expect(project.document.entities["entity:a"]?.attributes.calledElement).toEqual({ kind: "text", value: "remote:Review" });
  expect(validateState(project, options)).toEqual([]);
});

// BPMN Model Interchange Working Group, BPMN MIWG Test Suite, CC BY 3.0 Unported.
// https://github.com/bpmn-miwg/bpmn-miwg-test-suite/tree/4d7d9ffd33387613bf865d791c84c0c67ced03a3/Reference
// https://creativecommons.org/licenses/by/3.0/
const kit = process.env.BPMN_CONFORMITY_DIR;
it.skipIf(!kit)("matches every readable MIWG and measurement-kit diagram after an external-attachment round trip", async () => {
  const directories = ["miwg/reference", "synthetic"];
  for (const directory of directories) {
    const folder = join(kit!, directory);
    const files = readdirSync(folder).filter(name => name.endsWith(".bpmn")).sort();
    if (directory.startsWith("miwg")) expect(files).toHaveLength(22);
    let compared = 0;
    const refused: string[] = [];
    for (const filename of files) {
      const source = readFileSync(join(folder, filename), "utf8");
      const original = await readBpmn(source).catch((error: unknown) => {
        if (directory === "synthetic" && filename === "case.badMetric.bpmn" && error instanceof Error &&
          error.message === "Invalid DI x") { refused.push(filename); return undefined; }
        throw error;
      });
      if (!original) continue;
      const project = reopen(detachBpmnSource(await createBpmnProject(original)).project);
      expect(saveBpmnSource(project, { source }), filename).toBe(source);
      const views = Object.values(project.views);
      expect(views.length, filename).toBe(original.diagrams.length);
      if (filename === "C.4.0.bpmn") expect(views).toHaveLength(4);
      if (directory.startsWith("miwg")) expect(validateState(project, options), filename).toEqual([]);
      for (const [index, view] of views.entries()) {
        const file = index === 0 ? original : await readBpmn(source, index);
        const expected = serializeView(await planView(file, viewOptions));
        expect(serializeView(await planView(sourceForBpmnView(project, view.viewId), viewOptions)), filename).toBe(expected);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(directory.startsWith("miwg") ? 27 : files.length - refused.length);
    console.info(`${directory}: ${files.length} files, ${compared} drawings, reader refusals: ${refused.join(", ") || "none"}`);
  }
}, 500_000);


it.each([
  ["http://www.omg.org/spec/BPMN/20100524/MODEL", "FormalExpression"],
  ["urn:example", "Expression"],
])("resolves an unprefixed xsi:type against the in-scope default namespace (%s)", async (namespace, expected) => {
  const project = await createBpmnProject(await readBpmn(`<b:definitions
    xmlns:b="http://www.omg.org/spec/BPMN/20100524/MODEL"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="${namespace}">
      <b:expression id="e" xsi:type="tFormalExpression">Ready</b:expression>
    </b:definitions>`));
  expect(project.document.entities["entity:e"]?.type).toBe(expected);
});

it("rejects a zero-revision semantic edit through the untouched export", async () => {
  const project = await createBpmnProject(await readBpmn(xml));
  const task = project.document.entities["entity:t"]!;
  const changed = { ...project, document: { ...project.document, entities: {
    ...project.document.entities, [task.id]: { ...task, attributes: { name: { kind: "text" as const, value: "Review" } } },
  } } };
  expect(() => saveBpmnSource(changed)).toThrow(/untouched projects/i);
});

it("reconstructs the authored fold of an editable subprocess", async () => {
  const project = await createBpmnProject(await readBpmn(xml));
  const view = Object.values(project.views)[0]!;
  const sub = Object.values(view.entityOccurrences).find(item => item.entity === "entity:sub")!;
  const closed = { ...project, views: { ...project.views, [view.viewId]: {
    ...view, entityOccurrences: { ...view.entityOccurrences, [sub.id]: { ...sub, expanded: false } },
  } } };
  const drawing = sourceForBpmnView(closed, view.viewId);
  expect(drawing.closed).toContain("sub");
  expect(drawing.graph.cards.find(card => card.id === "sub")?.container).toBe(true);
  expect(sourceForBpmnView(project, view.viewId).closed).not.toContain("sub");
});

it("keeps an imported BPMN file loadable when it contains a cross-container flow or mismatched default", async () => {
  const project = await createBpmnProject(await readBpmn(`<definitions>
    <process id="p"><exclusiveGateway id="g" default="inner"/><task id="a"/>
      <subProcess id="sub"><task id="b"/><task id="c"/><sequenceFlow id="inner" sourceRef="b" targetRef="c"/></subProcess>
      <sequenceFlow id="cross" sourceRef="a" targetRef="b"/>
    </process></definitions>`));
  expect(validateState(project, options)).toEqual([]);
  expect(project.document.relations["relation:cross"]).toBeUndefined();
  expect(Object.values(project.document.relations).some(relation => relation.type === "DefaultFlow")).toBe(false);
  expect(project.document.relations["relation:inner"]).toBeDefined();
});
