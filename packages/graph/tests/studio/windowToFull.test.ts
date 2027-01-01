import { expect, it } from "vitest";
import { buildWindowScene } from "../../src/scene";
import { createStudioView, type StudioDataset } from "../../src/studio";

const fullGraph = {
  nodes: [
    { id: "a", label: "Alpha", type: "Widget", community_name: "C1", x: 0, y: 0 },
    { id: "b", label: "Beta", type: "Widget", community_name: "C1", x: 10, y: 0 },
    { id: "c", label: "Gamma", type: "Gadget", community_name: "C2", x: 20, y: 0 },
  ],
  links: [
    { source: "a", target: "b", relation: "expose" },
    { source: "b", target: "c", relation: "expose" },
  ],
};

it("keeps selection, grouping and camera when a window dataset is replaced by the full dataset", () => {
  const windowScene = buildWindowScene({
    nodes: fullGraph.nodes.slice(0, 2),
    edges: fullGraph.links.slice(0, 1),
    limit: 2,
  });
  const windowDataset: StudioDataset = {
    id: "demo", label: "Demo", revision: "window",
    scene: windowScene, corpusNodeCount: 3,
  };
  const view = createStudioView({ dataset: windowDataset });
  expect(view.controller.model.graphView.scene.nodes.map((n: any) => n.id)).toEqual(
    expect.arrayContaining(["a", "b"]));
  expect(view.controller.model.graphView.scene.nodes.map((n: any) => n.id)).not.toContain("c");

  view.controller.dispatch({ type: "open", value: "a" });
  view.controller.dispatch({ type: "visibility", key: "community:C1", value: "grouped" });
  // The canvas stores the moved camera in the view's camera map (mount.js
  // saves it there on a view switch and on cleanup).
  const movedCamera = { x: 12, y: 34, zoom: 2 };
  view.ui.cameras.workspace = movedCamera;
  const savedState = view.controller.model.state;

  const fullDataset: StudioDataset = { id: "demo", label: "Demo", revision: "full", graph: fullGraph };
  view.controller.update({ dataset: fullDataset, state: savedState });

  const model = view.controller.model;
  expect(model.graph).toBe(fullGraph);
  expect(model.state.selection.entities).toEqual(["a"]);
  expect(model.state.focusId).toBe("a");
  expect(model.state.options.groupBy.grouped).toContain("community:C1");
  expect(view.ui.cameras.workspace).toEqual(movedCamera);
  const sceneIds = model.graphView.scene.nodes.map((n: any) => n.id);
  expect(sceneIds).toContain("c");
  expect(model.graphView.scene.nodes.some((n: any) => n.community_node_kind === "community")).toBe(true);
  view.destroy();
});
