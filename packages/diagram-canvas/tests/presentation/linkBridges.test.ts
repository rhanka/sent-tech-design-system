import { describe, expect, it } from "vitest";
import { bridgePaths } from "../../src/presentation/linkBridges.js";
import { renderArchimateShaftsByOccurrence } from "../../src/presentation/archimate-sparx.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { ownerInput } from "../layout/dc2a/owner-fixtures.js";

const crossing = new Map([["h", "M0 60 L240 60"], ["v", "M60 0 L60 120"]]);

describe("link bridges", () => {
  it("jumps up regardless of direction, leaves the vertical whole and preserves endpoints", () => {
    expect(bridgePaths(crossing, { mode: "on" })).toEqual(new Map([
      ["h", "M0 60 L46 60 A14 14 0 0 1 74 60 L240 60"],
      ["v", "M60 0 L60 120"],
    ]));
    const reverse = new Map([["h", "M240 60 L0 60"], ["v", "M60 120 L60 0"]]);
    expect(bridgePaths(reverse, { mode: "on" }).get("h")).toContain("A14 14 0 0 0 46 60");
    expect(bridgePaths(reverse, { mode: "on" }).get("v")).toBe("M60 120 L60 0");
  });

  it("counts three eligible crossings for auto and orders multiple jumps by shaft direction", () => {
    const many = new Map([...crossing, ["v3", "M180 0 L180 120"], ["v2", "M120 0 L120 120"]] as const);
    expect(bridgePaths(crossing, { mode: "auto" })).toEqual(crossing);
    expect(bridgePaths(many, { mode: "off" })).toEqual(many);
    const paths = bridgePaths(many, { mode: "auto" });
    expect(paths.get("h")?.match(/A14/g)).toHaveLength(3);
    expect(paths).toEqual(bridgePaths(new Map([...many].reverse()), { mode: "on" }));
    expect(paths.get("h")).toMatch(/L46 .*L106 .*L166 /);
  });

  it("avoids bends, docks, coincident runs, labels, other shafts and frame borders", () => {
    for (const extra of ["M60 0 L60 120", "M0 29 L240 29", "M99 0 L99 120"]) {
      const paths = new Map(crossing).set("other", extra);
      expect(bridgePaths(paths, { mode: "on" })).toEqual(paths);
    }
    // A vertical 12 units away shares one wider hop (drawing 26 items 4 and 2.2).
    const clustered = bridgePaths(new Map(crossing).set("other", "M72 0 L72 120"), { mode: "on" });
    expect(clustered.get("h")).toContain("A20 14 0 0 1 86 60");
    for (const v of ["M60 0 L60 60", "M60 30 L60 120", "M10 36 Q60 36 60 52 L60 120"]) {
      const paths = new Map(crossing).set("v", v);
      expect(bridgePaths(paths, { mode: "on" })).toEqual(paths);
    }
    const box = { x: 45, y: 10, width: 30, height: 28 };
    expect(bridgePaths(crossing, { mode: "on", borders: [box] })).toEqual(crossing);
    expect(bridgePaths(crossing, { mode: "on", obstacles: [{ ...box, y: 30 }] })).toEqual(crossing);
  });

  it("paints ArchiMate jumps on the trimmed shafts", () => {
    const spec = { type: "flow", style: { line: "dashed", target: "arrow" } } as const;
    const edges = [
      { occurrence: "h", points: [{ x: 0, y: 60 }, { x: 240, y: 60 }], spec },
      { occurrence: "v", points: [{ x: 60, y: 0 }, { x: 60, y: 120 }], spec },
    ];
    expect(renderArchimateShaftsByOccurrence(edges).get("h")).not.toContain("A8 8");
    const painted = renderArchimateShaftsByOccurrence(edges, { mode: "on" }).get("h")!;
    expect(painted).toContain("A8 8");
    expect(painted).toContain('stroke-dasharray="7 5"');
    const endpoint = (svg: string) => svg.match(/L([\d.]+) 60"/)?.[1];
    expect(Number(endpoint(painted))).toBeLessThan(240);
    expect(endpoint(painted)).toEqual(endpoint(renderArchimateShaftsByOccurrence(edges).get("h")!));
  });

  it("bridges by default without touching routing, bounds, labels or heads", () => {
    const input = ownerInput("readme-overview", false);
    const before = renderSceneSvg(input);
    expect(renderSceneSvg({ ...input, linkBridges: "on" }).svg).toBe(before.svg);
    const off = renderSceneSvg({ ...input, linkBridges: "off" });
    expect(off.scene).toEqual(before.scene);
    expect(off.svg).not.toContain("A14 14");
    expect(before.svg).toContain("A14 14 0 0");
  });

  it("shares one wider hop over verticals closer than two radii", () => {
    const paths = new Map([
      ["h", "M0 60 L240 60"],
      ["v1", "M100 0 L100 120"],
      ["v2", "M112 0 L112 120"],
    ]);
    const painted = bridgePaths(paths, { mode: "on" })!;
    // One elliptical hop from 86 to 126 over both verticals (rx 20, ry 14).
    expect(painted.get("h")).toContain("A20 14 0 0 1 126 60");
    expect((painted.get("h")!.match(/A\d/g) ?? []).length).toBe(1);
    expect(painted.get("v1")).toBe("M100 0 L100 120");
    expect(painted.get("v2")).toBe("M112 0 L112 120");
  });

  it("scales the radius to the painted stroke width", () => {
    const paths = new Map([
      ["h", "M0 60 L240 60"],
      ["v", "M120 0 L120 120"],
    ]);
    const painted = bridgePaths(paths, { mode: "on", widths: new Map([["h", 5]]) })!;
    expect(painted.get("h")).toContain("A20 20 0 0 1");
  });
});
