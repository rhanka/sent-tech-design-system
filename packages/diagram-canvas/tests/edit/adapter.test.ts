import { it, expect, describe } from "vitest";
import { occurrenceRef } from "@sentropic/diagram-core";
import { clone, replay, type Journal, type Transaction } from "@sentropic/diagram-core/edit";
import {
  acquire,
  anchor,
  assignment,
  box,
  dock,
  drawing,
  gestureOps,
  membership,
  overlay,
  snapDefaults,
  snapMove,
  type Editor,
  type Gesture,
  type GestureKind,
  type Batch,
  type Snapshot,
  type Project,
} from "../../src/edit-bridge.js";

// Load the real workspace composition root outside this package's build root.
const example = new URL("../../../../examples/diagram-editor/", import.meta.url).pathname;
const {
  openEditor,
  initial,
  tidyRequest,
}: {
  openEditor: (transaction: Transaction) => { editor: Editor };
  initial: () => Journal;
  tidyRequest: (s: Snapshot, id: string, selection?: boolean) => Batch;
} = await import(example + "host.ts");
const {
  cooperation,
  validateProject,
}: { cooperation: () => Project; validateProject: (drawing: Project) => void } = await import(
  example + "fixture.ts"
);
const library = occurrenceRef("library"),
  courier = occurrenceRef("courier"),
  delivery = occurrenceRef("delivery"),
  dispatch = occurrenceRef("dispatch");
const move = (target: typeof library, x: number, y: number) => ({ op: "move" as const, target, point: { x, y } });
const pin = move(library, 80, 112);
const connect = () => assignment(dock(courier, "east"), dock(delivery, "west"));
function fixture() {
  let journal = initial(),
    fail = false;
  const transaction: Transaction = async (work) => {
    const draft = structuredClone(journal);
    const result = work(draft);
    if (fail) throw Error("quota");
    journal = draft;
    return result;
  };
  const open = () => openEditor(transaction).editor;
  const edit = async (id: string, action: Gesture | "undo" | "redo", kind: GestureKind = "drop") => {
    const e = open();
    return e.gesture(await e.inspect(), id, action, kind, async (p) => p);
  };
  const propose = async (id: string, selection = false) => {
    const { agent } = open();
    const result = await agent.propose(tidyRequest(await agent.read(), id, selection));
    if (!("proposalId" in result)) throw Error(JSON.stringify(result));
    return result;
  };
  return { open, edit, propose, journal: () => journal, fail: (x: boolean) => (fail = x) };
}
describe.sequential("checked author session", () => {
  const f = fixture();
  it("pins Library, assigns and nudges Courier, preserving docks", async () => {
    expect(await f.edit("pin", pin)).toMatchObject({ outcome: "Saved", result: { revision: 0 } });
    expect(box((await f.open().inspect()).project, library)).toMatchObject(pin.point);
    await f.edit("assign", connect());
    await f.edit("nudge", move(courier, 128, 464), "nudge");
    const p = (await f.open().inspect()).project;
    const scene = drawing(p);
    const edge = scene.edges.find((e) => e.occurrence === connect().occurrence)!;
    expect(edge.points[0]).toEqual(anchor(p, connect().source));
    expect(edge.points.at(-1)).toEqual(anchor(p, connect().target));
    for (const end of ["source", "target"])
      expect(scene.links).toContain(
        'data-archimate-head-end="' + end + '" data-archimate-head-relation="assignment"',
      );
  });
  it("refuses reverse assignment and overlap without writes", async () => {
    expect(await f.edit("bad", assignment(connect().target, connect().source))).toMatchObject({
      kind: "refused",
      diagnostics: [{ message: expect.stringContaining("ArchiMate 3.2") }],
    });
    expect(await f.edit("overlap", move(library, 465, 96))).toMatchObject({ kind: "refused" });
    expect(f.journal().events.map((e) => e.gesture?.kind)).toEqual(["drop", "drop", "nudge"]);
  });
  it("undoes each gesture and invalidates redo on release", async () => {
    await f.edit("first", "undo");
    await f.edit("second", "undo");
    const state = await f.open().inspect();
    expect(state.base.revision).toBe(2);
    expect(Object.keys(state.project.document.relations)).toHaveLength(4);
    expect(state.project.placement.locks[library]).toMatchObject(pin.point);
    await f.edit("release", { op: "unpin", target: library }, "toolbar");
    expect((await f.open().inspect()).redo).toBeNull();
  });
});
describe.sequential("reviewed session", () => {
  const f = fixture();
  it("pins on submit and rejects durably", async () => {
    await f.edit("pin", pin, "submit");
    const first = await f.propose("first", true);
    const before = clone(f.journal());
    expect(await f.open().reject(first.proposalId)).toBe("rejected");
    expect({ ...f.journal(), log: before.log }).toEqual(before);
    expect(await f.open().accept(first)).toMatchObject({ kind: "refused" });
  });
  it("reviews only diffs, accepts the combined batch once", async () => {
    const next = await f.propose("second", true);
    expect(next).not.toHaveProperty("candidate");
    const ghost = overlay((await f.open().inspect()).project, next);
    expect(box(ghost, delivery).x).toBe(464);
    const saved = await f.open().accept(next);
    expect(saved).toMatchObject({ outcome: "Saved" });
    expect(await f.open().accept(next)).toEqual(saved);
  });
  it("reflows free Dispatch", async () => {
    const full = await f.propose("full");
    expect(await f.open().accept(full)).toMatchObject({ outcome: "Saved" });
    expect(box((await f.open().inspect()).project, dispatch).y).toBe(112);
  });
  for (const [i, action] of (["undo", "undo", "redo", "redo"] as const).entries()) {
    it(action + " step " + i + " on reopen", async () => {
      expect(await f.edit("history" + i, action)).toMatchObject({ outcome: "Saved" });
      const state = await f.open().inspect();
      expect(box(state.project, library)).toMatchObject(pin.point);
      expect(box(state.project, dispatch).y).toBe(i === 3 ? 112 : 96);
      expect(Object.keys(state.project.document.relations)).toHaveLength(i === 1 ? 4 : 5);
    });
  }
  it("replays the checkpoint", () => {
    expect(replay(initial().project, f.journal())).toEqual(f.journal().project);
  });
});
describe.sequential("two writers", () => {
  const f = fixture();
  it("blocks stale reviews", async () => {
    await f.edit("pin", pin);
    const old = await f.propose("old");
    await f.edit("pin2", move(delivery, 544, 490));
    const editor = f.open();
    expect(await editor.accept(old)).toMatchObject({ kind: "conflict" });
  });
  it("retries interrupted writes", async () => {
    const editor = f.open();
    const next = await f.propose("retry");
    const state = await editor.inspect();
    const shown = overlay(state.project, next);
    expect(box(shown, delivery)).toMatchObject({ x: 544, y: 490 });
    expect(box(shown, library)).toMatchObject(pin.point);
    f.fail(true);
    expect(await editor.accept(next)).toMatchObject({ kind: "refused" });
    f.fail(false);
    expect(await editor.inspect()).toEqual(state);
    expect(await editor.accept(next)).toMatchObject({ outcome: "Saved" });
  });
  it("blocks forged or unshown edits", async () => {
    const editor = f.open();
    const batch = tidyRequest(await editor.agent.read(), "invalid");
    for (const ops of [
      [pin],
      [connect(), connect()],
      [{ op: "unpin", target: library }],
      [{ op: "layout", scope: "view", respectPins: false }],
    ]) {
      expect(await editor.agent.propose({ ...batch, ops } as Batch)).toMatchObject({ kind: "refused" });
    }
    const hidden = await editor.gesture(
      await editor.inspect(),
      "hidden",
      move(library, 85, 114),
      "drop",
      async (p) => ({
        ...p,
        changes: { ...p.changes, placement: p.changes.placement.filter((c) => c.path !== "routes") },
      }),
    );
    expect(hidden).toMatchObject({ kind: "preview" });
  });
});
it("uses a deterministic legal gap and preserves hidden pins on a fresh review", async () => {
  const f = fixture();
  await f.edit("block", move(courier, 440, 680));
  const state = await f.open().inspect();
  const first = await f.propose("one"),
    second = await f.propose("two");
  expect(first.changes).toEqual(second.changes);
  expect(first.candidateDigest).not.toBe(second.candidateDigest);
  const p = overlay(state.project, first);
  expect(box(p, courier)).toEqual(box(state.project, courier));
  const moved = box(p, delivery);
  expect(Math.abs(moved.y - 680) >= 146.25 + 72 || Math.abs(moved.x - 440) >= 260 + 72).toBe(true);
});
it("translates membership changes and refuses foreign locks", () => {
  const p = cooperation();
  expect(gestureOps(p, { ...pin, member: false })).toEqual([pin, { op: "ungroup", target: library }]);
  expect(() => validateProject({ ...p, placement: { ...p.placement, viewId: "view:foreign" } })).toThrow();
  for (const lock of [
    { occurrence: courier, x: 96, y: 96 },
    { occurrence: library, x: 96, y: 97 },
  ]) {
    expect(() => validateProject({ ...p, placement: { ...p.placement, locks: { [library]: lock } } })).toThrow();
  }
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
