import { describe, expect, it } from "vitest";
import type { EntityRef, RelationRef } from "@sentropic/diagram-core";
import { spreadCorridorRuns } from "../../src/layout/architectureRoutes.js";
import type { Rect, Vec2 } from "../../src/transform.js";

/**
 * Drawing 26 item 3: parallel runs in one corridor spread evenly across
 * the free width, symmetric about its middle, at the existing pitch,
 * with no added crossing and no detour (route length unchanged).
 */
const E = (id: string) => id as EntityRef;
const R = (id: string) => id as RelationRef;
const cards = new Map<EntityRef, Rect>([
  [E("l0"), { x: 0, y: 0, width: 460, height: 200 }],
  [E("l1"), { x: 0, y: 360, width: 460, height: 200 }],
  [E("r0"), { x: 598, y: 0, width: 460, height: 200 }],
  [E("r1"), { x: 598, y: 360, width: 460, height: 200 }],
]);
// Corridor x 460..598 (middle 529), usable at gap 15: 475..583.
// Three through-routes bend through it at uneven x near the left card;
// moving a bend between its two anchors keeps the route length exact.
const route = (x: number): readonly Vec2[] => [
  { x: 460, y: 230 }, { x, y: 230 }, { x, y: 460 }, { x: 598, y: 460 },
];
const routes = new Map<RelationRef, readonly Vec2[]>([
  [R("a"), route(482)],
  [R("b"), route(506)],
  [R("c"), route(558)],
]);
const length = (pts: readonly Vec2[]) => pts.slice(1).reduce((s, p, i) => s + Math.abs(p.x - pts[i]!.x) + Math.abs(p.y - pts[i]!.y), 0);

describe("corridor run spreading (drawing 26 item 3)", () => {
  it("spreads three uneven runs evenly about the corridor middle", () => {
    const out = spreadCorridorRuns(routes, cards, 24, 15);
    const xs = ["a", "b", "c"].map(id => out.get(R(id))![1]!.x);
    // Evenly across the usable width 475..583 about the middle 529.
    expect(xs).toEqual([475, 529, 583]);
    for (const id of ["a", "b", "c"]) {
      expect(length(out.get(R(id))!)).toBe(length(routes.get(R(id))!));
      expect(out.get(R(id))![0]).toEqual(routes.get(R(id))![0]);
      expect(out.get(R(id))!.at(-1)).toEqual(routes.get(R(id))!.at(-1));
    }
  });

  it("leaves routes unchanged when the spread would add a crossing", () => {
    // Two runs at 482/506 would spread to 517/541 about the middle; a
    // horizontal route spanning only x>=520 at y=300 is crossed by the
    // moved second run but by neither original run.
    const blocked = new Map<RelationRef, readonly Vec2[]>([
      [R("a"), route(482)],
      [R("b"), route(506)],
      [R("d"), [{ x: 520, y: 300 }, { x: 700, y: 300 }]],
    ]);
    const out = spreadCorridorRuns(blocked, cards, 24, 15);
    expect(out).toBe(blocked);
  });

  it("does not move a single corridor run", () => {
    const single = new Map<RelationRef, readonly Vec2[]>([[R("a"), route(482)]]);
    expect(spreadCorridorRuns(single, cards, 24, 15)).toBe(single);
  });
});
