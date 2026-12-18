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
  ERD_BODY_FLOOR,
  ERD_PHONE_FONT_SIZE,
  type ErdCardSizing,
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
import { ERD_VIEWPORT } from './types.js';
import type { LineMeasurer } from './measure.js';
import { ERD_ROUTE_GEOMETRY, erdMarkerEnvelope, routeErd, type ErdPoint, type ErdRoute, type ErdRouteClass, type ErdRoutedEnd, type ErdRouteRequest, type ErdRouteSolution } from './erdRoute.js';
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
  hostPadding: ERD_VIEWPORT.hostPadding,
  /** Grid height budget in CSS px; vertical scrolling is permitted (§3). */
  heightBudget: 3000,
  /**
   * Below this content width the phone panels of §9 own the drawing: one
   * column of panels, no horizontal scroll. A panel stack is meant to be
   * scrolled vertically, so its height budget is generous instead of a reason
   * to unzoom the text under its readable floor.
   */
  phoneBreakpoint: ERD_VIEWPORT.phoneBreakpoint,
  phoneHeightBudget: 48000,
  /** Readable text floors in CSS px: body, title and pill (§3.1). */
  textFloors: { body: ERD_BODY_FLOOR, title: 12, pill: 8 },
  /** Scale floor of a grid skeleton (§3.1). */
  minScale: 2 / 3,
  /** Slight-unzoom tiers, before a detour may be considered (§3.1). */
  scaleTiers: [1, 0.95, 0.9, 0.85],
  /** At most 28 grid skeletons (§6.7). */
  maxSkeletons: 28,
  /**
   * At most 120,000,000 candidate evaluations across grid attempts (§6.7).
   * The unit is one lattice step: a step served from the cached step list is
   * charged like any other, so the count is the search's real work and not an
   * undercount of it — the previous accounting reported 4.03M for archi@1 where
   * this one reports 57.97M. Sized from measurement: archi@1, the dense
   * 55-relation acceptance scene, spends 57.97M and lays out in ~7 s;
   * engram-session@1 spends 0.54M. Two arrangements per bounded state base, one
   * per source side and source slot (§6.7), cost 1.95× the side-only identity on
   * that scene and route it in 312 crossings instead of 318; both ceilings scale
   * by that measured factor and keep their policy, two attempts' worth in total
   * and one attempt inside the per-skeleton ceiling. The ceiling stays the
   * measured need of the densest scene with headroom for its Phase C growth, not
   * a number tuned to an undercounted metric.
   */
  maxCandidateEvaluations: 120_000_000,
  /** Evaluations one skeleton may spend before it is abandoned for the next (§6.7); one archi attempt needs 57.97M. */
  skeletonEvaluations: 60_000_000,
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
  /**
   * Set when this frame is the reference card of a phone strip (§9.4): a second
   * occurrence of `entity`, drawn so the remote end of a relationship has a real
   * card of its own entity to land on. The value repeats `entity`.
   */
  readonly reference?: EntityRef;
}

export interface ErdGrid {
  readonly frames: readonly ErdFrame[];
  readonly width: number;
  readonly height: number;
  /** Routing track coordinates of every channel, interior and exterior (§6.2). */
  readonly trackX: readonly number[];
  /** All horizontal routing tracks before compaction. Afterwards only the used levels remain. */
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
  inlineChannels: readonly number[], blockChannels: readonly number[], outer: ErdOuter = [48, 48, 48, 48],
  heights?: ReadonlyMap<EntityRef, number>): ErdGrid {
  const [left, top, right, bottom] = outer;
  const heightOf = (entity: EntityRef) => heights?.get(entity) ?? erdCardHeight(cardWidth);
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
      frames.push({ entity, rank: ranking.rankOf[entity]!, band: bandIndex, column, x: columnX(column), y, width: cardWidth, height: heightOf(entity) });
    });
    y += Math.max(...band.entities.map(heightOf));
    if (bandIndex < bands.length - 1) trackY.push(...erdChannelTracks(y, blockChannels[bandIndex] ?? 0));
    y += blockChannels[bandIndex] ?? 0;
  });
  const height = y + bottom;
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

export interface ErdPill {
  readonly text: string;
  /** The primary line as painted: the text, ellipsized to the pill budget (§8.1). */
  readonly primaryLine: string;
  readonly truncated: boolean;
  readonly width: number;
  readonly height: number;
  /** Every painted line — primary then endpoint references — measured and ellipsized (§8.1). */
  readonly lines: readonly string[];
  /** Endpoint identifier lines of a field-bound relationship (§8.1), ellipsized like the primary. */
  readonly endpointLines: readonly string[];
}

/**
 * §8.1 pill of one relationship: at most three lines, every one of them
 * measured and ellipsized to the pill's text budget BEFORE the box is sized,
 * so a short relationship name with a long field identifier cannot paint
 * outside the reserved obstacle. The role names are joined when either end
 * carries one — a single non-empty role is a role, not a reason to fall back
 * to the relationship name — and the label or name is the last resort.
 */
export function erdPill(document: SemanticDocument, relation: ErdRelation, measure?: LineMeasurer, maxWidth: number = ERD_PLAN_GEOMETRY.pill.maxWidth): ErdPill | undefined {
  const roles = ['fromRole', 'toRole'].map(role => erdText(relation.attributes, role)).filter(role => role !== '');
  const text = roles.length > 0
    ? roles.join(' / ')
    : erdText(relation.attributes, 'label') || erdText(relation.attributes, 'name');
  const pill = ERD_PLAN_GEOMETRY.pill;
  const endpointText = relation.endpoints.slice(0, 2).flatMap(end => {
    const port = document.ports[end.target];
    return port === undefined ? [] : [(end.role === 'from' ? 'from' : 'to') + ' ' + port.name];
  });
  if (text === '' && endpointText.length === 0) return undefined;
  const budget = maxWidth - 2 * pill.paddingX;
  const primary = ellipsizeErdText(text, budget, measure, pill.fontSize);
  const endpoints = endpointText.map(line => ellipsizeErdText(line, budget, measure, pill.fontSize));
  const endpointLines = endpoints.map(endpoint => endpoint.line);
  const lines = [primary.line, ...endpointLines].filter(line => line !== '');
  // Measured, never counted: the widest PAINTED line plus both paddings, capped
  // at the budget. Measuring the ellipsized line instead of the source text is
  // what keeps the box and its paint in agreement.
  const widest = lines.reduce((max, line) => Math.max(max, erdTextWidth(line, measure, pill.fontSize)), 0);
  return {
    text,
    primaryLine: primary.line,
    truncated: primary.truncated || endpoints.some(endpoint => endpoint.truncated),
    width: Math.min(maxWidth, Math.max(2 * pill.paddingX + Math.min(budget, widest), pill.fontSize * 4)),
    height: Math.min(pill.maxHeight, lines.length * pill.lineHeight + 2 * pill.paddingY),
    lines,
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
  /** Index of the card in the plan, and of its occurrence in the view. */
  readonly card: number;
  readonly entity: EntityRef;
  /** Set on the reference card of a phone strip: the remote entity it repeats (§9.4). */
  readonly reference?: EntityRef;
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
  /** Frames violating the selected card height policy. */
  readonly aspectErrors: number;
  /** Pairs of card frames that share interior (§11.2, zero tolerated). */
  readonly overlaps: number;
  /** Frames that leave the world bounds. */
  readonly outsideWorld: number;
  /** Cards whose rows or header would paint past the frame (§4.2). */
  readonly rowsOutsideFrame: number;
  readonly detailLevels: Readonly<Record<ErdDetailLevel, number>>;
  readonly keylessCards: number;
  readonly textWorld: { readonly body: number; readonly title: number; readonly pill: number; readonly fieldName: number };
  readonly textCss: { readonly body: number; readonly title: number; readonly pill: number; readonly fieldName: number };
  readonly floors: { readonly body: boolean; readonly title: boolean; readonly pill: boolean };
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly withinWidthBudget: boolean;
  readonly withinHeightBudget: boolean;
  /** True when the plan is the one-column phone panel stack of §9. */
  readonly phone: boolean;
  /** Routes by class, proper crossings and relations the router could not place (§11.3). */
  readonly routing: {
    readonly relations: number;
    readonly routed: number;
    readonly straight: number;
    readonly corridor: number;
    readonly detour: number;
    /** Grid detours with at most two bends, including short combing runs outside the pair of frames. */
    readonly excursionOnly: number;
    /** Detours with more than two bends, comparable with the previous grid metric. */
    readonly bendDetours: number;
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
  /** Only the camera floor could be met. Check audit.floors for text readability. */
  readonly relaxedFloor?: true;
  /** Why the last rejected skeleton was rejected, for the annex and the audit. */
  readonly rejectedBecause?: string;
}

export interface ErdRenderPlan {
  /**
   * `grid`: the layered grid at or above the readable floor of §3.1.
   * `grid-relaxed`: the fallback grid at the camera floor, below the readable floor.
   * `phone`: the one-column panel stack of §9, chosen below
   * {@link ERD_PLAN_GEOMETRY.phoneBreakpoint} content width.
   */
  readonly mode: 'grid' | 'grid-relaxed' | 'phone';
  readonly targetWidth: number;
  readonly contentWidth: number;
  readonly ranking: ErdRanking;
  readonly skeleton: {
    readonly limited: boolean;
    readonly cardWidth: number;
    readonly columns: number;
    readonly bands: number;
    readonly visibleFields: number;
    /** Maximum frame height. */
    readonly cardHeight: number;
  };
  /** Compacted block sizes include pill clearance and may fall between growth steps. */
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
  readonly erdCardSizing?: ErdCardSizing;
  readonly targetWidth: number;
  readonly measureLines?: LineMeasurer;
}

type ErdPlanFailure = { readonly status: 'infeasible'; readonly refusals: readonly ErdPlanRefusal[] };

export type ErdPlanResult =
  | { readonly status: 'planned'; readonly plan: ErdRenderPlan }
  | ErdPlanFailure;

interface Candidate {
  readonly rankedFields: number;
  readonly limited: boolean;
  readonly truncatedNames: number;
  readonly truncatedKeys: number;
  readonly heights: ReadonlyMap<EntityRef, number>;
  readonly measured: ReadonlyMap<EntityRef, ReturnType<typeof measureErdCard>>;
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

/** §9.3 constants of the phone panel stack: panel inset, facing ports and strip gaps. */
export const ERD_PHONE_GEOMETRY = {
  inset: 16,
  /** Horizontal offset of the two south ports of a phone card (§9.3: 24 and width − 24). */
  portStart: 24,
  /** Gap above a strip's horizontal run: marker reach (22) plus the pill clearance. */
  stripInset: 32,
  /** §9.3 vertical gap of an unlabelled edge. */
  plainGap: 48,
  /** §9.3 vertical gap of a labelled edge is `48 + pillHeight + 16`, i.e. this plus the pill height. */
  labelledGap: 64,
  /** Vertical inset above and below each strip (§9.3). */
  panelInset: 16
} as const;

/** §9.1 total owner function: the self-loop's entity, else the greater incident degree, else the `to` endpoint. */
export function erdPhoneOwner(document: SemanticDocument, relationId: string): EntityRef {
  const relation = document.relations[relationId]!;
  const ends = relation.endpoints.slice(0, 2).map(end => ({ role: end.role, owner: erdEndpointOwner(document, end.target) }));
  const first = ends.find(end => end.role === 'from') ?? ends[0]!;
  const second = ends.find(end => end !== first) ?? first;
  if (first.owner === second.owner) return first.owner;
  const incident = (owner: EntityRef): number => Object.values(document.relations)
    .reduce((sum, candidate) => sum + candidate.endpoints.filter(end => erdEndpointOwner(document, end.target) === owner).length, 0);
  const a = incident(first.owner), b = incident(second.owner);
  return a > b ? first.owner : second.owner;
}

/** The §9.1 panels: one per owning entity, ordered by decreasing relationship count then entity id. */
export function erdPhonePanels(document: SemanticDocument, relationIds: readonly string[]): { entity: EntityRef; relations: string[] }[] {
  const owned = new Map<EntityRef, string[]>();
  for (const id of relationIds) {
    const owner = erdPhoneOwner(document, id);
    const list = owned.get(owner);
    if (list === undefined) owned.set(owner, [id]);
    else list.push(id);
  }
  const panels = [...owned.entries()]
    .map(([entity, relations]) => ({ entity, relations: [...relations].sort(byCodeUnit) }))
    .sort((a, b) => b.relations.length - a.relations.length || byCodeUnit(a.entity, b.entity));
  // An isolated entity owns no strip but is still a panel of the stack: the
  // drawing gives every entity of the scene a frame (the index and annex repeat
  // it), and no host has to special-case a missing card.
  const placed = new Set(panels.map(panel => panel.entity));
  for (const entity of (Object.keys(document.entities) as EntityRef[]).sort(byCodeUnit))
    if (!placed.has(entity)) panels.push({ entity, relations: [] });
  return panels;
}

/**
 * Lay the §9 phone stack out (§9.2 independent strips, §9.3 stacked construction).
 *
 * Each strip is a U on its owner's south side: two facing ports 24 units from
 * the card edges, two vertical stubs and one horizontal run of `width − 48`
 * carrying the pill. No connector leaves its panel, so no two strips can cross
 * and the drawing is exactly 288 world units wide: the construction fits every
 * supported phone viewport at scale 1, with the pill at its 12 px type size.
 *
 * A strip carries two cards, never one: the panel's own card, and a reference
 * card of the remote entity the strip points at (§9.4). The remote end of the
 * relationship therefore lands on a real occurrence of the entity its semantic
 * target belongs to, which is what keeps endpoint ownership honest — a facade
 * that drew both ends on the owner's card would turn `A → B` into a self-loop
 * and mint a port of `B` owned by `A`. A relationship whose two endpoints
 * belong to the same entity keeps a single card and the U on its south edge.
 *
 * A panel that owns several relationships repeats its own card once per strip
 * for the same reason: the focus end has to sit on the bottom edge of the card
 * directly above it, and one shared card only serves the first strip, because
 * every later strip starts below the previous one's reference card. The first
 * of those cards is the entity's primary occurrence — it carries the fold
 * group and the row ports — and the repeats are reference occurrences of the
 * panel's own entity, exactly like the remote cards.
 */
function planErdPhone(
  document: SemanticDocument, ranking: ErdRanking, relationIds: readonly string[],
  pills: ReadonlyMap<string, ErdPill | undefined>, contentWidth: number, measure: LineMeasurer | undefined,
  heightBudget: number, sizing: ErdCardSizing
): { chosen: Candidate; solved: Solved } | { reject: string } {
  const P = ERD_PHONE_GEOMETRY;
  const cardWidth = Math.max(...FRAME.phoneWidths);
  const width = P.inset + cardWidth + P.inset;
  const scale = Math.min(1, contentWidth / width);
  if (scale < Math.max(ERD_PLAN_GEOMETRY.minScale, ERD_BODY_FLOOR / ERD_PHONE_FONT_SIZE))
    return { reject: 'the ' + width + '-unit phone stack does not fit ' + contentWidth };
  const measuredCards = new Map<EntityRef, ReturnType<typeof measureErdCard>>();
  const references = new Map<EntityRef, ReturnType<typeof measureErdCard>>();
  const measuredCard = (entity: EntityRef, reference = false) => {
    const cache = reference ? references : measuredCards;
    let card = cache.get(entity);
    if (card === undefined) {
      card = measureErdCard(document, entity, false, measure, cardWidth, { phone: true, reference, sizing });
      cache.set(entity, card);
    }
    return card;
  };
  const portStart = P.portStart, portEnd = cardWidth - P.portStart;
  const panels = erdPhonePanels(document, relationIds);
  const frames: ErdFrame[] = [], bands: ErdBand[] = [], block: number[] = [], routes = new Map<string, ErdRoute>();
  const classes: Record<ErdRouteClass, number> = { straight: 0, corridor: 0, detour: 0 };
  const pushCard = (entity: EntityRef, y: number, reference?: EntityRef): number => {
    const index = frames.length, rank = ranking.rankOf[entity] ?? 0;
    const cardHeight = measuredCard(entity, reference !== undefined).height;
    bands.push({ rank, index, entities: [entity] });
    frames.push({ entity, rank, band: index, column: 0, x: P.inset, y, width: cardWidth, height: cardHeight, ...(reference === undefined ? {} : { reference }) });
    return index;
  };
  let visibleFields = 0, cursor = P.inset;
  for (const panel of panels) {
    // §9.3: a strip starts and ends on the south and north edges of two cards
    // that sit `gap` apart, so every strip of a panel needs its own pair. A
    // panel that owns three relationships therefore repeats its own card once
    // per strip: reusing one focus card would put the focus end of the second
    // and third strips below the first strip's reference card, off its own
    // card and on the way through the cards in between (§9.4). The panel's
    // first card stays the entity's primary occurrence — the only one that can
    // carry the fold group and the row ports of its west and east sides.
    let focus = pushCard(panel.entity, cursor);
    const first = focus;
    visibleFields += measuredCard(panel.entity).rows.filter(row => !row.overflow).length;
    let y = cursor + frames[focus]!.height;
    for (const [index, id] of panel.relations.entries()) {
      if (index > 0) {
        focus = pushCard(panel.entity, y + P.panelInset, panel.entity);
        y = frames[focus]!.y + frames[focus]!.height;
      }
      const pill = pills.get(id);
      // Focus card bottom to the next card of the strip: an unlabelled strip
      // only needs the marker reach of both ends, a labelled one adds the pill
      // and its clearance (§9.3).
      const gap = pill === undefined ? P.plainGap : P.labelledGap + pill.height;
      const runY = pill === undefined ? y + P.portStart : y + P.stripInset + pill.height / 2;
      const x0 = P.inset + portStart, x1 = P.inset + portEnd;
      const relation = document.relations[id]!;
      const ends = relation.endpoints.slice(0, 2).map(end => ({ role: end.role, owner: erdEndpointOwner(document, end.target) }));
      const from = ends.find(end => end.role === 'from') ?? ends[0]!;
      const to = ends.find(end => end !== from) ?? from;
      const remote = from.owner === panel.entity ? to.owner : from.owner;
      const selfLoop = remote === panel.entity;
      // A self-relationship stays on one card: both endpoints draw on the same
      // occurrence, which is exactly the semantic shape of the relationship.
      const neighbour = selfLoop ? focus : pushCard(remote, y + gap, remote);
      const neighbourTop = frames[neighbour]!.y;
      const focusPoint: ErdPoint = { x: x0, y };
      const remotePoint: ErdPoint = { x: x1, y: selfLoop ? y : neighbourTop };
      const runStart: ErdPoint = { x: x0, y: runY }, runEnd: ErdPoint = { x: x1, y: runY };
      const focusEnd: ErdRoutedEnd = { entity: panel.entity, card: focus, side: 'south', index: 0, coordinate: portStart, point: focusPoint };
      const remoteEnd: ErdRoutedEnd = selfLoop
        ? { entity: panel.entity, card: focus, side: 'south', index: Math.round((portEnd - portStart) / ERD_PLAN_GEOMETRY.slotPitch), coordinate: portEnd, point: remotePoint }
        : { entity: remote, card: neighbour, side: 'north', index: Math.round((portEnd - portStart) / ERD_PLAN_GEOMETRY.slotPitch), coordinate: portEnd, point: remotePoint };
      const fromOnFocus = from.owner === panel.entity || selfLoop;
      const points: ErdPoint[] = fromOnFocus
        ? [focusPoint, runStart, runEnd, remotePoint]
        : [remotePoint, runEnd, runStart, focusPoint];
      routes.set(id, {
        relation: id, points, from: fromOnFocus ? focusEnd : remoteEnd, to: fromOnFocus ? remoteEnd : focusEnd,
        bends: 2, crossings: 0, routeClass: selfLoop ? 'detour' : 'corridor',
        ...(pill === undefined ? {} : { pill: { x: (x0 + x1) / 2 - pill.width / 2, y: runY - pill.height / 2, width: pill.width, height: pill.height } })
      });
      classes[selfLoop ? 'detour' : 'corridor'] += 1;
      y = selfLoop ? y + gap : neighbourTop + frames[neighbour]!.height;
    }
    block[first] = y - cursor;
    while (block.length < frames.length) block.push(0);
    cursor = y + 2 * P.panelInset;
  }
  while (block.length < frames.length) block.push(0);
  const height = cursor + P.inset;
  const grid: ErdGrid = { frames, width, height, trackX: [], trackY: [] };
  if (height * scale > heightBudget)
    return { reject: 'the phone stack is ' + round(height * scale) + ' CSS px tall, over the ' + heightBudget + ' budget' };
  return {
    chosen: { cardWidth, columns: 1, bands, visibleFields, grid0: grid, scale0: scale,
      limited: false, rankedFields: visibleFields, measured: measuredCards, truncatedNames: 0, truncatedKeys: 0, heights: new Map() },
    solved: {
      inline: [], block, outer: [P.inset, P.inset, P.inset, P.inset], grid, scale, commits: 0,
      solution: { routes, failed: [], crossings: 0, classes }
    }
  };
}

interface ErdGeometry {
  readonly status: 'planned';
  readonly mode: ErdRenderPlan['mode'];
  readonly contentWidth: number;
  readonly heightBudget: number;
  readonly ranking: ErdRanking;
  readonly chosen: Candidate;
  readonly solved: Solved;
  readonly measurements: readonly ReturnType<typeof measureErdCard>[];
  readonly cards: readonly ErdCardFrame[];
  readonly routes: readonly ErdPlanRoute[];
  readonly relationCount: number;
  readonly skeletons: number;
  readonly rejected: number;
  readonly remaining: number;
  readonly lastRejection: string | undefined;
}

/**
 * Plan the drawing of one ERD document for one viewport width.
 *
 * Above the phone breakpoint the layered grid commits the first candidate of
 * the §5.3 ordering that the integrated router can complete: ports, routes,
 * markers' stubs and pills are allocated together, so a candidate that leaves
 * any relationship unrouted is rejected and the next one is tried. Below it,
 * the §9 panel stack owns the drawing: one column of phone-width panels, the
 * width budget held at every target width, and the pill floor kept, so the
 * drawing never scrolls sideways and a relationship label is always readable.
 *
 * Work is charged to one cumulative ledger: the skeleton counter, the
 * candidate evaluations and the rejection log are shared by every pass, so a
 * second pass at a lower scale can never re-advertise the budget of the first.
 */
export function solveErdGeometry(document: SemanticDocument, options: ErdPlanOptions): ErdGeometry | ErdPlanFailure {
  const G = ERD_PLAN_GEOMETRY;
  const targetWidth = options.targetWidth;
  const contentWidth = Math.max(1, targetWidth - 2 * G.hostPadding);
  const phone = contentWidth < G.phoneBreakpoint;
  // A panel stack is scrolled vertically on purpose; a grid is bounded.
  const heightBudget = phone ? G.phoneHeightBudget : G.heightBudget;
  const readableFloor = Math.max(G.minScale, G.textFloors.pill / G.pill.fontSize);
  const ranking = erdRanking(document);
  const entityCount = Object.keys(document.entities).length;
  const relationCount = Object.keys(document.relations).length;
  if (entityCount === 0) return { status: 'infeasible', refusals: [{ code: 'erd-layout-infeasible', path: 'document.entities', message: 'An ERD plan needs at least one entity' }] };
  if (entityCount > G.maxGridEntities || relationCount > G.maxGridRelations)
    return {
      status: 'infeasible',
      refusals: [{
        code: 'erd-layout-infeasible',
        path: 'document',
        message: 'Both the grid and the phone panel stack are bounded to ' + G.maxGridEntities + ' entities and ' + G.maxGridRelations + ' relationships'
      }]
    };

  const sizing = options.erdCardSizing ?? 'content';
  // One ledger, one skeleton counter, one rejection log for the whole plan.
  const budget: { remaining: number } = { remaining: G.maxCandidateEvaluations };
  let skeletons = 0, rejected = 0;
  let lastRejection: string | undefined;
  const relationIds = Object.keys(document.relations).sort(byCodeUnit);
  // A phone panel is the pill's world: its label is ellipsized to the panel it
  // annotates, so it can be hosted by a horizontal run one panel wide instead of
  // demanding a full-width crossing. Above the breakpoint the pill keeps 192.
  const pillWidthFor = (cardWidth: number): number => phone ? Math.min(G.pill.maxWidth, cardWidth) : G.pill.maxWidth;
  const pillCache = new Map<number, ReadonlyMap<string, ErdPill | undefined>>();
  const pillsFor = (cardWidth: number): ReadonlyMap<string, ErdPill | undefined> => {
    const cached = pillCache.get(cardWidth);
    if (cached !== undefined) return cached;
    const maxWidth = pillWidthFor(cardWidth);
    const made = new Map(relationIds.map(id => [id, erdPill(document, document.relations[id]!, options.measureLines, maxWidth)] as const));
    pillCache.set(cardWidth, made);
    return made;
  };

  /** Route-free skeleton list of one pass, in the §5.3 order, charged to the cumulative counter. */
  const skeletonsOf = (widths: readonly number[], columnsList: readonly number[], passFloor: number, limited = false): Candidate[] => {
    const candidates: Candidate[] = [];
    const seen = new Set<string>();
    for (const cardWidth of widths) {
      const measured = new Map(ranking.order.map(entity =>
        [entity, measureErdCard(document, entity, false, options.measureLines, cardWidth, { sizing, limited })]));
      const rows = [...measured.values()].flatMap(card => card.rows.filter(row => !row.overflow));
      const visibleFields = rows.length;
      // Uniform frames retain the original full-or-keys width preference.
      // Filling spare rows must not reward a wider grid with fewer columns.
      const rankedFields = sizing !== 'uniform' ? visibleFields : [...measured.values()].reduce((sum, card) => {
        if (card.detail === 'full') return sum + card.fieldCount;
        const keys = erdFields(document, card.entity).filter(field => erdKeyBadges(field).length).length;
        return sum + (keys < erdRowCapacity(cardWidth) ? keys : 0);
      }, 0);
      const cuts = rows.filter(row => row.truncated.includes('name'));
      const truncatedKeys = cuts.filter(row => row.keys.length > 0).length;
      const truncatedNames = cuts.length
        + [...measured.values()].filter(card => card.titleTruncated).length;
      for (const columns of columnsList) {
        if (skeletons >= G.maxSkeletons) return candidates;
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
        skeletons += 1;
        const inline = Array.from({ length: Math.max(0, used - 1) }, () => G.channelInline as number);
        const block = Array.from({ length: Math.max(0, bands.length - 1) }, () => G.channelBlock as number);
        const heights = new Map<EntityRef, number>();
        for (const band of bands) {
          const tallest = Math.max(...band.entities.map(entity => measured.get(entity)!.height));
          for (const entity of band.entities)
            heights.set(entity, sizing === 'band' ? tallest : measured.get(entity)!.height);
        }
        const grid0 = erdGrid(bands, ranking, cardWidth, used, inline, block, undefined, heights);
        const scale0 = Math.min(1, contentWidth / grid0.width, heightBudget / grid0.height);
        if (scale0 < passFloor) {
          rejected += 1;
          lastRejection = cardWidth + 'px × ' + columns + ': scale ' + round(scale0) + ' is below the ' + round(passFloor) + ' floor';
          continue;
        }
        candidates.push({ limited, rankedFields, cardWidth, columns: used, bands, visibleFields, truncatedNames, truncatedKeys, heights, measured, grid0, scale0 });
      }
    }
    return candidates;
  };
  /** §5.3 candidate ordering: visible fields, fewest truncated names, fewest bands, preferred label floor, greatest initial scale, smallest world area, then width and band size. A single-column grid is a fallback only — except on phone, where it is the contract. */
  const order = (candidates: readonly Candidate[], singleColumnLast: boolean): Candidate[] => {
    const labelFloorTarget = 11;
    const labelFloorReached = (candidate: Candidate): number => candidate.scale0 * G.pill.fontSize >= labelFloorTarget ? 1 : 0;
    return [...candidates].sort((a, b) =>
      (singleColumnLast ? (a.columns === 1 ? 1 : 0) - (b.columns === 1 ? 1 : 0) : 0)
      || b.rankedFields - a.rankedFields
      || (sizing === 'uniform' ? 0 : a.truncatedNames - b.truncatedNames)
      || a.bands.length - b.bands.length
      || labelFloorReached(b) - labelFloorReached(a)
      || b.scale0 - a.scale0
      || a.grid0.width * a.grid0.height - b.grid0.width * b.grid0.height
      || a.cardWidth - b.cardWidth
      || a.columns - b.columns);
  };
  /** Solve one ordered pass; the ledger is charged for exactly what each attempt spent. */
  const solvePass = (candidates: readonly Candidate[], passFloor: number): { chosen: Candidate; solved: Solved } | undefined => {
    let best: { chosen: Candidate; solved: Solved } | undefined;
    const pending = [...candidates];
    while (pending.length) {
      const candidate = pending.shift()!;
      // In a crowded grid, try a shorter arrangement with the same field
      // coverage and legible keys before settling for more than two
      // crossings per relation.
      if (best && (candidate.bands.length >= best.chosen.bands.length
        || candidate.visibleFields < best.chosen.visibleFields || candidate.truncatedKeys > best.chosen.truncatedKeys)) continue;
      if (budget.remaining <= 0) {
        lastRejection = 'the candidate evaluation budget of ' + G.maxCandidateEvaluations + ' is exhausted';
        return best;
      }
      const attemptBudget = { remaining: Math.min(G.skeletonEvaluations, budget.remaining) };
      const before = attemptBudget.remaining;
      const result = solveSkeleton(document, ranking, candidate, pillsFor(candidate.cardWidth), contentWidth, passFloor, attemptBudget, heightBudget);
      budget.remaining -= before - Math.max(0, attemptBudget.remaining);
      if ('reject' in result) {
        rejected += 1;
        lastRejection = candidate.cardWidth + 'px × ' + candidate.columns + ': ' + result.reject;
        // Keep the same grid width, ports and readable floor. Only retry
        // with the width's row capacity after actual track usage is known.
        if (result.tooTall && !candidate.limited && sizing !== 'uniform' && erdRowCapacity(candidate.cardWidth) < FRAME.fullRows)
          pending.unshift(...skeletonsOf([candidate.cardWidth], [candidate.columns], passFloor, true));
        continue;
      }
      if (result.solution.crossings <= 2 * relationCount) return { chosen: candidate, solved: result };
      best ??= { chosen: candidate, solved: result };
    }
    return best;
  };

  // §9 phone panels: one constructive skeleton, charged to the same ledger as a
  // grid skeleton, and built without searching — one column, one strip per
  // relationship inside its panel, so nothing can overflow the width and no
  // candidate enumeration can be spent on it. Only a grid can retry at the
  // camera floor, using whatever remains of the readable pass's ledger.
  let pass: { chosen: Candidate; solved: Solved } | undefined;
  let mode: ErdRenderPlan['mode'] = phone ? 'phone' : 'grid';
  if (phone) {
    if (skeletons >= G.maxSkeletons) {
      lastRejection = 'the skeleton budget of ' + G.maxSkeletons + ' is exhausted';
    } else {
      skeletons += 1;
      budget.remaining = Math.max(0, budget.remaining - relationIds.length);
      const built = planErdPhone(document, ranking, relationIds, pillsFor(Math.max(...FRAME.phoneWidths)), contentWidth, options.measureLines, heightBudget, sizing);
      if ('reject' in built) {
        rejected += 1;
        lastRejection = built.reject;
      } else pass = built;
    }
  } else {
    pass = solvePass(order(skeletonsOf(FRAME.widths, G.bandSizes, readableFloor), true), readableFloor);
    if (!pass && skeletons < G.maxSkeletons && budget.remaining > 0) {
      const cameraFloor = 0.3;
      pass = solvePass(order(skeletonsOf(FRAME.widths, G.bandSizes, cameraFloor), true), cameraFloor);
      mode = 'grid-relaxed';
    }
  }
  if (pass === undefined)
    return {
      status: 'infeasible',
      refusals: [{
        code: 'erd-layout-infeasible',
        path: 'document',
        message: (phone
          ? 'no phone panel stack kept the width budget and the ' + G.textFloors.pill + ' px pill floor'
          : 'no grid skeleton satisfied the channel, slot, route, width, height and scale capacity')
          + (lastRejection === undefined ? '' : ': ' + lastRejection)
      }]
    };
  const { chosen, solved } = pass;
  const cardWidth = chosen.cardWidth;
  const grid = solved.grid;
  const measurements = grid.frames.map(frame => frame.reference === undefined ? chosen.measured.get(frame.entity)!
    : measureErdCard(document, frame.entity, false, options.measureLines, cardWidth, { phone, sizing, reference: true }));
  const cards: ErdCardFrame[] = grid.frames.map((frame, index) => {
    const card = measurements[index]!;
    return {
      card: index, entity: frame.entity, rank: frame.rank, band: frame.band, column: frame.column,
      ...(frame.reference === undefined ? {} : { reference: frame.reference }),
      frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
      detail: card.detail, visibleFields: card.rows.filter(row => !row.overflow).length, hiddenFields: card.hiddenFields
    };
  });
  const routes: ErdPlanRoute[] = relationIds.flatMap(id => {
    const route = solved.solution.routes.get(id);
    if (route === undefined) return [];
    const pill = pillsFor(cardWidth).get(id);
    return [{
      relation: id, points: route.points, from: route.from, to: route.to,
      ...(route.pill === undefined || pill === undefined ? {} : {
        pill: { box: route.pill, lines: pill.lines, text: pill.text, truncated: pill.truncated, endpointLines: pill.endpointLines }
      }),
      routeClass: route.routeClass, bends: route.bends, crossings: route.crossings
    }];
  });
  return {
    status: 'planned', mode, contentWidth, heightBudget, ranking, chosen, solved, measurements,
    cards, routes, relationCount, skeletons, rejected, remaining: budget.remaining, lastRejection
  };
}

/** Build the complete inspection report only for plan callers. The painter
 * consumes the same solved frames and routes without computing the audit. */
export function planErdGeometry(document: SemanticDocument, options: ErdPlanOptions): ErdPlanResult {
  const result = solveErdGeometry(document, options);
  if (result.status === 'infeasible') return result;
  const { mode, contentWidth, heightBudget, ranking, chosen, solved, measurements,
    cards, routes, relationCount, skeletons, rejected, remaining, lastRejection } = result;
  const G = ERD_PLAN_GEOMETRY;
  const { targetWidth, erdCardSizing: sizing = 'content' } = options;
  const phone = mode === 'phone';
  const { cardWidth } = chosen;
  const { grid, scale } = solved;
  const world: Rect = { x: 0, y: 0, width: grid.width, height: grid.height };
  const css = { width: round(world.width * scale), height: round(world.height * scale) };
  const reservations = erdLabelReservations(document, grid.frames.filter(frame => frame.reference === undefined), options.measureLines);
  const slots: ErdSlot[] = routes.flatMap(route => (['from', 'to'] as const).map(role => {
    const end = route[role], rect = cards[end.card ?? cards.find(card => card.entity === end.entity)!.card]!.frame;
    const length = end.side === 'north' || end.side === 'south' ? rect.width : rect.height;
    return { relation: route.relation, role, entity: end.entity as EntityRef, side: end.side, coordinate: end.coordinate, capacity: erdSlotCapacity(length), index: end.index };
  }));
  const detailLevels: Record<ErdDetailLevel, number> = { full: 0, partial: 0, header: 0 };
  let aspectErrors = 0, rowsOutsideFrame = 0, keyless = 0;
  const body = phone ? ERD_PHONE_FONT_SIZE : T.fontSize;
  let minFieldName: number = body, minType: number = body;
  for (const card of cards) {
    detailLevels[card.detail] += 1;
    const measured = measurements[card.card]!;
    if (measured.typeColumn) minType = Math.min(minType, measured.typeFontSize ?? T.fontSize);
    for (const row of measured.rows)
      if (!row.overflow) minFieldName = Math.min(minFieldName, row.nameFontSize ?? T.fontSize);
    const rowsHeight = measured.rows.reduce((sum, row) => sum + row.height, 0);
    const rowsBottom = measured.headerHeight + rowsHeight + FRAME.bottomInset;
    const expectedHeight = sizing === 'band' && !phone
      ? Math.max(...chosen.bands[card.band]!.entities.map(entity => chosen.measured.get(entity)!.height))
      : measured.height;
    if (Math.abs(card.frame.height - expectedHeight) > 1e-6) aspectErrors += 1;
    if (rowsBottom > card.frame.height + 1e-6) rowsOutsideFrame += 1;
    if (erdFields(document, card.entity).every(field => erdKeyBadges(field).length === 0)) keyless += 1;
  }
  const textWorld = { body, title: T.titleFontSize, pill: ERD_PLAN_GEOMETRY.pill.fontSize, fieldName: minFieldName };
  const textCss = { body: round(textWorld.body * scale), title: round(textWorld.title * scale), pill: round(textWorld.pill * scale), fieldName: round(textWorld.fieldName * scale) };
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
    floors: {
      body: Math.min(textWorld.body, textWorld.fieldName, minType) * scale >= G.textFloors.body,
      title: textCss.title >= G.textFloors.title,
      pill: textCss.pill >= G.textFloors.pill
    },
    cssWidth: css.width,
    cssHeight: css.height,
    withinWidthBudget: css.width <= targetWidth,
    withinHeightBudget: css.height <= heightBudget,
    phone,
    routing: {
      relations: relationCount, routed: routes.length, straight: classes.straight, corridor: classes.corridor, detour: classes.detour,
      excursionOnly: phone ? 0 : routes.filter(route => route.routeClass === 'detour' && route.bends <= 2).length,
      bendDetours: routes.filter(route => route.bends > 2).length,
      crossings: solved.solution.crossings, pills: routes.filter(route => route.pill !== undefined).length
    }
  };
  const potential = (sizes: readonly number[]): number => sizes.reduce((sum, size) => sum + (ERD_PLAN_GEOMETRY.channelCap - size) / ERD_PLAN_GEOMETRY.channelStep, 0);
  return {
    status: 'planned',
    plan: {
      mode,
      targetWidth,
      contentWidth,
      ranking,
      skeleton: {
        limited: chosen.limited, cardWidth, columns: chosen.columns, bands: chosen.bands.length,
        visibleFields: chosen.visibleFields, cardHeight: Math.max(...cards.map(card => card.frame.height))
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
        candidateEvaluations: G.maxCandidateEvaluations - remaining,
        channelCommits: solved.commits,
        channelPotential: round(potential(solved.inline) + potential(solved.block) + potential(solved.outer)),
        ...(mode === 'grid-relaxed' ? { relaxedFloor: true as const } : {}),
        ...(lastRejection === undefined ? {} : { rejectedBecause: lastRejection })
      }
    }
  };
}

/**
 * Remove unused space only once the growth loop has terminated. Each band
 * translates rigidly. Inside a gap only horizontal runs need a track. Keep
 * their order, pitch and pill clearances, including coincident runs sharing
 * a track. Vertical runs crossing the gap simply get shorter.
 */
function compactChannels(run: Solved, contentWidth: number, heightBudget: number): Solved {
  const { grid, solution } = run;
  const pitch = ERD_PLAN_GEOMETRY.trackPitch;
  const margin = ERD_ROUTE_GEOMETRY.stub;
  const tracks = new Map<number, number>();
  const markers = [...solution.routes.values()].flatMap(route =>
    [route.from, route.to].map(end => erdMarkerEnvelope(end.point, end.side)));
  const pills = [...solution.routes.values()].flatMap(route => route.pill ? [route.pill] : []);
  const clearance = ERD_ROUTE_GEOMETRY.pillClearance;
  for (const route of solution.routes.values()) {
    for (let i = 1; i < route.points.length; i++) {
      const y = route.points[i]!.y;
      if (route.points[i - 1]!.y !== y) continue;
      const pill = route.pill;
      const half = pill && pill.y + pill.height / 2 === y ? pill.height / 2 : 0;
      tracks.set(y, Math.max(tracks.get(y) ?? 0, half));
    }
  }
  const levels = [...tracks.keys()].sort((a, b) => a - b);
  const moved = new Map<number, number>();
  const shifts = [0];
  const block = run.block.map((size, index) => {
    const end = grid.frames.find(frame => frame.band === index + 1)!.y;
    const start = end - size;
    const used = levels.filter(y => y > start && y < end);
    const origin = start + shifts[index]!;
    let gap = 2 * margin;
    for (const y of used) {
      const half = tracks.get(y)!;
      let offset = margin + half, below = margin + half;
      // A marker projects 22 units. Where it faces a pill directly, the
      // 4-unit clearance needs two more units than the usual stub margin.
      for (const pill of pills) {
        if (pill.y + pill.height / 2 !== y) continue;
        for (const marker of markers) {
          if (marker.x >= pill.x + pill.width + clearance || marker.x + marker.width <= pill.x - clearance) continue;
          if (marker.y <= start) offset = Math.max(offset, marker.y + marker.height - start + clearance + pill.height / 2);
          if (marker.y + marker.height >= end) below = Math.max(below, end - marker.y + clearance + pill.height / 2);
        }
      }
      // Preserve close, disjoint stub lines. For every other pair retain
      // the pitch and enough room for both inflated pill envelopes.
      for (const prev of used) {
        if (prev === y) break;
        const separation = Math.max(pitch, tracks.get(prev)! + half + 2 * clearance);
        offset = Math.max(offset, moved.get(prev)! - origin + Math.min(y - prev, separation));
      }
      moved.set(y, origin + offset);
      gap = Math.max(gap, offset + below);
    }
    shifts.push(shifts[index]! + gap - size);
    return gap;
  });
  const frames = grid.frames.map(frame => ({ ...frame, y: frame.y + shifts[frame.band]! }));
  const height = grid.height + shifts.at(-1)!;
  const translate = (y: number) => {
    const track = moved.get(y);
    if (track !== undefined) return track;
    let band = 0;
    for (const frame of grid.frames) {
      if (frame.y > y) break;
      band = frame.band;
    }
    return y + shifts[band]!;
  };
  const point = (p: ErdPoint) => ({ x: p.x, y: translate(p.y) });
  const routes = new Map<string, ErdRoute>();
  for (const [id, route] of solution.routes) {
    const pill = route.pill;
    routes.set(id, {
      ...route, points: route.points.map(point),
      from: { ...route.from, point: point(route.from.point) },
      to: { ...route.to, point: point(route.to.point) },
      ...(pill && { pill: { ...pill, y: translate(pill.y + pill.height / 2) - pill.height / 2 } })
    });
  }
  return {
    ...run, block, grid: { ...grid, frames, height, trackY: levels.map(translate) },
    scale: Math.min(1, contentWidth / grid.width, heightBudget / height),
    solution: { ...solution, routes }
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
  contentWidth: number, floor: number, budget: { remaining: number }, heightBudget: number
): Solved | { reject: string; tooTall?: boolean } {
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
  // §9: a phone panel stack is one column wide. Its exterior side channels may
  // widen to host the long runs that bypass the panel they come from, but only
  // up to the widest drawing that still paints the pill at its readable floor:
  // past that the stack would either break the floor or scroll sideways, and
  // the contract forbids both. Vertical channels grow freely (the stack is
  // meant to scroll vertically).
  const phonePass = contentWidth < G.phoneBreakpoint;
  const sideBudget = phonePass
    ? Math.max(G.channelOuterSide, Math.floor(Math.max(0, contentWidth / floor - columns * cardWidth) / 2 / G.channelStep) * G.channelStep)
    : G.channelCap;
  if (phonePass) outer = [Math.min(outer[0]!, sideBudget), outer[1], Math.min(outer[2]!, sideBudget), outer[3]];
  const mayGrow = (ref: ChannelRef): boolean => !phonePass || ref.kind === 'block' || (ref.kind === 'outer' && (ref.index === 1 || ref.index === 3));
  const channelCount = inline.length + block.length + 4;
  const commitBound = (phonePass ? 4 : 58) * Math.max(1, channelCount);
  let commits = 0;

  const attempt = (inlineSizes: readonly number[], blockSizes: readonly number[], outerSizes: ErdOuter): { grid: ErdGrid; scale: number; solution: ErdRouteSolution } => {
    const grid = erdGrid(bands, ranking, cardWidth, columns, inlineSizes, blockSizes, outerSizes, candidate.heights);
    const scale = Math.min(1, contentWidth / grid.width, heightBudget / grid.height);
    const cards = new Map<string, Rect>(grid.frames.map(frame => [frame.entity, { x: frame.x, y: frame.y, width: frame.width, height: frame.height }]));
    const rowY = (target: string): number | undefined => {
      const port = document.ports[target];
      if (port === undefined) return undefined;
      const frame = cards.get(port.owner);
      if (frame === undefined) return undefined;
      const card = candidate.measured.get(port.owner)!;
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
    if (next === undefined || (ref.index === 0 || ref.index === 2 ? next > sideBudget : false)) return undefined;
    return { inline: [...state.inline], block: [...state.block], outer: state.outer.map((size, i) => (i === ref.index ? next : size)) as unknown as ErdOuter };
  };

  /** Channels whose every routing track carries a committed segment (§6.2 capacity). */
  const saturation = (sizes: { inline: readonly number[]; block: readonly number[]; outer: ErdOuter }, run: { grid: ErdGrid; solution: ErdRouteSolution }): Set<string> => {
    const out = new Set<string>();
    const [left, top, right, bottom] = sizes.outer;
    const spansX: { ref: ChannelRef; start: number; size: number }[] = [{ ref: { kind: 'outer', index: 0 }, start: 0, size: left }];
    let x = left + cardWidth;
    sizes.inline.forEach((size, index) => { spansX.push({ ref: { kind: 'inline', index }, start: x, size }); x += size + cardWidth; });
    spansX.push({ ref: { kind: 'outer', index: 2 }, start: run.grid.width - right, size: right });
    const spansY: { ref: ChannelRef; start: number; size: number }[] = [{ ref: { kind: 'outer', index: 1 }, start: 0, size: top }];
    sizes.block.forEach((size, index) => {
      const start = run.grid.frames.find(frame => frame.band === index + 1)!.y - size;
      spansY.push({ ref: { kind: 'block', index }, start, size });
    });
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
    // Reject on the lower bound. Presized channels can shrink once routed.
    const grid0 = erdGrid(bands, ranking, cardWidth, columns, state.inline, state.block, state.outer, candidate.heights);
    const minimumHeight = grid0.height - state.block.reduce((sum, size) => sum + size - 2 * ERD_ROUTE_GEOMETRY.stub, 0);
    const scale0 = Math.min(1, contentWidth / grid0.width, heightBudget / minimumHeight);
    if (budget.remaining < 0) return { reject: 'candidate evaluation budget exhausted' };
    if (scale0 < floor) return { reject: 'scale ' + round(scale0) + ' is below the ' + round(floor) + ' floor' };
    current = attempt(state.inline, state.block, state.outer);
    if (current.solution.failed.length === 0) break;
    if (commits >= commitBound) return { reject: 'the ' + commitBound + ' commit bound of the potential is reached with ' + current.solution.failed.join(', ') + ' unrouted' };
    // Phase C: enlarge the first saturated channel next to the first unrouted relationship
    // (every track of it is used by a committed route), else its first adjacent channel.
    const failing = current.solution.failed[0]!;
    const saturated = saturation(state, current);
    const refs = adjacent(failing).filter(mayGrow);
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
  const compact = compactChannels({ ...state, ...current, commits }, contentWidth, heightBudget);
  if (compact.block.some(size => size > G.channelCap)) return { reject: 'compacted tracks exceed channel capacity' };
  if (compact.scale < floor) return { tooTall: true, reject: 'compacted scale ' + round(compact.scale) + ' is below the ' + round(floor) + ' floor' };
  return compact;
}
