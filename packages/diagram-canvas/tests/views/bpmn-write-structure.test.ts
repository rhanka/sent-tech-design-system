import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BPMN3_PROFILE_ID, entityRef, occurrenceRef, relationRef,
  type AttributeValue, type RelationEndpoint,
} from "@sentropic/diagram-core";
import { afterAll, expect, it } from "vitest";
import { writeBpmn } from "../../src/editor/index.js";
import { createBpmnProject, readBpmn, type BpmnProject } from "../../src/views/index.js";

const header = '<m:definitions xmlns:m="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
  'xmlns:draw="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:box="http://www.omg.org/spec/DD/20100524/DC" ' +
  'xmlns:path="http://www.omg.org/spec/DD/20100524/DI" xmlns:extra="urn:extra" targetNamespace="urn:example">';
const bounds = '<box:Bounds x="10" y="20" width="30" height="40"/>';
const shape = (id: string, suffix = "") => '<draw:BPMNShape id="' + id + '_di' + suffix + '" bpmnElement="' + id + '">' + bounds + '</draw:BPMNShape>';
const plane = (subject: string, shapes: string) => '<draw:BPMNDiagram><draw:BPMNPlane bpmnElement="' + subject + '">' +
  shapes + '</draw:BPMNPlane></draw:BPMNDiagram>';
const fixture = header + `
  <m:process id="p">
    <m:extensionElements><extra:note xml:id="reserved"/></m:extensionElements>
    <m:laneSet><m:lane id="lane"><m:flowNodeRef>a</m:flowNodeRef></m:lane></m:laneSet>
    <m:task id="a"/>
    <m:task id="b"/>
    <m:task id="c"/>
    <m:subProcess id="sub"><m:task id="x"/><m:task id="y"/></m:subProcess>
    <m:textAnnotation id="note"><m:text>Note</m:text></m:textAnnotation>
  </m:process>
  ` + plane("p", ["a", "b", "c", "sub", "note"].map(id => shape(id)).join("")) + "\n</m:definitions>";

const imported = async (xml: string) => createBpmnProject(await readBpmn(xml));
const entity = (role: string, id: string): RelationEndpoint => ({ role, target: entityRef(id) });
const link = (role: string, id: string): RelationEndpoint => ({ role, target: relationRef(id) });
const ends = (from: string, to: string) => [entity("source", from), entity("target", to)];
const text = (value: string) => ({ kind: "text" as const, value });
const geometry = { x: 10, y: 20, width: 30, height: 40 };
const waypoints = [{ x: 10, y: 30 }, { x: 50, y: 30 }];
const viewOf = (project: BpmnProject) => Object.values(project.views)[0]!;

function putRelation(project: BpmnProject, id: string, type: string, endpoints: readonly RelationEndpoint[],
  attributes = project.document.relations[relationRef(id)]?.attributes ?? {}) {
  const ref = relationRef(id);
  return { ...project, document: { ...project.document, relations: { ...project.document.relations,
    [ref]: { id: ref, profile: BPMN3_PROFILE_ID, type, endpoints, attributes },
  } } };
}

function putEntity(project: BpmnProject, id: string, type: string, attributes: Record<string, AttributeValue> = {}) {
  const ref = entityRef(id);
  return { ...project, document: { ...project.document, entities: { ...project.document.entities,
    [ref]: { id: ref, profile: BPMN3_PROFILE_ID, type, attributes },
  } } };
}

function putShape(project: BpmnProject, local: string, box = geometry, view = viewOf(project)) {
  const id = occurrenceRef("shape-" + local);
  return { ...project, views: { ...project.views, [view.viewId]: { ...view, entityOccurrences: {
    ...view.entityOccurrences, [id]: { id, entity: entityRef(local), geometry: box },
  } } } };
}

function putEdge(project: BpmnProject, local: string) {
  const view = viewOf(project), id = occurrenceRef("edge-" + local), relation = relationRef(local);
  const targets = new Map(Object.values(view.entityOccurrences).map(place => [place.entity, place.id]));
  const endpoints = project.document.relations[relation]!.endpoints.flatMap(end => {
    const occurrence = targets.get(end.target as ReturnType<typeof entityRef>);
    return occurrence ? [{ role: end.role, occurrence }] : [];
  });
  return { ...project, views: { ...project.views, [view.viewId]: { ...view, relationOccurrences: {
    ...view.relationOccurrences, [id]: { id, relation, endpoints, waypoints },
  } } } };
}

function omit<T>(record: Readonly<Record<string, T>>, key: string) {
  const result = { ...record };
  delete result[key];
  return result;
}
const dropEntity = (project: BpmnProject, id: string): BpmnProject => ({
  ...project, document: { ...project.document, entities: omit(project.document.entities, entityRef(id)) },
});
const dropLink = (project: BpmnProject, id: string): BpmnProject => ({
  ...project, document: { ...project.document, relations: omit(project.document.relations, relationRef(id)) },
});

const validator = process.env.BPMN_SCHEMA_VALIDATOR;
let schemaChecks = 0;
function schemaAccepts(sources: readonly string[], report = true) {
  if (!validator) return false;
  const folder = mkdtempSync(join(tmpdir(), "bpmn-structure-"));
  try {
    const files = sources.map((xml, index) => {
      const path = join(folder, index + ".bpmn");
      writeFileSync(path, xml);
      return path;
    });
    execFileSync(validator, files, { timeout: 10_000, stdio: "pipe" });
    schemaChecks += files.length;
    return true;
  } catch (error) {
    if (report) throw error;
    return false;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
function checkSchema(...sources: string[]) {
  if (validator) expect(schemaAccepts(sources)).toBe(true);
}
afterAll(() => {
  if (validator) console.info(schemaChecks + " BPMN schema validations passed");
});

it("adds, moves, renames, reconnects and removes an item, with byte-exact undo", async () => {
  const original = await imported(fixture);
  expect((await writeBpmn(original)).xml).toBe(fixture);
  let added = putEntity(original, "newTask", "Task", { name: text("Review") });
  added = putRelation(added, "new-content", "Content", [entity("parent", "p"), entity("child", "newTask")]);
  added = putShape(added, "newTask");
  added = putEdge(putRelation(added, "f", "SequenceFlow", ends("a", "newTask")), "f");
  const first = (await writeBpmn(added)).xml;
  expect(first).toContain('    <m:task id="newTask" name="Review">');
  expect(first.indexOf('id="newTask"')).toBeLessThan(first.indexOf('id="note"'));
  expect(first).toContain('<m:outgoing>f</m:outgoing>');
  expect(first).toContain('<m:incoming>f</m:incoming>');
  expect(first).toContain('<draw:BPMNEdge');
  const reopened = await imported(first);
  const view = viewOf(reopened);
  const node = Object.values(view.entityOccurrences).find(item => item.entity === entityRef("newTask"))!;
  const moved = { ...reopened, views: { ...reopened.views, [view.viewId]: { ...view, entityOccurrences: {
    ...view.entityOccurrences, [node.id]: { ...node, geometry: { ...geometry, x: 15.5 } },
  } } } };
  const second = (await writeBpmn(moved)).xml;
  expect(second).toContain('x="15.5"');
  const third = (await writeBpmn(putEntity(await imported(second), "newTask", "Task", { name: text("Check") }))).xml;
  expect(third).toBe(second.replace('name="Review"', 'name="Check"'));
  const fourth = (await writeBpmn(putRelation(await imported(third), "f", "SequenceFlow", ends("newTask", "b")))).xml;
  expect(fourth).toContain('sourceRef="newTask" targetRef="b"');
  const fifth = (await writeBpmn(dropEntity(await imported(fourth), "newTask"))).xml;
  expect(fifth).not.toMatch(/newTask|bpmnElement="f"|>f</u);
  expect((await writeBpmn(original)).xml).toBe(fixture);
  checkSchema(fixture, first, second, third, fourth, fifth);
});

it.each([
  ["Task", "task"], ["StartEvent", "startEvent"], ["EndEvent", "endEvent"],
  ["IntermediateCatchEvent", "intermediateCatchEvent"], ["ExclusiveGateway", "exclusiveGateway"],
  ["SubProcess", "subProcess"], ["TextAnnotation", "textAnnotation"], ["Group", "group"],
  ["DataObject", "dataObject"], ["DataObjectReference", "dataObjectReference"],
])("adds and removes a %s in the appropriate schema slot", async (type, tag) => {
  const source = fixture.replace('<m:task id="a"/>', '<m:dataObject id="data"/><m:task id="a"/>');
  const original = await imported(source);
  expect((await writeBpmn(original)).xml).toBe(source);
  const attrs = type === "TextAnnotation" ? { text: text("Review") } :
    type === "DataObjectReference" ? { dataObjectRef: { kind: "reference" as const, value: entityRef("data") } } : {};
  const added = putShape(putRelation(putEntity(original, "newNode", type, attrs), "new-content", "Content",
    [entity("parent", "p"), entity("child", "newNode")]), "newNode");
  const saved = (await writeBpmn(added)).xml;
  expect(saved).toContain('<m:' + tag + ' id="newNode"');
  expect(saved).toContain('bpmnElement="newNode"');
  const removed = (await writeBpmn(dropEntity(await imported(saved), "newNode"))).xml;
  expect(removed).toBe(source);
  checkSchema(source, saved, removed);
});

it("moves lane membership and refuses an ID already used by extension content", async () => {
  const original = await imported(fixture);
  const member = Object.values(original.document.relations).find(item => item.type === "LaneMember")!;
  const changed = putRelation(original, member.id.slice("relation:".length), "LaneMember", [entity("lane", "lane"), entity("member", "b")]);
  const saved = (await writeBpmn(changed)).xml;
  expect(saved).toBe(fixture.replace(">a</m:flowNodeRef>", ">b</m:flowNodeRef>"));
  checkSchema(fixture, saved);
  const bad = putRelation(putEntity(original, "reserved", "Task"), "new-content", "Content",
    [entity("parent", "p"), entity("child", "reserved")]);
  await expect(writeBpmn(bad)).rejects.toThrow("reserved");
});

it("moves a sequence flow between containers and preserves the condition text", async () => {
  const flow = '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"><m:conditionExpression>ready</m:conditionExpression></m:sequenceFlow>';
  const source = fixture.replace('<m:task id="a"/>', '<m:task id="a"><m:outgoing>f</m:outgoing></m:task>')
    .replace('<m:task id="b"/>', '<m:task id="b"><m:incoming>f</m:incoming></m:task>')
    .replace('<m:textAnnotation', flow + '<m:textAnnotation');
  const original = await imported(source);
  expect((await writeBpmn(original)).xml).toBe(source);
  const saved = (await writeBpmn(putRelation(original, "f", "SequenceFlow", ends("x", "y"),
    original.document.relations[relationRef("f")]!.attributes))).xml;
  expect(saved).toMatch(/<m:subProcess[^>]*>[\s\S]*<m:sequenceFlow id="f" sourceRef="x" targetRef="y"><m:conditionExpression>ready<\/m:conditionExpression><\/m:sequenceFlow>[\s\S]*<\/m:subProcess>/u);
  expect(saved.match(/>f<\/m:outgoing>/gu)).toHaveLength(1);
  expect(saved.match(/>f<\/m:incoming>/gu)).toHaveLength(1);
  checkSchema(source, saved);
});

it("clears defaults when the source changes and reports discarded XML in both languages", async () => {
  const source = fixture.replace('<m:task id="a"/>', '<m:task id="a" default="f"><m:outgoing>f</m:outgoing></m:task>')
    .replace('<m:textAnnotation', '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"><m:documentation>Note</m:documentation>' +
      '<m:extensionElements><extra:value/></m:extensionElements></m:sequenceFlow><m:textAnnotation');
  const original = await imported(source);
  const reconnected = (await writeBpmn(putRelation(original, "f", "SequenceFlow", ends("c", "b")))).xml;
  expect(reconnected).not.toContain('default="f"');
  expect(reconnected).toContain('<m:documentation>Note</m:documentation>');
  const result = await writeBpmn(dropLink(original, "f"));
  expect(result.warnings).toHaveLength(2);
  expect(result.warnings).toEqual(expect.arrayContaining([
    { item: "f", field: "documentation", en: "Its documentation will be deleted too.", fr: "Sa documentation sera supprimée aussi." },
    { item: "f", field: "extensionElements", en: "Extension elements will be deleted too.", fr: "Des éléments d’extension seront supprimés aussi." },
  ]));
  checkSchema(source, reconnected, result.xml);
});

it("removes every diagram placement and refuses a surviving required attachedToRef", async () => {
  const source = fixture.replace("</m:definitions>", plane("p", shape("a", "_other")) + "</m:definitions>");
  const saved = (await writeBpmn(dropEntity(await imported(source), "a"))).xml;
  expect(saved).not.toMatch(/bpmnElement="a"|>a<\/m:flowNodeRef>/u);
  const blocked = source.replace('<m:task id="b"/>', '<m:boundaryEvent id="boundary" attachedToRef="a"/><m:task id="b"/>');
  await expect(writeBpmn(dropEntity(await imported(blocked), "a"))).rejects.toThrow("boundary.attachedToRef");
  checkSchema(source, saved, blocked);
});

const collaboration = header + '<m:collaboration id="collab"><m:participant id="one"/><m:participant id="two"/>' +
  '<m:participant id="three"/><m:conversation id="talk"><m:participantRef>one</m:participantRef>' +
  '</m:conversation></m:collaboration>' + plane("collab", ["one", "two", "three", "talk"].map(id => shape(id)).join("")) + "</m:definitions>";
const data = header + '<m:process id="p"><m:dataObject id="item"/><m:dataObjectReference id="boxA" dataObjectRef="item"/>' +
  '<m:dataObjectReference id="boxB" dataObjectRef="item"/><m:task id="work"><m:ioSpecification>' +
  '<m:dataInput id="input"/><m:dataOutput id="output"/><m:inputSet><m:dataInputRefs>input</m:dataInputRefs>' +
  '</m:inputSet><m:outputSet><m:dataOutputRefs>output</m:dataOutputRefs></m:outputSet></m:ioSpecification>' +
  '</m:task></m:process>' + plane("p", ["work", "boxA", "boxB"].map(id => shape(id)).join("")) + "</m:definitions>";

it.each([
  { type: "MessageFlow", tag: "messageFlow", xml: collaboration, old: ends("one", "two"), next: ends("one", "three") },
  { type: "ConversationLink", tag: "conversationLink", xml: collaboration, old: ends("one", "talk"), next: ends("two", "talk") },
  { type: "Association", tag: "association", xml: fixture, old: ends("a", "note"), next: ends("b", "note") },
  { type: "DataInputAssociation", tag: "dataInputAssociation", xml: data,
    old: [entity("owner", "work"), ...ends("boxA", "input")], next: [entity("owner", "work"), ...ends("boxB", "input")] },
  { type: "DataOutputAssociation", tag: "dataOutputAssociation", xml: data,
    old: [entity("owner", "work"), ...ends("output", "boxA")], next: [entity("owner", "work"), ...ends("output", "boxB")] },
])("adds, reconnects and removes a $type with its edge", async ({ type, tag, xml, old, next }) => {
  const original = await imported(xml);
  expect((await writeBpmn(original)).xml).toBe(xml);
  let changed = putRelation(original, "connector", type, old);
  if (type === "Association") changed = putRelation(changed, "owner", "Content", [entity("parent", "p"), link("child", "connector")]);
  const added = (await writeBpmn(putEdge(changed, "connector"))).xml;
  expect(added).toContain('<m:' + tag + ' id="connector"');
  expect(added).toContain('bpmnElement="connector"');
  const reconnected = (await writeBpmn(putRelation(await imported(added), "connector", type, next))).xml;
  const reopened = await imported(reconnected);
  expect(reopened.document.relations[relationRef("connector")]!.endpoints).toEqual(next);
  const removed = (await writeBpmn(dropLink(reopened, "connector"))).xml;
  expect(removed).toBe(xml);
  checkSchema(xml, added, reconnected, removed);
});

const kit = process.env.BPMN_CONFORMITY_DIR;
// BPMN Model Interchange Working Group reference files, CC BY 3.0 Unported.
it.skipIf(!kit)("adds and removes a task on a drawable kit process and preserves its original bytes", async () => {
  const source = readFileSync(join(kit!, "miwg", "reference", "A.1.0.bpmn"), "utf8")
    .replace('encoding="ISO-8859-1"', 'encoding="UTF-8"');
  const original = await imported(source);
  expect(Object.values(viewOf(original).entityOccurrences).length).toBeGreaterThan(0);
  expect((await writeBpmn(original)).xml).toBe(source);
  const owner = Object.values(original.document.entities).find(item => item.type === "Process")!;
  const edit = putShape(putRelation(putEntity(original, "additional", "Task"), "new-content", "Content",
    [{ role: "parent", target: owner.id }, entity("child", "additional")]), "additional");
  const saved = (await writeBpmn(edit)).xml;
  expect((await writeBpmn(dropEntity(await imported(saved), "additional"))).xml).toBe(source);
  checkSchema(source, saved);
});

it.skipIf(!kit)("keeps each drawable MIWG process placement in its own diagram after adding and removing a task", async () => {
  const folder = join(kit!, "miwg", "reference");
  const paths = readdirSync(folder).filter(name => name.endsWith(".bpmn")).sort();
  let diagrams = 0, additions = 0, undo = 0, validated = 0;
  for (const path of paths) {
    const input = readFileSync(join(folder, path), "utf8");
    const file = await readBpmn(input);
    const original = await imported(input);
    const untouched = await writeBpmn(original);
    const schemaValid = schemaAccepts([untouched.xml], false);
    const owners = new Map(Object.values(original.document.relations).filter(item => item.type === "Content")
      .map(item => [item.endpoints.find(end => end.role === "child")!.target, item.endpoints.find(end => end.role === "parent")!.target]));
    for (const [index, view] of Object.values(original.views).entries()) {
      diagrams++;
      const subject = file.diagrams[index]!.subject?.split(":").at(-1);
      const root = subject ? original.document.entities[entityRef(subject)] : undefined;
      if (subject && (!root || !["Process", "SubProcess", "Transaction", "AdHocSubProcess", "Collaboration"].includes(root.type))) continue;
      const rootIndex = file.elements.findIndex(node => node.attributes.id === subject);
      const allowed = file.elements.filter(node => node.parent === rootIndex && node.name.endsWith("participant"))
        .map(node => node.attributes.processRef?.split(":").at(-1)).filter((id): id is string => !!id).map(entityRef);
      const owner = root && root.type !== "Collaboration" ? root.id :
        Object.values(view.entityOccurrences).map(place => owners.get(place.entity))
          .find(id => id && original.document.entities[id]?.type === "Process" && (!root || allowed.some(target => target === id)));
      if (!owner) continue;
      const added = putRelation(putEntity(original, "extraWork", "Task"), "new-content", "Content",
        [{ role: "parent", target: owner }, entity("child", "extraWork")]);
      const result = await writeBpmn(putShape(added, "extraWork", geometry, view)).catch((cause: unknown) => {
        throw new Error(path + "#" + index + " could not add a task to " + owner, { cause });
      });
      const rendered = await readBpmn(result.xml);
      for (const [at, diagram] of rendered.diagrams.entries()) {
        expect(diagram.occurrences.some(placement => placement.semantic === "extraWork"), path + "#" + at).toBe(index === at);
      }
      const after = (await writeBpmn(dropEntity(await imported(result.xml), "extraWork"))).xml;
      expect(after, path + "#" + index).toBe(untouched.xml);
      additions++;
      undo++;
      if (schemaValid) {
        checkSchema(result.xml, after);
        validated++;
      }
    }
  }
  expect(diagrams).toBe(27);
  expect(additions).toBeGreaterThanOrEqual(20);
  console.info(diagrams + " MIWG diagrams, " + additions + " task additions, " + undo + " byte-exact removals, " +
    validated + " schema-valid MIWG edit pairs");
}, 90_000);

it("deletes associated links and their drawings in both planes while retaining external references", async () => {
  const source = fixture.replace('<m:task id="a"/>',
    '<m:task id="a" default="f"><m:outgoing>f</m:outgoing></m:task>')
    .replace('<m:task id="b"/>', '<m:task id="b"><m:incoming>f</m:incoming></m:task>')
    .replace('<m:textAnnotation',
      '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"><m:conditionExpression>ready</m:conditionExpression></m:sequenceFlow><m:textAnnotation')
    .replace('</m:process>', '<m:association id="assoc" sourceRef="a" targetRef="note"/></m:process>');
  const routes = (suffix: string) => ["f", "assoc"].map(id =>
    '<draw:BPMNEdge id="' + id + suffix + '" bpmnElement="' + id + '"><path:waypoint x="10" y="20"/>' +
    '<path:waypoint x="40" y="20"/></draw:BPMNEdge>').join("");
  const multi = source.replace("</draw:BPMNPlane>", routes("_one") + "</draw:BPMNPlane>").replace("</m:definitions>",
    plane("p", shape("a", "_two") + routes("_two")) + "</m:definitions>");
  const saved = await writeBpmn(dropEntity(await imported(multi), "a"));
  expect(saved.xml).not.toMatch(/bpmnElement="(?:a|assoc|f)"|(?:sourceRef|targetRef)="a"|id="(?:assoc|f)"|>f<\/m:incoming>/u);
  expect(saved.warnings).toEqual([expect.objectContaining({
    field: "conditionExpression", en: expect.stringContaining("condition"), fr: expect.stringContaining("condition"),
  })]);
  const extension = multi.replace('xml:id="reserved"', 'xml:id="reserved" ref="a"');
  await expect(writeBpmn(dropEntity(await imported(extension), "a"))).rejects.toThrow("extra:note.ref");
  checkSchema(multi, saved.xml);
});

it("clears a deleted target from an optional modeled reference", async () => {
  const source = fixture.replace('<m:lane id="lane">', '<m:lane id="lane" partitionElementRef="c">');
  const saved = (await writeBpmn(dropEntity(await imported(source), "c"))).xml;
  expect(saved).not.toContain("partitionElementRef");
  checkSchema(source, saved);
});

it("reconnects both ends without changing local QName references that are unaffected", async () => {
  const original = fixture.replace('xmlns:extra="urn:extra"', 'xmlns:extra="urn:extra" xmlns:tn="urn:example"')
    .replace('<m:task id="a"/>', '<m:task id="a"><m:outgoing>tn:f</m:outgoing></m:task>')
    .replace('<m:task id="b"/>', '<m:task id="b"><m:incoming>tn:f</m:incoming></m:task>')
    .replace('<m:textAnnotation', '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"/><m:textAnnotation');
  const first = await imported(original);
  const target = (await writeBpmn(putRelation(first, "f", "SequenceFlow", ends("a", "c")))).xml;
  expect(target).toContain('sourceRef="a"');
  expect(target).toContain('<m:outgoing>tn:f</m:outgoing>');
  const both = (await writeBpmn(putRelation(await imported(target), "f", "SequenceFlow", ends("b", "a")))).xml;
  expect(both).toContain('sourceRef="b" targetRef="a"');
  expect(both.match(/>f<\/m:(?:outgoing|incoming)>/gu)).toHaveLength(2);
  checkSchema(original, target, both);
});

it("updates explicit drawing endpoints on reconnect", async () => {
  const original = fixture.replace('<m:textAnnotation',
    '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"/><m:textAnnotation')
    .replace("</draw:BPMNPlane>", '<draw:BPMNEdge id="edge" bpmnElement="f" sourceElement="a_di" targetElement="b_di">' +
      '<path:waypoint x="10" y="20"/><path:waypoint x="40" y="20"/></draw:BPMNEdge></draw:BPMNPlane>');
  const saved = (await writeBpmn(putRelation(await imported(original), "f", "SequenceFlow", ends("b", "c")))).xml;
  expect(saved).toContain('sourceElement="b_di" targetElement="c_di"');
  checkSchema(original, saved);
});

it("reconnects an anonymous data association and relocates it to its new activity", async () => {
  const original = data.replace('</m:task>', '<m:dataInputAssociation><m:sourceRef>boxA</m:sourceRef>' +
    '<m:targetRef>input</m:targetRef></m:dataInputAssociation></m:task>' +
    '<m:task id="next"><m:ioSpecification><m:dataInput id="newInput"/>' +
    '<m:inputSet><m:dataInputRefs>newInput</m:dataInputRefs></m:inputSet><m:outputSet/></m:ioSpecification></m:task>');
  const project = await imported(original);
  const association = Object.values(project.document.relations).find(item => item.type === "DataInputAssociation")!;
  const saved = (await writeBpmn(putRelation(project, association.id.slice("relation:".length), association.type,
    [entity("owner", "next"), ...ends("boxB", "newInput")]))).xml;
  const parent = saved.slice(saved.indexOf('id="next"'));
  expect(parent).toContain('<m:dataInputAssociation><m:sourceRef>boxB</m:sourceRef><m:targetRef>newInput</m:targetRef></m:dataInputAssociation>');
  checkSchema(original, saved);
});

it("checks container and bounds for new placements and leaves a different plane untouched", async () => {
  const xml = fixture.replace("</m:definitions>", '<m:process id="other"/>' + plane("other", "") + "</m:definitions>");
  // Keep both root elements ahead of the diagrams.
  const source = xml.replace('<m:process id="other"/>', '').replace('<draw:BPMNDiagram>', '<m:process id="other"/><draw:BPMNDiagram>');
  const project = await imported(source);
  const added = putRelation(putEntity(project, "newTask", "Task"), "owner", "Content",
    [entity("parent", "p"), entity("child", "newTask")]);
  await expect(writeBpmn(putShape(added, "newTask", { ...geometry, width: Infinity }))).rejects.toThrow("Bounds.width");
  const saved = (await writeBpmn(putShape(added, "newTask"))).xml;
  expect(saved.slice(saved.lastIndexOf("<draw:BPMNDiagram>"))).toBe(source.slice(source.lastIndexOf("<draw:BPMNDiagram>")));
  const [first, second] = Object.values(added.views);
  const placement = Object.values(viewOf(putShape(added, "newTask")).entityOccurrences).find(item => item.entity === entityRef("newTask"))!;
  await expect(writeBpmn({ ...added, views: { [first!.viewId]: first!, [second!.viewId]: {
    ...second!, entityOccurrences: { [placement.id]: placement },
  } } })).rejects.toThrow("BPMNPlane");
  checkSchema(source, saved);
});

it("moves an existing edge into the destination process diagram when both ends change process", async () => {
  const flow = '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"/>';
  const edge = '<draw:BPMNEdge id="edge" bpmnElement="f" sourceElement="a_di" targetElement="b_di">' +
    '<path:waypoint x="10" y="20"/><path:waypoint x="25" y="20"/>' +
    '<draw:BPMNLabel><box:Bounds x="4" y="5" width="6" height="7"/></draw:BPMNLabel></draw:BPMNEdge>';
  const source = header + '<m:process id="one"><m:task id="a"/><m:task id="b"/>' + flow + '</m:process>' +
    '<m:process id="two"><m:task id="x"/><m:task id="y"/></m:process>' +
    plane("one", shape("a") + shape("b") + edge) + plane("two", shape("x") + shape("y")) + "</m:definitions>";
  const saved = (await writeBpmn(putRelation(await imported(source), "f", "SequenceFlow", ends("x", "y")))).xml;
  const drawings = (await readBpmn(saved)).diagrams;
  expect(drawings[0]!.occurrences.some(item => item.semantic === "f")).toBe(false);
  expect(drawings[1]!.occurrences.find(item => item.semantic === "f")?.label).toEqual({ x: 4, y: 5, width: 6, height: 7 });
  expect(saved).toContain('id="edge" bpmnElement="f" sourceElement="x_di" targetElement="y_di"');
  checkSchema(source, saved);
});

it("uses a local default namespace when drawing the first edge in a prefixed file", async () => {
  const source = fixture.replace(' xmlns:path="http://www.omg.org/spec/DD/20100524/DI"', "");
  const original = await imported(source);
  const result = (await writeBpmn(putEdge(putRelation(original, "f", "SequenceFlow", ends("a", "b")), "f"))).xml;
  expect(result).toContain('<waypoint xmlns="http://www.omg.org/spec/DD/20100524/DI"');
  checkSchema(source, result);
});

it("writes lane members, a default flow and a boundary event whose attachment can be changed", async () => {
  const original = await imported(fixture);
  let edited = putRelation(original, "new-member", "LaneMember", [entity("lane", "lane"), entity("member", "b")]);
  edited = putRelation(edited, "f", "SequenceFlow", ends("a", "b").reverse());
  edited = putRelation(edited, "new-default", "DefaultFlow", [entity("owner", "a"), link("flow", "f")]);
  edited = putShape(putRelation(putEntity(edited, "event", "BoundaryEvent"), "event-owner", "Content",
    [entity("parent", "p"), entity("child", "event")]), "event");
  edited = putRelation(edited, "attachment", "BorderAttachment", [entity("event", "event"), entity("activity", "a")]);
  const added = (await writeBpmn(putEdge(edited, "f"))).xml;
  expect(added).toContain('default="f"');
  expect(added).toContain("<m:flowNodeRef>b</m:flowNodeRef>");
  expect(added).toContain('<m:boundaryEvent id="event" attachedToRef="a"');
  const project = await imported(added);
  const attachment = Object.values(project.document.relations).find(item => item.type === "BorderAttachment")!;
  const member = Object.values(project.document.relations).find(item => item.type === "LaneMember" &&
    item.endpoints.some(end => end.target === entityRef("b")))!;
  const changed = putRelation(dropLink(project, member.id.slice("relation:".length)), attachment.id.slice("relation:".length),
    "BorderAttachment", [entity("event", "event"), entity("activity", "c")]);
  const saved = (await writeBpmn(changed)).xml;
  expect(saved).toContain('id="event" attachedToRef="c"');
  expect(saved).not.toContain("<m:flowNodeRef>b</m:flowNodeRef>");
  checkSchema(fixture, added, saved);
});

it("refuses a conditioned flow reconnected to a source that cannot use its condition", async () => {
  const source = fixture.replace('<m:task id="c"/>', '<m:parallelGateway id="c"/>')
    .replace('<m:textAnnotation', '<m:sequenceFlow id="f" sourceRef="a" targetRef="b">' +
      '<m:conditionExpression>ready</m:conditionExpression></m:sequenceFlow><m:textAnnotation');
  await expect(writeBpmn(putRelation(await imported(source), "f", "SequenceFlow", ends("c", "b"))))
    .rejects.toThrow("f.conditionExpression");
});

it.skipIf(!kit)("adds and removes a task inside the kit's drawable expanded sub-process", async () => {
  const source = readFileSync(join(kit!, "synthetic", "case.expanded.bpmn"), "utf8");
  const original = await imported(source);
  expect((await writeBpmn(original)).xml).toBe(source);
  const node = putEntity(original, "next", "Task", { name: text("Review") });
  const change = putShape(putRelation(node, "inside", "Content", [entity("parent", "a"), entity("child", "next")]), "next");
  const saved = (await writeBpmn(change)).xml;
  expect(saved).toContain('<subProcess id="a"><task id="b" /><task id="next" name="Review"/></subProcess>');
  expect((await writeBpmn(dropEntity(await imported(saved), "next"))).xml).toBe(source);
  checkSchema(source, saved);
});

it("copies neighbouring CRLF indentation and avoids an extension's drawing ID", async () => {
  const source = fixture.replace('xml:id="reserved"', 'xml:id="newTask_di"')
    .replaceAll("\n", "\r\n");
  const original = await imported(source);
  const added = putShape(putRelation(putEntity(original, "newTask", "Task"), "new-content", "Content",
    [entity("parent", "p"), entity("child", "newTask")]), "newTask");
  const saved = (await writeBpmn(added)).xml;
  expect(saved).toContain('\r\n    <m:task id="newTask"/>\r\n    <m:textAnnotation');
  expect(saved).toContain('id="newTask_di_2" bpmnElement="newTask"');
  expect(saved.replaceAll("\r\n", "")).not.toContain("\n");
  expect((await writeBpmn(dropEntity(await imported(saved), "newTask"))).xml).toBe(source);
  checkSchema(source, saved);
});

it("inserts new nodes and flow references in schema order through activity inheritance", async () => {
  const activity = "<m:auditing/><m:monitoring/><m:ioSpecification><m:inputSet/><m:outputSet/></m:ioSpecification>" +
    '<m:property id="value"/><m:potentialOwner/><m:standardLoopCharacteristics/>';
  const source = fixture.replace('<m:extensionElements><extra:note xml:id="reserved"/></m:extensionElements>',
    '<m:auditing/><m:monitoring/><m:property id="processValue"/>')
    .replace('<m:task id="a"/>', '<m:task id="a">' + activity + '</m:task>')
    .replace('<m:subProcess id="sub">', '<m:subProcess id="sub">' + activity.replace('id="value"', 'id="subValue"'))
    .replace('</m:process>', '<m:performer/></m:process>');
  const before = await imported(source);
  expect((await writeBpmn(before)).xml).toBe(source);
  const added = putShape(putRelation(putEntity(before, "newTask", "Task"), "new-content", "Content",
    [entity("parent", "p"), entity("child", "newTask")]), "newTask");
  const saved = (await writeBpmn(putEdge(putRelation(added, "f", "SequenceFlow", ends("a", "sub")), "f"))).xml;
  expect(saved).toMatch(/<m:monitoring\/>\s*<m:outgoing>f<\/m:outgoing>\s*<m:ioSpecification>/u);
  expect(saved).toMatch(/<m:monitoring\/>\s*<m:incoming>f<\/m:incoming>\s*<m:ioSpecification>/u);
  expect(saved.indexOf('id="newTask"')).toBeLessThan(saved.indexOf("<m:performer"));
  expect((await imported(saved)).document.relations[relationRef("f")]!.endpoints).toEqual(ends("a", "sub"));
  checkSchema(source, saved);
});

it("inserts data associations after IO and properties and before resource roles and loops", async () => {
  const source = data.replace("</m:task>",
    '<m:property id="local"/><m:humanPerformer/><m:multiInstanceLoopCharacteristics/></m:task>');
  const before = await imported(source);
  expect((await writeBpmn(before)).xml).toBe(source);
  const added = putEdge(putRelation(before, "inputMap", "DataInputAssociation",
    [entity("owner", "work"), ...ends("boxA", "input")]), "inputMap");
  const saved = (await writeBpmn(putEdge(putRelation(added, "outputMap", "DataOutputAssociation",
    [entity("owner", "work"), ...ends("output", "boxB")]), "outputMap"))).xml;
  expect(saved).toMatch(/<m:property id="local"\/>\s*<m:dataInputAssociation[\s\S]*<\/m:dataOutputAssociation>\s*<m:humanPerformer/u);
  expect((await imported(saved)).document.relations[relationRef("outputMap")]!.endpoints)
    .toEqual([entity("owner", "work"), ...ends("output", "boxB")]);
  checkSchema(source, saved);
});

it("inserts after a final XML comment containing close-tag text", async () => {
  const source = fixture.replace("</m:process>", "<!-- </m:process> -->\n  </m:process>")
    .replace("</draw:BPMNPlane>", "<!-- </draw:BPMNPlane> --></draw:BPMNPlane>");
  const before = await imported(source);
  expect((await writeBpmn(before)).xml).toBe(source);
  const saved = (await writeBpmn(putShape(putRelation(putEntity(before, "extraTask", "Task"), "extra-content", "Content",
    [entity("parent", "p"), entity("child", "extraTask")]), "extraTask"))).xml;
  expect(saved).toContain("<!-- </m:process> -->");
  expect(saved).toContain("<!-- </draw:BPMNPlane> --><draw:BPMNShape");
  expect((await imported(saved)).document.entities[entityRef("extraTask")]).toBeDefined();
  checkSchema(source, saved);
});

it("resolves reference children in their own namespace and clears local drawing endpoint QNames", async () => {
  const source = fixture.replace('xmlns:extra="urn:extra"', 'xmlns:extra="urn:extra" xmlns:tn="urn:other"')
    .replace('<m:flowNodeRef>a</m:flowNodeRef>', '<m:flowNodeRef xmlns:tn="urn:example">tn:a</m:flowNodeRef>')
    .replace('<m:task id="a"/>', '<m:task id="a"><m:outgoing xmlns:tn="urn:example">tn:f</m:outgoing></m:task>')
    .replace('<m:task id="b"/>', '<m:task id="b" xmlns:tn="urn:example"><m:incoming>tn:f</m:incoming></m:task>')
    .replace('<m:textAnnotation', '<m:sequenceFlow id="f" sourceRef="a" targetRef="b"/><m:textAnnotation')
    .replace('</draw:BPMNPlane>', '<draw:BPMNEdge id="spare" xmlns:tn="urn:example" sourceElement="tn:a_di" targetElement="tn:b_di">' +
      '<path:waypoint x="10" y="20"/><path:waypoint x="40" y="20"/></draw:BPMNEdge></draw:BPMNPlane>');
  const before = await imported(source);
  expect((await writeBpmn(before)).xml).toBe(source);
  expect(Object.values(before.document.relations)).toContainEqual(expect.objectContaining({ type: "LaneMember",
    endpoints: [entity("lane", "lane"), entity("member", "a")] }));
  const saved = (await writeBpmn(dropEntity(before, "a"))).xml;
  expect(saved).not.toMatch(/tn:(?:a|a_di|f)\b/u);
  expect(saved).toContain('targetElement="tn:b_di"');
  expect((await imported(saved)).document.relations[relationRef("f")]).toBeUndefined();
  // flowNodeRef is an IDREF. The reader tolerates the qualified spelling,
  // and the save removes it along with the deleted target.
  checkSchema(source.replace(">tn:a</m:flowNodeRef>", ">a</m:flowNodeRef>"), saved);
});

it("refuses structural edits with qualified references and no definitions target namespace", async () => {
  const source = fixture.replace('targetNamespace="urn:example"', 'xmlns:tn="urn:example"')
    .replace('<m:flowNodeRef>a</m:flowNodeRef>', '<m:flowNodeRef>tn:a</m:flowNodeRef>');
  const before = await imported(source);
  expect((await writeBpmn(before)).xml).toBe(source);
  await expect(writeBpmn(dropEntity(before, "a"))).rejects.toThrow("definitions.targetNamespace");
});
