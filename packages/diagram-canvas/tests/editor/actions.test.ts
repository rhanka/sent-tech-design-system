import { describe, expect, it } from "vitest";
import { entityRef, occurrenceRef, pinOccurrence, relationRef, text } from "@sentropic/diagram-core";
import { migrateProject, readJournal, validateV2 } from "../../src/editor/core/index.js";
import { context, execute, kinds } from "../../src/editor/actions.js";
import { archimatePack } from "../../src/editor/packs/archimate/index.js";
import { bendAction, linkHandles } from "../../src/editor/link-gestures.js";
import { setup } from "./session-fixture.js";
import { archimateDrawing, atlasDrawing } from "./action-fixture.js";

async function openArchiMatePairWithUndrawnAssignment() {
  const project = archimateDrawing();
  const { profile } = project;
  const view = Object.values(project.views)[0]!;
  const actor = occurrenceRef("actor"), role = occurrenceRef("role"), assignment = occurrenceRef("assignment");
  const actorEntity = entityRef("actor"), roleEntity = entityRef("role"), relation = relationRef("assignment");
  const businessActive = {
    layer: { kind: "enum", value: "business" },
    aspect: { kind: "enum", value: "active" },
  } as const;
  const { open, storage } = setup({
    ...project,
    document: {
      ...project.document,
      entities: {
        [actorEntity]: { id: actorEntity, profile, type: "business-actor", attributes: { ...businessActive, name: text("Library") } },
        [roleEntity]: { id: roleEntity, profile, type: "business-role", attributes: { ...businessActive, name: text("Reader") } },
      },
      relations: {
        [relation]: { id: relation, profile, type: "assignment", attributes: {},
          endpoints: [{ role: "source", target: actorEntity }, { role: "target", target: roleEntity }] },
      },
    },
    views: {
      [view.viewId]: {
        ...view,
        entityOccurrences: {
          [actor]: { id: actor, entity: actorEntity, geometry: { x: 20, y: 60, width: 160, height: 96 } },
          [role]: { id: role, entity: roleEntity, geometry: { x: 540, y: 60, width: 160, height: 96 } },
        },
        relationOccurrences: {
          [assignment]: { id: assignment, relation,
            endpoints: [{ role: "source", occurrence: actor }, { role: "target", occurrence: role }] },
        },
      },
    },
  });
  const editor = await open();
  expect(editor.perform({ kind: "remove", id: assignment }).status).toBe("accepted");
  return { editor, storage, role };
}

describe("DiagramView pack actions", () => {
  it("keeps the pinned origin when resizing a retained frame from the right", async () => {
    const { project, viewId, groupOcc } = atlasDrawing();
    const placement = pinOccurrence(project.placements[viewId]!, project.views[viewId]!, groupOcc, 8, 12, { w: 880, h: 520 });
    const editor = await setup({ ...project, placements: { ...project.placements, [viewId]: placement } }).open();
    expect(editor.perform({ kind: "resize", id: groupOcc, edge: "e", delta: { x: 48, y: 0 }, fixedRatio: false }))
      .toMatchObject({ status: "accepted" });
    expect(editor.snapshot().project.placements[viewId]!.locks[groupOcc]).toEqual({
      occurrence: groupOcc, x: 8, y: 12, w: 928, h: 520,
    });
  });

  it("reparents the contents of a deleted group and restores all occurrences on undo", async () => {
    const { project, viewId, childOcc, groupOcc, grandchildOcc } = atlasDrawing();
    const editor = await setup(project).open();
    const before = editor.snapshot().project;
    const original = before.views[viewId]!;
    expect(editor.previewDeletion(childOcc)).toMatchObject({ status: "ready", hasContents: true });
    expect(editor.perform({ kind: "delete-model", id: childOcc, contents: "keep" })).toMatchObject({ status: "accepted" });
    const deleted = editor.snapshot().project;
    const view = deleted.views[viewId]!;
    expect(deleted.document.entities[original.entityOccurrences[childOcc]!.entity]).toBeUndefined();
    expect(view.entityOccurrences[childOcc]).toBeUndefined();
    expect(view.entityOccurrences[grandchildOcc]!.geometry).toEqual(original.entityOccurrences[grandchildOcc]!.geometry);
    expect(view.groups[view.entityOccurrences[grandchildOcc]!.group!]?.occurrence).toBe(groupOcc);
    expect(deleted.placements[viewId]!.locks[grandchildOcc]).toEqual(before.placements[viewId]!.locks[grandchildOcc]);
    expect(editor.undo()).toMatchObject({ status: "accepted" });
    expect(editor.snapshot().project).toEqual(before);
  });

  it("edits bends, reconnects one end and moves and renames the link in separate undo steps", async () => {
    const { project, output, input, grandchildOcc, viewId } = atlasDrawing();
    const session = await setup(project).open({ locale: "fr" });
    expect(session.perform({ kind: "connect", type: "link", ends: [output, input], label: "Review" }).status).toBe("accepted");
    const id = occurrenceRef("edit-1");
    const original = session.snapshot();
    const edge = () => session.snapshot().project.views[viewId]!.relationOccurrences[id]!;
    const edit = (action: Parameters<typeof session.perform>[0]) => {
      const before = session.snapshot();
      expect(session.perform(action)).toMatchObject({ status: "accepted" });
      const after = session.snapshot();
      expect(after.sequence).toBe(before.sequence + 1);
      expect(session.undo().status).toBe("accepted");
      expect(session.snapshot().project).toEqual(before.project);
      expect(session.redo().status).toBe("accepted");
      expect(session.snapshot().project).toEqual(after.project);
    };
    edit({ kind: "route", id, points: [{ x: 800, y: 240 }] });
    edit({ kind: "route", id, points: [{ x: 820, y: 220 }] });
    expect(edge().waypoints).toEqual([{ x: 820, y: 220 }]);
    const route = { id, from: output, to: input, points: [{ x: 770, y: 245 }, { x: 820, y: 220 }, { x: 870, y: 245 }] };
    const bend = linkHandles(id, route, edge().waypoints, true, true).find(h => h.kind === "bend")!;
    edit(bendAction(bend, { x: 820, y: 246 }, false, 7, false));
    expect(edge().waypoints).toEqual([]);

    const beforeRefusal = session.snapshot();
    expect(session.perform({ kind: "reconnect", id, role: "source", to: input }))
      .toMatchObject({ status: "refused", reason: { message: expect.stringMatching(/[éèà]|sortie/u) } });
    expect(session.snapshot()).toEqual(beforeRefusal);
    edit({ kind: "reconnect", id, role: "source", to: grandchildOcc });
    expect(edge().waypoints).toEqual([]);
    expect(edge().endpoints[0]!.occurrence).toBe(grandchildOcc);
    expect(edge().endpoints[1]!.occurrence).toBe(input);
    expect(edge().relation).toBe(original.project.views[viewId]!.relationOccurrences[id]!.relation);
    expect(session.reconnectTargets(id, "target").find(o => o.occurrence === grandchildOcc)?.legal).toBe(false);

    const bounds = { x: 15, y: -32, width: 68, height: 30 };
    edit({ kind: "move-label", id, bounds });
    expect(edge().labelBounds).toEqual(bounds);
    edit({ kind: "move", ids: [grandchildOcc], delta: { x: 20, y: 0 } });
    expect(edge().labelBounds).toEqual({ ...bounds, x: bounds.x + 10 });
    edit({ kind: "rename", id, name: "Review\nrequest" });
    expect(session.snapshot().project.document.relations[edge().relation]!.attributes.label).toEqual(text("Review\nrequest"));
  });

  it("drops only the bends inside the old endpoint when reconnecting", async () => {
    const { project, viewId, output, input, grandchildOcc } = atlasDrawing();
    const session = await setup(project).open();
    expect(session.perform({ kind: "connect", type: "link", ends: [output, input] }).status).toBe("accepted");
    const id = occurrenceRef("edit-1");
    const view = project.views[viewId]!;
    const old = view.entityOccurrences[view.portOccurrences[output]!.ownerOccurrence]!.geometry;
    const atOldEnd = { x: old.x + old.width - 1, y: old.y + old.height / 2 };
    const authored = { x: old.x + old.width + 120, y: old.y + old.height + 120 };
    expect(session.perform({ kind: "route", id, points: [atOldEnd, authored] }).status).toBe("accepted");
    expect(session.perform({ kind: "reconnect", id, role: "source", to: grandchildOcc }).status).toBe("accepted");
    expect(session.snapshot().project.views[viewId]!.relationOccurrences[id]!.waypoints).toEqual([authored]);
  });

  it("refuses an association if the pack omits the member row", async () => {
    const { project, viewId, copy } = atlasDrawing();
    const { open, input: { pack } } = setup(project);
    const ctx = context((await open()).snapshot().project, viewId);
    const choices = kinds({ ...pack, relationKinds: query => query.ends[0]?.role === "member" ? [] : pack.relationKinds(query) }, ctx, [copy]);
    expect(choices.find(o => o.relationType === "association")).toMatchObject({ legal: false, reasons: [{ code: "unsupported" }] });
  });

  it("executes palette actions, changes a shared name, removes only the chosen drawing and keeps the other view", async () => {
    const { project, card, viewId, second, grandchildOcc, copy } = atlasDrawing();
    const { open, storage } = setup(project);
    const session = await open({ locale: "fr-CA" });
    expect(session.palette("CARTE").map(i => i.id)).toEqual(["node"]);
    expect(session.palette("frame").map(i => i.id)).toEqual(["container"]);
    expect(session.perform({ kind: "add", type: "node", name: "New", at: { x: 50, y: 600 } }).status).toBe("accepted");
    const id = occurrenceRef("edit-1");
    expect(session.changeTypes(id)).toMatchObject([{ targetType: "container", legal: true }]);
    expect(session.perform({ kind: "change-type", id, type: "container" }).status).toBe("accepted");
    expect(session.perform({ kind: "add", type: "node", parent: id, name: "Child", at: { x: 80, y: 690 } })).toMatchObject({ status: "accepted" });
    expect(session.perform({ kind: "rename", id: copy, name: "Library 2" }).status).toBe("accepted");
    expect(session.snapshot().project.document.entities[card]?.attributes.name).toMatchObject({ value: "Library 2" });
    const before = session.snapshot();
    expect(session.perform({ kind: "change-type", id, type: "node" })).toMatchObject({ status: "refused",
      reason: { code: "has-children", message: expect.stringContaining("carte") } });
    expect(session.perform({ kind: "remove", id }).status).toBe("refused");
    expect(session.snapshot()).toEqual(before);
    expect(session.perform({ kind: "remove", id: grandchildOcc }).status).toBe("accepted");
    const next = session.snapshot();
    expect(next.project.views[viewId]!.entityOccurrences[grandchildOcc]).toBeUndefined();
    expect(next.project.placements[viewId]!.locks[grandchildOcc]).toBeUndefined();
    expect(next.project.views[viewId]!.entityOccurrences[copy]?.entity).toBe(card);
    expect(next.project.views[second]).toEqual(project.views[second]);
    expect(next.head.revision).toBe(before.head.revision);
    expect(session.undo().status).toBe("accepted");
    expect(session.snapshot().project).toEqual(before.project);
    expect(storage.writes).toBe(0);
  });

  it("uses the same port rules for a drag and two clicks, and commits only on the second endpoint", async () => {
    const { project, output, input, viewId, siblingOcc } = atlasDrawing();
    const { open, storage } = setup(project);
    const session = await open({ locale: "fr" });
    expect(session.beginConnection("link", input)).toMatchObject({ reason: { code: "port-direction", message: expect.stringContaining("sortie") } });
    expect(session.targets("link", [output]).find(o => o.occurrence === input)?.legal).toBe(true);
    expect(session.beginConnection("link", output, 9).status).toBe("started");
    expect(session.finishConnection(input, 10).status).toBe("refused");
    expect(session.snapshot().sequence).toBe(0);
    expect(session.finishConnection(input, 9).status).toBe("accepted");
    const first = session.snapshot();
    const links = (p: typeof first.project) => Object.values(p.views[viewId]!.relationOccurrences);
    const [r] = links(first.project);
    expect(r?.endpoints).toEqual([{ role: "source", occurrence: output }, { role: "target", occurrence: input }]);
    expect(first.project.document.relations[r!.relation]!.endpoints.map(e => e.target)).toEqual(["port:output", "port:input"]);
    expect(session.perform({ kind: "connect", type: "link", ends: [output, input] })).toMatchObject({ reason: { code: "duplicate-relation" } });
    expect(session.snapshot()).toEqual(first);
    expect(session.perform({ kind: "move", ids: [siblingOcc], delta: { x: -10, y: 60 } }).status).toBe("accepted");
    expect(links(session.snapshot().project)).toEqual([r]);
    expect(session.undo().status).toBe("accepted");
    expect(session.snapshot().project).toEqual(first.project);
    session.undo();
    expect(session.beginConnection("link", output).status).toBe("started");
    expect(session.finishConnection(input).status).toBe("accepted");
    expect(links(session.snapshot().project)[0]!.endpoints).toEqual(r!.endpoints);
    expect(storage.writes).toBe(0);
    expect((await session.save()).status).toBe("saved");
    const reloaded = await setup(session.snapshot().project, storage, { activeViewId: viewId }).open();
    expect(reloaded.snapshot().project).toEqual(session.snapshot().project);
    expect(reloaded.perform({ kind: "remove", id: siblingOcc }).status).toBe("accepted");
    expect(links(reloaded.snapshot().project)).toHaveLength(0);
    expect(reloaded.snapshot().project.views[viewId]!.portOccurrences[input]).toBeUndefined();
  });

  it("round trips three ordered member roles as one fact and one drawing through history and storage", async () => {
    const { project, grandchildOcc, siblingOcc, childOcc, viewId, output } = atlasDrawing();
    const { open, binding, storage } = setup(project);
    const session = await open();
    const ends = [siblingOcc, childOcc, grandchildOcc];
    expect(session.perform({ kind: "connect", type: "association", ends: [output, siblingOcc] })).toMatchObject({ reason: { code: "unsupported-target" } });
    expect(session.snapshot().sequence).toBe(0);
    expect(session.perform({ kind: "connect", type: "association", ends, label: "Related" })).toMatchObject({ status: "accepted" });
    const accepted = session.snapshot().project;
    expect(session.undo().status).toBe("accepted");
    expect(session.redo().status).toBe("accepted");
    expect(session.snapshot().project).toEqual(accepted);
    expect((await session.save()).status).toBe("saved");
    const next = readJournal(storage.peek(), project, binding.packVersion);
    const [r] = Object.values(next.project.views[viewId]!.relationOccurrences);
    expect(r!.endpoints).toEqual(ends.map(occurrence => ({ occurrence, role: "member" })));
    expect(next.project.document.relations[r!.relation]!.endpoints).toEqual(ends.map(id =>
      ({ role: "member", target: project.views[viewId]!.entityOccurrences[id]!.entity })));
    expect(next.audit).toHaveLength(3);
    expect(storage.writes).toBe(1);
  });

  it("checks the directed ArchiMate assignment matrix", async () => {
    const { open } = setup(archimateDrawing());
    const editor = await open();
    expect(editor.palette()).toHaveLength(61);
    expect(editor.palette("business actor").map(i => i.id)).toEqual(["business-actor"]);
    const actor = occurrenceRef("edit-1"), role = occurrenceRef("edit-2");
    expect(editor.perform({ kind: "add", type: "business-actor", name: "Library", at: { x: 20, y: 60 } })).toMatchObject({ status: "accepted" });
    expect(editor.perform({ kind: "add", type: "business-role", name: "Reader", at: { x: 540, y: 60 } })).toMatchObject({ status: "accepted" });
    const draft = editor.snapshot();
    expect(editor.perform({ kind: "connect", type: "assignment", ends: [role, actor] }))
      .toMatchObject({ status: "refused", reason: { code: "matrix-violation", message: expect.stringContaining("Assignment") } });
    expect(editor.snapshot()).toEqual(draft);
    expect(editor.beginConnection("assignment", actor).status).toBe("started");
    expect(editor.finishConnection(role)).toMatchObject({ status: "accepted" });
  });

  it("refuses ArchiMate type changes that invalidate an undrawn incident edge", async () => {
    const { editor, storage, role } = await openArchiMatePairWithUndrawnAssignment();
    const hidden = editor.snapshot();
    const options = editor.changeTypes(role);
    const invalid = options.find(o => o.reasons.some(r => r.code === "invalid-incident-edge"))!;
    expect(editor.perform({ kind: "change-type", id: role, type: invalid.targetType }))
      .toMatchObject({ status: "refused", reason: { code: "invalid-incident-edge" } });
    expect(editor.snapshot()).toEqual(hidden);
    expect(storage.writes).toBe(0);
  });

  it("saves and reloads a legal ArchiMate type change with an undrawn incident edge", async () => {
    const { editor, storage, role } = await openArchiMatePairWithUndrawnAssignment();
    const valid = editor.changeTypes(role).find(o => o.legal)!;
    expect(editor.perform({ kind: "change-type", id: role, type: valid.targetType })).toMatchObject({ status: "accepted" });
    expect(editor.perform({ kind: "rename", id: role, name: "Subscriber" }).status).toBe("accepted");
    expect((await editor.save()).status).toBe("saved");
    expect((await setup(editor.snapshot().project, storage).open()).snapshot().project).toEqual(editor.snapshot().project);
  });

  it("refuses cross-view changes and invalid moves without consuming history", async () => {
    const { project, copy, viewId, second } = atlasDrawing();
    const { open, storage } = setup(project, undefined, { coverage: "local-only" });
    const editor = await open();
    const before = editor.snapshot();
    expect(editor.perform({ kind: "rename", id: copy, name: "changed" })).toMatchObject({ reason: { code: "coverage" } });
    expect(editor.perform({ kind: "move", ids: [copy], delta: { x: 200000, y: 1 } }).status).toBe("refused");
    expect(editor.snapshot()).toEqual(before);
    expect(editor.perform({ kind: "move", ids: [copy], delta: { x: -5, y: 10 } }).status).toBe("accepted");
    const next = editor.snapshot();
    expect(next.head.viewHeads[viewId]).not.toBe(before.head.viewHeads[viewId]);
    expect(next.head.viewHeads[second]).toBe(before.head.viewHeads[second]);
    expect(storage.writes).toBe(0);
  });

  it("removes an association listed before the relation occurrence it attaches to", () => {
    const base = archimateDrawing();
    const { profile } = base;
    const view = Object.values(base.views)[0]!;
    const actorEntity = entityRef("actor"), roleEntity = entityRef("role"), noteEntity = entityRef("note");
    const actor = occurrenceRef("actor"), role = occurrenceRef("role"), note = occurrenceRef("note");
    const flowRel = relationRef("z-flow"), assocRel = relationRef("a-assoc");
    const flowOcc = occurrenceRef("z-flow"), assocOcc = occurrenceRef("a-assoc");
    const businessActive = {
      layer: { kind: "enum", value: "business" },
      aspect: { kind: "enum", value: "active" },
    } as const;
    const project = migrateProject({
      ...base,
      document: {
        ...base.document,
        entities: {
          [actorEntity]: { id: actorEntity, profile, type: "business-actor", attributes: { ...businessActive, name: text("Actor") } },
          [roleEntity]: { id: roleEntity, profile, type: "business-role", attributes: { ...businessActive, name: text("Role") } },
          [noteEntity]: { id: noteEntity, profile, type: "business-object", attributes: { layer: { kind: "enum", value: "business" }, aspect: { kind: "enum", value: "passive" }, name: text("Note") } },
        },
        relations: {
          [assocRel]: { id: assocRel, profile, type: "association", attributes: {},
            endpoints: [{ role: "source", target: noteEntity }, { role: "target", target: flowRel }] },
          [flowRel]: { id: flowRel, profile, type: "assignment", attributes: {},
            endpoints: [{ role: "source", target: actorEntity }, { role: "target", target: roleEntity }] },
        },
      },
      views: {
        [view.viewId]: {
          ...view,
          entityOccurrences: {
            [actor]: { id: actor, entity: actorEntity, geometry: { x: 20, y: 60, width: 160, height: 96 } },
            [role]: { id: role, entity: roleEntity, geometry: { x: 320, y: 60, width: 160, height: 96 } },
            [note]: { id: note, entity: noteEntity, geometry: { x: 170, y: 220, width: 160, height: 96 } },
          },
          relationOccurrences: {
            [assocOcc]: { id: assocOcc, relation: assocRel,
              endpoints: [{ role: "source", occurrence: note }, { role: "target", occurrence: flowOcc }] },
            [flowOcc]: { id: flowOcc, relation: flowRel,
              endpoints: [{ role: "source", occurrence: actor }, { role: "target", occurrence: role }] },
          },
        },
      },
    });
    const removed = execute(project, view.viewId, archimatePack, "editor", 1, { kind: "remove", id: actor });
    validateV2(removed.project);
    expect(removed.affected).toEqual(expect.arrayContaining([actor, flowOcc, assocOcc]));
    expect(removed.project.views[view.viewId]!.relationOccurrences).toEqual({});
    expect(removed.project.document.relations[assocRel]).toBeDefined();
    expect(removed.project.document.relations[flowRel]).toBeDefined();
  });
});
