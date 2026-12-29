import type { EntityRef, RelationRef } from "@sentropic/diagram-core";
import { expandRect, normaliseRect, polylineIntersectsRect, rectCenter, rectContainsRect, rectFromPoints, rectsIntersect, rectUnion, segmentRectFraction } from '../geometry.js';
import { pad, placePackedLabel } from '../layout/labels.js';
import { resolveConnectorHead, type SceneEdgeHead } from '../layout/connectorHead.js';
import { fullSharesSegment, routeEdges, routesConflict } from '../layout/route.js';
import type { Rect, Vec2 } from '../transform.js';
import { connectorCornerBounds, connectorPath, parseConnectorPath, simplifyElbowPoints } from './connectorPath.js';

interface LabelConnector {
  readonly occurrence: string;
  readonly combCarrier?: string;
  readonly pairKey?: string;
  readonly points: readonly Vec2[];
  readonly strokeWidth: number;
  readonly cornerRadius: number;
  readonly head?: SceneEdgeHead;
  readonly headInput?: Omit<Parameters<typeof resolveConnectorHead>[0], 'points'>;
  readonly within?: Rect;
  readonly fixed?: true;
}

function segmentBoxes(polyline: readonly Vec2[]): Rect[] {
  return polyline.slice(1).map((b, index) => {
    const a = polyline[index]!;
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    };
  });
}

function connectorInk(connector: LabelConnector) {
  const { points, cornerRadius, head } = connector;
  const painted = parseConnectorPath(connectorPath(points, cornerRadius, head?.pullbackWorld));
  const corners = connectorCornerBounds(points, cornerRadius);
  const strokes = segmentBoxes(painted);
  // First-paint clearance gates measure against the unrounded elbow segments
  // (`points`) as well as the rounded paint, so foreign obstacles must reserve
  // the corner pocket between `enter`/`exit` and the unrounded vertex too.
  const rawStrokes = segmentBoxes(simplifyElbowPoints(points));
  const halfStroke = connector.strokeWidth / 2;
  const obstacles = [...strokes, ...rawStrokes, ...corners].map(box => pad(box, halfStroke));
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

function otherConnectorInk(route: ConnectorInk, other: ConnectorInk): readonly Rect[] {
  const { combCarrier } = route.connector;
  if (combCarrier === undefined || other.connector.combCarrier !== combCarrier) return other.obstacles;
  // Only the coincident straight track of a comb can sit under its pill.
  const strokes = uncoveredCombSegments(other.strokes, route.strokes);
  const rawStrokes = uncoveredCombSegments(other.rawStrokes, route.rawStrokes);
  return [...strokes, ...rawStrokes, ...other.corners].map(box => pad(box, other.halfStroke));
}

/** Pack centred pills on existing routes, spread parallel banks into one lane
 * per pill, try detours, then keep the measured on-route slot. */
export function placeSceneLinkLabels<T extends { readonly occurrence: string; readonly box: Rect; readonly leader?: readonly Vec2[] }>(
  labels: readonly T[], connectors: readonly LabelConnector[], shapes: readonly Rect[],
  margin: number, pillPadding: number,
  options: { readonly limit?: Rect; readonly routeSpacing?: number; readonly nominalFrame?: Rect } = {},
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
    const otherInk = others.flatMap(other => otherConnectorInk(route, other));
    const heads = [route, ...others].flatMap(({ connector }) => connector.head === undefined ? [] : [connector.head.box]);
    return placePackedLabel(entry, [...shapes, ...heads, ...otherInk], occupied, margin)
      ?? placePackedLabel(entry, [...shapes, ...heads, ...otherInk.map(box => pad(box, margin))], occupied, 0);
  };
  const keep = (label: T, box: Rect, leader?: readonly Vec2[]) => {
    const { leader: _leader, ...rest } = label;
    taken.push(box);
    placed.set(label.occurrence, { ...rest, box, ...(leader === undefined ? { onRoute: true } : { leader }) });
  };
  for (const label of pending) {
    const route = routes.get(label.occurrence);
    if (route === undefined) continue;
    const others = [...routes.values()].filter(other => other !== route);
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
      const blockers = [...shapes, ...occupied.map(box => pad(box, margin))];
      const replacements = spreadParallelRoutes(bank, margin, routeSpacing);
      if (replacements === undefined) continue;
      const placements: Rect[] = [];
      for (const [index, route] of replacements.entries()) {
        const label = bank[index]!.label;
        const { connector, strokes, corners, halfStroke } = route;
        const bounds = rectFromPoints(connector.points)!;
        if (limit !== undefined && (bounds.x < limit.x || bounds.x + bounds.width > limit.x + limit.width)) break;
        const neighbours = [...others, ...replacements.filter(other => other !== route)];
        if (neighbours.some(other => other.connector.pairKey === connector.pairKey
          ? routesConflict(connector.points, other.connector.points)
          : fullSharesSegment(connector.points, other.connector.points))) break;
        if (blockers.some(box => strokes.some(stroke => rectsIntersect(box, stroke))
          || corners.some(corner => rectsIntersect(box, pad(corner, halfStroke))))) break;
        const placement = place(label, route, neighbours, undefined, [...occupied, ...placements]);
        if (placement === undefined || (limit !== undefined && (placement.box.x < limit.x
          || placement.box.x + placement.box.width > limit.x + limit.width))) break;
        placements.push(placement.box);
      }
      if (placements.length !== bank.length) continue;
      taken.splice(0, taken.length, ...occupied);
      for (const [index, { label }] of bank.entries()) {
        const route = replacements[index]!;
        routes.set(label.occurrence, route);
        rerouted.set(label.occurrence, route.connector);
        keep(label, placements[index]!);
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
    const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
    return distance(points[0]!, points[1]!) < inset || distance(points.at(-2)!, points.at(-1)!) < inset;
  });
  let sceneRemainingCells = SCENE_DETOUR_GRID_CELLS;
  for (const label of pending) {
    if (sceneRemainingCells <= 0) break;
    if (placed.has(label.occurrence)) continue;
    const route = routes.get(label.occurrence);
    if (route === undefined || route.connector.fixed || route.connector.combCarrier !== undefined) continue;
    const others = [...routes.values()].filter(other => other !== route);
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
      routes.set(label.occurrence, replacement.route);
      rerouted.set(label.occurrence, replacement.route.connector);
      keep(label, replacement.box);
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
    const onPath = route.painted.slice(1).some((b, index) => {
      const a = route.painted[index]!;
      return (a.x === b.x && Math.abs(centre.x - a.x) <= ON_PATH_TOLERANCE_PX
        && centre.y >= Math.min(a.y, b.y) - ON_PATH_TOLERANCE_PX
        && centre.y <= Math.max(a.y, b.y) + ON_PATH_TOLERANCE_PX)
        || (a.y === b.y && Math.abs(centre.y - a.y) <= ON_PATH_TOLERANCE_PX
          && centre.x >= Math.min(a.x, b.x) - ON_PATH_TOLERANCE_PX
          && centre.x <= Math.max(a.x, b.x) + ON_PATH_TOLERANCE_PX);
    });
    const others = [...routes.values()].filter(other => other !== route);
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
    const slid = slideOntoOwnPath(label, route, others, shapes, taken);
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
  const ink = others.flatMap(other => otherConnectorInk(route, other).map(rect => pad(rect, FOREIGN_CLEARANCE_PX)));
  const heads = others.flatMap(({ connector }) => connector.head === undefined ? [] : [pad(connector.head.box, FOREIGN_CLEARANCE_PX)]);
  return [...ink, ...heads];
}

/** Slide a pill onto the straight runs of its own painted path, preferring
 * positions clear of every shape over ones that only clear the other
 * connectors and the pills already placed. On the run the centre already
 * lies along, the candidates keep the pill as close to its measured slot as
 * the run allows; on the path's other runs the pill takes the run's nearest
 * point, then its middle. */
function slideOntoOwnPath<T extends { readonly box: Rect }>(
  label: T, route: ConnectorInk, others: readonly ConnectorInk[],
  shapes: readonly Rect[], taken: readonly Rect[],
): Rect | undefined {
  const { box } = label;
  const centre = rectCenter(box);
  const blockers = [...foreignObstacles(route, others), ...taken];
  const candidates: Rect[] = [];
  const push = (x: number, y: number) => {
    const candidate = { x: x - box.width / 2, y: y - box.height / 2, width: box.width, height: box.height };
    if (!candidates.some(seen => seen.x === candidate.x && seen.y === candidate.y)) candidates.push(candidate);
  };
  for (const [index, b] of route.painted.slice(1).entries()) {
    const a = route.painted[index]!;
    if (a.x === b.x) {
      const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
      const onLine = Math.abs(centre.x - a.x) <= ON_PATH_TOLERANCE_PX;
      const along = onLine ? centre.y : (lo + hi) / 2;
      if (hi - lo >= box.height) push(a.x, Math.min(Math.max(along, lo + box.height / 2), hi - box.height / 2));
      push(a.x, Math.min(Math.max(along, lo), hi));
      push(a.x, (lo + hi) / 2);
    } else if (a.y === b.y) {
      const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
      const onLine = Math.abs(centre.y - a.y) <= ON_PATH_TOLERANCE_PX;
      const along = onLine ? centre.x : (lo + hi) / 2;
      if (hi - lo >= box.width) push(Math.min(Math.max(along, lo + box.width / 2), hi - box.width / 2), a.y);
      push(Math.min(Math.max(along, lo), hi), a.y);
      push((lo + hi) / 2, a.y);
    }
  }
  for (const withShapes of [true, false]) {
    const obstacles = withShapes ? [...shapes, ...blockers] : blockers;
    for (const candidate of candidates) {
      if (obstacles.every(rect => !rectsIntersect(rect, candidate))) return candidate;
    }
  }
  return undefined;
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
    const verticalExit = start.x === first.x && second.x === end.x && first.y === second.y;
    const horizontalExit = start.y === first.y && second.y === end.y && first.x === second.x;
    if (!verticalExit && !horizontalExit) continue;
    const outward = verticalExit ? first.y - start.y : first.x - start.x;
    const arrival = verticalExit ? second.y - end.y : second.x - end.x;
    if (outward * arrival <= 0) continue;
    const direction = Math.sign(outward);
    const key = `${pairKey}|${verticalExit}|${direction}`;
    const bank = banks.get(key) ?? [];
    bank.push({ label, route, start, end, lane: direction * (verticalExit ? first.y : first.x), verticalExit, direction });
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
  const radius = Math.max(...bank.map(({ route }) => route.connector.cornerRadius));
  const halfStroke = Math.max(...bank.map(({ route }) => route.halfStroke));
  const headRoom = Math.max(...bank.map(({ route }) => route.connector.head?.lengthWorld ?? 0));
  const crossOf = ({ label }: ParallelLabelRoute<T>) => verticalExit ? label.box.height : label.box.width;
  const firstTurn = Math.max(...bank.flatMap(({ start, end }) => [outward(start), outward(end)]))
    + headRoom + radius + routeSpacing;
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
    lane += crossOf(bank[index]!) / 2 + margin + halfStroke;
    const turn = firstTurn + routeSpacing * (bank.length - 1 - index);
    const join = [left, point(leftDock, turn), point(leftTrack, turn), point(leftTrack, lane),
      point(rightTrack, lane), point(rightTrack, turn), point(rightDock, turn), right];
    const points = simplifyElbowPoints(fromLeft ? join : join.reverse());
    const { head: previousHead, ...connector } = route.connector;
    const head = connector.headInput === undefined ? undefined : resolveConnectorHead({ ...connector.headInput, points });
    if (previousHead !== undefined && head === undefined) return undefined;
    routes.push(connectorInk({ ...connector, points, ...(head === undefined ? {} : { head }) }));
    lane += crossOf(bank[index]!) / 2 + margin + halfStroke;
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
  const heads = others.flatMap(({ connector }) => connector.head === undefined ? [] : [connector.head.box]);
  const blockers = [...shapes, ...taken.map(box => pad(box, margin))];
  const pillBlockers = [...blockers, ...heads, ...ink];
  const drawing = pillBlockers.reduce(rectUnion, label.box);
  const { box } = label;
  const outside = 2 * margin + route.halfStroke;
  const seeds = [
    { ...box, x: drawing.x - box.width - outside },
    { ...box, x: drawing.x + drawing.width + outside },
    { ...box, y: drawing.y - box.height - outside },
    { ...box, y: drawing.y + drawing.height + outside },
  ];
  // For a nominal frame, try lanes that cost the least framing area first.
  const frameArea = (slot: Rect): number => {
    const frame = rectUnion(drawing, slot);
    return frame.width * frame.height;
  };
  const distance = (slot: Rect): number => Math.abs(slot.x - box.x) + Math.abs(slot.y - box.y);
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
  const previousBend = points.at(-2)!;
  const approachLength = Math.hypot(end.x - previousBend.x, end.y - previousBend.y);
  const headRoom = connector.head === undefined ? 0 : connector.head.lengthWorld + connector.cornerRadius + 1;
  const endStubLength = Math.max(
    approachLength >= headRoom ? headRoom : 0,
    Math.min(approachLength, connector.strokeWidth + 1e-6),
  );
  const firstBend = points[1]!;
  const departureLength = Math.hypot(firstBend.x - start.x, firstBend.y - start.y);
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
      const centre = { x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 };
      const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
      let blockedFirst = 0;
      let blockedSecond = 0;
      for (const axis of axes) {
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
              if (outcome.obstructed[0] === firstId) blockedFirst += 1;
              else if (outcome.obstructed[0] === secondId) blockedSecond += 1;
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
      if (clearance > route.halfStroke && ((blockedFirst === 4 && !rectsIntersect(area, pad({ x: start.x, y: start.y, width: 0, height: 0 }, clearance + routeSpacing)))
        || (blockedSecond === 4 && !rectsIntersect(area, pad({ x: end.x, y: end.y, width: 0, height: 0 }, clearance + routeSpacing))))) {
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

function routeBounds(route: readonly Vec2[], cornerRadius: number, extra: number): Rect[] {
  return [...segmentBoxes(route), ...connectorCornerBounds(route, cornerRadius)].map(box => pad(box, extra));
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
  readonly leaderClearance?: number;
  readonly combCarrier?: string;
}

function leaderObstacles(route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[]) {
  return [...shapes, ...routes.filter(other => other !== route)
    .flatMap(other => segmentBoxes(other.paintPoints).map(box => pad(box, other.extraMargin)))];
}

export function blockedLabelLeader(
  leader: readonly Vec2[], route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[], zoom: number,
): boolean {
  const a = leader[0]!, b = leader.at(-1)!;
  return Math.hypot(a.x - b.x, a.y - b.y) * zoom > 5.01
    || leaderObstacles(route, routes, shapes).some(box => polylineIntersectsRect(leader, box));
}

function leavesVisibleShaft(points: readonly Vec2[], box: Rect, margin: number): boolean {
  let covered = 0, total = 0, fits = false;
  for (let index = 1; index < points.length; index++) {
    const b = points[index]!;
    const a = points[index - 1]!;
    const length = Math.hypot(a.x - b.x, a.y - b.y);
    total += length;
    const fraction = segmentRectFraction(a, b, box);
    if (fraction <= 0) continue;
    covered += fraction * length;
    const horizontal = a.y === b.y;
    if (!horizontal && a.x !== b.x) continue;
    const [start, end, lo, hi] = horizontal
      ? [a.x, b.x, box.x, box.x + box.width] : [a.y, b.y, box.y, box.y + box.height];
    fits ||= Math.min(start, end) + margin <= lo && hi <= Math.max(start, end) - margin;
  }
  return fits && covered <= total / 2;
}

function combBranches(route: LabelRoute, other: LabelRoute): Rect[] {
  const own = segmentBoxes(route.paintPoints);
  return segmentBoxes(other.paintPoints).flatMap(segment => {
    const vertical = segment.width === 0;
    if (!vertical && segment.height !== 0) return [segment];
    const cross = vertical ? "x" : "y", along = vertical ? "y" : "x";
    const span = vertical ? "height" : "width";
    let ranges: [number, number][] = [[segment[along], segment[along] + segment[span]]];
    for (const track of own) {
      if (track[cross] !== segment[cross] || track[vertical ? "width" : "height"] !== 0) continue;
      const min = track[along], max = min + track[span];
      ranges = ranges.flatMap(([lo, hi]): [number, number][] => max <= lo || min >= hi ? [[lo, hi]]
        : [...(lo < min ? [[lo, min] as [number, number]] : []), ...(max < hi ? [[max, hi] as [number, number]] : [])]);
    }
    return ranges.map(([lo, hi]) => ({ ...segment, [along]: lo, [span]: hi - lo }));
  }).map(box => pad(box, other.extraMargin));
}

/** Seat a repaired pill using only the already-painted connector geometry. */
export function placeFixedRouteLabel<T extends LabelBox & { readonly occurrence: string; readonly onRoute?: true }>(
  choices: readonly T[], route: LabelRoute, routes: readonly LabelRoute[], shapes: readonly Rect[],
  zoom: number, cornerRadius: number, minClearance: number, fallback: boolean,
): T | undefined {
  const neighbours = routes.filter(other => other !== route);
  const foreign = neighbours.flatMap(other => routeBounds(other.points, cornerRadius, other.extraMargin));
  const own = routeBounds(route.points, cornerRadius, route.extraMargin);
  const pack = (box: Rect, path: readonly Vec2[], obstacles: readonly Rect[], clearance: number,
    accepts?: (box: Rect) => boolean, centered = true) =>
    placePackedLabel({ id: route.occurrence, route: path, size: box, centered },
      obstacles, [], clearance, clearance, accepts)?.box;
  const onShaft = (choice: T, box: Rect): T => ({ ...choice, box, onRoute: true });
  const onRouteInk = route.combCarrier === undefined ? foreign : neighbours.flatMap(other =>
    route.combCarrier === other.combCarrier ? combBranches(route, other)
      : routeBounds(other.points, cornerRadius, other.extraMargin));
  const obstacles = [...shapes, ...onRouteInk];
  const leavesInk = (box: Rect) => leavesVisibleShaft(route.paintPoints, box, minClearance);
  for (const choice of choices) {
    const box = pack(choice.box, route.paintPoints, obstacles, minClearance, leavesInk)
      ?? pack(choice.box, route.paintPoints, obstacles, minClearance, leavesInk, false);
    if (box) return onShaft(choice, box);
  }
  if (route.leaderClearance !== undefined) {
    const padded = [...shapes, ...onRouteInk.map(box => pad(box, minClearance - 0.25))];
    for (const choice of choices) {
      const compact = { ...choice.box, width: choice.box.width - 2 };
      const box = pack(compact, route.paintPoints, padded, 0.25, leavesInk, false);
      if (box) return onShaft(choice, box);
    }
  }
  const leaderBlockers = leaderObstacles(route, routes, shapes);
  const beside = (limit: number, blockers: readonly Rect[]) => {
    let best: T | undefined;
    let bestGap = limit / zoom + 1e-6;
    for (const choice of choices) {
      const { width, height } = choice.box;
      for (let i = 1; i < route.paintPoints.length; i++) {
        const a = route.paintPoints[i - 1]!, b = route.paintPoints[i]!;
        const horizontal = a.y === b.y;
        if (!horizontal && a.x !== b.x) continue;
        const axis = horizontal ? a.y : a.x;
        const across = horizontal ? height / 2 : width / 2;
        const band = (box: Rect) => horizontal ? [box.y, box.y + box.height] as const : [box.x, box.x + box.width] as const;
        for (const side of [-1, 1]) {
          const startGap = route.extraMargin + (route.leaderClearance ?? 0.5);
          const gaps = [startGap, ...blockers.map(box => {
            const [lo, hi] = band(box);
            return (side > 0 ? hi - axis : axis - lo) + 0.5;
          }).filter(gap => gap > startGap && gap < bestGap).sort((left, right) => left - right)];
          for (const gap of gaps) {
            if (gap >= bestGap) break;
            const endAxis = axis + side * gap;
            const labelAxis = endAxis + side * across;
            const along = ({ x, y }: Vec2) => horizontal ? x : y;
            const point = (at: number, cross: number) => horizontal ? { x: at, y: cross } : { x: cross, y: at };
            const start = Math.min(along(a), along(b)), end = Math.max(along(a), along(b));
            const blocked = leaderBlockers.filter(box => {
              const [lo, hi] = band(box);
              return lo <= Math.max(axis, endAxis) && hi >= Math.min(axis, endAxis);
            }).map(box => {
              const lo = along(box) - 0.25;
              return [lo, lo + (horizontal ? box.width : box.height) + 0.5] as const;
            }).filter(([lo, hi]) => lo < end && hi > start).sort(([a], [b]) => a - b);
            const spans: [number, number][] = [];
            let first = start;
            for (const [lo, hi] of blocked) {
              if (lo > first) spans.push([first, lo]);
              first = Math.max(first, hi);
            }
            if (first < end) spans.push([first, end]);
            const extension = (horizontal ? width : height) / 2 - 0.25;
            const seat = (slide: number) => {
              for (const [lo, hi] of spans) {
                const box = pack(choice.box,
                  [point(lo - slide, labelAxis), point(hi + slide, labelAxis)], blockers, 0.25);
                if (!box) continue;
                const anchor = Math.max(lo, Math.min(along(rectCenter(box)), hi));
                return { ...choice, box, leader: [point(anchor, axis), point(anchor, endAxis)] };
              }
              return undefined;
            };
            const placed = seat(0) ?? seat(extension);
            if (!placed) continue;
            best = placed;
            bestGap = gap;
            break;
          }
        }
      }
    }
    return best;
  };
  const paddedInk = [...shapes, ...foreign.map(box => pad(box, minClearance)), ...own];
  const clear = beside(40, paddedInk);
  if (clear && route.leaderClearance !== undefined) return clear;
  if (route.leaderClearance === undefined) {
    const [a, b] = clear?.leader ?? [];
    const clearGap = a && b ? Math.hypot(a.x - b.x, a.y - b.y) * zoom : 40;
    if (clearGap <= 8) return clear;
    const shorter = beside(clearGap, [...shapes, ...own]);
    if (shorter) return shorter;
    if (clear) return clear;
  }
  if (!fallback) return undefined;
  for (const choice of choices) {
    const box = pack(choice.box, route.paintPoints, obstacles, 0.25, leavesInk);
    if (box) return onShaft(choice, box);
  }

  return attachPortraitLabels(choices.slice(0, 1), routes, shapes, 0.25, cornerRadius, undefined, true)[0];
}

/** Keep portrait pills on their carrier where there is room for the pill and
 * visible shaft. A leader joins a nearby clear pill to a crowded carrier. */
export function attachPortraitLabels<T extends LabelBox & { readonly occurrence: string }>(
  labels: readonly T[], routes: readonly LabelRoute[], shapes: readonly Rect[],
  clearance: number, cornerRadius: number, limit?: Rect, requireLeader = false,
): T[] {
  const obstacles = shapes.map(normaliseRect);
  const routeObstacles = routes.map(route => routeBounds(route.points, cornerRadius, route.extraMargin));
  const taken: Rect[] = [];
  return labels.map(label => {
    const index = routes.findIndex(route => route.occurrence === label.occurrence);
    const route = routes[index];
    if (route === undefined) return label;
    const foreign = [...obstacles, ...routeObstacles.filter((_, i) => i !== index).flat(), ...taken];
    const { box } = label;
    const canCoverShaft = (candidate: Rect) => {
      let covered = 0;
      let length = 0;
      for (const [index, b] of route.paintPoints.slice(1).entries()) {
        const a = route.paintPoints[index]!;
        const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
        length += segmentLength;
        if (a.x === b.x && a.x >= candidate.x && a.x <= candidate.x + candidate.width) {
          covered += Math.max(0, Math.min(Math.max(a.y, b.y), candidate.y + candidate.height) - Math.max(Math.min(a.y, b.y), candidate.y));
        } else if (a.y === b.y && a.y >= candidate.y && a.y <= candidate.y + candidate.height) {
          covered += Math.max(0, Math.min(Math.max(a.x, b.x), candidate.x + candidate.width) - Math.max(Math.min(a.x, b.x), candidate.x));
        }
      }
      return covered > 0 && covered < length / 2;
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
    const cleared = searchLabelClearance(label, [...foreign, ...routeObstacles[index]!], clearance, limit, true);
    taken.push(cleared.box);
    const centre = rectCenter(cleared.box);
    let leader: readonly Vec2[] | undefined;
    let distance = Infinity;
    let obstructed = true;
    for (const [index, b] of route.paintPoints.slice(1).entries()) {
      const a = route.paintPoints[index]!;
      const dx = b.x - a.x, dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;
      const projected = ((centre.x - a.x) * dx + (centre.y - a.y) * dy) / lengthSquared;
      // Rounded turns are sampled in paintPoints. Attach at a curve sample
      // instead of interpolating on a chord that may lie off the paint.
      const t = dx !== 0 && dy !== 0 ? Number(projected >= 0.5) : Math.max(0, Math.min(1, projected));
      const anchor = { x: a.x + t * dx, y: a.y + t * dy };
      const end = {
        x: Math.max(cleared.box.x, Math.min(anchor.x, cleared.box.x + cleared.box.width)),
        y: Math.max(cleared.box.y, Math.min(anchor.y, cleared.box.y + cleared.box.height)),
      };
      const gap = Math.hypot(anchor.x - end.x, anchor.y - end.y);
      const path = [anchor, end];
      const crossesObstacle = foreign.some(shape => polylineIntersectsRect(path, shape));
      if ((crossesObstacle && !obstructed) || (crossesObstacle === obstructed && gap >= distance)) continue;
      distance = gap;
      obstructed = crossesObstacle;
      leader = path;
    }
    return leader === undefined || distance === 0 ? cleared : { ...cleared, leader };
  });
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
  label: T, bounds: Rect[], clearance: number, limit?: Rect, allowVerticalOverflow = false,
): T {
  // Normalise each obstacle once, rather than allocating two rectangles for
  // every candidate/obstacle pair during the search. Use these same bounds
  // for candidate generation, including persisted negative extents.
  const { box } = label;
  const rightmost = limit === undefined ? Infinity : limit.x + Math.max(0, limit.width - box.width);
  const inside = (x: number, y: number): boolean => limit === undefined || (x >= limit.x &&
    (allowVerticalOverflow ? x <= rightmost : y >= limit.y &&
      x + box.width <= limit.x + limit.width && y + box.height <= limit.y + limit.height));
  const padded = (x: number, y: number): Rect => ({ x: x - clearance, y: y - clearance, width: box.width + 2 * clearance, height: box.height + 2 * clearance });
  const startX = allowVerticalOverflow && limit !== undefined
    ? Math.min(Math.max(box.x, limit.x), rightmost) : box.x;
  const candidates = [{ x: startX, y: box.y, cost: Math.abs(startX - box.x) }];
  type Candidate = typeof candidates[number];
  const compare = (a: Candidate, b: Candidate): number => a.cost - b.cost || a.y - b.y || a.x - b.x;
  const visited = new Set<string>([`${startX},${box.y}`]);
  const add = (x: number, y: number) => {
    if (!inside(x, y)) return;
    const key = `${x},${y}`;
    if (visited.has(key)) return;
    visited.add(key);
    const candidate = { x, y, cost: Math.abs(x - box.x) + Math.abs(y - box.y) };
    let index = candidates.length;
    candidates.push(candidate);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (compare(candidates[parent]!, candidate) <= 0) break;
      candidates[index] = candidates[parent]!;
      index = parent;
    }
    candidates[index] = candidate;
  };
  // Expand only boundaries of obstacles actually hit. Coordinates come
  // from a finite set of rectangle edges; no unbounded nudge loop or
  // quadratic Cartesian grid is needed for dense scenes.
  while (candidates.length > 0) {
    // A min-heap preserves the exact cost/y/x order without sorting and
    // shifting the entire frontier at every visited position.
    const choice = candidates[0]!;
    const last = candidates.pop()!;
    if (candidates.length > 0) {
      let index = 0;
      while (2 * index + 1 < candidates.length) {
        let child = 2 * index + 1;
        if (child + 1 < candidates.length && compare(candidates[child + 1]!, candidates[child]!) < 0) child++;
        if (compare(last, candidates[child]!) <= 0) break;
        candidates[index] = candidates[child]!;
        index = child;
      }
      candidates[index] = last;
    }
    const area = normaliseRect(padded(choice.x, choice.y));
    const right = area.x + area.width, bottom = area.y + area.height;
    const hitIndex = bounds.findIndex(obstacle => area.x < obstacle.x + obstacle.width && obstacle.x < right
      && area.y < obstacle.y + obstacle.height && obstacle.y < bottom);
    const hit = bounds[hitIndex];
    if (hit === undefined && inside(choice.x, choice.y)) {
      const placed = { ...box, x: choice.x, y: choice.y };
      bounds.push(normaliseRect(placed));
      if (choice.cost === 0) return label;
      // Keep the route anchor and attach the last segment to the moved box.
      const anchor = label.leader?.at(-2);
      const leader = anchor === undefined ? undefined : [
        ...label.leader!.slice(0, -1),
        { x: Math.max(placed.x, Math.min(anchor.x, placed.x + placed.width)),
          y: Math.max(placed.y, Math.min(anchor.y, placed.y + placed.height)) },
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
