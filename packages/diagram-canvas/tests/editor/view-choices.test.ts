import { expect, it } from "vitest";
import { EDITOR_ACTIONS, migrateProject } from "../../src/editor/core/index.js";
import { planView } from "../../src/views/index.js";
import { archimateDrawing, atlasDrawing } from "./action-fixture.js";
import { setup } from "./session-fixture.js";

const options = { title: "Publishing", prefix: "choice-" };
const allowedActions = EDITOR_ACTIONS;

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
