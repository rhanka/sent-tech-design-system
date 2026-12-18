import { describe, expect, it } from "vitest";
import { buildScene } from "../scene/profile";
import { candidateSubgraph } from "../../src/scene";

describe("candidateSubgraph (SVELTE-7)", () => {
  it("keeps both anchors + 1-hop neighbours and their internal edges", async () => {
    const { candidateSubgraph } = await import("./profile");
    const graph = {
      nodes: [{ id: "A" }, { id: "B" }, { id: "n1" }, { id: "n2" }, { id: "far" }],
      links: [
        { source: "A", target: "n1", relation: "r" },
        { source: "B", target: "n2", relation: "r" },
        { source: "n1", target: "far", relation: "r" },
      ],
    };
    const sub = candidateSubgraph(graph, "A", "B", 1);
    expect(sub.nodes.map((n) => n.id).sort()).toEqual(["A", "B", "n1", "n2"]);
    expect(sub.links.length).toBe(2);
  });
  it("handles missing anchors gracefully", async () => {
    const { candidateSubgraph } = await import("./profile");
    const sub = candidateSubgraph({ nodes: [{ id: "A" }], links: [] }, "A", "ZZZ", 1);
    expect(sub.nodes.map((n) => n.id)).toEqual(["A"]);
  });
});

describe("shapeForType (SVELTE-4)", () => {
  it("maps curated ontology types to their hand-picked DS shapes", async () => {
    const { shapeForType } = await import("./profile");
    expect(shapeForType({ type: "Character" })).toBe("diamond");
    expect(shapeForType({ node_type: "Location" })).toBe("triangle");
    expect(shapeForType({ type: "Evidence" })).toBe("square");
    expect(shapeForType({ type: "Work" })).toBe("hexagon");
    expect(shapeForType({ type: "ChapterOrStory" })).toBe("dot");
    expect(shapeForType({})).toBe("dot");
  });
  it("gives a NON-profile (file_type) type a stable, distinct shape per type", async () => {
    const { shapeForType, fallbackShapeForType } = await import("./profile");
    expect(shapeForType({ type: "Unknownish" })).toBe("diamond");
    expect(shapeForType({ file_type: "code" })).toBe("square");
    expect(shapeForType({ file_type: "concept" })).toBe("star");
    expect(shapeForType({ file_type: "rationale" })).toBe("hexagon");
    expect(fallbackShapeForType("code")).toBe(shapeForType({ type: "code" }));
    expect(fallbackShapeForType("code")).toBe("square");
    for (const t of ["code", "concept", "rationale", "Commit", "Branch", "zzz"]) {
      expect(["box", "roundedbox"]).not.toContain(fallbackShapeForType(t));
    }
    expect(fallbackShapeForType("")).toBe("dot");
  });
  it("buildScene attaches a shape to every node", async () => {
    const { buildScene } = await import("./profile");
    const s = buildScene({ nodes: [{ id: "a", type: "Character" }, { id: "b", type: "Location" }], links: [] });
    expect(s.nodes.find((n) => n.id === "a").shape).toBe("diamond");
    expect(s.nodes.find((n) => n.id === "b").shape).toBe("triangle");
  });
  it("buildScene emits fill/border variants only for non-default types", async () => {
    const { buildScene } = await import("./profile");
    const s = buildScene({
      nodes: [
        { id: "char", type: "Character" },
        { id: "alias", type: "Alias" },
        { id: "author", type: "Author" },
        { id: "work", type: "Work" },
        { id: "story", type: "ChapterOrStory" },
      ],
      links: [],
    });
    const byId = new Map(s.nodes.map((n) => [n.id, n]));
    expect(byId.get("char").fill).toBeUndefined();
    expect(byId.get("char").border).toBeUndefined();
    expect(byId.get("alias").fill).toBe("hollow");
    expect(byId.get("alias").border).toBeUndefined();
    expect(byId.get("author").border).toBe("bold");
    expect(byId.get("work").fill).toBe("hollow");
    expect(byId.get("work").border).toBe("bold");
    expect(byId.get("story").border).toBe("bold");
  });
  it("keeps shared hexagon types visually distinct by fill/border variant", async () => {
    const { buildScene } = await import("./profile");
    const s = buildScene({
      nodes: ["Organization", "ForensicMethod", "Saga", "Work"].map((type, i) => ({ id: `n${i}`, type })),
      links: [],
    });
    const signatures = s.nodes.map((node) =>
      [node.type, node.shape, node.fill ?? "solid", node.border ?? "normal"].join(":"),
    );
    expect(signatures).toEqual([
      "Organization:hexagon:solid:normal",
      "ForensicMethod:hexagon:hollow:normal",
      "Saga:hexagon:solid:bold",
      "Work:hexagon:hollow:bold",
    ]);
  });
});
