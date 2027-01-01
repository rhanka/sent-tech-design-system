/**
 * DE-2 step 5 (OWNER-ADDENDA ask 2): minimum route spacing in the edge router
 * and built-in geometric conflict check.
 */
import {
  CURRENT_SCHEMA_VERSION,
  DIAGRAM_PRESENTATION_CONTRACT_PIN,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  m3ProfileRegistry,
  occurrenceRef,
  relationRef,
  shippedExecutorBindings,
  type Entity,
  type Relation,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import {
  channelCapacity,
  channelGap,
  channelMetrics,
  checkRouteSpacing,
  DEFAULT_ROUTE_BORDER_CLEARANCE,
  DEFAULT_ROUTE_SPACING,
  DEFAULT_ZONE_GUTTER,
  layoutDocument,
  ROOT_LEVEL_KEY,
  subdivideChannelTracks,
  type CheckedRoute,
  type Rect,
} from "../../src/index.js";
import { frameCrossings } from "../../src/layout/routeSpacing.js";
import { layoutScene } from "../../src/presentation/diagramSceneModel.js";
import { measure } from "./fixtures.js";
import { hCondInput } from "./dc2a/h-cond.js";
import { pinnedMeasurer } from "./dc2a/scenes.js";

it("counts how often a route goes through the frame of a zone", () => {
  const frame = { x: 0, y: 0, width: 100, height: 100 };
  const crossings = (...points: [number, number][]) => frameCrossings(points.map(([x, y]) => ({ x, y })), frame);
  expect(crossings([50, 50], [150, 50])).toBe(1);
  expect(crossings([-50, 50], [150, 50])).toBe(2);
  expect(crossings([50, 50], [50, 150], [80, 150], [80, -50])).toBe(3);
  expect(crossings([-50, 0], [150, 0], [150, 100], [-50, 100])).toBe(0);
  expect(crossings([20, 50], [80, 50])).toBe(0);
});

it("counts coincident straight routes even when both endpoints share ports (REQ-R7-13)", () => {
  const route = {
    source: "source", target: "target", sourcePort: "source-out", targetPort: "target-in",
    points: [{ x: 0, y: 0 }, { x: 500, y: 0 }],
  };
  const result = checkRouteSpacing({ routes: [{ ...route, id: "left" }, { ...route, id: "right" }], rects: new Map() });
  expect(result.conflicts).toContainEqual(expect.objectContaining({ kind: "segment-overlap", routes: ["left", "right"] }));
});

it("reports 12-unit approaches and arrow tips entering the same named port (REQ-R7-13)", () => {
  const routes: CheckedRoute[] = [
    {
      id: "upper", source: "a", target: "b", targetPort: "in", arrowhead: "arrow",
      points: [{ x: 267, y: -50 }, { x: 267, y: 0 }, { x: 300, y: 0 }],
    },
    {
      id: "lower", source: "c", target: "b", targetPort: "in", arrowhead: "arrow",
      points: [{ x: 293, y: 62 }, { x: 293, y: 12 }, { x: 300, y: 12 }],
    },
  ];
  const result = checkRouteSpacing({ routes, rects: new Map(), routeSpacing: 24, borderClearance: 15 });
  expect.soft(result.conflicts).toContainEqual(expect.objectContaining({ kind: "parallel-segment-spacing", actual: 12, required: 24 }));
  expect.soft(result.conflicts).toContainEqual(expect.objectContaining({ kind: "arrowhead-spacing", actual: 12, required: 24 }));
});

describe("channelCapacity and subdivideChannelTracks", () => {
  it("computes finite channel capacity from gap, routeSpacing and borderClearance", () => {
    // gap 72 with 15 clearance each side => 42 usable => floor(42/24)+1 = 2 tracks.
    expect(channelCapacity(72, 24, 15)).toBe(2);
    // gap 96 with 15 clearance each side => 66 usable => floor(66/24)+1 = 3 tracks.
    expect(channelCapacity(96, 24, 15)).toBe(3);
    // gap 120 => 90 usable => 4 tracks.
    expect(channelCapacity(120, 24, 15)).toBe(4);
    // gap narrower than 2 * borderClearance => 0 tracks.
    expect(channelCapacity(28, 24, 15)).toBe(0);
  });

  it("subdivides corridors symmetrically at routeSpacing pitch without halving even-track gutters", () => {
    // 72 px gutter -> grown corridor [15, 57], span = 42 -> 2 tracks at 24 and 48 (24 px apart, 24 px from raw borders).
    expect(subdivideChannelTracks(15, 57, 24)).toEqual([24, 48]);
    // 96 px gutter -> grown corridor [15, 81], span = 66 -> 3 tracks at 24, 48, 72.
    expect(subdivideChannelTracks(15, 81, 24)).toEqual([24, 48, 72]);
    // Narrow corridor (< routeSpacing) -> single midpoint track.
    expect(subdivideChannelTracks(10, 26, 24)).toEqual([18]);
  });
});

describe("checkRouteSpacing built-in geometric check", () => {
  const boxA: Rect = { x: 0, y: 0, width: 200, height: 100 };
  const boxB: Rect = { x: 400, y: 0, width: 200, height: 100 };
  const boxC: Rect = { x: 220, y: 200, width: 160, height: 100 };
  const rects = new Map<string, Rect>([
    ["a", boxA],
    ["b", boxB],
    ["c", boxC],
  ]);

  it("returns 0 conflicts for well-spaced orthogonal routes", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 30 },
          { x: 400, y: 30 },
        ],
        arrowhead: "arrow",
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 70 },
          { x: 400, y: 70 },
        ],
        arrowhead: "arrow",
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflictCount).toBe(0);
    expect(report.conflicts).toEqual([]);
  });

  it("detects overlapping segments between distinct routes", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 20 },
          { x: 300, y: 20 },
          { x: 300, y: 80 },
          { x: 400, y: 80 },
        ],
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 80 },
          { x: 300, y: 80 },
          { x: 300, y: 20 },
          { x: 400, y: 20 },
        ],
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "segment-overlap")).toBe(true);
    expect(report.conflictCount).toBeGreaterThan(0);
  });

  it("detects parallel segments closer than routeSpacing", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 40 },
          { x: 400, y: 40 },
        ],
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 52 },
          { x: 400, y: 52 },
        ],
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "parallel-segment-spacing" && c.actual === 12)).toBe(true);
  });

  it("detects neighbouring elbows closer than routeSpacing", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 20 },
          { x: 290, y: 20 },
          { x: 290, y: 150 },
          { x: 400, y: 150 },
        ],
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 80 },
          { x: 300, y: 80 },
          { x: 300, y: 158 },
          { x: 400, y: 158 },
        ],
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "elbow-spacing")).toBe(true);
  });

  it("detects ports and arrowheads closer than routeSpacing without double-counting same-entity arrowheads", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 45 },
          { x: 260, y: 45 },
          { x: 260, y: 20 },
          { x: 340, y: 20 },
          { x: 340, y: 45 },
          { x: 400, y: 45 },
        ],
        arrowhead: "arrow",
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 55 },
          { x: 260, y: 55 },
          { x: 260, y: 90 },
          { x: 340, y: 90 },
          { x: 340, y: 55 },
          { x: 400, y: 55 },
        ],
        arrowhead: "arrow",
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    // Source side (entity a, no arrowheads) reports port-spacing once; target side (entity b, both arrowed)
    // reports arrowhead-spacing once instead of double-counting as both port-spacing and arrowhead-spacing.
    expect(report.conflicts.filter((c) => c.kind === "port-spacing")).toHaveLength(1);
    expect(report.conflicts.filter((c) => c.kind === "arrowhead-spacing")).toHaveLength(1);
    expect(report.conflicts.find((c) => c.kind === "port-spacing")?.entity).toBe("a");
    expect(report.conflicts.find((c) => c.kind === "arrowhead-spacing")?.entity).toBe("b");
  });

  it("checks startArrowhead tips on backward flow edges", () => {
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 45 },
          { x: 400, y: 20 },
        ],
        arrowhead: "none",
        startArrowhead: true,
      },
      {
        id: "r2",
        source: "a",
        target: "b",
        points: [
          { x: 200, y: 55 },
          { x: 400, y: 80 },
        ],
        arrowhead: "none",
        startArrowhead: true,
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "arrowhead-spacing" && c.entity === "a")).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "port-spacing" && c.entity === "a")).toBe(false);
  });

  it("audits passable expanded ancestor zone walls for 15 px link-to-border clearance", () => {
    const zoneRects = new Map<string, Rect>([
      ["z", { x: 0, y: 0, width: 600, height: 300 }],
      ["a", { x: 40, y: 60, width: 160, height: 100 }],
      ["b", { x: 700, y: 60, width: 160, height: 100 }],
    ]);
    // Segment runs parallel along y = 8, only 8 px inside passable ancestor zone z's top wall (y = 0).
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 120, y: 60 },
          { x: 120, y: 8 },
          { x: 780, y: 8 },
          { x: 780, y: 60 },
        ],
        passable: new Set(["z"]),
      },
    ];
    const report = checkRouteSpacing({ rects: zoneRects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "link-to-border" && c.entity === "z" && c.actual === 8)).toBe(true);
  });

  it("detects link-to-border clearance violations against non-endpoint boxes", () => {
    // Passes y = 192, only 8 px above boxC (y = 200), violating borderClearance = 15.
    const routes: CheckedRoute[] = [
      {
        id: "r1",
        source: "a",
        target: "b",
        points: [
          { x: 100, y: 100 },
          { x: 100, y: 192 },
          { x: 500, y: 192 },
          { x: 500, y: 100 },
        ],
      },
    ];
    const report = checkRouteSpacing({ rects, routes, routeSpacing: 24, borderClearance: 15 });
    expect(report.conflicts.some((c) => c.kind === "link-to-border" && c.entity === "c" && c.actual === 8)).toBe(true);
  });

  it("detects longitudinal channel capacity exceeded", () => {
    const routes: CheckedRoute[] = [0, 1, 2].map((i) => ({
      id: `r${i}`,
      source: "a",
      target: "b",
      points: [
        { x: 200, y: 20 + i * 24 },
        { x: 240 + i * 16, y: 20 + i * 24 },
        { x: 240 + i * 16, y: 90 },
        { x: 400, y: 90 },
      ],
    }));
    const report = checkRouteSpacing({
      rects,
      routes,
      routeSpacing: 24,
      borderClearance: 15,
      channels: [
        {
          id: "ch1",
          axis: "horizontal",
          edges: ["r0", "r1", "r2"],
          strips: [{ x: 200, y: 0, width: 72, height: 100 }],
          n: 3,
          labelled: false,
          gap: 72,
          expected: 72,
          capacity: 2,
        },
      ],
    });
    expect(report.channelCapacity["ch1"]).toEqual({ capacity: 2, demand: 3, gap: 72 });
    expect(report.conflicts.some((c) => c.kind === "channel-capacity-exceeded" && c.channelId === "ch1")).toBe(true);
  });
});

/**
 * P2-2: an archimate fan paints ONE head, so its members may coincide on the trunk that really
 * leaves that head and on that one dock — nowhere else. Both exemptions are read from the routes
 * themselves (the longest common prefix/suffix, the dock at `fanHubEnd`), never from a fixed
 * segment count or from the fan id alone.
 */
describe("archimate fan trunks and hub docks", () => {
  const fan = (id: string, points: readonly { x: number; y: number }[], target = id, hubEnd: "source" | "target" | undefined = "source"): CheckedRoute => ({
    id, source: "hub", target, points, arrowhead: "none",
    ...(hubEnd === undefined ? {} : { fanGroupId: "fan:assignment|hub", fanHubEnd: hubEnd }),
  });
  /** The same geometry with the fan hub at the other end: point lists reversed, source and target swapped. */
  const flip = (route: CheckedRoute): CheckedRoute => ({
    ...route,
    points: [...route.points].reverse(),
    source: route.target,
    target: route.source,
    fanHubEnd: route.fanHubEnd === "target" ? "source" : "target",
  });
  const audit = (routes: readonly CheckedRoute[]) => checkRouteSpacing({ rects: new Map(), routes, routeSpacing: 24, borderClearance: 15 });
  const overlaps = (report: ReturnType<typeof audit>) => report.conflicts.filter((c) => c.kind === "segment-overlap");
  const ports = (report: ReturnType<typeof audit>) => report.conflicts.filter((c) => c.kind === "port-spacing");

  it("exempts exactly the segments two members share before they diverge", () => {
    // four shared points, then the members take their leave: the whole trunk (three segments) and
    // the elbows on it are one run, nothing after it is
    const deep = audit([
      fan("left", [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 60 }, { x: 120, y: 60 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 60 }, { x: 40, y: 90 }], "b"),
    ]);
    expect(deep.conflicts).toEqual([]);
    // a fan that leaves its head together, splits at 10 and 20 px, and meets again 80 px further
    // out: the shared stub is one run, the run they both use after their own detours is a conflict
    const apart = audit([
      fan("left", [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 60 }, { x: 200, y: 60 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 60 }, { x: 200, y: 60 }], "b"),
    ]);
    expect(overlaps(apart)).toHaveLength(1);
    expect(apart.conflicts).toEqual([expect.objectContaining({ kind: "segment-overlap", routes: ["left", "right"] })]);
    // the whole route shared (same fan head to the same far dock face): nothing to report
    const whole = audit([
      fan("left", [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 60 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 60 }], "b"),
    ]);
    expect(whole.conflicts).toEqual([]);
  });

  it("compares geometric runs, so one straight segment subdivided differently is still one trunk", () => {
    // The same 60 px run out of the shared head, cut at 20 px on one member and not on the other:
    // a point-prefix comparison sees two different point lists and calls the coincident run an
    // overlap, which is what the audit reported before the split was measured by distance.
    const plain = fan("left", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 40 }], "a");
    const divided = fan("right", [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 20 }, { x: 60, y: 40 }], "b");
    expect(audit([plain, divided]).conflicts).toEqual([]);
    // the same run, one member subdivided there and then taking its own way: nothing is shared past
    // the split at 60, and the two routes do not cross it
    const leaving = fan("right", [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 60, y: 0 }, { x: 120, y: 0 }], "b");
    expect(audit([plain, leaving]).conflicts).toEqual([]);
    // the subdivision does NOT license a real overlap past the split: `late` leaves the shared run
    // after 25 px, turns round and comes back onto the first member's own run at 30..60
    const late = fan("right", [{ x: 0, y: 0 }, { x: 25, y: 0 }, { x: 25, y: -30 }, { x: 100, y: -30 }, { x: 100, y: 0 }, { x: 30, y: 0 }], "b");
    expect(overlaps(audit([plain, late]))).toHaveLength(1);
  });

  it("exempts the piece of a run that lies inside the trunk, however one member subdivides it", () => {
    // The trunk is 60 px out of the shared head. One member walks it in one 100 px segment, the
    // other in three 20 px steps: the piece they really have in common is the trunk itself. A
    // whole-segment test sees the middle step [20,40] against [0,100] and exempts neither (the
    // step is past its own split, the long segment reaches past the trunk), so it reported the
    // shared run as an overlap (P2-r4).
    const scene = [
      fan("left", [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 100 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: -100 }], "b"),
    ];
    expect(audit(scene).conflicts).toEqual([]);
    // the same two routes with the hub at the other end audit the same way
    expect(audit(scene.map(flip)).conflicts).toEqual([]);
  });

  it("reads the split of a target-hub fan from the hub, so a mirrored pair reports the same conflict", () => {
    // Two members share the 100 px run into the head they converge on; past it, and 40 px from the
    // hub end of the route, they come back onto the line y = 0 and overlap for 20 px. That is a
    // real clash, nowhere near the shared trunk. `hubDistances` runs down the point list for a
    // target-hub route, but the split scan started at index zero — the segment FARTHEST from the
    // head — and read this pair as the one divergence a fan is allowed, so nothing was reported.
    // The mirrored source-hub scene, the same geometry, always reported it (P2-r4).
    const scene = [
      fan("left", [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], "a", "target"),
      fan("right", [{ x: 40, y: 0 }, { x: 60, y: 0 }, { x: 60, y: -40 }, { x: 100, y: -40 }, { x: 100, y: 0 }, { x: 100, y: 100 }], "b", "target"),
    ];
    const expected = [expect.objectContaining({ kind: "segment-overlap", routes: ["left", "right"] })];
    expect(overlaps(audit(scene))).toEqual(expected);
    expect(overlaps(audit(scene.map(flip)))).toEqual(expected);
  });

  it("reads the elbows of a target-hub fan from the hub too: a clash far from the head is not the split", () => {
    // 10 px of trunk out of the shared head, then both members take the same corner (60,60) 200 px
    // away: their elbows are on one point, which is a clash. The split scan counted elbows from the
    // far end on a target-hub route, found the hub-nearest elbow (the join ON the trunk) and called
    // the pair the one divergence a fan may share. The mirrored source-hub scene reported it (P2-r4).
    const scene = [
      fan("left", [{ x: 0, y: 60 }, { x: 60, y: 60 }, { x: 60, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], "a", "target"),
      fan("right", [{ x: 40, y: 60 }, { x: 60, y: 60 }, { x: 60, y: -40 }, { x: 100, y: -40 }, { x: 100, y: 90 }, { x: 100, y: 100 }], "b", "target"),
    ];
    const elbows = (routes: readonly CheckedRoute[]) => audit(routes).conflicts.filter((c) => c.kind === "elbow-spacing");
    const expected = [expect.objectContaining({ kind: "elbow-spacing", routes: ["left", "right"], actual: 0 })];
    expect(elbows(scene)).toEqual(expected);
    expect(elbows(scene.map(flip))).toEqual(expected);
  });

  it("reads the split elbow past a collinear join, so a cut trunk is not a clash", () => {
    // 60 px of trunk out of the shared head, then the members take their leave: one turns up at
    // (60,0), the other walks 10 px on and turns down. The second member's point list carries a
    // join at (60,0) where its run does not turn, and the split scan took the first INTERIOR POINT
    // at or past the split — that join — instead of its one real elbow at (70,0). B's split then
    // matched no elbow of B at all, so the pair was not recognised as the divergence and the two
    // corners were reported 10 px apart. `elbowsOf` already skips a join that turns nothing; the
    // split scan now uses the same predicate (P2-r5).
    const cut = [
      fan("left", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 100 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 70, y: 0 }, { x: 70, y: -100 }], "b"),
    ];
    expect(audit(cut).conflicts).toEqual([]);
    // the control: the same geometry with the redundant join gone was already clean
    const plain = [
      fan("left", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 100 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 70, y: 0 }, { x: 70, y: -100 }], "b"),
    ];
    expect(audit(plain).conflicts).toEqual([]);
    // the same cut trunk with the hub at the other end
    expect(audit(cut.map(flip)).conflicts).toEqual([]);
  });

  it("keeps reporting a clash far past the head when a member cuts its trunk", () => {
    // No-widening guard, clean on the pre-fix tree as well: the same cut trunk, and 100 px further
    // out both members take the corner (60,100), one point, so a clash. Only the divergence may be
    // exempt, so the corner has to stay reported; skipping the collinear join moves B's split to
    // (70,0) and must not turn that into a second licence.
    const scene = [
      fan("left", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 100 }, { x: 160, y: 100 }], "a"),
      fan("right", [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 70, y: 0 }, { x: 70, y: -100 }, { x: 30, y: -100 }, { x: 30, y: 100 }, { x: 60, y: 100 }, { x: 60, y: 200 }], "b"),
    ];
    const clashes = (routes: readonly CheckedRoute[]) => audit(routes).conflicts.filter((c) => c.kind === "elbow-spacing");
    const expected = [expect.objectContaining({ kind: "elbow-spacing", routes: ["left", "right"], actual: 0 })];
    expect(clashes(scene)).toEqual(expected);
    expect(clashes(scene.map(flip))).toEqual(expected);
  });

  it("exempts the shared dock at the fan hub end, and only there", () => {
    const coincident = [
      fan("left", [{ x: 0, y: 0 }, { x: 100, y: 0 }], "b"),
      fan("right", [{ x: 0, y: 0 }, { x: 100, y: 0 }], "b"),
    ];
    // hub at the source: the shared (0,0) dock is one head, the shared far dock on `b` is not
    const sourceHub = audit(coincident);
    expect(ports(sourceHub)).toEqual([expect.objectContaining({ kind: "port-spacing", entity: "b" })]);
    expect(sourceHub.conflicts).toHaveLength(1);
    // hub at the target: the same geometry, the other end exempt
    const targetHub = audit([
      { ...coincident[0]!, fanHubEnd: "target" },
      { ...coincident[1]!, fanHubEnd: "target" },
    ]);
    expect(ports(targetHub)).toEqual([expect.objectContaining({ kind: "port-spacing", entity: "hub" })]);
    // no hub end at all: neither shared dock is a shared head, both are audited. The key is
    // omitted, not set to `undefined`: `fan` defaults `hubEnd` to "source", and an explicit
    // `undefined` argument would take that default and exempt the source dock.
    const noHub = audit(coincident.map((route) => {
      const withoutHubEnd = { ...route };
      delete withoutHubEnd.fanHubEnd;
      return withoutHubEnd;
    }));
    expect(ports(noHub).map((c) => c.entity).sort()).toEqual(["b", "hub"]);
  });
});

describe("measured layout route spacing enforcement and diagnostics", () => {
  function multiZoneDocument(): {
    document: SemanticDocument;
    presentation: NonNullable<Parameters<typeof layoutDocument>[1]["presentation"]>;
  } {
    const entities: Record<string, Entity> = {};
    const relations: Record<string, Relation> = {};
    const add = (id: string, type: "node" | "container", name: string) => {
      entities[entityRef(id)] = {
        id: entityRef(id),
        profile: "generic@2",
        type,
        attributes: { name: { kind: "text", value: name } },
      };
    };
    add("z1", "container", "Zone Alpha");
    add("z2", "container", "Zone Beta");
    add("a1", "node", "Service A1");
    add("a2", "node", "Service A2");
    add("b1", "node", "Service B1");
    add("b2", "node", "Service B2");
    const contain = (p: string, c: string) => {
      const id = relationRef(`contains.${p}.${c}`);
      relations[id] = {
        id,
        profile: "generic@2",
        type: "contains",
        endpoints: [
          { role: "parent", target: entityRef(p) },
          { role: "child", target: entityRef(c) },
        ],
        attributes: {},
      };
    };
    contain("z1", "a1");
    contain("z1", "a2");
    contain("z2", "b1");
    contain("z2", "b2");
    const link = (id: string, src: string, dst: string) => {
      const ref = relationRef(id);
      relations[ref] = {
        id: ref,
        profile: "generic@2",
        type: "link",
        endpoints: [
          { role: "source", target: entityRef(src) },
          { role: "target", target: entityRef(dst) },
        ],
        attributes: {},
      };
    };
    link("l1", "a1", "b1");
    link("l2", "a2", "b2");
    link("l3", "a1", "b2");
    link("l4", "a1", "a2");
    const document: SemanticDocument = {
      documentId: documentRef("route-spacing-fold"),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities,
      relations,
      ports: {},
      resources: {},
      extensions: [],
    };
    const presentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      relations: { [relationRef("l1")]: { arrowhead: "arrow" as const } },
      entities: {
        [occurrenceRef("e.z1")]: { form: "container" as const, text: { title: "Zone Alpha" } },
        [occurrenceRef("e.z2")]: { form: "container" as const, text: { title: "Zone Beta" } },
        [occurrenceRef("e.a1")]: { form: "card" as const, text: { title: "Service A1" } },
        [occurrenceRef("e.a2")]: { form: "card" as const, text: { title: "Service A2" } },
        [occurrenceRef("e.b1")]: { form: "card" as const, text: { title: "Service B1" } },
        [occurrenceRef("e.b2")]: { form: "card" as const, text: { title: "Service B2" } },
      },
      legends: {},
      categoryTokens: [],
    };
    return { document, presentation };
  }

  it("enforces zero route-spacing conflicts across unfolded and folded states", () => {
    const { document, presentation } = multiZoneDocument();
    for (const collapsed of [[], [occurrenceRef("e.z1")], [occurrenceRef("e.z2")], [occurrenceRef("e.z1"), occurrenceRef("e.z2")]]) {
      const result = layoutDocument(document, {
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureText: measure,
        measureLines: pinnedMeasurer,
        presentation,
        targetWidth: 1440,
        collapsed,
      });
      expect(result.status).toBe("laid-out");
      if (result.status !== "laid-out") continue;
      expect(result.routeSpacing).toBeDefined();
      expect(result.routeSpacing!.routeSpacing).toBe(DEFAULT_ROUTE_SPACING);
      expect(result.routeSpacing!.borderClearance).toBe(DEFAULT_ROUTE_BORDER_CLEARANCE);
      expect(result.routeSpacing!.conflictCount, JSON.stringify(result.routeSpacing!.conflicts)).toBe(0);
    }
  });

  it("reports non-blocking diagnostics when route spacing is impossible under tight custom metrics", () => {
    const { document, presentation } = multiZoneDocument();
    // Force an impossibly huge spacing token (180 px) so conflicts must be reported non-blockingly.
    const result = layoutDocument(document, {
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureText: measure,
      measureLines: pinnedMeasurer,
      presentation,
      targetWidth: 1440,
      metrics: { routeSpacing: 180, routeBorderClearance: 15 },
    });
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.routeSpacing!.conflictCount).toBeGreaterThan(0);
    const spacingWarnings = result.warnings.filter(
      (w) => w.code === "route-spacing-conflict" || w.code === "channel-capacity-exceeded",
    );
    expect(spacingWarnings.length).toBe(result.routeSpacing!.conflictCount);
    expect(spacingWarnings.every((w) => w.severity === "info")).toBe(true);
  });

  it("enforces zero route-spacing conflicts on ALL 84 visible fold states of the compact h-cond reference scenes under @1 (unfolded included, REQ-R7-13)", () => {
    let totalStates = 0;
    for (const name of ["architecture", "ontology"] as const) {
      const base = hCondInput(name, false);
      const parentEntityOf = new Map<string, string>();
      for (const rel of Object.values(base.document.relations)) {
        if (rel.type !== "contains") continue;
        const p = rel.endpoints.find((e) => e.role === "parent")?.target;
        const c = rel.endpoints.find((e) => e.role === "child")?.target;
        if (p !== undefined && c !== undefined) parentEntityOf.set(c, p);
      }
      const occByEntity = new Map<string, string>();
      const entityByOcc = new Map<string, string>();
      for (const [oid, occ] of Object.entries(base.view.entityOccurrences)) {
        occByEntity.set(occ.entity, oid);
        entityByOcc.set(oid, occ.entity);
      }
      const groups = Object.values(base.view.groups)
        .flatMap((g) => (g.occurrence === undefined ? [] : [g.occurrence]))
        .sort();
      const seen = new Set<string>();
      const totalMasks = 1 << groups.length;
      let sceneStates = 0;
      for (let mask = 0; mask < totalMasks; mask += 1) {
        const raw = new Set(groups.filter((_, i) => (mask & (1 << i)) !== 0));
        const isHidden = (oid: string): boolean => {
          let ent = parentEntityOf.get(entityByOcc.get(oid) ?? "");
          while (ent !== undefined) {
            const pOcc = occByEntity.get(ent);
            if (pOcc !== undefined && raw.has(pOcc as (typeof groups)[number])) return true;
            ent = parentEntityOf.get(ent);
          }
          return false;
        };
        const collapsed = [...raw].filter((oid) => !isHidden(oid)).sort();
        const key = collapsed.join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        sceneStates += 1;

        const res = layoutScene({
          ...base,
          view: { ...base.view, presentation: { ...base.view.presentation, anatomy: "v2" } },
          collapsed,
        });
        expect(res.status, `${name} [${key || "unfolded"}]`).toBe("laid-out");
        if (res.status !== "laid-out") continue;
        expect(res.routeSpacing, `${name} [${key || "unfolded"}]`).toBeDefined();
        expect(
          res.routeSpacing!.conflictCount,
          `${name} [${key || "unfolded"}] conflicts=${JSON.stringify(res.routeSpacing!.conflicts)}`,
        ).toBe(0);
        const obstructed = res.warnings.filter((w) => w.code === "route-obstructed");
        expect(obstructed, `${name} [${key || "unfolded"}] route-obstructed`).toEqual([]);
      }
      expect(sceneStates, `${name} distinct fold states`).toBeGreaterThanOrEqual(32);
      totalStates += sceneStates;
    }
    // 52 architecture + 32 ontology = 84 distinct visible fold states (>= 38 required by plan).
    expect(totalStates).toBe(84);
  }, 60_000);

  it("uses one fixed zoneGutter token (>= 96) between sibling zones on both axes and never widens it under traffic or fold while preserving dynamic leaf-card channels (REQ-R7-14 / REQ-R7-28)", () => {
    expect(DEFAULT_ZONE_GUTTER).toBeGreaterThanOrEqual(96);
    const params = channelMetrics({}, true);
    // Leaf-card channelGap keeps dynamic traffic/label widening from main; only sibling-zone gutters stay fixed.
    expect(channelGap(0, false, params)).toBe(params.gapMin);
    expect(channelGap(8, true, params)).toBeGreaterThan(params.gapMin);

    // 4 sibling zones packed in 2x2 have both horizontal and vertical zone gutters.
    const entities: Record<string, Entity> = {};
    const relations: Record<string, Relation> = {};
    const presEntities: Record<string, { form: "container" | "card"; text: { title: string } }> = {};
    for (let z = 1; z <= 4; z += 1) {
      const zid = `z${z}`;
      const nid = `n${z}`;
      entities[entityRef(zid)] = {
        id: entityRef(zid),
        profile: "generic@2",
        type: "container",
        attributes: { name: { kind: "text", value: `Zone ${z}` } },
      };
      entities[entityRef(nid)] = {
        id: entityRef(nid),
        profile: "generic@2",
        type: "node",
        attributes: { name: { kind: "text", value: `Node ${z}` } },
      };
      presEntities[occurrenceRef(`e.${zid}`)] = { form: "container", text: { title: `Zone ${z}` } };
      presEntities[occurrenceRef(`e.${nid}`)] = { form: "card", text: { title: `Node ${z}` } };
      const cid = relationRef(`contains.${zid}.${nid}`);
      relations[cid] = {
        id: cid,
        profile: "generic@2",
        type: "contains",
        endpoints: [
          { role: "parent", target: entityRef(zid) },
          { role: "child", target: entityRef(nid) },
        ],
        attributes: {},
      };
    }
    // Add heavy inter-zone traffic across horizontal and vertical sibling gutters.
    for (const [idx, [s, t]] of [
      ["n1", "n2"],
      ["n1", "n3"],
      ["n1", "n4"],
      ["n2", "n3"],
      ["n2", "n4"],
      ["n3", "n4"],
    ].entries()) {
      const lid = relationRef(`l${idx}`);
      relations[lid] = {
        id: lid,
        profile: "generic@2",
        type: "link",
        endpoints: [
          { role: "source", target: entityRef(s!) },
          { role: "target", target: entityRef(t!) },
        ],
        attributes: { label: { kind: "text", value: `Long link label ${idx}` } },
      };
    }
    const document: SemanticDocument = {
      documentId: documentRef("fixed-zone-gutter"),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities,
      relations,
      ports: {},
      resources: {},
      extensions: [],
    };
    const presentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: presEntities,
      relations: { [Object.keys(relations).find((id) => relations[id]!.type === "link")!]: { arrowhead: "arrow" as const } },
      legends: {},
      categoryTokens: [],
    };

    for (const collapsed of [[], [occurrenceRef("e.z1")]]) {
      const defaultRes = layoutDocument(document, {
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureText: measure,
        measureLines: pinnedMeasurer,
        presentation,
        targetWidth: 1440,
        collapsed,
      });
      expect(defaultRes.status).toBe("laid-out");
      if (defaultRes.status !== "laid-out") continue;
      const zoneChannels = (defaultRes.channels ?? []).filter((c) => c.zone);
      expect(zoneChannels.some((c) => c.axis === "horizontal")).toBe(true);
      expect(zoneChannels.some((c) => c.axis === "vertical")).toBe(true);
      for (const ch of zoneChannels) {
        expect(ch.gap, `${ch.id} (${ch.axis})`).toBe(DEFAULT_ZONE_GUTTER);
        expect(ch.expected, `${ch.id} expected`).toBe(DEFAULT_ZONE_GUTTER);
      }

      // Raising the single `zoneGutter` token moves BOTH horizontal and vertical zone gutters together.
      const customRes = layoutDocument(document, {
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
        measureText: measure,
        measureLines: pinnedMeasurer,
        presentation,
        targetWidth: 1440,
        collapsed,
        metrics: { zoneGutter: 128 },
      });
      expect(customRes.status).toBe("laid-out");
      if (customRes.status !== "laid-out") continue;
      for (const ch of (customRes.channels ?? []).filter((c) => c.zone)) {
        expect(ch.gap, `custom ${ch.id} (${ch.axis})`).toBe(128);
      }
    }
  });

  it("preserves raw v1 routing but opts architecture readers into r7 regardless of card size", () => {
    // Two 460x200 v1 cards side-by-side with 10 parallel links: main slotSpacing=14 & cornerInset=0 fit 15 ports on 200px (zero docking-overflow).
    const entities: Record<string, Entity> = {
      [entityRef("a")]: { id: entityRef("a"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "A" } } },
      [entityRef("b")]: { id: entityRef("b"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "B" } } },
    };
    const relations: Record<string, Relation> = {};
    for (let i = 0; i < 10; i += 1) {
      const id = relationRef(`p${i}`);
      relations[id] = {
        id,
        profile: "generic@2",
        type: "link",
        endpoints: [
          { role: "source", target: entityRef("a") },
          { role: "target", target: entityRef("b") },
        ],
        attributes: {},
      };
    }
    const document: SemanticDocument = {
      documentId: documentRef("v1-port-capacity"),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities,
      relations,
      ports: {},
      resources: {},
      extensions: [],
    };
    const v1Presentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
      entities: {
        [occurrenceRef("e.a")]: { form: "card" as const, text: { title: "Card A" } },
        [occurrenceRef("e.b")]: { form: "card" as const, text: { title: "Card B" } },
      },
      legends: {},
      categoryTokens: [],
    };
    const v1Res = layoutDocument(document, {
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureText: measure,
      measureLines: pinnedMeasurer,
      presentation: v1Presentation,
      targetWidth: 1440,
    });
    expect(v1Res.status).toBe("laid-out");
    if (v1Res.status !== "laid-out") return;
    expect(v1Res.routeSpacing).toBeUndefined();
    expect(v1Res.warnings.filter((w) => w.code === "docking-overflow")).toEqual([]);
    expect(v1Res.warnings.filter((w) => w.code === "route-spacing-conflict")).toEqual([]);

    const hCondV1 = layoutScene(hCondInput("architecture", false));
    expect(hCondV1.status).toBe("laid-out");
    if (hCondV1.status !== "laid-out") return;
    expect(hCondV1.routeSpacing).toMatchObject({ routeSpacing: 24, borderClearance: 15, conflicts: [] });
    expect(hCondV1.channels?.filter((c) => c.zone).every((c) => c.gap === DEFAULT_ZONE_GUTTER)).toBe(true);

    // Compact v2 (anatomy: "v2" under @1 with default links) opts into DE-2 route spacing and fixed zone gutters across fold states (REQ-R7-05 / REQ-R7-11 / REQ-R7-13 / REQ-R7-14).
    const hCondV2Base = hCondInput("ontology", false);
    const v2View = {
      ...hCondV2Base.view,
      presentation: { ...hCondV2Base.view.presentation, anatomy: "v2" as const },
    };
    const v2Res = layoutScene({ ...hCondV2Base, view: v2View, collapsed: [] });
    expect(v2Res.status).toBe("laid-out");
    if (v2Res.status !== "laid-out") return;
    expect(v2Res.routeSpacing).toBeDefined();
    expect(v2Res.routeSpacing!.conflictCount).toBe(0);
    expect(v2Res.channels?.filter((c) => c.zone).every((c) => c.gap === DEFAULT_ZONE_GUTTER)).toBe(true);
  });

  it("keeps leaf-to-leaf and zone-to-card gaps dynamic in mixed runs (REQ-R7-14 / REQ-R7-28)", () => {
    // Mixed root run mirroring r7-connectors: one container (`zone-core`) plus two leaf siblings (`audit`, `gateway`).
    const mixedDoc: SemanticDocument = {
      documentId: documentRef("mixed-run-leaf-gap"),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities: {
        [entityRef("zone-core")]: { id: entityRef("zone-core"), profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Core" } } },
        [entityRef("alpha")]: { id: entityRef("alpha"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Alpha" } } },
        [entityRef("beta")]: { id: entityRef("beta"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Beta" } } },
        [entityRef("gateway")]: { id: entityRef("gateway"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Gateway" } } },
        [entityRef("audit")]: { id: entityRef("audit"), profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Audit" } } },
      },
      relations: {
        [relationRef("c.alpha")]: { id: relationRef("c.alpha"), profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: entityRef("zone-core") }, { role: "child", target: entityRef("alpha") }], attributes: {} },
        [relationRef("c.beta")]: { id: relationRef("c.beta"), profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: entityRef("zone-core") }, { role: "child", target: entityRef("beta") }], attributes: {} },
        [relationRef("l.ag")]: { id: relationRef("l.ag"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("audit") }, { role: "target", target: entityRef("gateway") }], attributes: { label: { kind: "text", value: "long audit gateway replication channel" } } },
        [relationRef("l.za")]: { id: relationRef("l.za"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("alpha") }, { role: "target", target: entityRef("audit") }], attributes: { label: { kind: "text", value: "audit" } } },
        [relationRef("l.zb")]: { id: relationRef("l.zb"), profile: "generic@2", type: "link", endpoints: [{ role: "source", target: entityRef("beta") }, { role: "target", target: entityRef("gateway") }], attributes: { label: { kind: "text", value: "gateway" } } },
      },
      ports: {},
      resources: {},
      extensions: [],
    };
    const mixedPres = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: {
        [occurrenceRef("e.zone-core")]: { form: "container" as const, anatomy: "v2" as const, text: { title: "Core" } },
        [occurrenceRef("e.alpha")]: { form: "card" as const, anatomy: "v2" as const, text: { title: "Alpha" } },
        [occurrenceRef("e.beta")]: { form: "card" as const, anatomy: "v2" as const, text: { title: "Beta" } },
        [occurrenceRef("e.gateway")]: { form: "card" as const, anatomy: "v2" as const, text: { title: "Gateway" } },
        [occurrenceRef("e.audit")]: { form: "card" as const, anatomy: "v2" as const, text: { title: "Audit" } },
      },
      legends: {},
      categoryTokens: [],
    };
    const mixedRes = layoutDocument(mixedDoc, {
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureText: measure,
      measureLines: pinnedMeasurer,
      presentation: mixedPres,
      hints: { zoneGapX: 32, zoneGapY: 48 },
      targetWidth: 1440,
    });
    expect(mixedRes.status).toBe("laid-out");
    if (mixedRes.status !== "laid-out") return;
    const rootPrefix = `${ROOT_LEVEL_KEY}|`;
    const rootChannels = (mixedRes.channels ?? []).filter((c) => c.id.startsWith(rootPrefix));
    expect(rootChannels.length).toBeGreaterThan(1);
    expect(rootChannels.every((c) => c.zone === false)).toBe(true);
    expect(rootChannels.some((c) => c.gap === 32 || c.gap === 48)).toBe(true);
    // Leaf-to-leaf gap in a mixed run responds to cardGapX/Y overrides (not frozen at 96).
    const cardGapRes = layoutDocument(mixedDoc, {
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureText: measure,
      measureLines: pinnedMeasurer,
      presentation: mixedPres,
      hints: { cardGapX: 56, cardGapY: 44, zoneGapX: 32, zoneGapY: 48 },
      targetWidth: 1440,
    });
    expect(cardGapRes.status).toBe("laid-out");
    if (cardGapRes.status !== "laid-out") return;
    const leafAfterCardHint = (cardGapRes.channels ?? []).filter((c) => c.id.startsWith(rootPrefix) && c.zone === false);
    expect(leafAfterCardHint.length).toBeGreaterThan(0);
    expect(leafAfterCardHint.some((c) => c.gap !== DEFAULT_ZONE_GUTTER)).toBe(true);
    const zoneAfterHint = (cardGapRes.channels ?? []).filter((c) => c.id.startsWith(rootPrefix) && c.zone === true);
    expect(zoneAfterHint).toEqual([]);
    expect(leafAfterCardHint.some((c) => c.gap === 56 || c.gap === 44)).toBe(true);
  });
});
