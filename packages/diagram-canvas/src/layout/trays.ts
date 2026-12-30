/**
 * Cable trays: who owns which track in the gaps between the rows and the columns of a drawing.
 *
 * #446 offers a relation the corridor between two sibling frames and lets the search pick a track
 * there, one relation at a time: the first relation takes the best line, the last ones take what
 * is left, and when nothing is left two relations end up on one line. A tray goes one step
 * further:
 * - every relation that runs along a gap owns a track on the stretch of the gap it traverses, and
 *   two relations whose stretches do not meet may reuse the same track;
 * - the tracks of a tray are ordered so that two relations cross only when their ends force them
 *   to (a fan leaves its hub nested, never as a staircase that cuts itself);
 * - the members of one semantic fan share their trunk: one track for the whole fan;
 * - relations that travel together keep as far apart as the tray lets them, up to twice the route
 *   spacing; a stretch with more relations than it holds at the route spacing tightens only the
 *   chain that has too little room, and the tray reports the gap it would need (`TrayDemand`)
 *   instead of putting two relations on one line.
 *
 * This module allocates, it never draws. It reads the trays of a placed drawing and ONE coarse
 * route per relation — the turns `routeEdges` found, whatever line it found them on — and returns,
 * per relation, the ordered `RouteGate`s `routeEdges` is then asked to honour. The polylines stay
 * the router's: a relation whose gates cannot be walked is searched again, as before.
 */
import { manhattanDistance } from "../geometry.js";
import type { RelationRef } from "@sentropic/diagram-core";

import type { Rect, Vec2 } from "../transform.js";
import { simplifyRoute, type NoTravelStrips, type RouteGate } from "./route.js";

const EPS = 1e-6;

/** What takes room out of a tray on one stretch of it only: a frame wall, a title band, a painted tab. */
export interface TrayCut {
  /** The stretch of the tray it reaches, along the tray. */
  readonly from: number;
  readonly to: number;
  /** The room it takes, across the tray, clearance included. */
  readonly lo: number;
  readonly hi: number;
}

/** A gap between two rows (horizontal) or two columns (vertical) of obstacles, or round them all. */
export interface Tray {
  /**
   * Scope, orientation and the rank of the row or column before the gap: `root:h0`, `root:v2`.
   * `root:h-1` and `root:v-1` are the outer trays before the first row and the first column; the
   * tray after the last row or column takes its rank like any other.
   */
  readonly id: string;
  /** True when the tray runs left-right: its tracks are `y` coordinates. */
  readonly horizontal: boolean;
  /** The two borders the gap lies between, on the axis it separates. */
  readonly gapLo: number;
  readonly gapHi: number;
  /** Where a track may run, ascending: the gap less its border clearance. */
  readonly bands: readonly (readonly [number, number])[];
  /** What a track must also keep clear of where its own stretch reaches it. */
  readonly cuts: readonly TrayCut[];
}

/** `bands` less the open interval `(lo, hi)`: a track may run ON the edge of what was cut. */
function subtract(bands: readonly (readonly [number, number])[], lo: number, hi: number): [number, number][] {
  const next: [number, number][] = [];
  for (const [from, to] of bands) {
    if (hi <= from + EPS || lo >= to - EPS) {
      next.push([from, to]);
      continue;
    }
    if (lo >= from - EPS) next.push([from, Math.max(from, lo)]);
    if (hi <= to + EPS) next.push([Math.min(to, hi), to]);
  }
  return next;
}

/**
 * The trays of a placed drawing: one per gap between two consecutive rows of obstacles, one per
 * gap between two consecutive columns, and — inside `bounds` — the four outer trays round them. A
 * row is a set of obstacles whose vertical extents chain; a gap narrower than twice the clearance
 * holds no track.
 *
 * `closed` strips (frame walls, complete title bands) and `solid` rectangles (painted title tabs)
 * are the `cuts` of the trays they reach: they take their own clearance out of the room of a track
 * whose stretch passes them, and of that track only. A track is one straight line: it cannot step
 * round a tab, but the next relation, on another stretch of the same tray, never sees that tab.
 */
export function discoverTrays(input: {
  readonly obstacles: readonly Rect[];
  readonly clearance: number;
  readonly closed?: NoTravelStrips;
  readonly closedClearance?: number;
  readonly solid?: readonly Rect[];
  /** Distance kept from a `solid` rectangle (`clearance` when absent). */
  readonly solidClearance?: number;
  /** The box every track stays in: the outer trays lie between it and the outermost obstacles. */
  readonly bounds?: Rect;
  /** Distance kept from the edge of `bounds` (`closedClearance` when absent). */
  readonly boundsClearance?: number;
  readonly scope?: string;
}): Tray[] {
  const scope = input.scope ?? "root";
  const pad = input.closedClearance ?? input.clearance;
  const edge = input.boundsClearance ?? pad;
  const solidPad = input.solidClearance ?? input.clearance;
  const trays: Tray[] = [];
  for (const horizontal of [true, false]) {
    const extents = input.obstacles
      .map((rect) => (horizontal ? [rect.y, rect.y + rect.height] : [rect.x, rect.x + rect.width]) as [number, number])
      .sort((left, right) => left[0] - right[0] || left[1] - right[1]);
    const ranks: [number, number][] = [];
    for (const extent of extents) {
      const last = ranks[ranks.length - 1];
      if (last !== undefined && extent[0] <= last[1] + EPS) last[1] = Math.max(last[1], extent[1]);
      else ranks.push([extent[0], extent[1]]);
    }
    if (ranks.length === 0) continue;
    const cuts: TrayCut[] = [
      ...((horizontal ? input.closed?.horizontal : input.closed?.vertical) ?? []).map((strip) => (horizontal
        ? { from: strip.x, to: strip.x + strip.width, lo: strip.y - pad, hi: strip.y + strip.height + pad }
        : { from: strip.y, to: strip.y + strip.height, lo: strip.x - pad, hi: strip.x + strip.width + pad })),
      ...(input.solid ?? []).map((rect) => (horizontal
        ? { from: rect.x - solidPad, to: rect.x + rect.width + solidPad, lo: rect.y - solidPad, hi: rect.y + rect.height + solidPad }
        : { from: rect.y - solidPad, to: rect.y + rect.height + solidPad, lo: rect.x - solidPad, hi: rect.x + rect.width + solidPad })),
    ];
    const push = (rank: number, gapLo: number, gapHi: number, bandLo: number, bandHi: number): void => {
      const bands: [number, number][] = bandHi >= bandLo - EPS ? [[bandLo, Math.max(bandLo, bandHi)]] : [];
      trays.push({
        id: `${scope}:${horizontal ? "h" : "v"}${String(rank)}`, horizontal, gapLo, gapHi, bands,
        cuts: bands.length === 0 ? [] : cuts.filter((cut) => cut.hi > bandLo + EPS && cut.lo < bandHi - EPS),
      });
    };
    if (input.bounds !== undefined) {
      const lo = horizontal ? input.bounds.y : input.bounds.x;
      if (ranks[0]![0] > lo + EPS) push(-1, lo, ranks[0]![0], lo + edge, ranks[0]![0] - input.clearance);
    }
    for (let rank = 0; rank + 1 < ranks.length; rank += 1) {
      push(rank, ranks[rank]![1], ranks[rank + 1]![0], ranks[rank]![1] + input.clearance, ranks[rank + 1]![0] - input.clearance);
    }
    if (input.bounds !== undefined) {
      const hi = horizontal ? input.bounds.y + input.bounds.height : input.bounds.x + input.bounds.width;
      const last = ranks[ranks.length - 1]!;
      if (hi > last[1] + EPS) push(ranks.length - 1, last[1], hi, last[1] + input.clearance, hi - edge);
    }
  }
  return trays;
}

/** One relation to allocate: the coarse route the router found for it, and what its ends need. */
export interface TrayRoute {
  readonly id: RelationRef;
  /** Dock to dock, orthogonal. Only its turns matter: the line of each run is what gets allocated. */
  readonly points: readonly Vec2[];
  /** Straight run kept at the start and at the end (the head of the relation, a visible shaft). */
  readonly startStub: number;
  readonly endStub: number;
  /** The semantic fan of the relation and the end its hub is on: the members share their trunk. */
  readonly fan?: { readonly key: string; readonly end: "source" | "target" };
}

/** A tray that holds more tracks than it fits at the route spacing. */
export interface TrayDemand {
  readonly tray: string;
  readonly horizontal: boolean;
  /** The gap as placed, border to border. */
  readonly gap: number;
  /** Levels of its tightest stretch: the tracks that stretch needs side by side. */
  readonly tracks: number;
  /** Pitch that stretch had to fall back to, under the route spacing. */
  readonly pitch: number;
  /** The gap that would hold `tracks` at the route spacing. */
  readonly required: number;
}

export interface TrayAllocation {
  /** The ordered gates of every relation that got its tracks; an empty list is a run with no tray to cross. */
  readonly gates: ReadonlyMap<RelationRef, readonly RouteGate[]>;
  /** Relations left to the search: their coarse route is not a sequence of turns a tray can own (a fold). */
  readonly free: readonly RelationRef[];
  readonly demands: readonly TrayDemand[];
}

interface Run {
  readonly horizontal: boolean;
  /** Coordinate of the line the run lies on, in the coarse route. */
  readonly line: number;
}

interface Planned {
  readonly route: TrayRoute;
  readonly index: number;
  readonly points: readonly Vec2[];
  readonly runs: readonly Run[];
  /** Tray of each run, `undefined` for the first and the last (the two end runs keep their dock line). */
  readonly trays: readonly (Tray | undefined)[];
  /** The route with every tray run moved to the reference line of its tray. */
  readonly normal: readonly Vec2[];
}

interface Item {
  readonly planned: Planned;
  /** Index of the run in its route. */
  readonly run: number;
  /** Stretch of the tray the run occupies, grown by what its neighbours may move. */
  readonly lo: number;
  readonly hi: number;
  /** +1 when the run goes toward larger coordinates along the tray. */
  readonly direction: number;
  readonly domain: readonly (readonly [number, number])[];
}

interface Group {
  readonly items: Item[];
  lo: number;
  hi: number;
  domain: readonly (readonly [number, number])[];
  /** Tie key: mean coarse line, then the smallest relation id. */
  readonly coarse: number;
  readonly first: string;
  track: number;
}

const byString = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/** The reference line of a tray: the middle of its widest band. */
function referenceOf(tray: Tray): number {
  let best = tray.bands[0]!;
  for (const band of tray.bands) if (band[1] - band[0] > best[1] - best[0] + EPS) best = band;
  return (best[0] + best[1]) / 2;
}

function intersect(left: readonly (readonly [number, number])[], right: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (const a of left) for (const b of right) {
    const lo = Math.max(a[0], b[0]);
    const hi = Math.min(a[1], b[1]);
    if (hi >= lo - EPS) out.push([lo, Math.max(lo, hi)]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** The corners of a route whose runs lie on `lines`, between its two docks. */
function polyline(start: Vec2, end: Vec2, runs: readonly Run[], lines: readonly number[]): Vec2[] {
  const points: Vec2[] = [start];
  for (let k = 0; k + 1 < runs.length; k += 1) {
    points.push(runs[k]!.horizontal ? { x: lines[k + 1]!, y: lines[k]! } : { x: lines[k]!, y: lines[k + 1]! });
  }
  points.push(end);
  return points;
}

/** Proper crossings of two orthogonal polylines: a horizontal and a vertical run meeting inside both. */
export function routeCrossings(left: readonly Vec2[], right: readonly Vec2[]): number {
  let count = 0;
  for (let i = 1; i < left.length; i += 1) {
    const a = left[i - 1]!, b = left[i]!;
    const aHorizontal = Math.abs(a.y - b.y) < Math.abs(a.x - b.x);
    for (let j = 1; j < right.length; j += 1) {
      const c = right[j - 1]!, d = right[j]!;
      const cHorizontal = Math.abs(c.y - d.y) < Math.abs(c.x - d.x);
      if (aHorizontal === cHorizontal) continue;
      const h = aHorizontal ? [a, b] as const : [c, d] as const;
      const v = aHorizontal ? [c, d] as const : [a, b] as const;
      const x = v[0].x, y = h[0].y;
      if (x > Math.min(h[0].x, h[1].x) + 1e-9 && x < Math.max(h[0].x, h[1].x) - 1e-9
        && y > Math.min(v[0].y, v[1].y) + 1e-9 && y < Math.max(v[0].y, v[1].y) - 1e-9) count += 1;
    }
  }
  return count;
}

/** `points` moved sideways by `delta`: every run shifts to its right hand for a positive delta. */
function offsetRoute(points: readonly Vec2[], delta: number): Vec2[] {
  const count = points.length - 1;
  const lines: { readonly horizontal: boolean; readonly at: number }[] = [];
  for (let k = 0; k < count; k += 1) {
    const a = points[k]!, b = points[k + 1]!;
    const horizontal = Math.abs(a.y - b.y) < Math.abs(a.x - b.x);
    lines.push(horizontal ? { horizontal, at: a.y + Math.sign(b.x - a.x) * delta } : { horizontal, at: a.x - Math.sign(b.y - a.y) * delta });
  }
  const out: Vec2[] = [];
  const first = lines[0]!, last = lines[count - 1]!;
  out.push(first.horizontal ? { x: points[0]!.x, y: first.at } : { x: first.at, y: points[0]!.y });
  for (let k = 0; k + 1 < count; k += 1) {
    const here = lines[k]!, next = lines[k + 1]!;
    out.push(here.horizontal ? { x: next.at, y: here.at } : { x: here.at, y: next.at });
  }
  out.push(last.horizontal ? { x: points[count]!.x, y: last.at } : { x: last.at, y: points[count]!.y });
  return out;
}

const snapUp = (domain: readonly (readonly [number, number])[], value: number): number => {
  for (const [lo, hi] of domain) if (hi >= value - EPS) return Math.max(lo, value);
  return Number.POSITIVE_INFINITY;
};
const snapDown = (domain: readonly (readonly [number, number])[], value: number): number => {
  for (let index = domain.length - 1; index >= 0; index -= 1) {
    const [lo, hi] = domain[index]!;
    if (lo <= value + EPS) return Math.min(hi, value);
  }
  return Number.NEGATIVE_INFINITY;
};
const nearest = (domain: readonly (readonly [number, number])[], value: number, lo: number, hi: number): number => {
  let best = lo;
  let distance = Number.POSITIVE_INFINITY;
  for (const [from, to] of domain) {
    const a = Math.max(from, lo), b = Math.min(to, hi);
    if (b < a - EPS) continue;
    const candidate = Math.min(Math.max(value, a), Math.max(a, b));
    if (Math.abs(candidate - value) < distance - EPS) {
      distance = Math.abs(candidate - value);
      best = candidate;
    }
  }
  return best;
};

/**
 * Allocates one track per relation and per tray it runs along.
 *
 * 1. Each run of a coarse route between its two end runs is matched to the tray it lies in. A jog
 *    inside one tray is one run of that tray. A run in no tray (across an empty cell), and one
 *    its tray has no room for at all, keep the line of the coarse route.
 * 2. Runs of one semantic fan that leave the hub together — same tray, same trunk so far — are one
 *    group: one track.
 * 3. Two groups whose stretches meet are ordered by the side that costs the fewer crossings between
 *    their relations, counted on the whole routes with one moved a hair to its left, then to its
 *    right: two relations that travel together keep the same side all the way, and part without
 *    crossing whenever their ends allow it. Contradictory preferences are dropped weakest first.
 * 4. Each group takes the lowest level free of the groups it meets, above the ones it is preferred
 *    under: a short relation reuses the level a longer one left. The levels order the groups that
 *    meet; each group then sits between the lowest and the highest track that order leaves it, as
 *    far along as it is deep in its own chain — a chain spreads evenly over its room, up to
 *    `spread` between two tracks. A chain with too little room at `spacing` is tightened, alone,
 *    and the tray says so (`TrayDemand`).
 */
export function allocateTrays(input: {
  readonly trays: readonly Tray[];
  readonly routes: readonly TrayRoute[];
  readonly spacing: number;
  /** Pitch two tracks of one stretch take when the tray has the room (twice `spacing` when absent). */
  readonly spread?: number;
}): TrayAllocation {
  const { trays, spacing } = input;
  const spread = Math.max(spacing, input.spread ?? 2 * spacing);
  const reference = new Map<Tray, number>(trays.filter((tray) => tray.bands.length > 0).map((tray) => [tray, referenceOf(tray)]));
  const trayOf = (run: Run): Tray | undefined =>
    trays.find((tray) => tray.horizontal === run.horizontal && tray.bands.length > 0 && run.line > tray.gapLo - EPS && run.line < tray.gapHi + EPS);

  const gates = new Map<RelationRef, readonly RouteGate[]>();
  const free: RelationRef[] = [];
  const planned: Planned[] = [];
  const routes = [...input.routes].sort((left, right) => byString(left.id, right.id));
  for (const route of routes) {
    const points = simplifyRoute(route.points);
    if (points.length < 2) {
      free.push(route.id);
      continue;
    }
    const runs: Run[] = [];
    let orthogonal = true;
    for (let k = 1; k < points.length; k += 1) {
      const a = points[k - 1]!, b = points[k]!;
      const horizontal = Math.abs(a.y - b.y) <= EPS;
      if (!horizontal && Math.abs(a.x - b.x) > EPS) orthogonal = false;
      runs.push({ horizontal, line: horizontal ? a.y : a.x });
    }
    // Two consecutive runs of one direction are a fold: nothing a tray can own.
    if (!orthogonal || runs.some((run, k) => k > 0 && run.horizontal === runs[k - 1]!.horizontal)) {
      free.push(route.id);
      continue;
    }
    // A run between two turns that lies in no tray (across an empty cell) keeps the line the search gave it.
    const runTrays = runs.map((run, k) => (k === 0 || k === runs.length - 1 ? undefined : trayOf(run)));
    // A jog inside one tray — two of its tracks joined by a step across the gap — is one run of that tray.
    for (;;) {
      let jog = -1;
      for (let k = 2; k + 2 < runs.length && jog < 0; k += 1) {
        if (runTrays[k - 1] !== undefined && runTrays[k - 1] === runTrays[k + 1]) jog = k;
      }
      if (jog < 0) break;
      runs.splice(jog, 2);
      runTrays.splice(jog, 2);
    }
    if (runs.length <= 2) {
      gates.set(route.id, []);
      continue;
    }
    const lines = runs.map((run, k) => (runTrays[k] === undefined ? run.line : reference.get(runTrays[k]!)!));
    const normal = polyline(points[0]!, points[points.length - 1]!, runs, lines);
    // A run that collapses on the reference lines (a jog inside one tray) cannot be ordered.
    if (normal.some((point, k) => k > 0 && manhattanDistance(point, normal[k - 1]!) <= EPS)) {
      free.push(route.id);
      continue;
    }
    planned.push({ route, index: planned.length, points, runs, trays: runTrays, normal });
  }

  // ---- items ------------------------------------------------------------------------------
  const margin = spacing / 2;
  const itemsOf = new Map<Tray, Item[]>();
  const itemAt = new Map<string, Item>();
  for (const plan of planned) {
    const last = plan.runs.length - 1;
    const start = plan.points[0]!, end = plan.points[plan.points.length - 1]!;
    const runTrays = plan.trays as (Tray | undefined)[];
    const build = (): Item[] => {
      const own: Item[] = [];
      for (let k = 1; k < last; k += 1) {
        const tray = runTrays[k];
        if (tray === undefined) continue;
        const a = plan.normal[k]!, b = plan.normal[k + 1]!;
        const from = tray.horizontal ? a.x : a.y, to = tray.horizontal ? b.x : b.y;
        // A neighbouring run that lies in a tray may still move across it: the stretch covers that tray.
        const reach = (neighbour: number, at: number): [number, number] => {
          const other = runTrays[neighbour];
          return other === undefined ? [at, at] : [other.gapLo, other.gapHi];
        };
        const before = reach(k - 1, from), after = reach(k + 1, to);
        const lo = Math.min(before[0], after[0]), hi = Math.max(before[1], after[1]);
        let domain: readonly (readonly [number, number])[] = tray.bands;
        for (const cut of tray.cuts) if (cut.to > lo + EPS && cut.from < hi - EPS) domain = subtract(domain, cut.lo, cut.hi);
        const hold = (dock: number, stub: number): void => {
          const line = plan.runs[k]!.line;
          domain = intersect(domain, [line >= dock ? [dock + stub, Number.POSITIVE_INFINITY] : [Number.NEGATIVE_INFINITY, dock - stub]]);
        };
        if (k - 1 === 0) hold(tray.horizontal ? start.y : start.x, plan.route.startStub);
        if (k + 1 === last) hold(tray.horizontal ? end.y : end.x, plan.route.endStub);
        own.push({ planned: plan, run: k, lo: lo - margin, hi: hi + margin, direction: Math.sign(to - from), domain });
      }
      return own;
    };
    // A run its tray has no room for at all (a tab across the whole gap) keeps its coarse line too.
    let own = build();
    if (own.some((item) => item.domain.length === 0)) {
      for (const item of own) if (item.domain.length === 0) runTrays[item.run] = undefined;
      own = build().filter((item) => item.domain.length > 0);
    }
    for (const item of own) {
      const tray = runTrays[item.run]!;
      (itemsOf.get(tray) ?? itemsOf.set(tray, []).get(tray)!).push(item);
      itemAt.set(`${String(plan.index)}#${String(item.run)}`, item);
    }
  }

  // ---- fans: one group per trunk -----------------------------------------------------------
  const groupOf = new Map<Item, Group>();
  const groupsOf = new Map<Tray, Group[]>();
  const newGroup = (tray: Tray, items: Item[]): Group => {
    const group: Group = {
      items, lo: Math.min(...items.map((item) => item.lo)), hi: Math.max(...items.map((item) => item.hi)),
      domain: items.reduce<readonly (readonly [number, number])[]>((domain, item) => intersect(domain, item.domain), [[Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]]),
      coarse: items.reduce((sum, item) => sum + item.planned.runs[item.run]!.line, 0) / items.length,
      first: items.map((item) => String(item.planned.route.id)).sort(byString)[0]!,
      track: Number.NaN,
    };
    for (const item of items) groupOf.set(item, group);
    (groupsOf.get(tray) ?? groupsOf.set(tray, []).get(tray)!).push(group);
    return group;
  };
  /** The run of a fan member `depth` runs away from its hub, if it is a tray run. */
  const fanItem = (plan: Planned, depth: number): Item | undefined => {
    const last = plan.runs.length - 1;
    const run = plan.route.fan!.end === "source" ? 1 + depth : last - 1 - depth;
    return run >= 1 && run <= last - 1 ? itemAt.get(`${String(plan.index)}#${String(run)}`) : undefined;
  };
  const fans = new Map<string, Planned[]>();
  for (const plan of planned) {
    if (plan.route.fan === undefined) continue;
    const hub = plan.route.fan.end === "source" ? plan.points[0]! : plan.points[plan.points.length - 1]!;
    const key = `${plan.route.fan.key}\u0000${plan.route.fan.end}\u0000${String(hub.x)},${String(hub.y)}`;
    (fans.get(key) ?? fans.set(key, []).get(key)!).push(plan);
  }
  for (const key of [...fans.keys()].sort(byString)) {
    // Members that share the trunk so far and enter the same tray next keep sharing it.
    let bundles: Planned[][] = [fans.get(key)!];
    for (let depth = 0; bundles.length > 0; depth += 1) {
      const next: Planned[][] = [];
      for (const bundle of bundles) {
        const byTray = new Map<Tray, Planned[]>();
        for (const plan of bundle) {
          const item = fanItem(plan, depth);
          if (item === undefined) continue;
          const tray = plan.trays[item.run];
          if (tray === undefined) continue;
          (byTray.get(tray) ?? byTray.set(tray, []).get(tray)!).push(plan);
        }
        for (const [tray, members] of byTray) {
          if (members.length < 2) continue;
          const items = members.map((plan) => fanItem(plan, depth)!);
          const domain = items.reduce<readonly (readonly [number, number])[]>((all, item) => intersect(all, item.domain), [[Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]]);
          if (domain.length === 0) continue;
          newGroup(tray, items);
          next.push(members);
        }
      }
      bundles = next;
    }
  }
  for (const [tray, items] of itemsOf) {
    for (const item of items) if (!groupOf.has(item)) newGroup(tray, [item]);
  }

  // ---- order ------------------------------------------------------------------------------
  // The side a relation keeps of another one, from their whole routes: `plus` crossings with the
  // second moved to its right hand, `minus` with it moved to its left.
  const sides = new Map<number, { readonly plus: number; readonly minus: number }>();
  const sideOf = (first: Planned, second: Planned): { readonly plus: number; readonly minus: number } => {
    const key = first.index * planned.length + second.index;
    let found = sides.get(key);
    if (found === undefined) {
      found = { plus: routeCrossings(first.normal, offsetRoute(second.normal, 0.01)), minus: routeCrossings(first.normal, offsetRoute(second.normal, -0.01)) };
      sides.set(key, found);
    }
    return found;
  };
  /** True when a positive offset moves the run of `item` toward larger tray coordinates. */
  const growsWithPlus = (item: Item, horizontal: boolean): boolean => (horizontal ? item.direction > 0 : item.direction < 0);
  /** Crossings between the relations of two groups when `upper` takes the smaller coordinate. */
  const costAbove = (upper: Group, lower: Group, horizontal: boolean): number => {
    let total = 0;
    for (const a of upper.items) for (const b of lower.items) {
      if (a.planned === b.planned) continue;
      if (a.planned.index < b.planned.index) {
        const side = sideOf(a.planned, b.planned);
        total += growsWithPlus(b, horizontal) ? side.plus : side.minus;
      } else {
        const side = sideOf(b.planned, a.planned);
        total += growsWithPlus(a, horizontal) ? side.minus : side.plus;
      }
    }
    return total;
  };

  const demands: TrayDemand[] = [];
  const failed = new Set<Item>();
  for (const tray of trays) {
    const groups = groupsOf.get(tray);
    if (groups === undefined) continue;
    const tie = (left: Group, right: Group): number => left.coarse - right.coarse || byString(left.first, right.first);
    groups.sort(tie);
    const meets = (left: Group, right: Group): boolean => Math.min(left.hi, right.hi) - Math.max(left.lo, right.lo) > EPS;
    // Preferences between groups whose stretches meet, strongest first; one that would close a cycle is dropped.
    const edges: { readonly above: number; readonly below: number; readonly weight: number }[] = [];
    for (let i = 0; i < groups.length; i += 1) for (let j = i + 1; j < groups.length; j += 1) {
      if (!meets(groups[i]!, groups[j]!)) continue;
      // Rooms that do not overlap leave no choice: the group whose room is lower stays lower.
      const roomI = groups[i]!.domain, roomJ = groups[j]!.domain;
      if (roomI.length > 0 && roomJ.length > 0) {
        if (roomI[roomI.length - 1]![1] <= roomJ[0]![0] + EPS) { edges.push({ above: i, below: j, weight: Number.POSITIVE_INFINITY }); continue; }
        if (roomJ[roomJ.length - 1]![1] <= roomI[0]![0] + EPS) { edges.push({ above: j, below: i, weight: Number.POSITIVE_INFINITY }); continue; }
      }
      const weight = costAbove(groups[j]!, groups[i]!, tray.horizontal) - costAbove(groups[i]!, groups[j]!, tray.horizontal);
      if (weight > 0) edges.push({ above: i, below: j, weight });
      else if (weight < 0) edges.push({ above: j, below: i, weight: -weight });
    }
    edges.sort((left, right) => right.weight - left.weight || left.above - right.above || left.below - right.below);
    const below: number[][] = groups.map(() => []);
    const reaches = (from: number, to: number): boolean => {
      const seen = new Set<number>([from]);
      const stack = [from];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (current === to) return true;
        for (const next of below[current]!) if (!seen.has(next)) { seen.add(next); stack.push(next); }
      }
      return false;
    };
    const pending = groups.map(() => 0);
    /** Weight of the kept preference "first above second", by `first * count + second`. */
    const kept = new Map<number, number>();
    for (const edge of edges) {
      if (reaches(edge.below, edge.above)) continue;
      below[edge.above]!.push(edge.below);
      pending[edge.below]! += 1;
      kept.set(edge.above * groups.length + edge.below, edge.weight);
    }
    const sequence: number[] = [];
    const ready = groups.map((_, index) => index).filter((index) => pending[index] === 0);
    while (ready.length > 0) {
      ready.sort((left, right) => left - right);
      const current = ready.shift()!;
      sequence.push(current);
      for (const next of below[current]!) {
        pending[next]! -= 1;
        if (pending[next] === 0) ready.push(next);
      }
    }

    // ---- tracks: one stretch of meeting groups at a time ------------------------------------
    // 1. Levels. Two groups whose stretches meet take two levels; two that never meet may share
    //    one. Each group takes the lowest level free of the groups it meets, above the ones it is
    //    preferred under: the tray fills like a comb, and a short relation reuses the level a
    //    longer one left.
    // 2. Tracks. The levels order the groups that meet; each group then sits between the lowest
    //    and the highest track that order leaves it, as far along as it is deep in its own chain:
    //    a chain spreads evenly over its room, up to `spread` between two tracks, and only the
    //    chain that has too little room is tightened.
    const stretchOf = groups.map((_, index) => index);
    const find = (index: number): number => (stretchOf[index] === index ? index : (stretchOf[index] = find(stretchOf[index]!)));
    for (let i = 0; i < groups.length; i += 1) for (let j = i + 1; j < groups.length; j += 1) {
      if (meets(groups[i]!, groups[j]!)) stretchOf[find(j)] = find(i);
    }
    let worstPitch = spacing;
    let mostTracks = 0;
    for (const root of [...new Set(sequence.map((index) => find(index)))]) {
      let members = sequence.filter((index) => find(index) === root);
      for (;;) {
        const level = new Map<number, number>();
        for (const member of members) {
          const taken = new Set<number>();
          let floor = 0;
          for (const [other, at] of level) {
            if (!meets(groups[other]!, groups[member]!)) continue;
            taken.add(at);
            if (kept.has(other * groups.length + member)) floor = Math.max(floor, at + 1);
          }
          let mine = floor;
          while (taken.has(mine)) mine += 1;
          level.set(member, mine);
        }
        const rank = new Map(members.map((member, index) => [member, index]));
        const ordered = [...members].sort((left, right) => level.get(left)! - level.get(right)! || rank.get(left)! - rank.get(right)!);
        const lowers = new Map<number, number[]>(ordered.map((member) => [member, []]));
        const uppers = new Map<number, number[]>(ordered.map((member) => [member, []]));
        for (let i = 0; i < ordered.length; i += 1) for (let j = i + 1; j < ordered.length; j += 1) {
          const low = ordered[i]!, high = ordered[j]!;
          if (level.get(low) === level.get(high) || !meets(groups[low]!, groups[high]!)) continue;
          lowers.get(high)!.push(low);
          uppers.get(low)!.push(high);
        }
        /** The lowest track of every member at `pitch`, or the first member with no room. */
        const lowest = (pitch: number): Map<number, number> | number => {
          const at = new Map<number, number>();
          for (const member of ordered) {
            let floor = Number.NEGATIVE_INFINITY;
            for (const other of lowers.get(member)!) floor = Math.max(floor, at.get(other)! + pitch);
            const value = snapUp(groups[member]!.domain, floor);
            if (!Number.isFinite(value)) return member;
            at.set(member, value);
          }
          return at;
        };
        let pitch = spacing;
        let low = lowest(pitch);
        if (typeof low === "number") {
          const tight = lowest(EPS);
          if (typeof tight === "number") {
            // No pitch makes room for this one where the order puts it: the search keeps its relations.
            for (const item of groups[tight]!.items) failed.add(item);
            members = members.filter((member) => member !== tight);
            if (members.length === 0) break;
            continue;
          }
          let feasible = EPS;
          let infeasible = spacing;
          for (let step = 0; step < 24; step += 1) {
            const mid = (feasible + infeasible) / 2;
            if (typeof lowest(mid) === "number") infeasible = mid;
            else feasible = mid;
          }
          pitch = feasible;
          low = lowest(pitch) as Map<number, number>;
        }
        const high = new Map<number, number>();
        for (let index = ordered.length - 1; index >= 0; index -= 1) {
          const member = ordered[index]!;
          let ceiling = Number.POSITIVE_INFINITY;
          for (const other of uppers.get(member)!) ceiling = Math.min(ceiling, high.get(other)! - pitch);
          high.set(member, Math.max(low.get(member)!, snapDown(groups[member]!.domain, ceiling)));
        }
        const below = new Map<number, number>();
        for (const member of ordered) below.set(member, Math.max(0, ...lowers.get(member)!.map((other) => below.get(other)! + 1)));
        const above = new Map<number, number>();
        for (let index = ordered.length - 1; index >= 0; index -= 1) {
          const member = ordered[index]!;
          above.set(member, Math.max(0, ...uppers.get(member)!.map((other) => above.get(other)! + 1)));
        }
        for (const member of ordered) {
          const group = groups[member]!;
          const lowAt = low.get(member)!, highAt = high.get(member)!;
          const chain = below.get(member)! + above.get(member)!;
          const slack = highAt - lowAt;
          const used = Math.min(slack, Math.max(0, spread - pitch) * chain);
          let track = nearest(group.domain, lowAt + (slack - used) / 2 + (chain === 0 ? 0 : (used * below.get(member)!) / chain), lowAt, highAt);
          for (const other of lowers.get(member)!) {
            if (track < groups[other]!.track + pitch - EPS) track = snapUp(group.domain, groups[other]!.track + pitch);
          }
          group.track = Math.min(track, highAt);
        }
        const depth = Math.max(...ordered.map((member) => level.get(member)!)) + 1;
        if (pitch < worstPitch - EPS) {
          worstPitch = pitch;
          mostTracks = depth;
        } else if (pitch <= worstPitch + EPS) mostTracks = Math.max(mostTracks, depth);
        break;
      }
    }
    if (worstPitch < spacing - EPS) {
      demands.push({
        tray: tray.id, horizontal: tray.horizontal, gap: tray.gapHi - tray.gapLo, tracks: mostTracks, pitch: worstPitch,
        // What the tightest chain is short of, step by step: its room also depends on the straight
        // runs its relations keep at their ends, which the pitch it was left with accounts for.
        required: tray.gapHi - tray.gapLo + (mostTracks - 1) * (spacing - worstPitch),
      });
    }
  }

  for (const plan of planned) {
    const list: RouteGate[] = [];
    for (let k = 1; k < plan.runs.length - 1; k += 1) {
      const item = itemAt.get(`${String(plan.index)}#${String(k)}`);
      const tray = plan.trays[k];
      // A run with no tray, or one its tray found no room for, keeps the line of the coarse route.
      if (item === undefined || tray === undefined || failed.has(item)) list.push({ horizontal: plan.runs[k]!.horizontal, track: plan.runs[k]!.line });
      else list.push({ horizontal: tray.horizontal, track: groupOf.get(item)!.track, tray: tray.id });
    }
    gates.set(plan.route.id, list);
  }
  return { gates, free: free.sort(byString), demands };
}
