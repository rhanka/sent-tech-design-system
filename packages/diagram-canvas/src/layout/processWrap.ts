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
 * placed afterwards ON a segment of their own edge (the label centre lies on
 * it and no unrelated edge or box is touched); a label that finds no such
 * place is reported, never silently dropped. Self-loops are routed like any
 * other edge. An edge that cannot be routed within the obstacle, port and
 * segment rules (or the routing budget) is refused with a diagnostic: it
 * gets no route at all, never an obstacle-blind fallback.
 */
import type { Rect, Vec2 } from "../transform.js";

export interface WrapStep {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** Decision-like outlines dock left and right on the centre only. */
  readonly centreSidesOnly: boolean;
  /**
   * True for a `process@1` step card: its measured box is exactly 16:9, so only
   * the width may be rounded and the height must keep following it.
   */
  readonly cardRatio?: boolean;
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
  readonly selfLoops: readonly { readonly id: string; readonly from: string; readonly label?: { readonly width: number; readonly height: number } }[];
  readonly targetWidth: number;
  readonly labelMargin: number;
  /**
   * Work bounds (defaults in the `MAX_*` constants below). `maxGridNodes` is a
   * HARD cap: no grid arrays are allocated beyond it, and a scene whose
   * mandatory lines alone exceed it is refused with `gridBudgetExceeded`
   * before any allocation. The pop caps split per-edge and scene-wide:
   * exhausting one edge's cap refuses only that edge, while exhausting the
   * scene cap stops the whole routing. The per-edge cap is ONE allowance
   * shared by every attempt (strict/plain/extended lanes) and every pass
   * for that edge, never refreshed per attempt: once it is spent the edge
   * is skipped by every later attempt and pass (no scene allowance is
   * consumed) and reported unrouted. The label caps bound ALL label work:
   * preparation (segment collection, index builds and insertions),
   * lookup traversal and candidate/collision work. The per-label cap
   * bounds the candidate and collision work of one label; the scene cap
   * bounds the sum of every label-work counter, across all passes.
   */
  readonly budgets?: {
    readonly maxPopsPerEdge?: number;
    readonly maxPopsTotal?: number;
    readonly maxGridNodes?: number;
    readonly maxLabelCandidatesPerLabel?: number;
    readonly maxLabelCandidatesTotal?: number;
  };
}

export interface WrapOutput {
  readonly rects: ReadonlyMap<string, Rect>;
  readonly routes: ReadonlyMap<string, readonly Vec2[]>;
  readonly labels: ReadonlyMap<string, Rect>;
  readonly unplacedLabels: readonly string[];
  /** Edges (and self-loops) that found no valid route: they have no entry in `routes`. */
  readonly unroutedEdges: readonly string[];
  /** True when the SCENE routing budget (not one edge's) stopped the search. */
  readonly budgetExceeded: boolean;
  /** True when the mandatory grid alone exceeds the hard node cap: nothing was allocated or routed. */
  readonly gridBudgetExceeded: boolean;
  /** Grid nodes actually allocated (0 when `gridBudgetExceeded`); never above the hard cap. */
  readonly gridNodes: number;
  /** CUMULATIVE: true when ANY pass stopped a label scan early because a label budget ran out, even if a later pass placed every label. */
  readonly labelBudgetExceeded: boolean;
  /** Labels of the SELECTED layout left unplaced because a label budget ran out in the SELECTED pass (a subset of `unplacedLabels`); the boolean above stays cumulative across passes. */
  readonly labelBudgetExceededLabels: readonly string[];
  /** Candidate and collision checks spent on label placement (charged per label and per scene), across every pass. */
  readonly labelCandidatesChecked: number;
  /** Preparation units spent (segment collection, spatial-index builds and insertions), charged to the scene label budget only. */
  readonly labelPreparationChecked: number;
  /** Lookup units spent (lazy spatial-index traversal and the own-arrowhead check), charged to the scene label budget only. */
  readonly labelLookupChecked: number;
  readonly width: number;
  readonly height: number;
  /** True when at least one row holds two columns. */
  readonly multiColumn: boolean;
}

const SRC_APPROACH = 36;
const DST_APPROACH = 36;
const FILL_PITCH = 30;
const BEND_COST = 60;
const NODE_REUSE_COST = 120;
/** Least distance, in px, between a route and any card frame. */
const BOX_CLEARANCE = 6;
/** Parallel routes closer than this get a cost surcharge (left return lanes need ~30 px). */
const LANE_SPACING = 30;
/** Running beyond the canvas width (the widening a phone cannot afford) costs this much more. */
/** A turn after a run shorter than this is a jog and costs extra. */
const JOG_LENGTH = 20;
const JOG_COST = 150;
const OUTSIDE_FACTOR = 10;
const HALO_FACTOR = 2.2;
/** Heap pops allowed for one edge, and for the whole scene. */
const MAX_POPS_PER_EDGE = 120_000;
const MAX_POPS_TOTAL = 1_200_000;
/** Soft target on grid nodes: the filler pitch widens until the grid fits under it. */
const MAX_GRID_NODES = 22_000;
/** HARD cap on allocated grid nodes: checked against mandatory lines before any allocation. */
const MAX_GRID_NODES_HARD = 100_000;
/** Label candidate checks allowed for one label (one scan), and for the whole scene across passes. */
const MAX_LABEL_CANDIDATES_PER_LABEL = 2_000;
const MAX_LABEL_CANDIDATES_TOTAL = 250_000;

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
  /** Overflow port, used only when the standard ones are exhausted. */
  readonly extra: boolean;
}

/**
 * Ports are integers by construction (the caller rounds every box to even
 * integer sizes), so a port and the grid line through it are the same number
 * and no approach segment can come out slanted. `extended` adds the overflow
 * ports used only when the standard ones are exhausted.
 */
function portsOf(rect: Rect, centreSidesOnly: boolean, id: string, extended = false): Port[] {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const ys = centreSidesOnly ? [0] : [0, -12, 12];
  const xs = rect.width >= 100 ? [0, -24, 24, ...(extended && rect.width >= 150 ? [-48, 48] : [])] : [0];
  const ports: Port[] = [];
  for (const dy of ys) {
    ports.push({ side: "R", key: `${id}:R:${dy}`, point: { x: rect.x + rect.width, y: cy + dy }, extra: false });
    ports.push({ side: "L", key: `${id}:L:${dy}`, point: { x: rect.x, y: cy + dy }, extra: false });
  }
  for (const dx of xs) {
    ports.push({ side: "T", key: `${id}:T:${dx}`, point: { x: cx + dx, y: rect.y }, extra: Math.abs(dx) === 48 });
    ports.push({ side: "B", key: `${id}:B:${dx}`, point: { x: cx + dx, y: rect.y + rect.height }, extra: Math.abs(dx) === 48 });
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

/**
 * Does an axis-aligned segment pass through a card's OPEN interior (positive
 * length inside)? Touching or running along a frame edge is fine, so a docking
 * stub that starts on its own port frame passes, while a stub that crosses a
 * neighbouring card — or ends inside one — never does.
 */
const segmentCrossesInterior = (a: Vec2, b: Vec2, rect: Rect): boolean => {
  if (Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.x - b.x) < 1e-9) return strictlyInside(rect, a.x, a.y);
  if (Math.abs(a.y - b.y) < 1e-9) {
    return a.y > rect.y && a.y < rect.y + rect.height
      && Math.min(Math.max(a.x, b.x), rect.x + rect.width) - Math.max(Math.min(a.x, b.x), rect.x) > 0;
  }
  if (Math.abs(a.x - b.x) < 1e-9) {
    return a.x > rect.x && a.x < rect.x + rect.width
      && Math.min(Math.max(a.y, b.y), rect.y + rect.height) - Math.max(Math.min(a.y, b.y), rect.y) > 0;
  }
  return true;
};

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

/**
 * Sorted, de-duplicated lines: mandatory ones EXACT (never rounded: a port
 * coordinate and its grid line are the same number, looked up in a map), fillers
 * only when no line is near.
 */
function mergeLines(mandatory: readonly number[], fillers: readonly number[]): number[] {
  const lines = [...new Set(mandatory)].sort((a, b) => a - b);
  const kept = [...lines];
  for (const filler of [...fillers].sort((a, b) => a - b)) {
    const rounded = Math.round(filler * 100) / 100;
    if (!kept.some((line) => Math.abs(line - rounded) < 12)) kept.push(rounded);
  }
  return kept.sort((a, b) => a - b);
}
/** Most a phone label pill may hang outside the 380 px column, in px. */
const OVERHANG = 62;

/** Smallest even integer not below the value: every box centre is then an integer too. */
const evenCeil = (value: number): number => {
  const ceil = Math.ceil(value - 1e-9);
  return ceil % 2 === 0 ? ceil : ceil + 1;
};

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

interface RouteJob {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly back: boolean;
  readonly loop: boolean;
  readonly label?: { readonly width: number; readonly height: number };
}

export function layoutWrappedProcess(input: WrapInput): WrapOutput {
  const narrow = input.targetWidth <= 390;
  const margin = input.labelMargin;
  const gutterX = narrow ? 96 : 48;
  const marginY = 40;
  const siblingGap = 48;
  // Integer, even sizes: ports, grid lines and approach points are then exactly
  // the same numbers, whatever fractional size the measurer returned. A 16:9
  // card is the exception on its height: the measurement already follows the
  // ratio (`144 × 81`), and rounding both axes independently turned it into
  // `144 × 82`. Card widths are even by construction, so the ratio survives.
  const steps = input.steps.map((step) => {
    const width = evenCeil(step.width);
    return { ...step, width, height: step.cardRatio === true ? step.height : evenCeil(step.height) };
  });
  const stepById = new Map(steps.map((step) => [step.id, step] as const));
  // The band between two rows carries the routing lanes and the edge labels, so
  // it is measured from the step height: a taller step (the 16:9 process card)
  // keeps the free band the shaped box used to leave, never squeezes it.
  const rowGapY = Math.max(96, 96 + Math.max(0, Math.max(...steps.map((step) => step.height)) - 62));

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
      for (const index of row.slice(0, -1)) extraAfter[index] = Math.floor(Math.min(extra, 400));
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
  const canvasWidth = Math.ceil(Math.max(contentRight + gutterX, narrow ? input.targetWidth - 10 : 0));
  const canvasHeight = Math.ceil(cursorY - rowGapY + marginY);
  const boxes = [...rects.values()];
  const boxObstacles = boxes.map((rect) => inflate(rect, BOX_CLEARANCE));

  // ---- budgets --------------------------------------------------------------
  const maxPopsPerEdge = input.budgets?.maxPopsPerEdge ?? MAX_POPS_PER_EDGE;
  const maxPopsTotal = input.budgets?.maxPopsTotal ?? MAX_POPS_TOTAL;
  const maxGridNodesHard = input.budgets?.maxGridNodes ?? MAX_GRID_NODES_HARD;
  const maxLabelCandidatesPerLabel = input.budgets?.maxLabelCandidatesPerLabel ?? MAX_LABEL_CANDIDATES_PER_LABEL;
  const maxLabelCandidatesTotal = input.budgets?.maxLabelCandidatesTotal ?? MAX_LABEL_CANDIDATES_TOTAL;

  // Self-loops are routed like every other edge: from a right/bottom port back
  // to a top/left port of the same step, last, so they never steal the ports
  // forward edges need.
  const straightShot = (job: RouteJob): boolean => {
    const a = rects.get(job.from);
    const b = rects.get(job.to);
    return a !== undefined && b !== undefined && !job.back && a.y + a.height / 2 === b.y + b.height / 2 && b.x > a.x + a.width;
  };
  const jobs: RouteJob[] = [
    ...input.edges.map((edge): RouteJob => ({ ...edge, loop: false })),
    ...input.selfLoops.map((loop): RouteJob => ({ id: loop.id, from: loop.from, to: loop.from, back: false, loop: true, ...(loop.label === undefined ? {} : { label: loop.label }) })),
  ].sort((left, right) => {
    if (left.loop !== right.loop) return left.loop ? 1 : -1;
    // An edge that can leave straight through a side port toward its neighbour
    // in the same row goes first, so a decision's single side port is not
    // taken by an edge that has better exits.
    const lr = straightShot(left) ? 0 : 1;
    const rr = straightShot(right) ? 0 : 1;
    if (lr !== rr) return lr - rr;
    const l = distanceBetween(rects.get(left.from), rects.get(left.to));
    const r = distanceBetween(rects.get(right.from), rects.get(right.to));
    return Number(left.back) - Number(right.back) || l - r || byCodeUnit(left.id, right.id);
  });

  interface FinishMeta {
    readonly budgetExceeded: boolean;
    readonly gridBudgetExceeded: boolean;
    readonly gridNodes: number;
    readonly labelBudgetExceeded: boolean;
    readonly labelBudgetExceededLabels: readonly string[];
    readonly labelCandidatesChecked: number;
    readonly labelPreparationChecked: number;
    readonly labelLookupChecked: number;
  }
  /** Extents, integer shift and canonical ordering shared by every exit path. */
  const finish = (
    finalRoutes: ReadonlyMap<string, readonly Vec2[]>,
    finalLabels: ReadonlyMap<string, Rect>,
    finalUnplaced: readonly string[],
    finalUnrouted: readonly string[],
    meta: FinishMeta,
  ): WrapOutput => {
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
    for (const route of finalRoutes.values()) for (const point of route) grow(point.x, point.y);
    for (const box of finalLabels.values()) {
      grow(box.x, box.y);
      grow(box.x + box.width, box.y + box.height);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 1;
      maxY = 1;
    }
    // A small paint inset keeps stroke and arrowheads inside the viewBox. The
    // shift is an integer so every route stays exactly orthogonal.
    const inset = 6;
    const shiftX = inset - Math.floor(minX);
    const shiftY = inset - Math.floor(minY);
    const shiftRect = (rect: Rect): Rect => ({ x: rect.x + shiftX, y: rect.y + shiftY, width: rect.width, height: rect.height });
    const sortedById = <T,>(map: ReadonlyMap<string, T>): [string, T][] => [...map].sort((l, r) => byCodeUnit(l[0], r[0]));
    const budgetLabels = [...meta.labelBudgetExceededLabels].sort(byCodeUnit);
    return {
      rects: new Map(sortedById(rects).map(([id, rect]) => [id, shiftRect(rect)] as const)),
      routes: new Map(sortedById(finalRoutes).map(([id, route]) => [id, route.map((point) => ({ x: point.x + shiftX, y: point.y + shiftY }))] as const)),
      labels: new Map(sortedById(finalLabels).map(([id, box]) => [id, shiftRect(box)] as const)),
      unplacedLabels: [...finalUnplaced].sort(byCodeUnit),
      unroutedEdges: [...finalUnrouted].sort(byCodeUnit),
      budgetExceeded: meta.budgetExceeded,
      gridBudgetExceeded: meta.gridBudgetExceeded,
      gridNodes: meta.gridNodes,
      labelBudgetExceeded: meta.labelBudgetExceeded,
      labelBudgetExceededLabels: budgetLabels,
      labelCandidatesChecked: meta.labelCandidatesChecked,
      labelPreparationChecked: meta.labelPreparationChecked,
      labelLookupChecked: meta.labelLookupChecked,
      width: Math.ceil(maxX) - Math.floor(minX) + 2 * inset,
      height: Math.ceil(maxY) - Math.floor(minY) + 2 * inset,
      multiColumn: rows.some((row) => row.length > 1),
    };
  };

  // ---- grid -----------------------------------------------------------------
  // Mandatory lines are derived from the ports themselves (and their approach
  // points), so a port can never sit a hair off its grid line.
  const mandatoryX: number[] = [];
  const mandatoryY: number[] = [];
  for (const step of steps) {
    const rect = rects.get(step.id);
    if (rect === undefined) continue;
    for (const port of portsOf(rect, step.centreSidesOnly, step.id, true)) {
      const approach = approachPoint(port, SRC_APPROACH);
      mandatoryX.push(port.point.x, approach.x);
      mandatoryY.push(port.point.y, approach.y);
    }
  }
  const buildLines = (pitch: number): { xs: number[]; ys: number[] } => {
    const fillX: number[] = [];
    for (let x = 6; x < canvasWidth - 4; x += pitch) {
      if (!columnSpans.some((span) => x > span.left - 1 && x < span.right + 1)) fillX.push(Math.round(x));
    }
    const fillY: number[] = [];
    for (let y = 6; y < canvasHeight - 4; y += pitch) {
      if (!rowSpans.some((span) => y > span.top - 1 && y < span.bottom + 1)) fillY.push(Math.round(y));
    }
    return { xs: mergeLines(mandatoryX.filter((x) => x >= 4), fillX), ys: mergeLines(mandatoryY.filter((y) => y >= 4), fillY) };
  };
  // HARD bound, before any node array exists: mandatory lines alone must fit.
  const mandatoryOnly = mergeLines(mandatoryX.filter((x) => x >= 4), []);
  const mandatoryOnlyY = mergeLines(mandatoryY.filter((y) => y >= 4), []);
  if (mandatoryOnly.length * mandatoryOnlyY.length > maxGridNodesHard) {
    return finish(new Map(), new Map(), [], jobs.map((job) => job.id), {
      budgetExceeded: true,
      gridBudgetExceeded: true,
      gridNodes: 0,
      labelBudgetExceeded: false,
      labelBudgetExceededLabels: [],
      labelCandidatesChecked: 0,
      labelPreparationChecked: 0,
      labelLookupChecked: 0,
    });
  }
  let pitch = FILL_PITCH;
  let lines = buildLines(pitch);
  while (lines.xs.length * lines.ys.length > MAX_GRID_NODES && pitch < 400) {
    pitch = Math.ceil(pitch * 1.3);
    lines = buildLines(pitch);
  }
  // Past the soft target, fillers keep thinning until the hard cap holds
  // (guaranteed: the mandatory-only grid already fits it).
  let widenGuard = 0;
  while (lines.xs.length * lines.ys.length > maxGridNodesHard && widenGuard < 100) {
    pitch = Math.ceil(pitch * 1.3);
    lines = buildLines(pitch);
    widenGuard += 1;
  }
  let { xs, ys } = lines;
  // Allocation gate, checked IMMEDIATELY before any node array exists and
  // AFTER the widening loops above: if the thinned grid still exceeds the
  // hard cap, fall back to the mandatory-only coordinates (already proven
  // to fit); if even those do not fit, refuse without allocating.
  if (xs.length * ys.length > maxGridNodesHard) {
    xs = mandatoryOnly;
    ys = mandatoryOnlyY;
  }
  if (xs.length * ys.length > maxGridNodesHard) {
    return finish(new Map(), new Map(), [], jobs.map((job) => job.id), {
      budgetExceeded: true,
      gridBudgetExceeded: true,
      gridNodes: 0,
      labelBudgetExceeded: false,
      labelBudgetExceededLabels: [],
      labelCandidatesChecked: 0,
      labelPreparationChecked: 0,
      labelLookupChecked: 0,
    });
  }
  const nx = xs.length;
  const ny = ys.length;
  const nodeCount = nx * ny;
  const nodeIndex = (i: number, j: number): number => j * nx + i;
  // Exact line lookup: ports and grid lines are the same numbers by
  // construction (integer origins, even sizes), so a map hit is the only
  // accepted match — no tolerance window can snap to a neighbouring line.
  const xLineOf = new Map<number, number>(xs.map((value, index) => [value, index] as const));
  const yLineOf = new Map<number, number>(ys.map((value, index) => [value, index] as const));
  const lineIndexOf = (map: ReadonlyMap<number, number>, value: number): number => map.get(value) ?? -1;
  const blocked = new Uint8Array(nodeCount);
  // Mark blocked nodes per obstacle interval (binary search), never nodes×boxes.
  const firstGreater = (values: readonly number[], bound: number): number => {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (values[mid]! <= bound) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  const lastSmaller = (values: readonly number[], bound: number): number => {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (values[mid]! < bound) low = mid + 1;
      else high = mid;
    }
    return low - 1;
  };
  for (const rect of boxObstacles) {
    const iLo = firstGreater(xs, rect.x);
    const iHi = lastSmaller(xs, rect.x + rect.width);
    const jLo = firstGreater(ys, rect.y);
    const jHi = lastSmaller(ys, rect.y + rect.height);
    for (let j = jLo; j <= jHi; j += 1) {
      for (let i = iLo; i <= iHi; i += 1) blocked[nodeIndex(i, j)] = 1;
    }
  }
  const nodeAt = (point: Vec2): number => {
    const i = lineIndexOf(xLineOf, point.x);
    const j = lineIndexOf(yLineOf, point.y);
    return i < 0 || j < 0 ? -1 : nodeIndex(i, j);
  };
  // Valid transitions, computed once: nbr[node * 4 + dir] is the neighbour or -1.
  const nbr = new Int32Array(nodeCount * 4).fill(-1);
  const linkNodes = (a: number, b: number, dirAB: number, mx: number, my: number): void => {
    if (blocked[a] === 1 || blocked[b] === 1) return;
    if (boxObstacles.some((rect) => strictlyInside(rect, mx, my))) return;
    nbr[a * 4 + dirAB] = b;
    nbr[b * 4 + (dirAB ^ 1)] = a;
  };
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      if (i + 1 < nx) linkNodes(nodeIndex(i, j), nodeIndex(i + 1, j), 0, (xs[i]! + xs[i + 1]!) / 2, ys[j]!);
      if (j + 1 < ny) linkNodes(nodeIndex(i, j), nodeIndex(i, j + 1), 2, xs[i]!, (ys[j]! + ys[j + 1]!) / 2);
    }
  }
  const nodeX = (node: number): number => xs[node % nx]!;
  const nodeY = (node: number): number => ys[(node / nx) | 0]!;

  const usedEdges = new Set<number>();
  const haloEdges = new Set<number>();
  const nodeUsed = new Uint8Array(nodeCount);
  const usedPorts = new Set<string>();
  const routes = new Map<string, Vec2[]>();
  const unrouted: string[] = [];
  const edgeKey = (a: number, b: number): number => Math.min(a, b) * nodeCount + Math.max(a, b);

  /**
   * Unit grid edges along an axis-aligned segment (both ends must be EXACTLY
   * on grid lines). Returns `undefined` for an invalid mapping — a missing
   * line or a diagonal — so callers must reject, never silently reserve
   * nothing. A zero-length segment on a line returns an empty array.
   */
  const segmentKeys = (a: Vec2, b: Vec2): number[] | undefined => {
    const i1 = lineIndexOf(xLineOf, a.x);
    const i2 = lineIndexOf(xLineOf, b.x);
    const j1 = lineIndexOf(yLineOf, a.y);
    const j2 = lineIndexOf(yLineOf, b.y);
    if (i1 < 0 || i2 < 0 || j1 < 0 || j2 < 0) return undefined;
    const keys: number[] = [];
    if (j1 === j2 && i1 !== i2) {
      for (let i = Math.min(i1, i2); i < Math.max(i1, i2); i += 1) keys.push(edgeKey(nodeIndex(i, j1), nodeIndex(i + 1, j1)));
    } else if (i1 === i2 && j1 !== j2) {
      for (let j = Math.min(j1, j2); j < Math.max(j1, j2); j += 1) keys.push(edgeKey(nodeIndex(i1, j), nodeIndex(i1, j + 1)));
    } else if (i1 !== i2 || j1 !== j2) {
      return undefined;
    }
    return keys;
  };
  /** Rows (or columns) within LANE_SPACING of a reserved middle segment cost more to run alongside. */
  const addHalo = (a: Vec2, b: Vec2): void => {
    if (Math.abs(a.y - b.y) < 1e-6) {
      for (let j = 0; j < ny; j += 1) {
        const gap = Math.abs(ys[j]! - a.y);
        if (gap < 0.5 || gap >= LANE_SPACING) continue;
        const keys = segmentKeys({ x: a.x, y: ys[j]! }, { x: b.x, y: ys[j]! });
        if (keys === undefined) continue;
        for (const key of keys) haloEdges.add(key);
      }
    } else if (Math.abs(a.x - b.x) < 1e-6) {
      for (let i = 0; i < nx; i += 1) {
        const gap = Math.abs(xs[i]! - a.x);
        if (gap < 0.5 || gap >= LANE_SPACING) continue;
        const keys = segmentKeys({ x: xs[i]!, y: a.y }, { x: xs[i]!, y: b.y });
        if (keys === undefined) continue;
        for (const key of keys) haloEdges.add(key);
      }
    }
  };

  const dist = new Float64Array(nodeCount * 4);
  const parent = new Int32Array(nodeCount * 4);
  let totalPops = 0;
  /**
   * Pops spent per edge, SHARED across every attempt of that edge
   * (strict/plain/extended lanes) and across passes: the per-edge cap is
   * one allowance per edge, never refreshed per attempt. `resetState`
   * deliberately does not clear this map.
   */
  const popsByEdge = new Map<string, number>();
  /**
   * Edges whose shared per-edge allowance is spent. Such an edge is skipped
   * by every later attempt and pass (it consumes no scene allowance) and is
   * reported unrouted in that pass, which the caller turns into a refusal.
   */
  const exhaustedEdges = new Set<string>();
  /** Scene-wide routing budget only; a per-edge cap never sets this. */
  let sceneBudgetExceeded = false;

  const headObstacles: Rect[] = [];
  const headOf = (route: readonly Vec2[]): Rect => {
    const a = route[route.length - 2]!;
    const b = route[route.length - 1]!;
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    const tail = { x: b.x - dx * 32, y: b.y - dy * 32 };
    const pad = (axis: number): number => (axis === 0 ? 12 : 0);
    return {
      x: Math.min(tail.x, b.x) - pad(dx),
      y: Math.min(tail.y, b.y) - pad(dy),
      width: Math.abs(tail.x - b.x) + 2 * pad(dx),
      height: Math.abs(tail.y - b.y) + 2 * pad(dy),
    };
  };
  interface Candidate {
    readonly route: Vec2[];
    readonly raw: Vec2[];
    readonly chain: readonly number[];
    readonly ports: readonly [Port, Port];
    /** Validated unit-edge keys per raw segment (stubs included), aligned with `raw`. */
    readonly segmentKeysList: readonly (readonly number[])[];
  }
  const routeJob = (job: RouteJob, extended: boolean, strictLanes: boolean, excluded: ReadonlySet<string> | undefined): Candidate | undefined => {
    const sourceStep = stepById.get(job.from);
    const targetStep = stepById.get(job.to);
    const sourceRect = rects.get(job.from);
    const targetRect = rects.get(job.to);
    if (sourceStep === undefined || targetStep === undefined || sourceRect === undefined || targetRect === undefined) return undefined;
    // An edge whose shared allowance is already spent is rejected BEFORE any
    // work (and before either budget counter moves): later attempts and
    // passes skip it entirely and it stays unrouted.
    if (exhaustedEdges.has(job.id) || (popsByEdge.get(job.id) ?? 0) >= maxPopsPerEdge) {
      exhaustedEdges.add(job.id);
      return undefined;
    }
    const mode = job.back ? "back" : "fwd";
    const usable = (port: Port): boolean => {
      if (usedPorts.has(port.key) || excluded?.has(port.key) === true) return false;
      if (port.extra && !extended) return false;
      // The port-to-approach stub is part of the route: its grid mapping must
      // be valid, its unit edges free, and it must never cross or end inside
      // any card (its own frame edge contact at the port point is fine).
      const approach = approachPoint(port, SRC_APPROACH);
      const stubKeys = segmentKeys(port.point, approach);
      if (stubKeys === undefined || !stubKeys.every((key) => !usedEdges.has(key))) return false;
      return !boxes.some((rect) => segmentCrossesInterior(port.point, approach, rect));
    };
    let sourcePorts = portsOf(sourceRect, sourceStep.centreSidesOnly, job.from, true).filter(usable);
    let targetPorts = portsOf(targetRect, targetStep.centreSidesOnly, job.to, true).filter(usable);
    if (job.loop) {
      sourcePorts = sourcePorts.filter((port) => port.side === "R" || port.side === "B");
      targetPorts = targetPorts.filter((port) => port.side === "T" || port.side === "L");
    }

    dist.fill(Number.POSITIVE_INFINITY);
    parent.fill(-1);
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
    // The first and last unit of a route may sit inside another lane's halo: ports are fixed.
    const dockNodes = new Set<number>(startPort.size === 0 ? [] : [...startPort.keys()].map((state) => (state / 4) | 0));
    const targetsByNode = new Map<number, { readonly port: Port; readonly inward: number }[]>();
    for (const port of targetPorts) {
      const node = nodeAt(approachPoint(port, DST_APPROACH));
      if (node < 0 || blocked[node] === 1) continue;
      const list = targetsByNode.get(node) ?? [];
      dockNodes.add(node);
      list.push({ port, inward: opposite(dirOfSide(port.side)) });
      targetsByNode.set(node, list);
    }
    if (heap.size === 0 || targetsByNode.size === 0) return undefined;

    let bestCost = Number.POSITIVE_INFINITY;
    let bestState = -1;
    let bestPort: Port | undefined;
    while (heap.size > 0) {
      const { key, value: state } = heap.pop();
      if (key > dist[state]!) continue;
      // Every later state costs at least `key`, and a target adds more: nothing can beat the best.
      if (key >= bestCost) break;
      // BOTH allowances are checked before either counter moves, so an
      // exhausted edge never consumes scene allowance. The per-edge
      // allowance is SHARED across attempts and passes (see `popsByEdge`):
      // exhaustion stops THIS edge's search only (a best route found so
      // far still counts), marks it exhausted for every later attempt and
      // pass, and never sets the scene flag; other relations keep theirs.
      const spentOnEdge = popsByEdge.get(job.id) ?? 0;
      if (spentOnEdge >= maxPopsPerEdge) {
        exhaustedEdges.add(job.id);
        break;
      }
      if (totalPops >= maxPopsTotal) {
        sceneBudgetExceeded = true;
        break;
      }
      totalPops += 1;
      popsByEdge.set(job.id, spentOnEdge + 1);
      const node = (state / 4) | 0;
      const dir = state % 4;
      // A turn right after a very short run is a jog (a 6 px step between two nearby grid lines).
      const before = parent[state]!;
      const previous = before < 0 ? -1 : (before / 4) | 0;
      const shortRun = previous >= 0 && Math.abs(nodeX(node) - nodeX(previous)) + Math.abs(nodeY(node) - nodeY(previous)) < JOG_LENGTH;
      const targets = targetsByNode.get(node);
      if (targets !== undefined) {
        for (const { port, inward } of targets) {
          const total = key + DST_APPROACH + ENTER_COST[mode][port.side] + (dir === inward ? 0 : BEND_COST + (shortRun ? JOG_COST : 0));
          if (total < bestCost) {
            bestCost = total;
            bestState = state;
            bestPort = port;
          }
        }
      }
      for (let next = 0; next < 4; next += 1) {
        if (next === opposite(dir)) continue;
        const to = nbr[node * 4 + next]!;
        if (to < 0) continue;
        const unit = edgeKey(node, to);
        if (usedEdges.has(unit)) continue;
        if (strictLanes && haloEdges.has(unit) && !dockNodes.has(node) && !dockNodes.has(to)) continue;
        const length = Math.abs(nodeX(to) - nodeX(node)) + Math.abs(nodeY(to) - nodeY(node));
        const outside = nodeX(to) > canvasWidth - 2 || nodeX(node) > canvasWidth - 2;
        const cost = key + length * (haloEdges.has(unit) ? HALO_FACTOR : 1) * (outside ? OUTSIDE_FACTOR : 1) + (next === dir ? 0 : BEND_COST + (shortRun ? JOG_COST : 0)) + (nodeUsed[to] === 1 ? NODE_REUSE_COST : 0);
        const nextState = to * 4 + next;
        if (cost < dist[nextState]!) {
          dist[nextState] = cost;
          parent[nextState] = state;
          heap.push(cost, nextState);
        }
      }
    }
    if (bestState < 0 || bestPort === undefined) return undefined;
    const chain: number[] = [];
    for (let state = bestState; state >= 0; state = parent[state]!) chain.push(state);
    chain.reverse();
    const first = startPort.get(chain[0]!)!;
    const raw: Vec2[] = [first.point];
    for (const state of chain) {
      const node = (state / 4) | 0;
      raw.push({ x: nodeX(node), y: nodeY(node) });
    }
    raw.push(bestPort.point);
    // Validate the COMPLETE geometry before it can be committed: every raw
    // segment (both stubs included) must map exactly onto grid lines and
    // must not cross any card interior. An invalid candidate is refused,
    // never reserved partially.
    const segmentKeysList: number[][] = [];
    for (let k = 0; k + 1 < raw.length; k += 1) {
      const keys = segmentKeys(raw[k]!, raw[k + 1]!);
      if (keys === undefined) return undefined;
      if (boxes.some((rect) => segmentCrossesInterior(raw[k]!, raw[k + 1]!, rect))) return undefined;
      segmentKeysList.push(keys);
    }
    return { route: simplify(raw), raw, chain, ports: [first, bestPort], segmentKeysList };
  };
  /** Reserve the COMPLETE route (port stubs included), its ports and its lane halo. */
  const commit = (job: RouteJob, candidate: Candidate): void => {
    const { raw, chain, ports, segmentKeysList } = candidate;
    usedPorts.add(ports[0].key);
    usedPorts.add(ports[1].key);
    for (let k = 0; k + 1 < raw.length; k += 1) {
      for (const key of segmentKeysList[k]!) usedEdges.add(key);
      if (k > 0 && k + 2 < raw.length) addHalo(raw[k]!, raw[k + 1]!);
    }
    for (const state of chain) nodeUsed[(state / 4) | 0] = 1;
    routes.set(job.id, candidate.route);
    headObstacles.push(headOf(candidate.route));
  };
  const labels = new Map<string, Rect>();
  const unplaced: string[] = [];
  // Label work budget: preparation (segment collection, index builds and
  // insertions), lookup traversal (lazy index walks and the own-arrowhead
  // check) and every candidate/collision check all draw on ONE scene pool,
  // and candidate/collision work also draws on the per-label allowance, so
  // the placement work itself — not just the number of candidates — is
  // bounded even when several re-routing passes run. Once the scene pool
  // is spent no further preparation, lookup, candidate or retry-pass work
  // happens. Exhaustion mid-scan keeps the best candidate found so far
  // (deterministic fallback, same scan order every run); a label with no
  // candidate by then is budget-unplaced in THAT pass. The cumulative flag
  // stays set once any pass hits a budget, whatever layout a later pass
  // selects; `labelBudgetExceededLabels` is snapshot from the SELECTED pass
  // (see the pass loop), so it only ever names labels whose selected-layout
  // failure really was a budget exhaustion.
  let labelCandidatesChecked = 0;
  let labelPreparationChecked = 0;
  let labelLookupChecked = 0;
  const labelWorkSpent = (): number => labelCandidatesChecked + labelPreparationChecked + labelLookupChecked;
  let cumulativeLabelBudgetExceeded = false;
  /** Budget-unplaced labels of the pass currently being solved (reset per pass). */
  let passBudgetLabels = new Set<string>();
  const notePassBudgetHit = (id: string): void => {
    cumulativeLabelBudgetExceeded = true;
    passBudgetLabels.add(id);
  };
  /** One preparation unit (a segment collected, or one index cell entry inserted): scene pool only. */
  const spendPrep = (): boolean => {
    if (labelWorkSpent() >= maxLabelCandidatesTotal) return false;
    labelPreparationChecked += 1;
    return true;
  };
  // Uniform-grid spatial index (64 px cells). The box index is static and
  // built once for the whole layout; segment and arrowhead indexes are
  // built once per pass (routes are final during the label phase); the
  // taken-label index starts empty each pass and is updated incrementally
  // as labels are placed, never rebuilt per label. Every insertion is
  // charged to the preparation budget, and a build that runs out midway
  // aborts (returns `undefined`) instead of doing further work.
  const CELL = 64;
  const cellRange = (rect: Rect): readonly [number, number, number, number] => [
    Math.floor(rect.x / CELL), Math.floor((rect.x + rect.width) / CELL),
    Math.floor(rect.y / CELL), Math.floor((rect.y + rect.height) / CELL),
  ];
  const insertIntoIndex = (grid: Map<string, number[]>, rect: Rect, index: number): boolean => {
    const [x0, x1, y0, y1] = cellRange(rect);
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cx = x0; cx <= x1; cx += 1) {
        if (!spendPrep()) return false;
        const key = `${cx},${cy}`;
        const cell = grid.get(key) ?? [];
        cell.push(index);
        grid.set(key, cell);
      }
    }
    return true;
  };
  const buildIndexBudgeted = (rects: readonly Rect[]): Map<string, number[]> | undefined => {
    const grid = new Map<string, number[]>();
    for (let index = 0; index < rects.length; index += 1) {
      if (!insertIntoIndex(grid, rects[index]!, index)) return undefined;
    }
    return grid;
  };
  let boxIndexCache: Map<string, number[]> | undefined;
  interface LabelContext {
    readonly boxIndex: Map<string, number[]>;
    readonly segmentIndex: Map<string, number[]>;
    readonly segments: readonly Rect[];
    readonly segmentOwners: readonly string[];
    readonly headIndex: Map<string, number[]>;
    readonly takenIndex: Map<string, number[]>;
    readonly takenRects: Rect[];
  }
  /**
   * Per-pass label preparation: collect every routed segment once (charged
   * per segment) and build the segment/arrowhead indexes once. Returns
   * `undefined` when the scene label budget runs out during preparation —
   * the caller then does no further label work in this pass.
   */
  const buildLabelContext = (): LabelContext | undefined => {
    if (boxIndexCache === undefined) {
      boxIndexCache = buildIndexBudgeted(boxes);
      if (boxIndexCache === undefined) return undefined;
    }
    const segments: Rect[] = [];
    const segmentOwners: string[] = [];
    for (const [id, route] of routes) {
      for (let k = 0; k + 1 < route.length; k += 1) {
        if (!spendPrep()) return undefined;
        const a = route[k]!;
        const b = route[k + 1]!;
        segments.push({ x: Math.min(a.x, b.x) - 1, y: Math.min(a.y, b.y) - 1, width: Math.abs(a.x - b.x) + 2, height: Math.abs(a.y - b.y) + 2 });
        segmentOwners.push(id);
      }
    }
    const segmentIndex = buildIndexBudgeted(segments);
    if (segmentIndex === undefined) return undefined;
    const headIndex = buildIndexBudgeted(headObstacles);
    if (headIndex === undefined) return undefined;
    return { boxIndex: boxIndexCache, segmentIndex, segments, segmentOwners, headIndex, takenIndex: new Map(), takenRects: [] };
  };
  /**
   * Lazy spatial lookup: yields matching rect indexes one at a time, charging
   * every visited cell and entry to the lookup budget, and stops the moment
   * the budget is spent (the caller's `spendUnit` reports the exhaustion).
   * Nothing is materialized beyond the candidate being examined.
   */
  const nearbyEntries = function* (
    grid: ReadonlyMap<string, readonly number[]>,
    query: Rect,
    spendUnit: () => boolean,
  ): Generator<number> {
    const seen = new Set<number>();
    const [x0, x1, y0, y1] = cellRange(query);
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cx = x0; cx <= x1; cx += 1) {
        if (!spendUnit()) return;
        for (const index of grid.get(`${cx},${cy}`) ?? []) {
          if (!spendUnit()) return;
          if (seen.has(index)) continue;
          seen.add(index);
          yield index;
        }
      }
    }
  };
  // Hard rule: the label centre lies on a segment of ITS OWN route and the
  // pill touches no other route, no box, no other label and no arrowhead. A
  // pill may overhang a short segment (the centre stays on it). With no such
  // spot the label is reported unplaced; it is never moved beside its edge.
  const placeLabel = (job: RouteJob, route: readonly Vec2[], ctx: LabelContext): Rect | undefined => {
    const size = job.label!;
    // Scene budget already spent: no lookup or collision work for this
    // label (and, via `solve`, for the rest of the pass).
    if (labelWorkSpent() >= maxLabelCandidatesTotal) {
      notePassBudgetHit(job.id);
      return undefined;
    }
    const ownHead = headOf(route);
    let best: { readonly box: Rect; readonly score: number } | undefined;
    let ownChecks = 0;
    let budgetHit = false;
    // One candidate/collision unit (a generated candidate, or one collision
    // comparison): false once the per-label or the scene allowance is spent.
    const spend = (): boolean => {
      if (ownChecks >= maxLabelCandidatesPerLabel || labelWorkSpent() >= maxLabelCandidatesTotal) {
        budgetHit = true;
        return false;
      }
      ownChecks += 1;
      labelCandidatesChecked += 1;
      return true;
    };
    // One lookup unit (a visited index cell or entry, or the own-arrowhead
    // check): charged to the scene pool only. A per-label exhaustion still
    // stops lookup work within one yielded entry, because the caller's
    // comparison `spend()` fails on that entry and breaks the scan.
    const spendLookup = (): boolean => {
      if (labelWorkSpent() >= maxLabelCandidatesTotal) {
        budgetHit = true;
        return false;
      }
      labelLookupChecked += 1;
      return true;
    };
    scan: for (const relaxed of [false, true]) {
      if (best !== undefined) break;
      for (let k = 0; k + 1 < route.length; k += 1) {
        const a = route[k]!;
        const b = route[k + 1]!;
        const horizontal = Math.abs(a.y - b.y) < 1e-6;
        const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        const along = horizontal ? size.width : size.height;
        if (!relaxed && length < along + 2 * margin) continue;
        if (relaxed && length < Math.min(along, 24)) continue;
        // Scan the whole segment: a pill can sit in a gap between two boxes even
        // when the segment itself runs alongside them.
        const lo = relaxed ? 0 : margin + along / 2;
        const hi = relaxed ? length : length - margin - along / 2;
        const steps = Math.max(1, Math.ceil((hi - lo) / 6));
        for (let n = 0; n <= steps; n += 1) {
          if (!spend()) break scan;
          const offset = lo + ((hi - lo) * n) / steps;
          const ratioCost = Math.abs(offset - length / 2) * 0.02;
          const centre: Vec2 = horizontal
            ? { x: Math.min(a.x, b.x) + offset, y: a.y }
            : { x: a.x, y: Math.min(a.y, b.y) + offset };
          const box: Rect = { x: centre.x - size.width / 2, y: centre.y - size.height / 2, width: size.width, height: size.height };
          const padded = inflate(box, margin);
          if (narrow ? padded.x < -OVERHANG || padded.x + padded.width > input.targetWidth - 10 + OVERHANG : padded.x < 0 || padded.x + padded.width > canvasWidth + SRC_APPROACH) continue;
          // Lazy lookups: traversal is charged per visited cell/entry and
          // stops at exhaustion; each yielded rect then costs one budgeted
          // comparison. Running out mid-candidate rejects the candidate and
          // ends the scan (no further lookup work happens).
          let rejected = false;
          for (const index of nearbyEntries(ctx.boxIndex, padded, spendLookup)) {
            if (!spend()) break scan;
            if (overlaps(boxes[index]!, padded)) { rejected = true; break; }
          }
          if (budgetHit) break scan;
          if (rejected) continue;
          for (const index of nearbyEntries(ctx.takenIndex, padded, spendLookup)) {
            if (!spend()) break scan;
            if (overlaps(ctx.takenRects[index]!, padded)) { rejected = true; break; }
          }
          if (budgetHit) break scan;
          if (rejected) continue;
          if (!spendLookup()) break scan;
          if (overlaps(ownHead, box)) continue;
          for (const index of nearbyEntries(ctx.headIndex, box, spendLookup)) {
            if (!spend()) break scan;
            if (overlaps(headObstacles[index]!, box)) { rejected = true; break; }
          }
          if (budgetHit) break scan;
          if (rejected) continue;
          for (const index of nearbyEntries(ctx.segmentIndex, box, spendLookup)) {
            if (ctx.segmentOwners[index] === job.id) continue;
            if (!spend()) break scan;
            if (overlaps(box, ctx.segments[index]!)) { rejected = true; break; }
          }
          if (budgetHit) break scan;
          if (rejected) continue;
          const score = ratioCost - Math.min(length, 600) * 0.05;
          if (best === undefined || score < best.score) best = { box, score };
        }
      }
    }
    if (budgetHit) {
      cumulativeLabelBudgetExceeded = true;
      if (best === undefined) passBudgetLabels.add(job.id);
    }
    return best?.box;
  };

  /** Key of the port a finished route starts from (or ends on). */
  const portKeyAt = (job: RouteJob, route: readonly Vec2[], end: "start" | "end"): string | undefined => {
    const point = end === "start" ? route[0] : route[route.length - 1];
    const id = end === "start" ? job.from : job.to;
    const step = stepById.get(id);
    const rect = rects.get(id);
    if (point === undefined || step === undefined || rect === undefined) return undefined;
    return portsOf(rect, step.centreSidesOnly, id, true).find((port) => port.point.x === point.x && port.point.y === point.y)?.key;
  };
  const resetState = (): void => {
    usedEdges.clear();
    haloEdges.clear();
    nodeUsed.fill(0);
    usedPorts.clear();
    routes.clear();
    unrouted.length = 0;
    headObstacles.length = 0;
    labels.clear();
    unplaced.length = 0;
  };
  /**
   * One full pass: route every edge (spaced lanes first, then plain, then the
   * overflow ports; an edge that fits none is refused, never faked), then place
   * every label against the FINAL routes.
   */
  const solve = (excludedByJob: ReadonlyMap<string, ReadonlySet<string>>): void => {
    resetState();
    passBudgetLabels = new Set<string>();
    for (const job of jobs) {
      if (sceneBudgetExceeded || exhaustedEdges.has(job.id)) {
        // Scene budget spent, or this edge's own allowance spent in an
        // earlier attempt/pass: skip it without consuming any allowance;
        // it is unrouted in this pass.
        unrouted.push(job.id);
        continue;
      }
      const excluded = excludedByJob.get(job.id);
      const candidate =
        routeJob(job, false, true, excluded) ??
        (sceneBudgetExceeded || exhaustedEdges.has(job.id) ? undefined : routeJob(job, false, false, excluded)) ??
        (sceneBudgetExceeded || exhaustedEdges.has(job.id) ? undefined : routeJob(job, true, false, excluded));
      if (candidate === undefined) unrouted.push(job.id);
      else commit(job, candidate);
    }
    const labelled = jobs.filter((job) => job.label !== undefined && routes.has(job.id)).sort((left, right) => byCodeUnit(left.id, right.id));
    if (labelled.length === 0) return;
    // Preparation for the whole label phase, charged once per pass. When
    // the scene label budget runs out during it, no further label work
    // happens in this pass: every label is budget-unplaced.
    const ctx = buildLabelContext();
    if (ctx === undefined) {
      for (const job of labelled) {
        notePassBudgetHit(job.id);
        unplaced.push(job.id);
      }
      return;
    }
    for (const job of labelled) {
      // Scene label budget spent: skip lookup and collision work entirely;
      // the label is budget-unplaced, never silently dropped.
      if (labelWorkSpent() >= maxLabelCandidatesTotal) {
        notePassBudgetHit(job.id);
        unplaced.push(job.id);
        continue;
      }
      const box = placeLabel(job, routes.get(job.id)!, ctx);
      if (box === undefined) unplaced.push(job.id);
      else {
        labels.set(job.id, box);
        // Incremental taken-label index update (charged per cell entry);
        // if the scene pool runs out here it is spent, so the partial
        // index is never queried — the loop head marks the rest.
        const inflated = inflate(box, margin);
        const takenIndex = ctx.takenRects.length;
        ctx.takenRects.push(inflated);
        insertIntoIndex(ctx.takenIndex, inflated, takenIndex);
      }
    }
  };
  // A label with no spot sends its edge to other ports on the next pass (bounded).
  const excludedByJob = new Map<string, Set<string>>();
  let best: { routes: Map<string, Vec2[]>; labels: Map<string, Rect>; unplaced: string[]; unrouted: string[]; budgetLabels: string[] } | undefined;
  const MAX_PASSES = 8;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    solve(excludedByJob);
    const score = unrouted.length * 1000 + unplaced.length;
    const bestScore = best === undefined ? Number.POSITIVE_INFINITY : best.unrouted.length * 1000 + best.unplaced.length;
    // Snapshot THIS pass's budget-unplaced labels with the layout: the
    // reported diagnostics must name the selected pass's real causes,
    // never a discarded pass's exhaustion.
    if (score < bestScore) best = { routes: new Map(routes), labels: new Map(labels), unplaced: [...unplaced], unrouted: [...unrouted], budgetLabels: [...passBudgetLabels] };
    // No retry pass once the scene label budget is spent: another pass
    // could not do a single unit of label work. The cumulative flag (set
    // in every pass) is reported from the final result below,
    // independently of which pass the selection above kept.
    if (score === 0 || sceneBudgetExceeded || labelWorkSpent() >= maxLabelCandidatesTotal) break;
    for (const id of unplaced) {
      const route = routes.get(id);
      const job = jobs.find((candidate) => candidate.id === id);
      if (route === undefined || job === undefined) continue;
      const port = portKeyAt(job, route, pass % 2 === 0 ? "end" : "start");
      if (port !== undefined) (excludedByJob.get(id) ?? excludedByJob.set(id, new Set()).get(id)!).add(port);
    }
  }
  routes.clear();
  labels.clear();
  unplaced.length = 0;
  unrouted.length = 0;
  for (const [id, route] of best!.routes) routes.set(id, route);
  for (const [id, box] of best!.labels) labels.set(id, box);
  unplaced.push(...best!.unplaced);
  unrouted.push(...best!.unrouted);

  return finish(routes, labels, unplaced, unrouted, {
    budgetExceeded: sceneBudgetExceeded,
    gridBudgetExceeded: false,
    gridNodes: nodeCount,
    // The flag is cumulative across every pass, independent of the
    // selected layout; the label list is the SELECTED pass's own
    // budget-unplaced snapshot, so a discarded pass's exhaustion never
    // misattributes a geometric failure of the selected layout.
    labelBudgetExceeded: cumulativeLabelBudgetExceeded,
    labelBudgetExceededLabels: best!.budgetLabels.filter((id) => best!.unplaced.includes(id)),
    labelCandidatesChecked,
    labelPreparationChecked,
    labelLookupChecked,
  });
}

function distanceBetween(a: Rect | undefined, b: Rect | undefined): number {
  if (a === undefined || b === undefined) return 0;
  return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)) + Math.abs(a.y + a.height / 2 - (b.y + b.height / 2));
}
