import { describe, expect, it, vi } from "vitest";
import { occurrenceRef, type Point } from "@sentropic/diagram-core";
import { viewportFor } from "../../src/editor/controller.js";
import { DiagramViewHost, sourceForView, type DiagramViewProps } from "../../src/views/host.js";
import { planView, serializeView, type Shape, type ViewPlan } from "../../src/views/index.js";
import { setup } from "./session-fixture.js";
import { archimateDrawing, atlasDrawing } from "./action-fixture.js";

const options = { prefix: "test", title: "Architecture" };
function render(scene: DiagramViewProps["scene"]) {
  const frame = new DiagramViewHost(() => {}).render({ ...options, scene });
  expect(frame.error).toBeUndefined();
  return frame.plan!;
}
function flatten(shape: Shape): Shape[] { return [shape, ...shape.children?.flatMap(flatten) ?? []]; }
const box = (plan: ViewPlan, id: string) => plan.facts.boxes.find(b => b.id === id)!.rect;
const shifted = (point: Point) => ({ ...point, x: point.x + 32, y: point.y + 16 });

describe("Editing the reader plan", () => {
  it("folds a flat view to one named summary and restores without adding a toggle to a leaf", async () => {
    const session = await setup(archimateDrawing()).open();
    expect(session.perform({ kind: "add", type: "business-actor", name: "Library", at: { x: 10, y: 40 } }).status).toBe("accepted");
    const open = render(session.scene);
    expect(open.containers).toEqual([]);
    expect(session.foldAll(true).status).toBe("accepted");
    const closed = render(session.scene);
    expect(session.summary).toBe(true);
    expect(closed.facts.boxes).toMatchObject([{ toggle: false }]);
    expect(flatten(closed.root).some(s => s.attrs["data-slot"] === "title" && s.content === "Architecture")).toBe(true);
    expect(session.foldAll(false).status).toBe("accepted");
    expect(render(session.scene)).toEqual(open);
  });

  it("uses the same Library title, toggle, port and handle bounds under one inverse viewBox, zoom and scroll transform", async () => {
    const { project, grandchildOcc, output, groupOcc } = atlasDrawing();
    const { scene, open } = setup(project);
    const reader = render(scene), editor = await open(), drawing = render(editor.scene);
    expect(drawing).toEqual(reader);
    const root = drawing.root.children!.find(s => s.attrs["data-card"] === grandchildOcc)!;
    const title = flatten(root).find(s => s.attrs["data-slot"] === "title")!;
    expect(title.content).toBe("Library");
    expect(title.attrs["text-anchor"]).toBe("middle");
    expect(Number(title.attrs.x)).toBe(box(reader, grandchildOcc).width / 2);
    expect(Number(title.attrs.y) - Number(title.attrs["font-size"]) * 0.34).toBeCloseTo(box(reader, grandchildOcc).height / 2);
    for (const child of reader.facts.boxes) for (const id of child.parents) {
      const parent = box(reader, id);
      expect(parent.x + parent.width).toBeGreaterThan(child.rect.x + child.rect.width);
      expect(parent.y + parent.height).toBeGreaterThan(child.rect.y + child.rect.height);
    }
    const staticPlan = await planView(editor.scene, options);
    expect(staticPlan.facts).toEqual(drawing.facts);
    const before = serializeView(staticPlan);
    const viewport = viewportFor(reader, { scrollLeft: 32, scrollTop: 60, devicePixelRatio: 2, width: 390, height: 720,
      svg: { x: 40, y: 8, width: reader.width * 2, height: reader.height * 2 } });
    editor.updateViewport(viewport);
    const parts = editor.parts(reader);
    expect(parts.find(p => p.occurrence === output)?.ownerOccurrence)
      .toBe(scene.view.portOccurrences[output]!.ownerOccurrence);
    for (const key of [grandchildOcc + ":body", grandchildOcc + ":label:0", grandchildOcc + ":handle", groupOcc + ":toggle", output + ":port"]) {
      const part = parts.find(p => p.id === key)!;
      expect(editor.toWorld(part.css)).toEqual({ x: part.bounds.x, y: part.bounds.y });
      expect(part.css.width).toBeGreaterThan(0);
    }
    expect(serializeView(staticPlan)).toBe(before);
    expect(before).not.toMatch(/data-handle|data-port|data-selection/);
  });

  it("previews a closed nested drag, translates hidden locks, ports and authored bends once, then restores and reloads", async () => {
    const f = atlasDrawing(), { groupOcc, childOcc, grandchildOcc, copy, viewId, second, siblingOcc, output, input } = f;
    const seed = await setup(f.project).open();
    expect(seed.perform({ kind: "connect", type: "link", ends: [grandchildOcc, copy] }).status).toBe("accepted");
    expect(seed.perform({ kind: "connect", type: "link", ends: [output, input] }).status).toBe("accepted");
    const internal = occurrenceRef("edit-1"), crossing = occurrenceRef("edit-2");
    const p = seed.snapshot().project, view = p.views[viewId]!;
    const inside = [{ x: 435, y: 344 }, { x: 435, y: 356 }];
    const relationOccurrences = { ...view.relationOccurrences,
      [internal]: { ...view.relationOccurrences[internal]!, waypoints: inside },
      [crossing]: { ...view.relationOccurrences[crossing]!, waypoints: [] } };
    const initial = { ...p, views: { ...p.views, [viewId]: { ...view, relationOccurrences } } };
    const { open, storage } = setup(initial, undefined, { activeViewId: viewId });
    const editor = await open(), reader = render(editor.scene);
    const find = (plan: ViewPlan, id: string) => plan.facts.links.find(l => l.id === id)!;
    expect(find(reader, internal).points).toEqual(expect.arrayContaining(inside));
    expect(find(reader, crossing).headBoxes?.length).toBeGreaterThan(0);
    const link = find(reader, crossing);
    const port = editor.parts(reader).find(p => p.occurrence === output)!.bounds;
    expect(link.points[0]).toEqual({ x: port.x + 6, y: port.y + 6 });
    expect(editor.fold([groupOcc]).status).toBe("accepted");
    const folded = render(editor.scene), start = editor.snapshot();
    expect(folded.facts.links.map(l => l.id)).toEqual([crossing]);
    expect(editor.focus(folded, copy)).toBe(groupOcc);
    expect(find(folded, crossing).from).toBe(groupOcc);
    editor.updateViewport(viewportFor(folded, { scrollLeft: 77, scrollTop: 13, devicePixelRatio: 2, width: 390, height: 720,
      svg: { x: 4, y: 7, width: folded.width * 2, height: folded.height * 2 } }));
    expect(editor.beginMove([groupOcc, childOcc, groupOcc], 8, { x: 20, y: 32 }).status).toBe("started");
    const preview = editor.previewMove(8, { x: 84, y: 64 });
    expect(preview.status).toBe("preview");
    expect(editor.snapshot()).toEqual(start);
    expect(editor.finishMove(8, { x: 84, y: 64 }).status).toBe("accepted");
    const moved = editor.snapshot();
    if (preview.status === "preview") expect(render(preview.scene)).toEqual(render(editor.scene));
    expect(moved.sequence).toBe(start.sequence + 1);
    expect(moved.head.revision).toBe(start.head.revision);
    expect(moved.project.views[second]).toEqual(p.views[second]);
    expect(moved.head.viewHeads[second]).toBe(start.head.viewHeads[second]);
    const after = moved.project.views[viewId]!;
    for (const id of [groupOcc, childOcc, grandchildOcc, copy]) {
      expect(after.entityOccurrences[id]!.geometry).toEqual(shifted(view.entityOccurrences[id]!.geometry));
      expect(moved.change!.affected.filter(key => key === id)).toHaveLength(1);
    }
    expect(after.entityOccurrences[siblingOcc]).toEqual(view.entityOccurrences[siblingOcc]);
    expect(after.portOccurrences).toEqual(view.portOccurrences);
    expect(after.relationOccurrences[internal]!.waypoints).toEqual(inside.map(shifted));
    expect(after.relationOccurrences[crossing]).toEqual(relationOccurrences[crossing]);
    expect(moved.project.placements[viewId]!.locks[grandchildOcc]).toEqual(shifted(p.placements[viewId]!.locks[grandchildOcc]!));
    expect(editor.undo().status).toBe("accepted");
    expect(editor.snapshot().project).toEqual(start.project);
    expect(render(editor.scene)).toEqual(folded);
    expect(editor.redo().status).toBe("accepted");
    expect(editor.snapshot().project).toEqual(moved.project);
    expect((await editor.save()).status).toBe("saved");
    const reloaded = await setup(moved.project, storage, { activeViewId: viewId }).open();
    expect(render(reloaded.scene)).toEqual(render(editor.scene));
    expect(reloaded.fold([]).status).toBe("accepted");
    const reopened = render(reloaded.scene);
    for (const id of [groupOcc, childOcc, grandchildOcc, copy]) expect(box(reopened, id)).toEqual(shifted(box(reader, id)));
    expect(find(reopened, internal).points).toEqual(find(reader, internal).points.map(shifted));
    expect(find(reopened, crossing).points[0]).toEqual(shifted(link.points[0]!));
    expect(find(reopened, crossing).points.at(-1)).toEqual(link.points.at(-1));
    expect(find(reopened, crossing).headBoxes).toEqual(link.headBoxes);
    expect(reloaded.parts(reopened).some(p => p.kind === "head" && p.occurrence === crossing)).toBe(true);
  });

  it("exposes every original link on a fold and never persists association segments or their junction", async () => {
    const { project, groupOcc, childOcc, grandchildOcc, siblingOcc, input, output, viewId } = atlasDrawing();
    const editor = await setup(project).open();
    for (const ends of [[grandchildOcc, siblingOcc], [output, input]]) {
      expect(editor.perform({ kind: "connect", type: "link", ends }).status).toBe("accepted");
    }
    expect(editor.perform({ kind: "connect", type: "association", ends: [childOcc, grandchildOcc, siblingOcc] }).status).toBe("accepted");
    const plan = render(editor.scene);
    const segments = plan.facts.links.filter(l => l.member !== undefined);
    expect(segments.map(s => s.member)).toEqual([0, 1, 2]);
    for (const segment of segments) expect(editor.linksFor(plan, segment.id)).toMatchObject([{ id: "occurrence:edit-3" }]);
    expect(editor.parts(plan).filter(p => p.kind === "shaft" && p.occurrence === "occurrence:edit-3")).toHaveLength(3);
    expect(editor.fold([groupOcc]).status).toBe("accepted");
    const folded = render(editor.scene), aggregate = folded.facts.links.find(l => l.to === siblingOcc)!;
    expect(editor.linksFor(folded, aggregate.id).map(o => o.id)).toEqual(["occurrence:edit-1", "occurrence:edit-2"]);
    expect(JSON.stringify(editor.snapshot().project.views[viewId])).not.toMatch(/junction\/|member\//);
  });

  it("places an association outside a solid block of overlapping cards", async () => {
    const { project, grandchildOcc, siblingOcc, copy, viewId } = atlasDrawing();
    const editor = await setup(project).open();
    expect(editor.perform({ kind: "add", type: "node", name: "Reader", at: { x: 106, y: 290 } }).status).toBe("accepted");
    const ends = [grandchildOcc, siblingOcc, occurrenceRef("edit-1")];
    expect(editor.perform({ kind: "connect", type: "association", ends }).status).toBe("accepted");
    const state = editor.snapshot().project, view = state.views[viewId]!;
    const occurrences = { ...view.entityOccurrences };
    for (const id of [siblingOcc, copy]) {
      occurrences[id] = { ...occurrences[id]!, geometry: { x: 106, y: 290, width: 270, height: 124 } };
    }
    const plan = render(sourceForView({ ...state, views: { ...state.views,
      [viewId]: { ...view, entityOccurrences: occurrences } } }, viewId));
    const hub = plan.facts.boxes.find(item => item.id.startsWith("junction/"))!.rect;
    expect([hub.x, hub.y].every(Number.isFinite)).toBe(true);
    for (const id of ends) {
      const r = box(plan, id);
      expect(hub.x + hub.width < r.x || hub.x > r.x + r.width ||
        hub.y + hub.height < r.y || hub.y > r.y + r.height).toBe(true);
    }
  });

  it("cancels a drag and refuses a contested move without changing the journal", async () => {
    const { project, groupOcc } = atlasDrawing();
    const release = vi.fn(), claim = vi.fn(() => false);
    const editor = await setup(project).open({ claim, release });
    const before = editor.snapshot();
    editor.beginMove([groupOcc], 1, { x: 1, y: 2 });
    expect(editor.previewMove(1, { x: 200000, y: 90 })).toMatchObject({ reason: { code: "geometry" } });
    editor.cancelGesture();
    expect(editor.finishMove(1, { x: 50, y: 90 }).status).toBe("refused");
    expect(claim).not.toHaveBeenCalled();
    expect(editor.perform({ kind: "move", ids: [groupOcc], delta: { x: 2, y: 4 } })).toMatchObject({ reason: { code: "contested" } });
    expect(editor.snapshot()).toEqual(before);
    expect(release).not.toHaveBeenCalled();
  });

  it("keeps ArchiMate head ownership, body size and label on the same reader plan", async () => {
    const session = await setup(archimateDrawing()).open();
    const id = occurrenceRef("edit-1"), target = occurrenceRef("edit-2");
    session.perform({ kind: "add", type: "business-actor", name: "Library", at: { x: 10, y: 40 } });
    session.perform({ kind: "add", type: "business-role", name: "Reader", at: { x: 580, y: 40 } });
    expect(session.perform({ kind: "connect", type: "assignment", ends: [id, target] }).status).toBe("accepted");
    const project = session.snapshot().project;
    const plan = render(session.scene);
    expect(plan).toEqual(render(sourceForView(project, Object.keys(project.views)[0]!)));
    expect(session.parts(plan).some(p => p.occurrence === "occurrence:edit-3" && p.kind === "head")).toBe(true);
    expect(session.perform({ kind: "move", ids: [id], delta: { x: 16, y: 80 } }).status).toBe("accepted");
    expect(render(session.scene).facts.links[0]?.headBoxes?.length).toBeGreaterThan(0);
    session.undo();
    expect(render(session.scene)).toEqual(plan);
  });
});
