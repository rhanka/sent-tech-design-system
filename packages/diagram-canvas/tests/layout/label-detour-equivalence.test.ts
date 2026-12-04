/**
 * PR 383 — the F1 pruning of `labelDetour` must not move a single route.
 *
 * The shipped `labelDetour` (src/layout/route.ts) skips candidates whose route
 * prefix or suffix already fails a per-segment conjunct of `clear`, before
 * building them; `labelDetourReference` (tests/layout/label-detour-reference.ts)
 * is the pre-F1 enumeration, kept verbatim as the oracle. This test runs both
 * on every `labelDetour` call the layout engine makes for every one of the 45
 * fold states of the synthetic congested scene — the same states the fold-click
 * budget is measured on — and asserts identical output for each call.
 *
 * The engine is driven through `layoutScene`, with `labelDetour` wrapped by a
 * module mock that forwards to the shipped implementation and to the reference
 * and records any difference. That is deliberate: the interesting calls are the
 * ones the engine actually makes (wide grids, `allowLoop`, `routeSpacing` > 0,
 * `borderClearance` > 0, `passableZones`, `within`, cramped sections), and a
 * hand-built request would only replay the cases we thought of. The differential
 * runs 45 full layouts across five worker batches.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { labelDetourReference } from "./label-detour-reference.js";
import { layoutSynthetic, medianOf, syntheticFoldStates } from "./synthetic-fold-scene.js";

interface DetourCall {
  readonly allowLoop: boolean;
  readonly grid: string;
  readonly shipped: unknown;
  readonly reference: unknown;
  readonly identical: boolean;
}

const calls: DetourCall[] = [];
let mismatches = 0;

vi.mock("../../src/layout/route.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/layout/route.js")>();
  return {
    ...actual,
    labelDetour: (input: Parameters<typeof actual.labelDetour>[0]) => {
      const shipped = actual.labelDetour(input);
      const reference = labelDetourReference(input);
      const identical = JSON.stringify(shipped) === JSON.stringify(reference);
      calls.push({
        allowLoop: input.allowLoop === true,
        grid: `${input.xs.length}x${input.ys.length}`,
        shipped,
        reference,
        identical,
      });
      if (!identical) mismatches += 1;
      return shipped;
    },
  };
});


describe("labelDetour F1 pruning — equivalence with the pre-F1 enumeration", () => {
  beforeEach(() => {
    calls.length = 0;
    mismatches = 0;
  });

  it("returns the same route as the reference on every call in this fold batch", () => {
    const allStates = syntheticFoldStates();
    expect(allStates).toHaveLength(45);
    const batch = Number(process.env["SENTROPIC_FOLD_EQUALITY_BATCH"] ?? "0");
    const from = batch * 9;
    const states = allStates.slice(from, from + 9);
    expect(states).toHaveLength(9);
    const budget: number[] = [];
    let loopCalls = 0;
    let totalCalls = 0;
    for (const state of states) {
      calls.length = 0;
      const started = performance.now();
      const result = layoutSynthetic(state.collapsed);
      const elapsed = performance.now() - started;
      expect(result.status).toBe("laid-out");
      // A difference surfaces here rather than at the end: the offending call
      // carries the request shape (grid, allowLoop) that broke the proof.
      const first = calls.find((call) => !call.identical);
      if (first !== undefined) {
        throw new Error(
          `labelDetour(F1) != labelDetour(reference) on ${state.label} (grid ${first.grid}, allowLoop ${first.allowLoop})\n`
            + `shipped:   ${JSON.stringify(first.shipped)}\nreference: ${JSON.stringify(first.reference)}`,
        );
      }
      loopCalls += calls.filter((call) => call.allowLoop).length;
      totalCalls += calls.length;
      budget.push(elapsed);
    }
    console.info(
      `labelDetour equivalence: states ${from + 1}–${from + states.length}, ${totalCalls} calls (${loopCalls} with allowLoop), `
        + `0 mismatches; worst state ${Math.max(...budget).toFixed(0)} ms, median ${medianOf(budget).toFixed(0)} ms`,
    );
    expect(mismatches).toBe(0);
    // The wide-grid loop fallback (the PR 356 regression) must be exercised,
    // otherwise this equivalence proves nothing about the code F1 prunes.
    if (batch === 0) expect(loopCalls).toBeGreaterThan(0);
  }, 600_000);
});
