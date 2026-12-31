import { describe, expect, it } from "vitest";
import { occurrenceRef } from "@sentropic/diagram-core";
import type { ViewPlan } from "../../src/views/index.js";
import { bendAction, linkHandles, nearestHandle, visibleHandles } from "../../src/editor/link-gestures.js";

type Link = ViewPlan["facts"]["links"][number];
const link: Link = {
  id: "test", from: "start", to: "end",
  points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 100 }, { x: 100, y: 100 }],
  label: { box: { x: 57, y: 95, width: 36, height: 10 }, lines: ["Name"], text: "Name" },
};
const id = occurrenceRef("test");
const handles = linkHandles(id, link, undefined, true, true);
const identity = <T,>(value: T) => value;

describe("selected link controls", () => {
  it("keeps points on the route and orders them from start to end", () => {
    expect(handles.map(({ kind, at }) => [kind, at.x, at.y])).toEqual([
      ["source", 0, 0], ["segment", 10, 0], ["bend", 20, 0],
      ["segment", 20, 50], ["bend", 20, 100], ["segment", 60, 100],
      ["name", 75, 100], ["target", 100, 100],
    ]);
  });

  it("hides short and covered midpoints, and removes all midpoint dots in a crowded phone view", () => {
    const labels = [link.label!.box];
    expect(visibleHandles(handles, identity, labels, false).map(h => h.kind))
      .toEqual(["source", "bend", "segment", "bend", "name", "target"]);
    expect(visibleHandles(handles, identity, labels, true).map(h => h.kind))
      .toEqual(["source", "bend", "bend", "name", "target"]);
  });

  it("uses distance, then end, bend, name and segment for ties", () => {
    const points = handles.filter(h => h.kind !== "segment");
    expect(nearestHandle(points, { x: 17, y: 0 }, identity)?.kind).toBe("bend");
    expect(nearestHandle(points, { x: 10, y: 0 }, identity)?.kind).toBe("source");
    expect(nearestHandle(points, { x: 21, y: 22 }, identity)?.kind).toBe("bend");
    expect(nearestHandle(points, { x: 0, y: 23 }, identity)).toBeUndefined();
    const tied = handles.map(({ bounds: _bounds, ...handle }) => ({ ...handle, at: { x: 0, y: 0 } }));
    expect(nearestHandle(tied, { x: 0, y: 0 }, identity)?.kind).toBe("source");
    expect(nearestHandle(tied.filter(h => h.kind !== "source" && h.kind !== "target"),
      { x: 0, y: 0 }, identity)?.kind).toBe("bend");
  });

  it("catches a hidden segment along its length, including outside its midpoint target", () => {
    const segment = handles.find(h => h.kind === "segment" && h.at.y === 100)!;
    expect(nearestHandle([segment], { x: 30, y: 103 }, identity, true)).toBe(segment);
  });

  it("paints an authored bend on the laid-out route and applies the drag to its stored coordinate", () => {
    const drawn = { ...link, bendIndices: [-1, 0, 1, -1], points: [
      { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }, { x: 130, y: 100 },
    ] };
    const bend = linkHandles(id, drawn, link.points.slice(1, -1), true, true)
      .find(h => h.kind === "bend")!;
    expect(bend.at).toEqual({ x: 50, y: 0 });
    expect(bendAction(bend, { x: 54, y: 10 }, false, undefined, false)).toMatchObject({
      points: [{ x: 24, y: 10 }, { x: 20, y: 100 }],
    });
  });

  it("omits straight waypoints from the bend controls", () => {
    const points = [{ x: 10, y: 0 }, ...link.points.slice(1, -1)];
    const path = [link.points[0]!, ...points, link.points.at(-1)!];
    for (const drawn of [path, link.points]) {
      const handles = linkHandles(id, { ...link, points: drawn }, points, true, true);
      expect(handles.filter(h => h.kind === "bend").map(h => h.index)).toEqual([1, 2]);
    }
  });

  it("persists only the bend added to an automatic route", () => {
    const segment = handles.find(h => h.kind === "segment" && h.at.y === 50)!;
    const added = { x: 55, y: 50 };
    expect(bendAction(segment, added, false, undefined, false)).toMatchObject({ points: [added] });
  });
});
