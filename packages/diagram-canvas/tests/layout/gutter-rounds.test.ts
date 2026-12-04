import { describe, expect, it } from "vitest";

import { continueGutterRounds, MAX_GUTTER_ROUNDS, MAX_SOUTH_U_ONLY_PASSES } from "../../src/layout/measured.js";

/**
 * Fold-click perf: the outer gutter loop of `layoutMeasured` keeps running
 * while gutters still change, but once they have converged it grants pending
 * south-U headroom at most 4 further full passes, then stops.
 */
describe("outer gutter loop bound", () => {
  const state = (patch: Partial<Parameters<typeof continueGutterRounds>[0]>) => ({
    round: 0,
    gutterWork: false,
    pendingSouthU: false,
    southUOnlyPasses: 0,
    ...patch,
  });

  it("allows at most 4 south-U-only passes once gutters have converged", () => {
    expect(MAX_SOUTH_U_ONLY_PASSES).toBe(4);
    const granted = Array.from({ length: MAX_GUTTER_ROUNDS }, (_, passes) =>
      continueGutterRounds(state({ round: passes, pendingSouthU: true, southUOnlyPasses: passes }))).filter(Boolean).length;
    expect(granted).toBe(4);
  });

  it("keeps gutter-driven rounds running whatever the south-U count, up to the round cap", () => {
    expect(continueGutterRounds(state({ gutterWork: true, southUOnlyPasses: 4, round: 10 }))).toBe(true);
    expect(continueGutterRounds(state({ gutterWork: true, pendingSouthU: true, southUOnlyPasses: 9, round: 23 }))).toBe(true);
    expect(continueGutterRounds(state({ gutterWork: true, round: MAX_GUTTER_ROUNDS }))).toBe(false);
  });

  it("stops at convergence when nothing is pending", () => {
    expect(continueGutterRounds(state({}))).toBe(false);
    expect(continueGutterRounds(state({ pendingSouthU: true, southUOnlyPasses: 3 }))).toBe(true);
    expect(continueGutterRounds(state({ pendingSouthU: true, southUOnlyPasses: 4 }))).toBe(false);
  });
});
