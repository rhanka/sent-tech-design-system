/**
 * r2 P1-3 / P2-1 / P3: the archimate@2 sibling stacks offer one envelope and one
 * corridor set PER GROUP, the constraint is scoped to the relation (only held
 * while both its ends are inside the stack), and a relation that finds no route
 * inside its corridor is retried outside it rather than drawn through a frame.
 * These are the router-level facts the layout builds on; the scene-level ones
 * live in `packages/elements/tests/archimate-sparx-notation.test.ts`.
 */
import { entityRef, relationRef, type EntityRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import { routeEdges, subdivideChannelTracks, type LayerCorridor, type LayerStack, type Rect, type RouteRequest } from "../../src/index.js";

const SPACING = 15;
const CLEARANCE = 4;

/**
 * Two sibling stacks, one nested in the other:
 *
 *   outer1  (0,0)   400x120
 *   outer2  (0,260) 260x200   <- a narrower sibling: the corridor is the overlap
 *     in1   (0,260) 180x200
 *     in2   (220,260) 40... (their gap is the inner corridor)
 *
 * `in1`/`in2` share `outer2` as parent, `outer1`/`outer2` share the root: two
 * sibling groups, two envelopes, two corridor sets.
 */
const OUTER1: Rect = { x: 0, y: 0, width: 400, height: 120 };
const OUTER2: Rect = { x: 0, y: 260, width: 260, height: 200 };
const IN1: Rect = { x: 0, y: 260, width: 180, height: 200 };
const IN2: Rect = { x: 220, y: 260, width: 40, height: 200 };
const C1: Rect = { x: 150, y: 30, width: 100, height: 60 };
const C2: Rect = { x: 40, y: 340, width: 100, height: 60 };
const C3: Rect = { x: 220, y: 340, width: 40, height: 60 };

const horizontal = (a: Rect, b: Rect): LayerCorridor => {
  const lo = a.y + a.height, hi = b.y;
  return {
    horizontal: true,
    rect: { x: Math.max(a.x, b.x), y: lo, width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), height: hi - lo },
    tracks: subdivideChannelTracks(lo + CLEARANCE, hi - CLEARANCE, SPACING),
  };
};
const vertical = (a: Rect, b: Rect): LayerCorridor => {
  const lo = a.x + a.width, hi = b.x;
  return {
    horizontal: false,
    rect: { x: lo, y: Math.max(a.y, b.y), width: hi - lo, height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) },
    tracks: subdivideChannelTracks(lo + CLEARANCE, hi - CLEARANCE, SPACING),
  };
};

const OUTER_ENVELOPE: Rect = { x: 0, y: 0, width: 400, height: 460 };
const INNER_ENVELOPE: Rect = { x: 0, y: 260, width: 260, height: 200 };
const OUTER_CORRIDOR = horizontal(OUTER1, OUTER2);
const INNER_CORRIDOR = vertical(IN1, IN2);

const stack = (): LayerStack => ({
  frames: [entityRef("outer1"), entityRef("outer2"), entityRef("in1"), entityRef("in2")],
  groups: [
    { frames: [entityRef("outer1"), entityRef("outer2")], envelope: OUTER_ENVELOPE, corridors: [OUTER_CORRIDOR] },
    { frames: [entityRef("in1"), entityRef("in2")], envelope: INNER_ENVELOPE, corridors: [INNER_CORRIDOR] },
  ],
  labels: [],
  envelope: OUTER_ENVELOPE,
});

const rects = (): Map<EntityRef, Rect> => new Map<EntityRef, Rect>([
  [entityRef("outer1"), OUTER1],
  [entityRef("outer2"), OUTER2],
  [entityRef("in1"), IN1],
  [entityRef("in2"), IN2],
  [entityRef("c1"), C1],
  [entityRef("c2"), C2],
  [entityRef("c3"), C3],
  [entityRef("free"), { x: 520, y: 300, width: 80, height: 60 }],
]);

const request = (input: {
  readonly id: string;
  readonly from: string;
  readonly fromAncestors: readonly string[];
  readonly start: { x: number; y: number };
  readonly startExit: { x: number; y: number };
  readonly to: string;
  readonly toAncestors: readonly string[];
  readonly end: { x: number; y: number };
  readonly endExit: { x: number; y: number };
  readonly envelope?: Rect;
  readonly within?: Rect;
}): RouteRequest => ({
  id: relationRef(input.id),
  pairKey: [input.from, input.to].sort().join("|"),
  start: input.start,
  startExit: input.startExit,
  end: input.end,
  endExit: input.endExit,
  passable: new Set<EntityRef>([entityRef(input.from), entityRef(input.to), ...input.fromAncestors.map(entityRef), ...input.toAncestors.map(entityRef)]),
  ...(input.envelope === undefined ? {} : { envelope: input.envelope }),
  ...(input.within === undefined ? {} : { within: input.within }),
});

/** A card in `outer1` to a card in `in2`: held in the OUTER group. */
const crossRequest = (envelope: Rect | undefined = OUTER_ENVELOPE) => request({
  id: "cross", from: "c1", fromAncestors: ["outer1"],
  start: { x: 200, y: 90 }, startExit: { x: 0, y: 1 },
  to: "c3", toAncestors: ["outer2", "in2"],
  end: { x: 240, y: 340 }, endExit: { x: 0, y: -1 },
  ...(envelope === undefined ? {} : { envelope }),
});

/** A card in `in1` to a card in `in2`: held in the INNER group. */
const innerRequest = (envelope: Rect | undefined = INNER_ENVELOPE) => request({
  id: "inner", from: "c2", fromAncestors: ["outer2", "in1"],
  start: { x: 90, y: 340 }, startExit: { x: 0, y: -1 },
  to: "c3", toAncestors: ["outer2", "in2"],
  end: { x: 240, y: 340 }, endExit: { x: 0, y: -1 },
  ...(envelope === undefined ? {} : { envelope }),
});

const inside = (point: { x: number; y: number }, box: Rect): boolean =>
  point.x >= box.x - 1e-6 && point.x <= box.x + box.width + 1e-6
  && point.y >= box.y - 1e-6 && point.y <= box.y + box.height + 1e-6;

const outside = (points: readonly { x: number; y: number }[], box: Rect) => points.filter((point) => !inside(point, box));

/** True when one of the route's segments runs through `box` (the corridor it belongs in). */
const crosses = (points: readonly { x: number; y: number }[], box: Rect): boolean =>
  points.slice(1).some((point, index) => {
    const previous = points[index]!;
    return Math.min(previous.x, point.x) <= box.x + box.width + 1e-6
      && Math.max(previous.x, point.x) >= box.x - 1e-6
      && Math.min(previous.y, point.y) <= box.y + box.height + 1e-6
      && Math.max(previous.y, point.y) >= box.y - 1e-6;
  });

const route = (requests: readonly RouteRequest[], layerStack: LayerStack | null = stack(), barriers?: readonly Rect[]) =>
  routeEdges({
    rects: rects(),
    requests,
    clearance: CLEARANCE,
    routeSpacing: SPACING,
    avoidFallbackInteriors: true,
    ...(barriers === undefined ? {} : { barriers }),
    ...(layerStack === null ? {} : { layerStack }),
  });

/**
 * A flat stack of two bands, one card each: the corridor between them is the only way
 * through, so a barrier across it can only be answered outside the envelope.
 */
const flatStack = (): LayerStack => {
  const top: Rect = { x: 0, y: 0, width: 400, height: 120 };
  const bottom: Rect = { x: 0, y: 260, width: 400, height: 120 };
  const envelope: Rect = { x: 0, y: 0, width: 400, height: 380 };
  return {
    frames: [entityRef("top"), entityRef("bottom")],
    groups: [{ frames: [entityRef("top"), entityRef("bottom")], envelope, corridors: [horizontal(top, bottom)] }],
    labels: [],
    envelope,
  };
};
const FLAT_ENVELOPE: Rect = flatStack().envelope;
const FLAT_CORRIDOR = horizontal({ x: 0, y: 0, width: 400, height: 120 }, { x: 0, y: 260, width: 400, height: 120 });

const flat = (envelope: Rect | undefined, barriers?: readonly Rect[]) => routeEdges({
  rects: new Map<EntityRef, Rect>([
    [entityRef("top"), { x: 0, y: 0, width: 400, height: 120 }],
    [entityRef("bottom"), { x: 0, y: 260, width: 400, height: 120 }],
    [entityRef("ka"), { x: 150, y: 30, width: 100, height: 60 }],
    [entityRef("kb"), { x: 150, y: 290, width: 100, height: 60 }],
  ]),
  requests: [{
    id: relationRef("flat"),
    pairKey: "ka|kb",
    start: { x: 200, y: 90 }, startExit: { x: 0, y: 1 },
    end: { x: 200, y: 290 }, endExit: { x: 0, y: -1 },
    passable: new Set<EntityRef>([entityRef("ka"), entityRef("kb"), entityRef("top"), entityRef("bottom")]),
    ...(envelope === undefined ? {} : { envelope }),
  }],
  clearance: CLEARANCE,
  routeSpacing: SPACING,
  avoidFallbackInteriors: true,
  layerStack: flatStack(),
  ...(barriers === undefined ? {} : { barriers }),
});

describe("archimate@2 layer stack: one envelope and one corridor set per sibling group", () => {
  it("keeps a relation held in a stack inside the envelope of its own group", () => {
    const outcome = route([crossRequest()]);
    const points = outcome.routes.get(relationRef("cross"));
    expect(points).toBeDefined();
    expect(outside(points!, OUTER_ENVELOPE)).toEqual([]);
    expect(outcome.obstructed).toEqual([]);
  });

  it("keeps a nested relation inside its OWN group's envelope, not the outer one's", () => {
    const outcome = route([innerRequest()]);
    const points = outcome.routes.get(relationRef("inner"));
    expect(points).toBeDefined();
    // The inner envelope is strict: it is smaller than the outer stack's on both axes.
    expect(INNER_ENVELOPE.width).toBeLessThan(OUTER_ENVELOPE.width);
    expect(INNER_ENVELOPE.height).toBeLessThan(OUTER_ENVELOPE.height);
    expect(outside(points!, INNER_ENVELOPE)).toEqual([]);
    // ... and it crosses the gap its own group spans, where only that group offers a track.
    expect(INNER_CORRIDOR.tracks.length).toBeGreaterThan(0);
    expect(crosses(points!, INNER_CORRIDOR.rect)).toBe(true);
  });

  it("routes a relation whose ends are not both inside a stack normally, outside the envelope", () => {
    const free = request({
      id: "free", from: "c3", fromAncestors: ["outer2", "in2"],
      start: { x: 220, y: 370 }, startExit: { x: 1, y: 0 },
      to: "free", toAncestors: [],
      end: { x: 520, y: 330 }, endExit: { x: -1, y: 0 },
    });
    expect(free.envelope).toBeUndefined();
    const outcome = route([free]);
    const points = outcome.routes.get(relationRef("free"));
    expect(points).toBeDefined();
    // It leaves the stack envelope: nothing holds it, so nothing forbids the direct run.
    expect(outside(points!, OUTER_ENVELOPE).length).toBeGreaterThan(0);
    expect(outcome.obstructed).toEqual([]);
  });

  it("bounds the corridor of two unequal-width frames by their overlap", () => {
    // outer1 is 400 wide, outer2 260: the corridor between them is 260 wide, not 400, and
    // every track it offers sits inside that overlap.
    expect(OUTER_CORRIDOR.rect).toEqual({ x: 0, y: 120, width: 260, height: 140 });
    for (const track of OUTER_CORRIDOR.tracks) expect(track).toBeGreaterThan(OUTER1.y + OUTER1.height - 1e-6);
    for (const track of OUTER_CORRIDOR.tracks) expect(track).toBeLessThan(OUTER2.y + 1e-6);
    const outcome = route([crossRequest()]);
    const points = outcome.routes.get(relationRef("cross"))!;
    // The narrow sibling never widens the constraint: the held route stays in the group
    // envelope and crosses in the overlap, never in the notch beside the narrower frame.
    expect(outside(points, OUTER_ENVELOPE)).toEqual([]);
    expect(crosses(points, OUTER_CORRIDOR.rect)).toBe(true);
  });

  it("retries an obstructed corridor without the envelope instead of drawing through the frame", () => {
    // A barrier fills the whole gap between the two bands: no route exists inside the stack
    // envelope, so the held route has to report itself obstructed.
    const blocker: Rect = { ...FLAT_CORRIDOR.rect };
    const held = flat(FLAT_ENVELOPE, [blocker]);
    expect(held.obstructed).toContain(relationRef("flat"));

    // Dropping the envelope (what the layout does before accepting the elbow) frees the route
    // round the side of the stack: it leaves the corridor, and the layout reports it.
    const unheld = flat(undefined, [blocker]);
    const points = unheld.routes.get(relationRef("flat"));
    expect(points).toBeDefined();
    expect(unheld.obstructed).toEqual([]);
    expect(outside(points!, FLAT_ENVELOPE).length).toBeGreaterThan(0);
  });

  it("is deterministic under reordered input and a repeated layout", () => {
    const once = route([crossRequest(), innerRequest()]);
    const twice = route([innerRequest(), crossRequest()]);
    expect([...twice.routes.keys()].sort()).toEqual([...once.routes.keys()].sort());
    for (const [id, points] of once.routes) expect(twice.routes.get(id)).toEqual(points);
    expect(twice.obstructed).toEqual(once.obstructed);
    // A third pass on the same objects is byte-identical: no state leaks between runs.
    expect(JSON.stringify([...route([crossRequest(), innerRequest()]).routes])).toBe(JSON.stringify([...once.routes]));
  });

  it("adds no corridor line and no constraint when there is no stack at all", () => {
    const bare = route([crossRequest()], null);
    const points = bare.routes.get(relationRef("cross"));
    expect(points).toBeDefined();
    expect(bare.obstructed).toEqual([]);
    // Without a stack the relation is not held: the drawing is unchanged by the corridor.
    const held = route([crossRequest()]);
    expect(held.routes.get(relationRef("cross"))).toBeDefined();
  });
});
