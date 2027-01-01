import { expect, it, vi } from "vitest";
import { createStudio, type StudioDataset, type StudioProps } from "../../src/studio";

const graph = {
  nodes: ["a", "b", "c", "d", "e", "f"].map(id => ({ id, label: id.toUpperCase(), type: "Thing", x: 0, y: 0 })),
  links: [],
};
const rows = [
  { rowId: "r1", leftId: "a", rightId: "b", shared_terms: ["alpha"] },
  { rowId: "r2", leftId: "c", rightId: "d", shared_terms: ["alpha"] },
  { rowId: "r3", leftId: "e", rightId: "f", shared_terms: ["beta"] },
];

function setup(extra: Partial<StudioProps> = {}, queueItems = rows, queueExtra: object = {}) {
  const run = vi.fn(async () => ({ valid: true, stale: false }));
  const dataset: StudioDataset = {
    id: "demo", label: "Demo", revision: "1", graph,
    queue: { items: queueItems, total: queueItems.length, ...queueExtra },
  };
  const c = createStudio({ dataset, patch: { authorized: true, run }, ...extra });
  c.dispatch({ type: "view", value: "reconciliation" });
  return { c, dataset, run };
}

it("blocks unauthorized, stale, ambiguous, missing-side and empty runs with zero calls", async () => {
  const denied = setup({ patch: { authorized: false, run: vi.fn() } });
  expect(denied.c.model.patchActions.enabled).toBe(false);
  await denied.c.model.patchActions.run("apply", "accept");
  expect(denied.run).not.toHaveBeenCalled();
  expect(denied.c.model.patchActions.report).toEqual(
    { attempted: [], successful: [], failed: [], unattempted: ["r1"] });
  denied.c.destroy();

  const stale = setup({}, rows, { stale: true });
  await stale.c.model.patchActions.run("apply", "accept");
  expect(stale.run).not.toHaveBeenCalled();
  stale.c.destroy();

  const ambiguous = setup({ state: { active: "rx" } },
    [...rows, { rowId: "rx", leftId: "a", rightId: "c", ambiguousGroup: "G" }]);
  await ambiguous.c.model.patchActions.run("apply", "accept");
  expect(ambiguous.run).not.toHaveBeenCalled();
  expect(ambiguous.c.model.patchActions.report.unattempted).toEqual(["rx"]);
  ambiguous.c.destroy();

  const missing = setup({}, [{ rowId: "rm", leftId: "ghost", rightId: "a" }]);
  await missing.c.model.patchActions.run("apply", "accept");
  expect(missing.run).not.toHaveBeenCalled();
  missing.c.destroy();

  const empty = setup({}, []);
  await empty.c.model.patchActions.run("apply", "accept");
  expect(empty.run).not.toHaveBeenCalled();
  expect(empty.c.model.patchActions.report.unattempted).toEqual([]);
  empty.c.destroy();
});

it("never mutates the queue on preview, and allows bulk only on apply", async () => {
  const { c, dataset, run } = setup();
  const report = await c.model.patchActions.run("validate", "accept");
  expect(run).toHaveBeenCalledWith({ rowId: "r1", stage: "validate", verdict: "accept" }, expect.any(AbortSignal));
  expect(report.successful).toEqual(["r1"]);
  expect(c.model.queue?.items).toHaveLength(3);
  expect(dataset.queue?.items).toHaveLength(3);

  await c.model.patchActions.run("dry-run", "accept", true);
  expect(run).toHaveBeenCalledTimes(1);
  c.destroy();
});

it("applies a filtered bulk in order, removing only successes and keeping failures checked", async () => {
  const run = vi.fn(async ({ rowId }: { rowId: string }) => ({ valid: rowId === "r1", stale: false }));
  const dataset: StudioDataset = {
    id: "demo", label: "Demo", revision: "1", graph, queue: { items: rows, total: 3 },
  };
  const c = createStudio({
    dataset, patch: { authorized: true, run },
    state: { checked: ["r1", "r2", "r3"], reviewQuery: "alpha" },
  });
  c.dispatch({ type: "view", value: "reconciliation" });
  const report = await c.model.patchActions.run("apply", "accept", true);
  expect(run.mock.calls.map(([input]) => input)).toEqual([
    { rowId: "r1", stage: "apply", verdict: "accept" },
    { rowId: "r2", stage: "apply", verdict: "accept" },
  ]);
  expect(report).toEqual({ attempted: ["r1", "r2"], successful: ["r1"], failed: ["r2"], unattempted: [] });
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r2", "r3"]);
  expect(c.model.queue?.total).toBe(2);
  expect(c.model.state.checked).toEqual(["r2", "r3"]);
  expect(dataset.queue?.items).toHaveLength(3);
  c.destroy();
});

it("makes one host call on double activation", async () => {
  let release!: (v: { valid: boolean; stale: boolean }) => void;
  const run = vi.fn(() => new Promise<{ valid: boolean; stale: boolean }>(resolve => { release = resolve; }));
  const { c } = setup({ patch: { authorized: true, run } });
  const first = c.model.patchActions.run("apply", "reject");
  const second = c.model.patchActions.run("apply", "reject");
  expect(run).toHaveBeenCalledTimes(1);
  expect(c.model.patchActions.pending).toBe(true);
  release({ valid: true, stale: false });
  await first; await second;
  expect(run).toHaveBeenCalledTimes(1);
  c.destroy();
});

it("stops on stale and reports the unattempted remainder", async () => {
  const run = vi.fn(async ({ rowId }: { rowId: string }) =>
    rowId === "r2" ? { valid: false, stale: true } : { valid: true, stale: false });
  const { c } = setup({ patch: { authorized: true, run }, state: { checked: ["r1", "r2", "r3"] } });
  const report = await c.model.patchActions.run("apply", "accept", true);
  expect(run).toHaveBeenCalledTimes(2);
  expect(report).toEqual({ attempted: ["r1", "r2"], successful: ["r1"], failed: ["r2"], unattempted: ["r3"] });
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r2", "r3"]);
  expect(c.model.patchActions.enabled).toBe(false);
  c.destroy();
});

// Lot13 A: valid:true + stale:true means the host wrote/accepted the row
// but the view is now out of date: row counts successful (merge NOT
// undone, onApply includes it), batch stops, remainder unattempted.
it("lot13 A: valid+stale bulk row is successful, stops the batch, remainder unattempted", async () => {
  const run = vi.fn(async ({ rowId }: { rowId: string }) =>
    rowId === "r2" ? { valid: true, stale: true } : { valid: true, stale: false });
  const { c } = setup({ patch: { authorized: true, run }, state: { checked: ["r1", "r2", "r3"] } });
  const report = await c.model.patchActions.run("apply", "accept", true);
  expect(run).toHaveBeenCalledTimes(2);
  expect(report).toEqual({ attempted: ["r1", "r2"], successful: ["r1", "r2"], failed: [], unattempted: ["r3"] });
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r3"]);
  expect(c.model.state.checked).toEqual(["r3"]);
  expect(c.model.patchActions.enabled).toBe(false);
  c.destroy();
});

it("lot13 A: valid+stale single apply keeps the merge (no restore) and applies the row", async () => {
  const restore = vi.fn();
  const player = Object.assign(vi.fn(async () => {}), { restore });
  const { c } = setup({ patch: { authorized: true,
    run: vi.fn(async () => ({ valid: true, stale: true })) } });
  c.setMergePlayer(player);
  const report = await c.model.patchActions.run("apply", "accept");
  expect(player).toHaveBeenCalledTimes(1);
  expect(restore).not.toHaveBeenCalled();
  expect(report.successful).toEqual(["r1"]);
  expect(report.failed).toEqual([]);
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r2", "r3"]);
  expect(c.model.patchActions.enabled).toBe(false);
  c.destroy();
});

it("awaits the merge player only for single accept/apply, before the host call", async () => {
  const order: string[] = [];
  let releasePlayer!: () => void;
  const player = vi.fn(() => new Promise<void>(resolve => {
    order.push("player");
    releasePlayer = () => { order.push("player-done"); resolve(); };
  }));
  const run = vi.fn(async () => { order.push("host"); return { valid: true, stale: false }; });
  const { c } = setup({ patch: { authorized: true, run } });
  c.setMergePlayer(player);
  const pending = c.model.patchActions.run("apply", "accept");
  expect(player).toHaveBeenCalledWith({ from: "a", into: "b" }, expect.any(AbortSignal));
  expect(run).not.toHaveBeenCalled();
  releasePlayer();
  const report = await pending;
  expect(order).toEqual(["player", "player-done", "host"]);
  expect(report.successful).toEqual(["r1"]);
  c.destroy();
});

it("does not play the merge for reject, preview or bulk, and advances the active row", async () => {
  const player = vi.fn(async () => {});
  const { c, run } = setup();
  c.setMergePlayer(player);
  await c.model.patchActions.run("apply", "reject");
  await c.model.patchActions.run("dry-run", "accept");
  expect(player).not.toHaveBeenCalled();
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r2", "r3"]);
  expect(c.model.state.active).toBe("r2");
  expect(c.model.comparison?.active?.rowId).toBe("r2");
  expect(run).toHaveBeenCalledTimes(2);
  c.destroy();
});

it("cancels before the host call when the merge is aborted by teardown or withdrawal", async () => {
  const player = vi.fn((_pair: unknown, signal: AbortSignal) => new Promise<void>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  }));
  const torn = setup();
  torn.c.setMergePlayer(player);
  const tornRun = torn.c.model.patchActions.run("apply", "accept");
  torn.c.destroy();
  expect(await tornRun).toEqual({ attempted: [], successful: [], failed: [], unattempted: ["r1"] });
  expect(torn.run).not.toHaveBeenCalled();

  const withdrawn = setup();
  withdrawn.c.setMergePlayer(player);
  const withdrawnRun = withdrawn.c.model.patchActions.run("apply", "accept");
  withdrawn.c.update({
    dataset: withdrawn.dataset, patch: { authorized: false, run: withdrawn.run },
  });
  expect(await withdrawnRun).toEqual({ attempted: [], successful: [], failed: [], unattempted: ["r1"] });
  withdrawn.c.destroy();
});

it("rechecks authority before each bulk call", async () => {
  let cRef: ReturnType<typeof setup>["c"];
  const run = vi.fn(async ({ rowId }: { rowId: string }) => {
    if (rowId === "r1") {
      cRef.update({ dataset: cRef.model.dataset, patch: { authorized: false, run } });
    }
    return { valid: true, stale: false };
  });
  const s = setup({ patch: { authorized: true, run }, state: { checked: ["r1", "r2", "r3"] } });
  cRef = s.c;
  const report = await s.c.model.patchActions.run("apply", "accept", true);
  expect(run).toHaveBeenCalledTimes(1);
  expect(report).toEqual({ attempted: ["r1"], successful: ["r1"], failed: [], unattempted: ["r2", "r3"] });
  s.c.destroy();
});

it("keeps the report after the last row is applied, without mutating frozen props", async () => {
  const frozen = Object.freeze(rows.map(r => Object.freeze({ ...r })));
  const { c, run } = setup({ state: { checked: ["r1", "r2", "r3"] } }, [...frozen]);
  const report = await c.model.patchActions.run("apply", "accept", true);
  expect(run).toHaveBeenCalledTimes(3);
  expect(report.successful).toEqual(["r1", "r2", "r3"]);
  expect(c.model.queue).toEqual({ items: [], total: 0 });
  expect(c.model.patchActions.report).toEqual(report);
  expect(frozen).toHaveLength(3);
  c.destroy();
});

it("B5 keeps the host failure message and the dry-run changes in the report", async () => {
  const failing = setup({ patch: { authorized: true,
    run: vi.fn(async () => ({ valid: false, stale: false, message: "Profile hash mismatch" })) } });
  const failReport = await failing.c.model.patchActions.run("apply", "accept");
  expect(failReport.failed).toEqual(["r1"]);
  expect(failReport.messages).toEqual([{ rowId: "r1", message: "Profile hash mismatch" }]);
  expect(failing.c.model.queue?.items).toHaveLength(3);
  failing.c.destroy();

  const simulating = setup({ patch: { authorized: true,
    run: vi.fn(async () => ({ valid: true, stale: false, changes: ["state/patches/p1.json"] })) } });
  const simReport = await simulating.c.model.patchActions.run("dry-run", "accept");
  expect(simReport.successful).toEqual(["r1"]);
  expect(simReport.changes).toEqual([{ rowId: "r1", changes: ["state/patches/p1.json"] }]);
  expect(simulating.c.model.queue?.items).toHaveLength(3);
  simulating.c.destroy();
});

// Contract case (engram): patch.run answering valid:false or stale:true
// after the merge tween undoes the merge visual, keeps the row, and the
// host message reaches the report (rendered by comparePanel).
it.each([
  ["valid:false", { valid: false, stale: false, message: "Profile hash mismatch" }],
  ["stale:true", { valid: false, stale: true, message: "Graph changed underneath" }],
] as const)("contract: %s after the merge restores the tween, keeps the row and surfaces the message", async (_name, result) => {
  const restore = vi.fn();
  const player = Object.assign(vi.fn(async () => {}), { restore });
  const { c } = setup({ patch: { authorized: true, run: vi.fn(async () => result) } });
  c.setMergePlayer(player);
  const report = await c.model.patchActions.run("apply", "accept");
  expect(player).toHaveBeenCalledTimes(1);
  expect(restore).toHaveBeenCalledTimes(1);
  expect(report.failed).toEqual(["r1"]);
  expect(report.successful).toEqual([]);
  expect(report.messages).toEqual([{ rowId: "r1", message: result.message }]);
  expect(c.model.queue?.items.map(r => r.rowId)).toEqual(["r1", "r2", "r3"]);
  c.destroy();
});

it("B6 a synchronous throw in patch.run does not deadlock later submissions", async () => {
  const run = vi.fn(() => { throw new Error("sync boom"); });
  const { c } = setup({ patch: { authorized: true, run } });
  const first = await c.model.patchActions.run("validate", "accept");
  expect(first.failed).toEqual(["r1"]);
  expect(c.model.patchActions.pending).toBe(false);
  expect(c.model.patchActions.enabled).toBe(true);
  const second = await c.model.patchActions.run("validate", "accept");
  expect(run).toHaveBeenCalledTimes(2);
  expect(second.failed).toEqual(["r1"]);
  c.destroy();
});

it("B6 a synchronous throw in the merge player does not deadlock later submissions", async () => {
  const player = vi.fn(() => { throw new Error("player boom"); });
  const { c, run } = setup();
  c.setMergePlayer(player);
  const first = await c.model.patchActions.run("apply", "accept");
  expect(first.failed).toEqual(["r1"]);
  expect(run).not.toHaveBeenCalled();
  expect(c.model.patchActions.pending).toBe(false);
  expect(c.model.patchActions.enabled).toBe(true);
  await c.model.patchActions.run("apply", "accept");
  expect(player).toHaveBeenCalledTimes(2);
  c.destroy();
});

it("leaves the legacy pair-only decide path unchanged when patch is absent", async () => {
  const decide = vi.fn(async () => ({ stale: false }));
  const { c } = setup({ patch: undefined, review: { authorized: true, decide } });
  expect(c.model.patchActions.available).toBe(false);
  expect(c.model.patchActions.enabled).toBe(false);
  await c.model.patchActions.run("apply", "accept");
  expect(decide).not.toHaveBeenCalled();
  await c.model.decision.submit("accept");
  expect(decide).toHaveBeenCalledTimes(1);
  expect(decide).toHaveBeenCalledWith({ leftId: "a", rightId: "b", verdict: "accept" }, expect.any(AbortSignal));
  c.destroy();
});
