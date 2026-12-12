/**
 * ERD render plan (DESIGN-r2 §6.1): the one internal geometry contract that
 * ranking, skeleton selection, channel/slot capacity and label reservation
 * share. Presentation never repositions a card, a port or a label: it paints
 * the frames this plan commits.
 *
 * The lot that owns this module is the geometry contract, not the integrated
 * solver: routes and markers still come from the shared router until the
 * routing lot replaces it. What is committed here is every input the solver
 * needs — deterministic ranks with hub bands, a bounded skeleton enumeration, a
 * monotone channel vector with the §6.7 termination potential, the §6.3 port
 * slots and the §8.2 label reservations.
 *
 * Determinism: every collection is canonicalised by code-unit ID order, every
 * comparison has an explicit tie-break, and nothing reads the clock, a random
 * source or the DOM. Two runs on one document produce byte-identical JSON.
 */
import type { EntityRef, SemanticDocument } from '@sentropic/diagram-core';
import {
  ERD_CARD_GEOMETRY as FRAME,
  ERD_GEOMETRY as T,
  ellipsizeErdText,
  erdCardHeight,
  erdFields,
  erdKeyBadges,
  erdRowCapacity,
  erdText,
  erdTextWidth,
  measureErdCard,
  type ErdDetailLevel
} from '../presentation/erd.js';
import type { LineMeasurer } from './measure.js';
import { ERD_ROUTE_GEOMETRY, routeErd, type ErdPoint, type ErdRouteClass, type ErdRoutedEnd, type ErdRouteRequest, type ErdRouteSolution } from './erdRoute.js';
import type { Rect } from '../transform.js';

/** Layout contract of the layered grid (DESIGN-r2 §§3, 5.3, 6.2, 6.3, 6.7, 8.1). */
export const ERD_PLAN_GEOMETRY = {
  /** Interior inline channel (between two cards of a band), from the card token (§6.2). */
  channelInline: T.gapInline,
  /** Interior block channel (between two bands), from the card token (§6.2). */
  channelBlock: T.gapBlock,
  /** Exterior channel around the whole grid (§6.2). */
  channelOuter: 48,
  /** Presized side exterior channels (§6.2): wide enough for bypass runs whose
   * stub segments can host a pill and cross no committed route. */
  channelOuterSide: 96,
  /** Every committed enlargement of a channel is 8 world units (§6.2). */
  channelStep: 8,
  /** Hard cap of one channel, whatever the demand (§6.2). */
  channelCap: 512,
  /** Routing tracks have pitch 24 and stop 24 units inside a channel (§6.2). */
  trackPitch: 24,
  /** Port slots: `24 + 24i`, latest coordinate `L − 24` (§6.3). */
  slotPitch: 24,
  slotInset: 24,
  /** Host padding per side, so the content width is `V − 32` (§3). */
  hostPadding: 16,
  /** Grid height budget in CSS px; vertical scrolling is permitted (§3). */
  heightBudget: 3000,
  /** Scale floor of a grid skeleton (§3.1). */
  minScale: 2 / 3,
  /** Slight-unzoom tiers, before a detour may be considered (§3.1). */
  scaleTiers: [1, 0.95, 0.9, 0.85],
  /** At most 28 grid skeletons (§6.7). */
  maxSkeletons: 28,
  /** At most 5,000,000 candidate evaluations across grid attempts (§6.7). */
  maxCandidateEvaluations: 5_000_000,
  /** Evaluations one skeleton may spend before it is abandoned for the next (§6.7). */
  skeletonEvaluations: 1_500_000,
  /** Grid search is skipped past these sizes; panel mode takes over (§6.7). */
  maxGridEntities: 128,
  maxGridRelations: 256,
  /** Consecutive cards per band, in candidate order (§5.3). */
  bandSizes: [1, 2, 3, 4],
  /** Relationship pill of §8.1: 12-unit text, 16-unit line, 8/4 padding, 192 cap. */
  pill: { fontSize: 12, lineHeight: 16, paddingX: 8, paddingY: 4, maxWidth: 192, maxHeight: 56, clearance: 16 },
  /** Marker envelope and endpoint stub of §7. */
  markerEnvelope: { width: 22, height: 16, stub: 24 }
} as const;

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

type ErdRelation = SemanticDocument['relations'][string];
type CardinalityClass = 'one' | 'optional-one' | 'many' | 'optional-many';

const cardinalityClass = (value: string): CardinalityClass =>
  value === '1' ? 'one' : value === '0..1' ? 'optional-one' : value === '1..n' ? 'many' : 'optional-many';

/** Owner entity of a relation endpoint, whether it targets an entity or a field port. */
export function erdEndpointOwner(document: SemanticDocument, target: string): EntityRef {
  return (document.ports[target]?.owner ?? target) as EntityRef;
}

/**
 * §5.1: which endpoint is the ranking parent. The cardinality matrix is
 * complete — maximum-one before many, required-one before optional-one, and the
 * `to` endpoint on equal maximum-one cardinalities — with many-to-many broken by
 * the lower entity ID. Self-relationships never participate in ranking.
 */
export function erdRankingParent(document: SemanticDocument, relation: ErdRelation): 'from' | 'to' | 'lower' {
  const from = relation.endpoints.find(end => end.role === 'from')!;
  const to = relation.endpoints.find(end => end.role !== 'from')!;
  const fromClass = cardinalityClass(erdText(relation.attributes, from.role + 'Cardinality'));
  const toClass = cardinalityClass(erdText(relation.attributes, to.role + 'Cardinality'));
  const maximumOne = (value: CardinalityClass): boolean => value === 'one' || value === 'optional-one';
  const required = (value: CardinalityClass): boolean => value === 'one';
  if (maximumOne(fromClass) && !maximumOne(toClass)) return 'from';
  if (!maximumOne(fromClass) && maximumOne(toClass)) return 'to';
  // Conductor decision (decide-and-trace): in a specialization or generalization the
  // supertype sits ABOVE its subtypes, as in standard ERD and class practice. The
  // supertype end of such a pair is the optional-one end (a party is at most one
  // person; a person is exactly one party), so between a required-one and an
  // optional-one the OPTIONAL-one endpoint is the ranking parent. This overrides
  // the §5.1 matrix cell and the 11.2 core acceptance now agree.
  if (maximumOne(fromClass) && maximumOne(toClass)) return required(fromClass) && !required(toClass) ? 'to' : !required(fromClass) && required(toClass) ? 'from' : 'to';
  return 'lower';
}

export interface ErdRankEdge {
  readonly relation: string;
  readonly from: EntityRef;
  readonly to: EntityRef;
  /** The relation was oriented this way before the DFS reversed it for ranking only. */
  readonly reversed: boolean;
}

export interface ErdRanking {
  /** Canonical entity order (code-unit IDs). */
  readonly order: readonly EntityRef[];
  /** Incident endpoint degree: every endpoint incidence counts, a self-loop counts two (§5.3). */
  readonly degree: Readonly<Record<string, number>>;
  /** Entities of degree ≥ 7 (§5.3). */
  readonly hubs: readonly EntityRef[];
  /** Ranks in painting order; each rank is barycentre-ordered (§5.2). */
  readonly ranks: readonly (readonly EntityRef[])[];
  readonly rankOf: Readonly<Record<string, number>>;
  /** Weakly connected components, each ordered by its lowest entity ID (§5.2). */
  readonly components: readonly (readonly EntityRef[])[];
  readonly edges: readonly ErdRankEdge[];
}

/** Deterministic ranks of §5.2: canonical order, WCCs, DFS + back-edge reversal, longest path, 4+4 barycentre sweeps. */
export function erdRanking(document: SemanticDocument): ErdRanking {
  const order = Object.keys(document.entities).sort(byCodeUnit) as EntityRef[];
  const rankable = Object.keys(document.relations).sort(byCodeUnit);
  const degree: Record<string, number> = {};
  for (const id of order) degree[id] = 0;
  for (const id of rankable) {
    const relation = document.relations[id]!;
    for (const end of relation.endpoints) {
      const owner = erdEndpointOwner(document, end.target);
      degree[owner] = (degree[owner] ?? 0) + 1;
    }
  }
  // Oriented non-self edges, then the DFS that reverses back edges for ranking.
  type Edge = { relation: string; parent: EntityRef; child: EntityRef };
  const oriented: Edge[] = [];
  for (const id of rankable) {
    const relation = document.relations[id]!;
    const owners = relation.endpoints.map(end => erdEndpointOwner(document, end.target));
    if (owners[0] === owners[1]) continue;
    const parent = erdRankingParent(document, relation);
    const from = owners.find((_, index) => relation.endpoints[index]!.role === 'from')!;
    const to = owners.find((_, index) => relation.endpoints[index]!.role !== 'from')!;
    const head = parent === 'lower' ? (byCodeUnit(from, to) <= 0 ? from : to) : parent === 'from' ? from : to;
    const tail = head === from ? to : from;
    oriented.push({ relation: id, parent: head, child: tail });
  }
  const adjacency = new Map<EntityRef, Edge[]>(order.map(id => [id, [] as Edge[]]));
  for (const edge of oriented) adjacency.get(edge.parent)!.push(edge);
  for (const edges of adjacency.values()) edges.sort((a, b) => byCodeUnit(a.child, b.child) || byCodeUnit(a.relation, b.relation));
  // Weakly connected components, ordered by lowest entity ID.
  const undirected = new Map<EntityRef, Set<EntityRef>>(order.map(id => [id, new Set<EntityRef>()]));
  for (const edge of oriented) {
    undirected.get(edge.parent)!.add(edge.child);
    undirected.get(edge.child)!.add(edge.parent);
  }
  const componentOf = new Map<EntityRef, number>();
  const components: EntityRef[][] = [];
  for (const id of order) {
    if (componentOf.has(id)) continue;
    const index = components.length, members: EntityRef[] = [], queue: EntityRef[] = [id];
    componentOf.set(id, index);
    while (queue.length > 0) {
      const current = queue.shift()!;
      members.push(current);
      for (const peer of [...undirected.get(current)!].sort(byCodeUnit)) {
        if (componentOf.has(peer)) continue;
        componentOf.set(peer, index);
        queue.push(peer);
      }
    }
    components.push(members.sort(byCodeUnit));
  }
  // DFS in canonical order; a back edge (target on the stack) is reversed for ranking.
  const state = new Map<EntityRef, 0 | 1 | 2>(order.map(id => [id, 0]));
  const reversed = new Set<string>();
  const visit = (root: EntityRef): void => {
    const stack: { entity: EntityRef; index: number }[] = [{ entity: root, index: 0 }];
    state.set(root, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const edges = adjacency.get(frame.entity)!;
      if (frame.index >= edges.length) {
        state.set(frame.entity, 2);
        stack.pop();
        continue;
      }
      const edge = edges[frame.index]!;
      frame.index += 1;
      const target = edge.child;
      const status = state.get(target) ?? 0;
      if (status === 1) reversed.add(edge.relation);
      else if (status === 0) {
        state.set(target, 1);
        stack.push({ entity: target, index: 0 });
      }
    }
  };
  for (const id of order) if (state.get(id) === 0) visit(id);
  const edges: ErdRankEdge[] = oriented.map(edge => ({
    relation: edge.relation,
    from: reversed.has(edge.relation) ? edge.child : edge.parent,
    to: reversed.has(edge.relation) ? edge.parent : edge.child,
    reversed: reversed.has(edge.relation)
  })).sort((a, b) => byCodeUnit(a.relation, b.relation));
  // Longest-path ranks over the acyclic ranking graph, in canonical order.
  const rankOf: Record<string, number> = {};
  for (const id of order) rankOf[id] = 0;
  const indegree = new Map<EntityRef, number>(order.map(id => [id, 0]));
  const children = new Map<EntityRef, EntityRef[]>(order.map(id => [id, [] as EntityRef[]]));
  for (const edge of edges) {
    indegree.set(edge.to, indegree.get(edge.to)! + 1);
    children.get(edge.from)!.push(edge.to);
  }
  for (const list of children.values()) list.sort(byCodeUnit);
  const ready = order.filter(id => indegree.get(id) === 0).sort(byCodeUnit);
  const topological: EntityRef[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    topological.push(id);
    for (const child of children.get(id)!) {
      rankOf[child] = Math.max(rankOf[child]!, rankOf[id]! + 1);
      indegree.set(child, indegree.get(child)! - 1);
      if (indegree.get(child) === 0) {
        ready.push(child);
        ready.sort(byCodeUnit);
      }
    }
  }
  const depth = topological.reduce((max, id) => Math.max(max, rankOf[id]!), 0);
  let ranks: EntityRef[][] = Array.from({ length: depth + 1 }, () => [] as EntityRef[]);
  for (const id of order) ranks[rankOf[id]!]!.push(id);
  const neighbours = (id: EntityRef): EntityRef[] => [
    ...edges.filter(edge => edge.from === id).map(edge => edge.to),
    ...edges.filter(edge => edge.to === id).map(edge => edge.from)
  ];
  const neighbourOf = new Map<EntityRef, EntityRef[]>(order.map(id => [id, neighbours(id).sort(byCodeUnit)]));
  // Exactly four downward and four upward barycentre sweeps, ties broken by ID (§5.2).
  for (let sweep = 0; sweep < 8; sweep += 1) {
    const downward = sweep % 2 === 0;
    const indexes = ranks.map((_, index) => index);
    for (const rankIndex of downward ? indexes : indexes.reverse()) {
      const reference = downward ? rankIndex - 1 : rankIndex + 1;
      if (reference < 0 || reference >= ranks.length) continue;
      const referenceOrder = new Map(ranks[reference]!.map((id, index) => [id, index]));
      const current = new Map(ranks[rankIndex]!.map((id, index) => [id, index]));
      const barycentre = (id: EntityRef): number => {
        const positions = neighbourOf.get(id)!.map(peer => referenceOrder.get(peer)).filter((value): value is number => value !== undefined);
        // A card with no neighbour in the adjacent rank keeps its slot.
        return positions.length === 0 ? (current.get(id) ?? 0) : positions.reduce((sum, value) => sum + value, 0) / positions.length;
      };
      ranks[rankIndex] = [...ranks[rankIndex]!].sort((a, b) => barycentre(a) - barycentre(b) || byCodeUnit(a, b));
    }
  }
  return {
    order,
    degree,
    hubs: order.filter(id => degree[id]! >= 7),
    ranks,
    rankOf,
    components,
    edges
  };
}

export interface ErdBand {
  readonly rank: number;
  readonly index: number;
  readonly entities: readonly EntityRef[];
}

/**
 * §5.3 bands, packed in two dimensions: entities are taken in rank order and
 * each goes to the first band, below the bands of all its ranking parents, that
 * still has room (at most `columns` cards). A parent therefore is always in an
 * earlier band, so a supertype is above its subtypes, but a rank no longer needs
 * a band of its own: a chain of single-card ranks packs into rows of
 * `columns` cards instead of one column. A hub keeps a solitary band.
 */
export function erdBands(ranking: ErdRanking, columns: number): ErdBand[] {
  const hubs = new Set(ranking.hubs);
  const parents = new Map<EntityRef, EntityRef[]>(ranking.order.map(id => [id, [] as EntityRef[]]));
  for (const edge of ranking.edges) parents.get(edge.to)!.push(edge.from);
  const bandOf = new Map<EntityRef, number>();
  const bands: EntityRef[][] = [];
  for (const entity of ranking.ranks.flat()) {
    let band = Math.max(0, ...parents.get(entity)!.map(parent => (bandOf.get(parent) ?? -1) + 1));
    for (;; band += 1) {
      const members = (bands[band] ??= []);
      const solitary = hubs.has(entity) || members.some(member => hubs.has(member));
      if (members.length === 0 || (!solitary && members.length < columns)) {
        members.push(entity);
        break;
      }
    }
    bandOf.set(entity, band);
  }
  return bands.filter(members => members.length > 0).map((entities, index) => ({
    rank: Math.min(...entities.map(entity => ranking.rankOf[entity]!)), index, entities
  }));
}

export interface ErdFrame extends Rect {
  readonly entity: EntityRef;
  readonly rank: number;
  readonly band: number;
  readonly column: number;
}

export interface ErdGrid {
  readonly frames: readonly ErdFrame[];
  readonly width: number;
  readonly height: number;
  /** Routing track coordinates of every channel, interior and exterior (§6.2). */
  readonly trackX: readonly number[];
  readonly trackY: readonly number[];
}

/** Exterior channels: left, top, right, bottom (§6.2, 48 world units each at first). */
export type ErdOuter = readonly [number, number, number, number];

/** Track centres of one channel: 24 inside the start, pitch 24, stopping 24 before the end (§6.2). */
export function erdChannelTracks(start: number, size: number): number[] {
  const out: number[] = [];
  for (let offset = ERD_PLAN_GEOMETRY.trackPitch; offset <= size - ERD_PLAN_GEOMETRY.trackPitch; offset += ERD_PLAN_GEOMETRY.trackPitch) out.push(start + offset);
  return out;
}

/** Place the bands on the column grid: top-aligned rows, fixed columns, one channel vector. */
export function erdGrid(bands: readonly ErdBand[], ranking: ErdRanking, cardWidth: number, columns: number,
  inlineChannels: readonly number[], blockChannels: readonly number[], outer: ErdOuter = [48, 48, 48, 48]): ErdGrid {
  void ranking;
  const [left, top, right, bottom] = outer;
  const cardHeight = erdCardHeight(cardWidth);
  const frames: ErdFrame[] = [];
  const trackX: number[] = [...erdChannelTracks(0, left)];
  const columnX = (column: number): number => left + column * cardWidth + inlineChannels.slice(0, column).reduce((sum, size) => sum + size, 0);
  for (let c = 0; c < columns - 1; c += 1) trackX.push(...erdChannelTracks(columnX(c) + cardWidth, inlineChannels[c] ?? 0));
  const inline = inlineChannels.reduce((sum, size) => sum + size, 0);
  const width = left + right + columns * cardWidth + inline;
  trackX.push(...erdChannelTracks(width - right, right));
  const trackY: number[] = [...erdChannelTracks(0, top)];
  let y = top;
  bands.forEach((band, bandIndex) => {
    band.entities.forEach((entity, column) => {
      frames.push({ entity, rank: ranking.rankOf[entity]!, band: bandIndex, column, x: columnX(column), y, width: cardWidth, height: cardHeight });
    });
    y += cardHeight;
    if (bandIndex < bands.length - 1) trackY.push(...erdChannelTracks(y, blockChannels[bandIndex] ?? 0));
    y += blockChannels[bandIndex] ?? 0;
  });
  const block = blockChannels.reduce((sum, size) => sum + size, 0);
  const height = top + bottom + bands.length * cardHeight + block;
  trackY.push(...erdChannelTracks(height - bottom, bottom));
  return { frames, width, height, trackX, trackY };
}

export interface ErdSlot {
  readonly relation: string;
  readonly role: 'from' | 'to';
  readonly entity: EntityRef;
  readonly side: 'north' | 'east' | 'south' | 'west';
  readonly coordinate: number;
  readonly capacity: number;
  readonly index: number;
}

/** Slot capacity of one side: `max(0, floor((L − 48) / 24) + 1)` (§6.3). */
export function erdSlotCapacity(length: number): number {
  const { slotPitch, slotInset } = ERD_PLAN_GEOMETRY;
  return Math.max(0, Math.floor((length - 2 * slotInset) / slotPitch) + 1);
}

const SIDE_ORDER = ['north', 'east', 'south', 'west'] as const;

/**
 * §6.3 port allocation as a capacity contract. Preferred side: the facing sides
 * of two cards on different ranks (parent south, child north) or the facing
 * sides of two cards of one band; a self-loop tries south, east, north, west for
 * two slots on one side. When the preferred side is full the remaining legal
 * sides are tried in fixed N, E, S, W order, and an exhausted card rejects the
 * skeleton — the height never grows and the pitch never shrinks to make room.
 */
export function erdSlots(document: SemanticDocument, ranking: ErdRanking, frames: readonly ErdFrame[]): { slots: ErdSlot[]; exhausted?: string } {
  const frameOf = new Map(frames.map(frame => [frame.entity, frame]));
  const capacityOf = (frame: ErdFrame, side: ErdSlot['side']): number => erdSlotCapacity(side === 'north' || side === 'south' ? frame.width : frame.height);
  const used = new Map<string, number>();
  const keyOf = (entity: EntityRef, side: string): string => entity + '/' + side;
  const take = (entity: EntityRef, side: (typeof SIDE_ORDER)[number], frame: ErdFrame): number | undefined => {
    const capacity = capacityOf(frame, side);
    const next = used.get(keyOf(entity, side)) ?? 0;
    if (next >= capacity) return undefined;
    used.set(keyOf(entity, side), next + 1);
    return ERD_PLAN_GEOMETRY.slotInset + ERD_PLAN_GEOMETRY.slotPitch * next;
  };
  const slots: ErdSlot[] = [];
  const relations = Object.keys(document.relations).sort(byCodeUnit);
  for (const id of relations) {
    const relation = document.relations[id]!;
    const owners = relation.endpoints.map(end => erdEndpointOwner(document, end.target));
    const selfLoop = owners[0] === owners[1];
    const ordered = [...relation.endpoints].sort((a, b) => (a.role === 'from' ? 0 : 1) - (b.role === 'from' ? 0 : 1));
    // A self-loop reserves two distinct slots on one side before either end lands.
    if (selfLoop) {
      const owner = owners[0]!, frame = frameOf.get(owner);
      if (frame === undefined) return { slots, exhausted: 'missing frame of ' + owner };
      const side = SIDE_ORDER.find(candidate => capacityOf(frame, candidate) - (used.get(keyOf(owner, candidate)) ?? 0) >= 2);
      if (side === undefined) return { slots, exhausted: 'self-loop slots exhausted on ' + owner };
      for (const end of ordered) {
        const coordinate = take(owner, side, frame)!;
        slots.push({ relation: id, role: end.role === 'from' ? 'from' : 'to', entity: owner, side, coordinate, capacity: capacityOf(frame, side), index: (coordinate - ERD_PLAN_GEOMETRY.slotInset) / ERD_PLAN_GEOMETRY.slotPitch });
      }
      continue;
    }
    for (const end of ordered) {
      const entity = erdEndpointOwner(document, end.target);
      const peer = erdEndpointOwner(document, (relation.endpoints.find(other => other !== end) ?? end).target);
      const frame = frameOf.get(entity), peerFrame = frameOf.get(peer);
      if (frame === undefined || peerFrame === undefined) return { slots, exhausted: 'missing frame of ' + entity };
      const preferred: ErdSlot['side'] = ranking.rankOf[entity]! === ranking.rankOf[peer]!
        ? (frame.x <= peerFrame.x ? 'east' : 'west')
        : (ranking.rankOf[entity]! < ranking.rankOf[peer]! ? 'south' : 'north');
      const sides = [preferred, ...SIDE_ORDER.filter(side => side !== preferred)];
      let placed: ErdSlot | undefined;
      for (const side of sides) {
        const coordinate = take(entity, side, frame);
        if (coordinate === undefined) continue;
        placed = {
          relation: id, role: end.role === 'from' ? 'from' : 'to', entity, side, coordinate,
          capacity: capacityOf(frame, side), index: (coordinate - ERD_PLAN_GEOMETRY.slotInset) / ERD_PLAN_GEOMETRY.slotPitch
        };
        break;
      }
      if (placed === undefined) return { slots, exhausted: 'port slots exhausted on ' + entity };
      slots.push(placed);
    }
  }
  return { slots };
}

export interface ErdPill {
  readonly text: string;
  /** The primary line as painted: the text, ellipsized to the pill budget (§8.1). */
  readonly primaryLine: string;
  readonly truncated: boolean;
  readonly width: number;
  readonly height: number;
  /** Endpoint identifier lines of a field-bound relationship (§8.1). */
  readonly endpointLines: readonly string[];
}

/** §8.1 pill of one relationship: measured primary text, at most three lines, 192-unit cap. */
export function erdPill(document: SemanticDocument, relation: ErdRelation, measure?: LineMeasurer): ErdPill | undefined {
  const primary = erdText(relation.attributes, 'fromRole') + ' / ' + erdText(relation.attributes, 'toRole');
  const text = (erdText(relation.attributes, 'fromRole') !== '' && erdText(relation.attributes, 'toRole') !== '')
    ? primary
    : erdText(relation.attributes, 'label') || erdText(relation.attributes, 'name');
  const pill = ERD_PLAN_GEOMETRY.pill;
  const endpointLines = relation.endpoints.flatMap(end => {
    const port = document.ports[end.target];
    return port === undefined ? [] : [(end.role === 'from' ? 'from' : 'to') + ' ' + port.name];
  });
  if (text === '' && endpointLines.length === 0) return undefined;
  const budget = pill.maxWidth - 2 * pill.paddingX;
  const primaryLine = ellipsizeErdText(text, budget, measure, pill.fontSize);
  const lines = 1 + Math.min(2, endpointLines.length);
  const measuredWidth = erdTextWidth(text, measure, pill.fontSize);
  return {
    text,
    primaryLine: primaryLine.line,
    truncated: primaryLine.truncated,
    // Measured, never counted: the widest line plus both paddings, capped at 192.
    width: Math.min(pill.maxWidth, Math.max(2 * pill.paddingX + Math.min(budget, measuredWidth), pill.fontSize * 4)),
    height: Math.min(pill.maxHeight, lines * pill.lineHeight + 2 * pill.paddingY),
    endpointLines
  };
}

export interface ErdLabelReservation {
  readonly relation: string;
  readonly pill: ErdPill;
  /** The channel that must host the pill: inline between two columns, block between two bands. */
  readonly channel: { readonly axis: 'inline' | 'block'; readonly index: number };
  /** World units the channel must give the pill: `pillWidth + 16` inline, `pillHeight + 16` block (§8.2). */
  readonly required: number;
}

/**
 * §8.2 reservation interface: a pill centred on a horizontal segment of its own
 * route needs `pillWidth + 16` of inline room, and a block channel between two
 * bands must be tall enough for the pill plus clearance. The owning channel is
 * the first channel on the straight corridor between the two occurrences, which
 * is what the routing lot has to honour.
 */
export function erdLabelReservations(document: SemanticDocument, frames: readonly ErdFrame[], measure?: LineMeasurer): ErdLabelReservation[] {
  const frameOf = new Map(frames.map(frame => [frame.entity, frame]));
  const reservations: ErdLabelReservation[] = [];
  for (const id of Object.keys(document.relations).sort(byCodeUnit)) {
    const relation = document.relations[id]!;
    const pill = erdPill(document, relation, measure);
    if (pill === undefined) continue;
    const owners = relation.endpoints.map(end => erdEndpointOwner(document, end.target));
    const left = frameOf.get(owners[0]!), right = frameOf.get(owners[1]!);
    if (left === undefined || right === undefined) continue;
    // A self-relationship leaves and re-enters the same card on its own lane in
    // the exterior channel (§6.3): it has no interior channel to reserve, and no
    // grid channel would host a pill centred outside the grid.
    if (left === right) continue;
    const clearance = ERD_PLAN_GEOMETRY.pill.clearance;
    reservations.push(left.band === right.band && left.column !== right.column
      ? { relation: id, pill, channel: { axis: 'inline', index: Math.min(left.column, right.column) }, required: pill.width + clearance + 2 * ERD_ROUTE_GEOMETRY.stub }
      : { relation: id, pill, channel: { axis: 'block', index: Math.min(left.band, right.band) }, required: pill.height + clearance });
  }
  return reservations;
}

export type ErdPlanRefusalCode = 'erd-layout-infeasible';

export interface ErdPlanRefusal {
  readonly code: ErdPlanRefusalCode;
  readonly path: string;
  readonly message: string;
}

export interface ErdCardFrame {
  readonly entity: EntityRef;
  readonly rank: number;
  readonly band: number;
  readonly column: number;
  readonly frame: Rect;
  readonly detail: ErdDetailLevel;
  readonly visibleFields: number;
  readonly hiddenFields: number;
}

/** The pill of one relationship, placed by the router on a horizontal segment of its own route (§8.2). */
export interface ErdPlanPill {
  readonly box: Rect;
  readonly lines: readonly string[];
  readonly text: string;
  readonly truncated: boolean;
  readonly endpointLines: readonly string[];
}

export interface ErdPlanRoute {
  readonly relation: string;
  /** Complete orthogonal route, port to port, straight outward stub of at least 24 at both ends (§6.4). */
  readonly points: readonly ErdPoint[];
  readonly from: ErdRoutedEnd;
  readonly to: ErdRoutedEnd;
  readonly pill?: ErdPlanPill;
  readonly routeClass: ErdRouteClass;
  readonly bends: number;
  readonly crossings: number;
}

export interface ErdPlanAudit {
  readonly cards: number;
  /** Cards whose painted frame is not an exact 16:9 rectangle (§4.1). */
  readonly aspectErrors: number;
  /** Pairs of card frames that share interior (§11.2, zero tolerated). */
  readonly overlaps: number;
  /** Frames that leave the world bounds. */
  readonly outsideWorld: number;
  /** Cards whose rows or header would paint past the frame (§4.2). */
  readonly rowsOutsideFrame: number;
  readonly detailLevels: Readonly<Record<ErdDetailLevel, number>>;
  readonly keylessCards: number;
  readonly textWorld: { readonly body: number; readonly title: number; readonly pill: number };
  readonly textCss: { readonly body: number; readonly title: number; readonly pill: number };
  readonly floors: { readonly body: boolean; readonly title: boolean; readonly pill: boolean };
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly withinWidthBudget: boolean;
  readonly withinHeightBudget: boolean;
  /** True when the phone lot's panel mode would replace this grid (§9). */
  readonly phonePending: boolean;
  /** Routes by class, proper crossings and relations the router could not place (§11.3). */
  readonly routing: {
    readonly relations: number;
    readonly routed: number;
    readonly straight: number;
    readonly corridor: number;
    readonly detour: number;
    readonly crossings: number;
    readonly pills: number;
  };
}

export interface ErdSolverReport {
  readonly channelCount: number;
  readonly skeletonsEvaluated: number;
  readonly skeletonsRejected: number;
  readonly candidateEvaluations: number;
  readonly channelCommits: number;
  /** §6.7 potential `Σ(512 − size) / 8` left after the committed enlargements. */
  readonly channelPotential: number;
  /** No skeleton could be routed at the readable floor; the camera floor of the phone grid was used (text floors then fail in the audit). */
  readonly relaxedFloor?: true;
  /** Why the last rejected skeleton was rejected, for the annex and the audit. */
  readonly rejectedBecause?: string;
}

export interface ErdRenderPlan {
  readonly mode: 'grid' | 'phone-pending';
  readonly targetWidth: number;
  readonly contentWidth: number;
  readonly ranking: ErdRanking;
  readonly skeleton: {
    readonly cardWidth: number;
    readonly columns: number;
    readonly bands: number;
    readonly visibleFields: number;
    readonly cardHeight: number;
  };
  readonly channels: { readonly inline: readonly number[]; readonly block: readonly number[]; readonly outer: ErdOuter };
  readonly cards: readonly ErdCardFrame[];
  readonly slots: readonly ErdSlot[];
  readonly reservations: readonly ErdLabelReservation[];
  readonly routes: readonly ErdPlanRoute[];
  readonly scale: number;
  readonly world: Rect;
  readonly css: { readonly width: number; readonly height: number };
  readonly audit: ErdPlanAudit;
  readonly solver: ErdSolverReport;
}

export interface ErdPlanOptions {
  readonly targetWidth: number;
  readonly measureLines?: LineMeasurer;
}

export type ErdPlanResult =
  | { readonly status: 'planned'; readonly plan: ErdRenderPlan }
  | { readonly status: 'infeasible'; readonly refusals: readonly ErdPlanRefusal[] };

interface Candidate {
  readonly cardWidth: number;
  readonly columns: number;
  readonly bands: readonly ErdBand[];
  readonly visibleFields: number;
  readonly grid0: ErdGrid;
  readonly scale0: number;
}

interface Solved {
  readonly inline: readonly number[];
  readonly block: readonly number[];
  readonly outer: ErdOuter;
  readonly grid: ErdGrid;
  readonly scale: number;
  readonly commits: number;
  readonly solution: ErdRouteSolution;
}

const round = (value: number): number => Number(value.toFixed(6));
const overlaps = (frames: readonly Rect[]): number => {
  let count = 0;
  for (let i = 0; i < frames.length; i += 1)
    for (let j = i + 1; j < frames.length; j += 1) {
      const a = frames[i]!, b = frames[j]!, epsilon = 1e-6;
      if (a.x + a.width - epsilon > b.x && b.x + b.width - epsilon > a.x && a.y + a.height - epsilon > b.y && b.y + b.height - epsilon > a.y) count += 1;
    }
  return count;
};

type ChannelRef = { readonly kind: 'inline' | 'block' | 'outer'; readonly index: number };
const channelKey = (ref: ChannelRef): string => ref.kind + ':' + ref.index;

/**
 * Plan the drawing of one ERD document for one viewport width.
 *
 * Grid mode (content width ≥ 600) commits the first candidate of the §5.3
 * ordering that the integrated router can complete: ports, routes, markers'
 * stubs and pills are allocated together, so a candidate that leaves any
 * relationship unrouted is rejected and the next one is tried. Below 600 the
 * phone panels of §9 own the drawing and are not implemented yet, so the same
 * grid is planned with the readable-scale floor of the camera and
 * `mode: 'phone-pending'` says so in the audit instead of silently degrading.
 */
export function planErdGeometry(document: SemanticDocument, options: ErdPlanOptions): ErdPlanResult {
  const targetWidth = options.targetWidth;
  const contentWidth = Math.max(1, targetWidth - 2 * ERD_PLAN_GEOMETRY.hostPadding);
  const phonePending = contentWidth < 600;
  const floor = phonePending ? 0.3 : ERD_PLAN_GEOMETRY.minScale;
  const ranking = erdRanking(document);
  const entityCount = Object.keys(document.entities).length;
  const relationCount = Object.keys(document.relations).length;
  if (entityCount === 0) return { status: 'infeasible', refusals: [{ code: 'erd-layout-infeasible', path: 'document.entities', message: 'An ERD plan needs at least one entity' }] };
  if (!phonePending && (entityCount > ERD_PLAN_GEOMETRY.maxGridEntities || relationCount > ERD_PLAN_GEOMETRY.maxGridRelations))
    return {
      status: 'infeasible',
      refusals: [{
        code: 'erd-layout-infeasible',
        path: 'document',
        message: 'Grid search is bounded to ' + ERD_PLAN_GEOMETRY.maxGridEntities + ' entities and ' + ERD_PLAN_GEOMETRY.maxGridRelations + ' relationships; panel mode is not implemented yet'
      }]
    };

  let skeletons = 0, rejected = 0;
  let lastRejection: string | undefined;
  const budget = { remaining: ERD_PLAN_GEOMETRY.maxCandidateEvaluations };
  const relationIds = Object.keys(document.relations).sort(byCodeUnit);
  const pills = new Map(relationIds.map(id => [id, erdPill(document, document.relations[id]!, options.measureLines)] as const));

  // Cheap, route-free skeleton list in the §5.3 order; routing then runs lazily in that order.
  let chosen: Candidate | undefined, solved: Solved | undefined;
  let relaxed = false;
  // The readable floor first; only when no skeleton can be routed at it, the same search at the
  // camera floor, which the audit then reports as below the text floors (never silently).
  for (const passFloor of phonePending ? [floor] : [floor, 0.3]) {
  if (chosen !== undefined) break;
  relaxed = passFloor < floor;
  skeletons = 0;
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const cardWidth of FRAME.widths) {
    for (const columns of ERD_PLAN_GEOMETRY.bandSizes) {
      if (skeletons >= ERD_PLAN_GEOMETRY.maxSkeletons) break;
      skeletons += 1;
      if (erdRowCapacity(cardWidth) < 1) {
        rejected += 1;
        lastRejection = 'frame of ' + cardWidth + ' holds no row';
        continue;
      }
      const bands = erdBands(ranking, columns);
      const used = bands.reduce((max, band) => Math.max(max, band.entities.length), 1);
      const signature = cardWidth + '|' + bands.map(band => band.entities.join(',')).join('/');
      if (seen.has(signature)) continue;
      seen.add(signature);
      const inline = Array.from({ length: Math.max(0, used - 1) }, () => ERD_PLAN_GEOMETRY.channelInline);
      const block = Array.from({ length: Math.max(0, bands.length - 1) }, () => ERD_PLAN_GEOMETRY.channelBlock);
      const grid0 = erdGrid(bands, ranking, cardWidth, used, inline, block);
      const scale0 = Math.min(1, contentWidth / grid0.width, ERD_PLAN_GEOMETRY.heightBudget / grid0.height);
      if (scale0 < passFloor) {
        rejected += 1;
        lastRejection = cardWidth + 'px × ' + columns + ': scale ' + round(scale0) + ' is below the ' + round(passFloor) + ' floor';
        continue;
      }
      const visibleFields = grid0.frames.reduce((sum, frame) => sum + measureErdCard(document, frame.entity, false, options.measureLines, cardWidth).rows.filter(row => !row.overflow).length, 0);
      candidates.push({ cardWidth, columns: used, bands, visibleFields, grid0, scale0 });
    }
  }
  // §5.3 candidate ordering: visible fields, fewest bands, preferred label floor,
  // greatest initial scale, smallest world area, then width and band size.
  // One deviation, from the conductor brief (owner rule « on unzoom »): a
  // single-column grid is a fallback only — multi-column skeletons are tried
  // first, so a drawing that fits a 2D grid at the target unzoom never
  // degenerates into one tall column. Within each group the §5.3 order holds.
  const labelFloorTarget = 11;
  const labelFloorReached = (candidate: Candidate): number => candidate.scale0 * ERD_PLAN_GEOMETRY.pill.fontSize >= labelFloorTarget ? 1 : 0;
  const ordered = [...candidates].sort((a, b) =>
    (a.columns === 1 ? 1 : 0) - (b.columns === 1 ? 1 : 0)
    || b.visibleFields - a.visibleFields
    || a.bands.length - b.bands.length
    || labelFloorReached(b) - labelFloorReached(a)
    || b.scale0 - a.scale0
    || a.grid0.width * a.grid0.height - b.grid0.width * b.grid0.height
    || a.cardWidth - b.cardWidth
    || a.columns - b.columns);

  for (const candidate of ordered) {
    const attemptBudget = { remaining: Math.min(ERD_PLAN_GEOMETRY.skeletonEvaluations, budget.remaining) };
    const before = attemptBudget.remaining;
    const result = solveSkeleton(document, ranking, candidate, pills, contentWidth, passFloor, attemptBudget, options.measureLines);
    budget.remaining -= before - Math.max(0, attemptBudget.remaining);
    if ('reject' in result) {
      rejected += 1;
      lastRejection = candidate.cardWidth + 'px × ' + candidate.columns + ': ' + result.reject;
      if (budget.remaining <= 0) break;
      continue;
    }
    chosen = candidate;
    solved = result;
    break;
  }
  }
  if (chosen === undefined || solved === undefined)
    return {
      status: 'infeasible',
      refusals: [{
        code: 'erd-layout-infeasible',
        path: 'document',
        message: 'no 16:9 grid skeleton satisfied the channel, slot, route, width, height and scale capacity' + (lastRejection === undefined ? '' : ': ' + lastRejection)
      }]
    };
  const cardWidth = chosen.cardWidth;
  const grid = solved.grid;
  const cards: ErdCardFrame[] = grid.frames.map(frame => {
    const card = measureErdCard(document, frame.entity, false, options.measureLines, cardWidth);
    return {
      entity: frame.entity, rank: frame.rank, band: frame.band, column: frame.column,
      frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
      detail: card.detail, visibleFields: card.rows.filter(row => !row.overflow).length, hiddenFields: card.hiddenFields
    };
  });
  const world: Rect = { x: 0, y: 0, width: grid.width, height: grid.height };
  const scale = solved.scale;
  const css = { width: round(world.width * scale), height: round(world.height * scale) };
  const reservations = erdLabelReservations(document, grid.frames, options.measureLines);
  const routes: ErdPlanRoute[] = relationIds.flatMap(id => {
    const route = solved!.solution.routes.get(id);
    if (route === undefined) return [];
    const pill = pills.get(id);
    return [{
      relation: id, points: route.points, from: route.from, to: route.to,
      ...(route.pill === undefined || pill === undefined ? {} : {
        pill: { box: route.pill, lines: [pill.primaryLine, ...pill.endpointLines.slice(0, 2)].filter(line => line !== ''), text: pill.text, truncated: pill.truncated, endpointLines: pill.endpointLines }
      }),
      routeClass: route.routeClass, bends: route.bends, crossings: route.crossings
    }];
  });
  const slots: ErdSlot[] = routes.flatMap(route => (['from', 'to'] as const).map(role => {
    const end = route[role], rect = cards.find(card => card.entity === end.entity)!.frame;
    const length = end.side === 'north' || end.side === 'south' ? rect.width : rect.height;
    return { relation: route.relation, role, entity: end.entity as EntityRef, side: end.side, coordinate: end.coordinate, capacity: erdSlotCapacity(length), index: end.index };
  }));
  const detailLevels: Record<ErdDetailLevel, number> = { full: 0, keys: 0, header: 0 };
  let aspectErrors = 0, rowsOutsideFrame = 0, keyless = 0;
  for (const card of cards) {
    detailLevels[card.detail] += 1;
    if (Math.abs(card.frame.width * 9 / 16 - card.frame.height) > 1e-6) aspectErrors += 1;
    const measured = measureErdCard(document, card.entity, false, options.measureLines, cardWidth);
    if (measured.headerHeight + measured.rows.length * FRAME.rowHeight + FRAME.bottomInset > measured.height + 1e-6) rowsOutsideFrame += 1;
    if (erdFields(document, card.entity).every(field => erdKeyBadges(field).length === 0)) keyless += 1;
  }
  const textWorld = { body: T.fontSize, title: T.titleFontSize, pill: ERD_PLAN_GEOMETRY.pill.fontSize };
  const textCss = { body: round(textWorld.body * scale), title: round(textWorld.title * scale), pill: round(textWorld.pill * scale) };
  const classes = solved.solution.classes;
  const audit: ErdPlanAudit = {
    cards: cards.length,
    aspectErrors,
    overlaps: overlaps(cards.map(card => card.frame)),
    outsideWorld: cards.filter(card => card.frame.x < world.x - 1e-6 || card.frame.y < world.y - 1e-6
      || card.frame.x + card.frame.width > world.width + 1e-6 || card.frame.y + card.frame.height > world.height + 1e-6).length,
    rowsOutsideFrame,
    detailLevels,
    keylessCards: keyless,
    textWorld,
    textCss,
    floors: { body: textCss.body >= 11, title: textCss.title >= 12, pill: textCss.pill >= 8 },
    cssWidth: css.width,
    cssHeight: css.height,
    withinWidthBudget: css.width <= targetWidth,
    withinHeightBudget: css.height <= ERD_PLAN_GEOMETRY.heightBudget,
    phonePending,
    routing: {
      relations: relationIds.length, routed: routes.length, straight: classes.straight, corridor: classes.corridor, detour: classes.detour,
      crossings: solved.solution.crossings, pills: routes.filter(route => route.pill !== undefined).length
    }
  };
  const potential = (sizes: readonly number[]): number => sizes.reduce((sum, size) => sum + (ERD_PLAN_GEOMETRY.channelCap - size) / ERD_PLAN_GEOMETRY.channelStep, 0);
  return {
    status: 'planned',
    plan: {
      mode: phonePending ? 'phone-pending' : 'grid',
      targetWidth,
      contentWidth,
      ranking,
      skeleton: {
        cardWidth, columns: chosen.columns, bands: chosen.bands.length,
        visibleFields: chosen.visibleFields, cardHeight: erdCardHeight(cardWidth)
      },
      channels: { inline: solved.inline, block: solved.block, outer: solved.outer },
      cards,
      slots,
      reservations,
      routes,
      scale,
      world,
      css,
      audit,
      solver: {
        channelCount: solved.inline.length + solved.block.length + 4,
        skeletonsEvaluated: skeletons,
        skeletonsRejected: rejected,
        candidateEvaluations: ERD_PLAN_GEOMETRY.maxCandidateEvaluations - budget.remaining,
        channelCommits: solved.commits,
        channelPotential: round(potential(solved.inline) + potential(solved.block) + potential(solved.outer)),
        ...(relaxed ? { relaxedFloor: true } : {}),
        ...(lastRejection === undefined ? {} : { rejectedBecause: lastRejection })
      }
    }
  };
}

/**
 * One skeleton: presize the channels from the route demand, then route; while a
 * relationship is left unrouted, commit one enlargement of a channel next to it
 * and route again (§6.6 Phase C). Sizes never decrease and the scale never
 * increases, so the potential of §6.7 falls at every commit; a skeleton whose
 * scale would leave the floor, or whose commits reach the bound, is rejected.
 */
function solveSkeleton(
  document: SemanticDocument, ranking: ErdRanking, candidate: Candidate, pills: ReadonlyMap<string, ErdPill | undefined>,
  contentWidth: number, floor: number, budget: { remaining: number }, measure: LineMeasurer | undefined
): Solved | { reject: string } {
  const { cardWidth, columns, bands } = candidate;
  const G = ERD_PLAN_GEOMETRY;
  const relationIds = Object.keys(document.relations).sort(byCodeUnit);
  let inline: number[] = Array.from({ length: Math.max(0, columns - 1) }, () => G.channelInline as number);
  let block: number[] = Array.from({ length: Math.max(0, bands.length - 1) }, () => G.channelBlock as number);
  let outer: ErdOuter = [G.channelOuter, G.channelOuter, G.channelOuter, G.channelOuter];
  const place = new Map<EntityRef, { band: number; column: number }>();
  bands.forEach((band, b) => band.entities.forEach((entity, c) => place.set(entity, { band: b, column: c })));
  const ownerOf = (target: string): EntityRef => erdEndpointOwner(document, target);
  // Presize from route demand (§6.2 sizes are the floor, never shrunk):
  // a block channel crossed by a relation hosts one horizontal track per
  // crossing relation (under the upper card, and above the lower card when
  // the span exceeds one channel); a pill in it also needs its height clear
  // of both cards and their marker envelopes. A long vertical run uses the
  // inline channel beside the upper card, or an exterior channel. Demand is
  // an estimate only: candidates whose presized scale leaves the floor are
  // rejected before routing, and the Phase C loop commits further growth
  // one track at a time when routing still fails.
  const inlineDemand = inline.map(() => 0), blockDemand = block.map(() => 0), outerDemand = [0, 0, 0, 0];
  const heightOf = (pillHeight: number): number => {
    const reach = ERD_ROUTE_GEOMETRY.markerReach + ERD_ROUTE_GEOMETRY.pillClearance + pillHeight / 2;
    const offset = Math.max(G.trackPitch, Math.ceil(reach / G.trackPitch) * G.trackPitch);
    return offset + Math.max(G.trackPitch, Math.ceil(reach));
  };
  const pillBlock = block.map(() => 0), pillInline = inline.map(() => 0);
  for (const id of relationIds) {
    const relation = document.relations[id]!;
    const owners = relation.endpoints.map(end => place.get(ownerOf(end.target))!);
    const pill = pills.get(id);
    let top = owners[0]!, bottom = owners[1]!;
    if (top.band > bottom.band) [top, bottom] = [bottom, top];
    if (top.band === bottom.band) {
      // Same band: a straight corridor through the inline channels; only the pill needs room.
      if (top.column === bottom.column) {
        outerDemand[outerDemand[0]! <= outerDemand[2]! ? 0 : 2]! += 1;
        continue;
      }
      for (let c = Math.min(top.column, bottom.column); c < Math.max(top.column, bottom.column); c += 1)
        if (pill !== undefined) pillInline[c] = Math.max(pillInline[c]!, pill.width + 16 + 2 * ERD_ROUTE_GEOMETRY.stub);
      continue;
    }
    // Different bands: one horizontal track under the upper card and one above the lower card.
    blockDemand[top.band]! += 1;
    if (pill !== undefined) pillBlock[top.band] = Math.max(pillBlock[top.band]!, heightOf(pill.height));
    if (bottom.band - 1 !== top.band) {
      blockDemand[bottom.band - 1]! += 1;
      if (pill !== undefined) pillBlock[bottom.band - 1] = Math.max(pillBlock[bottom.band - 1]!, heightOf(pill.height));
      // The long vertical run goes down the nearest inline channel, or the exterior one.
      const channel = top.column < inline.length ? top.column : top.column - 1;
      if (channel >= 0 && channel < inline.length) inlineDemand[channel]! += 1;
      else outerDemand[outerDemand[0]! <= outerDemand[2]! ? 0 : 2]! += 1;
    }
  }
  const sizeForTracks = (tracks: number, minimum: number): number => {
    const needed = tracks <= 0 ? 0 : G.trackPitch * tracks + G.trackPitch;
    return Math.max(minimum, Math.ceil(needed / G.channelStep) * G.channelStep);
  };
  inline = inline.map((size, i) => Math.min(G.channelCap, Math.max(size, sizeForTracks(inlineDemand[i]!, 0), Math.ceil(pillInline[i]! / G.channelStep) * G.channelStep)));
  block = block.map((size, i) => Math.min(G.channelCap, Math.max(size, sizeForTracks(blockDemand[i]!, 0), Math.ceil(pillBlock[i]! / G.channelStep) * G.channelStep)));
  outer = outer.map((size, i) => Math.min(G.channelCap, Math.max(size, i === 0 || i === 2 ? G.channelOuterSide : size, sizeForTracks(outerDemand[i]!, 0)))) as unknown as ErdOuter;
  const channelCount = inline.length + block.length + 4;
  const commitBound = 58 * Math.max(1, channelCount);
  let commits = 0;

  const attempt = (inlineSizes: readonly number[], blockSizes: readonly number[], outerSizes: ErdOuter): { grid: ErdGrid; scale: number; solution: ErdRouteSolution } => {
    const grid = erdGrid(bands, ranking, cardWidth, columns, inlineSizes, blockSizes, outerSizes);
    const scale = Math.min(1, contentWidth / grid.width, G.heightBudget / grid.height);
    const cards = new Map<string, Rect>(grid.frames.map(frame => [frame.entity, { x: frame.x, y: frame.y, width: frame.width, height: frame.height }]));
    const rowCache = new Map<string, ReturnType<typeof measureErdCard>>();
    const rowY = (target: string): number | undefined => {
      const port = document.ports[target];
      if (port === undefined) return undefined;
      const frame = cards.get(port.owner);
      if (frame === undefined) return undefined;
      const card = rowCache.get(port.owner) ?? measureErdCard(document, port.owner as EntityRef, false, measure, cardWidth);
      rowCache.set(port.owner, card);
      const row = card.rows.find(candidateRow => !candidateRow.overflow && candidateRow.field.id === port.id);
      return row === undefined ? undefined : frame.y + row.y + row.height / 2;
    };
    const requests: ErdRouteRequest[] = relationIds.map(id => {
      const relation = document.relations[id]!;
      const from = relation.endpoints.find(end => end.role === 'from')!, to = relation.endpoints.find(end => end.role !== 'from')!;
      const pill = pills.get(id);
      const fromRow = rowY(from.target), toRow = rowY(to.target);
      return {
        relation: id,
        from: { entity: ownerOf(from.target), ...(fromRow === undefined ? {} : { rowY: fromRow }) },
        to: { entity: ownerOf(to.target), ...(toRow === undefined ? {} : { rowY: toRow }) },
        ...(pill === undefined ? {} : { pill: { width: pill.width, height: pill.height } })
      };
    });
    const solution = routeErd({ cards, world: { width: grid.width, height: grid.height }, trackX: grid.trackX, trackY: grid.trackY, requests, budget });
    return { grid, scale, solution };
  };

  // Channels next to a relationship's cards, in a fixed order, are the enlargement candidates.
  const adjacent = (relationId: string): ChannelRef[] => {
    const relation = document.relations[relationId]!;
    const refs = new Map<string, ChannelRef>();
    const owners = relation.endpoints.map(end => place.get(ownerOf(end.target))!);
    const lastBand = bands.length - 1;
    for (const o of owners) {
      for (const index of [o.column - 1, o.column]) if (index >= 0 && index < inline.length) refs.set('inline:' + index, { kind: 'inline', index });
      for (const index of [o.band - 1, o.band]) if (index >= 0 && index < block.length) refs.set('block:' + index, { kind: 'block', index });
      if (o.column === 0) refs.set('outer:0', { kind: 'outer', index: 0 });
      if (o.column === columns - 1) refs.set('outer:2', { kind: 'outer', index: 2 });
      if (o.band === 0) refs.set('outer:1', { kind: 'outer', index: 1 });
      if (o.band === lastBand) refs.set('outer:3', { kind: 'outer', index: 3 });
    }
    const a = owners[0]!, b = owners[1]!;
    for (let c = Math.min(a.column, b.column); c < Math.max(a.column, b.column); c += 1) refs.set('inline:' + c, { kind: 'inline', index: c });
    for (let r = Math.min(a.band, b.band); r < Math.max(a.band, b.band); r += 1) refs.set('block:' + r, { kind: 'block', index: r });
    return [...refs.values()].sort((p, q) => byCodeUnit(channelKey(p), channelKey(q)));
  };
  const grow = (ref: ChannelRef, state: { inline: readonly number[]; block: readonly number[]; outer: ErdOuter }): { inline: number[]; block: number[]; outer: ErdOuter } | undefined => {
    const step = G.trackPitch;
    const bump = (size: number | undefined): number | undefined => size === undefined || size + step > G.channelCap ? undefined : size + step;
    if (ref.kind === 'inline') {
      const next = bump(state.inline[ref.index]);
      return next === undefined ? undefined : { inline: state.inline.map((size, i) => (i === ref.index ? next : size)), block: [...state.block], outer: state.outer };
    }
    if (ref.kind === 'block') {
      const next = bump(state.block[ref.index]);
      return next === undefined ? undefined : { inline: [...state.inline], block: state.block.map((size, i) => (i === ref.index ? next : size)), outer: state.outer };
    }
    const next = bump(state.outer[ref.index]);
    return next === undefined ? undefined : { inline: [...state.inline], block: [...state.block], outer: state.outer.map((size, i) => (i === ref.index ? next : size)) as unknown as ErdOuter };
  };

  /** Channels whose every routing track carries a committed segment (§6.2 capacity). */
  const saturation = (sizes: { inline: readonly number[]; block: readonly number[]; outer: ErdOuter }, run: { grid: ErdGrid; solution: ErdRouteSolution }): Set<string> => {
    const out = new Set<string>();
    const [left, top, right, bottom] = sizes.outer;
    const cardHeight = erdCardHeight(cardWidth);
    const spansX: { ref: ChannelRef; start: number; size: number }[] = [{ ref: { kind: 'outer', index: 0 }, start: 0, size: left }];
    let x = left + cardWidth;
    sizes.inline.forEach((size, index) => { spansX.push({ ref: { kind: 'inline', index }, start: x, size }); x += size + cardWidth; });
    spansX.push({ ref: { kind: 'outer', index: 2 }, start: run.grid.width - right, size: right });
    const spansY: { ref: ChannelRef; start: number; size: number }[] = [{ ref: { kind: 'outer', index: 1 }, start: 0, size: top }];
    let y = top + cardHeight;
    sizes.block.forEach((size, index) => { spansY.push({ ref: { kind: 'block', index }, start: y, size }); y += size + cardHeight; });
    spansY.push({ ref: { kind: 'outer', index: 3 }, start: run.grid.height - bottom, size: bottom });
    const usedX = new Map<string, Set<number>>(), usedY = new Map<string, Set<number>>();
    for (const route of run.solution.routes.values())
      for (let i = 1; i < route.points.length; i += 1) {
        const p = route.points[i - 1]!, q = route.points[i]!;
        if (p.y === q.y) for (const span of spansY) { if (p.y > span.start && p.y < span.start + span.size) usedY.set(channelKey(span.ref), (usedY.get(channelKey(span.ref)) ?? new Set<number>()).add(p.y)); }
        else for (const span of spansX) { if (p.x > span.start && p.x < span.start + span.size) usedX.set(channelKey(span.ref), (usedX.get(channelKey(span.ref)) ?? new Set<number>()).add(p.x)); }
      }
    for (const [spans, used] of [[spansX, usedX], [spansY, usedY]] as const)
      for (const span of spans) {
        const capacity = erdChannelTracks(span.start, span.size).length;
        if ((used.get(channelKey(span.ref))?.size ?? 0) >= capacity) out.add(channelKey(span.ref));
      }
    return out;
  };
  let state = { inline, block, outer };
  let current: ReturnType<typeof attempt> | undefined;
  for (;;) {
    // Scale first, routing second: a channel vector already below the floor
    // can never recover (sizes never decrease), so reject it unrouted (§6.6).
    const grid0 = erdGrid(bands, ranking, cardWidth, columns, state.inline, state.block, state.outer);
    const scale0 = Math.min(1, contentWidth / grid0.width, G.heightBudget / grid0.height);
    if (budget.remaining < 0) return { reject: 'candidate evaluation budget exhausted' };
    if (scale0 < floor) return { reject: 'scale ' + round(scale0) + ' is below the ' + round(floor) + ' floor' };
    current = attempt(state.inline, state.block, state.outer);
    if (current.solution.failed.length === 0) break;
    if (commits >= commitBound) return { reject: 'the ' + commitBound + ' commit bound of the potential is reached with ' + current.solution.failed.join(', ') + ' unrouted' };
    // Phase C: enlarge the first saturated channel next to the first unrouted relationship
    // (every track of it is used by a committed route), else its first adjacent channel.
    const failing = current.solution.failed[0]!;
    const saturated = saturation(state, current);
    const refs = adjacent(failing);
    const ordered = [...refs.filter(ref => saturated.has(channelKey(ref))), ...refs.filter(ref => !saturated.has(channelKey(ref)))];
    let next: { inline: number[]; block: number[]; outer: ErdOuter } | undefined;
    for (const ref of ordered) {
      next = grow(ref, state);
      if (next !== undefined) break;
    }
    if (next === undefined) return { reject: 'relationship ' + failing + ' has no channel left to enlarge (cap ' + G.channelCap + ')' };
    state = next;
    commits += 1;
  }
  return { inline: state.inline, block: state.block, outer: state.outer, grid: current!.grid, scale: current!.scale, commits, solution: current!.solution };
}
