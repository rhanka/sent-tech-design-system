import { describe, expect, it } from "vitest";
import { communityStats } from "../scene/profile";
import { entitiesByCommunity, entitiesByType, graphNodes, nodeCommunity, nodeLabel, nodeType } from "../../src/scene";

describe("attachReconLayout (#2.2 — local recon layout)", () => {
  it("keeps pinned twins fixed and centres neighbours around them", async () => {
    const { attachReconLayout } = await import("./profile");
    const cx = 360, cy = 280, dx = 130;
    const scene = {
      nodes: [
        { id: "A", fx: cx - dx, fy: cy },
        { id: "B", fx: cx + dx, fy: cy },
        { id: "n1", x: 9000, y: -4000 },
        { id: "n2", x: -2000, y: 7000 },
      ],
      edges: [
        { source: "A", target: "n1" },
        { source: "B", target: "n2" },
        { source: "A", target: "B" },
      ],
    };
    const out = attachReconLayout(scene);
    const byId = Object.fromEntries(out.nodes.map((n) => [n.id, n]));
    expect(byId.A.x).toBeCloseTo(cx - dx, 6);
    expect(byId.A.y).toBeCloseTo(cy, 6);
    expect(byId.B.x).toBeCloseTo(cx + dx, 6);
    expect(byId.B.y).toBeCloseTo(cy, 6);
    for (const n of out.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.fx)).toBe(true);
      expect(n.fx).toBe(n.x);
      expect(n.fy).toBe(n.y);
    }
    expect(Math.hypot(byId.n1.x - cx, byId.n1.y - cy)).toBeLessThan(600);
    expect(Math.hypot(byId.n2.x - cx, byId.n2.y - cy)).toBeLessThan(600);
  });
  it("returns the scene unchanged for an empty node set", async () => {
    const { attachReconLayout } = await import("./profile");
    const empty = { nodes: [], edges: [] };
    expect(attachReconLayout(empty)).toBe(empty);
  });
});

describe("reconTwinPinOffset (focal box overlap fix)", () => {
  const measure = (text, font) => text.length * Number.parseFloat(font) * 0.5;
const BOX_H = 18;
  it("separates two wide identical labels: 2dx ≥ halfA + halfB + gap", async () => {
    const { reconTwinPinOffset, reconBoxWorldWidth } = await import("./profile");
    const label = "Dr. John H. Watson";
    const opts = { pixelRatio: 2, measure };
    const w = reconBoxWorldWidth(label, opts);
    const dx = reconTwinPinOffset(label, label, opts);
    expect(2 * dx - w).toBeGreaterThanOrEqual(BOX_H * 2 * 0.5 - 1e-9);
    const h = BOX_H * 2;
    const expected = measure(label, `${h * (12 / 22)}px sans-serif`) + 2 * h * (5 / 22);
    expect(w).toBeCloseTo(expected, 9);
  });
  it("keeps short labels compact (spacing tracks the actual widths)", async () => {
    const { reconTwinPinOffset } = await import("./profile");
    const opts = { pixelRatio: 2, measure };
    const short = reconTwinPinOffset("221B", "221B", opts);
    const long = reconTwinPinOffset("Dr. John H. Watson", "Dr. John H. Watson", opts);
    expect(short).toBeLessThan(long);
    expect(short).toBeLessThan(long / 2);
  });
  it("handles asymmetric and empty labels (empty box collapse)", async () => {
    const { reconTwinPinOffset, reconBoxWorldWidth } = await import("./profile");
    const opts = { pixelRatio: 1, measure };
    expect(reconBoxWorldWidth("", opts)).toBeCloseTo(BOX_H * (10 / 22), 9);
    const wA = reconBoxWorldWidth("A very long canonical label", opts);
    const wB = reconBoxWorldWidth("", opts);
    const dx = reconTwinPinOffset("A very long canonical label", "", opts);
    expect(2 * dx).toBeGreaterThanOrEqual(wA / 2 + wB / 2 + BOX_H * 0.5 - 1e-9);
  });
  it("falls back to a glyph-ratio estimate without Canvas2D (jsdom)", async () => {
    const { reconTwinPinOffset } = await import("./profile");
    const dx = reconTwinPinOffset("Dr. John H. Watson", "Dr. John H. Watson", { pixelRatio: 2 });
    expect(Number.isFinite(dx)).toBe(true);
    expect(dx).toBeGreaterThan(45);
  });
});

describe("memoised graph index (quick-win C) — parity with the old filter+sort", () => {
  const G = {
    nodes: [
      { id: "c2", label: "Zeta", type: "Character", community_name: "Beta" },
      { id: "c1", label: "Alpha", type: "Character", community_name: "Beta" },
      { id: "w1", label: "Mu", type: "Work", community: 3 },
      { id: "p1", type: "Place" },
      { id: "c3", label: "Mid", type: "Character", community_name: "Beta" },
    ],
    links: [
      { source: "c1", target: "w1", relation: "appears_in", confidence: "EXTRACTED" },
      { source: "c2", target: "w1", relation: "appears_in", confidence: "EXTRACTED" },
    ],
  };
const refByType = (g, type) =>
    graphNodes(g)
      .filter((n) => nodeType(n) === type)
      .map((n) => ({ id: n.id, label: nodeLabel(n) }))
      .sort((a, b) => a.label.localeCompare(b.label));
const refByCommunity = (g, community) =>
    graphNodes(g)
      .filter((n) => nodeCommunity(n) === community)
      .map((n) => ({ id: n.id, label: nodeLabel(n) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  it("entitiesByType matches the reference for every present type", () => {
    for (const type of ["Character", "Work", "Place"]) {
      expect(entitiesByType(G, type)).toEqual(refByType(G, type));
    }
    expect(entitiesByType(G, "Character").map((e) => e.label)).toEqual(["Alpha", "Mid", "Zeta"]);
  });
  it("entitiesByCommunity matches the reference (named + numeric)", () => {
    expect(entitiesByCommunity(G, "Beta")).toEqual(refByCommunity(G, "Beta"));
    expect(entitiesByCommunity(G, "Community 3")).toEqual(refByCommunity(G, "Community 3"));
  });
  it("returns [] for an unknown type/community and tolerates a null graph", () => {
    expect(entitiesByType(G, "Nope")).toEqual([]);
    expect(entitiesByCommunity(G, "Nope")).toEqual([]);
    expect(entitiesByType(null, "Character")).toEqual([]);
    expect(entitiesByCommunity(null, "Beta")).toEqual([]);
  });
  it("memoises: repeated calls for the same graph return the identical array reference", () => {
    const first = entitiesByType(G, "Character");
    const second = entitiesByType(G, "Character");
    expect(second).toBe(first);
  });
  it("communityStats is stable across calls and unchanged by memoisation", () => {
    const a = communityStats(G);
    const b = communityStats(G);
    expect(b).toBe(a);
    expect(a.live.find((x) => x.key === "Beta")?.count).toBe(3);
  });
});
