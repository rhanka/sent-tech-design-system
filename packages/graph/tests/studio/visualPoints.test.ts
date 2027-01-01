import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createStudioView, type StudioDataset } from "../../src/studio";
import { bindScheduleResize } from "../../src/studio/canvas/bindScheduleResize.js";
import { fitZoomCap, MAX_FIT_BOX_HEIGHT_PX, MAX_FIT_NODE_DIAMETER_PX, shouldKeepCameraOnDatasetChange } from "../../src/studio/canvas/bindReadPixelRatio.js";
import { reviewProjection } from "../../src/studio/review.js";

// Visual points 1, 4 and 5 from BRIEF-STUDIO-VISUEL (7 is covered in
// searchPanel.test.ts, where the duplicated best result was pinned).

function walk(node: any, out: any[] = []): any[] {
  if (!node) return out;
  out.push(node);
  if (Array.isArray(node.children)) for (const child of node.children) walk(child, out);
  return out;
}

describe("keep-camera rule on dataset replacement", () => {
  const base = {
    camera: { x: 5000, y: 5000, zoom: 1 },
    previousNodeCount: 2,
    positions: new Float32Array([5000, 5000, 5040, 5000]),
    viewportWidth: 800,
    viewportHeight: 600,
    canvasHadSize: true,
  };

  it("keeps only a finite in-bounds camera with a previous node inside the new viewport", () => {
    expect(shouldKeepCameraOnDatasetChange(base)).toBe(true);
    expect(shouldKeepCameraOnDatasetChange({ ...base, previousNodeCount: 0 })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 0, y: 0, zoom: 1 } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, canvasHadSize: false })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, viewportWidth: 0 })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, positions: new Float32Array([]) })).toBe(false);
  });

  it("fits on non-finite or out-of-bounds zoom cameras", () => {
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: Number.NaN, y: 5000, zoom: 1 } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: Infinity, zoom: 1 } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: 5000, zoom: Number.NaN } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: 5000, zoom: 0.049 } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: 5000, zoom: 50.01 } })).toBe(false);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: 5000, zoom: 0.05 } })).toBe(true);
    expect(shouldKeepCameraOnDatasetChange({ ...base, camera: { x: 5000, y: 5000, zoom: 50 } })).toBe(true);
  });
});

describe("point 1: names at the opening fit, bounded node size", () => {
  it("caps the fit zoom so box height and node diameter stay bounded on screen", () => {
    // One focused-size node (radius 5.55 world units): diameter budget.
    expect(fitZoomCap({ nodeSizes: [5.55], nodeShapes: [0] }))
      .toBeCloseTo(MAX_FIT_NODE_DIAMETER_PX / (2 * 5.55));
    // A box glyph (shape code 5): height budget is tighter.
    expect(fitZoomCap({ nodeSizes: [3], nodeShapes: [5] }))
      .toBeCloseTo(MAX_FIT_BOX_HEIGHT_PX / 18);
    expect(fitZoomCap({})).toBe(Infinity);
    expect(fitZoomCap(null)).toBe(Infinity);
  });

  it("M4 scales the fit caps by pixelRatio (target zoom is in physical px)", () => {
    // On a 2x display the same CSS diameter needs twice the physical zoom.
    expect(fitZoomCap({ nodeSizes: [5.55], nodeShapes: [0] }, 2))
      .toBeCloseTo(2 * MAX_FIT_NODE_DIAMETER_PX / (2 * 5.55));
    expect(fitZoomCap({ nodeSizes: [3], nodeShapes: [5] }, 2))
      .toBeCloseTo(2 * MAX_FIT_BOX_HEIGHT_PX / 18);
    expect(fitZoomCap({ nodeSizes: [5.55] }, 1))
      .toBeCloseTo(MAX_FIT_NODE_DIAMETER_PX / (2 * 5.55));
  });

  it("labels box nodes the renderer does not label in-box, and skips the ones it does", () => {
    const ctx: any = {
      labelMode: "plain",
      labelsHidden: false,
      hoveredNodeId: null,
      focusId: null,
      selectedIds: [],
      draggingNodeId: null,
      labelEligibleIds: ["boxy", "inbox", "round"],
      labelMaxChars: undefined,
      NODE_RADIUS: 3,
      camera: { x: 0, y: 0, zoom: 1 },
      canvas: { width: 800, height: 600, getBoundingClientRect: () => ({ width: 800, height: 600 }) },
      payload: {
        renderGraph: { positions: new Float32Array([0, 0, 100, 0, 200, 0]) },
        nodeIndexById: new Map([["boxy", 0], ["inbox", 1], ["round", 2]]),
        nodeById: new Map([
          ["boxy", { id: "boxy", label: "Boxy", shape: "box" }],
          ["inbox", { id: "inbox", label: "Inbox", shape: "roundedbox" }],
          ["round", { id: "round", label: "Round", shape: "dot" }],
        ]),
        style: { nodeSizes: [3, 3, 3], nodeLabels: ["", "Inbox", ""] },
      },
    };
    bindScheduleResize(ctx);
    ctx.updateLabels();
    expect(ctx.labels.map((l: any) => l.label).sort()).toEqual(["Boxy", "Round"]);
  });

  it("limits labels on a narrow canvas and clamps them inside it", () => {
    const ids = Array.from({ length: 12 }, (_, i) => "n" + i);
    const ctx: any = {
      labelMode: "plain",
      labelsHidden: false,
      hoveredNodeId: "n11",
      focusId: null,
      selectedIds: [],
      draggingNodeId: null,
      labelEligibleIds: ids,
      labelMaxChars: undefined,
      NODE_RADIUS: 3,
      nodeDegrees: ids.map((_, i) => i),
      camera: { x: 0, y: 0, zoom: 1 },
      canvas: { width: 390, height: 600, getBoundingClientRect: () => ({ width: 390, height: 600 }) },
      payload: {
        renderGraph: { positions: new Float32Array(ids.flatMap((_, i) => [i * 30 - 150, 0])) },
        nodeIndexById: new Map(ids.map((id, i) => [id, i])),
        nodeById: new Map(ids.map(id => [id, { id, label: "Node " + id, shape: "dot" }])),
        style: { nodeSizes: ids.map(() => 3), nodeLabels: ids.map(() => "") },
      },
    };
    bindScheduleResize(ctx);
    ctx.updateLabels();
    expect(ctx.labels.length).toBeLessThanOrEqual(8);
    expect(ctx.labels.some((l: any) => l.id === "n11")).toBe(true);
    for (const label of ctx.labels) {
      expect(label.x).toBeGreaterThanOrEqual(44);
      expect(label.x).toBeLessThanOrEqual(390 - 44);
    }
  });

  it("M2 culls labels of nodes outside the viewport instead of piling them at the edges", () => {
    const ids = ["in", "left", "right", "top", "bottom"];
    const ctx: any = {
      labelMode: "plain",
      labelsHidden: false,
      hoveredNodeId: null,
      focusId: null,
      selectedIds: [],
      draggingNodeId: null,
      labelEligibleIds: ids,
      labelMaxChars: undefined,
      NODE_RADIUS: 3,
      nodeDegrees: [1, 1, 1, 1, 1],
      camera: { x: 0, y: 0, zoom: 1 },
      canvas: { width: 400, height: 300, getBoundingClientRect: () => ({ width: 400, height: 300 }) },
      payload: {
        // Screen centre is (200,150): "in" is dead centre, the rest are off-canvas.
        renderGraph: { positions: new Float32Array([0, 0, -500, 0, 500, 0, 0, -500, 0, 500]) },
        nodeIndexById: new Map(ids.map((id, i) => [id, i])),
        nodeById: new Map(ids.map(id => [id, { id, label: "Node " + id, shape: "dot" }])),
        style: { nodeSizes: ids.map(() => 3), nodeLabels: ids.map(() => "") },
      },
    };
    bindScheduleResize(ctx);
    ctx.updateLabels();
    expect(ctx.labels.map((l: any) => l.id)).toEqual(["in"]);
  });

  it("M5 applies the narrow-canvas cap after skipping renderer-labeled boxes", () => {
    const ids = Array.from({ length: 12 }, (_, i) => "n" + i);
    const ctx: any = {
      labelMode: "plain",
      labelsHidden: false,
      hoveredNodeId: null,
      focusId: null,
      selectedIds: [],
      draggingNodeId: null,
      labelEligibleIds: ids,
      labelMaxChars: undefined,
      NODE_RADIUS: 3,
      // The five highest-degree nodes are boxes the renderer labels in-box.
      nodeDegrees: ids.map((_, i) => (i < 5 ? 20 - i : 7 - (i - 5))),
      camera: { x: 0, y: 0, zoom: 1 },
      canvas: { width: 390, height: 600, getBoundingClientRect: () => ({ width: 390, height: 600 }) },
      payload: {
        renderGraph: { positions: new Float32Array(ids.flatMap((_, i) => [i * 25 - 140, 0])) },
        nodeIndexById: new Map(ids.map((id, i) => [id, i])),
        nodeById: new Map(ids.map((id, i) => [id, { id, label: "Node " + id, shape: i < 5 ? "roundedbox" : "dot" }])),
        style: { nodeSizes: ids.map(() => 3), nodeLabels: ids.map((_, i) => (i < 5 ? "inbox" : "")) },
      },
    };
    bindScheduleResize(ctx);
    ctx.updateLabels();
    expect(ctx.labels.map((l: any) => l.id).sort()).toEqual(["n10", "n11", "n5", "n6", "n7", "n8", "n9"]);
  });
});

describe("point 1 (minor): studio.css phone rules", () => {
  const css = readFileSync(new URL("../../src/studio/studio.css", import.meta.url), "utf8");
  const containerBlock = css.match(/@container \(max-width: 56rem\) \{([\s\S]*?)\n\}/)?.[1] ?? "";

  it("M3 does not target the query container itself inside @container", () => {
    expect(containerBlock).not.toMatch(/\.st-studio\s*\{[^}]*overflow-x/);
    expect(containerBlock).toMatch(/overflow-x:\s*hidden/);
  });

  it("M6 gives phone buttons a 44px minimum width as well as height", () => {
    expect(containerBlock).toMatch(/\.st-button\.st-button\s*\{[^}]*min-width:\s*44px/);
    expect(containerBlock).toMatch(/\.st-button\.st-button\s*\{[^}]*min-height:\s*44px/);
  });
});

describe("point 4: empty selection sections folded; point 6: no raw id alone", () => {
  it("folds Types/Communities sections at 0 and does not repeat the raw id under the label", () => {
    const dataset: StudioDataset = {
      id: "demo", label: "Demo", revision: "1",
      graph: {
        nodes: [
          { id: "a", label: "Alpha", type: "Widget", community_name: "C1", x: 0, y: 0 },
          { id: "b", label: "Beta", type: "Widget", community_name: "C1", x: 10, y: 0 },
        ],
        links: [{ source: "a", target: "b", relation: "expose" }],
      },
    };
    const view = createStudioView({
      dataset,
      state: { focusId: "a", selection: { types: [], communities: [], entities: ["a"] } },
    }, "SelectionPanel");
    const widgets = walk(view.snapshot.right);
    const byKey = (key: string) => widgets.find(w => w.kind === "section" && w.key === key);
    expect(byKey("sel-types")?.label).toContain("· 0");
    expect(byKey("sel-types")?.expanded).toBe(false);
    expect(byKey("sel-communities")?.expanded).toBe(false);
    expect(byKey("sel-entities")?.expanded).toBe(true);
    // The entity heading is the label; the raw id "a" is not repeated alone.
    expect(widgets.some(w => w.kind === "heading" && w.label === "Alpha")).toBe(true);
    expect(widgets.some(w => w.kind === "muted" && w.label === "a")).toBe(false);
    view.destroy();
  });
});

describe("point 5: reconciliation preview keeps pair and neighbours in frame", () => {
  it("clamps neighbour positions around the focal pair so no link runs off drawing", () => {
    const graph: any = {
      nodes: [
        { id: "a", label: "Alpha", type: "Widget", x: 360, y: 280 },
        { id: "b", label: "Beta", type: "Widget", x: 420, y: 280 },
        { id: "far1", label: "Far One", type: "Widget", x: 9000, y: -7000 },
        { id: "far2", label: "Far Two", type: "Widget", x: -8000, y: 6000 },
      ],
      links: [
        { source: "b", target: "far1", relation: "expose" },
        { source: "a", target: "far2", relation: "has" },
      ],
    };
    const index = new Map(graph.nodes.map((n: any) => [n.id, n]));
    const dataset: StudioDataset = {
      id: "demo", label: "Demo", revision: "1", graph,
      queue: { items: [{ rowId: "r1", leftId: "a", rightId: "b" }], total: 1 } as StudioDataset["queue"],
    };
    const project = reviewProjection(dataset, graph, index as never);
    const state: any = {
      reviewQuery: "", checked: [], active: "r1", activeView: "reconciliation",
      question: "", focusId: null, source: null,
      selection: { types: [], communities: [], entities: [] },
      options: { groupBy: { grouped: [] }, visibility: { hidden: [], solo: [] }, showWeakLinks: true, timeCursor: null },
    };
    const { scene } = project(state, { pixelRatio: 1, measure: (t: string) => t.length * 6 });
    const byId = new Map(scene.nodes.map((n: any) => [n.id, n]));
    for (const id of ["far1", "far2"]) {
      const node = byId.get(id);
      expect(node, id).toBeTruthy();
      expect(Math.abs(node.x - 360)).toBeLessThanOrEqual(260);
      expect(Math.abs(node.y - 280)).toBeLessThanOrEqual(170);
    }
    // Every drawn edge has both endpoints in the scene.
    const ids = new Set(scene.nodes.map((n: any) => n.id));
    for (const edge of scene.edges) {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    }
  });
});
