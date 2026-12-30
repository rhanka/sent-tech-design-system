import { documentRef, entityRef, occurrenceRef, viewRef, text } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import {
  acquire,
  anchor,
  assignment,
  assignmentIssue,
  batch,
  box,
  cooperation,
  courier,
  delivery,
  dock,
  drawing,
  ids,
  library,
  membership,
  openEditor,
  palette,
  selectionFor,
  snapDefaults,
  snapMove,
  tidyRequest,
  type Batch,
  type Editor,
  type EditorStorage,
  type OccurrenceRef,
  type Project,
} from "../src/editor/index.js";
import { dispatch, validateProject } from "../src/editor/project.js";
import { ARCHIMATE_CARD, ARCHIMATE_GAP, ARCHIMATE_MAX_DISPLAY_SCALE, ARCHIMATE_MIN_READABLE_SCALE } from "../src/layout/archimateGeometry.js";

function memory(): EditorStorage & { fail: boolean } {
  let record: string | null = null;
  return {
    fail: false,
    async load() {
      return record;
    },
    async compareAndSwap(old, next) {
      if (this.fail) throw Error("quota");
      if (record !== old) return false;
      record = next;
      return true;
    },
  } satisfies EditorStorage & { fail: boolean };
}
const move = (target: OccurrenceRef, x: number, y: number) => ({ op: "move" as const, target, point: { x, y } });
const pin = move(library, 80, 112);
function preview(e: Editor, request: Batch) {
  const result = e.agent.propose(request);
  if (result.status !== "preview") throw Error(JSON.stringify(result));
  return result;
}

describe("Co-operation editor", () => {
  it("derives ink, guides and selection from the active occurrences, including an empty view", () => {
    const p = cooperation();
    const seventh = occurrenceRef("another");
    const card = p.view.entityOccurrences[courier]!;
    const extra = { ...card, id: seventh, geometry: { ...card.geometry, x: 1632 } };
    const nodes = { ...p.view.entityOccurrences, [seventh]: extra };
    p.view = { ...p.view, entityOccurrences: nodes };
    expect(drawing(p).nodes.map(n => n.id)).toHaveLength(7);
    expect(snapMove(p, courier, { x: 1634, y: 900 }, 1, snapDefaults).guides.x).toBe(1632);
    expect(acquire(p, { x: 1631, y: 553 }, 1, true)?.occurrence).toBe(seventh);
    const { [library]: removed, ...remaining } = nodes;
    p.view = { ...p.view, entityOccurrences: remaining, relationOccurrences: {} };
    p.constraints.glue = {};
    p.constraints.members = [dispatch];
    expect(drawing(p).nodes.map(n => n.id)).not.toContain(removed!.id);
    expect(selectionFor(p, library)).toBe(dispatch);
    expect(selectionFor(p, seventh)).toBe(seventh);
    p.view = { ...p.view, entityOccurrences: {} };
    p.constraints.members = [];
    expect(selectionFor(p, seventh)).toBeUndefined();
    expect(Object.values(drawing(p).bounds).every(Number.isFinite)).toBe(true);
  });

  it("reopens the L1 receipt byte-for-byte and validates a resized v2 project with an undrawn fact", async () => {
    const legacy = memory();
    const result = await (await openEditor(legacy)).edit("pin", pin);
    const bytes = await legacy.load();
    expect(result).toMatchObject({ receipt: {
      candidateDigest: "6295bb27eb45a6dd5d7a0f6b2241c53b10d403a4f2be684203da8751eb2dc824",
      reviewedBase: "9d53e4f2e85560ee7102b96efc3c99b53ca40ef14657485386fc7e8fd2cde49f",
    } });
    expect((await openEditor(legacy)).status("pin")).toEqual(result);
    expect(await legacy.load()).toBe(bytes);

    const project: Project = cooperation();
    project.constraints.schema = "ds:cooperation-constraints/2";
    const hidden = occurrenceRef("dispatch-assignment");
    const { [hidden]: omitted, ...relationOccurrences } = project.view.relationOccurrences;
    delete project.constraints.glue[hidden];
    const actor = project.view.entityOccurrences[library]!;
    project.view = {
      ...project.view, relationOccurrences, entityOccurrences: {
        ...project.view.entityOccurrences, [library]: { ...actor, geometry: { ...actor.geometry, width: 300 } },
      },
    };
    validateProject(project);
    const store = memory();
    const e = await openEditor(store, { project, profile: "archimate@2" });
    expect((await e.edit("pin", pin)).status).toBe("accepted");
    const reopened = await openEditor(store, { project, profile: "archimate@2" });
    const saved = reopened.agent.read().project;
    expect(saved).toEqual(e.agent.read().project);
    expect(box(saved, library).width).toBe(300);
    expect(saved.document.relations[omitted!.relation]).toBeDefined();
    expect(saved.view.relationOccurrences[hidden]).toBeUndefined();
    const winning = await store.load();
    expect((await reopened.edit("hidden", assignment(dock(library,"east"), dock(dispatch,"west")))).status).toBe("refused");
    expect(await store.load()).toEqual(winning);
    expect(reopened.history()).toHaveLength(1);
    const foreign = occurrenceRef("foreign");
    expect(() => validateProject({ ...saved, placement: { ...saved.placement,
      locks: { [foreign]: { occurrence: foreign, x: 0, y: 0 } } } })).toThrow("Foreign drawing or placement");
    const bad = structuredClone(saved);
    bad.constraints.glue["occurrence:delivery-team"]!.source = dock(foreign, "east");
    expect(() => validateProject(bad)).toThrow("Invalid attachment");
    bad.constraints.glue["occurrence:delivery-team"]!.source = dock(courier, "east");
    expect(() => validateProject(bad)).toThrow("Attachment mismatch");
    expect(() => validateProject({ ...project, constraints: { ...project.constraints, schema: "ds:cooperation-constraints/1" } })).toThrow("Foreign cooperation drawing");
  });

  it("binds proposals, writes, conflict recovery and history to the host project and profile", async () => {
    const first = await openEditor(memory());
    const seed = cooperation();
    const documentId = documentRef("fulfilment"), viewId = viewRef("partners");
    const actor = occurrenceRef("supplier"), role = occurrenceRef("vendor");
    const nodes = [actor, role].map((id, index) => {
      const template = seed.view.entityOccurrences[index ? delivery : courier]!;
      const source = seed.document.entities[template.entity]!;
      const entity = entityRef(index ? "supplier-role" : "supplier-company");
      return {
        card: { ...template, id, entity },
        fact: { ...source, id: entity, attributes: { ...source.attributes, name: text(index ? "Vendor" : "Supplier") } },
      };
    });
    const project: Project = {
      document: { ...seed.document, documentId, entities: Object.fromEntries(nodes.map(n => [n.fact.id, n.fact])), relations: {} },
      view: { ...seed.view, viewId, semanticDocumentId: documentId,
        entityOccurrences: Object.fromEntries(nodes.map(n => [n.card.id, n.card])), relationOccurrences: {} },
      placement: { ...seed.placement, documentId, viewId },
      constraints: { schema: "ds:cooperation-constraints/2", members: [], glue: {} },
    };
    const store = memory();
    const host = { project, profile: "archimate@2" } as const;
    const second = await openEditor(store, host);
    const stale = await openEditor(store, host);
    const { base } = second.agent.read();
    expect(Object.keys(base.viewHeads)).toEqual([viewId]);
    const copied = tidyRequest(first.agent.read(), "copy");
    expect(second.agent.propose(copied).status).toBe("refused");
    expect(second.agent.propose({ ...copied, base }).status).toBe("refused");
    expect(second.history()).toEqual([]);
    expect(await store.load()).toBeNull();
    const request = batch(base, "link", [assignment(dock(actor, "east"), dock(role, "west"))], project);
    const proposal = preview(second, request);
    expect((await second.accept(proposal.review)).status).toBe("accepted");
    const winner = await store.load();
    expect((await stale.edit("late", move(actor, 88, 480))).status).toBe("conflict");
    expect(await store.load()).toEqual(winner);
    expect(stale.agent.read()).toEqual(second.agent.read());
    const reopened = await openEditor(store, host);
    expect((await reopened.edit("restore", "undo")).status).toBe("accepted");
    expect(reopened.agent.read().project.view).toMatchObject({ viewId, relationOccurrences: {} });
    await expect(openEditor(store, { ...host, profile: "generic@2" } as unknown as typeof host)).rejects.toThrow("Unauthorized editor profile");
    const other = { ...project, view: { ...project.view, viewId: viewRef("different") },
      placement: { ...project.placement, viewId: viewRef("different") } };
    await expect(openEditor(store, { ...host, project: other })).rejects.toThrow("Saved drawing does not belong to this project");
  });

  it("refuses same-ID journals from another v2 seed on open and after a competing write", async () => {
    const seed = cooperation();
    seed.constraints.schema = "ds:cooperation-constraints/2";
    const profile = "archimate@2" as const;
    const store = memory();
    const original = await openEditor(store, { project: seed, profile });
    const changed = structuredClone(seed);
    const actor = changed.view.entityOccurrences[library]!.entity;
    const entity = changed.document.entities[actor]!;
    changed.document = { ...changed.document, entities: {
      ...changed.document.entities,
      [actor]: { ...entity, attributes: { ...entity.attributes, name: text("Foreign Library") } },
    } };
    const foreign = await openEditor(store, { project: changed, profile });
    expect((await foreign.edit("foreign", pin)).status).toBe("accepted");
    const bytes = await store.load();
    await expect(openEditor(store, { project: seed, profile })).rejects.toThrow("Saved drawing does not match the host model");
    expect(await original.edit("stale", pin)).toMatchObject({
      status: "refused", message: "Saved drawing does not match the host model",
    });
    expect(original.agent.read().sequence).toBe(0);
    expect(await store.load()).toBe(bytes);

    const shifted = structuredClone(changed);
    const card = shifted.view.entityOccurrences[library]!;
    shifted.view = { ...shifted.view, entityOccurrences: {
      ...shifted.view.entityOccurrences,
      [library]: { ...card, geometry: { ...card.geometry, x: card.geometry.x - 8 } },
    } };
    await expect(openEditor(store, { project: shifted, profile })).rejects.toThrow("Saved drawing started from a different host project");
  });

  it("rejects duplicate semantic assignments through another occurrence of the same entity", () => {
    const p = cooperation();
    p.constraints.schema = "ds:cooperation-constraints/2";
    const extra = occurrenceRef("other-library");
    const card = p.view.entityOccurrences[library]!;
    p.view = { ...p.view, entityOccurrences: {
      ...p.view.entityOccurrences,
      [extra]: { ...card, id: extra, geometry: { ...card.geometry, x: 1600 } },
    } };
    validateProject(p);
    expect(assignmentIssue(p, extra, dispatch)).toContain("already has a relationship");
    const edge = occurrenceRef("dispatch-assignment");
    expect(p.constraints.glue[edge]!.source.occurrence).toBe(library);
    expect(p.view.relationOccurrences[edge]!.endpoints).toContainEqual({ role: "source", occurrence: library });
  });

  it.each([{ x: 1e9 }, { width: 1e308 }])("rejects extreme host geometry (%j)", (size) => {
    const p = cooperation();
    p.constraints.schema = "ds:cooperation-constraints/2";
    Object.assign(p.view.entityOccurrences[library]!.geometry, size);
    expect(() => validateProject(p)).toThrow("Invalid card " + library);
  });

  it("validates the seed and refuses reverse assignment, overlap and corrupt or foreign placement", async () => {
    const store = memory(),
      e = await openEditor(store);
    const p = e.agent.read().project;
    validateProject(p);
    expect(ids).toHaveLength(6);
    expect(Object.keys(p.document.relations)).toHaveLength(4);
    expect(await e.edit("bad", assignment(dock(delivery, "west"), dock(courier, "east")))).toMatchObject({
      status: "refused",
      message: expect.stringContaining("ArchiMate 3.2"),
    });
    expect((await e.edit("overlap", move(library, 465, 96))).status).toBe("refused");
    expect(await store.load()).toBeNull();
    expect(() => validateProject({ ...p, placement: { ...p.placement, viewId: "view:other" } })).toThrow("Foreign drawing or placement");
    for (const lock of [
      { occurrence: courier, x: 96, y: 96 },
      { occurrence: library, x: 96, y: 97 },
    ]) {
      expect(() => validateProject({ ...p, placement: { ...p.placement, locks: { [library]: lock } } })).toThrow("Inconsistent pin");
    }
  });

  it("keeps declined and stale assignments out of the winning history", async () => {
    const store = memory();
    const a = await openEditor(store), b = await openEditor(store);
    await a.edit("winner", pin);
    const bytes = await store.load();
    expect((await b.edit("duplicate", assignment(dock(library, "east"), dock(dispatch, "west")))).status).toBe("refused");
    expect(b.history()).toEqual([]);
    expect((await b.edit("late", assignment())).status).toBe("conflict");
    expect(b.history()).toEqual(a.history());
    expect(await store.load()).toBe(bytes);
  });

  it("persists position without a semantic change, glues both ends, paints heads and undoes single gestures", async () => {
    const store = memory();
    await (await openEditor(store)).edit("pin", pin);
    const e = await openEditor(store);
    expect(e.agent.read().base.revision).toBe(0);
    expect(box(e.agent.read().project, library)).toMatchObject(pin.point);
    const op = assignment({ ...dock(courier, "east", 0.25), port: "upper" });
    expect((await e.edit("connect", op)).status).toBe("accepted");
    expect((await e.edit("drag", move(courier, 128, 464))).status).toBe("accepted");
    const p = (await openEditor(store)).agent.read().project;
    const scene = drawing(p);
    const points = scene.edges.find((edge) => edge.occurrence === op.occurrence)!.points;
    expect(points[0]).toEqual({ x: 128 + ARCHIMATE_CARD.width, y: 464 + ARCHIMATE_CARD.height / 4 });
    expect(points.at(-1)).toEqual(anchor(p, op.target));
    expect(scene.links).toContain('data-archimate-head-end="source" data-archimate-head-relation="assignment"');
    expect(scene.links).toContain('data-archimate-head-end="target" data-archimate-head-relation="assignment"');
    await e.edit("u1", "undo");
    await e.edit("u2", "undo");
    expect(e.agent.read().base.revision).toBe(2);
    expect(Object.keys(e.agent.read().project.document.relations)).toHaveLength(4);
    expect(e.agent.read().project.placement.locks[library]).toMatchObject(pin.point);
    await e.edit("release", { op: "unpin", target: library });
    expect(box(e.agent.read().project, library)).toMatchObject(pin.point);
    expect(e.agent.read().project.placement.locks).toEqual({});
    expect(e.agent.read().canRedo).toBe(false);
  });

  it("uses independent grid, guide hysteresis, visual adoption, side and named port acquisition", () => {
    const p = cooperation();
    const snap = { ...snapDefaults, grid: true };
    const first = snapMove(p, library, { x: 101, y: 116 }, 1, snap);
    expect(first.point).toEqual({ x: 96, y: 120 });
    expect(snapMove(p, library, { x: 105, y: 116 }, 1, snap, first.guides).point.x).toBe(96);
    expect(snapMove(p, library, { x: 107, y: 116 }, 1, snap, first.guides).point.x).toBe(104);
    expect(membership(p, courier, pin.point, pin.point, true)).toBe(true);
    expect(membership(p, courier, pin.point, pin.point, false)).toBe(false);
    expect(membership(p, courier, pin.point, { x: 0, y: 0 }, true)).toBe(false);
    expect(acquire(p, { x: 363, y: 516 }, 1, true)).toMatchObject({
      occurrence: courier,
      side: "east",
      port: "upper",
    });
    expect(acquire(p, { x: 363, y: 516 }, 1, false)).toBeUndefined();
    expect(acquire(p, { x: 544, y: 554 }, 1, true, true)).toEqual(dock(delivery, "west"));
    expect(p.document.ports).toEqual({});
  });

  it.each([ARCHIMATE_MIN_READABLE_SCALE, ARCHIMATE_MAX_DISPLAY_SCALE])(
    "acquires both halves of the midpoint dock with mouse and touch at zoom %s",
    (zoom) => {
      const p = cooperation();
      const end = dock(courier, "east");
      const { x, y } = anchor(p, end);
      for (const offset of [-2, 2]) {
        for (const touch of [false, true]) {
          expect(acquire(p, { x: x + offset / zoom, y }, zoom, true, touch)).toEqual(end);
        }
      }
      expect(acquire(p, { x, y: y + 10 / zoom }, zoom, true, true)).toEqual(end);
      const lower = { ...dock(courier, "east", 0.75), port: "lower" as const };
      expect(acquire(p, anchor(p, lower), zoom, true, true)).toEqual(lower);
    },
  );

  it("offers 61 unique ArchiMate concepts including Business Role", () => {
    expect(palette).toHaveLength(61);
    expect(new Set(palette.map(({ id }) => id)).size).toBe(61);
    expect(palette.find(({ id }) => id === "business-role")?.name).toBe("Business Role");
  });

  it("rejects without writing, then accepts exactly one reviewed combined edit and reflows around the pin", async () => {
    const store = memory(),
      e = await openEditor(store);
    await e.edit("pin", pin);
    const bytes = await store.load();
    const first = preview(e, tidyRequest(e.agent.read(), "first", true));
    e.reject(first.review.proposalId);
    expect(e.status("first").status).toBe("rejected");
    expect((await e.accept(first.review)).status).toBe("refused");
    expect(await store.load()).toBe(bytes);
    const req = tidyRequest(e.agent.read(), "second", true);
    const next = preview(e, req);
    expect(next.moved.map((m) => m.id)).toEqual([delivery]);
    expect(next.added).toHaveLength(1);
    expect((await e.accept({ ...next.review, candidateDigest: "swapped" })).status).toBe("refused");
    next.candidate.constraints.glue = {};
    const accepted = await e.accept(next.review);
    expect(accepted.status).toBe("accepted");
    expect(await e.accept(next.review)).toEqual(accepted);
    expect(e.agent.propose(req)).toEqual(accepted);
    expect(e.history()).toHaveLength(2);
    expect(e.history()[1]).toMatchObject({
      receipt: { sequence: 2, kind: "proposal", opId: "second" },
      operations: req.ops,
      pinChanges: [],
      moved: next.moved,
    });
    expect((await openEditor(store)).status("second")).toEqual(accepted);
    const layout = preview(e, tidyRequest(e.agent.read(), "full"));
    expect(layout.moved.map((m) => m.id)).toContain(dispatch);
    await e.accept(layout.review);
    const reopened = await openEditor(store);
    for (const [i, action] of (["undo", "undo", "redo", "redo"] as const).entries()) {
      expect((await reopened.edit("history" + i, action)).status).toBe("accepted");
      const p = reopened.agent.read().project;
      expect(box(p, library)).toMatchObject(pin.point);
      expect(box(p, dispatch).y).toBe(i === 3 ? 112 : 96);
      expect(Object.keys(p.document.relations)).toHaveLength(i === 1 ? 4 : 5);
    }
    // About 4 s locally, 7 to 10 s on a slow CI runner.
  }, 20_000);

  it("compares stored heads, restages with both pins and recovers from interrupted writes", async () => {
    const store = memory(),
      a = await openEditor(store);
    await a.edit("pin", pin);
    const b = await openEditor(store);
    const old = preview(a, tidyRequest(a.agent.read(), "old"));
    await b.edit("second-pin", move(delivery, 544, 490));
    expect((await a.accept(old.review)).status).toBe("conflict");
    const next = preview(a, tidyRequest(a.agent.read(), "retry"));
    expect(box(next.candidate, delivery)).toMatchObject({ x: 544, y: 490 });
    expect(box(next.candidate, library)).toMatchObject(pin.point);
    store.fail = true;
    expect((await a.accept(next.review)).status).toBe("refused");
    expect((await openEditor(store)).agent.read()).toEqual(b.agent.read());
    store.fail = false;
    expect((await a.accept(next.review)).status).toBe("accepted");
  });

  it("searches for a legal gap when a pin occupies a preferred rank and never drifts on replay", async () => {
    const e = await openEditor(memory());
    await e.edit("block", move(courier, 440, 680));
    const p = e.agent.read();
    const first = preview(e, tidyRequest(p, "one"));
    const second = preview(e, tidyRequest(p, "two"));
    expect(first.review.candidateDigest).toBe(second.review.candidateDigest);
    expect(box(first.candidate, courier)).toEqual(box(p.project, courier));
    const moved = box(first.candidate, delivery);
    expect(Math.abs(moved.y - 680) >= ARCHIMATE_CARD.height + ARCHIMATE_GAP ||
      Math.abs(moved.x - 440) >= ARCHIMATE_CARD.width + ARCHIMATE_GAP).toBe(true);
    await e.accept(first.review);
    expect(e.agent.propose(tidyRequest(e.agent.read(), "repeat"))).toMatchObject({
      status: "refused",
      message: "No changes needed",
    });
  });

  it("closes the proposal vocabulary and rejects expired, forged, partial and stale requests", async () => {
    let time = 0;
    const e = await openEditor(memory(), () => time);
    const req = tidyRequest(e.agent.read(), "test");
    for (const change of [
      { approved: true },
      { ops: [pin] },
      { ops: [{ op: "unpin", target: library }] },
      { ops: [assignment(), assignment()] },
      { ops: [assignment(), { op: "layout", scope: "view", respectPins: false }] },
      { ops: [{ ...assignment(), source: { ...dock(courier, "east"), fraction: NaN } }] },
    ]) {
      expect(e.agent.propose({ ...req, ...change } as Batch).status).toBe("refused");
    }
    const result = preview(e, req);
    time = result.expiresAt;
    expect((await e.accept(result.review)).status).toBe("refused");
    expect(e.history()).toEqual([]);
    await e.edit("change", pin);
    expect(e.agent.propose(req).status).toBe("conflict");
  });
});
