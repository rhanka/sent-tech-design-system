import { describe, expect, it } from "vitest";
import { buildGraphRendererPayload, buildScene } from "../scene/profile";
import { DEFAULT_LABEL_MAX_CHARS, isBoxShape, LABEL_ZOOM_THRESHOLD, MAX_PRINCIPAL_HUB_LABELS, selectPrincipalHubLabels } from "../../src/scene";

describe("buildGraphRendererPayload main-graph box label truncation (regression)", () => {
  const longChapter =
    "Part I, Chapter I: Being a Reprint of the Reminiscences of John H. Watson, M.D., Late of the Army Medical Department";
const makeMainScene = () => {
    const nodes = [
      { id: "chap", label: longChapter, type: "ChapterOrStory", shape: "roundedbox", x: 0, y: 0, weight: 1 },
    ];
    const edges = [];
    for (let i = 0; i < 12; i += 1) {
      nodes.push({ id: `e${i}`, label: `E${i}`, type: "Character", shape: "diamond", x: i, y: 40, weight: 1 });
      edges.push({ source: "chap", target: `e${i}` });
    }
    return { nodes, edges };
  };
  it("truncates a long main-graph box label (no forceBoxLabel) while keeping node.label full", () => {
    const payload = buildGraphRendererPayload(makeMainScene(), { nodeRadius: 3 });
    const idx = payload.nodeIndexById.get("chap");
    const drawn = payload.baseStyle.nodeLabels[idx];
    expect(drawn).toBeTruthy();
    expect(drawn.endsWith("…")).toBe(true);
    expect([...drawn].length).toBeLessThanOrEqual(DEFAULT_LABEL_MAX_CHARS + 1);
    expect(payload.nodeById.get("chap").label).toBe(longChapter);
  });
  it("honours labelMaxChars on main-graph box nodes", () => {
    const payload = buildGraphRendererPayload(makeMainScene(), { nodeRadius: 3, labelMaxChars: 8 });
    const idx = payload.nodeIndexById.get("chap");
    expect([...payload.baseStyle.nodeLabels[idx]].length).toBeLessThanOrEqual(9);
  });
});

describe("selectPrincipalHubLabels (pure top-K-by-degree selection)", () => {
  const hubs = Array.from({ length: 8 }, (_, i) => ({ index: i, degree: i + 1 }));
  it("keeps exactly the top-K highest-degree hubs when zoomed OUT", () => {
    const keep = selectPrincipalHubLabels(hubs, 0);
    expect(keep.size).toBe(MAX_PRINCIPAL_HUB_LABELS);
    expect([...keep].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7]);
    expect(keep.has(0)).toBe(false);
    expect(keep.has(2)).toBe(false);
  });
  it("reveals ALL gated hubs once zoomed in past the threshold", () => {
    const keep = selectPrincipalHubLabels(hubs, LABEL_ZOOM_THRESHOLD + 0.5);
    expect(keep.size).toBe(8);
  });
  it("is exactly at the threshold still treated as zoomed OUT (top-K only)", () => {
    const keep = selectPrincipalHubLabels(hubs, LABEL_ZOOM_THRESHOLD);
    expect(keep.size).toBe(MAX_PRINCIPAL_HUB_LABELS);
  });
  it("breaks degree ties by lowest node index (deterministic)", () => {
    const tied = [
      { index: 5, degree: 10 },
      { index: 2, degree: 10 },
      { index: 9, degree: 10 },
    ];
    const keep = selectPrincipalHubLabels(tied, 0, { k: 2 });
    expect([...keep].sort((a, b) => a - b)).toEqual([2, 5]);
  });
  it("does not exceed the candidate count (fewer hubs than K)", () => {
    const keep = selectPrincipalHubLabels([{ index: 1, degree: 3 }], 0);
    expect(keep.size).toBe(1);
  });
});

describe("buildGraphRendererPayload principal-character label LOD (integration)", () => {
  const characterHubGraph = (hubCount = 8) => {
    const nodes = [];
    const links = [];
    for (let i = 0; i < hubCount; i += 1) {
      nodes.push({ id: `c${i}`, label: `Character number ${i}`, node_type: "Character" });
    }
    for (let i = 0; i < hubCount; i += 1) {
      for (let j = i + 1; j < hubCount; j += 1) links.push({ source: `c${i}`, target: `c${j}` });
    }
    for (let i = 0; i < hubCount; i += 1) {
      for (let k = 0; k < i; k += 1) {
        const leaf = `c${i}_leaf${k}`;
        nodes.push({ id: leaf });
        links.push({ source: `c${i}`, target: leaf });
      }
    }
    return { nodes, links };
  };
const labelOf = (payload, id) => payload.baseStyle.nodeLabels[payload.nodeIndexById.get(id)];
const countLabels = (payload) =>
    payload.baseStyle.nodeLabels.filter((l) => typeof l === "string" && l.length > 0).length;
  it("labels exactly the top-K principal characters at the default (zoomed-out) view", () => {
    const scene = buildScene(characterHubGraph(8));
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    expect(countLabels(payload)).toBe(MAX_PRINCIPAL_HUB_LABELS);
    for (const id of ["c7", "c6", "c5", "c4", "c3"]) expect(labelOf(payload, id)).toBeTruthy();
    for (const id of ["c2", "c1", "c0"]) expect(labelOf(payload, id)).toBe("");
  });
  it("reveals every gated character name when zoomed in past the threshold", () => {
    const scene = buildScene(characterHubGraph(8));
    const payload = buildGraphRendererPayload(scene, {
      nodeRadius: 3,
      zoom: LABEL_ZOOM_THRESHOLD + 1,
    });
    expect(countLabels(payload)).toBe(8);
    for (let i = 0; i < 8; i += 1) expect(labelOf(payload, `c${i}`)).toBeTruthy();
  });
  it("does not regress a graph with ≤ K hubs (all stay labelled at any zoom)", () => {
    const scene = buildScene(characterHubGraph(3));
    const payload = buildGraphRendererPayload(scene, { nodeRadius: 3 });
    expect(countLabels(payload)).toBe(3);
  });
});

describe("isBoxShape", () => {
  it("recognises the box-category scene shapes (case-insensitive)", () => {
    expect(isBoxShape("box")).toBe(true);
    expect(isBoxShape("roundedbox")).toBe(true);
    expect(isBoxShape("RoundedBox")).toBe(true);
  });
  it("rejects every non-box shape (their labels may use the DOM overlay)", () => {
    for (const shape of ["dot", "diamond", "star", "hexagon", "triangle", "square", "", null, undefined]) {
      expect(isBoxShape(shape)).toBe(false);
    }
  });
});
