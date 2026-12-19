/**
 * PR 383 — the F1 pruning of `labelDetour` must not move a single route.
 *
 * The shipped `labelDetour` (src/layout/route.ts) skips candidates whose route
 * prefix or suffix already fails a per-segment conjunct of `clear`, before
 * building them; `labelDetourReference` (tests/layout/label-detour-reference.ts)
 * is the pre-F1 enumeration, kept verbatim as the oracle. This test runs both
 * on requests produced by the synthetic congested scene and asserts identical
 * output for each compared call. Verify uses presets and individual toggles
 * with a fixed allowance for exhaustive oracle work. The opt-in sweep compares
 * every call on all 45 states measured by the fold-click budget test.
 *
 * The engine is driven through `layoutMeasured`, with `labelDetour` wrapped by a
 * module mock that forwards to the shipped implementation and to the reference
 * and records any difference. That is deliberate: the interesting calls are the
 * ones the engine actually makes (wide grids, `allowLoop`, `routeSpacing` > 0,
 * `borderClearance` > 0, `passableZones`, `within`, cramped sections), and a
 * hand-built request would only replay the cases we thought of.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { labelDetourReference } from "./label-detour-reference.js";
import { layoutMeasured } from "../../src/layout/measured.js";
import { resolveScenePresentation } from "../../src/presentation/diagramSceneModel.js";
import { syntheticSceneBase, medianOf, syntheticFoldStates } from "./synthetic-fold-scene.js";

interface DetourCall {
  readonly allowLoop: boolean;
  readonly grid: string;
  readonly shipped: unknown;
  readonly reference: unknown;
  readonly identical: boolean;
}

const calls: DetourCall[] = [];
const batch = process.env["SENTROPIC_FOLD_EQUALITY_BATCH"] ?? "";
const fullEquality = batch !== "";
// Reserve capacity for the cubic loop fallback independently of regular calls.
const candidateBudgetPerState = { regular: 250_000, loop: 1_500_000 };
let remainingCandidates = { ...candidateBudgetPerState };
let deferredCalls = 0;

vi.mock("../../src/layout/route.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/layout/route.js")>();
  return {
    ...actual,
    labelDetour: (input: Parameters<typeof actual.labelDetour>[0]) => {
      const shipped = actual.labelDetour(input);
      if (!fullEquality) {
        // The reference tries 1 + 2x candidates per y, plus up to x(x−1)
        // loop candidates. Charge the upper bound before running the oracle.
        const x = input.xs.length;
        const kind = input.allowLoop ? "loop" : "regular";
        const candidates = input.ys.length * (1 + 2 * x + (input.allowLoop ? x * (x - 1) : 0));
        if (candidates > remainingCandidates[kind]) {
          deferredCalls += 1;
          return shipped;
        }
        remainingCandidates[kind] -= candidates;
      }
      const reference = labelDetourReference(input);
      const identical = JSON.stringify(shipped) === JSON.stringify(reference);
      calls.push({
        allowLoop: input.allowLoop === true,
        grid: `${input.xs.length}x${input.ys.length}`,
        shipped,
        reference,
        identical,
      });
      return shipped;
    },
  };
});

describe("labelDetour F1 pruning — equivalence with the pre-F1 enumeration", () => {
  const allStates = syntheticFoldStates();
  const from = Number(batch) * 9;
  const verifyLabels = [
    "folded", "components", "unfolded",
    "click occurrence:e.n063", "click occurrence:e.n055",
    "click occurrence:e.n063+occurrence:e.n055",
  ];
  const states = fullEquality
    ? allStates.slice(from, from + 9)
    : allStates.filter(({ label }) => verifyLabels.includes(label));
  const budget: number[] = [];
  let loopCalls = 0;
  let totalCalls = 0;

  expect(allStates).toHaveLength(45);
  expect(states).toHaveLength(fullEquality ? 9 : verifyLabels.length);

  beforeEach(() => {
    calls.length = 0;
    remainingCandidates = { ...candidateBudgetPerState };
  });

  it.each(states)("returns the reference routes in $label", (state) => {
    const started = performance.now();
    // Exercise the channel solver directly. Automatic R7 routing fixes
    // its paths before placing labels and never calls the detour oracle.
    const base = syntheticSceneBase();
    const { presentation } = resolveScenePresentation(base.document, base.presentation,
      undefined, undefined, base.view, undefined, { depthParityStart: base.depthParityStart ?? 0 });
    const result = layoutMeasured(base.document, {
      registry: base.registry, measureLines: base.measureLines, presentation,
      ...(base.bindings === undefined ? {} : { bindings: base.bindings }),
      ...(base.hints === undefined ? {} : { hints: base.hints }),
      collapsed: state.collapsed, rowPack: base.rowPack ?? {},
      targetWidth: base.targetWidth ?? 1440,
      measureText: text => base.measureLines({ text, role: "body", folded: false,
        availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1 }),
    }, base.view);
    budget.push(performance.now() - started);
    expect(result.status).toBe("laid-out");
    const first = calls.find((call) => !call.identical);
    if (first !== undefined) {
      throw new Error(
        `labelDetour(F1) != labelDetour(reference) on ${state.label} (grid ${first.grid}, allowLoop ${first.allowLoop})\n`
          + `shipped:   ${JSON.stringify(first.shipped)}\nreference: ${JSON.stringify(first.reference)}`,
      );
    }
    loopCalls += calls.filter((call) => call.allowLoop).length;
    totalCalls += calls.length;
  }, fullEquality ? 600_000 : 30_000);

  afterAll(() => {
    console.info(
      `labelDetour equivalence: ${fullEquality ? `states ${from + 1}–${from + states.length}` : "Verify sample"}, `
        + `${totalCalls} compared calls (${loopCalls} with allowLoop), ${deferredCalls} deferred calls, `
        + `worst state ${Math.max(...budget).toFixed(0)} ms, median ${medianOf(budget).toFixed(0)} ms`,
    );
    // The wide-grid loop fallback (the PR 356 regression) must be exercised,
    // otherwise this equivalence proves nothing about the code F1 prunes.
    if ((!fullEquality || batch === "0") && budget.length === states.length) {
      expect(loopCalls).toBeGreaterThan(0);
      expect(totalCalls).toBeGreaterThan(loopCalls);
    }
  });
});
