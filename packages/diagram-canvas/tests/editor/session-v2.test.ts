import { describe, expect, it, vi } from "vitest";
import { createPlacement, occurrenceRef, pinOccurrence } from "@sentropic/diagram-core";
import { bundle } from "../../src/editor/controller.js";
import {
  editorDigest, migrateProject, openEditorJournal, projectHead, readJournal, validateV2,
} from "../../src/editor/core/index.js";
import { DiagramViewHost, editingFor, sourceForView } from "../../src/views/host.js";
import { readBpmn } from "../../src/views/io/bpmn.js";
import { setup, twoViews } from "./session-fixture.js";

describe("DiagramView session", () => {
  it("keeps a reader free of editing controls, storage reads and loads, including XML and BPMN files", () => {
    const { project, viewId } = twoViews();
    const { scene, storage, binding } = setup(project);
    const editing = { enabled: true, binding, load: vi.fn() };
    const props = { scene, prefix: "test" };
    const host = new DiagramViewHost(() => {});
    const reader = host.render(props), optIn = host.render({ ...props, editing });
    expect(reader.plan).toBeDefined();
    expect(reader.edit).toBeUndefined();
    expect(optIn.edit).toBeDefined();
    expect(optIn.panel).toBeUndefined();
    expect(optIn.controls).toEqual(reader.controls);
    expect(editingFor({ ...props, editing })).toBe(editing);
    const xml = '<definitions><task id="a" name="Review"/></definitions>';
    for (const input of [xml, readBpmn(xml), { cards: [], links: [] }, { document: project.document },
      { ...scene, view: { ...project.views[viewId]!, entityOccurrences: {} } }]) {
      expect(editingFor({ prefix: "test", scene: input, editing })).toBeUndefined();
    }
    expect(editing.load).not.toHaveBeenCalled();
    expect(storage.reads).toBe(0);
  });

  it("refuses to open a BPMN drawing without its matching project and view", async () => {
    const { project } = twoViews();
    const { scene, binding, open, storage } = setup(project);
    const editing = { enabled: true, binding, load: vi.fn() };
    const host = new DiagramViewHost(() => {});
    const xml = '<definitions><task id="a" name="Review"/></definitions>';
    for (const input of [xml, readBpmn(xml)]) {
      const frame = host.render({ prefix: "test", scene: input, editing, locale: "fr" });
      expect(frame.edit).toBeUndefined();
      expect(frame.notice).toMatch(/BPMN.*lecture seule/);
      const onError = vi.fn();
      const refusal = { code: "source", message: "Ouvrez le projet et la vue correspondants pour modifier ce dessin." };
      await expect(open({ scene: input, locale: "fr", onError })).rejects.toMatchObject(refusal);
      expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(refusal));
    }
    expect(host.render({ prefix: "test", scene, notation: "bpmn", editing }).notice).toMatch(/BPMN.*read-only/);
    expect(() => bundle("bpmn@1")).toThrow(/BPMN.*read-only/);
    expect(editing.load).not.toHaveBeenCalled();
    expect(storage.reads).toBe(0);
  });

  it("denies mismatched authorizations before access and rechecks permission for every gesture and save", async () => {
    const { project, groupOcc } = twoViews();
    const { open, binding, storage } = setup(project);
    for (const invalid of [{ projectId: "another" }, { allowedActions: [] }, { packVersion: "old" }])
      await expect(open({ binding: { ...binding, ...invalid } })).rejects.toThrow();
    await expect(open({ pack: bundle("archimate@2").pack })).rejects.toThrow();
    expect(storage.reads).toBe(0);
    const onDone = vi.fn();
    const editor = await open({ onDone });
    expect(editor.fold([groupOcc]).status).toBe("accepted");
    editor.updateBinding({ ...binding, allowedActions: ["move"] });
    expect(editor.undo()).toMatchObject({ reason: { code: "denied" } });
    expect(await editor.save()).toMatchObject({ reason: { code: "denied" } });
    editor.updateBinding();
    editor.dispose();
    expect(onDone).toHaveBeenCalledExactlyOnceWith("revoked");
    expect(editor.fold([])).toMatchObject({ reason: { code: "revoked" } });
    expect(storage.writes).toBe(0);
    let current = true;
    const pending = open({ isCurrent: () => current });
    current = false;
    await expect(pending).rejects.toMatchObject({ code: "revoked" });
  });

  it("migrates v1 including the journal's own snapshots, then saves independently versioned views", async () => {
    const { project, viewId, groupOcc, second, copy } = twoViews();
    const { storage, binding } = setup(project);
    const old = await openEditorJournal({ initialProject: project, storage, authorizedProfile: project.profile, packVersion: binding.packVersion });
    const folded = { ...project, folds: { ...project.folds, [viewId]: [groupOcc] } };
    expect((await old.commit({ opId: "legacy", kind: "gesture", candidate: folded, expectedHead: old.head(), intents: [] })).status).toBe("accepted");
    const raw = storage.peek();
    const editor = await setup(folded, storage, { activeViewId: viewId }).open();
    expect(storage.peek()).toBe(raw);
    const start = editor.snapshot();
    expect(start.project.views[viewId]!.entityOccurrences[copy]).toBeDefined();
    expect(editor.undo().status).toBe("accepted");
    expect(editor.snapshot().project).toEqual(migrateProject(project));
    expect(editor.redo().status).toBe("accepted");
    expect(editor.snapshot().project).toEqual(start.project);
    expect(editor.fold([]).status).toBe("accepted");
    const next = editor.snapshot();
    expect(next.head.sequence).toBe(4);
    expect(next.head.revision).toBe(start.head.revision);
    expect(next.head.viewHeads[viewId]).not.toBe(start.head.viewHeads[viewId]);
    expect(next.head.viewHeads[second]).toBe(start.head.viewHeads[second]);
    expect((await editor.save()).status).toBe("saved");
    const restored = readJournal(storage.peek(), project, binding.packVersion);
    expect(restored.legacy).toHaveLength(1);
    expect(restored.project).toEqual(next.project);
    expect(restored.audit.at(-1)?.receipt.candidateDigest).toBe(editorDigest(next.project));
    await expect(setup(project, storage).open()).rejects.toMatchObject({ code: "conflict" });
  });

  it("includes inactive overrides, pins and manual route presence in exactly the owning view head", () => {
    const { project, viewId, second, copy } = twoViews();
    const p = migrateProject(project), view = p.views[viewId]!;
    const placement = pinOccurrence(createPlacement({ documentId: p.document.documentId, viewId }), view, copy, 23, 64);
    function withBox(id: string) {
      const workflow = { placement, boxes: { [id]: view.entityOccurrences[copy]!.geometry }, bends: {} };
      return { ...p, settings: { ...p.settings, [viewId]: { ...p.settings[viewId]!, inactive: { workflow } } } };
    }
    const next = withBox(copy);
    validateV2(next);
    const heads = (input: typeof p) => projectHead(input, 0, "v").viewHeads;
    expect(heads(next)[second]).toBe(heads(p)[second]);
    expect(heads(next)[viewId]).not.toBe(heads(p)[viewId]);
    expect(() => validateV2(withBox(occurrenceRef("unknown")))).toThrow("invalid-override");
  });

  it("keeps 40 steps after 41 gestures, restores content exactly, clears redo on a branch and preserves the camera on echo", async () => {
    const { project, viewId, groupOcc } = twoViews();
    const { open, binding, storage, scene } = setup(project);
    const editor = await open();
    editor.fold([groupOcc]);
    const first = editor.snapshot();
    for (let i = 0; i < 40; i++) expect(editor.fold(i % 2 ? [groupOcc] : []).status).toBe("accepted");
    expect(editor.snapshot().sequence).toBe(41);
    for (let i = 0; i < 40; i++) expect(editor.undo().status).toBe("accepted");
    expect(editor.undo().status).toBe("refused");
    expect(editor.snapshot().project).toEqual(first.project);
    expect(editor.snapshot().sequence).toBe(81);
    expect(editor.redo().status).toBe("accepted");
    editor.fold([groupOcc]);
    expect(editor.snapshot().canRedo).toBe(false);
    expect(storage.writes).toBe(0);
    const host = new DiagramViewHost(() => {});
    const surface = { clientWidth: 390, clientHeight: 480, scrollLeft: 0, scrollTop: 0, style: { setProperty() {} },
      hasPointerCapture: () => false, setPointerCapture() {}, releasePointerCapture() {} };
    host.commit(host.render({ scene, prefix: "one" }), surface, () => {});
    surface.scrollLeft = 78;
    const accepted = editor.snapshot().project;
    editor.updateBinding({ ...binding, project: accepted });
    const echo = sourceForView(accepted, viewId);
    host.acceptScene(echo);
    host.commit(host.render({ scene: echo, prefix: "one" }), surface, () => {});
    expect(surface.scrollLeft).toBe(78);
    host.commit(host.render({ scene, prefix: "one" }), surface, () => {});
    expect(surface.scrollLeft).toBe(0);
    expect((await editor.save()).status).toBe("saved");
  });

  it("retains a failed or stale draft, with no phantom steps or overwritten winner", async () => {
    const { project, groupOcc, childOcc } = twoViews();
    const { open, storage } = setup(project);
    const a = await open(), b = await open({ locale: "fr" });
    a.fold([groupOcc]);
    b.fold([childOcc]);
    storage.failNextSave = true;
    const before = a.snapshot();
    expect(await a.save()).toMatchObject({ reason: { code: "storage" } });
    expect(a.snapshot()).toEqual(before);
    expect((await a.save()).status).toBe("saved");
    const winner = storage.peek(), otherDraft = b.snapshot();
    expect(await b.save()).toMatchObject({ status: "conflict", reason: { message: expect.stringContaining("brouillon") } });
    expect(b.snapshot()).toEqual(otherDraft);
    expect(storage.peek()).toBe(winner);
    expect(b.undo().status).toBe("accepted");
    expect(b.snapshot().canUndo).toBe(false);
  });

  it("reports the successful write even if access ends while awaiting storage", async () => {
    const { project, groupOcc } = twoViews();
    const { open, storage, binding } = setup(project);
    const onSnapshot = vi.fn();
    const session = await open({ onSnapshot });
    expect(session.nudge(groupOcc, "ArrowRight").status).toBe("accepted");
    const rect = (p: typeof project) => p.views[binding.activeViewId]!.entityOccurrences[groupOcc]!.geometry;
    const draft = session.snapshot().project;
    expect(rect({ ...project, views: draft.views }).x).toBe(rect(project).x + 16);
    const result = session.save();
    session.updateBinding();
    expect(await result).toMatchObject({ status: "saved", snapshot: { dirty: false } });
    expect(readJournal(storage.peek(), project, binding.packVersion).project).toEqual(draft);
    expect(onSnapshot).toHaveBeenCalledTimes(1);
  });
});
