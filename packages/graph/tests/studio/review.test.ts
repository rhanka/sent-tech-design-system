import { expect, it, vi } from "vitest";
import { createStudioView, type Candidate, type StudioProps } from "../../src/studio";

const pair = { rowId: "pair", leftId: "A", rightId: "B" };
const dataset = { id: "atlas", label: "Atlas", revision: "1" };

function review(items: Candidate[], props: Partial<StudioProps> = {}) {
  return createStudioView({ dataset: { ...dataset, queue: { items, total: items.length } }, ...props }, "ReconciliationView");
}

function widgets(root: any): any[] {
  return root ? [root, ...(root.children ?? []).flatMap(widgets)] : [];
}

function labels(root: any) {
  return widgets(root).map(w => w.label).filter(Boolean);
}

it("separates raw linkage from missing probability, grades and observation scores", () => {
  const view = review([{ ...pair, score: 1, probability: null, grade: null, reasons: ["Alias only"],
    observations: [{ id: "O1", score: null }, { id: "O2", score: null }] }]);
  const evidence = labels(view.snapshot.right);
  expect(evidence).toEqual(expect.arrayContaining(["Linkage score · 1", "Probability · Not available",
    "Grade · Not supplied", "Alias only", "O1 · Unscored", "O2 · Unscored"]));
  expect(evidence.join(" ")).not.toMatch(/%|Verified|Supported|Tentative|Unknown/);
  view.destroy();
});

it("shows supplied reliability with a symbol and preserves zero scores", () => {
  const view = review([{ ...pair, score: 0, grade: "tentative", probability: 0.72, reasons: ["Two alternatives"] }]);
  expect(labels(view.snapshot.right)).toEqual(expect.arrayContaining(
    ["Linkage score · 0", "Probability · 72%", "? Tentative", "Two alternatives"]));
  view.destroy();
});

it("keeps ambiguous links in supplied order with no default selection and pair-specific citations", () => {
  const pairs = [["R8", "G9"], ["R3", "G7"], ["R8", "G7"], ["R3", "G9"]];
  const view = review(pairs.map(([leftId, rightId], i) => ({
    leftId, rightId, rowId: String(i), ambiguousGroup: "Crossing", evidence_refs: ["ref-" + i],
  })));
  const choices = widgets(view.snapshot.left).filter(w => w.kind === "button" && w.label.includes("↔"));
  expect(choices.map(w => w.label)).toEqual(pairs.map(ids => ids.join(" ↔ ")));
  expect(choices.every(w => w.pressed === false)).toBe(true);
  expect(view.snapshot.model.comparison.active).toBeUndefined();
  choices[2].run();
  const table = widgets(view.snapshot.main).find(w => w.kind === "table");
  expect(table.rows).toEqual([["R8", "G7", "ref-2"]]);
  expect(labels(view.snapshot.right).join(" ")).not.toContain("Missing entity");
  view.destroy();
});

function button(root: any, label: string) {
  return widgets(root).find(w => w.kind === "button" && w.label === label);
}

it.each(["accept", "reject"] as const)("gates %s and leaves both the verdict and refresh to the host", async verdict => {
  const decide = vi.fn(async () => ({ stale: true }));
  const offline = review([pair], { review: { authorized: false, decide } });
  expect(labels(offline.snapshot.right).join(" ")).not.toMatch(/Accept|Reject/);
  offline.destroy();
  const view = review([pair], { review: { authorized: true, decide } });
  const action = button(view.snapshot.right, verdict === "accept" ? "Accept" : "Reject");
  action.run();
  action.run();
  expect(decide).toHaveBeenCalledTimes(1);
  expect(decide).toHaveBeenCalledWith({ leftId: "A", rightId: "B", verdict }, expect.any(AbortSignal));
  await Promise.resolve();
  expect(labels(view.snapshot.right)).toContain("Stale candidates");
  expect(labels(view.snapshot.right).join(" ")).not.toMatch(/Accept|Reject/);
  expect(view.snapshot.model.comparison.active).toEqual({ rowId: "pair", leftId: "A", rightId: "B" });
  view.destroy();
});
