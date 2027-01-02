import { describe, expect, it } from "vitest";
import type { EntityRef, RelationRef } from "@sentropic/diagram-core";
import { spreadCorridorRuns } from "../../src/layout/architectureRoutes.js";
import type { Rect, Vec2 } from "../../src/transform.js";

/**
 * Drawing 26 item 3, pass 3 point 0: n parallel lines in a free space
 * of width W sit at W*i/(n+1) — the distance to each wall equals the
 * distance between lines, a single line is in the middle — keeping
 * the existing pitch when the space is too narrow, with no added
 * crossing, no detour, no dock moved, and never into or across a
 * wall (card, block border or block content) the line did not
 * already enter.
 */
const E = (id: string) => id as EntityRef;
const R = (id: string) => id as RelationRef;
const cards = new Map<EntityRef, Rect>([
  [E("l0"), { x: 0, y: 0, width: 460, height: 200 }],
  [E("l1"), { x: 0, y: 360, width: 460, height: 200 }],
  [E("r0"), { x: 598, y: 0, width: 460, height: 200 }],
  [E("r1"), { x: 598, y: 360, width: 460, height: 200 }],
]);
// Corridor x 460..598, width 138; three lines sit at 460+138*i/4.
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
  it("spreads three uneven runs at W*i/(n+1), wall distance = line distance", () => {
    const out = spreadCorridorRuns(routes, cards, 24, 15);
    const xs = ["a", "b", "c"].map(id => out.get(R(id))![1]!.x);
    // Width 138, n=3: spacing 34.5 (>= pitch 24), edges equally far.
    expect(xs).toEqual([494.5, 529, 563.5]);
    expect(xs[0]! - 460).toBe(xs[1]! - xs[0]!);
    expect(598 - xs.at(-1)!).toBe(xs[1]! - xs[0]!);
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

  it("centres a single run in its space, docks unmoved", () => {
    const single = new Map<RelationRef, readonly Vec2[]>([[R("a"), route(482)]]);
    const out = spreadCorridorRuns(single, cards, 24, 15);
    expect(out.get(R("a"))![1]!.x).toBe(529);
    expect(out.get(R("a"))![0]).toEqual(single.get(R("a"))![0]);
    expect(out.get(R("a"))!.at(-1)).toEqual(single.get(R("a"))!.at(-1));
    expect(length(out.get(R("a"))!)).toBe(length(single.get(R("a"))!));
  });

  it("bounds the space by a block wall, never entering the block", () => {
    // A block rect x 520..598 overlapping the run's along-range: the
    // free space is 460..520 (width 60), so a single line centres at
    // 490 instead of the card-corridor middle 529, inside the block.
    const walled = new Map(cards);
    walled.set(E("block"), { x: 520, y: 200, width: 78, height: 300 });
    const single = new Map<RelationRef, readonly Vec2[]>([[R("a"), route(482)]]);
    const out = spreadCorridorRuns(single, walled, 24, 15);
    const x = out.get(R("a"))![1]!.x;
    expect(x).toBe(490);
    expect(x < 520 || x > 598).toBe(true);
  });

  it("keeps the pitch, centred, when W/(n+1) falls below it", () => {
    // Corridor x 460..570 (width 110), four lines: even spacing 22 < 24,
    // so the group keeps pitch 24 centred (edges 19 >= clearance 15).
    const narrow = new Map<EntityRef, Rect>([
      [E("l0"), { x: 0, y: 0, width: 460, height: 200 }],
      [E("l1"), { x: 0, y: 360, width: 460, height: 200 }],
      [E("r0"), { x: 570, y: 0, width: 460, height: 200 }],
      [E("r1"), { x: 570, y: 360, width: 460, height: 200 }],
    ]);
    const at = (x: number): readonly Vec2[] => [
      { x: 460, y: 230 }, { x, y: 230 }, { x, y: 460 }, { x: 570, y: 460 },
    ];
    const four = new Map<RelationRef, readonly Vec2[]>([
      [R("a"), at(470)], [R("b"), at(490)], [R("c"), at(515)], [R("d"), at(545)],
    ]);
    const out = spreadCorridorRuns(four, narrow, 24, 15);
    const xs = ["a", "b", "c", "d"].map(id => out.get(R(id))![1]!.x);
    expect(xs).toEqual([479, 503, 527, 551]);
    // No line closer to a card than the minimum spacing when the
    // space allows better: edge distance 19 <= spacing 24 here only
    // because W/(n+1) < pitch; it never drops below the clearance.
    expect(xs[0]! - 460).toBeGreaterThanOrEqual(15);
    expect(570 - xs.at(-1)!).toBeGreaterThanOrEqual(15);
  });
});
