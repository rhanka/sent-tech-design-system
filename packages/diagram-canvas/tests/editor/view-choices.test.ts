import { expect, it } from "vitest";
import { occurrenceRef, relationRef } from "@sentropic/diagram-core";
import { EDITOR_ACTIONS, migrateProject } from "../../src/editor/core/index.js";
import { planView } from "../../src/views/index.js";
import { archimateDrawing, atlasDrawing } from "./action-fixture.js";
import { setup } from "./session-fixture.js";
import { architecture } from "../../src/views/layouts/architecture.js";
import { viewLabels } from "../../src/views/labels.js";
import { archimate } from "../../src/views/notations/archimate.js";
import { atlas } from "../../src/views/notations/atlas.js";
import { createBpmn } from "../../src/views/notations/bpmn.js";
import { simple } from "../../src/views/notations/simple.js";
import type { RoutedLink } from "../../src/views/model.js";
import { planScene } from "../../src/views/scene.js";
import { DiagramViewHost, drawing, sourceForView } from "../../src/views/host.js";
import { bundle, KEYBOARD_MOVE_STEP } from "../../src/editor/controller.js";

const options = { title: "Publishing", prefix: "choice-" };
const allowedActions = EDITOR_ACTIONS;

const french = viewLabels("fr");
it.each([atlas, archimate(french), createBpmn(undefined, french.openCall), simple])("reserves a straight, labelled connector in $id", adapter => {
  const graph = {
    cards: ["source", "target"].map((id, i) => ({ id, type: "task", title: id,
      authored: { x: i * 396, y: 0, width: 340, height: 176 } })),
    links: [{ id: "hand-off", from: "source", to: "target", type: "flow", label: "Manuscrit" }],
  };
  const input = { ...options, adapter, layout: architecture, labels: french, label: 42 };
  const reader = planScene(graph, input), editor = planScene(graph, { ...input, editable: true });
  const [source, target] = editor.facts.boxes;
  const { points, label } = editor.facts.links[0]!;
  const seat = label!.box;
  expect(label!.lines).toEqual(["Manuscrit"]);
  expect(target!.rect.x).toBeGreaterThan(reader.facts.boxes[1]!.rect.x);
  expect(points.every(point => point.y === points[0]!.y)).toBe(true);
  expect(seat.y + seat.height / 2).toBeCloseTo(points[0]!.y);
  expect(seat.x).toBeGreaterThan(source!.rect.x + source!.rect.width);
  expect(seat.x + seat.width).toBeLessThan(target!.rect.x);
});

it("projects a generic directed link as an ArchiMate directed association in the editor", () => {
  const id = relationRef("hand-off");
  const route: RoutedLink = { link: { id, from: "source", to: "target", type: "link", authored: { originals: [id],
    relation: { id, profile: "generic@2", type: "link", endpoints: [], attributes: {} } } },
  points: [{ x: 0, y: 0 }, { x: 180, y: 0 }] };
  expect(archimate(french, true).arrows([route]).get(id)?.heads).toHaveLength(1);
  expect(archimate(french).arrows([route]).get(id)?.heads).toHaveLength(0);
});

it.each([false, true])("switches notation in one undo step without changing the document or pack (ArchiMate: %s)", async archimate => {
  const { project } = archimate ? { project: archimateDrawing() } : atlasDrawing();
  const editor = await setup(project, undefined, { allowedActions }).open();
  const start = editor.snapshot(), permissions = EDITOR_ACTIONS.map(action => editor.can(action));
  for (const notation of ["bpmn", "simple", archimate ? "archimate" : "atlas"] as const) {
    expect(editor.perform({ kind: "set-notation", notation }).status).toBe("accepted");
    expect(editor.snapshot().project.document).toEqual(start.project.document);
    expect(editor.snapshot().project.views).toEqual(start.project.views);
    expect(editor.snapshot().project.placements).toEqual(start.project.placements);
    expect(EDITOR_ACTIONS.map(action => editor.can(action))).toEqual(permissions);
    await expect(planView(editor.scene, options)).resolves.toBeDefined();
  }
  expect(editor.snapshot().sequence).toBe(3);
  expect(editor.undo().status).toBe("accepted");
  expect(editor.scene.authored.choice?.notation).toBe("simple");
  expect(editor.redo().status).toBe("accepted");
  expect(editor.scene.authored.choice?.notation).toBe(archimate ? "archimate" : "atlas");
});

it("restores per-layout positions, bends, pins and view heads after switching and reopening", async () => {
  const { project, viewId, second, grandchildOcc, output, input } = atlasDrawing();
  const seed = await setup(project, undefined, { allowedActions }).open();
  expect(seed.perform({ kind: "connect", type: "link", ends: [output, input] }).status).toBe("accepted");
  const seeded = seed.snapshot().project;
  const view = seeded.views[viewId]!;
  const link = Object.values(view.relationOccurrences)[0]!;
  const startProject = { ...seeded, views: { ...seeded.views, [viewId]: { ...view,
    relationOccurrences: { ...view.relationOccurrences, [link.id]: { ...link, waypoints: [] } },
  } } };
  const { storage, open } = setup(startProject, undefined, { allowedActions, activeViewId: viewId });
  const editor = await open();
  const start = editor.snapshot();
  const initialPlan = await planView(editor.scene, options);
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  expect(editor.snapshot().project.views[viewId]!.relationOccurrences[link.id]!.waypoints).toBeUndefined();
  expect(editor.nudge(grandchildOcc, "ArrowRight").status).toBe("accepted");
  const moved = await planView(editor.scene, options);
  const workflow = editor.snapshot().project.views[viewId];
  expect(editor.perform({ kind: "set-layout", layout: "architecture" }).status).toBe("accepted");
  expect(editor.snapshot().project.views[viewId]).toEqual(startProject.views[viewId]);
  expect(editor.snapshot().project.placements).toEqual(startProject.placements);
  expect(await planView(editor.scene, options)).toEqual(initialPlan);
  expect(editor.undo().status).toBe("accepted");
  expect(await planView(editor.scene, options)).toEqual(moved);
  expect(editor.redo().status).toBe("accepted");
  const saved = await editor.save();
  expect(saved.status).toBe("saved");
  const reopened = await setup(editor.snapshot().project, storage, { allowedActions, activeViewId: viewId }).open();
  expect(reopened.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  expect(reopened.snapshot().project.views[viewId]).toEqual(workflow);
  expect(reopened.snapshot().project.document).toEqual(startProject.document);
  expect(reopened.snapshot().head.viewHeads[second]).toBe(start.head.viewHeads[second]);
  expect(await planView(reopened.scene, options)).toEqual(moved);
});

it.each(["drag", "nudge"])("starts the first %s at the displayed Workflow coordinates", async gesture => {
  const { project, viewId, output, input } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input],
    label: "Publication and distribution of the manuscript" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  const rendered = (editable: boolean) => {
    const scene = editor.scene;
    const { editorRendering: _editorRendering, ...choice } = scene.authored.choice!;
    return drawing({ ...scene, authored: { ...scene.authored, choice } }, options, undefined, false, true, editable);
  };
  const reader = rendered(false), shown = rendered(true);
  const card = shown.facts.boxes.find(box => !box.container &&
    reader.facts.boxes.some(other => other.id === box.id && other.rect.x !== box.rect.x))!;
  expect(card).toBeDefined();
  const id = occurrenceRef(card.id.slice("occurrence:".length));
  if (gesture === "drag") {
    expect(editor.beginMove([id], 1, { x: 0, y: 0 }).status).toBe("started");
    expect(editor.finishMove(1, { x: KEYBOARD_MOVE_STEP, y: 0 }).status).toBe("accepted");
  } else expect(editor.nudge(id, "ArrowRight").status).toBe("accepted");
  const expected = { x: card.rect.x + KEYBOARD_MOVE_STEP, y: card.rect.y };
  expect(editor.snapshot().project.views[viewId]!.entityOccurrences[card.id]!.geometry).toMatchObject(expected);
  expect(rendered(true).facts.boxes.find(box => box.id === card.id)!.rect).toMatchObject(expected);
});

it("nudges from the visible Workflow position when another group is collapsed", async () => {
  const { project, viewId, groupOcc, siblingOcc, output, input } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input],
    label: "Publication and distribution of the manuscript" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  const position = () => drawing(editor.scene, options, undefined, false, true, true)
    .facts.boxes.find(box => box.id === siblingOcc)!.rect;
  const expanded = position();
  expect(editor.fold([groupOcc]).status).toBe("accepted");
  const shown = position();
  expect(shown.y).not.toBe(expanded.y);
  expect(editor.nudge(siblingOcc, "ArrowRight").status).toBe("accepted");
  const expected = { x: shown.x + KEYBOARD_MOVE_STEP, y: shown.y };
  expect(editor.snapshot().project.views[viewId]!.entityOccurrences[siblingOcc]!.geometry).toMatchObject(expected);
  expect(position()).toMatchObject(expected);
});

it("uses reader Tree rendering for a choice with no editable rendering history", async () => {
  const { project, viewId, output, input } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input], label: "Publication" }).status).toBe("accepted");
  const scene = sourceForView(editor.snapshot().project, viewId);
  const { choice: _choice, ...authored } = scene.authored;
  const plain = { ...scene, authored };
  const chosen = { ...scene, authored: { ...authored, choice: { layout: "tree", notation: "atlas" } as const } };
  expect(await planView(chosen, options)).toEqual(await planView(plain, { ...options, layout: "tree" }));
  const host = new DiagramViewHost(() => {});
  expect(host.render({ ...options, scene: chosen }).plan)
    .toEqual(host.render({ ...options, layout: "tree", scene: plain }).plan);
});

it("replays the editable drawing of a saved choice in both read-only renderers", async () => {
  const { project, viewId, output, input } = atlasDrawing();
  const { open, storage } = setup(project);
  const editor = await open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input],
    label: "Publication and distribution of the manuscript" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-notation", notation: "archimate" }).status).toBe("accepted");
  const shown = drawing(editor.scene, options, undefined, false, true, true);
  expect((await editor.save()).status).toBe("saved");
  const reopened = await setup(editor.snapshot().project, storage, { activeViewId: viewId }).open();
  const host = new DiagramViewHost(() => {});
  expect(host.render({ ...options, scene: reopened.scene }).plan).toEqual(shown);
  const staticPlan = await planView(reopened.scene, options);
  expect(staticPlan.facts).toEqual(shown.facts);
  const savedArrow = shown.facts.links[0]!;
  expect(savedArrow.label).toBeDefined();
  expect(staticPlan.root.children!.filter(s => !s.attrs["data-card"]))
    .toEqual(shown.root.children!.filter(s => !s.attrs["data-card"]));
});

it("keeps original Architecture coordinates when a saved Workflow view is moved first", async () => {
  const { project, viewId, siblingOcc } = atlasDrawing();
  const start = migrateProject(project);
  const workflow = { ...start, settings: { ...start.settings, [viewId]: { ...start.settings[viewId]!, layout: "workflow" as const } } };
  const { open, storage } = setup(workflow, undefined, { activeViewId: viewId });
  const editor = await open();
  const geometry = (session: typeof editor) => session.snapshot().project.views[viewId]!.entityOccurrences[siblingOcc]!.geometry;
  const original = geometry(editor);
  expect(editor.nudge(siblingOcc, "ArrowRight")).toMatchObject({ status: "accepted" });
  const moved = geometry(editor);
  expect(moved.x).not.toBe(original.x);
  expect((await editor.save()).status).toBe("saved");
  const reopened = await setup(editor.snapshot().project, storage, { activeViewId: viewId }).open();
  expect(reopened.perform({ kind: "set-layout", layout: "architecture" }).status).toBe("accepted");
  expect(geometry(reopened)).toEqual(original);
  expect(reopened.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  expect(geometry(reopened)).toEqual(moved);
});

it("restores existing Architecture locks when a Workflow card is added and moved before the first switch", async () => {
  const { project, viewId, grandchildOcc } = atlasDrawing();
  const start = migrateProject(project);
  const workflow = { ...start, settings: { ...start.settings, [viewId]: { ...start.settings[viewId]!, layout: "workflow" as const } } };
  const editor = await setup(workflow, undefined, { activeViewId: viewId }).open();
  const at = { x: 226, y: 698 };
  expect(editor.perform({ kind: "add", type: "node", name: "Archive", at }).status).toBe("accepted");
  const snapshot = editor.snapshot();
  const added = Object.values(snapshot.project.views[viewId]!.entityOccurrences)
    .find(occurrence => !workflow.views[viewId]!.entityOccurrences[occurrence.id])!.id;
  expect(editor.nudge(added, "ArrowRight").status).toBe("accepted");
  expect(editor.nudge(grandchildOcc, "ArrowRight").status).toBe("accepted");
  expect(editor.perform({ kind: "set-layout", layout: "architecture" }).status).toBe("accepted");
  const restored = editor.snapshot().project;
  expect(restored.views[viewId]!.entityOccurrences[added]!.geometry).toMatchObject(at);
  expect(restored.placements[viewId]).toEqual(start.placements[viewId]);
});

it("reserves editable connector spacing before the editor is opened", async () => {
  const { project, viewId, output, input } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "connect", type: "link", ends: [output, input],
    label: "Publication and distribution of the manuscript" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-notation", notation: "archimate" }).status).toBe("accepted");
  const { scene, binding } = setup(editor.snapshot().project, undefined, { activeViewId: viewId });
  const { editorRendering: _editorRendering, ...choice } = scene.authored.choice!;
  const source = { ...scene, authored: { ...scene.authored, choice } };
  const host = new DiagramViewHost(() => {});
  const editing = { enabled: true, binding, load: async () => bundle(binding.profile) };
  const frame = host.render({ ...options, scene: source, editing });
  const editable = drawing(source, options, undefined, false, true, true);
  expect(editable.facts.links).toHaveLength(1);
  expect(host.render({ ...options, scene: source }).plan!.facts.links).not.toEqual(editable.facts.links);
  expect(frame.plan!.facts.links).toEqual(editable.facts.links);
});

it("seeds Architecture from the original placement of a card added in Workflow", async () => {
  const { project, viewId } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  const at = { x: 226, y: 698 };
  expect(editor.perform({ kind: "add", type: "node", name: "Archive", at }).status).toBe("accepted");
  const snapshot = editor.snapshot();
  const geometry = snapshot.project.views[viewId]!.entityOccurrences[snapshot.change!.affected[0]!]!;
  expect(editor.nudge(geometry.id, "ArrowRight").status).toBe("accepted");
  expect(editor.perform({ kind: "set-layout", layout: "architecture" }).status).toBe("accepted");
  expect(editor.snapshot().project.views[viewId]!.entityOccurrences[geometry.id]!.geometry).toMatchObject(at);
});

it("keeps the displayed size of a Workflow card when its Architecture box is larger", async () => {
  const { project, viewId, siblingOcc } = atlasDrawing();
  const view = project.views[viewId]!;
  const original = view.entityOccurrences[siblingOcc]!;
  const occurrence = { ...original, geometry: { ...original.geometry, width: 600, height: 300 } };
  const scene = { ...project, views: { ...project.views, [viewId]: {
    ...view, entityOccurrences: { ...view.entityOccurrences, [siblingOcc]: occurrence },
  } } };
  const editor = await setup(scene).open();
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  const box = () => drawing(editor.scene, options, undefined, false, true, true)
    .facts.boxes.find(entry => entry.id === siblingOcc)!.rect;
  const before = box();
  expect(before.width).toBeLessThan(occurrence.geometry.width);
  expect(editor.nudge(siblingOcc, "ArrowDown").status).toBe("accepted");
  expect(box()).toEqual({ ...before, y: before.y + KEYBOARD_MOVE_STEP });
});

it("moves a Workflow subtree without authoring any dimensions from the computed frame", async () => {
  const { project, viewId, groupOcc, childOcc, copy } = atlasDrawing();
  const editor = await setup(project).open();
  expect(editor.perform({ kind: "set-layout", layout: "workflow" }).status).toBe("accepted");
  const before = editor.snapshot().project.views[viewId]!.entityOccurrences;
  const shown = drawing(editor.scene, options, undefined, false, true, true);
  const box = (id: string) => shown.facts.boxes.find(entry => entry.id === id)!.rect;
  expect(box(groupOcc).height).not.toBe(before[groupOcc]!.geometry.height);
  expect(editor.nudge(groupOcc, "ArrowDown").status).toBe("accepted");
  const moved = editor.snapshot().project.views[viewId]!.entityOccurrences;
  for (const id of [groupOcc, childOcc, copy]) {
    expect(moved[id]!.geometry).toEqual({ ...before[id]!.geometry, x: box(id).x, y: box(id).y + KEYBOARD_MOVE_STEP });
  }
  const after = drawing(editor.scene, options, undefined, false, true, true);
  for (const id of [groupOcc, childOcc]) {
    const { width, height } = box(id);
    expect(after.facts.boxes.find(entry => entry.id === id)!.rect).toMatchObject({ width, height });
  }
});

it("refuses unavailable layouts with localized reasons and guards view permissions", async () => {
  const { project } = atlasDrawing();
  const editor = await setup(project, undefined, { allowedActions, coverage: "local-only" }).open({ locale: "fr" });
  const start = editor.snapshot();
  for (const [layout, code, message] of [
    ["timeline", "dates", "Dates requises."],
    ["sequence", "message-order", "Ordre des messages requis."],
    ["class", "rows", "Lignes de champs requises."],
    ["erd", "rows", "Lignes de champs requises."],
    ["file", "file-positions", "Positions du fichier requises."],
  ] as const) {
    const reason = { code, message };
    expect(editor.viewChoices().layouts.find(option => option.value === layout)?.reason).toEqual(reason);
    expect(editor.perform({ kind: "set-layout", layout })).toMatchObject({ status: "refused", reason });
  }
  expect(editor.snapshot()).toEqual(start);
  expect(editor.perform({ kind: "set-notation", notation: "bpmn" }).status).toBe("accepted");
  expect(editor.can("connect")).toBe(false);
  const restricted = await setup(migrateProject(project), undefined, { allowedActions: ["move"] }).open();
  expect(restricted.perform({ kind: "set-layout", layout: "workflow" })).toMatchObject({ reason: { code: "denied" } });
});

it("offers saved file positions and reopens a view saved in file layout with BPMN paint", async () => {
  const fixture = atlasDrawing(), { viewId, grandchildOcc } = fixture;
  const project = migrateProject(fixture.project);
  const placement = project.placements[viewId]!;
  const boxes = Object.fromEntries(Object.values(project.views[viewId]!.entityOccurrences).map(occ =>
    [occ.id, { ...occ.geometry, x: occ.geometry.x + 80 }]));
  const start = { ...project, settings: { ...project.settings, [viewId]: { ...project.settings[viewId]!,
    inactive: { file: { boxes, bends: {}, placement: { ...placement, locks: {} } } },
  } } };
  const { storage, open } = setup(start, undefined, { allowedActions, activeViewId: viewId });
  const editor = await open();
  expect(editor.viewChoices().layouts.find(option => option.value === "file")?.reason).toBeUndefined();
  expect(editor.perform({ kind: "set-layout", layout: "file" }).status).toBe("accepted");
  expect(editor.perform({ kind: "set-notation", notation: "bpmn" }).status).toBe("accepted");
  expect((await editor.save()).status).toBe("saved");
  const reopened = await setup(editor.snapshot().project, storage, { allowedActions, activeViewId: viewId }).open();
  expect(reopened.scene.authored.choice).toMatchObject({ layout: "file", notation: "bpmn" });
  const plan = await planView(reopened.scene, options);
  expect(plan.facts.boxes.find(box => box.id === grandchildOcc)?.rect).toMatchObject({ x: boxes[grandchildOcc]!.x });
  expect(reopened.snapshot().project.document).toEqual(project.document);
});
