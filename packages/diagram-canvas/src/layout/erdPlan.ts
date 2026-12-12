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
import type { Rect } from '../transform.js';

/** Layout contract of the layered grid (DESIGN-r2 §§3, 5.3, 6.2, 6.3, 6.7, 8.1). */
export const ERD_PLAN_GEOMETRY = {
  /** Interior inline channel (between two cards of a band), from the card token (§6.2). */
  channelInline: T.gapInline,
  /** Interior block channel (between two bands), from the card token (§6.2). */
  channelBlock: T.gapBlock,
  /** Exterior channel around the whole grid (§6.2). */
  channelOuter: 48,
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
  if (maximumOne(fromClass) && maximumOne(toClass)) return required(fromClass) && !required(toClass) ? 'from' : 'to';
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

/** §5.3: split each rank into consecutive bands of at most `columns`, breaking around hubs. */
export function erdBands(ranking: ErdRanking, columns: number): ErdBand[] {
  const hubs = new Set(ranking.hubs);
  const bands: ErdBand[] = [];
  let index = 0;
  ranking.ranks.forEach((entities, rank) => {
    let band: EntityRef[] = [];
    const flush = (): void => {
      if (band.length === 0) return;
      bands.push({ rank, index, entities: band });
      index += 1;
      band = [];
    };
    for (const entity of entities) {
      if (hubs.has(entity)) {
        flush();
        bands.push({ rank, index, entities: [entity] });
        index += 1;
        continue;
      }
      band.push(entity);
      if (band.length === columns) flush();
    }
    flush();
  });
  return bands;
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
}

/** Place the bands on the column grid: top-aligned rows, fixed columns, one channel vector. */
export function erdGrid(bands: readonly ErdBand[], ranking: ErdRanking, cardWidth: number, columns: number,
  inlineChannels: readonly number[], blockChannels: readonly number[]): ErdGrid {
  const outer = ERD_PLAN_GEOMETRY.channelOuter;
  const cardHeight = erdCardHeight(cardWidth);
  const frames: ErdFrame[] = [];
  let y = outer;
  bands.forEach((band, bandIndex) => {
    band.entities.forEach((entity, column) => {
      frames.push({
        entity, rank: band.rank, band: bandIndex, column,
        x: outer + column * cardWidth + inlineChannels.slice(0, column).reduce((sum, size) => sum + size, 0),
        y, width: cardWidth, height: cardHeight
      });
    });
    y += cardHeight + (blockChannels[bandIndex] ?? 0);
  });
  const inline = inlineChannels.reduce((sum, size) => sum + size, 0);
  const block = blockChannels.reduce((sum, size) => sum + size, 0);
  return {
    frames,
    width: 2 * outer + columns * cardWidth + inline,
    height: 2 * outer + bands.length * cardHeight + block
  };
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
      ? { relation: id, pill, channel: { axis: 'inline', index: Math.min(left.column, right.column) }, required: pill.width + clearance }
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
}

export interface ErdSolverReport {
  readonly channelCount: number;
  readonly skeletonsEvaluated: number;
  readonly skeletonsRejected: number;
  readonly candidateEvaluations: number;
  readonly channelCommits: number;
  /** §6.7 potential `Σ(512 − size) / 8` left after the committed enlargements. */
  readonly channelPotential: number;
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
  readonly channels: { readonly inline: readonly number[]; readonly block: readonly number[] };
  readonly cards: readonly ErdCardFrame[];
  readonly slots: readonly ErdSlot[];
  readonly reservations: readonly ErdLabelReservation[];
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
  readonly inline: readonly number[];
  readonly block: readonly number[];
  readonly grid: ErdGrid;
  readonly visibleFields: number;
  readonly scale: number;
  readonly commits: number;
  readonly potential: number;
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

/**
 * Plan the drawing of one ERD document for one viewport width.
 *
 * Grid mode (content width ≥ 600) commits the first candidate of the §5.3
 * ordering that satisfies the channel, slot, width, height and scale capacity;
 * a candidate that cannot be committed is rejected and the next one is tried.
 * Below 600 the phone panels of §9 own the drawing and are not implemented yet,
 * so the same grid is planned with the readable-scale floor of the camera and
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

  let skeletons = 0, rejected = 0, evaluations = 0;
  let lastRejection: string | undefined;
  const candidates: Candidate[] = [];
  for (const cardWidth of FRAME.widths) {
    for (const columns of ERD_PLAN_GEOMETRY.bandSizes) {
      if (skeletons >= ERD_PLAN_GEOMETRY.maxSkeletons) break;
      skeletons += 1;
      const bands = erdBands(ranking, columns);
      const inline: number[] = Array.from({ length: Math.max(0, columns - 1) }, () => ERD_PLAN_GEOMETRY.channelInline);
      const block: number[] = Array.from({ length: Math.max(0, bands.length - 1) }, () => ERD_PLAN_GEOMETRY.channelBlock);
      const capacity = erdRowCapacity(cardWidth);
      if (capacity < 1) {
        rejected += 1;
        lastRejection = 'frame of ' + cardWidth + ' holds no row';
        continue;
      }
      // Committed channel state: sizes never decrease, the potential never rises,
      // and every commit is one 8-unit enlargement (§6.6, §6.7).
      const channelCount = inline.length + block.length;
      const potential = (sizes: readonly number[]): number => sizes.reduce((sum, size) => sum + (ERD_PLAN_GEOMETRY.channelCap - size) / ERD_PLAN_GEOMETRY.channelStep, 0);
      let inlineSizes = [...inline], blockSizes = [...block], commits = 0;
      let grid = erdGrid(bands, ranking, cardWidth, columns, inlineSizes, blockSizes);
      let scale = Math.min(1, contentWidth / grid.width, ERD_PLAN_GEOMETRY.heightBudget / grid.height);
      let failure: string | undefined;
      for (;;) {
        evaluations += 1;
        if (evaluations > ERD_PLAN_GEOMETRY.maxCandidateEvaluations) {
          failure = 'candidate evaluation budget exhausted';
          break;
        }
        if (scale < floor) {
          failure = 'scale ' + round(scale) + ' is below the ' + floor + ' floor';
          break;
        }
        const reservations = erdLabelReservations(document, grid.frames, options.measureLines);
        const owner = reservations.find(reservation => {
          const size = reservation.channel.axis === 'inline' ? inlineSizes[reservation.channel.index] : blockSizes[reservation.channel.index];
          return size === undefined ? true : size < reservation.required;
        });
        if (owner === undefined) break;
        const sizes = owner.channel.axis === 'inline' ? inlineSizes : blockSizes;
        const current = sizes[owner.channel.index];
        if (current === undefined) {
          failure = 'label ' + owner.relation + ' has no owning ' + owner.channel.axis + ' channel';
          break;
        }
        if (current + ERD_PLAN_GEOMETRY.channelStep > ERD_PLAN_GEOMETRY.channelCap) {
          failure = 'channel ' + owner.channel.axis + ':' + owner.channel.index + ' is at its ' + ERD_PLAN_GEOMETRY.channelCap + ' cap';
          break;
        }
        if (commits >= 58 * Math.max(1, channelCount)) {
          failure = 'the ' + 58 * Math.max(1, channelCount) + ' commit bound of the potential is reached';
          break;
        }
        // One canonical commit per pass, then a complete recomputation.
        if (owner.channel.axis === 'inline') {
          inlineSizes = inlineSizes.map((size, index) => (index === owner.channel.index ? size + ERD_PLAN_GEOMETRY.channelStep : size));
        } else {
          blockSizes = blockSizes.map((size, index) => (index === owner.channel.index ? size + ERD_PLAN_GEOMETRY.channelStep : size));
        }
        commits += 1;
        grid = erdGrid(bands, ranking, cardWidth, columns, inlineSizes, blockSizes);
        scale = Math.min(1, contentWidth / grid.width, ERD_PLAN_GEOMETRY.heightBudget / grid.height);
      }
      if (failure !== undefined) {
        rejected += 1;
        lastRejection = cardWidth + 'px × ' + columns + ': ' + failure;
        continue;
      }
      const slots = erdSlots(document, ranking, grid.frames);
      if (slots.exhausted !== undefined) {
        rejected += 1;
        lastRejection = cardWidth + 'px × ' + columns + ': ' + slots.exhausted;
        continue;
      }
      const visibleFields = grid.frames.reduce((sum, frame) => {
        const card = measureErdCard(document, frame.entity, false, options.measureLines, cardWidth);
        return sum + card.rows.filter(row => !row.overflow).length;
      }, 0);
      candidates.push({
        cardWidth, columns, bands, inline: inlineSizes, block: blockSizes, grid, visibleFields,
        scale, commits, potential: potential(inlineSizes) + potential(blockSizes)
      });
    }
  }
  if (candidates.length === 0)
    return {
      status: 'infeasible',
      refusals: [{
        code: 'erd-layout-infeasible',
        path: 'document',
        message: 'no 16:9 grid skeleton satisfied the channel, slot, width, height and scale capacity' + (lastRejection === undefined ? '' : ': ' + lastRejection)
      }]
    };
  // §5.3 candidate ordering: visible fields, fewest bands, preferred label floor,
  // greatest initial scale, smallest world area, then width and band size.
  const labelFloorTarget = 11;
  const labelFloorReached = (candidate: Candidate): number =>
    candidate.scale * ERD_PLAN_GEOMETRY.pill.fontSize >= labelFloorTarget ? 1 : 0;
  const ordered = [...candidates].sort((a, b) =>
    b.visibleFields - a.visibleFields
    || a.bands.length - b.bands.length
    || labelFloorReached(b) - labelFloorReached(a)
    || b.scale - a.scale
    || a.grid.width * a.grid.height - b.grid.width * b.grid.height
    || a.cardWidth - b.cardWidth
    || a.columns - b.columns);
  const chosen = ordered[0]!;
  const cardWidth = chosen.cardWidth;
  const cards: ErdCardFrame[] = chosen.grid.frames.map(frame => {
    const card = measureErdCard(document, frame.entity, false, options.measureLines, cardWidth);
    return {
      entity: frame.entity, rank: frame.rank, band: frame.band, column: frame.column,
      frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
      detail: card.detail, visibleFields: card.rows.filter(row => !row.overflow).length, hiddenFields: card.hiddenFields
    };
  });
  const world: Rect = { x: 0, y: 0, width: chosen.grid.width, height: chosen.grid.height };
  const scale = chosen.scale;
  const css = { width: round(world.width * scale), height: round(world.height * scale) };
  const reservations = erdLabelReservations(document, chosen.grid.frames, options.measureLines);
  const slots = erdSlots(document, ranking, chosen.grid.frames);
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
    phonePending
  };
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
      channels: { inline: chosen.inline, block: chosen.block },
      cards,
      slots: slots.slots,
      reservations,
      scale,
      world,
      css,
      audit,
      solver: {
        channelCount: chosen.inline.length + chosen.block.length,
        skeletonsEvaluated: skeletons,
        skeletonsRejected: rejected,
        candidateEvaluations: evaluations,
        channelCommits: chosen.commits,
        channelPotential: round(chosen.potential),
        ...(lastRejection === undefined ? {} : { rejectedBecause: lastRejection })
      }
    }
  };
}
