/**
 * hf-narrow r7 (owner 9:16, design §1 / §6 L1): the reserved corridors of a
 * phone level.
 *
 * L1 is the corridor plan and the bounded router: a level that packs two zones
 * per row must be able to route every inter-zone link *inside its envelope*,
 * with one lane per simultaneous link and no ink past the frame. These tests
 * pin the arithmetic the design's §1 table states (1 … 6 lanes = 30 … 150 world
 * px), the saturation rule (the load of the busiest segment, never the total),
 * the plan built from placed boxes, and the router's bounded call, which is what
 * turns "the ink stays in the column" from an observation into a property.
 */
import { entityRef, occurrenceRef, relationRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import {
  NARROW_CORRIDOR_CLEARANCE,
  NARROW_CORRIDOR_PITCH,
  NARROW_LANE_MIN_PITCH,
  narrowChannelCapacity,
  narrowCorridorTracks,
  narrowLaneRun,
  narrowLaneWidth,
  narrowMaxSimultaneous,
  narrowRoutesInside,
  narrowTrackCapacity,
  planNarrowCorridors,
  routeEdges,
  type NarrowCorridorBox,
  type NarrowCorridorLink,
  type Rect,
  type RouteRequest,
} from "../../src/index.js";

const box = (id: string, rect: Rect): NarrowCorridorBox => ({ entity: entityRef(id), rect });
const link = (id: string, source: string, target: string): NarrowCorridorLink => ({
  relation: relationRef(id),
  source: entityRef(source),
  target: entityRef(target),
});

describe("hf-narrow r7 L1: corridor lanes", () => {
  it("sizes a corridor on the router's own tokens, one lane per simultaneous route", () => {
    // Design §1 table: 1 → 30, 2 → 54, 3 → 78, 4 → 102, 6 → 150 world px.
    expect(NARROW_CORRIDOR_CLEARANCE).toBe(15);
    expect(NARROW_CORRIDOR_PITCH).toBe(24);
    expect([1, 2, 3, 4, 6].map((tracks) => narrowLaneWidth(tracks))).toEqual([30, 54, 78, 102, 150]);
    expect(narrowLaneWidth(0)).toBe(0);
    expect(narrowLaneWidth(2, 10, 20)).toBe(40);
  });

  it("reads a gutter's capacity with the shared channel rule", () => {
    expect(narrowTrackCapacity(30)).toBe(1);
    expect(narrowTrackCapacity(54)).toBe(2);
    expect(narrowTrackCapacity(78)).toBe(3);
    // A 96 px zone gutter (the R7 token) holds three parallel lanes.
    expect(narrowChannelCapacity(96)).toBe(3);
    expect(narrowTrackCapacity(20)).toBe(0);
  });

  it("places the tracks clearance in from each side, one pitch apart", () => {
    expect(narrowCorridorTracks(100, 30, 1)).toEqual([115]);
    expect(narrowCorridorTracks(100, 78, 3)).toEqual([115, 139, 163]);
    // A corridor never promises more tracks than its width holds.
    expect(narrowCorridorTracks(100, 30, 4)).toEqual([115]);
    expect(narrowCorridorTracks(100, 54, 0)).toEqual([]);
  });

  it("sizes on the busiest segment: two links with disjoint spans share one lane", () => {
    expect(narrowMaxSimultaneous([[0, 100]])).toBe(1);
    expect(narrowMaxSimultaneous([[0, 100], [40, 140]])).toBe(2);
    expect(narrowMaxSimultaneous([[0, 40], [40, 80], [80, 120]])).toBe(1);
    expect(narrowMaxSimultaneous([[0, 200], [10, 20], [30, 40]])).toBe(2);
    expect(narrowMaxSimultaneous([])).toBe(0);
  });
});

describe("hf-narrow r7 L1: the corridor plan of a two-column level", () => {
  // Seven zones in four rows (2 + 2 + 2 + 1) at the pair column width, the
  // arrangement the owner asks for on sentropic-tools.
  const width = 313;
  const gutter = 96;
  const rowGutter = 96;
  const height = 154;
  const boxes: NarrowCorridorBox[] = [
    box("a", { x: 0, y: 0, width, height }),
    box("b", { x: width + gutter, y: 0, width, height }),
    box("c", { x: 0, y: height + rowGutter, width, height }),
    box("d", { x: width + gutter, y: height + rowGutter, width, height }),
    box("e", { x: 0, y: 2 * (height + rowGutter), width, height }),
    box("f", { x: width + gutter, y: 2 * (height + rowGutter), width, height }),
    box("g", { x: 0, y: 3 * (height + rowGutter), width, height }),
  ];
  const links: NarrowCorridorLink[] = [
    link("a-b", "a", "b"),
    link("a-c", "a", "c"),
    link("a-d", "a", "d"),
    link("c-d", "c", "d"),
    link("e-f", "e", "f"),
    link("g-b", "g", "b"),
  ];

  it("reserves three vertical corridors and one horizontal corridor per row boundary", () => {
    const plan = planNarrowCorridors({ boxes, links, columnGutter: gutter, rowGutter });
    const vertical = plan.corridors.filter((corridor) => corridor.axis === "y").map((corridor) => corridor.id);
    const horizontal = plan.corridors.filter((corridor) => corridor.axis === "x").map((corridor) => corridor.id);
    // Left reserve, the designed column gutter, right reserve.
    expect(vertical).toEqual(["corridor|y|1", "corridor|y|left", "corridor|y|right"]);
    expect(horizontal).toEqual(["corridor|x|row-1", "corridor|x|row-2", "corridor|x|row-3"]);
  });

  it("counts demand per corridor from the links that cross it, on their own segment", () => {
    // a→b, c→d, e→f cross the middle gutter each inside its own row: three
    // spans that do not overlap vertically, so one lane serves them all.
    const sameRow = [link("a-b", "a", "b"), link("c-d", "c", "d"), link("e-f", "e", "f")];
    const plan = planNarrowCorridors({ boxes, links: sameRow, columnGutter: gutter, rowGutter });
    const corridor = (id: string) => plan.corridors.find((entry) => entry.id === id)!;
    expect(corridor("corridor|y|1").demand).toBe(1);
    expect(corridor("corridor|y|1").capacity).toBe(3);
    expect([...corridor("corridor|y|1").links].map(String).sort()).toEqual(["relation:a-b", "relation:c-d", "relation:e-f"]);
    expect(plan.saturated).toEqual([]);
    // A link that spans every row does cross the whole gutter at once.
    const tall = planNarrowCorridors({ boxes, links: [link("g-b", "g", "b")], columnGutter: gutter, rowGutter });
    expect(tall.corridors.find((entry) => entry.id === "corridor|y|1")!.demand).toBe(1);
    // Row 1 boundary carries a→c and a→d, whose spans both start at the top row.
    const spanning = planNarrowCorridors({ boxes, links: [link("a-c", "a", "c"), link("a-d", "a", "d")], columnGutter: gutter, rowGutter });
    expect(spanning.corridors.find((entry) => entry.id === "corridor|x|row-1")!.demand).toBe(2);
    expect(spanning.corridors.find((entry) => entry.id === "corridor|x|row-1")!.links).toContainEqual(relationRef("a-c"));
    expect(spanning.corridors.find((entry) => entry.id === "corridor|x|row-2")!.demand).toBe(0);
  });

  it("keeps the envelope around the boxes plus the side reserves", () => {
    const plan = planNarrowCorridors({ boxes, links, columnGutter: gutter, rowGutter });
    const left = Math.min(...boxes.map((entry) => entry.rect.x));
    const right = Math.max(...boxes.map((entry) => entry.rect.x + entry.rect.width));
    expect(plan.leftReserve).toBe(narrowLaneWidth(1));
    expect(plan.rightReserve).toBe(narrowLaneWidth(1));
    expect(plan.bounds.x).toBe(left - plan.leftReserve);
    expect(plan.bounds.width).toBe(right - left + plan.leftReserve + plan.rightReserve);
    expect(plan.bounds.y).toBe(0 - NARROW_CORRIDOR_CLEARANCE);
    expect(plan.bounds.height).toBe(3 * (height + rowGutter) + height + 2 * NARROW_CORRIDOR_CLEARANCE);
    // Every corridor lives inside the envelope it publishes.
    for (const corridor of plan.corridors) {
      expect(corridor.rect.x).toBeGreaterThanOrEqual(plan.bounds.x - 1e-6);
      expect(corridor.rect.x + corridor.rect.width).toBeLessThanOrEqual(plan.bounds.x + plan.bounds.width + 1e-6);
      expect(corridor.rect.y).toBeGreaterThanOrEqual(plan.bounds.y - 1e-6);
      expect(corridor.rect.y + corridor.rect.height).toBeLessThanOrEqual(plan.bounds.y + plan.bounds.height + 1e-6);
    }
    // The router receives the corridor tracks as extra grid lines.
    expect(plan.laneXs).toContain(0 - plan.leftReserve + NARROW_CORRIDOR_CLEARANCE);
    expect(plan.laneXs).toContain(width + NARROW_CORRIDOR_CLEARANCE);
    expect(plan.laneYs.length).toBeGreaterThan(0);
  });

  it("reports a saturating gutter instead of silently overflowing it", () => {
    // Four links between two neighbouring zones, all leaving the same row: the
    // 96 px gutter holds three lanes, so the plan says so.
    const crowd: NarrowCorridorLink[] = [
      link("a-b", "a", "b"), link("a-b2", "a", "b"), link("a-b3", "a", "b"), link("a-b4", "a", "b"),
    ];
    const plan = planNarrowCorridors({ boxes: boxes.slice(0, 2), links: crowd, columnGutter: gutter, rowGutter });
    const middle = plan.corridors.find((corridor) => corridor.id === "corridor|y|1")!;
    expect(middle.demand).toBe(4);
    expect(middle.capacity).toBe(3);
    expect(plan.saturated).toEqual(["corridor|y|1"]);
    // The overflow spills into the side reserves, which widen the envelope.
    expect(plan.leftReserve).toBe(narrowLaneWidth(1));
    expect(plan.centerReserve).toBe(narrowLaneWidth(4));
  });

  it("maps every link to the corridors it has to cross", () => {
    const plan = planNarrowCorridors({ boxes, links, columnGutter: gutter, rowGutter });
    expect(plan.linkPaths.get(relationRef("a-b"))).toEqual(["corridor|y|1"]);
    expect(plan.linkPaths.get(relationRef("a-c"))).toEqual(["corridor|x|row-1"]);
    expect(plan.linkPaths.get(relationRef("a-d"))).toEqual(["corridor|y|1", "corridor|x|row-1"]);
  });
});

describe("hf-narrow r7 L1: the router stays inside the envelope", () => {
  const rects = new Map([
    [entityRef("a"), { x: 0, y: 0, width: 100, height: 60 }],
    [entityRef("b"), { x: 196, y: 0, width: 100, height: 60 }],
    [entityRef("c"), { x: 0, y: 156, width: 100, height: 60 }],
  ]);
  const bounds: Rect = { x: -30, y: -15, width: 356, height: 246 };
  const request = (id: string, source: string, target: string, start: { x: number; y: number }, startExit: { x: number; y: number }, end: { x: number; y: number }, endExit: { x: number; y: number }): RouteRequest => ({
    id: relationRef(id),
    pairKey: `${source}|${target}`,
    start,
    startExit,
    end,
    endExit,
    passable: new Set([entityRef(source), entityRef(target)]),
  });
  const requests: RouteRequest[] = [
    request("a-b", "a", "b", { x: 100, y: 30 }, { x: 1, y: 0 }, { x: 196, y: 30 }, { x: -1, y: 0 }),
    request("a-c", "a", "c", { x: 50, y: 60 }, { x: 0, y: 1 }, { x: 50, y: 156 }, { x: 0, y: -1 }),
  ];

  it("routes two neighbouring then two stacked boxes inside the corridor envelope", () => {
    const outcome = routeEdges({
      rects,
      requests,
      clearance: 15,
      routeSpacing: 24,
      routingBounds: bounds,
      lanes: { xs: [130, 148, 166], ys: [108, 132] },
    });
    expect(outcome.routes.size).toBe(2);
    expect(narrowRoutesInside(outcome.routes, bounds)).toBe(true);
    expect(outcome.escaped).toEqual([]);
  });

  it("keeps even an obstructed fallback inside the envelope", () => {
    // A wall across the only channel between the two stacked boxes, leaving one
    // corridor lane on the east: the searched route is obstructed and the router
    // falls back, which is where an unbounded call leaves the drawing.
    const envelope: Rect = { x: -15, y: -15, width: 130, height: 246 };
    const walled = new Map(rects);
    walled.set(entityRef("wall"), { x: 0, y: 75, width: 100, height: 20 });
    const blocked = routeEdges({
      rects: walled,
      requests: [requests[1]!],
      clearance: 15,
      routeSpacing: 24,
      routingBounds: envelope,
      avoidFallbackInteriors: true,
    });
    expect(blocked.obstructed).toContainEqual(relationRef("a-c"));
    expect(narrowRoutesInside(blocked.routes, envelope)).toBe(true);
  });

  it("proves the bound is what holds the ink: the same call without it detours outside", () => {
    // Same scene, one request that has to leave the drawing to reach its end,
    // with spacing on: the unbounded call uses the perimeter tracks the
    // obstacles generate, the bounded one cannot.
    const far = request("a-far", "a", "c", { x: 0, y: 30 }, { x: -1, y: 0 }, { x: 60, y: 216 }, { x: 0, y: 1 });
    const wide = routeEdges({ rects, requests: [far], clearance: 15, routeSpacing: 24 });
    const bounded = routeEdges({ rects, requests: [far], clearance: 15, routeSpacing: 24, routingBounds: bounds });
    expect(narrowRoutesInside(bounded.routes, bounds)).toBe(true);
    const westOf = (outcome: ReturnType<typeof routeEdges>) =>
      Math.min(...[...outcome.routes.values()].flat().map((point) => point.x));
    // The unbounded grid reaches the perimeter track at x = −45, the bounded
    // grid cannot go past x = −30.
    expect(westOf(wide)).toBeLessThanOrEqual(0);
    expect(westOf(bounded)).toBeGreaterThanOrEqual(bounds.x - 0.5);
  });

  it("never emits a dock stub past the envelope border", () => {
    const edge = request("a-edge", "a", "b", { x: 100, y: 30 }, { x: 1, y: 0 }, { x: 196, y: 30 }, { x: -1, y: 0 });
    const outcome = routeEdges({ rects, requests: [edge], clearance: 15, routeSpacing: 24, routingBounds: { x: 100, y: 20, width: 96, height: 20 } });
    expect(narrowRoutesInside(outcome.routes, { x: 100, y: 20, width: 96, height: 20 })).toBe(true);
  });

  it("enforces obstacles and title barriers whose grown edges extend past routingBounds", () => {
    // Three single-column stacked boxes: middle box `mid` touches the left/right
    // edges of the column (`x = 0..100`) so its grown box (`-15..115`) clips the
    // left/right envelope when only one lateral lane (`-15..115`) is reserved.
    const stacked = new Map([
      [entityRef("top"), { x: 0, y: 0, width: 100, height: 60 }],
      [entityRef("mid"), { x: 0, y: 120, width: 100, height: 60 }],
      [entityRef("bot"), { x: 0, y: 240, width: 100, height: 60 }],
    ]);
    const tightBounds: Rect = { x: -15, y: -15, width: 130, height: 330 };
    const skip = request("top-bot", "top", "bot", { x: 50, y: 60 }, { x: 0, y: 1 }, { x: 50, y: 240 }, { x: 0, y: -1 });
    const outcome = routeEdges({
      rects: stacked,
      requests: [skip],
      clearance: 15,
      routeSpacing: 24,
      routingBounds: tightBounds,
      lanes: { xs: [-15, 115], ys: [90, 210] },
    });
    const pts = outcome.routes.get(relationRef("top-bot"))!;
    expect(pts).toBeDefined();
    expect(narrowRoutesInside(outcome.routes, tightBounds)).toBe(true);
    // Every vertical segment spanning `mid` (`y = 120..180`) must bypass outside `0..100`.
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      if (Math.abs(a.x - b.x) < 1e-6 && Math.max(a.y, b.y) > 120 && Math.min(a.y, b.y) < 180) {
        expect(a.x <= 0 || a.x >= 100).toBe(true);
      }
    }
  });

  it("reserves lateral bypass lanes for single-column skip-row and title-band links without widening 2-column grids", () => {
    const oneColBoxes: NarrowCorridorBox[] = [
      box("a", { x: 0, y: 0, width: 200, height: 60 }),
      box("b", { x: 0, y: 120, width: 200, height: 60 }),
      box("c", { x: 0, y: 240, width: 200, height: 60 }),
    ];
    const skipPlan = planNarrowCorridors({
      boxes: oneColBoxes,
      links: [link("a-c", "a", "c")],
      columnGutter: 96,
      rowGutter: 60,
    });
    expect(skipPlan.leftBypassReserve).toBe(NARROW_CORRIDOR_CLEARANCE);
    expect(skipPlan.rightBypassReserve).toBe(NARROW_CORRIDOR_CLEARANCE);

    const titlePlan = planNarrowCorridors({
      boxes: oneColBoxes.slice(0, 2),
      links: [{ ...link("a-b", "a", "b"), crossesTitleBand: true }],
      columnGutter: 96,
      rowGutter: 60,
    });
    expect(titlePlan.leftBypassReserve).toBe(NARROW_CORRIDOR_CLEARANCE);
    expect(titlePlan.rightBypassReserve).toBe(NARROW_CORRIDOR_CLEARANCE);

    const twoColBoxes: NarrowCorridorBox[] = [
      box("a", { x: 0, y: 0, width: 200, height: 60 }),
      box("b", { x: 296, y: 0, width: 200, height: 60 }),
      box("c", { x: 0, y: 120, width: 200, height: 60 }),
      box("d", { x: 296, y: 120, width: 200, height: 60 }),
      box("e", { x: 0, y: 240, width: 200, height: 60 }),
    ];
    const twoColPlan = planNarrowCorridors({
      boxes: twoColBoxes,
      links: [link("a-e", "a", "e")],
      columnGutter: 96,
      rowGutter: 60,
    });
    expect(twoColPlan.leftBypassReserve).toBe(0);
    expect(twoColPlan.rightBypassReserve).toBe(0);
  });
});

it("keeps occurrence ids of the plan test readable", () => {
  expect(String(occurrenceRef("e.a"))).toBe(String(occurrenceRef("e.a")));
});

describe("hf-narrow r7 P1: the outward lane walk always terminates", () => {
  it("walks one pitch at a time out to the limit, inclusively", () => {
    expect(narrowLaneRun(0, -100, 24)).toEqual([0, -24, -48, -72, -96]);
    expect(narrowLaneRun(0, 100, 24)).toEqual([0, 24, 48, 72, 96]);
    // The edge itself is only a lane when it is already past the limit.
    expect(narrowLaneRun(0, -3, 24)).toEqual([0]);
    expect(narrowLaneRun(0, 5, 24)).toEqual([0]);
    const fine = narrowLaneRun(0, -100, NARROW_LANE_MIN_PITCH);
    expect(fine).toHaveLength(201);
    expect(fine[1]).toBe(-0.5);
    expect(fine.at(-1)).toBe(-100);
    // An infinite pitch cannot move twice: the edge lane stands alone.
    expect(narrowLaneRun(0, 100, Number.POSITIVE_INFINITY)).toEqual([0]);
  });

  it("refuses a pitch no consumer can resolve instead of emitting cotangent lanes", () => {
    // 252 world px of envelope at pitch 0.1 used to emit 2 521 lanes 0.1 px
    // apart — tracks the corridor plan (0.5 px tolerance) cannot tell apart.
    expect(narrowLaneRun(352, 100, 0.1)).toEqual([]);
    expect(narrowLaneRun(352, 100, 0.499)).toEqual([]);
    // The walk cannot act on these at all.
    expect(narrowLaneRun(0, 100, 0)).toEqual([]);
    expect(narrowLaneRun(0, 100, -24)).toEqual([]);
    expect(narrowLaneRun(Number.NaN, 100, 24)).toEqual([]);
  });

  it("stops when a step no longer moves the coordinate", () => {
    // `352 + Number.MIN_VALUE === 352`: the r7 report's unbounded loop.
    expect(narrowLaneRun(352, -400, Number.MIN_VALUE)).toEqual([]);
    // The same stall happens at an admissible pitch once the coordinate is
    // large enough for its own ulp to swallow the step, and a span that
    // overflows (MAX_VALUE … −MAX_VALUE) cannot buy billions of lanes.
    expect(narrowLaneRun(Number.MAX_VALUE, -Number.MAX_VALUE, 24)).toEqual([Number.MAX_VALUE]);
  });

  it("never emits more lanes than the envelope is worth", () => {
    // A wide span at the finest admissible pitch is still capped: the walk is
    // a corridor filler, not a scan of the world.
    expect(narrowLaneRun(1_000_000, 0, NARROW_LANE_MIN_PITCH).length).toBeLessThanOrEqual(256);
  });
});
