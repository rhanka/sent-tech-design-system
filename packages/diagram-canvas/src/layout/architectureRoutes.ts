import { manhattanDistance, segmentDistance } from "../geometry.js";
import type { EntityRef, PortSide, RelationRef } from "@sentropic/diagram-core";
import type { Rect, Vec2 } from "../transform.js";
import { simplifyElbowPoints, DEFAULT_EDGE_CORNER_RADIUS } from "../presentation/connectorPath.js";
import { CONNECTOR_HEAD_SPECS } from "./connectorHead.js";
import { SIDE_NORMAL, type Dock, type EdgeDocks } from "./dock.js";
import { horizontalRun, LABEL_RUN } from "./architectureGrid.js";
import type { LineLayout } from "./measure.js";
import { LexHeap, type RouteRequest } from "./route.js";

const EPS = 1e-5;

/** Leave two head lengths of straight shaft behind the triangle (H-5). */
export function arrivalRun(stroke: number, radius = DEFAULT_EDGE_CORNER_RADIUS): number {
  const head = CONNECTOR_HEAD_SPECS.default;
  return Math.ceil(3 * stroke * head.lengthCss / head.strokeCss + radius);
}

interface GridRouting {
  readonly labels: ReadonlyMap<RelationRef, readonly LineLayout[]>;
  readonly bounds: Rect;
}

interface Terminal {
  readonly dock: Dock;
  readonly stub: Vec2;
  readonly cost: number;
}
interface Track {
  readonly horizontal: boolean;
  readonly coordinate: number;
  readonly lo: number;
  readonly hi: number;
}
interface Reservation {
  readonly tracks: Track[];
  readonly corners: Vec2[];
  readonly ports: Vec2[];
  readonly labels: Rect[];
}

function outside(p: Vec2, r: Rect): boolean {
  return p.x < r.x - EPS || p.x > r.x + r.width + EPS || p.y < r.y - EPS || p.y > r.y + r.height + EPS;
}

function track(a: Vec2, b: Vec2): Track {
  const horizontal = a.y === b.y;
  const low = horizontal ? a.x : a.y, high = horizontal ? b.x : b.y;
  return { horizontal, coordinate: horizontal ? a.y : a.x, lo: Math.min(low, high), hi: Math.max(low, high) };
}

export interface PortraitCorridorSpec {
  /** Outer stacked-zone bounds (world x). No segment leaves [minX + gap, maxX - gap]. */
  readonly minX: number;
  readonly maxX: number;
  /** Inner x bounds for inter-zone vertical rails (keeps rails off side walls). */
  readonly innerMinX: number;
  readonly innerMaxX: number;
  /** Vertical aisle track coordinates inside the stacked zones. */
  readonly aisleXs: readonly number[];
  /** Horizontal corridor track coordinates in gaps between stacked zones. */
  readonly corridorYs: readonly number[];
  /** Relations whose endpoints live in different top-level stacked zones. */
  readonly interZone: ReadonlySet<RelationRef>;
  /** Top-level stacked zone frames: treated as passable walls so links can cross
   *  an intervening zone via the interior aisle instead of the outer margins. */
  readonly zones: ReadonlySet<EntityRef>;
}

/**
 * Choose both faces and the path together. A single preassigned face can
 * force a tour of a whole zone just to enter a neighbour below its title.
 * Each search starts at all legal departure stubs and finishes at any
 * full-length arrival stub. Geometry is independent of pill placement.
 */
function connect(
  from: EntityRef, to: EntityRef, rects: ReadonlyMap<EntityRef, Rect>,
  barriers: readonly Rect[], request: RouteRequest, used: Reservation, pitch: number, gap: number, bank: number, portPitch: number,
  portrait?: PortraitCorridorSpec, wallRunGap = gap, isZone?: (id: EntityRef) => boolean, grid?: GridRouting,
) {
  const isInterZone = portrait !== undefined && portrait.interZone.has(request.id);
  const xs = new Set<number>(), ys = new Set<number>();
  const blocks: [Rect, boolean][] = barriers.map(r => [r, false]), walls: Rect[] = [];
  for (const [id, rect] of rects) {
    if (request.passable.has(id) || portrait?.zones.has(id)) walls.push(rect);
    else blocks.push([rect, isZone?.(id) ?? false]);
  }
  const addGrid = (r: Rect, pad: number) => {
    xs.add(r.x - pad).add(r.x + r.width + pad);
    ys.add(r.y - pad).add(r.y + r.height + pad);
  };
  for (const [r, z] of blocks) addGrid(r, z ? wallRunGap : gap);
  for (const r of walls) addGrid(r, wallRunGap);
  if (portrait !== undefined) {
    for (const ax of portrait.aisleXs) {
      xs.add(ax).add(ax - pitch).add(ax + pitch);
    }
    for (const cy of portrait.corridorYs) {
      ys.add(cy).add(cy - pitch).add(cy + pitch);
    }
  }
  for (const t of used.tracks) {
    (t.horizontal ? ys : xs).add(t.coordinate - pitch).add(t.coordinate + pitch);
  }

  // A solid box blocks either direction. A containing zone blocks only
  // parallel travel near its wall, so a link can still leave it normally.
  type Interval = { lo: number; hi: number; owner?: Rect };
  const rows = new Map<number, Interval[]>(), columns = new Map<number, Interval[]>();
  function obstacles(horizontal: boolean, coord: number) {
    const cache = horizontal ? rows : columns;
    const hit = cache.get(coord);
    if (hit) return hit;
    const spans: Interval[] = [];
    const add = (r: Rect, wall: boolean, z = wall) => {
      const low = horizontal ? r.y : r.x;
      const high = low + (horizontal ? r.height : r.width);
      const pad = z ? wallRunGap : gap;
      if (coord <= low - pad + EPS || coord >= high + pad - EPS) return;
      if (wall && coord >= low + gap - EPS && coord <= high - gap + EPS) return;
      const start = horizontal ? r.x : r.y;
      spans.push({ lo: start - pad, hi: start + (horizontal ? r.width : r.height) + pad, owner: r });
    };
    for (const [rect, z] of blocks) add(rect, false, z);
    for (const rect of walls) add(rect, true);
    for (const label of used.labels) add(label, false);
    for (const t of used.tracks) {
      if (horizontal === t.horizontal && Math.abs(coord - t.coordinate) < pitch - EPS) spans.push(t);
    }
    cache.set(coord, spans);
    return spans;
  }
  function clear(a: Vec2, b: Vec2, endpoint?: Rect, opposite?: Rect) {
    if (request.within && outside(b, request.within)) return false;
    if (portrait !== undefined) {
      const loX = portrait.minX + gap - EPS;
      const hiX = portrait.maxX - gap + EPS;
      if (a.x < loX || a.x > hiX || b.x < loX || b.x > hiX) return false;
    }
    const t = track(a, b);
    if (isInterZone && !t.horizontal && endpoint === undefined && opposite === undefined) {
      if (t.coordinate < portrait.innerMinX - EPS || t.coordinate > portrait.innerMaxX + EPS) return false;
    }
    for (const span of obstacles(t.horizontal, t.coordinate)) {
      if (span.owner && (span.owner === endpoint || span.owner === opposite)) continue;
      if (span.lo < t.hi - EPS && span.hi > t.lo + EPS) return false;
    }
    return true;
  }

  function terminals(entity: EntityRef, run: number, sign: number) {
    const r = rects.get(entity)!;
    const result: Terminal[] = [];
    const sideOrder: readonly PortSide[] = isInterZone
      ? ["south", "north", "east", "west"]
      : ["east", "south", "west", "north"];
    for (const side of sideOrder) {
      const exit = SIDE_NORMAL[side];
      const span = exit.x ? r.height : r.width;
      // Prefer the centre even when the facing edge is slightly offset.
      // Additional slots are symmetric about that centre, one pitch apart.
      const offset = grid ? span / 4 : Math.min(span / 2 - gap, Math.ceil(span / (4 * pitch)) * pitch);
      const slots = from === to ? [sign * pitch / 2, sign * 1.5 * pitch]
        : grid ? [bank * offset, 0, -offset, offset, -2 * offset + 2 * pitch, 2 * offset - 2 * pitch]
        : [0, -1, 1, -2, 2, -3, 3].map(delta => bank * offset + portPitch * delta);
      if (grid && from !== to) {
        const other = rects.get(entity === from ? to : from)!;
        // Offset rows and framed children can still share an axis.
        const delta = exit.x ? other.y - r.y : other.x - r.x;
        if (delta !== 0 && Math.abs(delta) < span) slots.push(delta / 2);
      }
      const facePenalty = isInterZone && (side === "west" || side === "east") ? 2000 : 0;
      for (const shift of grid ? new Set(slots) : slots) {
        if (Math.abs(shift) + gap > span / 2) continue;
        const point = {
          x: r.x + (exit.x + 1) * r.width / 2 + (exit.y ? shift : 0),
          y: r.y + (exit.y + 1) * r.height / 2 + (exit.x ? shift : 0),
        };
        if (used.ports.some(p => segmentDistance(p, point) < pitch - EPS)) continue;
        const stub = { x: point.x + exit.x * run, y: point.y + exit.y * run };
        if (!clear(point, stub, r)) continue;
        xs.add(stub.x);
        ys.add(stub.y);
        // Prefer moving the departure when the two ends compete for a
        // centre. Keep the symmetric pair slots as the preferred anchors.
        const offsetCost = grid ? 1 : sign > 0 ? 6 : 3;
        result.push({ dock: { entity, point, exit, side, order: result.length, anchor: 0.5 + shift / span },
          stub, cost: run + Math.abs(shift - bank * offset) * offsetCost + facePenalty });
        if (!grid && shift === bank * offset && !used.ports.length) break;
      }
    }
    return result;
  }
  const starts = terminals(from, gap, -1);
  // In a tight gap the two stubs can overlap. Facing ports can share
  // that space on a straight route with a full arrival. An uncontained
  // link to a frame can represent folded children and keeps its own stubs.
  const arrival = request.endStubLength ?? gap;
  const dest = rects.get(to)!;
  const canShareStubs = request.within || (!isZone?.(from) && !isZone?.(to));
  let facing: Terminal[] | undefined;
  for (const { dock: source } of canShareStubs ? starts : []) {
    const { exit, point } = source;
    const distance = exit.x
      ? (dest.x + (exit.x < 0 ? dest.width : 0) - point.x) * exit.x
      : (dest.y + (exit.y < 0 ? dest.height : 0) - point.y) * exit.y;
    if (distance < arrival || distance >= arrival + gap) continue;
    facing ??= terminals(to, gap, 1);
    const target = facing.find(({ dock }) =>
      dock.exit.x === -exit.x && dock.exit.y === -exit.y &&
      (exit.x ? dock.point.y === point.y : dock.point.x === point.x))?.dock;
    if (target && clear(point, target.point, rects.get(from), dest)) {
      return { points: [point, target.point], docks: { source, target } };
    }
  }
  const ends = terminals(to, arrival, 1);
  if (!starts.length || !ends.length) return;
  if (grid && from !== to) {
    const sourceBox = rects.get(from)!;
    const labels = grid.labels.get(request.id) ?? [];
    const across = horizontalRun(labels);
    const row = sourceBox.y === dest.y;
    const down = Math.sign(dest.y - sourceBox.y);
    // Prefer an uninterrupted run between facing docks. Both sides use
    // the same offset, including the two banks of an opposite pair.
    for (const { dock: source } of starts) {
      const a = source.point, n = source.exit;
      for (const { dock: target } of ends) {
        const b = target.point;
        if (target.exit.x !== -n.x || target.exit.y !== -n.y) continue;
        const distance = (b.x - a.x) * n.x + (b.y - a.y) * n.y;
        if (distance < arrival || (n.x ? a.y !== b.y || distance < across : a.x !== b.x)) continue;
        if (clear(a, b, sourceBox, dest)) return { points: [a, b], docks: { source, target } };
      }
    }
    // Two bends suffice to pass an intervening card, carry an over-wide
    // label beside a row, or cross the channel between staggered faces.
    const side = sourceBox.y - grid.bounds.y <= grid.bounds.y + grid.bounds.height - sourceBox.y - sourceBox.height ? -1 : 1;
    const lanePitch = pitch + (labels[0]?.height ?? 0);
    const start = row ? sourceBox.y + (side > 0 ? sourceBox.height : 0) : 0;
    const middle = (sourceBox.y + dest.y + (down > 0 ? sourceBox.height : dest.height)) / 2;
    const channels = row
      ? [0, 1, 2, 3].map(i => start + side * (arrival + pitch + i * lanePitch))
      : [middle, middle + down * pitch * 2, middle - down * pitch * 2];
    if (row) channels.push(start - side * (sourceBox.height + arrival + pitch));
    for (const y of channels) {
      let best, score = Infinity;
      for (const { dock: source } of starts) {
        const a = source.point, u = { x: a.x, y };
        if ((y - a.y) * source.exit.y < gap || !clear(a, u, sourceBox)) continue;
        for (const { dock: target } of ends) {
          const b = target.point, v = { x: b.x, y };
          if ((y - b.y) * target.exit.y < arrival || !clear(v, b, dest)) continue;
          if (Math.abs(a.x - b.x) < Math.max(40, across === Infinity ? 0 : across + 2 * DEFAULT_EDGE_CORNER_RADIUS) || !clear(u, v)) continue;
          const turns = [track(a, u), track(u, v), track(v, b)];
          let cost = Math.abs(source.anchor - 0.5) + Math.abs(target.anchor - 0.5);
          for (const leg of turns) for (const t of used.tracks) {
            if (leg.horizontal !== t.horizontal && t.lo <= leg.coordinate && leg.coordinate <= t.hi &&
                leg.lo <= t.coordinate && t.coordinate <= leg.hi) cost += 2;
          }
          if (cost < score) {
            score = cost;
            best = { points: [a, u, v, b], docks: { source, target } };
          }
        }
      }
      if (best) return best;
    }
  }
  const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
  const cols = X.length, cells = cols * Y.length;
  // Bound the working set. A larger graph stays with the general router.
  if (cells > 160_000) return;
  const cell = (p: Vec2) => X.indexOf(p.x) + cols * Y.indexOf(p.y);
  const point = (i: number) => ({ x: X[i % cols]!, y: Y[Math.floor(i / cols)]! });
  const state = (t: Terminal) => cell(t.stub) + (t.dock.exit.x ? 0 : cells);
  const heap = new LexHeap();
  const costs = new Float64Array(2 * cells).fill(Infinity);
  const previous = new Int32Array(2 * cells);
  const straight = grid ? new Float64Array(2 * cells) : undefined;
  const done = new Uint8Array(2 * cells);
  const goals = new Map(ends.map(t => [cell(t.stub), t]));
  let best = Infinity, last = -1, target: Terminal | undefined;
  function visit(i: number, cost: number, parent: number) {
    if (cost >= costs[i]!) return;
    const p = point(i % cells);
    const estimate = cost + Math.max(0, dest.x - p.x, p.x - dest.x - dest.width)
      + Math.max(0, dest.y - p.y, p.y - dest.y - dest.height);
    if (estimate >= best) return;
    if (straight) straight[i] = parent < 0 ? Infinity : manhattanDistance(p, point(parent % cells)) +
      ((i < cells) === (parent < cells) ? straight[parent]! : 0);
    previous[i] = parent;
    costs[i] = cost;
    heap.push(estimate, cost, i);
  }
  starts.forEach((t, index) => visit(state(t), t.cost, -index - 1));
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    const c = i % cells, p = point(c), cost = costs[i]!;
    if (cost >= best) continue;
    const canTurn = !used.corners.some(q => Math.abs(p.x - q.x) < pitch && Math.abs(p.y - q.y) < pitch &&
      segmentDistance(p, q) < pitch - EPS);
    const end = goals.get(c);
    const before = previous[i]! < 0 ? starts[-1 - previous[i]!]!.dock.point : point(previous[i]! % cells);
    if (end && ((canTurn && (!straight || straight[i]! >= 40)) || state(end) === i) &&
        (before.x - p.x) * end.dock.exit.x + (before.y - p.y) * end.dock.exit.y >= -EPS) {
      const score = cost + end.cost + (state(end) === i ? 0 : pitch);
      if (score < best) { best = score; last = i; target = end; }
    }
    for (const horizontal of [true, false]) {
      const turn = horizontal !== (i < cells);
      if (turn && (!canTurn || (straight && straight[i]! < 40))) continue;
      const step = horizontal ? 1 : cols;
      for (const next of [c - step, c + step]) {
        if (next < 0 || next >= cells || (horizontal && Math.floor(c / cols) !== Math.floor(next / cols))) continue;
        const j = next + (horizontal ? 0 : cells);
        if (done[j]) continue;
        const q = point(next);
        const goal = goals.get(next);
        if (goal && (p.x - q.x) * goal.dock.exit.x + (p.y - q.y) * goal.dock.exit.y < -EPS) continue;
        const nextCost = cost + (turn ? pitch : 0) + (manhattanDistance(p, q));
        if (nextCost >= costs[j]! || nextCost >= best || !clear(p, q)) continue;
        visit(j, nextCost, i);
      }
    }
  }
  if (!target) return;
  const path = [target.dock.point];
  while (last >= 0) {
    path.push(point(last % cells));
    last = previous[last]!;
  }
  const source = starts[-last - 1]!.dock;
  path.push(source.point);
  const points = simplifyElbowPoints(path.reverse());
  // A short reversal around a reserved corner can also violate the pitch
  // against this very route. Retry that link first in the next pass.
  const legs = points.slice(1).map((p, i) => track(points[i]!, p));
  if (legs.some((a, i) => legs.slice(i + 2).some(b => a.horizontal === b.horizontal &&
    Math.abs(a.coordinate - b.coordinate) < pitch - EPS && a.lo < b.hi - EPS && b.lo < a.hi - EPS))) return;
  return { points, docks: { source, target: target.dock } };
}

interface CorridorSegment {
  readonly id: RelationRef;
  readonly index: number;
  readonly across: number;
  readonly lo: number;
  readonly hi: number;
}

const manhattanLength = (points: readonly Vec2[]): number =>
  points.slice(1).reduce((sum, p, i) => sum + Math.abs(p.x - points[i]!.x) + Math.abs(p.y - points[i]!.y), 0);

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const aVertical = a.x === b.x, cVertical = c.x === d.x;
  if (aVertical === cVertical) {
    // Parallel: only a collinear overlap counts as a conflict.
    if (aVertical && a.x !== c.x) return false;
    if (!aVertical && a.y !== c.y) return false;
    const [aLo, aHi] = aVertical ? [Math.min(a.y, b.y), Math.max(a.y, b.y)] : [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [cLo, cHi] = aVertical ? [Math.min(c.y, d.y), Math.max(c.y, d.y)] : [Math.min(c.x, d.x), Math.max(c.x, d.x)];
    return Math.min(aHi, cHi) > Math.max(aLo, cLo);
  }
  const vert = aVertical ? [a, b] : [c, d];
  const horiz = aVertical ? [c, d] : [a, b];
  const vx = vert[0]!.x, hy = horiz[0]!.y;
  return vx >= Math.min(horiz[0]!.x, horiz[1]!.x) && vx <= Math.max(horiz[0]!.x, horiz[1]!.x)
    && hy >= Math.min(vert[0]!.y, vert[1]!.y) && hy <= Math.max(vert[0]!.y, vert[1]!.y);
}

/**
 * Spread parallel runs in one free space evenly (drawing 26 item 3,
 * pass 3 point 0): n lines in a space of width W sit at W*i/(n+1), so
 * the distance to each wall equals the distance between lines and a
 * single line is in the middle. When that spacing would fall below
 * the existing pitch, the group keeps the pitch, centred. Walls are
 * every rect footprint (cards, block borders and block contents):
 * each run's space is bounded by the nearest walls on either side
 * whose along-range overlaps it, and a group never moves a line into
 * or across a wall it did not already enter. A group moves atomically:
 * every affected route keeps its exact length and gains no crossing
 * with any other route. Docks (route endpoints) never move.
 */
export function spreadCorridorRuns(
  routes: ReadonlyMap<RelationRef, readonly Vec2[]>,
  rects: ReadonlyMap<EntityRef, Rect>,
  pitch: number,
  gap: number,
): ReadonlyMap<RelationRef, readonly Vec2[]> {
  const walls = [...rects.values()];
  if (!walls.length || pitch <= 0) return routes;
  const out = new Map(routes);
  let changed = false;
  for (const vertical of [true, false]) {
    // Each run's space is bounded by the nearest wall footprints on
    // either side whose along-range overlaps the run — global interval
    // merging would hide corridors inside stacked zones, and card-only
    // bounds would let a line drift across a block border that lies
    // between the cards. A wall containing the run on the across axis
    // is its compartment, not a bound, and never updates either side.
    const segments: (CorridorSegment & { band: [number, number] })[] = [];
    for (const [id, points] of routes) {
      for (let i = 0; i + 1 < points.length; i++) {
        // Docks never move: a segment touching a route endpoint keeps
        // its across coordinate.
        if (i === 0 || i + 1 === points.length - 1) continue;
        const a = points[i]!, b = points[i + 1]!;
        const isVertical = a.x === b.x;
        if (isVertical !== vertical || (vertical ? a.x === b.x && a.y === b.y : a.y === b.y && a.x === b.x)) continue;
        const across = vertical ? a.x : a.y;
        const lo = vertical ? Math.min(a.y, b.y) : Math.min(a.x, b.x);
        const hi = vertical ? Math.max(a.y, b.y) : Math.max(a.x, b.x);
        if (hi - lo < 1) continue;
        let bandLo = -Infinity, bandHi = Infinity;
        for (const wall of walls) {
          const [cLo, cHi] = vertical ? [wall.y, wall.y + wall.height] : [wall.x, wall.x + wall.width];
          if (!(cLo < hi && lo < cHi)) continue;
          const [before, after] = vertical
            ? [wall.x + wall.width, wall.x] : [wall.y + wall.height, wall.y];
          if (before <= across && before > bandLo) bandLo = before;
          if (after >= across && after < bandHi) bandHi = after;
        }
        if (!Number.isFinite(bandLo) || !Number.isFinite(bandHi) || bandHi - bandLo <= 2 * gap) continue;
        if (!(across > bandLo && across < bandHi)) continue;
        segments.push({ id, index: i, across, lo, hi, band: [bandLo, bandHi] });
      }
    }
    if (!segments.length) continue;
    // Group by band, then by overlapping along-ranges (transitive chain).
    const groups: { band: [number, number]; members: typeof segments }[] = [];
    for (const segment of segments) {
      const group = groups.find(g => g.band[0] === segment.band[0] && g.band[1] === segment.band[1] &&
        g.members.some(m => segment.lo < m.hi && m.lo < segment.hi));
      if (group) group.members.push(segment);
      else groups.push({ band: segment.band, members: [segment] });
    }
    for (const { band, members } of groups) {
      const [l, r] = band;
      const sorted = [...members].sort((a, b) => a.across - b.across || (a.id < b.id ? -1 : 1) || a.index - b.index);
      // n lines in a space of width W sit at W*i/(n+1): the distance
      // to each wall equals the distance between lines, and a single
      // line is in the middle. When that spacing falls below the
      // existing pitch, keep the pitch, centred, provided the group
      // still fits with the border clearance to each wall.
      const width = r - l;
      const even = width / (members.length + 1);
      let targets: number[];
      if (even >= pitch) {
        targets = sorted.map((_, i) => l + even * (i + 1));
      } else {
        const start = (l + r) / 2 - (members.length - 1) * pitch / 2;
        if (start - l < gap - 1e-9 || r - (start + (members.length - 1) * pitch) < gap - 1e-9) continue;
        targets = sorted.map((_, i) => start + i * pitch);
      }
      if (sorted.every((s, i) => Math.abs(s.across - targets[i]!) < 1e-9)) continue;
      const moved = new Map(out);
      const affected = new Set(sorted.map(s => s.id));
      for (const id of affected) {
        const points = out.get(id)!.map(p => ({ ...p }));
        for (const s of sorted.filter(m => m.id === id)) {
          const target = targets[sorted.indexOf(s)]!;
          points[s.index]![vertical ? "x" : "y"] = target;
          points[s.index + 1]![vertical ? "x" : "y"] = target;
        }
        moved.set(id, points);
      }
      let ok = true;
      for (const id of affected) {
        if (Math.abs(manhattanLength(moved.get(id)!) - manhattanLength(out.get(id)!)) > 1e-6) { ok = false; break; }
      }
      if (!ok) continue;
      // Never move a line into or across a wall it did not already
      // enter: cards, block borders and block contents are walls.
      const entersWall = (across: number, lo: number, hi: number) => walls.some(w => {
        const [wAcrossLo, wAcrossHi, wLo, wHi] = vertical
          ? [w.x, w.x + w.width, w.y, w.y + w.height]
          : [w.y, w.y + w.height, w.x, w.x + w.width];
        return across > wAcrossLo && across < wAcrossHi && Math.min(hi, wHi) > Math.max(lo, wLo);
      });
      for (const s of sorted) {
        const target = targets[sorted.indexOf(s)]!;
        if (entersWall(target, s.lo, s.hi) && !entersWall(s.across, s.lo, s.hi)) { ok = false; break; }
      }
      if (!ok) continue;
      // No segment of an affected route may shrink below the router's
      // own 40-unit straight minimum (a jog created by moving one bend
      // but not its neighbour reads as a small hook).
      const segLen = (pts: readonly Vec2[], i: number) => Math.abs(pts[i + 1]!.x - pts[i]!.x) + Math.abs(pts[i + 1]!.y - pts[i]!.y);
      for (const id of affected) {
        const before = out.get(id)!, after = moved.get(id)!;
        for (let i = 0; i + 1 < before.length; i++) {
          // Interior segments only (first/last are dock approaches).
          if (i >= 1 && i + 1 < before.length - 1
            && segLen(after, i) < 40 - 1e-9 && segLen(before, i) >= 40 - 1e-9) { ok = false; break; }
          if (segLen(after, i) < 1 && segLen(before, i) >= 1) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      const memberKeys = new Set(sorted.map(s => `${s.id}#${String(s.index)}`));
      const memberByKey = new Map(sorted.map((s, i) => [`${String(s.id)}#${String(s.index)}`, { seg: s, target: targets[i]! }]));
      // No moved line may come within the pitch of a parallel segment
      // it was at least a pitch away from (members among themselves
      // are already pitch apart by construction).
      parallelCheck: for (const s of sorted) {
        const target = targets[sorted.indexOf(s)]!;
        for (const [otherId, otherPoints] of out) {
          for (let i = 0; i + 1 < otherPoints.length; i++) {
            if (memberKeys.has(`${String(otherId)}#${String(i)}`) && otherId === s.id && i === s.index) continue;
            const c = otherPoints[i]!, d = otherPoints[i + 1]!;
            if ((c.x === d.x) !== vertical) continue;
            const otherAcross = vertical ? c.x : c.y;
            const otherLo = vertical ? Math.min(c.y, d.y) : Math.min(c.x, d.x);
            const otherHi = vertical ? Math.max(c.y, d.y) : Math.max(c.x, d.x);
            if (Math.min(s.hi, otherHi) <= Math.max(s.lo, otherLo)) continue;
            const member = memberByKey.get(`${String(otherId)}#${String(i)}`);
            const newOther = member ? member.target : otherAcross;
            const oldOther = member ? member.seg.across : otherAcross;
            if (Math.abs(target - newOther) < pitch - 1e-9 && Math.abs(s.across - oldOther) >= pitch - 1e-9) {
              ok = false; break parallelCheck;
            }
          }
        }
      }
      if (!ok) continue;
      // No new crossing (or collinear overlap) with any other route.
      crossingCheck: for (const s of sorted) {
        const a = moved.get(s.id)![s.index]!, b = moved.get(s.id)![s.index + 1]!;
        for (const [otherId, otherPoints] of out) {
          if (otherId === s.id) continue;
          for (let i = 0; i + 1 < otherPoints.length; i++) {
            if (memberKeys.has(`${otherId}#${i}`)) continue;
            const c = otherPoints[i]!, d = otherPoints[i + 1]!;
            if (segmentsCross(a, b, c, d)
              && !segmentsCross(out.get(s.id)![s.index]!, out.get(s.id)![s.index + 1]!, c, d)) { ok = false; break crossingCheck; }
          }
        }
      }
      if (!ok) continue;
      for (const id of affected) out.set(id, moved.get(id)!);
      changed = true;
    }
  }
  return changed ? out : routes;
}

/** Transactional so an impossible or authored connection keeps the existing
 * obstacle-aware router, its port semantics and its capacity diagnostics. */
export function architectureRoutes(
  rects: ReadonlyMap<EntityRef, Rect>, barriers: readonly Rect[], requests: readonly RouteRequest[],
  docks: ReadonlyMap<RelationRef, EdgeDocks>, pitch: number, gap: number, preferredPitch: number,
  portrait?: PortraitCorridorSpec, preferDirect = false, wallRunGap = gap, isZone?: (id: EntityRef) => boolean, grid?: GridRouting,
) {
  if (requests.length === 0 || pitch <= 0 || gap <= 0) return;
  const order = requests.slice();
  // Opposite directions share a pair key. Give a pair two symmetric
  // quarter-face docks so their pills have independent straight segments.
  const pairs = new Map<string, RelationRef[]>();
  for (const { pairKey, id } of order) {
    const pair = pairs.get(pairKey) ?? [];
    pair.push(id);
    pairs.set(pairKey, pair);
  }
  // Reserve paired opposite links first (they take precedence over direct
  // neighbours), then unobstructed facing horizontal or vertical neighbours,
  // then the least flexible arrivals.
  const isDirect = (req: RouteRequest): boolean => {
    const d = docks.get(req.id), a = d && rects.get(d.source.entity), b = d && rects.get(d.target.entity);
    if (!a || !b) return false;
    const loX = Math.max(a.x, b.x), hiX = Math.min(a.x + a.width, b.x + b.width);
    const loY = Math.max(a.y, b.y), hiY = Math.min(a.y + a.height, b.y + b.height);
    const h = hiY > loY && Math.max(b.x - a.x - a.width, a.x - b.x - b.width) >= 0;
    const v = hiX > loX && Math.max(b.y - a.y - a.height, a.y - b.y - b.height) >= 0;
    if (!h && !v) return false;
    const bx0 = h ? Math.min(a.x + a.width, b.x + b.width) : loX;
    const bx1 = h ? Math.max(a.x, b.x) : hiX;
    const by0 = h ? loY : Math.min(a.y + a.height, b.y + b.height);
    const by1 = h ? hiY : Math.max(a.y, b.y);
    for (const [id, q] of rects) {
      if (id !== d.source.entity && id !== d.target.entity && !req.passable.has(id)
        && q.x < bx1 && q.x + q.width > bx0 && q.y < by1 && q.y + q.height > by0) return false;
    }
    return true;
  };
  const priorityById = new Map<RelationRef, number>();
  for (const req of order) {
    const dist = manhattanDistance(req.start, req.end);
    priorityById.set(req.id, grid ? (isDirect(req) ? 0 : 1e9) + dist : pairs.get(req.pairKey)?.length === 2 ? dist : preferDirect && isDirect(req) ? 1e9 + dist : Number.MAX_VALUE);
  }
  order.sort((a, b) => priorityById.get(a.id)! - priorityById.get(b.id)! || (b.endStubLength ?? 0) - (a.endStubLength ?? 0));
  // Try the preferred label space first. A crowded face may need its
  // ports one track apart to avoid a much longer route on another side.
  for (let pass = 0; pass < 4; pass++) {
    const portPitch = pass < 2 ? preferredPitch : pitch;
    const routes = new Map<RelationRef, readonly Vec2[]>(), chosen = new Map<RelationRef, EdgeDocks>();
    const escaped: RelationRef[] = [];
    const used: Reservation = { tracks: [], corners: [], ports: [], labels: [] };
    for (const request of order) {
      const { source, target } = docks.get(request.id)!;
      if (source.port || target.port || request.flowRank !== undefined ||
          request.passable.has(source.entity) || request.passable.has(target.entity)) return;
      const pair = pairs.get(request.pairKey)!;
      const bank = pair.length === 2 ? (request.id === pair[0] ? -1 : 1) : 0;
      let found = connect(source.entity, target.entity, rects, barriers, request, used, pitch, gap, bank, portPitch, portrait, wallRunGap, isZone, grid);
      if (!found && request.within) {
        const { within: _limit, ...relaxed } = request;
        found = connect(source.entity, target.entity, rects, barriers, relaxed, used, pitch, gap, bank, portPitch, portrait, wallRunGap, isZone, grid);
        escaped.push(request.id);
      }
      if (!found) {
        if (order[0] === request) {
          if (portPitch === pitch) return;
          // The next search must change the pitch, not just the order.
          pass = 1;
          break;
        }
        order.splice(order.indexOf(request), 1);
        order.unshift(request);
        break;
      }
      const { points } = found;
      if (grid && points.length === 2 && points[0]!.y === points[1]!.y) {
        const a = points[0]!, b = points[1]!;
        const length = manhattanDistance(a, b);
        const label = grid.labels.get(request.id)?.find(l => l.width + LABEL_RUN <= length);
        if (label) used.labels.push({
          x: (a.x + b.x - label.width) / 2, y: (a.y + b.y - label.height) / 2,
          width: label.width, height: label.height,
        });
      }
      routes.set(request.id, points);
      chosen.set(request.id, found.docks);
      used.ports.push(points[0]!, points.at(-1)!);
      used.corners.push(...points.slice(1, -1));
      for (let i = 1; i < points.length; i++) used.tracks.push(track(points[i - 1]!, points[i]!));
    }
    if (routes.size === requests.length) {
      const spread = grid ? spreadCorridorRuns(routes, rects, pitch, gap) : routes;
      return { routes: spread, docks: chosen, escaped, obstructed: [] };
    }
  }
}
