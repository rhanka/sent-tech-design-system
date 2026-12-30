import { createView, occurrenceRef, viewRef, type SemanticDocument } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { atlasDrawing } from "../editor/action-fixture.js";
import { setup } from "../editor/session-fixture.js";
import { distanceToSegment } from "../../src/geometry.js";
import { layoutNames, missingLayoutData, notationNames } from "../../src/views/choices.js";
import { drawing } from "../../src/views/host.js";
import { planView, projectGraph, readBpmn, sourceForView, type DocumentSource, type Graph, type LayoutId, type NotationId } from "../../src/views/index.js";
import { erdDocument } from "../../src/views/fixtures/examples.js";
import { portraitArchitecture } from "../../src/views/layouts/dossierPortrait.js";

const layoutIds = Object.keys(layoutNames) as LayoutId[];
const notationIds = Object.keys(notationNames) as NotationId[];
const options = { title: "Publishing", prefix: "choices-" };

async function content(): Promise<DocumentSource> {
  const { project, input, output } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input] }).status).toBe("accepted");
  const document = editor.scene.document;
  // Supply both date and message order as projection data for the matrix.
  return { ...editor.scene, document: { ...document,
    entities: Object.fromEntries(Object.entries(document.entities).map(([id, entity], i) =>
      [id, entity.type !== "node" ? entity :
        { ...entity, attributes: { ...entity.attributes, createdAt: { kind: "date", value: "2026-12-01T00:0" + i + ":00Z" } } }])),
    relations: Object.fromEntries(Object.entries(document.relations).map(([id, relation], i) =>
      [id, { ...relation, attributes: { ...relation.attributes, step: { kind: "quantity", value: i, unit: "index" } } }])),
  } };
}

function tables() {
  const document = erdDocument as unknown as SemanticDocument, viewId = viewRef("orders");
  const view = { ...createView({ viewId, semanticDocumentId: document.documentId }),
    entityOccurrences: Object.fromEntries(Object.values(document.entities).map((entity, index) => {
      const id = occurrenceRef(entity.id.slice("entity:".length));
      return [id, { id, entity: entity.id, geometry: { x: index * 320, y: 24, width: 280, height: 180 } }];
    })),
  };
  return sourceForView({ document, views: { [viewId]: view } }, viewId);
}

describe.each(layoutIds)("retained %s", layout => {
  it.each(notationIds)("draws with %s when its prerequisite is present", async notation => {
    const source = layout === "erd" || layout === "class" ? tables() : await content();
    const input = { ...source, closed: [], authored: { ...source.authored, choice: { layout, notation, editorRendering: true as const } } };
    const graph = projectGraph(input);
    expect(missingLayoutData(layout, graph, layout === "file")).toBeUndefined();
    const plan = await planView(input, options);
    expect(plan.facts.boxes.map(box => box.id).sort()).toEqual(graph.cards.map(card => card.id).sort());
    expect(plan.width).toBeGreaterThan(0);
    expect(plan.height).toBeGreaterThan(0);
    expect(plan.facts.boxes.every(box => Number.isFinite(box.rect.x) && Number.isFinite(box.rect.y))).toBe(true);
    if (layout === "file") {
      const anchor = graph.cards.find(card => card.manual)!;
      expect(plan.facts.boxes.find(box => box.id === anchor.id)?.rect).toMatchObject({ x: anchor.manual!.x, y: anchor.manual!.y });
    }
    const view = input.view!;
    const editable = drawing({ ...input, view: { ...view, relationOccurrences: Object.fromEntries(
      Object.entries(view.relationOccurrences).map(([id, link]) => [id, { ...link, label: "Approval" }]),
    ) } }, { ...options, containerWidth: 358 }, undefined, false, true, true);
    expect(editable.facts.boxes.map(box => box.id).sort()).toEqual(graph.cards.map(card => card.id).sort());
    const labelled = editable.facts.links.filter(link => link.label);
    if (Object.keys(view.relationOccurrences).length) expect(labelled.length).toBeGreaterThan(0);
    for (const { label, points } of labelled) {
      const { x, y, width, height } = label!.box;
      const middle = { x: x + width / 2, y: y + height / 2 };
      expect(Math.min(...points.slice(1).map((point, i) => distanceToSegment(middle, points[i]!, point)))).toBeCloseTo(0);
    }
  });
});

it("uses the dossier's two-card portrait rows instead of stacking phone steps", async () => {
  const graph: Graph = {
    cards: [{ id: "review", type: "task", title: "Review" }, { id: "publish", type: "task", title: "Publish" }],
    links: [{ id: "next", from: "review", to: "publish", type: "flow" }],
  };
  const phone = { ...options, layout: "architecture", notation: "atlas", containerWidth: 390 } as const;
  const [first, second] = (await planView(graph, phone)).facts.boxes;
  expect(first!.rect.y).not.toBe(second!.rect.y);

  const portrait = { ...phone, portraitLayout: portraitArchitecture };
  for (const plan of [await planView(graph, portrait), drawing(graph, portrait)]) {
    const [left, right] = plan.facts.boxes;
    expect(left!.rect.y).toBe(right!.rect.y);
    expect(left!.rect.x + left!.rect.width).toBeLessThan(right!.rect.x);
  }
});

it("uses supplied BPMN anchors for native paint and preserves the imported coordinates", async () => {
  const bounds = (id: string, x: number, y: number, width: number, height: number) =>
    `<BPMNShape bpmnElement="${id}"><Bounds x="${x}" y="${y}" width="${width}" height="${height}"/></BPMNShape>`;
  const file = await readBpmn(`<definitions><process id="process"><laneSet>
    <lane id="lane-a"><flowNodeRef>a</flowNodeRef></lane>
    <lane id="lane-b"><flowNodeRef>b</flowNodeRef></lane>
    </laneSet><task id="a" name="Review"/><task id="b" name="Publish"/></process>
    <collaboration id="collab"><participant id="pool" processRef="process"/></collaboration>
    <BPMNDiagram><BPMNPlane bpmnElement="collab">
      ${bounds("pool", 0, 0, 440, 240)}${bounds("lane-a", 40, 0, 400, 120)}
      ${bounds("lane-b", 40, 120, 400, 120)}${bounds("a", 110, 25, 130, 70)}${bounds("b", 250, 150, 130, 70)}
    </BPMNPlane></BPMNDiagram></definitions>`);
  const imported = [...file.positions.boxes];
  const plan = await planView(file, { ...options, layout: "file", notation: "bpmn" });
  const box = (id: string) => plan.facts.boxes.find(box => box.id === id)!.rect;
  expect(box("a")).toEqual(file.positions.boxes.get("a"));
  expect(box("b")).toEqual(file.positions.boxes.get("b"));
  expect(box("lane-b").y).toBe(box("lane-a").y + box("lane-a").height);
  expect([...file.positions.boxes]).toEqual(imported);
});
