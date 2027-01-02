import type { EntityRef, RelationRef } from "@sentropic/diagram-core";
import { clamp, clampToRect, expandRect, intervalOverlap, manhattanDistance, normaliseRect, polylineIntersectsRect, polylineLength, rectCenter, rectContainsRect, rectFromPoints, rectsIntersect, rectUnion, segmentBounds, segmentDistance } from '../geometry.js';
import { centeredLabelBox, pad, placePackedLabel } from '../layout/labels.js';
import { resolveConnectorHead, type SceneEdgeHead } from '../layout/connectorHead.js';
import { fullSharesSegment, LexHeap, routeEdges, routesConflict } from '../layout/route.js';
import type { Rect, Vec2 } from '../transform.js';
import { connectorCornerBounds, paintedConnectorPoints, simplifyElbowPoints } from './connectorPath.js';

interface LabelConnector {
  readonly occurrence: string;
  readonly combCarrier?: string | undefined;
  readonly pairKey?: string;
  readonly points: readonly Vec2[];
  readonly strokeWidth: number;
  readonly cornerRadius: number;
  readonly head?: SceneEdgeHead;
  readonly headInput?: Omit<Parameters<typeof resolveConnectorHead>[0], 'points'>;
  readonly within?: Rect;
  readonly fixed?: true;
}

const horizontalAxes = { along: "x", cross: "y", span: "width", depth: "height" } as const;
const verticalAxes = { along: "y", cross: "x", span: "height", depth: "width" } as const;

export function straightRuns(points: readonly Vec2[], verticalFirst = false) {
  return points.slice(1).flatMap((b, index) => {
    const a = points[index]!;
    if (a.x !== b.x && a.y !== b.y) return [];
    const horizontal = a.y === b.y && (!verticalFirst || a.x !== b.x);
    const axes = horizontal ? horizontalAxes : verticalAxes;
    const start = a[axes.along], end = b[axes.along];
    return [{ horizontal, axes, axis: a[axes.cross], lo: Math.min(start, end), hi: Math.max(start, end) }];
  });
}

function segmentBoxes(polyline: readonly Vec2[]): Rect[] {
  return polyline.slice(1).map((b, index) => segmentBounds(polyline[index]!, b));
}

function connectorInk(connector: LabelConnector) {
  const { points, cornerRadius, head } = connector;
  const painted = paintedConnectorPoints(points, cornerRadius, head?.pullbackWorld);
  const corners = connectorCornerBounds(points, cornerRadius);
  const strokes = segmentBoxes(painted);
  // First-paint clearance gates measure against the unrounded elbow segments
  // (`points`) as well as the rounded paint, so foreign obstacles must reserve
  // the corner pocket between `enter`/`exit` and the unrounded vertex too.
  const rawStrokes = segmentBoxes(simplifyElbowPoints(points));
  const halfStroke = connector.strokeWidth / 2;
  const obstacles = padBoxes([...strokes, ...rawStrokes, ...corners], halfStroke);
  return { connector, painted, strokes, rawStrokes, corners, halfStroke, obstacles };
}

type ConnectorInk = ReturnType<typeof connectorInk>;

// Bound paint-time routing across the scene and per label so one unroutable
// edge cannot starve the rest of the scene, while keeping total work bounded.
const SCENE_DETOUR_GRID_CELLS = 8_000_000;
const LABEL_DETOUR_GRID_CELLS = 1_500_000;
const MAX_SINGLE_DETOUR_CELLS = 350_000;
const OUTER_FALLBACK_GRID_CELLS = 350_000;

// Half a CSS px: zoom-scaled label boxes carry float noise of this order
// against the route coordinates they were placed on (owner 03/12).
const ON_PATH_TOLERANCE_PX = 0.5;

function elbowInset({ connector, halfStroke }: ConnectorInk): number {
  // At the midpoint a quadratic elbow cuts a quarter of its radius into
  // the corner, on top of the shaft thickness.
  return halfStroke + connector.cornerRadius / 4;
}

function uncoveredCombSegments(segments: readonly Rect[], ownSegments: readonly Rect[]): Rect[] {
  return segments.filter(segment => !ownSegments.some(own =>
    (own.width === 0 || own.height === 0) && own.x <= segment.x && own.y <= segment.y
    && own.x + own.width >= segment.x + segment.width && own.y + own.height >= segment.y + segment.height));
}

function padBoxes(boxes: readonly Rect[], margin: number): Rect[] {
  return boxes.map(box => pad(box, margin));
}

export function connectorHeadBoxes({ head }: { readonly head?: { readonly box: Rect } }): Rect[] {
  return head === undefined ? [] : [head.box];
}

function otherConnectorInk(route: ConnectorInk, other: ConnectorInk): readonly Rect[] {
  const { combCarrier } = route.connector;
  if (combCarrier === undefined || other.connector.combCarrier !== combCarrier) return other.obstacles;
  // Only the coincident straight track of a comb can sit under its pill.
  const strokes = uncoveredCombSegments(other.strokes, route.strokes);
  const rawStrokes = uncoveredCombSegments(other.rawStrokes, route.rawStrokes);
  return padBoxes([...strokes, ...rawStrokes, ...other.corners], other.halfStroke);
}

/** Pack centred pills on existing routes, spread parallel banks into one lane
 * per pill, try detours, then keep the measured on-route slot. */
export function placeSceneLinkLabels<T extends { readonly occurrence: string; readonly box: Rect; readonly leader?: readonly Vec2[] }>(
  labels: readonly T[], connectors: readonly LabelConnector[], shapes: readonly Rect[],
  margin: number, pillPadding: number,
  options: {
    readonly limit?: Rect | undefined;
    readonly routeSpacing?: number | undefined;
    readonly nominalFrame?: Rect | undefined;
  } = {},
) {
  const { limit, routeSpacing = 0, nominalFrame } = options;
  const routes = new Map(connectors.map(connector => [connector.occurrence, connectorInk(connector)]));
  const pills = labels.map(label => ({ ...label, box: pad(label.box, pillPadding) }));
  const pending = [...pills].sort((a, b) => b.box.width - a.box.width);
  const taken: Rect[] = [];
  const placed = new Map<string, Omit<T, "leader"> & { readonly leader?: readonly Vec2[]; readonly onRoute?: true }>();
  const rerouted = new Map<string, LabelConnector>();
  const place = (label: T, route: ConnectorInk, others: readonly ConnectorInk[], room?: Rect, occupied = taken) => {
    const entry = { id: label.occurrence, route: route.painted, size: label.box, centered: true,
      ...(room === undefined ? {} : { limit: room }) };
    const ink = others.flatMap(other => otherConnectorInk(route, other));
    const blockers = [...shapes, ...[route, ...others].flatMap(({ connector }) => connectorHeadBoxes(connector))];
    return placePackedLabel(entry, [...blockers, ...ink], occupied, margin)
      ?? placePackedLabel(entry, [...blockers, ...padBoxes(ink, margin)], occupied, 0);
  };
  const othersFor = (route: ConnectorInk) => [...routes.values()].filter(other => other !== route);
  const insideColumn = (box: Rect) => limit === undefined
    || (box.x >= limit.x && box.x + box.width <= limit.x + limit.width);
  const keep = (label: T, box: Rect, route?: ConnectorInk) => {
    if (route) {
      routes.set(label.occurrence, route);
      rerouted.set(label.occurrence, route.connector);
    }
    const { leader: _leader, ...rest } = label;
    taken.push(box);
    placed.set(label.occurrence, { ...rest, box, onRoute: true });
  };
  for (const label of pending) {
    const route = routes.get(label.occurrence);
    if (route === undefined) continue;
    const others = othersFor(route);
    const placement = place(label, route, others, limit)
      ?? (limit === undefined ? undefined : place(label, route, others));
    if (placement !== undefined) keep(label, placement.box);
  }
  const spreadBanks = () => {
    if (placed.size >= pending.length) return;
    for (const bank of parallelLabelBanks(pending, routes)) {
      if (bank.every(({ label }) => placed.has(label.occurrence))) continue;
      const ids = new Set(bank.map(({ label }) => label.occurrence));
      const others = [...routes.values()].filter(({ connector }) => !ids.has(connector.occurrence));
      const previousBoxes = new Set(bank.map(({ label }) => placed.get(label.occurrence)?.box));
      const occupied = taken.filter(box => !previousBoxes.has(box));
      const blockers = [...shapes, ...padBoxes(occupied, margin)];
      const replacements = spreadParallelRoutes(bank, margin, routeSpacing);
      if (replacements === undefined) continue;
      const placements: Rect[] = [];
      for (const [index, route] of replacements.entries()) {
        const label = bank[index]!.label;
        const { connector, strokes, corners, halfStroke } = route;
        if (!insideColumn(rectFromPoints(connector.points)!)) break;
        const neighbours = [...others, ...replacements.filter(other => other !== route)];
        if (neighbours.some(other => other.connector.pairKey === connector.pairKey
          ? routesConflict(connector.points, other.connector.points)
          : fullSharesSegment(connector.points, other.connector.points))) break;
        if (blockers.some(box => strokes.some(stroke => rectsIntersect(box, stroke))
          || corners.some(corner => rectsIntersect(box, pad(corner, halfStroke))))) break;
        const placement = place(label, route, neighbours, undefined, [...occupied, ...placements]);
        if (placement === undefined || !insideColumn(placement.box)) break;
        placements.push(placement.box);
      }
      if (placements.length !== bank.length) continue;
      taken.splice(0, taken.length, ...occupied);
      for (const [index, { label }] of bank.entries()) {
        keep(label, placements[index]!, replacements[index]);
      }
    }
  };
  spreadBanks();
  // If a dock already turns in a narrow track, try the tighter grid first.
  // Every detour is checked against the actual rounded paint in either grid.
  const tightDocks = [...routes.values()].some(route => {
    const { points, cornerRadius } = route.connector;
    if (cornerRadius === 0 || points.length < 3) return false;
    const inset = elbowInset(route);
    return segmentDistance(points[0]!, points[1]!) < inset || segmentDistance(points.at(-2)!, points.at(-1)!) < inset;
  });
  let sceneRemainingCells = SCENE_DETOUR_GRID_CELLS;
  for (const label of pending) {
    if (sceneRemainingCells <= 0) break;
    if (placed.has(label.occurrence)) continue;
    const route = routes.get(label.occurrence);
    if (route === undefined || route.connector.fixed || route.connector.combCarrier !== undefined) continue;
    const others = othersFor(route);
    const samePairCount = route.connector.pairKey === undefined ? 0
      : others.filter(other => other.connector.pairKey === route.connector.pairKey).length;
    // Dense parallel channels multiply A* conflict checks across every leg.
    const workFactor = samePairCount <= 3 ? 1 : 2 * samePairCount;
    let labelRemaining = Math.min(
      MAX_SINGLE_DETOUR_CELLS,
      Math.floor(Math.min(sceneRemainingCells, LABEL_DETOUR_GRID_CELLS) / workFactor),
    );
    for (const reserveCorner of [!tightDocks, tightDocks]) {
      if (sceneRemainingCells <= 0 || labelRemaining <= 0) break;
      if (!reserveCorner && route.connector.cornerRadius === 0) continue;
      const clearance = reserveCorner ? elbowInset(route) : route.halfStroke;
      const trialBudget = { remainingCells: labelRemaining };
      const replacement = routeThroughPill(label, route, others, shapes, taken, margin, routeSpacing, clearance, trialBudget, limit, nominalFrame);
      const spent = labelRemaining - trialBudget.remainingCells;
      labelRemaining = trialBudget.remainingCells;
      sceneRemainingCells -= spent * workFactor;
      if (replacement === undefined) continue;
      keep(label, replacement.box, replacement.route);
      break;
    }
  }
  // REQ-R7-33: every link label sits centred on its own path. A label the
  // detours could not seat is spread onto a lane of its own bank where that
  // is possible, and otherwise keeps its measured on-route slot: it never
  // moves beside its path behind a leader line.
  spreadBanks();
  for (const label of pending) {
    if (placed.has(label.occurrence)) continue;
    const route = routes.get(label.occurrence);
    if (route === undefined || route.painted.length === 0) continue;
    const { box } = label;
    const centre = rectCenter(box);
    // Centred on a straight run of the painted path. A diagonal sample is a
    // rounded turn, never a run a pill may sit on. Zoom-scaled boxes carry
    // float noise an exact comparison would read as « off the path », so the
    // centre is accepted within the half-pixel tolerance (owner 03/12).
    const onPath = straightRuns(route.painted).some(({ axes, axis, lo, hi }) => {
      const along = centre[axes.along];
      return Math.abs(centre[axes.cross] - axis) <= ON_PATH_TOLERANCE_PX
        && along >= lo - ON_PATH_TOLERANCE_PX && along <= hi + ON_PATH_TOLERANCE_PX;
    });
    const others = othersFor(route);
    const foreign = foreignObstacles(route, others);
    // Keep the measured slot only when it is centred on the path and clears
    // the other connectors and the pills already placed.
    if (onPath && ![...foreign, ...taken].some(rect => rectsIntersect(rect, box))) {
      keep(label, box);
      continue;
    }
    // The measured slot can sit past the painted end of its own run (a
    // phone-zoom arrowhead reserves the tail of the arrival shaft) or cover
    // a parallel neighbour. Slide the pill onto the straight runs of its
    // own painted path — never onto another connector — so the centre
    // returns onto the path instead of the label being dropped.
    const slid = slideOntoOwnPath(label, route, shapes, [...foreign, ...taken]);
    if (slid !== undefined) {
      keep(label, slid);
      continue;
    }
    // Last resort: the measured on-route slot. Saturated phone scenes keep
    // pills that still cover a neighbour's ink (documented limit).
    if (onPath) keep(label, box);
  }
  return { labels: pills.flatMap(label => placed.get(label.occurrence) ?? []), rerouted };
}

/** Ink of every other connector, held `FOREIGN_CLEARANCE_PX` away: the first
 * paint invariants require that much between a pill and a foreign shaft. */
const FOREIGN_CLEARANCE_PX = 4;

function foreignObstacles(route: ConnectorInk, others: readonly ConnectorInk[]): readonly Rect[] {
  const ink = others.flatMap(other => padBoxes(otherConnectorInk(route, other), FOREIGN_CLEARANCE_PX));
  const heads = padBoxes(others.flatMap(({ connector }) => connectorHeadBoxes(connector)), FOREIGN_CLEARANCE_PX);
  return [...ink, ...heads];
}

/** Slide a pill onto the straight runs of its own painted path, preferring
 * positions clear of every shape over ones that only clear the other
 * connectors and the pills already placed. On the run the centre already
 * lies along, the candidates keep the pill as close to its measured slot as
 * the run allows; on the path's other runs the pill takes the run's nearest
 * point, then its middle. */
function slideOntoOwnPath<T extends { readonly box: Rect }>(
  label: T, route: ConnectorInk, shapes: readonly Rect[], blockers: readonly Rect[],
): Rect | undefined {
  const { box } = label;
  const centre = rectCenter(box);
  const candidates: Rect[] = [];
  const push = (x: number, y: number) => {
    const candidate = centeredLabelBox({ x, y }, box);
    if (!candidates.some(seen => seen.x === candidate.x && seen.y === candidate.y)) candidates.push(candidate);
  };
  for (const { horizontal, axes, axis, lo, hi } of straightRuns(route.painted, true)) {
    const cross = centre[axes.cross];
    const along = Math.abs(cross - axis) <= ON_PATH_TOLERANCE_PX
      ? centre[axes.along] : (lo + hi) / 2;
    const span = box[axes.span];
    const add = (at: number) => horizontal ? push(at, axis) : push(axis, at);
    const half = span / 2;
    if (hi - lo >= span) add(Math.min(Math.max(along, lo + half), hi - half));
    add(clamp(along, lo, hi));
    add((lo + hi) / 2);
  }
  const clear = (obstacles: readonly Rect[]) => candidates.find(candidate => !obstacles.some(rect => rectsIntersect(rect, candidate)));
  return clear([...shapes, ...blockers]) ?? clear(blockers);
}

interface ParallelLabelRoute<T> {
  readonly label: T;
  readonly route: ConnectorInk;
  readonly start: Vec2;
  readonly end: Vec2;
  readonly lane: number;
  readonly verticalExit: boolean;
  readonly direction: number;
}

function parallelLabelBanks<T extends { readonly occurrence: string }>(labels: readonly T[], routes: ReadonlyMap<string, ConnectorInk>) {
  const banks = new Map<string, ParallelLabelRoute<T>[]>();
  for (const label of labels) {
    const route = routes.get(label.occurrence);
    if (route === undefined) continue;
    const { pairKey, combCarrier, fixed, within, points } = route.connector;
    if (pairKey === undefined || combCarrier !== undefined || fixed || within !== undefined) continue;
    const elbow = simplifyElbowPoints(points);
    if (elbow.length !== 4) continue;
    const [start, first, second, end] = elbow as [Vec2, Vec2, Vec2, Vec2];
    const verticalExit = start.x === first.x;
    const along = verticalExit ? "y" : "x";
    const across = verticalExit ? "x" : "y";
    if (start[across] !== first[across] || end[across] !== second[across] || first[along] !== second[along]) continue;
    const outward = first[along] - start[along];
    const arrival = second[along] - end[along];
    if (outward * arrival <= 0) continue;
    const direction = Math.sign(outward);
    const key = `${pairKey}|${verticalExit}|${direction}`;
    const bank = banks.get(key) ?? [];
    bank.push({ label, route, start, end, lane: direction * first[along], verticalExit, direction });
    banks.set(key, bank);
  }
  return [...banks.values()].filter(bank => bank.length > 1).map(bank => bank.sort((a, b) => a.lane - b.lane));
}

/**
 * Fan a bank of parallel U routes out into one lane per pill. Every lane is
 * driven by its own pill: the run through the lane is as long as the pill's
 * cross-axis span plus the clearance on both sides, so a pill centred on that
 * run clears its neighbours by `margin` on each side.
 *
 * Lanes run from the docks outward (the last lane lies beyond the drawing),
 * and the first lane must sit outside every dock's turn plus the arrowhead,
 * so no lane ever crosses an outgoing shaft. `undefined` when the dock order
 * cannot be preserved: the caller then leaves the bank as it is.
 */
function spreadParallelRoutes<T extends { readonly box: Rect }>(
  bank: readonly ParallelLabelRoute<T>[], margin: number, routeSpacing: number,
): ConnectorInk[] | undefined {
  const { verticalExit, direction, start, end } = bank[0]!;
  const across = (point: Vec2) => verticalExit ? point.x : point.y;
  const outward = (point: Vec2) => direction * (verticalExit ? point.y : point.x);
  const point = (across: number, outward: number): Vec2 =>
    verticalExit ? { x: across, y: direction * outward } : { x: direction * outward, y: across };
  const centre = (across(start) + across(end)) / 2;
  let radius = -Infinity, halfStroke = -Infinity, headRoom = -Infinity, outerDock = -Infinity;
  for (const segment of bank) {
    const { route } = segment;
    radius = Math.max(radius, route.connector.cornerRadius);
    halfStroke = Math.max(halfStroke, route.halfStroke);
    headRoom = Math.max(headRoom, route.connector.head?.lengthWorld ?? 0);
    outerDock = Math.max(outerDock, outward(segment.start), outward(segment.end));
  }
  const firstTurn = outerDock + headRoom + radius + routeSpacing;
  let leftTrack = centre - routeSpacing;
  let rightTrack = centre + routeSpacing;
  let lane = firstTurn;
  let leftDock = Infinity, rightDock = -Infinity;
  const routes: ConnectorInk[] = [];
  for (const [index, { label, route, start, end }] of bank.entries()) {
    const fromLeft = across(start) < across(end);
    const left = fromLeft ? start : end;
    const right = fromLeft ? end : start;
    if (across(left) >= leftDock || across(right) <= rightDock) return undefined;
    leftDock = across(left);
    rightDock = across(right);
    leftTrack = Math.min(leftDock, leftTrack);
    rightTrack = Math.max(rightDock, rightTrack);
    const halfLane = (verticalExit ? label.box.height : label.box.width) / 2 + margin + halfStroke;
    lane += halfLane;
    const turn = firstTurn + routeSpacing * (bank.length - 1 - index);
    const join = [left, point(leftDock, turn), point(leftTrack, turn), point(leftTrack, lane),
      point(rightTrack, lane), point(rightTrack, turn), point(rightDock, turn), right];
    const points = simplifyElbowPoints(fromLeft ? join : join.reverse());
    const { head: previousHead, ...connector } = route.connector;
    const head = connector.headInput === undefined ? undefined : resolveConnectorHead({ ...connector.headInput, points });
    if (previousHead !== undefined && head === undefined) return undefined;
    routes.push(connectorInk({ ...connector, points, ...(head === undefined ? {} : { head }) }));
    lane += halfLane;
    leftTrack -= routeSpacing;
    rightTrack += routeSpacing;
  }
  return routes;
}

/** Reserve a clear slot as a router obstacle and dock two route legs on
 * opposite sides of it. The straight join through the slot carries the pill. */
function routeThroughPill(
  label: { readonly box: Rect }, route: ConnectorInk, others: readonly ConnectorInk[],
  shapes: readonly Rect[], taken: readonly Rect[], margin: number, routeSpacing: number, clearance: number,
  trialBudget: { remainingCells: number }, limit?: Rect, nominalFrame?: Rect,
): { readonly route: ConnectorInk; readonly box: Rect } | undefined {
  const ink = others.flatMap(other => otherConnectorInk(route, other));
  const heads = others.flatMap(({ connector }) => connectorHeadBoxes(connector));
  const blockers = [...shapes, ...padBoxes(taken, margin)];
  const pillBlockers = [...blockers, ...heads, ...ink];
  const drawing = pillBlockers.reduce(rectUnion, label.box);
  const { box } = label;
  const outside = 2 * margin + route.halfStroke;
  const seeds = (["x", "y"] as const).flatMap(axis => {
    const span = axis === "x" ? "width" : "height";
    return [{ ...box, [axis]: drawing[axis] - box[span] - outside },
      { ...box, [axis]: drawing[axis] + drawing[span] + outside }];
  });
  // For a nominal frame, try lanes that cost the least framing area first.
  const frameArea = (slot: Rect): number => {
    const frame = rectUnion(drawing, slot);
    return frame.width * frame.height;
  };
  const distance = (slot: Rect): number => manhattanDistance(slot, box);
  seeds.sort((a, b) => (nominalFrame === undefined ? 0 : frameArea(a) - frameArea(b)) || distance(a) - distance(b));
  const { connector } = route;
  const { pairKey, headInput, within } = connector;
  const points = simplifyElbowPoints(connector.points);
  if (points.length < 2) return undefined;
  const roomSlots = (room: Rect | undefined, gap: number): readonly [Rect, ...Rect[]] => {
    const first = clearSceneLabels([label], [], pillBlockers, gap, 0, undefined, room)[0]!.box;
    if (nominalFrame === undefined || room === undefined) return [first];
    const extras = clearSceneLabels([0.25, 0.5, 0.75].map(fraction => ({
      box: { ...box, x: room.x + room.width * fraction - box.width / 2, y: room.y + (room.height - box.height) / 2 },
    })), [], [...pillBlockers, first], gap, 0, undefined, room)
      .map(({ box: candidate }) => candidate)
      .sort((a, b) => distance(a) - distance(b));
    return [first, ...extras];
  };
  const room = within ?? nominalFrame ?? limit;
  const [inside, ...alternatives] = roomSlots(room, margin);
  const start = points[0]!, end = points.at(-1)!;
  const direction = (a: Vec2, b: Vec2): Vec2 => ({ x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) });
  const startExit = direction(start, points[1]!);
  const endExit = direction(end, points.at(-2)!);
  if (Math.abs(startExit.x) + Math.abs(startExit.y) !== 1 || Math.abs(endExit.x) + Math.abs(endExit.y) !== 1) return undefined;
  const approachLength = segmentDistance(end, points.at(-2)!);
  const headRoom = connector.head === undefined ? 0 : connector.head.lengthWorld + connector.cornerRadius + 1;
  const endStubLength = Math.max(
    approachLength >= headRoom ? headRoom : 0,
    Math.min(approachLength, connector.strokeWidth + 1e-6),
  );
  const departureLength = segmentDistance(start, points[1]!);
  const startStubLength = Math.min(departureLength, connector.strokeWidth + 1e-6);
  const phoneSlots = within === undefined || limit === undefined ? [] : clearSceneLabels(
    [-1, 1, -2, 2].map(offset => ({ box: { ...box, y: box.y + offset * (box.height + margin) } })),
    [], [...pillBlockers, inside], margin, 0, undefined, within,
  ).map(({ box }) => box);
  const samePair = others.filter(other => pairKey !== undefined && other.connector.pairKey === pairKey)
    .map(other => other.connector.points);
  const routeBounds = rectFromPoints(points)!;
  const allowance = Math.max(180, 4 * box.height, 2 * connector.cornerRadius, 2 * clearance);
  // With many obstacles across the whole diagram or nominal frame, scope the
  // routing grid to a local bypass corridor instead of a full-diagram grid.
  const useLocalRoom = blockers.length >= 24;
  const expandLocalRoom = (seed: Rect): Rect => {
    const initial = pad(seed, allowance);
    const bypassPad = Math.max(100, box.height + 2 * (margin + clearance + routeSpacing));
    let room = initial;
    for (const blocker of blockers) {
      if (rectsIntersect(initial, blocker)) room = rectUnion(room, pad(blocker, bypassPad));
    }
    return room;
  };
  const intersectRect = (a: Rect, b: Rect): Rect | undefined => {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const right = Math.min(a.x + a.width, b.x + b.width), bottom = Math.min(a.y + a.height, b.y + b.height);
    return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : undefined;
  };
  const slotId = "pill" as EntityRef;
  const firstId = "source" as RelationRef, secondId = "target" as RelationRef;
  const reservedRoutes = others.map(other => other.connector.points);
  const reservedPairRoutes = new Map([["", samePair]]);
  const trySlots = (slots: readonly Rect[], enclose?: Rect, budget: { remainingCells: number } = trialBudget):
    { readonly route: ConnectorInk; readonly box: Rect } | undefined => {
    for (const slot of slots) {
      const area = pad(slot, margin);
      if (enclose !== undefined && !rectContainsRect(enclose, area)) continue;
      if (pillBlockers.some(blocker => rectsIntersect(area, blocker))) continue;
      const scopeRoom = useLocalRoom && (enclose === undefined || enclose === nominalFrame);
      const localRoom = scopeRoom ? expandLocalRoom(rectUnion(routeBounds, area)) : undefined;
      const searchRoom = enclose === undefined ? localRoom
        : localRoom === undefined ? enclose : (intersectRect(enclose, localRoom) ?? enclose);
      const routingRoom = searchRoom === undefined ? undefined : pad(searchRoom, clearance);
      const routingBlockers = routingRoom === undefined ? blockers
        : blockers.filter(blocker => rectsIntersect(routingRoom, blocker));
      const rects = new Map(routingBlockers.map((rect, index) => [String(index) as EntityRef, rect]));
      rects.set(slotId, area);
      const scope = searchRoom === undefined ? {} : { within: searchRoom };
      const centre = rectCenter(slot);
      const blocked = [0, 0];
      for (const axis of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
        const extent = axis.x === 0 ? area.height / 2 : area.width / 2;
        const sign = Math.sign((end.x - start.x) * axis.x + (end.y - start.y) * axis.y) || 1;
        for (const forward of [sign, -sign]) {
          if (budget.remainingCells === 0) return undefined;
          const exit = { x: axis.x * forward, y: axis.y * forward };
          const entry = { x: -exit.x, y: -exit.y };
          const dock = (dir: Vec2) => ({ x: centre.x + dir.x * extent, y: centre.y + dir.y * extent });
          const outcome = routeEdges({
            rects, clearance, routeSpacing: Math.max(1, routeSpacing), reservedRoutes, reservedPairRoutes,
            requireComplete: true, trialBudget: budget,
            requests: [
              { id: firstId, pairKey: "", start, startExit, startStubLength, end: dock(entry), endExit: entry, passable: new Set(), ...scope },
              { id: secondId, pairKey: "", start: dock(exit), startExit: exit, end, endExit, endStubLength, passable: new Set(), ...scope },
            ],
          });
          if (outcome.obstructed.length > 0 || outcome.escaped.length > 0) {
            if (outcome.escaped.length === 0 && outcome.obstructed.length === 1) {
              const index = outcome.obstructed[0] === firstId ? 0 : 1;
              blocked[index] = blocked[index]! + 1;
            }
            continue;
          }
          const first = outcome.routes.get(firstId)!, second = outcome.routes.get(secondId)!;
          if (routesConflict(first, second)) continue;
          const points = simplifyElbowPoints([...first, ...second]);
          if (samePair.some(other => routesConflict(points, other))) continue;
          const head = headInput === undefined ? undefined : resolveConnectorHead({ ...headInput, points });
          if (head !== undefined && (rectsIntersect(head.box, slot)
            || taken.some(box => rectsIntersect(box, head.box))
            || others.some(other => other.connector.head !== undefined && rectsIntersect(other.connector.head.box, head.box)))) continue;
          const { head: _head, ...previous } = connector;
          const candidate = connectorInk({ ...previous, points, ...(head === undefined ? {} : { head }) });
          if (candidate.corners.some(corner => blockers.some(box => rectsIntersect(pad(corner, route.halfStroke), box)))) continue;
          return { route: candidate, box: slot };
        }
      }
      // If all 4 directions fail solely on one far-away endpoint under corner
      // clearance, that endpoint cannot exit at this clearance on any slot.
      if (clearance > route.halfStroke && [start, end].some((point, index) => blocked[index] === 4
        && !rectsIntersect(area, pad({ ...point, width: 0, height: 0 }, clearance + routeSpacing)))) {
        return undefined;
      }
    }
    return undefined;
  };
  const frame = within ?? nominalFrame;
  const primary = trySlots([inside, ...alternatives, ...phoneSlots, ...seeds], frame);
  if (primary !== undefined || frame === undefined || frame === nominalFrame) return primary;
  const outer = nominalFrame;
  const outerRoom = outer ?? limit;
  const rawOuter = clearance > 0
    ? [...roomSlots(outerRoom, margin + clearance), ...roomSlots(outerRoom, margin)]
    : roomSlots(outerRoom, margin);
  const outerSlots: Rect[] = [];
  const overlapsHalf = (a: Rect, b: Rect): boolean => {
    const overlap = intersectRect(a, b);
    if (overlap === undefined) return false;
    return overlap.width * overlap.height >= 0.5 * Math.min(a.width * a.height, b.width * b.height);
  };
  for (const slot of [...rawOuter].sort((a, b) => Math.round(distance(a) / 32) - Math.round(distance(b) / 32))) {
    if (!outerSlots.some(kept => overlapsHalf(kept, slot))) outerSlots.push(slot);
  }
  const outerCap = Math.min(trialBudget.remainingCells, OUTER_FALLBACK_GRID_CELLS);
  const outerBudget = { remainingCells: outerCap };
  const escapedResult = trySlots([...outerSlots, ...seeds], outer, outerBudget);
  trialBudget.remainingCells -= outerCap - outerBudget.remainingCells;
  return escapedResult;
}

export function routeBounds(route: readonly Vec2[], cornerRadius: number, extra: number): Rect[] {
  return padBoxes([...segmentBoxes(route), ...connectorCornerBounds(route, cornerRadius)], extra);
}

interface LabelBox {
  readonly box: Rect;
  readonly leader?: readonly Vec2[];
}

interface LabelRoute {
  readonly occurrence: string;
  readonly points: readonly Vec2[];
  readonly paintPoints: readonly Vec2[];
  readonly extraMargin: number;
  readonly leaderClearance?: number | undefined;
  readonly combCarrier?: string | undefined;
}

function paintedStrokeBoxes(route: LabelRoute) {
  return padBoxes(segmentBoxes(route.paintPoints), route.extraMargin);
}

function leaderObstacles(route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[]) {
  return [...shapes, ...routes.filter(other => other !== route)
    .flatMap(paintedStrokeBoxes)];
}

export function blockedLabelLeader(
  leader: readonly Vec2[], route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[], zoom: number,
): boolean {
  const a = leader[0]!, b = leader.at(-1)!;
  return segmentDistance(a, b) * zoom > 5.01
    || leaderObstacles(route, routes, shapes).some(box => polylineIntersectsRect(leader, box));
}

function subtractTrack(ranges: readonly (readonly [number, number])[], start: number, end: number): [number, number][] {
  const remaining: [number, number][] = [];
  for (const [lo, hi] of ranges) {
    if (end <= lo || start >= hi) remaining.push([lo, hi]);
    else {
      if (lo < start) remaining.push([lo, start]);
      if (end < hi) remaining.push([end, hi]);
    }
  }
  return remaining;
}

function combBranches(route: LabelRoute, other: LabelRoute): Rect[] {
  const own = segmentBoxes(route.paintPoints);
  const branches = segmentBoxes(other.paintPoints).flatMap(segment => {
    const vertical = segment.width === 0;
    if (!vertical && segment.height !== 0) return [segment];
    const { along, cross, span, depth } = vertical ? verticalAxes : horizontalAxes;
    let ranges: [number, number][] = [[segment[along], segment[along] + segment[span]]];
    for (const track of own) {
      if (track[cross] !== segment[cross] || track[depth] !== 0) continue;
      const start = track[along];
      ranges = subtractTrack(ranges, start, start + track[span]);
    }
    return ranges.map(([lo, hi]) => ({ ...segment, [along]: lo, [span]: hi - lo }));
  });
  return padBoxes(branches, other.extraMargin);
}

/** Seat a repaired pill using only the already-painted connector geometry. */
export function placeFixedRouteLabel<T extends LabelBox & { readonly occurrence: string; readonly onRoute?: true }>(
  choices: readonly T[], route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[],
  zoom: number, cornerRadius: number, minClearance: number,
  headsAndPills: readonly Rect[], retained = false, leaderLimit = Infinity, requireCalloutClearance = false,
  originalLeaderLength?: number,
): T | undefined {
  const neighbours = routes.filter(other => other !== route);
  const neighbourInk = neighbours.map(other => routeBounds(other.points, cornerRadius, other.extraMargin));
  const foreign = neighbourInk.flat();
  const own = routeBounds(route.points, cornerRadius, route.extraMargin);
  const pack = (box: Rect, path: readonly Vec2[], obstacles: readonly Rect[], clearance: number,
    accepts?: (box: Rect) => boolean, centered = true) =>
    placePackedLabel({ id: route.occurrence, route: path, size: box, centered },
      obstacles, [], clearance, clearance, accepts)?.box;
  const onRouteInk = route.combCarrier === undefined ? foreign : neighbours.flatMap((other, i) =>
    route.combCarrier === other.combCarrier ? combBranches(route, other) : neighbourInk[i]!);
  // Heads and pills are also in shapes. In the relaxed R7 pass they need extra padding.
  const requireClearance = route.leaderClearance !== undefined;
  const protect = (clearance: number) => !requireClearance ? shapes
    : shapes.concat(padBoxes(headsAndPills, Math.max(5, minClearance) - clearance));
  const obstacles = protect(minClearance).concat(onRouteInk);
  const relaxedBlockers = protect(0.25);
  const runs = straightRuns(route.paintPoints);
  const halfShaft = polylineLength(route.paintPoints) / 2;
  const leavesInk = (box: Rect) => runs.some(({ axes, axis, lo, hi }) => {
    const start = box[axes.along];
    const end = start + box[axes.span];
    const cross = box[axes.cross];
    return lo + minClearance <= start && end <= hi - minClearance
      && axis >= cross && axis <= cross + box[axes.depth];
  }) && polylineLength(route.paintPoints, box) <= halfShaft;
  const seatShaft = (clearance: number, blockers: readonly Rect[], slide = false) => {
    for (const choice of choices) {
      // No translation can fit the pill if every visible run is too short.
      if (!runs.some(({ axes, lo, hi }) =>
        choice.box[axes.span] <= Math.min(hi - lo - 2 * minClearance, halfShaft) + 1e-6)) continue;
      for (const centered of slide ? [false] : [true, false]) {
        const box = pack(choice.box, route.paintPoints, blockers, clearance, leavesInk, centered);
        if (box) return { ...choice, box, onRoute: true as const };
      }
    }
    return undefined;
  };
  const onRoute = seatShaft(minClearance, obstacles) ?? (!requireClearance ? undefined
    : seatShaft(0.25, [...relaxedBlockers, ...padBoxes(onRouteInk, minClearance - 0.25)], true));
  if (onRoute) return onRoute;
  const leaderBlockers = leaderObstacles(route, routes, shapes);
  const startGap = route.extraMargin + (route.leaderClearance ?? 0.5);
  const beside = (blockers: readonly Rect[], limit = 40, anchorBlockers = leaderBlockers) => {
    let best: T | undefined;
    let bestGap = Math.min(limit, leaderLimit) / zoom;
    for (const choice of choices) {
      for (const { horizontal, axes, axis, lo: start, hi: end } of runs) {
        const { along, cross, span: length, depth } = axes;
        const point = (at: number, normal: number) => horizontal ? { x: at, y: normal } : { x: normal, y: at };
        const span = choice.box[length];
        const across = choice.box[depth] / 2;
        const band = bestGap + 2 * across + 0.5;
        const reach = segmentBounds(point(start - span, axis - band), point(end + span, axis + band));
        const local = blockers.filter(box => rectsIntersect(box, reach));
        const tracks = anchorBlockers.filter(box => rectsIntersect(box, reach));
        for (const side of [-1, 1]) {
          const gaps = new Set([startGap]);
          for (const box of local) {
            const gap = (side > 0 ? box[cross] + box[depth] - axis : axis - box[cross]) + 0.5;
            if (gap > startGap && gap < bestGap) gaps.add(gap);
          }
          const enters = (box: Rect) => side > 0 ? box[cross] - axis : axis - box[cross] - box[depth];
          const cuts = tracks.filter(box => enters(box) + box[depth] >= 0).sort((a, b) => enters(a) - enters(b));
          let spans: [number, number][] = start < end ? [[start, end]] : [];
          let cut = 0;
          gapsLoop: for (const gap of [...gaps].sort((left, right) => left - right)) {
            if (gap >= bestGap) break;
            // Increasing the gap can only take away possible leader anchors.
            while (cuts[cut] && enters(cuts[cut]!) <= gap && spans.length) {
              const box = cuts[cut++]!;
              const left = box[along] - 0.25;
              spans = subtractTrack(spans, left, left + box[length] + 0.5);
            }
            if (!spans.length) break;
            const endAxis = axis + side * gap;
            const labelAxis = endAxis + side * across;
            for (const slide of [0, span / 2 - 0.25]) {
              for (const [lo, hi] of spans) {
                const box = pack(choice.box,
                  [point(lo - slide, labelAxis), point(hi + slide, labelAxis)], local, 0.25);
                if (!box) continue;
                const anchor = clamp(box[along] + span / 2, lo, hi);
                best = { ...choice, box, leader: [point(anchor, axis), point(anchor, endAxis)] };
                bestGap = gap;
                break gapsLoop;
              }
            }
          }
        }
      }
    }
    return best;
  };
  const paddedInk = [...relaxedBlockers, ...padBoxes(foreign, minClearance), ...own];
  const requireClearCallout = requireClearance || requireCalloutClearance;
  let clear = requireClearCallout ? undefined : beside([...relaxedBlockers, ...own]);
  // A short callout with full shaft clearance takes precedence.
  if (requireClearCallout || (clear && polylineLength(clear.leader) * zoom <= 8)) {
    clear = beside(paddedInk, clear ? 8 : undefined) ?? clear;
  }
  if (clear || !retained) return clear;
  const [callout] = attachPortraitLabels(choices.slice(0, 1), routes, relaxedBlockers, minClearance, cornerRadius, undefined, "clear");
  if (callout?.leader && !shapes.some(box => rectsIntersect(box, callout.box))) return callout;
  // An existing callout on a comb may start from the shared shaft. Its
  // siblings still block the leader wherever their routes branch away.
  if (route.combCarrier !== undefined && originalLeaderLength !== undefined) {
    const anchorBlockers = shapes.concat(neighbours.flatMap(other => other.combCarrier === route.combCarrier
      ? combBranches(route, other) : paintedStrokeBoxes(other)));
    return beside(paddedInk, originalLeaderLength, anchorBlockers);
  }
}

/** Keep portrait pills on their carrier where there is room for the pill and
 * visible shaft. A leader joins a nearby clear pill to a crowded carrier. */
export function attachPortraitLabels<T extends LabelBox & { readonly occurrence: string }>(
  labels: readonly T[], routes: readonly LabelRoute[], shapes: readonly Rect[],
  clearance: number, cornerRadius: number, limit?: Rect, requireLeader: boolean | "clear" = false,
  precomputedRouteObstacles?: readonly (readonly Rect[])[], maxSearchPops?: number,
): T[] {
  const obstacles = shapes.map(normaliseRect);
  // Callers racing many trial placements against the same routes pass the
  // per-route bounds once instead of recomputing them on every trial.
  const routeObstacles = precomputedRouteObstacles
    ?? routes.map(route => routeBounds(route.points, cornerRadius, route.extraMargin));
  const taken: Rect[] = [];
  return labels.map(label => {
    const index = routes.findIndex(route => route.occurrence === label.occurrence);
    const route = routes[index];
    if (route === undefined) return label;
    const foreign = [...obstacles, ...routeObstacles.filter((_, i) => i !== index).flat(), ...taken];
    const { box } = label;
    const straights = straightRuns(route.paintPoints);
    const shaft = polylineLength(route.paintPoints);
    const canCoverShaft = (candidate: Rect) => {
      let covered = 0;
      for (const { axes, axis, lo, hi } of straights) {
        const cross = candidate[axes.cross];
        const crossSize = candidate[axes.depth];
        if (axis < cross || axis > cross + crossSize) continue;
        const start = candidate[axes.along];
        covered += Math.max(0, intervalOverlap(lo, hi, start, start + candidate[axes.span]));
      }
      return covered > 0 && covered < shaft / 2;
    };
    if (!requireLeader && (limit === undefined || rectContainsRect(limit, box)) &&
        !foreign.some(shape => rectsIntersect(shape, expandRect(box, clearance))) &&
        canCoverShaft(box)) {
      taken.push(box);
      return label;
    }
    const placement = requireLeader ? undefined : placePackedLabel({
      id: label.occurrence, route: route.paintPoints, size: box, ...(limit === undefined ? {} : { limit }),
    }, foreign, [], clearance, clearance, canCoverShaft);
    if (placement !== undefined) {
      taken.push(placement.box);
      return { ...label, box: placement.box };
    }
    const cleared = searchLabelClearance(label, [...foreign, ...routeObstacles[index]!], clearance, limit, true, maxSearchPops);
    taken.push(cleared.box);
    const leader = portraitLabelLeader(route.paintPoints, cleared.box, foreign, requireLeader);
    return leader === undefined ? cleared : { ...cleared, leader };
  });
}

/**
 * Leader from the nearest paint sample of a route to a cleared label box.
 * `"clear"` mode keeps only anchors whose leader crosses no foreign
 * obstacle; other modes keep the least obstructed anchor. Returns
 * `undefined` when no anchor qualifies or the box touches the route.
 * Extracted so callers racing both modes over one cleared box (the
 * automatic-grid callout fallback) share a single clearance search.
 */
export function portraitLabelLeader(
  paintPoints: readonly Vec2[], box: Rect, foreign: readonly Rect[], mode: boolean | "clear",
): readonly Vec2[] | undefined {
  const centre = rectCenter(box);
  let leader: readonly Vec2[] | undefined;
  let distance = Infinity;
  let obstructed = true;
  for (const [index, b] of paintPoints.slice(1).entries()) {
    const a = paintPoints[index]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) continue;
    const projected = ((centre.x - a.x) * dx + (centre.y - a.y) * dy) / lengthSquared;
    // Rounded turns are sampled in paintPoints. Attach at a curve sample
    // instead of interpolating on a chord that may lie off the paint.
    const t = dx !== 0 && dy !== 0 ? Number(projected >= 0.5) : clamp(projected, 0, 1);
    const anchor = { x: a.x + t * dx, y: a.y + t * dy };
    const end = clampToRect(anchor, box);
    const gap = segmentDistance(anchor, end);
    const path = [anchor, end];
    const crossesObstacle = foreign.some(shape => polylineIntersectsRect(path, shape));
    if (mode === "clear" && crossesObstacle) continue;
    if ((crossesObstacle && !obstructed) || (crossesObstacle === obstructed && gap >= distance)) continue;
    distance = gap;
    obstructed = crossesObstacle;
    leader = path;
  }
  return leader === undefined || distance === 0 ? undefined : leader;
}

/** Keep measured label sizes and routes; move only labels whose paint would
 * cover a connector. The same deterministic placement is used by both hosts.
 * When `limit` is set (narrow phone column, defect A F1), candidates outside
 * it are never taken: a clear candidate outside it steps toward the inside
 * instead of placing, so the label stays in the column or keeps its
 * on-segment placement (clear of node blockers by layout) when nothing
 * inside clears. */
export function clearSceneLabels<T extends LabelBox>(
  labels: readonly T[], routes: readonly (readonly Vec2[])[], shapes: readonly Rect[], clearance: number,
  cornerRadius = 0, routeExtraMargins?: readonly number[], limit?: Rect,
): T[] {
  const bounds = shapes.map(normaliseRect);
  for (let r = 0; r < routes.length; r++) {
    bounds.push(...routeBounds(routes[r]!, cornerRadius, Math.max(0, routeExtraMargins?.[r] ?? 0)));
  }
  return labels.map(label => searchLabelClearance(label, bounds, clearance, limit));
}

function searchLabelClearance<T extends LabelBox>(
  label: T, bounds: Rect[], clearance: number, limit?: Rect, allowVerticalOverflow = false, maxPops?: number,
): T {
  // Normalise each obstacle once, rather than allocating two rectangles for
  // every candidate/obstacle pair during the search. Use these same bounds
  // for candidate generation, including persisted negative extents.
  const { box } = label;
  const rightmost = limit === undefined ? Infinity : limit.x + Math.max(0, limit.width - box.width);
  const inside = (x: number, y: number): boolean => limit === undefined || (x >= limit.x &&
    (allowVerticalOverflow ? x <= rightmost : y >= limit.y &&
      x + box.width <= limit.x + limit.width && y + box.height <= limit.y + limit.height));
  const startX = allowVerticalOverflow && limit !== undefined
    ? Math.min(Math.max(box.x, limit.x), rightmost) : box.x;
  const pending = new LexHeap();
  // Numeric visited keys: the sweep adds thousands of positions on dense
  // scenes, and string keys dominated its cost. Same exact float equality.
  const visited = new Map<number, Set<number>>([[startX, new Set([box.y])]]);
  pending.push(Math.abs(startX - box.x), box.y, startX);
  const add = (x: number, y: number) => {
    if (!inside(x, y)) return;
    let ys = visited.get(x);
    if (ys === undefined) visited.set(x, ys = new Set());
    if (ys.has(y)) return;
    ys.add(y);
    pending.push(Math.abs(x - box.x) + Math.abs(y - box.y), y, x);
  };
  // Normalised padded-box spans, hoisted out of the pop loop: the area at a
  // choice is the box span shifted to the choice, padded by the clearance.
  const padW = box.width + 2 * clearance, padH = box.height + 2 * clearance;
  const spanX = padW < 0 ? padW : 0, spanW = Math.abs(padW);
  const spanY = padH < 0 ? padH : 0, spanH = Math.abs(padH);
  // Spatial buckets over the bounds: dense searches pop thousands of
  // positions, each previously scanning every bound. Candidates come from
  // the cells overlapped by the padded area and are tested in array-index
  // order, so the first hit — and every step derived from it — is exactly
  // the linear scan's. (Cell-key collisions only widen the candidate set;
  // the overlap predicate still decides.)
  const CELL = 128;
  const buckets = new Map<number, number[]>();
  bounds.forEach((rect, index) => {
    const x0 = Math.floor(rect.x / CELL), x1 = Math.floor((rect.x + rect.width) / CELL);
    const y0 = Math.floor(rect.y / CELL), y1 = Math.floor((rect.y + rect.height) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const key = cx * 1000003 + cy;
      const cell = buckets.get(key);
      if (cell === undefined) buckets.set(key, [index]); else cell.push(index);
    }
  });
  const firstHit = (ax: number, ay: number): Rect | undefined => {
    let best = Infinity;
    let hit: Rect | undefined;
    const x0 = Math.floor(ax / CELL), x1 = Math.floor((ax + spanW) / CELL);
    const y0 = Math.floor(ay / CELL), y1 = Math.floor((ay + spanH) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const cell = buckets.get(cx * 1000003 + cy);
      if (cell === undefined) continue;
      for (const index of cell) {
        if (index >= best) continue;
        const obstacle = bounds[index]!;
        if (ax < obstacle.x + obstacle.width && obstacle.x < ax + spanW
          && ay < obstacle.y + obstacle.height && obstacle.y < ay + spanH) {
          best = index;
          hit = obstacle;
          if (best === 0) return hit;
        }
      }
    }
    return hit;
  };
  let pops = 0;
  while (pending.size > 0) {
    // Bounded trial searches (callout races) give up after this many pops
    // and return the label at its start box; the caller ranks that result
    // like any other and may retry uncapped when nothing clear was found.
    if (maxPops !== undefined && ++pops > maxPops) return label;
    const y = pending.peekLength();
    const choice = { x: pending.pop(), y };
    const ax = choice.x + spanX - clearance, ay = choice.y + spanY - clearance;
    const hit = firstHit(ax, ay);
    if (hit === undefined && inside(choice.x, choice.y)) {
      const placed = { ...box, x: choice.x, y: choice.y };
      bounds.push(normaliseRect(placed));
      if (choice.x === box.x && choice.y === box.y) return label;
      // Keep the route anchor and attach the last segment to the moved box.
      const anchor = label.leader?.at(-2);
      const leader = anchor === undefined ? undefined : [
        ...label.leader!.slice(0, -1),
        clampToRect(anchor, placed),
      ];
      return { ...label, box: placed, ...(leader === undefined ? {} : { leader }) };
    }
    if (hit !== undefined) {
      const slack = allowVerticalOverflow ? 1e-7 : 0;
      add(hit.x - clearance - box.width - slack, choice.y);
      add(hit.x + hit.width + clearance + slack, choice.y);
      add(choice.x, hit.y - clearance - box.height - slack);
      add(choice.x, hit.y + hit.height + clearance + slack);
    } else {
      // Clear of everything but outside the narrow column: step inside.
      // `limit` is set whenever a choice can be outside it.
      const column = limit!;
      const x = box.width >= column.width ? column.x
        : Math.min(Math.max(choice.x, column.x), column.x + column.width - box.width);
      const y = box.height >= column.height ? column.y
        : Math.min(Math.max(choice.y, column.y), column.y + column.height - box.height);
      add(x, y);
    }
  }
  return label;
}
