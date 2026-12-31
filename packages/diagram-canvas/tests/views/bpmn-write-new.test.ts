import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BPMN3_PROFILE_ID, entityRef, occurrenceRef, relationRef } from "@sentropic/diagram-core";
import { afterAll, expect, it } from "vitest";
import { newBpmnProject, writeBpmn } from "../../src/editor/index.js";
import { createBpmnProject, planView, readBpmn, type BpmnProject, type Rect, type Vec } from "../../src/views/index.js";
import { BPMN_FILE_SCALE } from "../../src/views/io/bpmn-coverage.js";

const xmlns = '<m:definitions xmlns:m="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
  'xmlns:draw="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:box="http://www.omg.org/spec/DD/20100524/DC" ' +
  'xmlns:route="http://www.omg.org/spec/DD/20100524/DI" targetNamespace="urn:example">';
const end = "</m:definitions>";
const options = { title: "Workflow", prefix: "test-" };
const save = (project: BpmnProject) => writeBpmn(project, { missingPositions: "on-change" });
const savePositions = (project: BpmnProject) => writeBpmn(project, { missingPositions: "always" });
const imported = async (xml: string) => createBpmnProject(await readBpmn(xml));
const viewOf = (project: BpmnProject) => Object.values(project.views)[0]!;
const name = (value: string) => ({ kind: "text" as const, value });
const rect = { x: 25, y: 40, width: 80, height: 50 };
const validator = process.env.BPMN_SCHEMA_VALIDATOR;
const oracle = process.env.BPMN_MODDLE_ENTRY;
let schemaChecks = 0;
afterAll(() => {
  if (validator) console.info(schemaChecks + " new-file and missing-DI schema validations passed");
});

function schema(xml: string) {
  if (!validator) return;
  const folder = mkdtempSync(join(tmpdir(), "bpmn-new-"));
  try {
    const file = join(folder, "diagram.bpmn");
    writeFileSync(file, xml);
    execFileSync(validator, [file], { timeout: 10_000, stdio: "pipe" });
    schemaChecks++;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function rename(project: BpmnProject, local: string, label: string) {
  const id = entityRef(local);
  const entity = project.document.entities[id]!;
  return { ...project, document: { ...project.document, entities: { ...project.document.entities,
    [id]: { ...entity, attributes: { ...entity.attributes, name: name(label) } },
  } } };
}

function addTask(project: BpmnProject, owner: string, local: string, x: number) {
  const view = viewOf(project), id = entityRef(local), content = relationRef("owns-" + local), place = occurrenceRef("shape-" + local);
  return { ...project, document: { ...project.document, entities: { ...project.document.entities,
    [id]: { id, type: "Task", profile: BPMN3_PROFILE_ID, attributes: { name: name(local) } },
  }, relations: { ...project.document.relations,
    [content]: { id: content, profile: BPMN3_PROFILE_ID, type: "Content",
      endpoints: [{ role: "parent", target: entityRef(owner) }, { role: "child", target: id }], attributes: {} },
  } }, views: { ...project.views, [view.viewId]: { ...view, entityOccurrences: { ...view.entityOccurrences,
    [place]: { id: place, entity: id, geometry: { ...rect, x } },
  } } } };
}

function addFlow(project: BpmnProject, from: string, to: string) {
  const view = viewOf(project), flow = relationRef("next"), place = occurrenceRef("edge-next");
  const endpoints = [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }];
  return { ...project, document: { ...project.document, relations: { ...project.document.relations,
    [flow]: { id: flow, profile: BPMN3_PROFILE_ID, type: "SequenceFlow", attributes: {}, endpoints },
  } }, views: { ...project.views, [view.viewId]: { ...view, relationOccurrences: { ...view.relationOccurrences,
    [place]: { id: place, relation: flow, waypoints: [{ x: 105, y: 65 }, { x: 145, y: 65 }],
      endpoints: endpoints.map(end => ({
        role: end.role, occurrence: Object.values(view.entityOccurrences).find(shape => shape.entity === end.target)!.id,
      })) },
  } } } };
}

const processXml = '<m:process id="p"><m:startEvent id="start"/><m:task id="step" name="Review"/>' +
  '<m:boundaryEvent id="timer" attachedToRef="step"><m:timerEventDefinition/></m:boundaryEvent>' +
  '<m:sequenceFlow id="follow" sourceRef="start" targetRef="step"/></m:process>';
const collaborationXml = xmlns +
  '<m:process id="poolWork"><m:laneSet><m:lane id="inbound"><m:flowNodeRef>outer</m:flowNodeRef></m:lane></m:laneSet>' +
  '<m:subProcess id="outer"><m:subProcess id="inner"><m:task id="inspect"/></m:subProcess></m:subProcess></m:process>' +
  '<m:process id="isolated"><m:task id="publish"/></m:process>' +
  '<m:process id="other"><m:task id="record"/></m:process>' +
  '<m:collaboration id="collab"><m:participant id="team" processRef="poolWork"/><m:participant id="customer"/>' +
  '<m:messageFlow id="message" sourceRef="customer" targetRef="outer"/></m:collaboration>' + end;

it("starts with a complete stable file and saves each edit with the structural writer", async () => {
  const project = await newBpmnProject();
  const empty = (await save(project)).xml;
  expect(empty).toBe((await save(await newBpmnProject())).xml);
  const first = await readBpmn(empty);
  expect(first.elements[0]!.attributes).toMatchObject({
    id: "Definitions_1", targetNamespace: "urn:sentropic:design-system:bpmn", exporter: "Sentropic Design System",
  });
  expect(first.elements.map(item => item.name)).toEqual(["bpmn:definitions", "bpmn:process", "bpmndi:BPMNDiagram", "bpmndi:BPMNPlane"]);
  expect(empty).toContain('\n    <bpmndi:BPMNPlane id="Plane_1" bpmnElement="Process_1"/>\n');
  expect(empty).not.toMatch(/\d{4}-\d{2}-\d{2}|exporterVersion|@/u);
  schema(empty);

  const one = (await save(addTask(await imported(empty), "Process_1", "review", 25))).xml;
  schema(one);
  const two = (await save(addTask(await imported(one), "Process_1", "confirm", 145))).xml;
  schema(two);
  const connected = (await save(addFlow(await imported(two), "review", "confirm"))).xml;
  schema(connected);
  const file = await readBpmn(connected);
  expect(file.graph.cards.map(card => card.id)).toEqual(["review", "confirm"]);
  expect(file.graph.links).toContainEqual(expect.objectContaining({ id: "next", from: "review", to: "confirm" }));
  expect(file.diagrams[0]!.occurrences.map(item => item.semantic)).toEqual(["review", "confirm", "next"]);
  expect((await save(await createBpmnProject(file))).xml).toBe(connected);
  expect(connected).toMatch(/\n      <bpmndi:BPMNShape[^>]*>\n        <dc:Bounds/u);
  expect(connected).toMatch(/\n        <di:waypoint x="105" y="65"\/>/u);
});

it("opens with the reader layout and writes it only for an edit or an explicit host request", async () => {
  const xml = xmlns + processXml + end;
  const file = await readBpmn(xml), before = await createBpmnProject(file);
  const opened = await planView(file, options);
  expect(opened.facts.boxes.map(box => box.id)).toEqual(["start", "step", "timer"]);
  expect((await save(before)).xml).toBe(xml);
  expect((await writeBpmn(rename(before, "step", "Verify"))).xml).toBe(xml.replace("Review", "Verify"));
  const newName = "Verify the request and confirm the response with the service team";
  const edited = (await save(rename(before, "step", newName))).xml;
  const editedFile = await readBpmn(edited);
  expect(editedFile.graph.cards.find(card => card.id === "step")!.title).toBe(newName);
  schema(edited);
  const explicit = (await savePositions(before)).xml;
  schema(explicit);
  const reopened = await readBpmn(explicit);
  expect(editedFile.positions.boxes).toEqual(reopened.positions.boxes);
  const after = await planView(reopened, options);
  expect(reopened.positions.boxes.size).toBe(3);
  expect(reopened.positions.routes.size).toBe(1);
  for (const box of after.facts.boxes) {
    const original = opened.facts.boxes.find(item => item.id === box.id)!.rect;
    for (const field of ["x", "y", "width", "height"] as const) expect(box.rect[field]).toBeCloseTo(original[field], 7);
  }
  expect(after.facts.links[0]!.points).toEqual(opened.facts.links[0]!.points);
  expect((await savePositions(await createBpmnProject(reopened))).xml).toBe(explicit);
  const structurallyEdited = (await save(addTask(before, "p", "check", 400))).xml;
  expect((await readBpmn(structurallyEdited)).diagrams[0]!.occurrences.map(item => item.semantic).sort())
    .toEqual(["check", "follow", "start", "step", "timer"]);
  schema(structurallyEdited);
});

it("adds missing placements and completes incomplete DI without rewriting authored positions", async () => {
  const authored = '<draw:BPMNShape id="existing" bpmnElement="start"><box:Bounds x="10.5" y="20" width="30" height="30"/></draw:BPMNShape>';
  const xml = xmlns + processXml + '<draw:BPMNDiagram id="diagram"><draw:BPMNPlane id="plane" bpmnElement="p">' +
    authored + '<draw:BPMNShape id="incomplete" bpmnElement="step"/>' +
    '<draw:BPMNEdge id="short" bpmnElement="follow"><route:waypoint x="41" y="35"/></draw:BPMNEdge>' +
    '</draw:BPMNPlane></draw:BPMNDiagram>' + end;
  const before = await imported(xml);
  expect((await save(before)).xml).toBe(xml);
  const saved = (await savePositions(before)).xml;
  expect(saved).toContain(authored);
  const withoutPoint = xml.replace('<route:waypoint x="41" y="35"/>', "");
  const clean = await readBpmn((await savePositions(await imported(withoutPoint))).xml);
  const file = await readBpmn(saved);
  expect(file.diagrams[0]!.occurrences.map(item => item.semantic)).toEqual(["start", "step", "follow", "timer"]);
  expect(file.positions.boxes.get("start")!.x).toBe(10.5 * BPMN_FILE_SCALE);
  expect(file.positions.routes.get("follow")!.length).toBeGreaterThanOrEqual(2);
  expect(file.positions.routes.get("follow")).toEqual(clean.positions.routes.get("follow"));
  expect((await savePositions(await imported(saved))).xml).toBe(saved);
  schema(saved);
});

it("creates separate planes for independent processes and a collaboration with lanes and nested sub-processes", async () => {
  const xml = collaborationXml;
  const before = await imported(xml);
  expect((await save(before)).xml).toBe(xml);
  expect((await readBpmn(xml, 2)).graph.cards.map(card => card.id)).toContain("inbound");
  const saved = (await savePositions(before)).xml;
  schema(saved);
  const result = await readBpmn(saved);
  expect(result.diagrams.map(diagram => diagram.subject)).toEqual(["isolated", "other", "collab"]);
  expect(result.diagrams.map(diagram => diagram.occurrences.map(item => item.semantic))).toEqual([
    ["publish"], ["record"], ["team", "customer", "inbound", "outer", "inner", "inspect", "message"],
  ]);
  const onScreen = await planView(await readBpmn(saved, 2), options);
  expect(onScreen.facts.boxes.find(box => box.id === "inspect")?.parents).toEqual(["inner", "outer", "inbound", "team"]);

  const incomplete = saved.replace(/<bpmndi:BPMNShape[^>]+bpmnElement="inspect"[^>]*>[\s\S]*?<\/bpmndi:BPMNShape>/u, "")
    .replace('bpmnElement="inner" isExpanded="true"', 'bpmnElement="inner" isExpanded="false"');
  const folded = await readBpmn(incomplete, 2);
  expect(folded.closed).toEqual(["inner"]);
  expect((await planView(folded, options)).facts.boxes.map(box => box.id)).not.toContain("inspect");
  expect((await save(await createBpmnProject(folded))).xml).toBe(incomplete);
  const filled = (await savePositions(await createBpmnProject(folded))).xml;
  schema(filled);
  const reopened = await readBpmn(filled, 2);
  expect(reopened.closed).toEqual(["inner"]);
  expect(reopened.positions.boxes.has("inspect")).toBe(true);
  expect((await planView(reopened, { ...options, collapsed: [] })).facts.boxes.map(box => box.id)).toContain("inspect");
});

it("assigns local IDs only where anonymous elements need a new reference", async () => {
  const scoped = '<m:definitions xmlns:m="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
    'xmlns:bpmndi="http://www.omg.org/spec/DD/20100524/DC" targetNamespace="urn:example">';
  const xml = scoped + '<m:process><m:task/><m:task id="_anon_2"/></m:process>' + end;
  const file = await readBpmn(xml), project = await createBpmnProject(file);
  expect((await save(project)).xml).toBe(xml);
  const saved = (await savePositions(project)).xml;
  schema(saved);
  expect(saved).toContain('<bpmndi_2:BPMNDiagram xmlns:bpmndi_2="http://www.omg.org/spec/BPMN/20100524/DI"');
  const reopened = await readBpmn(saved);
  expect(reopened.graph.cards.map(card => card.id)).toEqual(file.graph.cards.map(card => card.id));
  expect(reopened.diagrams[0]!.occurrences.map(item => item.semantic)).toEqual(["_anon_2_", "_anon_2"]);
  expect(reopened.elements.filter(item => item.name === "m:task").map(item => item.attributes.id)).toEqual(["_anon_2_", "_anon_2"]);
});

it("assigns valid unique drawing and semantic IDs for synthetic keys", async () => {
  const xml = xmlns + '<m:process id="work"><m:task id="review"/><m:task/><m:task id="_anon_3"/>' +
    '<m:textAnnotation id="note"/><m:association sourceRef="review" targetRef="note"/></m:process>' + end;
  const file = await readBpmn((await savePositions(await imported(xml))).xml);
  schema(file.xml);
  const ids = file.elements.flatMap(item => item.attributes.id ? [item.attributes.id] : []);
  expect(ids.every(id => /^[A-Za-z_][\w.-]*$/u.test(id))).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
  expect(file.elements.find(item => item.name === "m:association")?.attributes.id).toBeTruthy();
});

it.each(["", "\n    "])("fills a plane after a trailing comment containing closing-tag text (%j)", async separator => {
  const comment = "<!-- Retain </draw:BPMNPlane> and </x> -->";
  const xml = xmlns + processXml + '<draw:BPMNDiagram id="diagram"><draw:BPMNPlane id="plane" bpmnElement="p">' +
    comment + separator + "</draw:BPMNPlane></draw:BPMNDiagram>" + end;
  const saved = (await savePositions(await imported(xml))).xml;
  expect(saved).toContain(comment);
  const file = await readBpmn(saved);
  expect(file.diagrams[0]!.occurrences.map(item => item.semantic)).toEqual(["start", "step", "timer", "follow"]);
  schema(saved);
});

it("renames without a target namespace and explains why a new plane needs one", async () => {
  const xml = (xmlns + processXml + end).replace(' targetNamespace="urn:example"', "");
  const project = await imported(xml);
  expect((await writeBpmn(rename(project, "step", "Verify"))).xml).toBe(xml.replace("Review", "Verify"));
  await expect(savePositions(project)).rejects.toThrow("target namespace");
});

it("inserts a missing diagram before the definitions relationships", async () => {
  const relationship = (id: string) => '<m:relationship id="' + id + '" type="trace">' +
    "<m:source>p</m:source><m:target>p</m:target></m:relationship>";
  const xml = xmlns + processXml + "<!-- Trace records -->" + relationship("trace1") + relationship("trace2") + end;
  const saved = (await savePositions(await imported(xml))).xml;
  const file = await readBpmn(saved);
  expect(file.diagrams[0]!.subject).toBe("p");
  expect(saved.indexOf("<draw:BPMNDiagram")).toBeLessThan(saved.indexOf(relationship("trace1")));
  expect(saved).toContain(relationship("trace1") + relationship("trace2"));
  schema(saved);
});

interface ModdleElement {
  id: string;
  $type: string;
  name?: string;
  flowElements?: ModdleElement[];
  sourceRef?: ModdleElement;
  targetRef?: ModdleElement;
}
interface ModdlePlane {
  bpmnElement: ModdleElement;
  planeElement?: { bpmnElement: ModdleElement; bounds?: Rect; waypoint?: Vec[] }[];
}
interface ModdleDefinitions {
  targetNamespace: string;
  exporter?: string;
  rootElements: ModdleElement[];
  diagrams: { plane: ModdlePlane }[];
}

it.skipIf(!oracle)("agrees with the pinned BPMN parser on new-file semantics and generated DI", async () => {
  const { BpmnModdle } = await import(oracle!) as {
    BpmnModdle: new () => { fromXML(xml: string): Promise<{ rootElement: ModdleDefinitions; warnings: unknown[] }> };
  };
  const moddle = new BpmnModdle();
  const project = await newBpmnProject();
  const one = (await save(addTask(project, "Process_1", "review", 25))).xml;
  const two = (await save(addTask(await imported(one), "Process_1", "confirm", 145))).xml;
  const created = (await save(addFlow(await imported(two), "review", "confirm"))).xml;
  const positioned = (await savePositions(await imported(xmlns + processXml + end))).xml;
  const collaboration = (await savePositions(await imported(collaborationXml))).xml;
  for (const xml of [(await save(project)).xml, created, positioned, collaboration]) {
    const { rootElement, warnings } = await moddle.fromXML(xml);
    expect(warnings).toEqual([]);
    const ds = await readBpmn(xml);
    expect(rootElement.targetNamespace).toBe(ds.elements[0]!.attributes.targetNamespace);
    expect(rootElement.exporter).toBe(ds.elements[0]!.attributes.exporter);
    const dsProject = await createBpmnProject(ds);
    for (const process of rootElement.rootElements) {
      expect(dsProject.document.entities[entityRef(process.id)]?.type).toBe(process.$type.split(":")[1]);
      for (const item of process.flowElements ?? []) {
        const kind = item.$type.split(":")[1];
        if (kind === "SequenceFlow") {
          expect(dsProject.document.relations[relationRef(item.id)]?.endpoints).toEqual([
            { role: "source", target: entityRef(item.sourceRef!.id) }, { role: "target", target: entityRef(item.targetRef!.id) },
          ]);
        } else {
          const entity = dsProject.document.entities[entityRef(item.id)];
          expect(entity?.type).toBe(kind);
          expect(entity?.attributes.name).toEqual(item.name === undefined ? undefined : name(item.name));
        }
      }
    }
    expect(rootElement.diagrams.map(diagram => diagram.plane.bpmnElement.id)).toEqual(ds.diagrams.map(diagram => diagram.subject));
    for (const [index, { plane }] of rootElement.diagrams.entries()) {
      expect((plane.planeElement ?? []).map(({ bpmnElement, bounds, waypoint }) => ({
        id: bpmnElement.id,
        bounds: bounds && { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        route: waypoint?.map(({ x, y }) => ({ x, y })) ?? [],
      }))).toEqual(ds.diagrams[index]!.occurrences.map(item => ({ id: item.semantic, bounds: item.bounds, route: item.waypoints })));
    }
  }
});
