import { describe, expect, it, vi } from "vitest";
import { createMergePlayer } from "../../src/studio/canvas/merge.js";
import { createStudio, type StudioDataset } from "../../src/studio";

function makeFrames() {
  let queue: { id: number; cb: (t: number) => void }[] = [];
  let nextId = 1;
  let time = 0;
  return {
    requestFrame(cb: (t: number) => void) { const id = nextId++; queue.push({ id, cb }); return id; },
    cancelFrame(id: number) { queue = queue.filter(f => f.id !== id); },
    now: () => time,
    step(ms: number) {
      time += ms;
      const pending = queue; queue = [];
      for (const f of pending) f.cb(time);
    },
    pending: () => queue.length,
  };
}

function makeCtx(frames: ReturnType<typeof makeFrames>, order: string[] = []) {
  const posCalls: number[][] = [];
  const styleCalls: Uint8Array[] = [];
  const payload = {
    renderGraph: {
      nodeIds: ["a", "b"],
      positions: new Float32Array([0, 0, 100, 200]),
      edges: new Float32Array([0, 1]),
    },
    style: {
      nodeSizes: new Float32Array([4, 4]),
      nodeColors: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]),
      nodeShapes: new Uint8Array([0, 0]),
      edgeWidths: new Float32Array([1]),
      edgeColors: new Uint8Array([0, 0, 0, 255]),
      edgeDash: new Uint8Array([0]),
      edgeCurvatures: new Float32Array([0]),
    },
  };
  const renderer = {
    setPositions(p: Float32Array) { posCalls.push(Array.from(p)); order.push("frame"); },
    setStyle(s: any) { styleCalls.push(new Uint8Array(s.nodeColors)); },
  };
  const ctx: any = {
    payload, renderer,
    easeMergeProgress: (t: number) => { const c = Math.min(1, Math.max(0, t)); return 1 - (1 - c) ** 3; },
    prefersReducedMotion: () => false,
    renderNow: vi.fn(),
  };
  return { ctx, payload, posCalls, styleCalls, renderer };
}

function playerFor(ctx: any, frames: ReturnType<typeof makeFrames>, extra: object = {}) {
  return createMergePlayer(ctx, {
    requestFrame: frames.requestFrame, cancelFrame: frames.cancelFrame, now: frames.now, ...extra,
  });
}

describe("merge preview player (lot 11)", () => {
  it("interpolates from into at the midpoint and resolves once at 520 ms without mutating the payload", async () => {
    const frames = makeFrames();
    const { ctx, payload, posCalls, styleCalls } = makeCtx(frames);
    const play = playerFor(ctx, frames);
    let completions = 0;
    const pending = play({ from: "a", into: "b" }, new AbortController().signal)
      .then(() => { completions++; });
    // Initial frame at progress 0.
    expect(posCalls[posCalls.length - 1]).toEqual([0, 0, 100, 200]);
    frames.step(260); // progress 0.5, eased 0.875
    expect(posCalls[posCalls.length - 1]).toEqual([87.5, 175, 100, 200]);
    expect(styleCalls[styleCalls.length - 1][3]).toBe(Math.round(255 * (1 - 0.875)));
    frames.step(260); // progress 1
    await pending;
    frames.step(520);
    expect(completions).toBe(1);
    expect(posCalls[posCalls.length - 1]).toEqual([100, 200, 100, 200]);
    expect(Array.from(payload.renderGraph.positions)).toEqual([0, 0, 100, 200]);
    expect(frames.pending()).toBe(0);
  });

  it("B4 restore() after a completed tween puts the original positions/style back", async () => {
    const frames = makeFrames();
    const { ctx, posCalls, styleCalls } = makeCtx(frames);
    const play = playerFor(ctx, frames);
    const pending = play({ from: "a", into: "b" }, new AbortController().signal);
    frames.step(520);
    await pending;
    expect(posCalls[posCalls.length - 1]).toEqual([100, 200, 100, 200]);
    play.restore();
    expect(posCalls[posCalls.length - 1]).toEqual([0, 0, 100, 200]);
    expect(styleCalls[styleCalls.length - 1][3]).toBe(255);
  });

  it("resolves immediately for reduced motion, with no frames", async () => {
    const frames = makeFrames();
    const { ctx, posCalls } = makeCtx(frames);
    ctx.prefersReducedMotion = () => true;
    const play = playerFor(ctx, frames);
    await play({ from: "a", into: "b" }, new AbortController().signal);
    expect(posCalls).toHaveLength(0);
    expect(frames.pending()).toBe(0);
  });

  it("resolves immediately when a node is absent, with no frames", async () => {
    const frames = makeFrames();
    const { ctx, posCalls } = makeCtx(frames);
    const play = playerFor(ctx, frames);
    await play({ from: "ghost", into: "b" }, new AbortController().signal);
    await play({ from: "a", into: "ghost" }, new AbortController().signal);
    expect(posCalls).toHaveLength(0);
    expect(frames.pending()).toBe(0);
  });

  it("restores original positions and style on abort", async () => {
    const frames = makeFrames();
    const { ctx, posCalls } = makeCtx(frames);
    const play = playerFor(ctx, frames);
    const controller = new AbortController();
    const pending = play({ from: "a", into: "b" }, controller.signal);
    const rejection = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    frames.step(260);
    controller.abort();
    await rejection;
    expect(posCalls[posCalls.length - 1]).toEqual([0, 0, 100, 200]);
    const callsAfterAbort = posCalls.length;
    frames.step(520);
    expect(posCalls).toHaveLength(callsAfterAbort);
  });

  it("restores original positions and style when a frame fails", async () => {
    const frames = makeFrames();
    const { ctx, renderer, posCalls } = makeCtx(frames);
    let armed = false;
    const original = renderer.setPositions.bind(renderer);
    renderer.setPositions = (p: Float32Array) => {
      if (armed && p[0] !== 0) throw new Error("renderer failed");
      original(p);
    };
    const play = playerFor(ctx, frames);
    const pending = play({ from: "a", into: "b" }, new AbortController().signal);
    const rejection = expect(pending).rejects.toThrow("renderer failed");
    armed = true;
    frames.step(260);
    await rejection;
    armed = false;
    expect(posCalls[posCalls.length - 1]).toEqual([0, 0, 100, 200]);
  });

  it("cancels on teardown via cancel() and restores", async () => {
    const frames = makeFrames();
    const { ctx, posCalls } = makeCtx(frames);
    const play = playerFor(ctx, frames);
    const pending = play({ from: "a", into: "b" }, new AbortController().signal);
    const rejection = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    frames.step(120);
    play.cancel();
    await rejection;
    expect(posCalls[posCalls.length - 1]).toEqual([0, 0, 100, 200]);
    expect(frames.pending()).toBe(0);
  });

  it("completes exactly once before the host submission in the patch lifecycle", async () => {
    const frames = makeFrames();
    const order: string[] = [];
    const { ctx } = makeCtx(frames, order);
    const play = playerFor(ctx, frames);
    let completions = 0;
    const countingPlayer = async (pair: { from: string; into: string }, signal: AbortSignal) => {
      await play(pair, signal);
      completions++;
      order.push("player-done");
    };
    const run = vi.fn(async () => { order.push("host"); return { valid: true, stale: false }; });
    const dataset: StudioDataset = {
      id: "demo", label: "Demo", revision: "1",
      graph: { nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }] },
      queue: { items: [{ rowId: "r1", leftId: "a", rightId: "b" }], total: 1 },
    };
    const c = createStudio({ dataset, patch: { authorized: true, run } });
    c.dispatch({ type: "view", value: "reconciliation" });
    c.setMergePlayer(countingPlayer);
    const pending = c.model.patchActions.run("apply", "accept");
    expect(run).not.toHaveBeenCalled();
    frames.step(520);
    const report = await pending;
    expect(completions).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toEqual({ rowId: "r1", stage: "apply", verdict: "accept" });
    expect(report.successful).toEqual(["r1"]);
    expect(order[order.length - 1]).toBe("host");
    expect(order.indexOf("player-done")).toBeLessThan(order.indexOf("host"));
    c.destroy();
  });
});
