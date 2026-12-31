import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { occurrenceRef } from "@sentropic/diagram-core";
import { expect, it } from "vitest";
import { writeBpmn } from "../../src/editor/index.js";
import { createBpmnProject, planView, readBpmn, serializeView, sourceForBpmnView,
  type BpmnElement, type BpmnProject,
} from "../../src/views/index.js";

const shape = '<BPMNShape id="sub-di" bpmnElement="sub" isHorizontal = \'0\' isExpanded="true">';
const source = '<definitions><process id="p"><subProcess id="sub"><task id="child"/></subProcess><task id="t"/>' +
  '<sequenceFlow id="f" sourceRef="sub" targetRef="t"/></process>' +
  '<BPMNDiagram><BPMNPlane bpmnElement="p">' + shape +
  '<Bounds y="20" x = \' 10.5 \' width="90.0" height="60"/>' +
  '<BPMNLabel><Bounds x="12" y="15" width="30" height="10"/></BPMNLabel></BPMNShape>' +
  '<BPMNShape bpmnElement="child"><Bounds x="20" y="30" width="30" height="20"/></BPMNShape>' +
  '<BPMNEdge id="f-di" bpmnElement="f"><waypoint x="100.5" y="50"/><!-- retain -->' +
  '<waypoint x="125" y="50"/><BPMNLabel><Bounds x="102" y="51" width="30" height="15"/></BPMNLabel></BPMNEdge>' +
  '<BPMNShape bpmnElement="t"><Bounds x="125" y="30" width="30" height="40"/></BPMNShape>' +
  '</BPMNPlane></BPMNDiagram></definitions>';

type View = BpmnProject["views"][string];
const withView = (project: BpmnProject, view: View): BpmnProject =>
  ({ ...project, views: { ...project.views, [view.viewId]: view } });
const imported = async (xml: string) => createBpmnProject(await readBpmn(xml));

// V.ExactBoxes, V.ExactRoutes, V.Label, F.dc.Bounds.x, F.dc.Bounds.y,
// F.dc.Bounds.width, F.dc.Bounds.height, F.di.Edge.waypoint,
// F.bpmndi.BPMNShape.isHorizontal, F.bpmndi.BPMNShape.isExpanded.
it("writes edited shape and label boxes, bends, orientation and expansion in exact file units", async () => {
  const project = await imported(source);
  const [view] = Object.values(project.views);
  const sub = Object.values(view!.entityOccurrences).find(item => item.entity === "entity:sub")!;
  const flow = Object.values(view!.relationOccurrences)[0]!;
  const edited = withView(project, { ...view!, revision: 1,
    entityOccurrences: {
      ...view!.entityOccurrences,
      [sub.id]: { ...sub, geometry: { x: 11.5, y: 20.5, width: 90.5, height: 60.5 },
        labelBounds: { ...sub.labelBounds!, x: 12.5 }, orientation: "horizontal", expanded: false },
    },
    relationOccurrences: {
      ...view!.relationOccurrences,
      [flow.id]: { ...flow, waypoints: [{ x: 101.5, y: 50.5 }, flow.waypoints![1]!],
        labelBounds: { ...flow.labelBounds!, y: 51.5 } },
    },
  });
  const expected = source.replace("isHorizontal = '0' isExpanded=\"true\"", "isHorizontal = '1' isExpanded=\"false\"")
    .replace('y="20" x = \' 10.5 \' width="90.0" height="60"', 'y="20.5" x = \' 11.5 \' width="90.5" height="60.5"')
    .replace('x="12" y="15"', 'x="12.5" y="15"')
    .replace('x="100.5" y="50"', 'x="101.5" y="50.5"')
    .replace('x="102" y="51"', 'x="102" y="51.5"');
  const { xml } = await writeBpmn(edited);
  expect(xml).toBe(expected);
  const reopened = await imported(xml);
  const reopenedView = reopened.views[view!.viewId]!;
  expect(reopenedView.entityOccurrences[sub.id]).toEqual(edited.views[view!.viewId]!.entityOccurrences[sub.id]);
  expect(reopenedView.relationOccurrences[flow.id]).toEqual(edited.views[view!.viewId]!.relationOccurrences[flow.id]);
  const opened = withView(reopened, { ...reopenedView, entityOccurrences: {
    ...reopenedView.entityOccurrences, [sub.id]: { ...reopenedView.entityOccurrences[sub.id]!, expanded: true },
  } });
  expect((await writeBpmn(opened)).xml).toBe(expected.replace('isExpanded="false"', 'isExpanded="true"'));
});

it("keeps a temporary reading fold out of the saved bytes", async () => {
  const project = await imported(source);
  const view = Object.values(project.views)[0]!;
  const drawing = sourceForBpmnView(project, view.viewId);
  const opts = { title: "Example", prefix: "reader-" };
  const expanded = serializeView(await planView(drawing, opts));
  const folded = serializeView(await planView(drawing, { ...opts, collapsed: ["sub"] }));
  expect(folded).not.toBe(expanded);
  expect((await writeBpmn(project)).xml).toBe(source);
});

it("adds and removes bends without changing the other placements or comments", async () => {
  const project = await imported(source);
  const view = Object.values(project.views)[0]!;
  const flow = Object.values(view.relationOccurrences)[0]!;
  const [from, to] = flow.waypoints!;
  const bends = (current: BpmnProject, currentView: View, points: NonNullable<typeof flow.waypoints>) =>
    withView(current, { ...currentView, relationOccurrences: {
      ...currentView.relationOccurrences, [flow.id]: { ...currentView.relationOccurrences[flow.id]!, waypoints: points },
    } });
  const added = await writeBpmn(bends(project, view, [from!, { x: 113.5, y: 51.5 }, to!]));
  expect(added.xml).toBe(source.replace('<waypoint x="125" y="50"/>',
    '<waypoint x="113.5" y="51.5"/><waypoint x="125" y="50"/>'));
  const reopened = await imported(added.xml);
  expect((await writeBpmn(bends(reopened, reopened.views[view.viewId]!, [from!, to!]))).xml).toBe(source);
});

it("names the placement when a non-finite box cannot be written", async () => {
  const project = await imported(source);
  const view = Object.values(project.views)[0]!;
  const sub = Object.values(view.entityOccurrences)[0]!;
  const edited = withView(project, { ...view, entityOccurrences: {
    ...view.entityOccurrences, [sub.id]: { ...sub, geometry: { ...sub.geometry, x: Infinity } },
  } });
  await expect(writeBpmn(edited)).rejects.toThrow("views." + view.viewId + ".entityOccurrences." + sub.id + ".geometry.x");
});

it("names the invalid dimension even when a later position is also edited", async () => {
  const project = await imported(source);
  const view = Object.values(project.views)[0]!;
  const sub = Object.values(view.entityOccurrences)[0]!;
  const edited = withView(project, { ...view, entityOccurrences: {
    ...view.entityOccurrences, [sub.id]: { ...sub, geometry: { ...sub.geometry, width: -0.5 },
      labelBounds: { ...sub.labelBounds!, x: 12.5 } },
  } });
  await expect(writeBpmn(edited)).rejects.toThrow("views." + view.viewId + ".entityOccurrences." + sub.id + ".geometry.width");
});

it("records explicit direction and closing when the original shape had neither flag", async () => {
  const originalTag = '<BPMNShape id="sub-di" bpmnElement="sub">';
  const xml = source.replace(shape, originalTag);
  const project = await imported(xml);
  const view = Object.values(project.views)[0]!;
  const sub = Object.values(view.entityOccurrences)[0]!;
  const edited = withView(project, { ...view, entityOccurrences: {
    ...view.entityOccurrences, [sub.id]: { ...sub, orientation: "vertical", expanded: false },
  } });
  expect((await writeBpmn(edited)).xml).toBe(xml.replace(originalTag,
    '<BPMNShape id="sub-di" bpmnElement="sub" isHorizontal="false" isExpanded="false">'));
});

it("keeps anonymous model items after a route grows", async () => {
  const process = /<process[\s\S]*?<\/process>/u.exec(source)![0];
  const xml = source.replace(process, "").replace("</definitions>", process.replace("</process>", "<task/></process>") + "</definitions>");
  const project = await imported(xml);
  const view = Object.values(project.views)[0]!;
  const flow = Object.values(view.relationOccurrences)[0]!;
  const edited = withView(project, { ...view, relationOccurrences: {
    ...view.relationOccurrences, [flow.id]: { ...flow, waypoints: [...flow.waypoints!, { x: 130.5, y: 50 }] },
  } });
  expect((await writeBpmn(edited)).xml).toBe(xml.replace('<waypoint x="125" y="50"/>',
    '<waypoint x="125" y="50"/><waypoint x="130.5" y="50"/>'));
});

const kit = process.env.BPMN_CONFORMITY_DIR;
const local = (element: BpmnElement) => element.name.split(":").at(-1);
const children = (file: Awaited<ReturnType<typeof readBpmn>>, parent: BpmnElement, name: string) =>
  parent.content.flatMap(index => typeof index === "number" && local(file.elements[index]!) === name ? [file.elements[index]!] : []);

// BPMN Model Interchange Working Group reference files, CC BY 3.0 Unported.
it.skipIf(!kit)("moves one shape in each MIWG diagram and changes only its coordinates and those of its links", async () => {
  const folder = join(kit!, "miwg/reference");
  const files = readdirSync(folder).filter(name => name.endsWith(".bpmn")).sort();
  let moved = 0, links = 0;
  for (const filename of files) {
    const xml = readFileSync(join(folder, filename), "utf8");
    const file = await readBpmn(xml);
    const project = await createBpmnProject(file);
    const views = Object.values(project.views);
    for (const [index, diagram] of file.diagrams.entries()) {
      const view = views[index]!;
      const occurrences = Object.values(view.entityOccurrences);
      const edges = Object.values(view.relationOccurrences).filter(edge => edge.waypoints?.length);
      const chosen = occurrences.find(occurrence => edges.some(edge =>
        edge.endpoints.some(end => end.occurrence === occurrence.id && ["source", "target"].includes(end.role)))) ?? occurrences[0]!;
      const placement = diagram.occurrences.find(occurrence => occurrenceRef("di-" + occurrence.element) === chosen.id)!;
      const box = children(file, file.elements[placement.element]!, "Bounds")[0]!;
      const expectedEdits: { element: BpmnElement; x: number }[] = [{ element: box, x: chosen.geometry.x + 0.5 }];
      const adjusted = { ...view.relationOccurrences };
      for (const edge of edges) {
        const start = edge.endpoints.some(end => end.role === "source" && end.occurrence === chosen.id);
        const end = edge.endpoints.some(end => end.role === "target" && end.occurrence === chosen.id);
        if (!start && !end) continue;
        const di = diagram.occurrences.find(occurrence => occurrenceRef("di-" + occurrence.element) === edge.id)!;
        const points = children(file, file.elements[di.element]!, "waypoint");
        const waypoints = edge.waypoints!.map((point, at) => {
          if (!(start && at === 0 || end && at === points.length - 1)) return point;
          expectedEdits.push({ element: points[at]!, x: point.x + 0.5 });
          return { ...point, x: point.x + 0.5 };
        });
        adjusted[edge.id] = { ...edge, waypoints };
        links++;
      }
      const next = withView(project, { ...view, relationOccurrences: adjusted, entityOccurrences: {
        ...view.entityOccurrences, [chosen.id]: { ...chosen, geometry: { ...chosen.geometry, x: chosen.geometry.x + 0.5 } },
      } });
      const saved = await writeBpmn(next);
      let expected = xml;
      for (const { element, x } of expectedEdits.sort((a, b) => b.element.start - a.element.start)) {
        const tag = xml.slice(element.start, element.end);
        expected = expected.slice(0, element.start) +
          tag.replace(/(\sx\s*=\s*["']\s*)[^"'\s]+/u, (_, prefix: string) => prefix + x) +
          expected.slice(element.end);
      }
      if (saved.encodingChanged) expected = expected.replace(
        /^(\uFEFF?<\?xml[^?]+encoding\s*=\s*["'])[^"']+/u, "$1UTF-8");
      expect(saved.xml, filename + "#" + index).toBe(expected);
      moved++;
    }
  }
  expect(moved).toBe(27);
  expect(links).toBeGreaterThan(0);
  console.info(moved + " moved MIWG shapes, " + links + " adjusted authored links");
}, 500_000);

it("removes a bend with its own namespace declaration", async () => {
  const bend = '<d:waypoint xmlns:d="http://www.omg.org/spec/DD/20100524/DI" x="130" y="50"/>';
  const original = source.replace("<BPMNLabel><Bounds x=\"102\"", bend + "<BPMNLabel><Bounds x=\"102\"");
  const project = await imported(original);
  const view = Object.values(project.views)[0]!;
  const flow = Object.values(view.relationOccurrences)[0]!;
  const edited = withView(project, { ...view, relationOccurrences: {
    ...view.relationOccurrences, [flow.id]: { ...flow, waypoints: flow.waypoints!.slice(0, 2) },
  } });
  expect((await writeBpmn(edited)).xml).toBe(source);
});

it.each(["shape", "edge"] as const)("adds the first bounds for a %s label", async kind => {
  const original = source.replace(/<BPMNLabel>[\s\S]*?<\/BPMNLabel>/gu, "");
  const project = await imported(original);
  const view = Object.values(project.views)[0]!;
  const labelBounds = { x: 4.5, y: 5.5, width: 30, height: 12 };
  const edited = kind === "shape"
    ? withView(project, { ...view, entityOccurrences: {
      ...view.entityOccurrences, [Object.values(view.entityOccurrences)[0]!.id]: {
        ...Object.values(view.entityOccurrences)[0]!, labelBounds,
      },
    } })
    : withView(project, { ...view, relationOccurrences: {
      ...view.relationOccurrences, [Object.values(view.relationOccurrences)[0]!.id]: {
        ...Object.values(view.relationOccurrences)[0]!, labelBounds,
      },
    } });
  const { xml } = await writeBpmn(edited);
  const label = '<BPMNLabel><Bounds x="4.5" y="5.5" width="30" height="12"/></BPMNLabel>';
  expect(xml).toBe(kind === "shape" ? original.replace("</BPMNShape>", label + "</BPMNShape>") :
    original.replace("</BPMNEdge>", label + "</BPMNEdge>"));
});

it("adds bounds inside an existing empty label", async () => {
  const original = source.replace(/<BPMNLabel>[\s\S]*?<\/BPMNLabel>/u, "<BPMNLabel/>");
  const project = await imported(original), view = Object.values(project.views)[0]!;
  const sub = Object.values(view.entityOccurrences)[0]!;
  const edited = withView(project, { ...view, entityOccurrences: {
    ...view.entityOccurrences, [sub.id]: { ...sub, labelBounds: { x: 1, y: 2, width: 3, height: 4 } },
  } });
  expect((await writeBpmn(edited)).xml).toBe(original.replace("<BPMNLabel/>",
    '<BPMNLabel><Bounds x="1" y="2" width="3" height="4"/></BPMNLabel>'));
});
