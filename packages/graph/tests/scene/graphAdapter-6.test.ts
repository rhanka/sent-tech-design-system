import { describe, expect, it } from "vitest";
import { candidateUnionSubgraph, nodeCommunity, nodeGroup } from "../../src/scene";
import { communityStats, colorForGroup } from "../scene/profile";

describe("candidateUnionSubgraph (EVOL 1.b)", () => {
  it("folds each candidate into its canonical, drops fold self-loops, dedups parallels", async () => {
    const { candidateUnionSubgraph } = await import("./profile");
    const graph = {
      nodes: [
        { id: "A", type: "Character" }, { id: "B", type: "Character" },
        { id: "C", type: "Location" }, { id: "D", type: "Location" },
        { id: "N1", type: "Object" }, { id: "N2", type: "Object" },
      ],
      links: [
        { source: "A", target: "N1", relation: "owns" },
        { source: "B", target: "N1", relation: "owns" },
        { source: "A", target: "B", relation: "alias_of" },
        { source: "C", target: "N2", relation: "at" },
      ],
    };
    const sub = candidateUnionSubgraph(
      graph,
      [{ candidate_id: "A", canonical_id: "B" }, { candidate_id: "C", canonical_id: "D" }],
      1,
    );
    const ids = sub.nodes.map((n) => n.id);
    expect(ids).not.toContain("A");
    expect(ids).not.toContain("C");
    expect(ids).toContain("B");
    expect(ids).toContain("D");
    expect(sub.links.every((e) => e.source !== e.target)).toBe(true);
    expect(sub.links.some((e) => e.relation === "alias_of")).toBe(false);
    const owns = sub.links.filter((e) => e.relation === "owns");
    expect(owns.length).toBe(1);
    expect(owns[0].source).toBe("B");
  });
});

describe("B2 — T12 numeric-only-community colour parity (A5 × BUG B)", () => {
  const numericGraph = {
    nodes: [
      { id: "a", community: 0 },
      { id: "b", community: 0 },
      { id: "c", community: 1 },
      { id: "d", community: 1 },
    ],
    links: [
      { source: "a", target: "b", relation: "knows" },
      { source: "c", target: "d", relation: "knows" },
    ],
  };
  it("each numeric community's colour matches colorForGroup of its nodeGroup palette key", () => {
    const stats = communityStats(numericGraph);
    expect(stats.liveCount).toBe(2);
    const byKey = new Map(stats.live.map((c) => [c.key, c]));
    expect(nodeCommunity(numericGraph.nodes[0])).toBe("Community 0");
    expect(nodeGroup(numericGraph.nodes[0])).toBe("community:0");
    expect(byKey.get("Community 0").color).toBe(colorForGroup("community:0"));
    expect(byKey.get("Community 1").color).toBe(colorForGroup("community:1"));
    expect(byKey.get("Community 1").color).not.toBe(byKey.get("Community 0").color);
  });
  it("NAMED-community colour parity stays green (unaffected by the fix)", () => {
    const namedGraph = {
      nodes: [
        { id: "a", community_name: "People" },
        { id: "b", community_name: "People" },
        { id: "c", community_name: "Places" },
        { id: "d", community_name: "Places" },
      ],
      links: [
        { source: "a", target: "b", relation: "knows" },
        { source: "c", target: "d", relation: "knows" },
      ],
    };
    const stats = communityStats(namedGraph);
    const byKey = new Map(stats.live.map((c) => [c.key, c]));
    expect(byKey.get("People").color).toBe(colorForGroup("People"));
    expect(byKey.get("Places").color).toBe(colorForGroup("Places"));
  });
});
