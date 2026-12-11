/**
 * Topology-preserving wrapped layout for `process@1` flows (Focus interim fix).
 *
 * Steps keep their rank order: every rank is one column (siblings stacked in
 * the barycentre order the rank pass produced), and columns fill rows left to
 * right until the target width is reached, then wrap onto the next row. A
 * phone width holds one column per row, so the flow reads top to bottom with
 * branch siblings stacked in their authored order.
 *
 * Every edge is routed from the ORIGINAL relation endpoints (never merged
 * with a neighbour, never re-attached to the next box in reading order):
 * an orthogonal shortest-path search over a grid of channel lines that treats
 * every box as an obstacle, forbids two edges from sharing a grid segment,
 * charges bends and crossings, and docks on distinct ports. Edge labels are
 * placed afterwards on a segment of their own edge; a label that finds no
 * clean place is reported, never silently dropped.
 */
import type { Rect, Vec2 } from "../transform.js";

export interface WrapStep {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** Decision-like outlines dock left and right on the centre only. */
  readonly centreSidesOnly: boolean;
}

export interface WrapEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly back: boolean;
  readonly label?: { readonly width: number; readonly height: number };
}

export interface WrapInput {
  readonly steps: readonly WrapStep[];
  /** Real step ids per rank, in rank order and in the order inside the rank. */
  readonly ranks: readonly (readonly string[])[];
  readonly edges: readonly WrapEdge[];
  readonly selfLoops: readonly { readonly id: string; readonly from: string }[];
  readonly targetWidth: number;
  readonly labelMargin: number;
}

export interface WrapOutput {
  readonly rects: ReadonlyMap<string, Rect>;
  readonly routes: ReadonlyMap<string, readonly Vec2[]>;
  readonly labels: ReadonlyMap<string, Rect>;
  readonly unplacedLabels: readonly string[];
  readonly width: number;
  readonly height: number;
  /** True when at least one row holds two columns. */
  readonly multiColumn: boolean;
}

const SRC_APPROACH = 36;
const DST_APPROACH = 36;
const FILL_PITCH = 20;
const BEND_COST = 60;
const NODE_REUSE_COST = 120;
const BOX_CLEARANCE = 3;

type Side = "R" | "L" | "T" | "B";
const SIDES: readonly Side[] = ["R", "L", "T", "B"];
const OUT: Readonly<Record<Side, Vec2>> = { R: { x: 1, y: 0 }, L: { x: -1, y: 0 }, T: { x: 0, y: -1 }, B: { x: 0, y: 1 } };
// Directions of travel: 0 E, 1 W, 2 S, 3 N.
const DIRS: readonly Vec2[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const dirOfSide = (side: Side): number => (side === "R" ? 0 : side === "L" ? 1 : side === "B" ? 2 : 3);
const opposite = (dir: number): number => (dir ^ 1);

const EXIT_COST: Readonly<Record<"fwd" | "back", Readonly<Record<Side, number>>>> = {
  fwd: { R: 0, B: 10, L: 70, T: 70 },
  back: { R: 0, T: 8, B: 40, L: 20 },
};
const ENTER_COST: Readonly<Record<"fwd" | "back", Readonly<Record<Side, number>>>> = {
  fwd: { L: 0, T: 10, R: 70, B: 70 },
  back: { R: 0, T: 8, L: 40, B: 60 },
};

interface Port {
  readonly side: Side;
  readonly key: string;
  readonly point: Vec2;
}

function portsOf(rect: Rect, centreSidesOnly: boolean, id: string): Port[] {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const ys = centreSidesOnly ? [0] : [0, -12, 12];
  const xs = rect.width >= 100 ? [0, -24, 24] : [0];
  const ports: Port[] = [];
  for (const dy of ys) {
    ports.push({ side: "R", key: `${id}:R:${dy}`, point: { x: rect.x + rect.width, y: cy + dy } });
    ports.push({ side: "L", key: `${id}:L:${dy}`, point: { x: rect.x, y: cy + dy } });
  }
  for (const dx of xs) {
    ports.push({ side: "T", key: `${id}:T:${dx}`, point: { x: cx + dx, y: rect.y } });
    ports.push({ side: "B", key: `${id}:B:${dx}`, point: { x: cx + dx, y: rect.y + rect.height } });
  }
  return ports;
}

const approachPoint = (port: Port, distance: number): Vec2 => ({
  x: port.point.x + OUT[port.side].x * distance,
  y: port.point.y + OUT[port.side].y * distance,
});

function simplify(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last !== undefined && Math.abs(last.x - point.x) < 1e-6 && Math.abs(last.y - point.y) < 1e-6) continue;
    out.push({ x: point.x, y: point.y });
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i + 1 < out.length; i += 1) {
      const a = out[i - 1]!;
      const b = out[i]!;
      const c = out[i + 1]!;
      const sameX = Math.abs(a.x - b.x) < 1e-6 && Math.abs(b.x - c.x) < 1e-6;
      const sameY = Math.abs(a.y - b.y) < 1e-6 && Math.abs(b.y - c.y) < 1e-6;
      if (sameX || sameY) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

const inflate = (rect: Rect, by: number): Rect => ({
  x: rect.x - by,
  y: rect.y - by,
  width: rect.width + 2 * by,
  height: rect.height + 2 * by,
});

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const strictlyInside = (rect: Rect, x: number, y: number): boolean =>
  x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.height;

class MinHeap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, value: number): void {
    const keys = this.keys;
    const values = this.values;
    let index = keys.length;
    keys.push(key);
    values.push(value);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (keys[parent]! <= keys[index]!) break;
      [keys[parent], keys[index]] = [keys[index]!, keys[parent]!];
      [values[parent], values[index]] = [values[index]!, values[parent]!];
      index = parent;
    }
  }
  pop(): { readonly key: number; readonly value: number } {
    const keys = this.keys;
    const values = this.values;
    const top = { key: keys[0]!, value: values[0]! };
    const lastKey = keys.pop()!;
    const lastValue = values.pop()!;
    if (keys.length > 0) {
      keys[0] = lastKey;
      values[0] = lastValue;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < keys.length && keys[left]! < keys[smallest]!) smallest = left;
        if (right < keys.length && keys[right]! < keys[smallest]!) smallest = right;
        if (smallest === index) break;
        [keys[smallest], keys[index]] = [keys[index]!, keys[smallest]!];
        [values[smallest], values[index]] = [values[index]!, values[smallest]!];
        index = smallest;
      }
    }
    return top;
  }
}

/** Sorted, de-duplicated lines: mandatory ones exact, fillers only when no line is near. */
function mergeLines(mandatory: readonly number[], fillers: readonly number[]): number[] {
  const lines = [...new Set(mandatory.map((value) => Math.round(value * 100) / 100))].sort((a, b) => a - b);
  const kept = [...lines];
  for (const filler of [...fillers].sort((a, b) => a - b)) {
    const rounded = Math.round(filler * 100) / 100;
    if (!kept.some((line) => Math.abs(line - rounded) < 7)) kept.push(rounded);
  }
  return kept.sort((a, b) => a - b);
}

/** Most a phone label pill may hang outside the 380 px column, in px. */
const OVERHANG = 64;

export function layoutWrappedProcess(input: WrapInput): WrapOutput {
  const narrow = input.targetWidth <= 390;
  const margin = input.labelMargin;
  const gutterX = narrow ? 64 : 48;
  const marginY = 40;
  const rowGapY = 96;
  const siblingGap = 40;
  const stepById = new Map(input.steps.map((step) => [step.id, step] as const));

  // ---- columns --------------------------------------------------------------
  const columns = input.ranks
    .map((rank) => rank.filter((id) => stepById.has(id)))
    .filter((rank) => rank.length > 0)
    .map((ids) => {
      const width = Math.max(...ids.map((id) => stepById.get(id)!.width));
      const height = ids.reduce((sum, id) => sum + stepById.get(id)!.height, 0) + (ids.length - 1) * siblingGap;
      return { ids, width, height };
    });
  const rankOfColumn = new Map<string, number>();
  columns.forEach((column, index) => column.ids.forEach((id) => rankOfColumn.set(id, index)));

  const gapAfter = columns.map((_, index) => {
    let widest = 0;
    for (const edge of input.edges) {
      if (edge.label === undefined) continue;
      const a = rankOfColumn.get(edge.from);
      const b = rankOfColumn.get(edge.to);
      if (a === index && b === index + 1) widest = Math.max(widest, edge.label.width);
    }
    return widest === 0 ? 96 : Math.min(200, Math.max(96, Math.ceil(widest + 2 * margin + 44)));
  });

  // ---- rows -----------------------------------------------------------------
  const rowCapacity = Math.max(1, input.targetWidth - 2 * gutterX);
  const widest = Math.max(1, ...columns.map((column) => column.width));
  const rows: number[][] = [];
  let current: number[] = [];
  let used = 0;
  columns.forEach((column, index) => {
    const addition = current.length === 0 ? column.width : gapAfter[current[current.length - 1]!]! + column.width;
    if (current.length > 0 && used + addition > rowCapacity) {
      rows.push(current);
      current = [];
      used = 0;
    }
    used += current.length === 0 ? column.width : gapAfter[current[current.length - 1]!]! + column.width;
    current.push(index);
  });
  if (current.length > 0) rows.push(current);

  // A row holding one column is as wide as the widest column, so the centres of
  // stacked single-column rows share one axis (a 1.5 px jog would bend the edge).
  for (const row of rows) {
    if (row.length === 1) (columns[row[0]!] as { width: number }).width = widest;
  }
  // Wide column: spread each multi-column row over the whole width (the extra
  // goes into the gaps between columns, capped so a row stays one visual group).
  const extraAfter = columns.map(() => 0);
  if (!narrow) {
    for (const row of rows) {
      if (row.length < 2) continue;
      const natural = row.reduce((sum, index, position) => sum + columns[index]!.width + (position + 1 < row.length ? gapAfter[index]! : 0), 0);
      const extra = Math.max(0, rowCapacity - natural) / (row.length - 1);
      for (const index of row.slice(0, -1)) extraAfter[index] = Math.min(extra, 400);
    }
  }
  const rects = new Map<string, Rect>();
  let cursorY = marginY;
  let contentRight = 0;
  const columnSpans: { readonly left: number; readonly right: number }[] = [];
  const rowSpans: { readonly top: number; readonly bottom: number }[] = [];
  for (const row of rows) {
    const rowHeight = Math.max(...row.map((index) => columns[index]!.height));
    let cursorX = gutterX;
    row.forEach((index, position) => {
      const column = columns[index]!;
      let y = cursorY + (rowHeight - column.height) / 2;
      for (const id of column.ids) {
        const step = stepById.get(id)!;
        rects.set(id, { x: cursorX + (column.width - step.width) / 2, y, width: step.width, height: step.height });
        y += step.height + siblingGap;
      }
      columnSpans.push({ left: cursorX, right: cursorX + column.width });
      contentRight = Math.max(contentRight, cursorX + column.width);
      cursorX += column.width + (position + 1 < row.length ? gapAfter[index]! + extraAfter[index]! : 0);
    });
    rowSpans.push({ top: cursorY, bottom: cursorY + rowHeight });
    cursorY += rowHeight + rowGapY;
  }
  const canvasWidth = Math.max(contentRight + gutterX, narrow ? input.targetWidth - 10 : 0);
  const canvasHeight = cursorY - rowGapY + marginY;
  const boxes = [...rects.values()];
  const boxObstacles = boxes.map((rect) => inflate(rect, BOX_CLEARANCE));

  // ---- grid -----------------------------------------------------------------
  const mandatoryX: number[] = [];
  const mandatoryY: number[] = [];
  for (const step of input.steps) {
    const rect = rects.get(step.id);
    if (rect === undefined) continue;
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    mandatoryX.push(rect.x, rect.x + rect.width, cx, rect.x - SRC_APPROACH, rect.x - DST_APPROACH, rect.x + rect.width + SRC_APPROACH, rect.x + rect.width + DST_APPROACH);
    mandatoryY.push(rect.y, rect.y + rect.height, cy, rect.y - SRC_APPROACH, rect.y - DST_APPROACH, rect.y + rect.height + SRC_APPROACH, rect.y + rect.height + DST_APPROACH);
    if (rect.width >= 100) mandatoryX.push(cx - 24, cx + 24);
    if (!step.centreSidesOnly) mandatoryY.push(cy - 12, cy + 12);
  }
  const fillX: number[] = [];
  for (let x = 6; x < canvasWidth - 4; x += FILL_PITCH) {
    if (!columnSpans.some((span) => x > span.left - 1 && x < span.right + 1)) fillX.push(x);
  }
  const fillY: number[] = [];
  for (let y = 6; y < canvasHeight - 4; y += FILL_PITCH) {
    if (!rowSpans.some((span) => y > span.top - 1 && y < span.bottom + 1)) fillY.push(y);
  }
  const xs = mergeLines(mandatoryX.filter((x) => x >= 4), fillX);
  const ys = mergeLines(mandatoryY.filter((y) => y >= 4), fillY);
  const nx = xs.length;
  const ny = ys.length;
  const nodeCount = nx * ny;
  const nodeIndex = (i: number, j: number): number => j * nx + i;
  const blocked = new Uint8Array(nodeCount);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      if (boxObstacles.some((rect) => strictlyInside(rect, xs[i]!, ys[j]!))) blocked[nodeIndex(i, j)] = 1;
    }
  }
  const lineIndex = (lines: readonly number[], value: number): number => {
    let best = -1;
    let bestDelta = Number.POSITIVE_INFINITY;
    lines.forEach((line, index) => {
      const delta = Math.abs(line - value);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = index;
      }
    });
    return bestDelta < 0.5 ? best : -1;
  };
  const nodeAt = (point: Vec2): number => {
    const i = lineIndex(xs, point.x);
    const j = lineIndex(ys, point.y);
    return i < 0 || j < 0 ? -1 : nodeIndex(i, j);
  };
  const neighbour = (index: number, dir: number): number => {
    const i = index % nx;
    const j = (index - i) / nx;
    const ni = i + DIRS[dir]!.x;
    const nj = j + DIRS[dir]!.y;
    if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) return -1;
    const next = nodeIndex(ni, nj);
    if (blocked[next] === 1) return -1;
    const mx = (xs[i]! + xs[ni]!) / 2;
    const my = (ys[j]! + ys[nj]!) / 2;
    if (boxObstacles.some((rect) => strictlyInside(rect, mx, my))) return -1;
    return next;
  };

  const usedEdges = new Set<number>();
  const nodeUsed = new Uint8Array(nodeCount);
  const usedPorts = new Set<string>();
  const routes = new Map<string, Vec2[]>();

  const sortedEdges = [...input.edges].sort((left, right) => {
    const l = distanceBetween(rects.get(left.from), rects.get(left.to));
    const r = distanceBetween(rects.get(right.from), rects.get(right.to));
    return Number(left.back) - Number(right.back) || l - r || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  });

  const routeEdge = (edge: WrapEdge): Vec2[] | undefined => {
    const sourceStep = stepById.get(edge.from);
    const targetStep = stepById.get(edge.to);
    const sourceRect = rects.get(edge.from);
    const targetRect = rects.get(edge.to);
    if (sourceStep === undefined || targetStep === undefined || sourceRect === undefined || targetRect === undefined) return undefined;
    const mode = edge.back ? "back" : "fwd";
    const sourcePorts = portsOf(sourceRect, sourceStep.centreSidesOnly, edge.from).filter((port) => !usedPorts.has(port.key));
    const targetPorts = portsOf(targetRect, targetStep.centreSidesOnly, edge.to).filter((port) => !usedPorts.has(port.key));

    const dist = new Float64Array(nodeCount * 4).fill(Number.POSITIVE_INFINITY);
    const parent = new Int32Array(nodeCount * 4).fill(-1);
    const startPort = new Map<number, Port>();
    const heap = new MinHeap();
    for (const port of sourcePorts) {
      const approach = approachPoint(port, SRC_APPROACH);
      const node = nodeAt(approach);
      if (node < 0 || blocked[node] === 1) continue;
      const state = node * 4 + dirOfSide(port.side);
      const cost = SRC_APPROACH + EXIT_COST[mode][port.side] + (nodeUsed[node] === 1 ? NODE_REUSE_COST : 0);
      if (cost < dist[state]!) {
        dist[state] = cost;
        parent[state] = -1;
        startPort.set(state, port);
        heap.push(cost, state);
      }
    }
    while (heap.size > 0) {
      const { key, value: state } = heap.pop();
      if (key > dist[state]!) continue;
      const node = (state / 4) | 0;
      const dir = state % 4;
      for (let next = 0; next < 4; next += 1) {
        if (next === opposite(dir)) continue;
        const to = neighbour(node, next);
        if (to < 0) continue;
        const edgeKey = Math.min(node, to) * nodeCount + Math.max(node, to);
        if (usedEdges.has(edgeKey)) continue;
        const length = Math.abs(xs[to % nx]! - xs[node % nx]!) + Math.abs(ys[((to / nx) | 0)]! - ys[((node / nx) | 0)]!);
        const cost = key + length + (next === dir ? 0 : BEND_COST) + (nodeUsed[to] === 1 ? NODE_REUSE_COST : 0);
        const nextState = to * 4 + next;
        if (cost < dist[nextState]!) {
          dist[nextState] = cost;
          parent[nextState] = state;
          heap.push(cost, nextState);
        }
      }
    }
    let bestCost = Number.POSITIVE_INFINITY;
    let bestState = -1;
    let bestPort: Port | undefined;
    for (const port of targetPorts) {
      const approach = approachPoint(port, DST_APPROACH);
      const node = nodeAt(approach);
      if (node < 0 || blocked[node] === 1) continue;
      const inward = opposite(dirOfSide(port.side));
      for (let dir = 0; dir < 4; dir += 1) {
        const state = node * 4 + dir;
        const base = dist[state]!;
        if (!Number.isFinite(base)) continue;
        const total = base + DST_APPROACH + ENTER_COST[mode][port.side] + (dir === inward ? 0 : BEND_COST);
        if (total < bestCost) {
          bestCost = total;
          bestState = state;
          bestPort = port;
        }
      }
    }
    if (bestState < 0 || bestPort === undefined) return undefined;
    const chain: number[] = [];
    for (let state = bestState; state >= 0; state = parent[state]!) chain.push(state);
    chain.reverse();
    const first = startPort.get(chain[0]!)!;
    const points: Vec2[] = [first.point];
    for (const state of chain) {
      const node = (state / 4) | 0;
      points.push({ x: xs[node % nx]!, y: ys[(node / nx) | 0]! });
    }
    points.push(bestPort.point);
    usedPorts.add(first.key);
    usedPorts.add(bestPort.key);
    for (let k = 1; k < chain.length; k += 1) {
      const a = (chain[k - 1]! / 4) | 0;
      const b = (chain[k]! / 4) | 0;
      usedEdges.add(Math.min(a, b) * nodeCount + Math.max(a, b));
    }
    for (const state of chain) nodeUsed[(state / 4) | 0] = 1;
    return simplify(points);
  };

  for (const edge of sortedEdges) {
    const route = routeEdge(edge);
    if (route !== undefined) routes.set(edge.id, route);
    else {
      const a = rects.get(edge.from)!;
      const b = rects.get(edge.to)!;
      const start = { x: a.x + a.width / 2, y: a.y + a.height };
      const end = { x: b.x + b.width / 2, y: b.y };
      routes.set(edge.id, simplify([start, { x: start.x, y: (start.y + end.y) / 2 }, { x: end.x, y: (start.y + end.y) / 2 }, end]));
    }
  }
  for (const loop of input.selfLoops) {
    const rect = rects.get(loop.from);
    if (rect === undefined) continue;
    const out = 24;
    const start = { x: rect.x + rect.width * 0.75, y: rect.y };
    const end = { x: rect.x + rect.width * 0.25, y: rect.y };
    routes.set(loop.id, [start, { x: start.x, y: start.y - out }, { x: end.x, y: end.y - out }, end]);
  }

  // ---- labels ---------------------------------------------------------------
  const headObstacles: Rect[] = [];
  for (const route of routes.values()) {
    const a = route[route.length - 2];
    const b = route[route.length - 1];
    if (a === undefined || b === undefined) continue;
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const tail = { x: b.x - dx * 32, y: b.y - dy * 32 };
    const pad = (axis: number): number => (axis === 0 ? 12 : 0);
    headObstacles.push({
      x: Math.min(tail.x, b.x) - pad(dx),
      y: Math.min(tail.y, b.y) - pad(dy),
      width: Math.abs(tail.x - b.x) + 2 * pad(dx),
      height: Math.abs(tail.y - b.y) + 2 * pad(dy),
    });
  }
  const labels = new Map<string, Rect>();
  const unplaced: string[] = [];
  const takenLabels: Rect[] = [];
  const labelled = [...input.edges].filter((edge) => edge.label !== undefined && routes.has(edge.id))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const crossingPenalty = (box: Rect, own: string): number => {
    let count = 0;
    const near = inflate(box, 8);
    for (const [id, route] of routes) {
      if (id === own) continue;
      for (let k = 0; k + 1 < route.length; k += 1) {
        const a = route[k]!;
        const b = route[k + 1]!;
        const segment: Rect = { x: Math.min(a.x, b.x) - 1, y: Math.min(a.y, b.y) - 1, width: Math.abs(a.x - b.x) + 2, height: Math.abs(a.y - b.y) + 2 };
        if (overlaps(box, segment)) count += 2;
        else if (overlaps(near, segment)) count += 1;
      }
    }
    return count;
  };
  for (const edge of labelled) {
    const size = edge.label!;
    const route = routes.get(edge.id)!;
    let best: { readonly box: Rect; readonly score: number } | undefined;
    // Second pass drops the strict "label fits its segment" rule: a label may
    // overhang a short segment as long as it hits no box, no label and no head.
    // Stage 0 anchors the pill ON its own edge; only when no spot is free does
    // stage 1 let it sit beside the edge.
    for (const [onEdgeOnly, relaxed] of [[true, false], [true, true], [false, false], [false, true]] as const) {
    if (best !== undefined) break;
    for (let k = 0; k + 1 < route.length; k += 1) {
      const a = route[k]!;
      const b = route[k + 1]!;
      const horizontal = Math.abs(a.y - b.y) < 1e-6;
      const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      const along = horizontal ? size.width : size.height;
      if (!relaxed && length < along + 2 * margin) continue;
      if (relaxed && length < Math.min(along, 24)) continue;
      for (const [ratio, ratioCost] of [[0.5, 0], [0.35, 1], [0.65, 1], [0.2, 2], [0.8, 2], [0.05, 3], [0.95, 3]] as const) {
        const span = Math.max(0, length - along - 2 * margin);
        const offset = relaxed ? length * ratio : margin + along / 2 + span * ratio;
        const centre: Vec2 = horizontal
          ? { x: Math.min(a.x, b.x) + offset, y: a.y }
          : { x: a.x, y: Math.min(a.y, b.y) + offset };
        const modes: (readonly [Vec2, number])[] = [[{ x: 0, y: 0 }, 0]];
        for (const [away, awayCost] of onEdgeOnly ? [] : [[margin + 3, 5], [margin + 14, 9], [margin + 30, 16]] as const) {
          modes.push(
            ...(horizontal
              ? ([[{ x: 0, y: -(size.height / 2 + away) }, awayCost], [{ x: 0, y: size.height / 2 + away }, awayCost]] as const)
              : ([[{ x: size.width / 2 + away, y: 0 }, awayCost], [{ x: -(size.width / 2 + away), y: 0 }, awayCost]] as const)),
          );
        }
        for (const [shift, modeCost] of modes) {
          const box: Rect = {
            x: centre.x + shift.x - size.width / 2,
            y: centre.y + shift.y - size.height / 2,
            width: size.width,
            height: size.height,
          };
          const padded = inflate(box, margin);
          if (narrow && (padded.x < -OVERHANG || padded.x + padded.width > input.targetWidth - 10 + OVERHANG)) continue;
          if (padded.y < 0) continue;
          if (boxes.some((rect) => overlaps(rect, padded))) continue;
          if (takenLabels.some((taken) => overlaps(inflate(taken, margin), padded))) continue;
          if (headObstacles.some((head) => overlaps(head, box))) continue;
          const score = modeCost + ratioCost + 20 * crossingPenalty(box, edge.id) - Math.min(length, 600) * 0.05;
          if (best === undefined || score < best.score) best = { box, score: score + (relaxed ? 40 : 0) };
        }
      }
    }
    }
    if (best === undefined) unplaced.push(edge.id);
    else {
      labels.set(edge.id, best.box);
      takenLabels.push(best.box);
    }
  }

  // ---- extents --------------------------------------------------------------
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const grow = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const rect of boxes) {
    grow(rect.x, rect.y);
    grow(rect.x + rect.width, rect.y + rect.height);
  }
  for (const route of routes.values()) for (const point of route) grow(point.x, point.y);
  for (const box of labels.values()) {
    grow(box.x, box.y);
    grow(box.x + box.width, box.y + box.height);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1;
    maxY = 1;
  }
  // A small paint inset keeps stroke and arrowheads inside the viewBox.
  const inset = 6;
  const shiftX = inset - minX;
  const shiftY = inset - minY;
  const shiftRect = (rect: Rect): Rect => ({ x: rect.x + shiftX, y: rect.y + shiftY, width: rect.width, height: rect.height });
  return {
    rects: new Map([...rects].map(([id, rect]) => [id, shiftRect(rect)] as const)),
    routes: new Map([...routes].map(([id, route]) => [id, route.map((point) => ({ x: point.x + shiftX, y: point.y + shiftY }))] as const)),
    labels: new Map([...labels].map(([id, box]) => [id, shiftRect(box)] as const)),
    unplacedLabels: unplaced,
    width: maxX - minX + 2 * inset,
    height: maxY - minY + 2 * inset,
    multiColumn: rows.some((row) => row.length > 1),
  };
}

function distanceBetween(a: Rect | undefined, b: Rect | undefined): number {
  if (a === undefined || b === undefined) return 0;
  return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)) + Math.abs(a.y + a.height / 2 - (b.y + b.height / 2));
}
