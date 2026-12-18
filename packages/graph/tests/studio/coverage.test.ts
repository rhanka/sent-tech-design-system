import { expect, it } from "vitest";
import { buildWindowScene } from "../../src/scene";
import { createStudioView, type StudioDataset } from "../../src/studio";

const graph = {
  nodes: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 1 }],
  edges: [{ source: "a", target: "b" }],
};
const dataset = { id: "test", label: "Test", revision: "1", graph };
const items = [{ rowId: "q", leftId: "a", rightId: "b" }];

function labels(queue: StudioDataset["queue"], reviewQuery = "") {
  const view = createStudioView({ dataset: { ...dataset, queue }, state: { reviewQuery } }, "ReconciliationView");
  const labels = view.snapshot.left.children.map(child => child.label);
  view.destroy();
  return labels;
}

it("distinguishes unavailable, empty, partial and filtered queues", () => {
  expect(labels(undefined)).toEqual(["Candidates", "Candidate queue unavailable"]);
  expect(labels({ items: [], total: 0 })).toContain("No candidates available");
  for (const rows of [items, []]) {
    const result = labels({ items: rows, total: 5 });
    expect(result).toContain("Candidates · 5");
    expect(result).toContain(`Partial list · ${rows.length} of 5`);
    expect(result).not.toContain("No candidates available");
  }
  const filtered = labels({ items, total: 1 }, "unknown");
  expect(filtered).toContain("No matching candidates");
  expect(filtered).not.toContain("No candidates available");
});

it("labels a bounded slice with its visible counts and only a known corpus total", () => {
  const scene = buildWindowScene({ ...graph, limit: 20 });
  function summary(extra: Partial<StudioDataset>, locale: "en" | "fr" = "en") {
    const view = createStudioView({ dataset: { ...dataset, ...extra }, locale });
    const count = view.snapshot.left.children.find(child => child.kind === "muted");
    view.destroy();
    return count.label;
  }
  expect(summary({ scene })).toBe("Bounded slice · 2 nodes · 1 link");
  expect(summary({ scene, corpusNodeCount: 1 })).toBe("Bounded slice · 2 nodes · 1 link");
  expect(summary({ scene, corpusNodeCount: 500 })).toBe("Bounded slice · 2 of 500 nodes · 1 link");
  expect(summary({ scene, corpusNodeCount: 500 }, "fr")).toBe("Vue partielle · 2 sur 500 nœuds · 1 lien");
  expect(summary({ corpusNodeCount: 500 })).toBe("2 nodes · 1 link");
});
