import { expect, it } from "vitest";
import { createStudio, type StudioDataset, type StudioProps } from "../../src/studio";

const scene = {
  nodes: [
    { id: "a", label: "Bouton", type: "Component", community_name: "C1", x: 0, y: 0 },
    { id: "b", label: "Lien", type: "Prop", community_name: "C1", x: 60, y: 20 },
  ],
  links: [{ source: "a", target: "b", relation: "expose" }],
};
const windowScene = {
  nodes: [{ id: "a", label: "Bouton", type: "Component", x: 0, y: 0 }],
  links: [],
};

it("uses server typeCounts (12) over the single loaded window node", () => {
  const dataset: StudioDataset = {
    id: "demo", label: "Atelier", revision: "1", scene: windowScene,
    typeCounts: [{ key: "Prop", count: 5 }, { key: "Component", count: 12 }],
  };
  const c = createStudio({ dataset });
  expect(c.model.types).toEqual([
    { key: "Component", count: 12 },
    { key: "Prop", count: 5 },
  ]);
  c.destroy();
});

it("falls back to local counts when typeCounts are omitted", () => {
  const dataset: StudioDataset = { id: "demo", label: "Atelier", revision: "1", scene: windowScene };
  const c = createStudio({ dataset });
  expect(c.model.types).toEqual([{ key: "Component", count: 1 }]);
  c.destroy();
});

it("publishes details/indexSize/queueStatus and preserves scene and selection on a detail update", () => {
  const dataset: StudioDataset = { id: "demo", label: "Atelier", revision: "1", graph: scene };
  const initialState = { selection: { types: [], communities: [], entities: [] as string[] }, focusId: null };
  const props: StudioProps = {
    dataset, state: initialState,
    details: { a: { description: "old" } }, indexSize: "loading", queueStatus: "loading",
    load: "loading", models: { items: [{ id: "m1", label: "Atelier" }], pending: false, select: () => {} },
    patch: { authorized: false, run: async () => ({ valid: true, stale: false }) },
  };
  const c = createStudio(props);
  expect(c.model.details).toEqual({ a: { description: "old" } });
  expect(c.model.indexSize).toBe("loading");
  expect(c.model.queueStatus).toBe("loading");

  c.dispatch({ type: "open", value: "a" });
  const sceneBefore = c.model.graphView.scene;
  const graphBefore = c.model.graph;
  const stateBefore = c.model.state;
  expect(c.model.state).toMatchObject({ focusId: "a", selection: { entities: ["a"] } });

  const details = { a: { description: "compact", type: "Component", citationCount: 2 } };
  c.update({ ...props, state: initialState, details, indexSize: 12, queueStatus: undefined });
  expect(c.model.details).toBe(details);
  expect(c.model.indexSize).toBe(12);
  expect(c.model.queueStatus).toBeUndefined();
  expect(c.model.graphView.scene).toBe(sceneBefore);
  expect(c.model.graph).toBe(graphBefore);
  expect(c.model.state).toBe(stateBefore);
  expect(c.model.state).toMatchObject({ focusId: "a", selection: { entities: ["a"] } });

  // A new state reference is applied; the same reference is not re-applied.
  c.update({ ...props, details, indexSize: 12, state: { query: "Bouton" } });
  expect(c.model.state.query).toBe("Bouton");
  expect(c.model.state.selection.entities).toEqual(["a"]);
  c.destroy();
});

it("keeps old props working without the new optional fields", () => {
  const c = createStudio({ dataset: { id: "demo", label: "Atelier", revision: "1", graph: scene } });
  expect(c.model.details).toBeUndefined();
  expect(c.model.indexSize).toBeUndefined();
  expect(c.model.queueStatus).toBeUndefined();
  expect(c.model.graph).toBe(scene);
  c.dispatch({ type: "entity", value: "b" });
  expect(c.model.state).toMatchObject({ focusId: "b", selection: { entities: ["b"] } });
  c.destroy();
});

it("handles focus and clearCommunities intents", () => {
  const c = createStudio({ dataset: { id: "demo", label: "Atelier", revision: "1", graph: scene } });
  c.dispatch({ type: "open", value: "a" });
  c.dispatch({ type: "focus", value: null });
  expect(c.model.state).toMatchObject({ focusId: null, selection: { entities: ["a"] } });
  c.dispatch({ type: "focus", value: "b" });
  expect(c.model.state.focusId).toBe("b");

  c.dispatch({ type: "communities" });
  expect(c.model.state.options.groupBy.grouped.some(k => k.startsWith("community:"))).toBe(true);
  c.dispatch({ type: "clearCommunities" });
  expect(c.model.state.options.groupBy.grouped.filter(k => k.startsWith("community:"))).toEqual([]);
  c.destroy();
});
