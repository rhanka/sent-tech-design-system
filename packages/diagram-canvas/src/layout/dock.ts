import { permuteFlowRuns } from "./flow-order.js";
/**
 * Docking: which side of its entity each edge end uses, and where on that side.
 *
 * L-R1 — side choice and lone edge at the centre. An end's side is a function
 * of the two entity rectangles and the direction only. Ordinary pair: the flow
 * side first when the other entity is separated on that axis; the cross side
 * when the entities overlap along the flow and are separated across it; when
 * they overlap on both axes, the axis of the greater centre offset, horizontal
 * on an exact tie, then east/south for a non-negative offset and west/north
 * otherwise. Ancestor pair: both ends take the inner entity's nearest
 * container wall (ties east, south, west, north); the container end exits
 * inward, the inner end outward. Self-loop: the source end exits east
 * (left-to-right) or south (top-to-bottom) and the target end enters north
 * (left-to-right) or west (top-to-bottom). An end alone in its (entity, side)
 * group docks at the exact centre of that side (anchor 0.5).
 * L-R2 — shared side spread symmetrically; L-R9 takes priority over port
 * sharing. Side is fixed first: ends carrying the same semantic port are
 * forced to one side — the side of the port's representative end, smallest by
 * (relation id, role). A relation is parallel when another relation has the
 * same unordered entity pair (direction ignored; two self-loops on one
 * entity are parallel). Slot keys: a parallel end takes
 * `<relation-id>#<role>` (never the port key); a non-parallel end on a port
 * takes `~<port-id>`; otherwise `<relation-id>#<role>`. A slot's ordering
 * position is the other-end centre of its representative end (smallest by
 * relation id, role). Offsets `(i − (n−1)/2) · s` from the side's start,
 * summing to zero. Spacing `s` from `slotSpacing`, raised for labelled sides
 * to the widest label thickness plus `labelMargin`; with `n ≥ 2` and
 * `s · (n+1)` past the side length, the node grows to `s · (n+1)` effective
 * from the next placement attempt, the docked spacing then
 * `min(s, length / (n+1))`.
 * L-R9 — parallel edges (same unordered entity pair) never share a slot, at
 * either end, including on a shared port; their slot order is the same at
 * both ends, so they do not cross each other.
 *
 * Semantic fans (`fans`) — the relations of one fan paint ONE head on their hub (archimate@2
 * composition, aggregation, specialization). The fan is formed BEFORE the slots are allocated: its
 * hub ends take one slot together, ordered by the mean position of the far ends, so the side is
 * spread over the heads it really carries and no slot is taken and then left empty. An end on an
 * authored port, and an end of a parallel relation (L-R9), keep a slot of their own.
 * Capacity (`spill`, fixed boxes) — a side with more slots than it holds at full spacing gives
 * its outermost slots to the neighbouring side they lean to, while that side has room: two
 * independent heads are never drawn on one point as long as the box has a free port anywhere.
 * What still does not fit is reported in `fixedOverflows`, as before.
 * Head-aware pitch (`headHalfWidth`, fixed boxes) — two neighbouring slots are at least their two
 * painted half-widths plus `HEAD_GAP` apart, when that exceeds the slot spacing; the occupied
 * interval stays centred on the side.
 */

import type { EntityRef, PortRef, PortSide, RelationRef } from "@sentropic/diagram-core";

import type { Rect, Vec2 } from "../transform.js";
import { isAncestor, type LayoutGraph } from "./graph.js";
import { slotSpacingFor } from "./place.js";
import type { FlowDirection, LayoutMetrics, TextSize } from "./types.js";

export interface Dock {
  readonly entity: EntityRef;
  readonly point: Vec2;
  readonly side: PortSide;
  /** Unit vector the route leaves this end along: the outward normal, or the inward one from inside a container. */
  readonly exit: Vec2;
  /** Slot index on the side, 0 at the side's start (west end of north/south, north end of east/west). */
  readonly order: number;
  /** Position along the side, 0..1 from the side's start: `PortOccurrence.anchor`'s reading. */
  readonly anchor: number;
  readonly port?: PortRef;
}

export interface EdgeDocks {
  readonly source: Dock;
  readonly target: Dock;
}

/** A side too short for its slots at full spacing: the length it would need. */
export interface SideDemand {
  readonly entity: EntityRef;
  readonly side: PortSide;
  readonly needed: number;
  readonly available: number;
}

export interface FixedOverflow {
  readonly entity: EntityRef;
  readonly side: PortSide;
  readonly required: number;
  readonly fitted: number;
}

export interface DockOutcome {
  readonly docks: ReadonlyMap<RelationRef, EdgeDocks>;
  readonly demands: readonly SideDemand[];
  readonly fixedOverflows: readonly FixedOverflow[];
}

/** A relation end that belongs to a semantic fan: the fan it shares its head with, and which end carries it. */
export interface FanEnd {
  /** Equal for the relations of one fan: the hub and the relation type. */
  readonly key: string;
  readonly end: "source" | "target";
  /**
   * True when the whole fan docks on ONE side — the side most of its members face — and so paints
   * one head whatever the directions of its far ends. False or absent: one slot per side the
   * members face, each with its own head.
   */
  readonly unify?: boolean;
}

/** Free space kept between two painted heads on one side, beside their half-widths. */
export const HEAD_GAP = 4;

export const SIDE_NORMAL: Readonly<Record<PortSide, Vec2>> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

const byString = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const centreOf = (rect: Rect): Vec2 => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** The side of `self` facing `other`, along the flow first. */
export function sideToward(self: Rect, other: Rect, direction: FlowDirection): PortSide {
  const right = other.x - (self.x + self.width);
  const left = self.x - (other.x + other.width);
  const below = other.y - (self.y + self.height);
  const above = self.y - (other.y + other.height);
  const horizontal: PortSide | undefined = right >= 0 ? "east" : left >= 0 ? "west" : undefined;
  const vertical: PortSide | undefined = below >= 0 ? "south" : above >= 0 ? "north" : undefined;
  const first = direction === "left-to-right" ? horizontal ?? vertical : vertical ?? horizontal;
  if (first !== undefined) return first;
  const a = centreOf(self);
  const b = centreOf(other);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "east" : "west";
  return dy >= 0 ? "south" : "north";
}

/** Larger than any world coordinate: keeps U-channel slots outside the ordinary ones. */
const U_TURN_OFFSET = 1e9;

const WALL_ORDER: readonly PortSide[] = ["east", "south", "west", "north"];

function nearestWall(inner: Rect, outer: Rect): PortSide {
  const distance: Record<PortSide, number> = {
    east: outer.x + outer.width - (inner.x + inner.width),
    south: outer.y + outer.height - (inner.y + inner.height),
    west: inner.x - outer.x,
    north: inner.y - outer.y,
  };
  let best: PortSide = "east";
  for (const side of WALL_ORDER) if (distance[side] < distance[best]) best = side;
  return best;
}

interface PendingEnd {
  readonly slot?: string | undefined;
  readonly edge: RelationRef;
  readonly role: "source" | "target";
  readonly entity: EntityRef;
  readonly other: EntityRef;
  readonly port: PortRef | undefined;
  side: PortSide;
  readonly inner: boolean;
  readonly label: TextSize | undefined;
}

/**
 * Relations sharing their unordered entity pair with another relation
 * (direction ignored; two self-loops on one entity are parallel). L-R2/L-R9
 * test support: the engine's view builder uses the same set for its
 * per-end `PortOccurrence` ids.
 */
export function parallelRelations(graph: LayoutGraph): ReadonlySet<RelationRef> {
  const pairCount = new Map<string, number>();
  for (const edge of graph.edges) {
    const key = [edge.source.entity, edge.target.entity].sort().join("|");
    pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
  }
  const found = new Set<RelationRef>();
  for (const edge of graph.edges) {
    const key = [edge.source.entity, edge.target.entity].sort().join("|");
    if ((pairCount.get(key) ?? 0) > 1) found.add(edge.id);
  }
  return found;
}

export function dockEdges(input: {
  readonly flowBadgeSize?: number;
  readonly graph: LayoutGraph;
  readonly rects: ReadonlyMap<EntityRef, Rect>;
  readonly direction: FlowDirection;
  readonly metrics: LayoutMetrics;
  readonly labelSizes: ReadonlyMap<RelationRef, TextSize>;
  readonly fixed?: boolean;
  /** Minimum inset from box corners on fixed-box sides so adjacent-side ports keep route spacing (DE-2). */
  readonly cornerInset?: number;
  /**
   * Sides imposed on the two ends of an ordinary pair (neither a self-loop nor
   * an ancestor pair). The row-pack path docks a labelled bridge between two
   * side-by-side boxes on one same side, so its route dips into the lane
   * under (or over) the boxes where the label fits (DC-2a BF-6, U-channel).
   */
  readonly sideOverrides?: ReadonlyMap<
    RelationRef,
    {
      readonly source: PortSide;
      readonly target: PortSide;
      /**
       * True for a U-channel: both ends leave on one same side and the route
       * turns back. U-channels of one side nest — the one to the nearest box
       * innermost — so their slots are ordered by the other end's distance,
       * the nearest closest to it, and edges of one same pair take the
       * shallowest lane in ascending relation id.
       */
      readonly turn?: boolean;
    }
  >;
  /**
   * Optional reserved coordinates along an entity side (keyed `${entity}#${side}`),
   * e.g. comb branch/hub docks, so ordinary edge slots stay spaced clear of them.
   */
  readonly reservedSlots?: ReadonlyMap<string, readonly number[]>;
  /** The hub end of every relation of a semantic fan: one slot per fan, formed before allocation. */
  readonly fans?: ReadonlyMap<RelationRef, FanEnd>;
  /**
   * Fixed boxes: move the outermost slots of a side that is over capacity to a neighbouring side
   * with room. `avoid` names the sides no slot may be moved to (a side under a frame title, a
   * side that faces the outside of the drawing).
   */
  readonly spill?: { readonly avoid?: (entity: EntityRef, side: PortSide) => boolean };
  /** Fixed boxes: half the painted width of the head an end carries on its side (0 when it has none). */
  readonly headHalfWidth?: (edge: RelationRef, role: "source" | "target") => number;
}): DockOutcome {
  const { graph, rects, direction, metrics, labelSizes, fixed } = input;
  const leftToRight = direction === "left-to-right";
  const ends: PendingEnd[] = [];

  for (const edge of graph.edges) {
    const source = edge.source.entity;
    const target = edge.target.entity;
    const label = labelSizes.get(edge.id);
    const push = (role: "source" | "target", entity: EntityRef, other: EntityRef, side: PortSide, inner: boolean) =>
      ends.push({
        slot: edge[role].slot,
        edge: edge.id,
        role,
        entity,
        other,
        port: role === "source" ? edge.source.port : edge.target.port,
        side,
        inner,
        label,
      });
    if (source === target) {
      push("source", source, target, leftToRight ? "east" : "south", false);
      push("target", target, source, leftToRight ? "north" : "west", false);
    } else if (isAncestor(graph, source, target) || isAncestor(graph, target, source)) {
      const outerIsSource = isAncestor(graph, source, target);
      const outer = outerIsSource ? source : target;
      const innerEntity = outerIsSource ? target : source;
      const wall = nearestWall(rects.get(innerEntity)!, rects.get(outer)!);
      push("source", source, target, wall, outerIsSource);
      push("target", target, source, wall, !outerIsSource);
    } else {
      const imposed = input.sideOverrides?.get(edge.id);
      push("source", source, target, imposed?.source ?? sideToward(rects.get(source)!, rects.get(target)!, direction), false);
      push("target", target, source, imposed?.target ?? sideToward(rects.get(target)!, rects.get(source)!, direction), false);
    }
  }

  const parallel = parallelRelations(graph);

  // Ends on one semantic port share the side of the port's representative
  // end: smallest by (relation id, role, source before target as spelled).
  const portSide = new Map<PortRef, PortSide>();
  for (const end of [...ends].sort(
    (left, right) => byString(left.edge, right.edge) || byString(left.role, right.role),
  )) {
    if (end.port === undefined) continue;
    if (!portSide.has(end.port)) portSide.set(end.port, end.side);
  }
  for (const end of ends) {
    if (end.port === undefined) continue;
    end.side = portSide.get(end.port)!;
  }

  // The fan an end shares its head with: never an end on an authored port, a parallel relation,
  // an end inside its container or a self-loop — each of those keeps its own slot.
  const fanOf = (end: PendingEnd): FanEnd | undefined => {
    const fan = input.fans?.get(end.edge);
    if (fan === undefined || fan.end !== end.role) return undefined;
    if (end.port !== undefined || end.slot !== undefined || end.inner || end.entity === end.other || parallel.has(end.edge)) return undefined;
    return fan;
  };
  if (input.fans !== undefined) {
    // A unified fan docks on the side most of its members face (ties: the first side by name).
    const votes = new Map<string, Map<PortSide, number>>();
    for (const end of ends) {
      const fan = fanOf(end);
      if (fan?.unify !== true) continue;
      const key = `${end.entity}|${fan.key}`;
      const tally = votes.get(key) ?? votes.set(key, new Map()).get(key)!;
      tally.set(end.side, (tally.get(end.side) ?? 0) + 1);
    }
    for (const end of ends) {
      const fan = fanOf(end);
      if (fan?.unify !== true) continue;
      const tally = votes.get(`${end.entity}|${fan.key}`)!;
      end.side = [...tally.entries()].sort((left, right) => right[1] - left[1] || byString(left[0], right[0]))[0]![0];
    }
  }
  const slotKeyOf = (end: PendingEnd): string => {
    if (end.slot !== undefined) return "~" + end.slot;
    const fan = fanOf(end);
    if (fan !== undefined) return `~fan:${fan.key}`;
    return end.port !== undefined && !parallel.has(end.edge) ? `~${end.port}` : `${end.edge}#${end.role}`;
  };
  const lengthOf = (entity: EntityRef, side: PortSide): number => {
    const rect = rects.get(entity)!;
    return side === "east" || side === "west" ? rect.height : rect.width;
  };
  /** Slots a fixed side holds at the declared spacing, inside its corner insets. */
  const fixedCapacity = (entity: EntityRef, side: PortSide): number => {
    const length = lengthOf(entity, side);
    const inset = input.cornerInset !== undefined && input.cornerInset > 0 ? Math.min(input.cornerInset, length / 2) : 0;
    return Math.max(1, Math.floor(Math.max(0, length - 2 * inset) / metrics.slotSpacing) + 1);
  };
  if (fixed === true && input.spill !== undefined) {
    const avoid = input.spill.avoid;
    const alongOf = (end: PendingEnd, side: PortSide): number => {
      const other = centreOf(rects.get(end.other)!);
      return side === "east" || side === "west" ? other.y : other.x;
    };
    const stuck = new Set<string>();
    for (let round = 0; round <= ends.length; round += 1) {
      const sides = new Map<string, Map<string, PendingEnd[]>>();
      for (const end of ends) {
        const key = `${end.entity}|${end.side}`;
        const slots = sides.get(key) ?? sides.set(key, new Map()).get(key)!;
        (slots.get(slotKeyOf(end)) ?? slots.set(slotKeyOf(end), []).get(slotKeyOf(end))!).push(end);
      }
      const full = [...sides.keys()].sort(byString).find((key) => {
        if (stuck.has(key)) return false;
        const first = sides.get(key)!.values().next().value![0]!;
        return sides.get(key)!.size > fixedCapacity(first.entity, first.side);
      });
      if (full === undefined) break;
      const slots = sides.get(full)!;
      const { entity, side } = slots.values().next().value![0]!;
      const vertical = side === "east" || side === "west";
      const centre = centreOf(rects.get(entity)!);
      const mean = (members: readonly PendingEnd[]): number => members.reduce((sum, end) => sum + alongOf(end, side), 0) / members.length;
      const ordered = [...slots.entries()].sort((left, right) => mean(left[1]) - mean(right[1]) || byString(left[0], right[0]));
      const room = (to: PortSide): boolean =>
        avoid?.(entity, to) !== true && (sides.get(`${entity}|${to}`)?.size ?? 0) < fixedCapacity(entity, to);
      const movable = (members: readonly PendingEnd[]): boolean =>
        members.every((end) => end.port === undefined && end.slot === undefined && !end.inner && end.entity !== end.other && input.sideOverrides?.get(end.edge)?.turn !== true);
      // The outermost slot leans to the neighbouring side at its end of this one.
      const low: PortSide = vertical ? "north" : "west";
      const high: PortSide = vertical ? "south" : "east";
      const reach = (members: readonly PendingEnd[]): number => Math.abs(mean(members) - (vertical ? centre.y : centre.x));
      const candidates = [
        { members: ordered[0]![1], to: low },
        { members: ordered[ordered.length - 1]![1], to: high },
      ].filter((candidate) => movable(candidate.members) && room(candidate.to));
      if (candidates.length === 0) {
        stuck.add(full);
        continue;
      }
      const chosen = candidates.length === 2 && reach(candidates[1]!.members) > reach(candidates[0]!.members) ? candidates[1]! : candidates[0]!;
      for (const end of chosen.members) end.side = chosen.to;
    }
  }

  const groups = new Map<string, PendingEnd[]>();
  for (const end of ends) {
    const key = `${end.entity}|${end.side}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(end);
  }

  const placed = new Map<string, Dock>();
  const demands: SideDemand[] = [];
  const fixedOverflows: FixedOverflow[] = [];
  for (const key of [...groups.keys()].sort(byString)) {
    const group = groups.get(key)!;
    const entity = group[0]!.entity;
    const side = group[0]!.side;
    const rect = rects.get(entity)!;
    const vertical = side === "east" || side === "west";
    // L-R9 takes priority over port sharing: a parallel end never takes the
    // port key, even when it carries a port.
    const slotKey = slotKeyOf;
    const representative = (members: readonly PendingEnd[]): PendingEnd =>
      [...members].sort(
        (left, right) => byString(left.edge, right.edge) || byString(left.role, right.role),
      )[0]!;
    const turns = (end: PendingEnd): boolean => input.sideOverrides?.get(end.edge)?.turn === true;
    const selfCentre = centreOf(rect);
    const position = (end: PendingEnd) => {
      const other = centreOf(rects.get(end.other)!);
      const at = vertical ? other.y : other.x;
      if (!turns(end)) return at;
      // U-channels sit outside the ordinary slots, on the side of their other
      // end, the nearest other end closest to it.
      return (at < (vertical ? selfCentre.y : selfCentre.x) ? -U_TURN_OFFSET : U_TURN_OFFSET) - at;
    };
    const slots = new Map<string, PendingEnd[]>();
    for (const end of group) (slots.get(slotKey(end)) ?? slots.set(slotKey(end), []).get(slotKey(end))!).push(end);
    const meanPosition = (key: string): number | undefined => {
      if (!key.startsWith("~fan:")) return undefined;
      const members = slots.get(key)!;
      return members.reduce((sum, end) => sum + position(end), 0) / members.length;
    };
    const sortedKeys = [...slots.keys()].sort((left, right) => {
      const first = representative(slots.get(left)!);
      const second = representative(slots.get(right)!);
      const a = meanPosition(left) ?? position(first);
      const b = meanPosition(right) ?? position(second);
      if (a !== b) return a - b;
      // Same other end: U-channels of one pair nest, the smallest relation id
      // nearest to the other end (it is routed first and takes the shallowest lane).
      if (turns(first) && turns(second) && a > 0) return byString(right, left);
      return byString(left, right);
    });
    const flowEdge = new Map(graph.edges.filter((edge) => edge.flowRank !== undefined && edge.source.slot === undefined && edge.target.slot === undefined).map((edge) => [edge.id, edge]));
    const runOf = (key: string): string | undefined => {
      const members = slots.get(key)!;
      const end = representative(members);
      const edge = flowEdge.get(end.edge);
      return members.length !== 1 || edge === undefined ? undefined : [edge.source.entity, edge.target.entity].sort().join("|") + "|" + String(turns(end));
    };
    const orderedKeys = permuteFlowRuns(sortedKeys, runOf, (key) => flowEdge.get(representative(slots.get(key)!).edge)!.flowRank!, (key) => {
      const end = representative(slots.get(key)!); return turns(end) && position(end) > 0;
    });
    const flowRun = sortedKeys.some((key) => runOf(key) !== undefined && sortedKeys.filter((other) => runOf(other) === runOf(key)).length > 1);
    const thickness = group.reduce(
      (widest, end) => (end.label === undefined ? widest : Math.max(widest, vertical ? end.label.height : end.label.width)),
      0,
    );
    const length = vertical ? rect.height : rect.width;
    const count = orderedKeys.length;
    const wanted = Math.max(slotSpacingFor(metrics, count >= 2 ? thickness : 0), flowRun ? (input.flowBadgeSize ?? 0) + metrics.labelMargin : 0);
    if (fixed === true) {
      const inset = input.cornerInset !== undefined && input.cornerInset > 0
        ? Math.min(input.cornerInset, length / 2)
        : 0;
      const usableLength = Math.max(0, length - 2 * inset);
      const capacity = Math.max(1, Math.floor(usableLength / wanted) + 1);
      const centre = centreOf(rect);
      const pointFor = (offset: number): Vec2 =>
        side === "east"
          ? { x: rect.x + rect.width, y: centre.y + offset }
          : side === "west"
            ? { x: rect.x, y: centre.y + offset }
            : side === "north"
              ? { x: centre.x + offset, y: rect.y }
              : { x: centre.x + offset, y: rect.y + rect.height };
      const anchorFor = (point: Vec2): number =>
        vertical ? (point.y - rect.y) / rect.height : (point.x - rect.x) / rect.width;
      const reserved = input.reservedSlots?.get(key);
      if (reserved !== undefined && reserved.length > 0 && count <= capacity) {
        const minCoord = (vertical ? rect.y : rect.x) + inset;
        const maxCoord = (vertical ? rect.y + rect.height : rect.x + rect.width) - inset;
        const usedCoords: number[] = [...reserved];
        orderedKeys.forEach((slot, index) => {
          const ideal = (vertical ? centre.y : centre.x) + (index - (count - 1) / 2) * wanted;
          let chosen = Math.max(minCoord, Math.min(maxCoord, ideal));
          const isFree = (c: number): boolean =>
            c >= minCoord - 1e-4 && c <= maxCoord + 1e-4 && usedCoords.every((u) => Math.abs(u - c) >= wanted - 1e-4);
          if (!isFree(chosen)) {
            for (let step = 1; step <= 24; step += 1) {
              const plus = chosen + step * wanted;
              if (isFree(plus)) { chosen = plus; break; }
              const minus = chosen - step * wanted;
              if (isFree(minus)) { chosen = minus; break; }
            }
          }
          usedCoords.push(chosen);
          const point = pointFor(chosen - (vertical ? centre.y : centre.x));
          const anchor = anchorFor(point);
          for (const end of slots.get(slot)!) {
            const normal = SIDE_NORMAL[side];
            placed.set(`${end.edge}#${end.role}`, {
              entity,
              point,
              side,
              exit: end.inner ? { x: -normal.x, y: -normal.y } : normal,
              order: index,
              anchor,
              ...(end.port === undefined ? {} : { port: end.port }),
            });
          }
        });
      } else if (count <= capacity) {
        // Head-aware pitch: two neighbouring heads keep their half-widths and a gap between them.
        // The offsets stay the uniform ones whenever no pair asks for more than the slot spacing,
        // or the wider pitch would not fit the side.
        const halfOf = (slot: string): number =>
          input.headHalfWidth === undefined ? 0 : Math.max(0, ...slots.get(slot)!.map((end) => input.headHalfWidth!(end.edge, end.role)));
        const steps = orderedKeys.slice(1).map((slot, index) => Math.max(wanted, halfOf(orderedKeys[index]!) + halfOf(slot) + HEAD_GAP));
        const span = steps.reduce((sum, step) => sum + step, 0);
        const headAware = input.headHalfWidth !== undefined && steps.some((step) => step > wanted) && span <= usableLength + 1e-9;
        const offsets: number[] = [];
        if (headAware) {
          let at = -span / 2;
          offsets.push(at);
          for (const step of steps) offsets.push((at += step));
        }
        orderedKeys.forEach((slot, index) => {
          const offset = headAware ? offsets[index]! : (index - (count - 1) / 2) * wanted;
          const point = pointFor(offset);
          const anchor = anchorFor(point);
          for (const end of slots.get(slot)!) {
            const normal = SIDE_NORMAL[side];
            placed.set(`${end.edge}#${end.role}`, {
              entity,
              point,
              side,
              exit: end.inner ? { x: -normal.x, y: -normal.y } : normal,
              order: index,
              anchor,
              ...(end.port === undefined ? {} : { port: end.port }),
            });
          }
        });
      } else {
        const declared = [...slots.keys()].sort(byString);
        const fittedSet = new Set(declared.slice(0, capacity));
        const fittedOrdered = orderedKeys.filter((slot) => fittedSet.has(slot));
        const fittedPoints = new Map<string, { point: Vec2; anchor: number; order: number }>();
        fittedOrdered.forEach((slot, index) => {
          const offset = (index - (fittedOrdered.length - 1) / 2) * wanted;
          const point = pointFor(offset);
          const anchor = anchorFor(point);
          fittedPoints.set(slot, { point, anchor, order: index });
          for (const end of slots.get(slot)!) {
            const normal = SIDE_NORMAL[side];
            placed.set(`${end.edge}#${end.role}`, {
              entity,
              point,
              side,
              exit: end.inner ? { x: -normal.x, y: -normal.y } : normal,
              order: index,
              anchor,
              ...(end.port === undefined ? {} : { port: end.port }),
            });
          }
        });
        const fullIndex = new Map<string, number>();
        orderedKeys.forEach((slot, index) => fullIndex.set(slot, index));
        const fittedList = [...fittedPoints.entries()];
        for (const slot of declared.slice(capacity)) {
          const idealOffset = ((fullIndex.get(slot) ?? 0) - (count - 1) / 2) * wanted;
          const ideal = vertical ? centre.y + idealOffset : centre.x + idealOffset;
          let best = fittedList[0]!;
          let bestDistance = Number.POSITIVE_INFINITY;
          for (const [, fitted] of fittedList) {
            const at = vertical ? fitted.point.y : fitted.point.x;
            const distance = Math.abs(at - ideal);
            if (distance < bestDistance) {
              bestDistance = distance;
              best = fittedList.find(([, candidate]) => candidate === fitted)!;
            }
          }
          const nearest = best[1]!;
          for (const end of slots.get(slot)!) {
            const normal = SIDE_NORMAL[side];
            placed.set(`${end.edge}#${end.role}`, {
              entity,
              point: nearest.point,
              side,
              exit: end.inner ? { x: -normal.x, y: -normal.y } : normal,
              order: nearest.order,
              anchor: nearest.anchor,
              ...(end.port === undefined ? {} : { port: end.port }),
            });
          }
        }
        fixedOverflows.push({ entity, side, required: count, fitted: capacity });
      }
      continue;
    }
    if (count >= 2 && wanted * (count + 1) > length) {
      demands.push({ entity, side, needed: wanted * (count + 1), available: length });
    }
    const spacing = Math.min(wanted, length / (count + 1));
    const centre = centreOf(rect);
    orderedKeys.forEach((slot, index) => {
      const offset = (index - (count - 1) / 2) * spacing;
      const point: Vec2 =
        side === "east"
          ? { x: rect.x + rect.width, y: centre.y + offset }
          : side === "west"
            ? { x: rect.x, y: centre.y + offset }
            : side === "north"
              ? { x: centre.x + offset, y: rect.y }
              : { x: centre.x + offset, y: rect.y + rect.height };
      const anchor = vertical ? (point.y - rect.y) / rect.height : (point.x - rect.x) / rect.width;
      for (const end of slots.get(slot)!) {
        const normal = SIDE_NORMAL[side];
        placed.set(`${end.edge}#${end.role}`, {
          entity,
          point,
          side,
          exit: end.inner ? { x: -normal.x, y: -normal.y } : normal,
          order: index,
          anchor,
          ...(end.port === undefined ? {} : { port: end.port }),
        });
      }
    });
  }

  const docks = new Map<RelationRef, EdgeDocks>();
  for (const edge of graph.edges) {
    docks.set(edge.id, { source: placed.get(`${edge.id}#source`)!, target: placed.get(`${edge.id}#target`)! });
  }
  return { docks, demands, fixedOverflows };
}
