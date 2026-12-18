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
