import { describe, expect, it } from "vitest";

import { rectsIntersect } from "../../src/geometry.js";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { clearSceneLabels, placeSceneLinkLabels } from "../../src/presentation/sceneLabelClearance.js";

describe("scene label clearance", () => {
  it("should choose the nearest exterior boundary of a negative-extent obstacle", () => {
    const label = { box: { x: 68, y: 30, width: 4, height: 18 } };
    const obstacle = { x: 100, y: 50, width: -40, height: -20 };
    // Horizontal exits are cheaper than either vertical exit. The raw edges
    // generate only inward horizontal candidates for this persisted rectangle.
    const cleared = clearSceneLabels([label], [], [obstacle], 2);
    expect(cleared[0]!.box).toEqual({ x: 54, y: 30, width: 4, height: 18 });
    expect(cleared).toEqual(clearSceneLabels([label], [], [{ x: 60, y: 30, width: 40, height: 20 }], 2));
    expect(rectsIntersect({ x: 52, y: 28, width: 8, height: 22 }, obstacle)).toBe(false);
  });

  it("should retain an unobstructed label and its leader", () => {
    const label = { box: { x: 10, y: 10, width: 20, height: 10 }, leader: [{ x: 0, y: 0 }, { x: 10, y: 10 }] };
    expect(clearSceneLabels([label], [], [], 2)).toEqual([label]);
    expect(clearSceneLabels([label], [], [], 2)[0]).toBe(label);
  });

  it("should preserve cost/y/x placement order and leader anchors in a dense scene", () => {
    const labels = Array.from({ length: 8 }, (_, id) => ({
      id, box: { x: 0, y: 0, width: 20, height: 10 },
      leader: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    }));
    const routes = [[{ x: -50, y: 0 }, { x: 50, y: 0 }], [{ x: 0, y: -50 }, { x: 0, y: 50 }]];
    const shapes = [{ x: 0, y: 0, width: 30, height: 20 }, { x: -30, y: -20, width: 10, height: 10 }];
    const cleared = clearSceneLabels(labels, routes, shapes, 2);
    // Pin the placements of the original sorted-frontier search, including ties.
    expect(cleared.map(({ box: { x, y } }) => [x, y])).toEqual([
      [2, -12], [-22, 2], [2, 22], [2, -24], [32, 2], [24, -12], [-22, 14], [2, 34],
    ]);
    for (const [index, label] of cleared.entries()) {
      expect(label).toMatchObject({ id: index, box: { width: 20, height: 10 } });
      expect(label.leader[0]).toBe(labels[index]!.leader[0]);
      const end = label.leader.at(-1)!;
      expect(end.x).toBe(Math.max(label.box.x, Math.min(0, label.box.x + label.box.width)));
      expect(end.y).toBe(Math.max(label.box.y, Math.min(0, label.box.y + label.box.height)));
      const padded = { x: label.box.x - 2, y: label.box.y - 2, width: 24, height: 14 };
      for (const obstacle of [...shapes, ...cleared.slice(0, index).map(other => other.box),
        { x: -50, y: 0, width: 100, height: 0 }, { x: 0, y: -50, width: 0, height: 100 }]) {
        expect(rectsIntersect(padded, obstacle)).toBe(false);
      }
    }
    expect(labels.every(label => label.box.x === 0 && label.box.y === 0)).toBe(true);
  });

  it("should keep a label clear of rounded-elbow arcs inside a 90-degree bend (DE-2)", () => {
    const route = [{ x: 300, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 0 }];
    const clearance = 6.777777777777778;
    // A label positioned at sharp-corner clearance inside the elbow would clear
    // both straight legs but fall inside the rounded corner (radius 12) chord.
    const insideElbow = { box: { x: 100 + clearance, y: 100 - clearance - 22, width: 70, height: 22 } };
    const cleared = clearSceneLabels([insideElbow], [route], [], clearance, 12);
    const box = cleared[0]!.box;
    // The quadratic Bézier midpoint is (103, 97); the cleared label must clear
    // both chord segments (112,100)-(103,97) and (103,97)-(100,88) by >= clearance.
    const chordPts = [{ x: 112, y: 100 }, { x: 103, y: 97 }, { x: 100, y: 88 }];
    const segDist = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const p2b = (p: { x: number; y: number }) =>
        Math.hypot(Math.max(box.x - p.x, 0, p.x - (box.x + box.width)), Math.max(box.y - p.y, 0, p.y - (box.y + box.height)));
      const p2s = (x: number, y: number) => {
        const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
      };
      return Math.min(
        p2b(a),
        p2b(b),
        ...[box.x, box.x + box.width].flatMap(x => [box.y, box.y + box.height].map(y => p2s(x, y))),
      );
    };
    expect(segDist(chordPts[0]!, chordPts[1]!)).toBeGreaterThanOrEqual(clearance - 1e-6);
    expect(segDist(chordPts[1]!, chordPts[2]!)).toBeGreaterThanOrEqual(clearance - 1e-6);
  });
});

const cards = [
  { x: 0, y: 0, width: 100, height: 100 },
  { x: 120, y: 0, width: 100, height: 100 },
];
const link = {
  occurrence: "link",
  points: [{ x: 100, y: 50 }, { x: 120, y: 50 }],
  strokeWidth: 3.5,
  cornerRadius: 16,
};
const label = { occurrence: link.occurrence, box: { x: 70, y: 40, width: 80, height: 20 } };

it("should keep a pill on its own connector when a crossing crowds the only straight run", () => {
  const crossing = { ...link, occurrence: "crossing", points: [{ x: 110, y: 20 }, { x: 110, y: 80 }] };
  const { labels: [pill], rerouted } = placeSceneLinkLabels([label], [link, crossing], cards, 4, 2);
  expect(pill).toBeDefined();
  const route = rerouted.get(link.occurrence)?.points ?? link.points;
  expect(route[0]).toEqual(link.points[0]);
  expect(route.at(-1)).toEqual(link.points.at(-1));
  const painted = parseConnectorPath(connectorPath(route, link.cornerRadius));
  const { x, y, width, height } = pill!.box;
  const cx = x + width / 2, cy = y + height / 2;
  expect(painted.slice(1).some((b, index) => {
    const a = painted[index]!;
    return (a.y === b.y && Math.abs(cy - a.y) < 1e-6 && cx >= Math.min(a.x, b.x) && cx <= Math.max(a.x, b.x))
      || (a.x === b.x && Math.abs(cx - a.x) < 1e-6 && cy >= Math.min(a.y, b.y) && cy <= Math.max(a.y, b.y));
  })).toBe(true);
});

it("should keep both cards clear when their gap is narrower than the pill", () => {
  const { labels: [pill] } = placeSceneLinkLabels([label], [link], cards, 4, 2);
  expect(pill).toBeDefined();
  expect(cards.filter(card => rectsIntersect(card, pill!.box))).toEqual([]);
});

it("should spread horizontal-exit parallel banks across a foreign crossing without dropping a pill", () => {
  const stacked = [
    { x: 0, y: 0, width: 300, height: 100 },
    { x: 0, y: 180, width: 300, height: 100 },
    { x: 0, y: 360, width: 300, height: 100 },
  ];
  const connectors = [
    {
      occurrence: "inner",
      pairKey: "a|c",
      points: [{ x: 0, y: 50 }, { x: -39, y: 50 }, { x: -39, y: 400 }, { x: 0, y: 400 }],
      strokeWidth: 3.5,
      cornerRadius: 16,
    },
    {
      occurrence: "outer",
      pairKey: "a|c",
      points: [{ x: 0, y: 424 }, { x: -63, y: 424 }, { x: -63, y: 26 }, { x: 0, y: 26 }],
      strokeWidth: 3.5,
      cornerRadius: 16,
    },
    {
      occurrence: "foreign",
      pairKey: "b|a",
      points: [{ x: 0, y: 230 }, { x: -15, y: 230 }, { x: -15, y: -30 }, { x: 320, y: -30 }, { x: 320, y: 50 }, { x: 300, y: 50 }],
      strokeWidth: 3.5,
      cornerRadius: 16,
    },
  ];
  const labels = [
    { occurrence: "inner", box: { x: -240, y: 210, width: 220, height: 36 } },
    { occurrence: "outer", box: { x: -160, y: 210, width: 150, height: 36 } },
    { occurrence: "foreign", box: { x: 80, y: -48, width: 140, height: 36 } },
  ];
  const { labels: placed } = placeSceneLinkLabels(labels, connectors, stacked, 4, 2, { routeSpacing: 24 });
  expect(placed.map(item => item.occurrence).sort()).toEqual(["foreign", "inner", "outer"]);
  for (const [index, pill] of placed.entries()) {
    expect(stacked.filter(card => rectsIntersect(card, pill.box))).toEqual([]);
    for (const other of placed.slice(index + 1)) expect(rectsIntersect(pill.box, other.box)).toBe(false);
  }
});
