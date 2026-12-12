/**
 * PR #443 r5 evidence (short file for the reviewer). Closes the three
 * remaining §3 P2 defects from the r4 review:
 *
 *  - Exhausted edges: an edge whose shared per-edge allowance is spent
 *    stops consuming scene allowance in every later attempt and pass, and
 *    stays unrouted (which the caller turns into a refusal).
 *  - Label workload: preparation (segment collection, index builds and
 *    insertions) and lookup traversal (lazy index walks, own-arrowhead
 *    check) are budgeted too, not only candidates/comparisons. All three
 *    counters draw on the one scene label pool; once it is spent no
 *    further label work happens.
 *  - Selected-layout diagnostics: `labelBudgetExceeded` stays cumulative
 *    across passes, but `labelBudgetExceededLabels` is the SELECTED pass's
 *    own budget-unplaced snapshot — a discarded budget-exhausted pass no
 *    longer misattributes a geometric failure of the selected layout.
 *
 * (P1-1 all-packages scan and the P2-7 renderer containment/text-size
 * assertions are in elements `focus-r5-evidence.test.ts` /
 * `focus-r4-evidence.test.ts`.)
 */
import { describe, expect, it } from "vitest";
import { layoutWrappedProcess, type WrapEdge, type WrapInput, type WrapOutput, type WrapStep } from "../../src/layout/processWrap.js";

const label = (text: string) => ({ width: text.length * 6.4 + 8, height: 19 });
const mkStep = (id: string, width = 200, height = 56): WrapStep => ({ id, width, height, centreSidesOnly: false });
const mkEdge = (id: string, from: string, to: string, back = false, text?: string): WrapEdge =>
  ({ id, from, to, back, ...(text === undefined ? {} : { label: label(text) }) });
const solve = (input: Partial<WrapInput> & Pick<WrapInput, "steps" | "ranks" | "edges">, targetWidth = 390): WrapOutput =>
  layoutWrappedProcess({ selfLoops: [], targetWidth, labelMargin: 4, ...input });
const twoSteps = { steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]] } as const;
const parallel = [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")];
const labelWorkTotal = (out: WrapOutput): number => out.labelCandidatesChecked + out.labelPreparationChecked + out.labelLookupChecked;

describe("r5 exhausted edges: a spent per-edge allowance consumes no scene budget", () => {
  // Chain a-b-c-d-e stacked at 390 px. `bad` (a->e) needs far more pops
  // than the shared allowance of 60, so it exhausts on its first attempt
  // and is skipped by the plain/extended attempts and by all 7 retry
  // passes; `easy` (a->b) is independent and also spends its own 60 over
  // the passes. Total shared consumption is therefore capped at 120, so a
  // scene cap of 130 never trips. (Measured on the r4 build, the wasted
  // one-pop-per-attempt charges pushed the same scene past 150.)
  const input = (maxPopsTotal: number): WrapInput => ({
    steps: [mkStep("a"), mkStep("b"), mkStep("c"), mkStep("d"), mkStep("e")],
    ranks: [["a"], ["b"], ["c"], ["d"], ["e"]],
    edges: [mkEdge("bad", "a", "e"), mkEdge("easy", "a", "b")],
    selfLoops: [],
    targetWidth: 390,
    labelMargin: 4,
    budgets: { maxPopsPerEdge: 60, maxPopsTotal },
  });

  it("locally exhausted edges cannot prevent an independent edge from routing", () => {
    const out = layoutWrappedProcess(input(130));
    expect(out.budgetExceeded).toBe(false);
    expect([...out.routes.keys()]).toEqual(["easy"]);
    expect(out.unroutedEdges).toEqual(["bad"]);
    // Control: with a generous scene cap the outcome is identical — the
    // exhausted edge is unrouted by its own cap, never by the scene cap.
    const generous = layoutWrappedProcess(input(100_000_000));
    expect(generous.budgetExceeded).toBe(false);
    expect([...generous.routes.keys()]).toEqual(["easy"]);
    expect(generous.unroutedEdges).toEqual(["bad"]);
  });
});

describe("r5 label workload: preparation and lookup are budgeted, exhaustion stops all label work", () => {
  it("a scene pool of 4 is spent on preparation alone and no candidate work happens", () => {
    const out = solve({ ...twoSteps, edges: parallel, budgets: { maxLabelCandidatesPerLabel: 4, maxLabelCandidatesTotal: 4 } }, 390);
    // Index preparation consumes the whole pool and aborts; zero candidate
    // or lookup work is done afterwards, in this or any retry pass.
    expect(out.labelPreparationChecked).toBeGreaterThan(0);
    expect(out.labelCandidatesChecked).toBe(0);
    expect(out.labelLookupChecked).toBe(0);
    expect(labelWorkTotal(out)).toBeLessThanOrEqual(4);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.unroutedEdges).toEqual([]);
    expect([...out.unplacedLabels].sort()).toEqual(["p1", "p2", "p3"]);
    expect([...out.labelBudgetExceededLabels].sort()).toEqual(["p1", "p2", "p3"]);
  });

  it("preparation and lookup counters are independently observable on a normal scene", () => {
    const budgets = { maxLabelCandidatesPerLabel: 100_000, maxLabelCandidatesTotal: 100_000_000 };
    const out = solve({ ...twoSteps, edges: parallel, budgets }, 390);
    expect(out.unplacedLabels).toEqual([]);
    expect(out.labelCandidatesChecked).toBeGreaterThan(0);
    expect(out.labelPreparationChecked).toBeGreaterThan(0);
    expect(out.labelLookupChecked).toBeGreaterThan(0);
    expect(labelWorkTotal(out)).toBeLessThanOrEqual(budgets.maxLabelCandidatesTotal);
    // Deterministic: the same scene spends exactly the same work again.
    const again = solve({ ...twoSteps, edges: parallel, budgets }, 390);
    expect(labelWorkTotal(again)).toBe(labelWorkTotal(out));
    expect(again.labelPreparationChecked).toBe(out.labelPreparationChecked);
    expect(again.labelLookupChecked).toBe(out.labelLookupChecked);
  });

  it("the per-label allowance still bounds candidate/collision work per label", () => {
    const out = solve({ ...twoSteps, edges: parallel, budgets: { maxLabelCandidatesPerLabel: 2, maxLabelCandidatesTotal: 10_000_000 } }, 390);
    expect(out.labelCandidatesChecked).toBeLessThanOrEqual(2 * 3 * 8);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.labelPreparationChecked).toBeGreaterThan(0);
  });
});

describe("r5 selected-layout diagnostics: cumulative flag, selected-pass causes only", () => {
  // One edge with a 600 px label between two steps at 992 px: in pass 0
  // the scan runs to completion and finds no spot (geometric failure,
  // total work 507 of the 600 scene pool). Pass 1 then exhausts the pool
  // mid-scan and is discarded (same score). The selected layout is pass 0,
  // so its label must NOT be attributed to budget exhaustion, while the
  // cumulative flag stays set.
  const huge: WrapEdge = { id: "ab", from: "a", to: "b", back: false, label: { width: 600, height: 19 } };
  const at = (maxLabelCandidatesTotal: number): WrapOutput =>
    solve({ ...twoSteps, edges: [huge], budgets: { maxLabelCandidatesPerLabel: 100_000, maxLabelCandidatesTotal } }, 992);

  it("a discarded budget-exhausted pass does not replace the selected layout's geometric cause", () => {
    const out = at(600);
    expect(out.routes.size).toBe(1);
    expect(out.unplacedLabels).toEqual(["ab"]);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.labelBudgetExceededLabels).toEqual([]);
    expect(labelWorkTotal(out)).toBeLessThanOrEqual(600);
    expect(out.labelPreparationChecked).toBeGreaterThan(0);
    expect(out.labelLookupChecked).toBeGreaterThan(0);
  });

  it("control: when the SELECTED pass itself exhausts the budget, the label is listed", () => {
    // Pool of 500 < pass-0 work (507): the selected (first) pass is itself
    // budget-unplaced, so the diagnostic correctly names the label.
    const out = at(500);
    expect(out.unplacedLabels).toEqual(["ab"]);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.labelBudgetExceededLabels).toEqual(["ab"]);
  });
});
