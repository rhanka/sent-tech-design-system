import { describe, expect, it } from "vitest";
import type { RelationRef } from "@sentropic/diagram-core";

import { allocateTrays, discoverTrays, type TrayRoute } from "../../src/layout/trays.js";

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Point = { readonly x: number; readonly y: number };

const W = 200, H = 100, GX = 80, GY = 120;
const cell = (col: number, row: number): Box => ({ x: col * (W + GX), y: row * (H + GY), width: W, height: H });
const grid = (cols: number, rows: number): Box[] => {
  const boxes: Box[] = [];
  for (let row = 0; row < rows; row += 1) for (let col = 0; col < cols; col += 1) boxes.push(cell(col, row));
  return boxes;
};
const ref = (id: string) => id as unknown as RelationRef;
const route = (id: string, points: readonly Point[], fan?: TrayRoute["fan"]): TrayRoute => ({ id: ref(id), points, startStub: 20, endStub: 20, ...(fan === undefined ? {} : { fan }) });
/** A route out of the south side of `from`, along the row gap under it at `y`, into the north side of `to`. */
const under = (id: string, from: Box, to: Box, y: number, fromX = from.x + from.width / 2, toX = to.x + to.width / 2, fan?: TrayRoute["fan"]): TrayRoute =>
  route(id, [{ x: fromX, y: from.y + from.height }, { x: fromX, y }, { x: toX, y }, { x: toX, y: to.y }], fan);

/** Proper crossings of two orthogonal polylines. */
const crossings = (left: readonly Point[], right: readonly Point[]): number => {
  let count = 0;
  for (let i = 1; i < left.length; i += 1) for (let j = 1; j < right.length; j += 1) {
    const a = left[i - 1]!, b = left[i]!, c = right[j - 1]!, d = right[j]!;
    const aHorizontal = a.y === b.y, cHorizontal = c.y === d.y;
    if (aHorizontal === cHorizontal) continue;
    const [h0, h1, v0, v1] = aHorizontal ? [a, b, c, d] : [c, d, a, b];
    if (v0.x > Math.min(h0.x, h1.x) && v0.x < Math.max(h0.x, h1.x) && h0.y > Math.min(v0.y, v1.y) && h0.y < Math.max(v0.y, v1.y)) count += 1;
  }
  return count;
};

describe("discoverTrays", () => {
  it("finds one tray per gap between two rows and two columns, a clearance inside the gap", () => {
    const trays = discoverTrays({ obstacles: grid(3, 2), clearance: 15 });
    expect(trays.map((tray) => tray.id)).toEqual(["root:h0", "root:v0", "root:v1"]);
    const rows = trays[0]!;
    expect(rows.horizontal).toBe(true);
    expect([rows.gapLo, rows.gapHi]).toEqual([H, H + GY]);
    expect(rows.bands).toEqual([[H + 15, H + GY - 15]]);
    expect(trays[1]!.bands).toEqual([[W + 15, W + GX - 15]]);
  });

  it("adds the four outer trays inside the bounds, their own clearance from its edge", () => {
    const bounds = { x: -60, y: -90, width: 3 * W + 2 * GX + 120, height: 2 * H + GY + 180 };
    const trays = discoverTrays({ obstacles: grid(3, 2), clearance: 15, bounds, boundsClearance: 8 });
    expect(trays.map((tray) => tray.id)).toEqual(["root:h-1", "root:h0", "root:h1", "root:v-1", "root:v0", "root:v1", "root:v2"]);
    expect(trays[0]!.bands).toEqual([[-82, -15]]);
    expect(trays[2]!.bands).toEqual([[2 * H + GY + 15, 2 * H + GY + 82]]);
    expect(trays[3]!.bands).toEqual([[-52, -15]]);
  });

  it("leaves out the room of a gap too narrow for a track, and keeps what a frame takes as a cut of its own stretch", () => {
    const wall = { x: W + 30, y: 0, width: 0, height: H };
    const tab = { x: 0, y: H + 40, width: 120, height: 30 };
    const trays = discoverTrays({ obstacles: grid(2, 2), clearance: 15, closed: { vertical: [wall] }, closedClearance: 8, solid: [tab], solidClearance: 8 });
    const column = trays.find((tray) => tray.id === "root:v0")!;
    expect(column.bands).toEqual([[W + 15, W + GX - 15]]);
    expect(column.cuts).toEqual([{ from: 0, to: H, lo: W + 22, hi: W + 38 }]);
    const row = trays.find((tray) => tray.id === "root:h0")!;
    expect(row.cuts).toEqual([{ from: -8, to: 128, lo: H + 32, hi: H + 78 }]);
    expect(discoverTrays({ obstacles: [cell(0, 0), { ...cell(1, 0), x: W + 20 }], clearance: 15 })[0]!.bands).toEqual([]);
  });
});

describe("allocateTrays", () => {
  const boxes = grid(4, 2);
  const trays = discoverTrays({ obstacles: boxes, clearance: 15 });
  const band = trays[0]!.bands[0]!;

  it("gives two relations that travel together a track each, as far apart as the tray lets them up to twice the spacing", () => {
    const { gates, free, demands } = allocateTrays({
      trays, spacing: 24,
      routes: [under("a", cell(0, 0), cell(2, 1), 160), under("b", cell(1, 0), cell(3, 1), 160)],
    });
    expect(free).toEqual([]);
    expect(demands).toEqual([]);
    const a = gates.get(ref("a"))!, b = gates.get(ref("b"))!;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ horizontal: true, tray: "root:h0" });
    expect(Math.abs(a[0]!.track - b[0]!.track)).toBeCloseTo(48, 6);
    // Centred on the room of the tray.
    expect((a[0]!.track + b[0]!.track) / 2).toBeCloseTo((band[0] + band[1]) / 2, 6);
  });

  it("orders the tracks so that relations cross only when their ends force them to", () => {
    // Both travel to the right, one column apart: the one that leaves first arrives first, under the other.
    const routes = [under("first", cell(0, 0), cell(2, 1), 160), under("second", cell(1, 0), cell(3, 1), 160)];
    const { gates } = allocateTrays({ trays, spacing: 24, routes });
    const first = gates.get(ref("first"))![0]!.track, second = gates.get(ref("second"))![0]!.track;
    expect(first).toBeGreaterThan(second);
    const drawn = routes.map((entry) => {
      const track = gates.get(entry.id)![0]!.track;
      return [entry.points[0]!, { x: entry.points[0]!.x, y: track }, { x: entry.points[3]!.x, y: track }, entry.points[3]!];
    });
    expect(crossings(drawn[0]!, drawn[1]!)).toBe(0);
    // The other way up they would cross twice.
    expect(crossings(
      [drawn[0]![0]!, { x: drawn[0]![0]!.x, y: second }, { x: drawn[0]![3]!.x, y: second }, drawn[0]![3]!],
      [drawn[1]![0]!, { x: drawn[1]![0]!.x, y: first }, { x: drawn[1]![3]!.x, y: first }, drawn[1]![3]!],
    )).toBe(2);
  });

  it("lets two relations whose stretches never meet reuse one track", () => {
    const { gates } = allocateTrays({
      trays, spacing: 24,
      routes: [
        under("left", cell(0, 0), cell(1, 1), 160, cell(0, 0).x + 40, cell(1, 1).x + 40),
        under("right", cell(2, 0), cell(3, 1), 190, cell(2, 0).x + 160, cell(3, 1).x + 160),
      ],
    });
    expect(gates.get(ref("left"))![0]!.track).toBeCloseTo(gates.get(ref("right"))![0]!.track, 6);
    expect(gates.get(ref("left"))![0]!.track).toBeCloseTo((band[0] + band[1]) / 2, 6);
  });

  it("puts the members of one fan on one trunk, and a relation outside the fan on a track of its own", () => {
    const hub = cell(1, 0);
    const fan = { key: "composition|hub", end: "source" as const };
    const hubX = hub.x + hub.width / 2;
    const { gates } = allocateTrays({
      trays, spacing: 24,
      routes: [
        under("m1", hub, cell(0, 1), 160, hubX, undefined, fan),
        under("m2", hub, cell(2, 1), 160, hubX, undefined, fan),
        under("m3", hub, cell(3, 1), 160, hubX, undefined, fan),
        under("other", cell(0, 0), cell(3, 1), 170, undefined, cell(3, 1).x + 40),
      ],
    });
    const trunk = gates.get(ref("m1"))![0]!.track;
    expect(gates.get(ref("m2"))![0]!.track).toBeCloseTo(trunk, 6);
    expect(gates.get(ref("m3"))![0]!.track).toBeCloseTo(trunk, 6);
    expect(Math.abs(gates.get(ref("other"))![0]!.track - trunk)).toBeGreaterThanOrEqual(24 - 1e-6);
  });

  it("tightens a stretch that holds more relations than the gap has room for, never puts two on one line, and says what gap it needs", () => {
    // 90 units of room, 80 once every relation keeps its straight run of 20 at both ends; six
    // relations all the way across: five steps of 24 need 120.
    const routes = [0, 1, 2, 3, 4, 5].map((index) => under(`r${String(index)}`, cell(0, 0), cell(3, 1), 160, 20 + index * 30, cell(3, 1).x + 20 + index * 30));
    const { gates, demands } = allocateTrays({ trays, spacing: 24, routes });
    const tracks = routes.map((entry) => gates.get(entry.id)![0]!.track).sort((left, right) => left - right);
    for (let index = 1; index < tracks.length; index += 1) expect(tracks[index]! - tracks[index - 1]!).toBeCloseTo(16, 4);
    expect(tracks[0]).toBeGreaterThanOrEqual(H + 20 - 1e-6);
    expect(tracks[5]).toBeLessThanOrEqual(H + GY - 20 + 1e-6);
    expect(demands).toHaveLength(1);
    expect(demands[0]).toMatchObject({ tray: "root:h0", horizontal: true, gap: GY, tracks: 6 });
    expect(demands[0]!.pitch).toBeCloseTo(16, 4);
    // Five steps, each 8 short of the spacing.
    expect(demands[0]!.required).toBeCloseTo(GY + 5 * 8, 4);
  });

  it("keeps a track clear of a tab on its own stretch only", () => {
    const tab = { x: cell(1, 1).x, y: H + GY - 50, width: 150, height: 36 };
    const cut = discoverTrays({ obstacles: boxes, clearance: 15, solid: [tab], solidClearance: 8 });
    const { gates } = allocateTrays({
      trays: cut, spacing: 24,
      routes: [
        // Passes over the tab: it has to stay above it.
        under("over", cell(0, 0), cell(2, 1), 200),
        // Ends before the tab: the whole gap is its room.
        under("short", cell(3, 0), cell(3, 1), 200, cell(3, 0).x + 30, cell(3, 1).x + 170),
      ],
    });
    expect(gates.get(ref("over"))![0]!.track).toBeLessThanOrEqual(tab.y - 8 + 1e-6);
    expect(gates.get(ref("short"))![0]!.track).toBeCloseTo((band[0] + band[1]) / 2, 6);
  });

  it("treats a jog inside one tray as one run, and keeps the line of a run that lies in no tray", () => {
    const from = cell(0, 0), to = cell(2, 1);
    const fromX = from.x + 100, toX = to.x + 100;
    const jog = route("jog", [{ x: fromX, y: H }, { x: fromX, y: 150 }, { x: 400, y: 150 }, { x: 400, y: 180 }, { x: toX, y: 180 }, { x: toX, y: to.y }]);
    // A sheet with a hole in its second row: the run at y = 270 crosses the empty cell, in no tray.
    const sparse = [cell(0, 0), cell(1, 0), cell(2, 0), cell(0, 1), cell(2, 1), cell(0, 2), cell(1, 2), cell(2, 2)];
    const hole = route("hole", [
      { x: 100, y: H }, { x: 100, y: 160 }, { x: W + 40, y: 160 }, { x: W + 40, y: 270 }, { x: 2 * W + GX + 40, y: 270 },
      { x: 2 * W + GX + 40, y: 2 * H + GY + 60 }, { x: 2 * (W + GX) + 100, y: 2 * H + GY + 60 }, { x: 2 * (W + GX) + 100, y: 2 * (H + GY) },
    ]);
    const allocation = allocateTrays({ trays, spacing: 24, routes: [jog] });
    expect(allocation.free).toEqual([]);
    expect(allocation.gates.get(ref("jog"))).toHaveLength(1);
    const holed = allocateTrays({ trays: discoverTrays({ obstacles: sparse, clearance: 15 }), spacing: 24, routes: [hole] });
    const list = holed.gates.get(ref("hole"))!;
    expect(list.map((gate) => gate.tray)).toEqual(["root:h0", "root:v0", undefined, "root:v1", "root:h1"]);
    expect(list[2]).toEqual({ horizontal: true, track: 270 });
  });

  it("does not depend on the order of its routes", () => {
    const routes = [
      under("a", cell(0, 0), cell(2, 1), 160), under("b", cell(1, 0), cell(3, 1), 160), under("c", cell(3, 0), cell(0, 1), 160),
      under("d", cell(2, 0), cell(1, 1), 160, cell(2, 0).x + 40, cell(1, 1).x + 40),
    ];
    const forward = allocateTrays({ trays, spacing: 24, routes });
    const backward = allocateTrays({ trays, spacing: 24, routes: [...routes].reverse() });
    for (const entry of routes) expect(backward.gates.get(entry.id)).toEqual(forward.gates.get(entry.id));
  });
});
