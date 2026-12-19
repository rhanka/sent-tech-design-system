import { describe, expect, it } from "vitest";
import { buildConnectedDimStyle, DEFAULT_LABEL_MAX_CHARS, truncateLabel } from "../../src/scene";
import { buildGraphRendererPayload } from "../scene/profile";
import { labelSetFromPayload } from "./graphRendererPayload-fixture1";

describe("boxed-label degree threshold (item 2)", () => {
  it("selects only nodes whose degree >= 0.15 * maxDegree", () => {
    const nodes = [
      { id: "h", label: "Hub", x: 0, y: 0, weight: 1 },
      { id: "m", label: "Mid", x: 50, y: 0, weight: 1 },
    ];
    const edges = [{ source: "h", target: "m" }];
    for (let i = 0; i < 9; i += 1) {
      nodes.push({ id: `l${i}`, label: `Leaf${i}`, x: i, y: 50, weight: 1 });
      edges.push({ source: "h", target: `l${i}` });
    }
    nodes.push({ id: "x", label: "X", x: 80, y: 50, weight: 1 });
    edges.push({ source: "m", target: "x" });
    const payload = buildGraphRendererPayload({ nodes, edges }, { nodeRadius: 3 });
    const labelled = labelSetFromPayload(payload, 0.15);
    expect(labelled).toContain("h");
    expect(labelled).toContain("m");
    expect(labelled).not.toContain("l0");
    expect(labelled).not.toContain("x");
  });
});

describe("forceBoxLabel (reconciliation focal-pair override)", () => {
  it("forces the in-box label for flagged box nodes regardless of degree/god-class", () => {
    const nodes = [
      { id: "twin-a", label: "Dr. Watson", type: "Character", shape: "roundedbox", forceBoxLabel: true, x: 0, y: 0, weight: 1 },
      { id: "twin-b", label: "Dr. Watson", type: "Character", shape: "roundedbox", forceBoxLabel: true, x: 30, y: 0, weight: 1 },
    ];
    const edges = [{ source: "twin-a", target: "twin-b", relation: "≈ reconcile" }];
    for (let i = 0; i < 9; i += 1) {
      nodes.push({ id: `n${i}`, label: `N${i}`, type: "Character", shape: "diamond", x: i, y: 50, weight: 1 });
      edges.push({ source: "twin-a", target: `n${i}` });
    }
    const payload = buildGraphRendererPayload({ nodes, edges }, { nodeRadius: 3 });
    const aIdx = payload.nodeIndexById.get("twin-a");
    const bIdx = payload.nodeIndexById.get("twin-b");
    expect(payload.baseStyle.nodeShapes[aIdx]).toBe(payload.baseStyle.nodeShapes[bIdx]);
    expect(payload.baseStyle.nodeLabels[aIdx]).toBe("Dr. Watson");
    expect(payload.baseStyle.nodeLabels[bIdx]).toBe("Dr. Watson");
    const dimmed = buildConnectedDimStyle(payload, { selectedIds: ["twin-a", "twin-b"] });
    expect(dimmed.nodeLabels[bIdx]).toBe("Dr. Watson");
  });
  it("does NOT force labels on unflagged nodes (main-view gate untouched)", () => {
    const nodes = [
      { id: "hub", label: "Hub", type: "Work", shape: "roundedbox", x: 0, y: 0, weight: 1 },
      { id: "leafbox", label: "LeafBox", type: "Work", shape: "roundedbox", x: 30, y: 0, weight: 1 },
    ];
    const edges = [{ source: "hub", target: "leafbox" }];
    for (let i = 0; i < 9; i += 1) {
      nodes.push({ id: `n${i}`, label: `N${i}`, type: "Work", shape: "dot", x: i, y: 50, weight: 1 });
      edges.push({ source: "hub", target: `n${i}` });
    }
    const payload = buildGraphRendererPayload({ nodes, edges }, { nodeRadius: 3 });
    const leafIdx = payload.nodeIndexById.get("leafbox");
    expect(payload.baseStyle.nodeLabels[leafIdx]).toBe("");
  });
});

describe("truncateLabel", () => {
  it("returns short labels unchanged", () => {
    expect(truncateLabel("Holmes", 22)).toBe("Holmes");
    expect(truncateLabel("Dr. Watson", 22)).toBe("Dr. Watson");
  });
  it("clips long labels and appends a single ellipsis", () => {
    const out = truncateLabel("Dr. John H. Watson, M.D., Late of the Army", 18);
    expect(out.endsWith("…")).toBe(true);
    expect([...out].length).toBeLessThanOrEqual(19);
    expect(out).toBe("Dr. John H. Watson…");
  });
  it("trims trailing whitespace before the ellipsis (no 'Foo …')", () => {
    expect(truncateLabel("Inspector Lestrade Yard", 10)).toBe("Inspector…");
  });
  it("disables clipping for a non-positive / non-finite budget", () => {
    const long = "x".repeat(100);
    expect(truncateLabel(long, 0)).toBe(long);
    expect(truncateLabel(long, Number.POSITIVE_INFINITY)).toBe(long);
  });
  it("coerces non-string input safely", () => {
    expect(truncateLabel(null)).toBe("");
    expect(truncateLabel(undefined)).toBe("");
  });
  it("uses DEFAULT_LABEL_MAX_CHARS when no budget is given", () => {
    const long = "y".repeat(DEFAULT_LABEL_MAX_CHARS + 5);
    const out = truncateLabel(long);
    expect([...out].length).toBe(DEFAULT_LABEL_MAX_CHARS + 1);
  });
});

describe("buildGraphRendererPayload focal-box label truncation", () => {
  const longName = "Dr. John H. Watson, M.D., Late of the Army Medical Department";
const makeScene = () => ({
    nodes: [
      { id: "twin-a", label: longName, type: "Character", shape: "roundedbox", forceBoxLabel: true, x: 0, y: 0, weight: 1 },
      { id: "twin-b", label: "Sherlock Holmes", type: "Character", shape: "roundedbox", forceBoxLabel: true, x: 30, y: 0, weight: 1 },
    ],
    edges: [{ source: "twin-a", target: "twin-b", relation: "≈ reconcile" }],
  });
  it("truncates the long focal-box label by default while keeping node.label full", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    const aIdx = payload.nodeIndexById.get("twin-a");
    const drawn = payload.baseStyle.nodeLabels[aIdx];
    expect(drawn.endsWith("…")).toBe(true);
    expect(drawn.length).toBeLessThan(longName.length);
    expect(payload.nodeById.get("twin-a").label).toBe(longName);
  });
  it("honours an explicit labelMaxChars override", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3, labelMaxChars: 6 });
    const aIdx = payload.nodeIndexById.get("twin-a");
    expect(payload.baseStyle.nodeLabels[aIdx]).toBe("Dr. Jo…");
  });
  it("leaves short focal labels untouched (no spurious ellipsis)", () => {
    const payload = buildGraphRendererPayload(makeScene(), { nodeRadius: 3 });
    const bIdx = payload.nodeIndexById.get("twin-b");
    expect(payload.baseStyle.nodeLabels[bIdx]).toBe("Sherlock Holmes");
  });
});
