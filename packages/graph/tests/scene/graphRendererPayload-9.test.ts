import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload, colorForChurn, colorForGroup } from "../scene/profile";
import { COLOR_BY_CHURN, COLOR_BY_FOLDER, COLOR_BY_LAYER } from "../../src/scene";

describe("Color-by Folder vs Layer (Lot 4, R4)", () => {
  const GROUP = "Folder-A";
const TYPE = "Layer-Z";
const makeScene = () => ({
    nodes: [{ id: "a", label: "A", x: 0, y: 0, weight: 1, group: GROUP, type: TYPE }],
    edges: [],
    stats: { nodeCount: 1, edgeCount: 0, weakEdgeCount: 0, communityCount: 1 },
  });
  it("precondition: the two keys map to distinct palette colours", () => {
    expect(colorForGroup(GROUP)).not.toBe(colorForGroup(TYPE));
  });
  it("defaults to Folder (community/container) keying when colorBy is unset", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    expect(payload.nodeById.get("a").color).toBe(colorForGroup(GROUP));
  });
  it("Folder keys the node colour on node.group; Layer keys it on node_type", () => {
    const folder = buildGraphRendererPayload(makeScene(), { nodeRadius: 3, colorBy: COLOR_BY_FOLDER });
    const layer = buildGraphRendererPayload(makeScene(), { nodeRadius: 3, colorBy: COLOR_BY_LAYER });
    expect(folder.nodeById.get("a").color).toBe(colorForGroup(GROUP));
    expect(layer.nodeById.get("a").color).toBe(colorForGroup(TYPE));
    expect(Array.from(layer.style.nodeColors)).not.toEqual(Array.from(folder.style.nodeColors));
  });
  it("explicit colorBy:'folder' is byte-identical to the unset default", () => {
    const def = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    const folder = buildGraphRendererPayload(makeScene(), { nodeRadius: 3, colorBy: COLOR_BY_FOLDER });
    expect(Array.from(folder.style.nodeColors)).toEqual(Array.from(def.style.nodeColors));
  });
  it("selection and focus preserve the active group/type colour", () => {
    const selected = buildGraphRendererPayload(makeScene(), {
      nodeRadius: 3,
      colorBy: COLOR_BY_LAYER,
      selectedIds: ["a"],
    });
    const focused = buildGraphRendererPayload(makeScene(), {
      nodeRadius: 3,
      colorBy: COLOR_BY_LAYER,
      focusId: "a",
    });
    expect(selected.nodeById.get("a").color).toBe(colorForGroup(TYPE));
    expect(focused.nodeById.get("a").color).toBe(colorForGroup(TYPE));
    expect([...selected.baseStyle.nodeColors.slice(0, 3)]).toEqual([
      ...focused.baseStyle.nodeColors.slice(0, 3),
    ]);
  });
});

describe("Color-by Churn heat ramp (Lot 5, R4/D2)", () => {
  it("exports a deterministic low→high sequential ramp", () => {
    expect(colorForChurn(0)).toBe("#e2e8f0");
    expect(colorForChurn(1)).toBe("#ef4444");
    expect(colorForChurn(-1)).toBe("#e2e8f0");
    expect(colorForChurn(2)).toBe("#ef4444");
  });
  it("uses explicit churn/activity scalars when present", () => {
    const payload = buildGraphRendererPayload(
      {
        nodes: [
          { id: "cold", x: 0, y: 0, churn: 0 },
          { id: "hot", x: 1, y: 1, churn: 10 },
        ],
        edges: [],
      },
      { nodeRadius: 3, colorBy: COLOR_BY_CHURN },
    );
    expect(payload.nodeById.get("cold").color).toBe(colorForChurn(0));
    expect(payload.nodeById.get("hot").color).toBe(colorForChurn(1));
  });
  it("falls back to normalized degree when no churn source exists", () => {
    const payload = buildGraphRendererPayload(
      {
        nodes: [
          { id: "hub", x: 0, y: 0 },
          { id: "leaf1", x: 1, y: 1 },
          { id: "leaf2", x: 2, y: 2 },
        ],
        edges: [
          { source: "hub", target: "leaf1" },
          { source: "hub", target: "leaf2" },
        ],
      },
      { nodeRadius: 3, colorBy: COLOR_BY_CHURN },
    );
    expect(payload.nodeById.get("hub").color).toBe(colorForChurn(1));
    expect(payload.nodeById.get("leaf1").color).toBe(colorForChurn(0.5));
  });
  it("does not throw on a many-node churn scene (no spread over node values)", () => {
    const N = 150000;
    const nodes = new Array(N);
    for (let i = 0; i < N; i++) {
      nodes[i] = { id: `n${i}`, x: i % 500, y: (i / 500) | 0, churn: i % 37 };
    }
    let payload;
    expect(() => {
      payload = buildGraphRendererPayload({ nodes, edges: [] }, { nodeRadius: 3, colorBy: COLOR_BY_CHURN });
    }).not.toThrow();
    expect(payload.renderGraph.nodeIds.length).toBe(N);
    expect(payload.nodeById.get(`n${36}`).color).toBe(colorForChurn(1));
  });
});
