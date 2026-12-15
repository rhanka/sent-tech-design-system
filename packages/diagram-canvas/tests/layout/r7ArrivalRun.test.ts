/**
 * H-5 in the router (R26-07 to R26-10): every headed r7 link keeps three head
 * lengths of straight run before the target border, on the layout route and on
 * the scene route after label placement, so the head is never clamped short.
 *
 * The three scenes are the ones of `test-support/arrivalScene.ts`: (a) two full
 * cards side by side in one zone with one labelled link — the shape of
 * `a-01-architecture`; (b) twelve cards in three zones with four labelled links
 * across zones — the shape of `arch-12-cards-3-zones`; (c) two links between the
 * same two cards, which the pair lane of R26-09 has to leave room for.
 */
import { describe, expect, it } from "vitest";

import { extractEdgeArrivalSegment, r7ArrivalRun } from "../../src/layout/connectorHead.js";
import { resolveConnectorHeadCssSpec } from "../../src/layout/connectorHead.js";
import {
  layoutScene,
  resolveScene,
  type SceneLayoutInput,
  type SceneModel,
} from "../../src/presentation/diagramSceneModel.js";
import type { Vec2 } from "../../src/transform.js";
import { arrivalScene, type ArrivalShape } from "../../test-support/arrivalScene.js";

const SHAPES: readonly ArrivalShape[] = ["side-by-side", "three-zones", "parallel-pair"];

// OPEN O-1 (RD-26-amend-1 §7): no arrival room, the head is clamped. Recorded, not a target.
// Owner r3 (09/12, option D): the side-by-side link and the first
// parallel-pair link now straighten under the light-spacing budget (their
// gap widens 96 -> 125.5), so they leave this list and hold a full 14.8
// head; the three-zones link below stays clamped. The arrival-run logic
// itself is unchanged.
const OPEN_O1: Readonly<Record<string, readonly string[]>> = {
  "three-zones": ["occurrence:r.lnk-02"],
};

/** Straight run kept before the target border of one route. */
function arrivalRunOf(points: readonly Vec2[]): number {
  const arrival = extractEdgeArrivalSegment("route", points, 16);
  return arrival === undefined ? 0 : arrival.lastRunLen - arrival.rEnd;
}

/** The arrival run of one route of a scene, by occurrence. */
function runValue(routes: Map<string, readonly Vec2[]>, occurrence: string): number {
  const points = routes.get(occurrence);
  if (points === undefined) throw new Error(`no route ${occurrence}`);
  return arrivalRunOf(points);
}

function laid(shape: ArrivalShape): { input: SceneLayoutInput; scene: SceneModel; routes: Map<string, readonly Vec2[]> } {
  const { input } = arrivalScene(shape);
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(`${shape} refused: ${JSON.stringify(result.refusals)}`);
  const routes = new Map<string, readonly Vec2[]>();
  for (const id of Object.keys(result.view.relationOccurrences)) {
    const occurrence = result.view.relationOccurrences[id as never]!;
    if (occurrence.waypoints !== undefined) routes.set(id, occurrence.waypoints as readonly Vec2[]);
  }
  return { input, scene: resolveScene(result, input), routes };
}

describe("the H-5 arrival run in the router (R26-07 to R26-10)", () => {
  it("keeps three head lengths of straight run on every headed layout route (T-06)", () => {
    // R26-20 reserves the run only where its corridor is free: every link of
    // the three scenes keeps it, except the links of OPEN_O1, whose corridor
    // meets a card and whose route keeps the run it had before the
    // reservation.
    for (const shape of SHAPES) {
      const { routes } = laid(shape);
      expect(routes.size, shape).toBeGreaterThan(0);
      for (const [id, points] of routes) {
        const run = arrivalRunOf(points);
        if (OPEN_O1[shape]?.includes(id)) {
          // OPEN O-1 (RD-26-amend-1 §7): no arrival room, the head is clamped. Recorded, not a target.
          expect(run, `${shape} ${id} arrival run`).toBeCloseTo(7.5, 1);
        } else {
          expect(run, `${shape} ${id} arrival run`).toBeGreaterThanOrEqual(3 * 14.8);
        }
      }
    }
  });

  it("keeps that run after label placement, with a 14.8 head on every link (T-06)", () => {
    for (const shape of SHAPES) {
      const { scene } = laid(shape);
      const headed = scene.edges.filter((edge) => edge.head !== undefined);
      expect(headed.length, shape).toBeGreaterThan(0);
      for (const edge of headed) {
        if (OPEN_O1[shape]?.includes(edge.occurrence)) {
          // OPEN O-1 (RD-26-amend-1 §7): no arrival room, the head is clamped. Recorded, not a target.
          expect(edge.head!.lengthWorld, `${shape} ${edge.occurrence}`).toBeCloseTo(6.5, 1);
        } else {
          expect(arrivalRunOf(edge.points), `${shape} ${edge.occurrence}`).toBeGreaterThanOrEqual(3 * edge.head!.lengthWorld - 1e-6);
          expect(edge.head!.lengthWorld, `${shape} ${edge.occurrence}`).toBeCloseTo(14.8, 3);
        }
      }
    }
  });

  it("refuses a pair lane that leaves less than the arrival run (R26-09)", () => {
    // The second link of the pair keeps its run: the lane that would have left
    // it 7.5 units was refused and the existing retry took over.
    const routes = laid("parallel-pair").routes;
    expect(runValue(routes, "occurrence:r.lnk-02")).toBeGreaterThanOrEqual(3 * 14.8);
  });

  it("reserves the arrival run of the head spec the link carries (R26-07)", () => {
    // The default head asks 61.4 and the emphasised one 68: what the router
    // reserved is exactly that run, in the units of `r7ArrivalRun`.
    expect(r7ArrivalRun(resolveConnectorHeadCssSpec({ emphasis: "default" }).lengthCss)).toBeCloseTo(61.4, 3);
    expect(r7ArrivalRun(resolveConnectorHeadCssSpec({ emphasis: "emphasis" }).lengthCss)).toBeCloseTo(68, 3);
  });

  it("routes no obstructed link and no escaping link on the three scenes (T-06)", () => {
    for (const shape of SHAPES) {
      const { input } = arrivalScene(shape);
      const result = layoutScene(input);
      if (result.status !== "laid-out") throw new Error(`${shape} refused`);
      const codes = result.warnings.map((warning) => warning.code);
      expect(codes, shape).not.toContain("route-obstructed");
      expect(codes, shape).not.toContain("route-escaped");
    }
  });

  it("puts the label of the single-link scene on a run of its route (T-06)", () => {
    const { input, routes } = laid("side-by-side");
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error("refused");
    const box = result.labelBoxes?.["occurrence:r.lnk-01"];
    expect(box).toBeDefined();
    const points = routes.get("occurrence:r.lnk-01")!;
    const centre = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
    const onRun = points.slice(1).some((point, index) => {
      const previous = points[index]!;
      const horizontal = Math.abs(previous.y - point.y) < 1e-6;
      const alongX = Math.min(previous.x, point.x) - 1e-6 <= centre.x && centre.x <= Math.max(previous.x, point.x) + 1e-6;
      const alongY = Math.min(previous.y, point.y) - 1e-6 <= centre.y && centre.y <= Math.max(previous.y, point.y) + 1e-6;
      if (horizontal) return Math.abs(centre.y - previous.y) < 1e-6 && alongX;
      return Math.abs(centre.x - previous.x) < 1e-6 && alongY;
    });
    expect(onRun).toBe(true);
  });

  it("reserves south U-lane headroom in a composed zone when a fallback lane would clamp the head", () => {
    const base = arrivalScene("side-by-side").input;
    // Composed stage-columns grid disables straight-gap widening, forcing the
    // labelled side-by-side link onto a south U-lane inside its zone.
    const composed = {
      ...base,
      hints: {
        vocabulary: "ds-layout-hints@2",
        mode: "stage-columns",
        grids: {
          root: {
            stage_columns: ["c0"],
            transverse_bands: [{ id: "b0", items: ["entity:zone-work"] }],
            cells: { "entity:zone-work": { column: "c0" } },
          },
        },
        legend: "none",
      } as never,
    };
    const result = layoutScene(composed);
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    const points = result.view.relationOccurrences["occurrence:r.lnk-01" as never]?.waypoints as readonly Vec2[] | undefined;
    expect(points).toBeDefined();
    expect(arrivalRunOf(points!)).toBeGreaterThanOrEqual(3 * 14.8 - 1e-6);
    const scene = resolveScene(result, composed);
    const edge = scene.edges.find((candidate) => candidate.occurrence === "occurrence:r.lnk-01");
    expect(edge?.head?.lengthWorld).toBeCloseTo(14.8, 3);
  });
});
