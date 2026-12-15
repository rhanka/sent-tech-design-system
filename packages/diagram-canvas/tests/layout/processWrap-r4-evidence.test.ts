/**
 * PR #443 r4 evidence (short file for the reviewer, who received only a
 * truncated r3 diff). Each test names the r3 finding it closes:
 *
 *  - P1-1 (generic half): `layoutMeasured` WITHOUT the Focus option leaves
 *    `processRowWrap` OFF and keeps the pinned generic geometry (`processScopePins.json`,
 *    re-pinned when the step card became 16:9); WITH it,
 *    label boxes appear. The Focus caller half is in elements
 *    `focus-r4-evidence.test.ts` (`dossierDiagramLayout` -> `drawDossierDiagram`).
 *  - P2-5: the grid node count is checked after the widening loop, immediately
 *    before allocation; over-cap thins to mandatory-only coordinates, and a
 *    cap below the mandatory grid refuses with nothing allocated.
 *  - Label workload: every candidate AND collision comparison is budgeted
 *    (uniform-grid index), segment collection and retry passes stop once the
 *    scene budget is spent, and `labelBudgetExceeded` is CUMULATIVE.
 *  - Per-edge budget: ONE allowance shared across attempts and passes.
 *  - Ports: no port point is shared between an outgoing and an incoming route.
 *  - Diagnostic: `label-budget-exhausted` is a diagram-core `DiagnosticCode`
 *    and a diagram-canvas `LayoutWarningCode`.
 *  - P3-9/P3-10 (cheap): repeated layout and input permutation determinism.
 */
import { describe, expect, it } from "vitest";
import { diagnostic, m3ProfileRegistry, shippedExecutorBindings, type DiagnosticCode } from "@sentropic/diagram-core";
import { layoutWrappedProcess, type WrapEdge, type WrapInput, type WrapOutput, type WrapStep } from "../../src/layout/processWrap.js";
import { layoutMeasured } from "../../src/layout/measured.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import type { LayoutOptions, LayoutWarning } from "../../src/layout/types.js";
import { branchingProcessDoc, layoutSignature } from "../support/processScopeDoc.js";
import pinned from "../support/processScopePins.json" with { type: "json" };

const label = (text: string) => ({ width: text.length * 6.4 + 8, height: 19 });
const mkStep = (id: string, width = 200, height = 56, centreSidesOnly = false): WrapStep => ({ id, width, height, centreSidesOnly });
const mkEdge = (id: string, from: string, to: string, back = false, text?: string): WrapEdge =>
  ({ id, from, to, back, ...(text === undefined ? {} : { label: label(text) }) });
const solve = (input: Partial<WrapInput> & Pick<WrapInput, "steps" | "ranks" | "edges">, targetWidth = 390): WrapOutput =>
  layoutWrappedProcess({ selfLoops: [], targetWidth, labelMargin: 4, ...input });
const parallel = [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")];
const twoSteps = { steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]] } as const;

describe("r4 P1-1: the generic measured path leaves processRowWrap OFF", () => {
  const options = (extra: Partial<LayoutOptions> = {}): LayoutOptions => ({
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    measureText: (value) => ({ width: value.length * 7.5, height: 18 }),
    measureLines: cardLineMeasurer(),
    targetWidth: 390,
    ...extra,
  });

  it("layoutMeasured without the option matches the pinned generic geometry and places no labels itself", () => {
    const off = layoutMeasured(branchingProcessDoc(), options());
    expect(off.status).toBe("laid-out");
    expect((off as { labelBoxes?: unknown }).labelBoxes).toBeUndefined();
    expect(layoutSignature(off)).toEqual((pinned as Record<string, unknown>)["390"]);
  });

  it("layoutMeasured WITH the option (what only the Focus caller sets) wraps and boxes labels", () => {
    const on = layoutMeasured(branchingProcessDoc(), options({ processRowWrap: true }));
    expect(on.status).toBe("laid-out");
    if (on.status !== "laid-out") return;
    expect(Object.keys(on.labelBoxes ?? {}).length).toBeGreaterThan(0);
  });
});

describe("r4 P2-5: node count is gated after widening, before allocation", () => {
  const edges = [mkEdge("ab", "a", "b", false, "Suite"), mkEdge("ba", "b", "a", true, "Retour")];

  it("a cap between the mandatory grid (147 nodes) and the pitch-30 grid (245) thins to fit and still routes", () => {
    const out = solve({ ...twoSteps, edges, budgets: { maxGridNodes: 150 } }, 992);
    expect(out.gridBudgetExceeded).toBe(false);
    expect(out.gridNodes).toBeLessThanOrEqual(150);
    expect(out.routes.size).toBe(2);
    expect(out.unroutedEdges).toEqual([]);
  });

  it("a cap below the mandatory grid refuses before any allocation", () => {
    const refused = solve({ ...twoSteps, edges, budgets: { maxGridNodes: 120 } }, 992);
    expect(refused.gridBudgetExceeded).toBe(true);
    expect(refused.gridNodes).toBe(0);
    expect(refused.routes.size).toBe(0);
    expect([...refused.unroutedEdges].sort()).toEqual(["ab", "ba"]);
  });
});

describe("r4 label workload: budgeted comparisons, no work after exhaustion, cumulative flag", () => {
  it("is cumulative: a pass that exhausts the per-label budget stays reported even when the selected layout is clean", () => {
    // Per-label cap 8: an early pass runs out mid-scan (retry passes then
    // place every label), so the selected layout has nothing unplaced.
    const out = solve({ ...twoSteps, edges: parallel, budgets: { maxLabelCandidatesPerLabel: 8, maxLabelCandidatesTotal: 100_000_000 } }, 390);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.unplacedLabels).toEqual([]);
    expect(out.labelBudgetExceededLabels).toEqual([]);
    expect(out.labelCandidatesChecked).toBeLessThanOrEqual(8 * 3 * 8);
  });

  it("spends no segment collection or collision work once the scene budget is spent", () => {
    const out = solve({ ...twoSteps, edges: parallel, budgets: { maxLabelCandidatesPerLabel: 4, maxLabelCandidatesTotal: 4 } }, 390);
    // Exactly the 4 budgeted checks happen; the other two labels are
    // budget-unplaced without any further work, and no retry pass runs.
    expect(out.labelCandidatesChecked).toBeLessThanOrEqual(4);
    expect(out.labelBudgetExceeded).toBe(true);
    expect(out.unroutedEdges).toEqual([]);
    for (const id of out.labelBudgetExceededLabels) expect(out.unplacedLabels).toContain(id);
    expect(out.unplacedLabels.length).toBeGreaterThan(0);
  });
});

describe("r4 per-edge budget: one allowance shared across attempts and passes", () => {
  it("a winning re-route inherits the pops already spent by its earlier passes", () => {
    // Parallel scene at 390: labels only become placeable after several
    // re-routing passes. Measured on the r4 build, p1 enters its final
    // pass having spent 290 pops and needs ~115 more; ONE attempt alone
    // needs at most 247. A cap of 300 therefore suffices per-attempt but
    // not shared: the final pass cannot finish for p1/p3.
    const capped = solve({ ...twoSteps, edges: parallel, budgets: { maxPopsPerEdge: 300, maxPopsTotal: 100_000_000 } }, 390);
    expect(capped.budgetExceeded).toBe(false);
    expect(capped.routes.size).toBe(3);
    expect([...capped.unplacedLabels].sort()).toEqual(["p1", "p3"]);
    // Control: the same scene with a generous allowance places everything.
    const generous = solve({ ...twoSteps, edges: parallel, budgets: { maxPopsPerEdge: 100_000, maxPopsTotal: 100_000_000 } }, 390);
    expect(generous.unplacedLabels).toEqual([]);
    expect(generous.routes.size).toBe(3);
  });
});

describe("r4 ports: no port point is shared between an outgoing and an incoming route", () => {
  it("holds across parallel, backward, chain-with-return and self-loop scenes", () => {
    const scenes: WrapOutput[] = [
      solve({ ...twoSteps, edges: parallel }, 390),
      solve({
        steps: [mkStep("a"), mkStep("b"), mkStep("c")], ranks: [["a"], ["b"], ["c"]],
        edges: [mkEdge("ab", "a", "b", false, "Aller"), mkEdge("bc", "b", "c", false, "Suite"), mkEdge("ca", "c", "a", true, "Retour")],
      }, 992),
      solve({
        ...twoSteps, edges: [mkEdge("ab", "a", "b", false, "Suite")],
        selfLoops: [{ id: "loop-a", from: "a", label: label("Boucle") }],
      }, 390),
    ];
    for (const out of scenes) {
      expect(out.unroutedEdges).toEqual([]);
      const starts = [...out.routes.values()].map((route) => `${route[0]!.x},${route[0]!.y}`);
      const ends = [...out.routes.values()].map((route) => `${route[route.length - 1]!.x},${route[route.length - 1]!.y}`);
      // Cross-role sharing (the r3 gap) and same-role reuse are both absent.
      const endSet = new Set(ends);
      expect(starts.filter((point) => endSet.has(point))).toEqual([]);
      expect(new Set(starts).size).toBe(starts.length);
      expect(new Set(ends).size).toBe(ends.length);
    }
  });
});

describe("r4 diagnostic compatibility: label-budget-exhausted in diagram-core types", () => {
  it("is accepted as a DiagnosticCode, a Diagnostic and a LayoutWarning", () => {
    const code: DiagnosticCode = "label-budget-exhausted";
    const entry = diagnostic({ code, path: "relations.p1", message: "label budget exhausted", severity: "warning" });
    expect(entry.code).toBe("label-budget-exhausted");
    expect(entry.severity).toBe("warning");
    const warning: LayoutWarning = { code, refs: ["p1"], message: "label budget exhausted" };
    expect(warning.code).toBe(code);
  });
});

describe("r4 P3-9/P3-10 (cheap): repeated layout and permutation determinism", () => {
  const canonical = (out: WrapOutput): unknown => {
    const sorted = <T,>(map: ReadonlyMap<string, T>) => [...map].sort(([a], [b]) => (a < b ? -1 : 1));
    return {
      rects: sorted(out.rects),
      routes: sorted(out.routes),
      labels: sorted(out.labels),
      unplaced: [...out.unplacedLabels].sort(),
      unrouted: [...out.unroutedEdges].sort(),
      size: [out.width, out.height],
    };
  };
  const input: WrapInput = {
    steps: [mkStep("a"), mkStep("b"), mkStep("c")],
    ranks: [["a"], ["b"], ["c"]],
    edges: [mkEdge("ab", "a", "b", false, "Aller"), mkEdge("bc", "b", "c", false, "Suite"), mkEdge("ca", "c", "a", true, "Retour")],
    selfLoops: [{ id: "loop-a", from: "b", label: label("Encore") }],
    targetWidth: 390,
    labelMargin: 4,
  };

  it("repeating the layout is identical, and permuting steps/edges/loops input order is identical", () => {
    const reference = canonical(layoutWrappedProcess(input));
    expect(canonical(layoutWrappedProcess(input))).toEqual(reference);
    const permuted = canonical(layoutWrappedProcess({
      ...input,
      steps: [input.steps[2]!, input.steps[0]!, input.steps[1]!],
      edges: [input.edges[2]!, input.edges[0]!, input.edges[1]!],
    }));
    expect(permuted).toEqual(reference);
  });
});
