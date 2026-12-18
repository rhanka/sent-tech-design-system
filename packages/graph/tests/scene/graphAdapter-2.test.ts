import { describe, expect, it } from "vitest";
import { groupCounts, nodeCommunity, nodeSourcePath, nodeType, relationRowsFor } from "../../src/scene";
import { FIXTURE } from "./graphAdapter-fixture1";

describe("graphAdapter relations", () => {
  it("builds out/in relation rows with resolved other-labels", () => {
    const rows = relationRowsFor("work_study_in_scarlet", FIXTURE);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      direction: "in",
      relation: "appears_in",
      otherId: "character_sherlock_holmes",
      otherLabel: "Sherlock Holmes",
    });
  });
  it("returns out direction for source-side edges", () => {
    const rows = relationRowsFor("character_sherlock_holmes", FIXTURE);
    expect(rows.every((r) => r.direction === "out")).toBe(true);
    expect(rows.map((r) => r.relation).sort()).toEqual(["appears_in", "haunts", "lives_at"]);
  });
});

describe("graphAdapter helpers", () => {
  it("derives community + source path", () => {
    expect(nodeCommunity(FIXTURE.nodes[0])).toBe("Sherlock Holmes anthology");
    expect(nodeCommunity({ community: 3 })).toBe("Community 3");
    expect(nodeSourcePath(FIXTURE.nodes[0])).toBe(
      "corpus/a-study-in-scarlet/text.txt:part1",
    );
    expect(nodeSourcePath({})).toBeNull();
  });
  it("groups nodes by type and community with counts", () => {
    const byType = groupCounts(FIXTURE, nodeType);
    expect(byType).toContainEqual({ key: "Character", count: 1 });
    expect(byType).toContainEqual({ key: "Work", count: 1 });
    const byComm = groupCounts(FIXTURE, nodeCommunity);
    expect(byComm).toContainEqual({ key: "Sherlock Holmes anthology", count: 2 });
  });
});

describe("groupCounts prefer-server (storage LOT 2)", () => {
  it("uses the store's precomputed counts when supplied, NOT the in-memory graph", () => {
    const keyFn = () => {
      throw new Error("client keyFn must not run when server counts are present");
    };
    const serverCounts = {
      axis: "node_type",
      groups: [
        { key: "Character", label: "Character", count: 12 },
        { key: "Place", label: "Place", count: 5 },
      ],
    };
    const result = groupCounts(FIXTURE, keyFn, serverCounts);
    expect(result).toEqual([
      { key: "Character", count: 12 },
      { key: "Place", count: 5 },
    ]);
  });
  it("accepts a bare groups array and re-sorts it by count desc, key asc", () => {
    const result = groupCounts(FIXTURE, nodeType, [
      { key: "Place", count: 5 },
      { key: "Character", count: 12 },
    ]);
    expect(result.map((g) => g.key)).toEqual(["Character", "Place"]);
  });
  it("falls back to the client computation when serverCounts is null/empty", () => {
    const client = groupCounts(FIXTURE, nodeType);
    expect(groupCounts(FIXTURE, nodeType, null)).toEqual(client);
    expect(groupCounts(FIXTURE, nodeType, { axis: "node_type", groups: [] })).toEqual(client);
    expect(groupCounts(FIXTURE, nodeType, [])).toEqual(client);
  });
  it("falls back when the server payload has no usable rows (missing key / NaN count)", () => {
    const client = groupCounts(FIXTURE, nodeType);
    const garbage = { axis: "node_type", groups: [{ label: "no key" }, { key: "x", count: "nope" }] };
    expect(groupCounts(FIXTURE, nodeType, garbage)).toEqual(client);
  });
});

describe("citationsByFile (SVELTE-2)", () => {
  it("groups citations by source file with passages", async () => {
    const { citationsByFile } = await import("./profile");
    const node = {
      id: "n1",
      source_file: "a.txt",
      citations: [
        { source_file: "a.txt", section: "ch1", quote: "alpha" },
        { source_file: "a.txt", section: "ch2" },
        { source_file: "b.txt", section: "intro", quote: "beta" },
      ],
    };
    const groups = citationsByFile(node);
    expect(groups.length).toBe(2);
    const a = groups.find((g) => g.file === "a.txt");
    expect(a.count).toBe(2);
    expect(a.passages[0].quote).toBe("alpha");
    expect(a.passages[1].section).toBe("ch2");
    expect(a.passages[1].quote).toBe(null);
    const b = groups.find((g) => g.file === "b.txt");
    expect(b.count).toBe(1);
  });
  it("falls back to node.source_file when a citation has none, and handles empty", async () => {
    const { citationsByFile } = await import("./profile");
    expect(citationsByFile({ citations: [] })).toEqual([]);
    const g = citationsByFile({ source_file: "x.txt", citations: [{ section: "s" }] });
    expect(g[0].file).toBe("x.txt");
  });
  it("citationsByFileFrom groups an explicit citation list (lazy sidecar upgrade)", async () => {
    const { citationsByFileFrom, citationsByFile } = await import("./profile");
    const fullList = [
      { source_file: "a.txt", section: "ch1" },
      { source_file: "a.txt", section: "ch2" },
      { source_file: "b.txt", page: 5 },
      { source_file: "c.txt", section: "intro" },
    ];
    const groups = citationsByFileFrom(fullList);
    expect(groups.map((g) => g.file)).toEqual(["a.txt", "b.txt", "c.txt"]);
    expect(groups.find((g) => g.file === "a.txt").count).toBe(2);
    expect(citationsByFile({ citations: fullList })).toEqual(groups);
  });
  it("citationsByFileFrom accepts a fallback source_file and handles empty", async () => {
    const { citationsByFileFrom } = await import("./profile");
    expect(citationsByFileFrom([])).toEqual([]);
    expect(citationsByFileFrom(null)).toEqual([]);
    const g = citationsByFileFrom([{ section: "s" }], "x.txt");
    expect(g[0].file).toBe("x.txt");
  });
});
