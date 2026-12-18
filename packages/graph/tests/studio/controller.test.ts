import { expect, it, vi } from "vitest";
import { createStudioView, createStudio, renderInlineMarkdown, type StudioDataset } from "../../src/studio";

const graph = {
  nodes: ["left", "right", "other"].map((id, i) => ({ id, type: "T", x: i, y: 1 })),
  edges: [{ source: "left", target: "right" }],
};
const dataset: StudioDataset = {
  id: "demo", label: "Test", revision: "1", graph,
  queue: { items: [
    { rowId: "1", leftId: "left", rightId: "right" },
    { rowId: "2", leftId: "other", rightId: "right" },
  ], total: 2 },
};

it("keeps the graph and independent queries through a review union", () => {
  const v = createStudioView({ dataset });
  const { dispatch } = v.controller;
  const scene = v.snapshot.model.graphView.scene;
  dispatch({ type: "entity", value: "other" });
  dispatch({ type: "query", value: "other" });
  dispatch({ type: "view", value: "reconciliation" });
  expect(v.snapshot.model.comparison.scene.nodes.filter(n => n.forceBoxLabel)).toHaveLength(2);
  dispatch({ type: "selectAll" });
  expect(v.snapshot.model.state.checked).toEqual(["1","2"]);
  expect(v.snapshot.model.comparison.selectedIds).toEqual(["right"]);
  dispatch({ type: "reviewQuery", value: "left" });
  expect(v.snapshot.model.comparison.filtered).toHaveLength(1);
  dispatch({ type: "view", value: "workspace" });
  expect(v.snapshot.model.graphView.scene).toBe(scene);
  expect(v.snapshot.model.state).toMatchObject({ query: "other", focusId: "other" });
  v.destroy();
});

it("aborts stale search and clears the source on focus removal", async () => {
  const search = vi.fn(async (query, signal) => ({ results: [{ id: query, label: query }] }));
  const c = createStudio({ dataset: { ...dataset, search } });
  for (const value of ["left", "right"]) {
    c.dispatch({ type: "question", value });
    c.dispatch({ type: "search" });
  }
  expect(search.mock.calls[0][1].aborted).toBe(true);
  await Promise.resolve();
  expect(c.model.answer.results[0].id).toBe("right");
  c.dispatch({ type: "open", value: "right" });
  c.dispatch({ type: "source", value: { owner: "right", id: "c", scope: "entity" } });
  c.dispatch({ type: "entity", value: "right" });
  expect(c.model.state.source).toBeNull();
  expect(renderInlineMarkdown("**x** <a>")).toBe("<strong>x</strong> &lt;a&gt;");
  c.destroy();
  expect(search.mock.calls[1][1].aborted).toBe(true);
});

it("displays a scene alone and isolates roots, mask and time", () => {
  const a = createStudio({ dataset: { ...dataset, graph: undefined, scene: graph } });
  const b = createStudio({ dataset });
  a.dispatch({ type: "visibility", key: "type:T", value: "hidden" });
  expect(a.model.graphView.scene.nodes).toHaveLength(0);
  a.dispatch({ type: "reset" });
  expect(a.model.graphView.scene).toBe(graph);
  expect(b.model.state.options.visibility.hidden).toEqual([]);
});

it("follows the citation owner across selected entities without reordering them", () => {
  const c = createStudio({ dataset });
  c.dispatch({ type: "entities", value: ["left", "right"] });
  const source = { owner: "right", scope: "selection" as const, id: "passage" };
  c.dispatch({ type: "source", value: source });
  expect(c.model.state).toMatchObject({ focusId: "right", source, selection: { entities: ["left", "right"] } });
  c.dispatch({ type: "source", value: { ...source, owner: "other" } });
  expect(c.model.state.focusId).toBe("right");
  c.destroy();
});
