import { describe, expect, it, vi } from "vitest";
import { createStudio, type StudioDataset } from "../../src/studio";

// B1: replacing the dataset in place (window -> full, same id) must publish
// the new dataset everywhere, use its search/taxonomy/graph, and abort
// in-flight search/decide work from the previous dataset.
const taxonomy = {
  schema: "engram_ontology_class_hierarchies_v1",
  hierarchies: {
    main: {
      root_class_ids: ["class:Root"],
      classes_by_id: {
        "class:Root": {
          id: "class:Root", label: "Root", parent_id: null, child_ids: ["class:SubA"],
          level: 0, member_node_types: ["Widget"],
        },
        "class:SubA": {
          id: "class:SubA", label: "SubA", parent_id: "class:Root", child_ids: [],
          level: 1, member_node_types: ["Widget"],
        },
      },
    },
  },
};

const fullGraph = {
  nodes: [
    { id: "a", label: "Alpha", type: "Widget", community_name: "C1", version: "v2", x: 0, y: 0 },
    { id: "b", label: "Beta", type: "Widget", community_name: "C1", x: 10, y: 0 },
  ],
  links: [{ source: "a", target: "b", relation: "expose" }],
};

const windowDataset: StudioDataset = {
  id: "demo", label: "Demo", revision: "window",
  scene: { nodes: fullGraph.nodes.slice(0, 1), edges: [], stats: { windowed: true } } as StudioDataset["scene"],
  corpusNodeCount: 2,
};

function fullDatasetWith(search?: StudioDataset["search"]): StudioDataset {
  return {
    id: "demo", label: "Demo", revision: "full", graph: fullGraph, taxonomy,
    layoutDispatch: "sync",
    ...(search ? { search } : {}),
  } as StudioDataset;
}

describe("B1 in-place dataset replacement", () => {
  it("publishes the new dataset (graph/properties, not the window)", () => {
    const c = createStudio({ dataset: windowDataset });
    expect(c.model.dataset).toBe(windowDataset);
    const full = fullDatasetWith();
    c.update({ dataset: full });
    expect(c.model.dataset).toBe(full);
    expect(c.model.graph).toBe(fullGraph);
    expect(c.model.dataset?.graph).toBe(fullGraph);
    c.destroy();
  });

  it("searches with the full dataset search after replacement", async () => {
    const c = createStudio({ dataset: windowDataset });
    c.dispatch({ type: "question", value: "alpha" });
    c.dispatch({ type: "search" });
    expect(c.model.answer).toBeNull();
    const search = vi.fn(async (query: string) => ({ results: [{ id: "a", label: query }] }));
    c.update({ dataset: fullDatasetWith(search) });
    c.dispatch({ type: "search" });
    await Promise.resolve(); await Promise.resolve();
    expect(search).toHaveBeenCalledTimes(1);
    expect(c.model.answer?.results).toEqual([{ id: "a", label: "alpha" }]);
    c.destroy();
  });

  it("groups ontology levels from the full dataset taxonomy after replacement", () => {
    const c = createStudio({ dataset: windowDataset });
    c.update({ dataset: fullDatasetWith() });
    c.dispatch({ type: "level", value: 0 });
    expect(c.model.state.options.groupBy.grouped).toContain("ontology:class:Root");
    c.destroy();
  });

  it("aborts an in-flight search from the window and never lets it overwrite the full answer", async () => {
    let release!: (v: { results: { id: string; label: string }[] }) => void;
    const staleSearch = vi.fn(() => new Promise<{ results: { id: string; label: string }[] }>(resolve => { release = resolve; }));
    const windowWithSearch: StudioDataset = { ...windowDataset, search: staleSearch as StudioDataset["search"] };
    const c = createStudio({ dataset: windowWithSearch });
    c.dispatch({ type: "question", value: "alpha" });
    c.dispatch({ type: "search" });
    const staleSignal = staleSearch.mock.calls[0]![1] as AbortSignal;
    const freshSearch = vi.fn(async () => ({ results: [{ id: "b", label: "fresh" }] }));
    c.update({ dataset: fullDatasetWith(freshSearch) });
    expect(staleSignal.aborted).toBe(true);
    release({ results: [{ id: "a", label: "stale" }] });
    await Promise.resolve(); await Promise.resolve();
    expect(c.model.answer ?? null).toBeNull();
    c.dispatch({ type: "search" });
    await Promise.resolve(); await Promise.resolve();
    expect(c.model.answer?.results).toEqual([{ id: "b", label: "fresh" }]);
    c.destroy();
  });

  it("aborts an in-flight legacy decide from the previous dataset on replacement", async () => {
    let release!: (v: { stale: boolean; refusal?: string }) => void;
    const decide = vi.fn((_: unknown, signal: AbortSignal) => new Promise<{ stale: boolean; refusal?: string }>(resolve => { release = resolve; void signal; }));
    const queue = { items: [{ rowId: "r1", leftId: "a", rightId: "b" }], total: 1 };
    const c = createStudio({
      dataset: { ...windowDataset, queue, graph: fullGraph } as StudioDataset,
      review: { authorized: true, decide: decide as never },
    });
    c.dispatch({ type: "view", value: "reconciliation" });
    void c.model.decision.submit?.("accept");
    expect(c.model.decision.pending).toBe(true);
    const decideSignal = decide.mock.calls[0]![1] as AbortSignal;
    c.update({ dataset: { ...fullDatasetWith(), queue } as StudioDataset,
      review: { authorized: true, decide: decide as never } });
    expect(decideSignal.aborted).toBe(true);
    expect(c.model.decision.pending).toBe(false);
    release({ stale: true, refusal: "late" });
    await Promise.resolve(); await Promise.resolve();
    expect(c.model.decision.stale).toBe(false);
    expect(c.model.decision.error).toBeUndefined();
    c.destroy();
  });
});
