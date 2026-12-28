import {
  createView,
  occurrenceRef,
  resolveNotation,
  STATE_PROFILE_ID,
  stateNotation,
  validateDocument,
  viewRef,
  formatStateTransitionLabel,
  type Entity,
  type EntityOccurrence,
  type EntityRef,
  type OccurrenceRef,
  type Relation,
  type RelationOccurrence,
  type ResolvedNotationEntity,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import type { LineMeasurer } from "./measure.js";
import { LIFECYCLE_LEAF } from "./flowGeometry.js";
import type { Rect, Vec2 } from "../transform.js";
import {
  refusedLayout,
  type FlowDirection,
  type LayoutOptions,
  type LayoutResult,
  type LayoutWarning,
} from "./types.js";

export const LIFECYCLE_GEOMETRY = {
  /** Solid `initial` pseudostate disc: `16 px` diameter. */
  initialSize: 16,
  /** `final` bullseye: `20 px` outer disc, `14 px` inner ring. */
  finalOuterSize: 20,
  finalInnerSize: 14,
  /** `normal` / `composite` box bounds, tuned to stay inside a `72ch` column. */
  minWidth: 120,
  maxWidth: LIFECYCLE_LEAF.maxWidth,
  minHeight: 44,
  maxHeight: LIFECYCLE_LEAF.maxHeight,
  paddingX: 14,
  paddingY: 10,
  titleSize: LIFECYCLE_LEAF.titleSize,
  titleLineHeight: 18,
  descriptionSize: 12,
  descriptionLineHeight: 15,
  cornerRadius: 22,
  compositeCornerRadius: 10,
  compositeHeader: 24,
  /** Cross-axis gap between two boxes of one rank. */
  siblingGap: 20,
  /** Along-axis gap between two consecutive ranks, widened to fit a label. */
  rankGap: 56,
  /** Offset of the retry self-loop arc beyond the free edge of its state. */
  selfLoopGap: 22,
  selfLoopStep: 12,
  /** Along-axis lane of a transition that skips a rank, clear of every state box. */
  skipLaneStep: 24,
} as const;

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

function attrText(owner: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = owner.attributes[key];
  return attr !== undefined && attr.kind === "text" && attr.value !== "" ? attr.value : undefined;
}

function attrEnum(owner: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = owner.attributes[key];
  return attr !== undefined && attr.kind === "enum" ? attr.value : undefined;
}

function approxTextWidth(value: string, fontSize: number): number {
  return Array.from(value).length * fontSize * 0.56;
}

function wrapLines(
  value: string,
  maxWidth: number,
  maxLines: number,
  fontSize: number,
  measureLines?: LineMeasurer,
): readonly string[] {
  const widthOf = (candidate: string): number => {
    const fallback = approxTextWidth(candidate, fontSize);
    if (measureLines === undefined) return fallback;
    const baseSize = fontSize >= 14 ? 32 : 24;
    const measured = measureLines({
      text: candidate,
      role: fontSize >= 14 ? "title" : "subtitle",
      availableWidth: Number.MAX_SAFE_INTEGER,
      allocatedLines: 1,
      folded: false,
    });
    return Math.max(fallback, measured.width * (fontSize / baseSize));
  };
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current === "" ? word : `${current} ${word}`;
    if (current !== "" && widthOf(candidate) > maxWidth) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) return lines;
    } else {
      current = candidate;
    }
  }
  if (current !== "") lines.push(current);
  if (lines.length <= maxLines) return lines;
  return lines.slice(0, maxLines);
}

/** Measured bounds of one lifecycle state primitive or box. */
export interface MeasuredStateBox {
  readonly width: number;
  readonly height: number;
  readonly titleLines: readonly string[];
  readonly descriptionLines: readonly string[];
}

/**
 * Measure a state from its declared `kind`: pseudostates are fixed-size discs,
 * `composite` reserves a header band for its label, `normal` keeps the pill.
 */
export function measureStateBox(
  name: string,
  kind: ResolvedNotationEntity["variant"] | undefined,
  description: string | undefined,
  measureLines?: LineMeasurer,
): MeasuredStateBox {
  const g = LIFECYCLE_GEOMETRY;
  if (kind === "start") return { width: g.initialSize, height: g.initialSize, titleLines: [], descriptionLines: [] };
  if (kind === "end") return { width: g.finalOuterSize, height: g.finalOuterSize, titleLines: [], descriptionLines: [] };

  const composite = kind === "subprocess";
  const idealWidth =
    Math.max(approxTextWidth(name, g.titleSize), approxTextWidth(description ?? "", g.descriptionSize)) +
    g.paddingX * 2;
  const width = Math.max(g.minWidth, Math.min(g.maxWidth, Math.ceil(idealWidth)));
  const innerWidth = Math.max(40, width - g.paddingX * 2);
  const titleLines = wrapLines(name, innerWidth, 2, g.titleSize, measureLines);
  const descriptionLines =
    description === undefined ? [] : wrapLines(description, innerWidth, 1, g.descriptionSize, measureLines);
  const textHeight =
    Math.max(1, titleLines.length) * g.titleLineHeight +
    (descriptionLines.length > 0 ? 2 + descriptionLines.length * g.descriptionLineHeight : 0);
  const height = Math.max(
    g.minHeight,
    Math.min(g.maxHeight, Math.ceil(textHeight + g.paddingY * 2 + (composite ? g.compositeHeader : 0))),
  );
  return { width, height, titleLines, descriptionLines };
}

interface LifecycleEdge {
  readonly id: string;
  readonly relation: Relation;
  readonly from: EntityRef;
  readonly to: EntityRef;
  readonly retry: boolean;
  readonly emphasis: "default" | "emphasis";
  readonly label?: string;
}

/** One measured transition label, painted from the layout's own box. */
export interface StateTransitionLabel {
  readonly relation: string;
  readonly text: string;
  readonly lines: readonly string[];
  readonly box: Rect;
}

interface RankedStates {
  readonly rankOf: ReadonlyMap<string, number>;
  readonly ranks: readonly (readonly string[])[];
  readonly dummies: ReadonlySet<string>;
  readonly forward: readonly LifecycleEdge[];
  /** The rank each dummy is reserved in, keyed by its synthetic id. */
  readonly dummyRanks: ReadonlyMap<string, number>;
}

/**
 * A slot a rank reserves for a transition that passes it: in TB the lane of a
 * skipping transition and the band that carries its label, keyed by the
 * transition id it belongs to.
 */
interface SpineEntry {
  readonly width: number;
  readonly height: number;
  readonly label: string;
}

/**
 * Break transition cycles by depth-first search from the `initial` state, the
 * same rule `process@1` uses: a back or retry edge that closes a cycle is kept
 * as a labelled back-edge corridor instead of distorting the forward ranking.
 */
function breakLifecycleCycles(
  stateIds: readonly string[],
  edges: readonly LifecycleEdge[],
  initialIds: ReadonlySet<string>,
): { readonly forward: readonly LifecycleEdge[]; readonly back: readonly LifecycleEdge[]; readonly selfLoops: readonly LifecycleEdge[] } {
  const sorted = [...stateIds].sort(byCodeUnit);
  const selfLoops: LifecycleEdge[] = [];
  const nonSelf: LifecycleEdge[] = [];
  for (const edge of edges) {
    if (edge.from === edge.to) selfLoops.push(edge);
    else nonSelf.push(edge);
  }
  const outgoing = new Map<string, LifecycleEdge[]>(sorted.map((id) => [id, []]));
  // A retry always lands in the back corridor, so it takes no part in the
  // search: followed, it would make the forward path it returns to look like
  // the edge that closes the cycle.
  for (const edge of nonSelf) if (!edge.retry) outgoing.get(edge.from)?.push(edge);
  for (const list of outgoing.values()) list.sort((a, b) => byCodeUnit(a.to, b.to) || byCodeUnit(a.id, b.id));

  const roots = [...sorted].sort(
    (a, b) => Number(!initialIds.has(a)) - Number(!initialIds.has(b)) || byCodeUnit(a, b),
  );
  const color = new Map<string, 0 | 1 | 2>(sorted.map((id) => [id, 0]));
  const reversed = new Set<string>();
  const visit = (id: string): void => {
    color.set(id, 1);
    for (const edge of outgoing.get(id) ?? []) {
      const target = color.get(edge.to) ?? 0;
      if (target === 1) reversed.add(edge.id);
      else if (target === 0) visit(edge.to);
    }
    color.set(id, 2);
  };
  for (const root of roots) if (color.get(root) === 0) visit(root);
  // A retry edge that never closes a cycle still lands in the back corridor so
  // a retry is never mistaken for the forward path.
  for (const edge of nonSelf) if (edge.retry) reversed.add(edge.id);

  return {
    forward: nonSelf.filter((edge) => !reversed.has(edge.id)),
    back: nonSelf.filter((edge) => reversed.has(edge.id)),
    selfLoops,
  };
}

/** Longest-path ranking with one barycentre ordering pass per rank. */
function rankStates(stateIds: readonly string[], forward: readonly LifecycleEdge[]): RankedStates {
  const sorted = [...stateIds].sort(byCodeUnit);
  const adjacency = new Map<string, string[]>(sorted.map((id) => [id, []]));
  const indegree = new Map<string, number>(sorted.map((id) => [id, 0]));
  for (const edge of forward) {
    adjacency.get(edge.from)?.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }
  const rankOf = new Map<string, number>(sorted.map((id) => [id, 0]));
  const ready = sorted.filter((id) => (indegree.get(id) ?? 0) === 0);
  while (ready.length > 0) {
    ready.sort(byCodeUnit);
    const current = ready.shift()!;
    for (const next of adjacency.get(current) ?? []) {
      rankOf.set(next, Math.max(rankOf.get(next) ?? 0, (rankOf.get(current) ?? 0) + 1));
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }
  const rankCount = sorted.length === 0 ? 0 : Math.max(...rankOf.values()) + 1;
  const ranks: string[][] = Array.from({ length: rankCount }, () => []);
  for (const id of sorted) ranks[rankOf.get(id) ?? 0]!.push(id);

  // Long skip edges get one dummy per crossed rank so they route beside the
  // boxes of the ranks they pass, never through them.
  const dummies = new Set<string>();
  const dummyRanks = new Map<string, number>();
  for (const edge of forward) {
    const from = rankOf.get(edge.from) ?? 0;
    const to = rankOf.get(edge.to) ?? 0;
    for (let rank = from + 1; rank < to; rank += 1) {
      const dummy = `~${edge.id}~${rank}`;
      dummies.add(dummy);
      dummyRanks.set(dummy, rank);
      rankOf.set(dummy, rank);
      ranks[rank]!.push(dummy);
    }
  }
  for (const rank of ranks) rank.sort(byCodeUnit);
  return { rankOf, ranks, dummies, forward, dummyRanks };
}

const LABEL_SIZE = 12;
const LABEL_LINE_HEIGHT = 15;
/** Widest a transition label may get before it wraps. */
const LABEL_MAX_WIDTH = 160;
/** Clearance kept between two edge labels stacked in one gap or arc lane. */
const LABEL_STACK_GAP = 4;

/** `event [guard] / action` of one transition, or `undefined` when bare. */
function transitionLabelOf(relation: Relation): string | undefined {
  return formatStateTransitionLabel({
    event: attrText(relation, "event"),
    guard: attrText(relation, "guard"),
    action: attrText(relation, "action"),
  });
}

interface MeasuredLabel {
  readonly lines: readonly string[];
  readonly width: number;
  readonly height: number;
}

/** Measure one transition label, wrapped to `maxLines` above its route. */
function measureTransitionLabel(
  edge: LifecycleEdge,
  maxLines: number,
  measureLines?: LineMeasurer,
): MeasuredLabel {
  if (edge.label === undefined) return { lines: [], width: 0, height: 0 };
  const lines = wrapLines(edge.label, LABEL_MAX_WIDTH, maxLines, LABEL_SIZE, measureLines);
  const width = Math.max(1, Math.ceil(Math.max(...lines.map((line) => approxTextWidth(line, LABEL_SIZE)))));
  return { lines, width, height: Math.max(1, lines.length) * LABEL_LINE_HEIGHT + 4 };
}

/**
 * Cross-axis lane reserved above a state for the label of the transition that
 * ends there. `initial` and `final` are drawn without text, so their triggers
 * are read from a label lane above the disc.
 */
function labelLane(box: MeasuredStateBox): number {
  const pseudostate = Math.min(box.width, box.height) <= LIFECYCLE_GEOMETRY.finalOuterSize;
  return pseudostate ? LABEL_LINE_HEIGHT + 6 : 0;
}

/**
 * Deterministic lifecycle placement: ranks along the flow axis, cross-axis
 * centring per rank, one corridor lane per back edge on the high side, one arc
 * per self-transition on the low side. Every route docks on the border of a
 * state, never inside it.
 */
function placeStates(
  direction: FlowDirection,
  ranked: RankedStates,
  boxes: ReadonlyMap<EntityRef, MeasuredStateBox>,
  back: readonly LifecycleEdge[],
  selfLoops: readonly LifecycleEdge[],
  measureLines?: LineMeasurer,
): {
  readonly stateRects: Map<EntityRef, Rect>;
  readonly waypoints: Map<string, readonly Vec2[]>;
  readonly labels: StateTransitionLabel[];
  readonly width: number;
  readonly height: number;
} {
  const g = LIFECYCLE_GEOMETRY;
  const lr = direction === "left-to-right";
  const rankCount = ranked.ranks.length;
  const crossOf = (size: { readonly width: number; readonly height: number }): number => (lr ? size.height : size.width);
  const alongOf = (size: { readonly width: number; readonly height: number }): number => (lr ? size.width : size.height);
  const ranksOf = (edge: LifecycleEdge): readonly [number, number] => [
    ranked.rankOf.get(edge.from) ?? 0,
    ranked.rankOf.get(edge.to) ?? 0,
  ];

  const alongSize: number[] = Array.from({ length: rankCount }, () => 0);
  for (let rank = 0; rank < rankCount; rank += 1) {
    for (const key of ranked.ranks[rank]!) {
      if (ranked.dummies.has(key)) continue;
      alongSize[rank] = Math.max(alongSize[rank]!, alongOf(boxes.get(key as EntityRef)!));
    }
    if (alongSize[rank] === 0) alongSize[rank] = lr ? g.minWidth : g.minHeight;
  }

  // A gap holds the labels of every transition crossing it. An edge that spans
  // exactly one gap stacks its two-line label inside that gap; a longer edge
  // is read from the corridor lane instead.
  const rankGaps: number[] = Array.from({ length: Math.max(0, rankCount - 1) }, () => g.rankGap);
  const spanOne = back.filter((edge) => Math.abs(ranksOf(edge)[0] - ranksOf(edge)[1]) === 1);
  // Two labels can land in one gap (a forward transition and the retry that
  // comes back across the same rank pair), so size the gap for the sum of the
  // labels it has to stack, not for the tallest one.
  const gapLabelHeight = new Map<number, number>();
  // In TB a transition's label shares one band with the label of the
  // transitions it runs beside, so the band is as tall as the tallest of them.
  const skipBand = new Map<string, number>();
  for (const edge of [...ranked.forward, ...spanOne].sort((a, b) => byCodeUnit(a.id, b.id))) {
    const [from, to] = ranksOf(edge);
    const slot = Math.min(from, to);
    if (slot + 1 >= rankCount) continue;
    const measured = measureTransitionLabel(edge, 2, measureLines);
    if (measured.height === 0) continue;
    const stacked = (gapLabelHeight.get(slot) ?? 0) + (gapLabelHeight.has(slot) ? LABEL_STACK_GAP : 0);
    gapLabelHeight.set(slot, stacked + measured.height);
  }
  for (const [slot, labelsHeight] of gapLabelHeight) {
    rankGaps[slot] = Math.max(rankGaps[slot]!, Math.ceil(labelsHeight + 22));
  }
  // A gap labels its transitions on the flow axis in both directions, and a
  // transition that skips a rank is labelled on the lane that carries it. TB
  // reads both in one centred band, so the gap or lane is kept tall enough to
  // hold the tallest of them: two lines of text do not fit a bare `rankGap`.
  const gapBand: number[] = Array.from({ length: Math.max(0, rankCount - 1) }, () => 0);
  for (const edge of [...ranked.forward, ...spanOne]) {
    const [from, to] = ranksOf(edge);
    const measured = measureTransitionLabel(edge, 2, measureLines);
    if (measured.height === 0) continue;
    if (Math.abs(from - to) === 1) {
      const slot = Math.min(from, to);
      gapBand[slot] = Math.max(gapBand[slot]!, gapLabelHeight.get(slot) ?? measured.height);
    }
    if (!lr) skipBand.set(edge.id, Math.max(skipBand.get(edge.id) ?? 0, measured.height));
  }
  for (let slot = 0; slot < gapBand.length; slot += 1) {
    if (gapBand[slot] === 0) continue;
    // The band sits below the label the gap already stacks at its top.
    const stacked = ranked.ranks[slot]!.length === 1 && gapLabelHeight.has(slot) ? gapLabelHeight.get(slot)! : 0;
    rankGaps[slot] = Math.max(rankGaps[slot]!, Math.ceil(stacked + LABEL_STACK_GAP + gapBand[slot]! + 4));
  }

  const alongPos: number[] = [];
  let alongCursor = 0;
  for (let rank = 0; rank < rankCount; rank += 1) {
    alongPos.push(alongCursor);
    alongCursor += alongSize[rank]! + (rank + 1 < rankCount ? rankGaps[rank]! : 0);
  }
  const totalAlong = alongCursor;

  // A self-transition arcs on the low cross side of its own state, with its
  // label past the arc. That reach is reserved below the state: the next state
  // of the rank starts past it, so an arc never lands on a sibling.
  const loopsOf = new Map<string, LifecycleEdge[]>();
  for (const edge of [...selfLoops].sort((a, b) => byCodeUnit(a.id, b.id))) {
    loopsOf.set(edge.from, [...(loopsOf.get(edge.from) ?? []), edge]);
  }
  const loopLabels = (key: string): readonly MeasuredLabel[] =>
    (loopsOf.get(key) ?? []).map((edge) => measureTransitionLabel(edge, 1, measureLines));
  const loopArc = (key: string): number =>
    g.selfLoopGap + Math.max(0, (loopsOf.get(key)?.length ?? 0) - 1) * g.selfLoopStep;
  const loopReach = (key: string): number => {
    if (!loopsOf.has(key)) return 0;
    const labelled = loopLabels(key).filter((measured) => measured.lines.length > 0);
    const labelReach = lr
      ? labelled.reduce((total, measured) => total + measured.height + LABEL_STACK_GAP, 0)
      : Math.max(0, ...labelled.map((measured) => measured.width + LABEL_STACK_GAP));
    return loopArc(key) + 2 + labelReach;
  };
  const gapAfter = (key: string): number => Math.max(g.siblingGap, loopsOf.has(key) ? loopReach(key) + 8 : 0);
  const crossSize: number[] = [];
  /** Cross extent of a rank including the arcs of its last state. */
  const rankReach: number[] = [];
  let mainCrossExtent = 0;
  for (const rank of ranked.ranks) {
    let total = 0;
    rank.forEach((key, index) => {
      total += (ranked.dummies.has(key) ? 20 : crossOf(boxes.get(key as EntityRef)!)) + (index + 1 < rank.length ? gapAfter(key) : 0);
    });
    crossSize.push(total);
    rankReach.push(total + (rank.length === 0 ? 0 : loopReach(rank[rank.length - 1]!)));
    mainCrossExtent = Math.max(mainCrossExtent, total);
  }
  // The high side holds the corridor, one lane per back edge, then the label
  // lanes of the states whose trigger is read above them; the low side holds
  // the self-transition arcs of the last state of each rank.
  const topLane = g.selfLoopGap + back.length * g.selfLoopStep + Math.max(0, ...ranked.ranks.flat()
    .filter((key) => !ranked.dummies.has(key))
    .map((key) => labelLane(boxes.get(key as EntityRef)!)));
  // Ranks are centred on the cross axis, so a rank overshoots the stack by
  // the part of its reach that its own centring slack does not absorb.
  const overshoot = (rank: number): number => (mainCrossExtent - crossSize[rank]!) / 2 + rankReach[rank]! - mainCrossExtent;
  const bottomLane = Math.max(g.selfLoopGap + g.selfLoopStep, ...ranked.ranks.map((_, rank) => overshoot(rank) + 10));
  // A transition that skips a rank runs on a lane below every state it passes,
  // and its guard is read under that lane: the low side must reach the lowest
  // lane plus the labels stacked on it, or the canvas clips the route.
  let skipDepth = 0;
  for (const edge of ranked.forward) {
    const [from, to] = ranksOf(edge);
    if (to - from < 2) continue;
    let lowest = 0;
    for (let rank = from + 1; rank < to; rank += 1) lowest = Math.max(lowest, overshoot(rank));
    const labelHeight = measureTransitionLabel(edge, 2, measureLines).height;
    skipDepth = Math.max(skipDepth, lowest + g.skipLaneStep + labelHeight + LABEL_STACK_GAP);
  }
  const totalBottomLane = Math.max(bottomLane, skipDepth);

  // In TB the cross axis points right, so a transition that skips a rank runs
  // on a vertical lane: it reserves that lane as an entry of its own in a rank
  // it passes, wide enough for the lane and the band that carries its guard.
  const spine = ranked.ranks.map((rank) => [...rank] as (string | SpineEntry)[]);
  if (!lr) {
    for (const [edgeId, band] of [...skipBand].sort((a, b) => byCodeUnit(a[0], b[0]))) {
      // The lowest rank the transition passes holds its lane: the first rank
      // that reserved a dummy for it.
      const holder = spine
        .map((entries, index) => ({ entries, index }))
        .find(({ entries }) => entries.some((entry) => typeof entry === "string" && entry.startsWith(`~${edgeId}~`)));
      const index = holder?.entries.findIndex((entry) => typeof entry === "string" && entry.startsWith(`~${edgeId}~`)) ?? -1;
      if (holder === undefined || index < 0) continue;
      holder.entries[index] = { width: 20 + LABEL_STACK_GAP + band, height: 20, label: edgeId };
    }
  }

  const stateRects = new Map<EntityRef, Rect>();
  const labelSlots = new Map<string, { readonly along: number; readonly cross: number }>();
  for (let rank = 0; rank < rankCount; rank += 1) {
    let cursor = (mainCrossExtent - crossSize[rank]!) / 2 + topLane;
    for (const entry of spine[rank]!) {
      const size = typeof entry === "string"
        ? ranked.dummies.has(entry) ? { width: 20, height: 20 } : boxes.get(entry as EntityRef)!
        : entry;
      const key = typeof entry === "string" ? entry : entry.label;
      const alongOffset = (alongSize[rank]! - alongOf(size)) / 2;
      // A dummy reserves a rank slot so a skipping transition routes beside
      // the states of the ranks it passes; its rect is not a state box.
      stateRects.set(key as EntityRef, lr
        ? { x: alongPos[rank]! + alongOffset, y: cursor, width: size.width, height: size.height }
        : { x: cursor, y: alongPos[rank]! + alongOffset, width: size.width, height: size.height });
      labelSlots.set(key, { along: alongPos[rank]!, cross: cursor });
      cursor += crossOf(size) + (typeof entry === "string" ? gapAfter(entry) : g.siblingGap);
    }
  }

  const waypoints = new Map<string, readonly Vec2[]>();
  const labels: StateTransitionLabel[] = [];
  const linesOf = new Map<string, readonly string[]>();
  const measureInto = (edge: LifecycleEdge, maxLines: number): MeasuredLabel => {
    const measured = measureTransitionLabel(edge, maxLines, measureLines);
    if (measured.lines.length > 0) linesOf.set(edge.id, measured.lines);
    return measured;
  };

  // Every route is written on the (along, cross) axes and mapped once, so LR
  // and TB share one routing rule. A route only ever runs in three kinds of
  // free space: the gap between two ranks, the corridor above every state and
  // the lane below the states of the ranks it passes. It reaches a state on
  // its border, so no segment can enter a state box, whatever the rank holds.
  const pt = (along: number, cross: number): Vec2 => (lr ? { x: along, y: cross } : { x: cross, y: along });
  const a0 = (rect: Rect): number => (lr ? rect.x : rect.y);
  const a1 = (rect: Rect): number => (lr ? rect.x + rect.width : rect.y + rect.height);
  const c0 = (rect: Rect): number => (lr ? rect.y : rect.x);
  const c1 = (rect: Rect): number => (lr ? rect.y + rect.height : rect.x + rect.width);
  const aMid = (rect: Rect): number => (a0(rect) + a1(rect)) / 2;
  const cMid = (rect: Rect): number => (c0(rect) + c1(rect)) / 2;
  // The gap after `rank`; the first and last ranks get a virtual gap outside
  // the stack so a route can also leave on their outer side.
  let alongBefore = 0;
  let alongAfter = 0;
  const channel = (rank: number, fraction: number): number => {
    if (rank < 0) {
      alongBefore = g.rankGap;
      return -g.rankGap * (1 - fraction);
    }
    const start = alongPos[rank]! + alongSize[rank]!;
    if (rank + 1 >= rankCount) {
      alongAfter = g.rankGap;
      return start + g.rankGap * fraction;
    }
    return start + rankGaps[rank]! * fraction;
  };
  /** Cross position past every state, and its arcs, of the ranks strictly between two ranks. */
  const laneBelow = (from: number, to: number): number => {
    let lane = 0;
    for (let rank = from + 1; rank < to; rank += 1) {
      for (const key of ranked.ranks[rank]!) {
        const rect = stateRects.get(key as EntityRef);
        if (rect !== undefined) lane = Math.max(lane, c1(rect) + loopReach(key));
      }
    }
    return lane + g.skipLaneStep;
  };

  // Forward transitions dock on the borders of the two states they join.
  // A back edge across a single gap shares that gap with its forward twin, so
  // its label stacks there too rather than being lost with the corridor.
  const gapLabels: { readonly edge: LifecycleEdge; readonly rank: number }[] = [];
  for (const edge of [...ranked.forward, ...spanOne]) {
    const [from, to] = ranksOf(edge);
    if (Math.abs(from - to) === 1) gapLabels.push({ edge, rank: Math.min(from, to) });
  }
  for (const edge of ranked.forward) {
    const source = stateRects.get(edge.from);
    const target = stateRects.get(edge.to);
    if (source === undefined || target === undefined) continue;
    const [from, to] = ranksOf(edge);
    const exit = pt(a1(source), cMid(source));
    const dock = pt(a0(target), cMid(target));
    if (to - from > 1) {
      // A transition that skips a rank leaves through the gap after its
      // source, runs on a lane below every state of the ranks it passes, and
      // comes back up through the gap before its target. TB keeps the lane in
      // the band its own slot reserved, so the guard has room beside it.
      const slot = lr ? undefined : labelSlots.get(edge.id);
      const lane = Math.max(laneBelow(from, to), slot === undefined ? 0 : slot.cross + g.skipLaneStep);
      const leave = channel(from, 0.25);
      const enter = channel(to - 1, 0.75);
      waypoints.set(edge.id, [
        exit,
        pt(leave, cMid(source)),
        pt(leave, lane),
        pt(enter, lane),
        pt(enter, cMid(target)),
        dock,
      ]);
    } else if (Math.abs(cMid(source) - cMid(target)) < 0.01) {
      waypoints.set(edge.id, [exit, dock]);
    } else {
      // The two states share consecutive ranks, so the turn must happen in the
      // gap between those ranks. A midpoint of the two borders can fall inside
      // the target's rank when that rank holds a wider sibling: the elbow is
      // taken from the gap itself, whatever the two boxes are.
      const elbow = channel(from, to > from ? 0.5 : 0.25);
      waypoints.set(edge.id, [exit, pt(elbow, cMid(source)), pt(elbow, cMid(target)), dock]);
    }
  }

  // One gap label budget: labels entering the same rank stack from the top of
  // the gap, so two transitions onto one state never overlap. In TB the gap
  // also reads its transitions on the flow axis in one centred band, which the
  // gap reserves below the labels it already stacks at its top.
  const stacks = new Map<number, number>();
  const bandTops = new Map<number, number>();
  for (const { edge, rank } of [...gapLabels].sort((a, b) => a.rank - b.rank || byCodeUnit(a.edge.id, b.edge.id))) {
    const measured = measureInto(edge, 2);
    if (measured.lines.length === 0) continue;
    const top = stacks.get(rank) ?? 0;
    stacks.set(rank, top + measured.height + 4);
    if (lr) {
      const mid = alongPos[rank]! + alongSize[rank]! + rankGaps[rank]! / 2;
      labels.push({
        relation: edge.id,
        text: edge.label!,
        lines: measured.lines,
        box: { x: mid - measured.width / 2, y: top, width: measured.width, height: measured.height },
      });
      continue;
    }
    // TB: the labels of one gap take successive heights inside its band, so
    // they never share an ordinate, and they are centred on the cross axis so
    // no cross-axis widening is needed beyond the lane of a skipping route.
    const stacked = ranked.ranks[rank]!.length === 1 ? gapLabelHeight.get(rank) ?? 0 : 0;
    const bandTop = alongPos[rank]! + alongSize[rank]! + stacked + LABEL_STACK_GAP;
    const alongTop = bandTops.get(rank) ?? bandTop;
    bandTops.set(rank, alongTop + measured.height + LABEL_STACK_GAP);
    labels.push({
      relation: edge.id,
      text: edge.label!,
      lines: measured.lines,
      box: {
        x: (mainCrossExtent - measured.width) / 2,
        y: alongTop,
        width: measured.width,
        height: measured.height,
      },
    });
  }

  // A transition that skips a rank shares its guard with a long route: the LR
  // lane is labelled under it, the TB lane is labelled in the band the rank
  // reserved for it, on its own ordinate.
  for (const edge of ranked.forward) {
    const route = waypoints.get(edge.id);
    if (route === undefined) continue;
    if (Math.abs(ranksOf(edge)[0] - ranksOf(edge)[1]) < 2) continue;
    const measured = measureInto(edge, 2);
    if (measured.lines.length === 0) continue;
    const source = stateRects.get(edge.from);
    const target = stateRects.get(edge.to);
    if (source === undefined || target === undefined) continue;
    const slot = labelSlots.get(edge.id);
    if (lr) {
      const lane = route[2]!.y;
      const midAlong = (route[0]!.x + route[route.length - 1]!.x) / 2;
      labels.push({
        relation: edge.id,
        text: edge.label!,
        lines: measured.lines,
        box: { x: midAlong - measured.width / 2, y: lane + 2, width: measured.width, height: measured.height },
      });
      continue;
    }
    // TB: the lane runs down the cross axis, and the label sits on the lane's
    // right, inside the band reserved for it.
    const lane = route[2]!.x;
    if (slot === undefined) continue;
    labels.push({
      relation: edge.id,
      text: edge.label!,
      lines: measured.lines,
      box: {
        x: lane + 2,
        y: slot.along + (alongSize[ranksOf(edge)[1]]! - measured.height) / 2,
        width: measured.width,
        height: measured.height,
      },
    });
  }

  // Back edges run one corridor lane each, on the cross-axis high side, so a
  // retry always arcs above the forward path. A gap spanning one rank already
  // hosts their label; longer ones label their own lane.
  const backSorted = [...back].sort((a, b) => ranksOf(b)[1] - ranksOf(a)[1] || byCodeUnit(a.id, b.id));
  // The lanes climb outward from the first corridor lane: a TB label on the
  // high side starts past the outermost one and marches right.
  const corridorRight = Math.max(0, backSorted.length - 1) * g.selfLoopStep;
  // A state docks a corridor route on its high border when nothing of its rank
  // sits above it. Otherwise the route reaches it sideways through the gap
  // beside its rank, so it never passes over a sibling.
  const outermost = (key: string): boolean => ranked.ranks[ranked.rankOf.get(key) ?? 0]![0] === key;
  backSorted.forEach((edge, index) => {
    const source = stateRects.get(edge.from);
    const target = stateRects.get(edge.to);
    if (source === undefined || target === undefined) return;
    const [from, to] = ranksOf(edge);
    const lane = -(g.selfLoopGap + index * g.selfLoopStep);
    const backward = to <= from;
    const route: Vec2[] = [];
    if (outermost(edge.from)) {
      const along = a0(source) + (a1(source) - a0(source)) * 0.75;
      route.push(pt(along, c0(source)), pt(along, lane));
    } else {
      const leave = backward ? channel(from - 1, 0.75) : channel(from, 0.25);
      route.push(pt(backward ? a0(source) : a1(source), cMid(source)), pt(leave, cMid(source)), pt(leave, lane));
    }
    if (outermost(edge.to)) {
      const along = a0(target) + (a1(target) - a0(target)) * 0.75;
      route.push(pt(along, lane), pt(along, c0(target)));
    } else {
      const enter = backward ? channel(to, 0.25) : channel(to - 1, 0.75);
      route.push(pt(enter, lane), pt(enter, cMid(target)), pt(backward ? a1(target) : a0(target), cMid(target)));
    }
    waypoints.set(edge.id, route);
    if (Math.abs(from - to) === 1) return;
    const measured = measureInto(edge, 1);
    if (measured.lines.length === 0) return;
    const midAlong = (a1(source) + a0(target)) / 2;
    labels.push({
      relation: edge.id,
      text: edge.label!,
      lines: measured.lines,
      box: lr
        ? { x: midAlong - measured.width / 2, y: lane - measured.height - 2, width: measured.width, height: measured.height }
        // A TB corridor label sits right of its lane, clear of the corridor
        // itself and of every lane stacked outside it, so the retries that
        // share the high side never print over each other.
        : { x: corridorRight + 2, y: midAlong - measured.height / 2, width: measured.width, height: measured.height },
    });
  });

  // A self-transition loops on the low cross side of its own state, inside the
  // reach its rank reserved for it. A loop leaves and re-enters on the same
  // border, inset from both corners, and its label sits past the last arc.
  for (const [key, loops] of loopsOf) {
    const rect = stateRects.get(key as EntityRef);
    if (rect === undefined) continue;
    const span = a1(rect) - a0(rect);
    const measuredLabels = loops.map((edge) => measureInto(edge, 1));
    const stackHeight = measuredLabels.reduce((total, measured) => total + (measured.lines.length === 0 ? 0 : measured.height + LABEL_STACK_GAP), 0);
    let stacked = 0;
    loops.forEach((edge, index) => {
      const out = c1(rect) + g.selfLoopGap + index * g.selfLoopStep;
      const leave = a0(rect) + span * 0.75;
      const enter = a0(rect) + span * 0.25;
      waypoints.set(edge.id, [pt(leave, c1(rect)), pt(leave, out), pt(enter, out), pt(enter, c1(rect))]);
      const measured = measuredLabels[index]!;
      if (measured.lines.length === 0) return;
      const past = c1(rect) + loopArc(key) + 2;
      labels.push({
        relation: edge.id,
        text: edge.label!,
        lines: measured.lines,
        box: lr
          ? { x: aMid(rect) - measured.width / 2, y: past + stacked, width: measured.width, height: measured.height }
          : { x: past, y: aMid(rect) - (stackHeight - LABEL_STACK_GAP) / 2 + stacked, width: measured.width, height: measured.height },
      });
      stacked += measured.height + LABEL_STACK_GAP;
    });
  }

  // The cross-axis span carries the state stack plus its corridor and arc lanes;
  // the along-axis span only ever carries states and their gaps.
  // A lane or a label can sit past the nominal low side (a TB guard is as wide
  // as its text), so the span also covers everything actually placed.
  let placedCross = 0;
  for (const route of waypoints.values()) for (const point of route) placedCross = Math.max(placedCross, lr ? point.y : point.x);
  for (const { box } of labels) placedCross = Math.max(placedCross, lr ? box.y + box.height : box.x + box.width);
  const crossSpan = Math.max(mainCrossExtent + topLane + totalBottomLane, placedCross + LABEL_STACK_GAP);
  return {
    stateRects,
    waypoints,
    labels,
    width: lr ? totalAlong + alongBefore + alongAfter : crossSpan,
    height: lr ? crossSpan : totalAlong + alongBefore + alongAfter,
  };
}

/**
 * One composite's descendants laid out as a machine of their own, in frame
 * coordinates: `width` and `height` are the space the frame must offer, and
 * `view`/`labelBoxes` are translated by the frame's content origin.
 */
interface NestedComposite {
  readonly width: number;
  readonly height: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly z: number;
  readonly view: ViewDocument;
  readonly labelBoxes: Readonly<Record<string, Rect>>;
}

/**
 * Lay a composite's subtree out inside its own frame, so its `substate`
 * children are drawn in it instead of ranking beside it. The subtree is the
 * document an editor authored under that parent: its states, the transitions
 * between them and the `substate` links that nest them further, so a composite
 * inside a composite recurses through `layoutLifecycle`.
 */
function layOutComposite(
  document: SemanticDocument,
  parent: EntityRef,
  childrenOf: ReadonlyMap<EntityRef, readonly EntityRef[]>,
  options: LayoutOptions,
): NestedComposite | undefined {
  const descendants = new Set<EntityRef>();
  const collect = (owner: EntityRef): void => {
    for (const child of childrenOf.get(owner) ?? []) {
      if (descendants.has(child)) continue;
      descendants.add(child);
      collect(child);
    }
  };
  collect(parent);
  if (descendants.size === 0) return undefined;

  const owned = (ref: EntityRef): boolean => descendants.has(ref);
  const entities = Object.fromEntries(
    Object.entries(document.entities).filter(([, entity]) => owned(entity.id)),
  );
  const relations = Object.fromEntries(
    Object.entries(document.relations).filter(([, relation]) => {
      if (relation.type === "substate") {
        const parentRef = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target as EntityRef | undefined;
        const childRef = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target as EntityRef | undefined;
        return parentRef !== undefined && childRef !== undefined && owned(parentRef) && owned(childRef);
      }
      if (relation.type !== "transition") return false;
      const from = relation.endpoints.find((endpoint) => endpoint.role === "source")?.target as EntityRef | undefined;
      const to = relation.endpoints.find((endpoint) => endpoint.role === "target")?.target as EntityRef | undefined;
      return from !== undefined && to !== undefined && owned(from) && owned(to);
    }),
  );
  const inner: SemanticDocument = { ...document, entities, relations };
  // The nested machine is read on its own terms: it may stack, but it stays
  // inside the frame, so it is given the frame's own width budget.
  const result = layoutLifecycle(inner, {
    ...options,
    viewId: viewRef(`state.${parent.slice(parent.indexOf(":") + 1)}`),
    targetWidth: LIFECYCLE_GEOMETRY.maxWidth * 3,
  });
  if (result.status !== "laid-out") return undefined;
  let minX = 0;
  let minY = 0;
  let maxX = result.fit.width;
  let maxY = result.fit.height;
  let minZ = 0;
  for (const occurrence of Object.values(result.view.entityOccurrences)) {
    minX = Math.min(minX, occurrence.geometry.x);
    minY = Math.min(minY, occurrence.geometry.y);
    maxX = Math.max(maxX, occurrence.geometry.x + occurrence.geometry.width);
    maxY = Math.max(maxY, occurrence.geometry.y + occurrence.geometry.height);
    minZ = Math.min(minZ, occurrence.z ?? 0);
  }
  for (const occurrence of Object.values(result.view.relationOccurrences)) {
    for (const point of occurrence.waypoints ?? []) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  for (const box of Object.values(result.labelBoxes ?? {})) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return {
    width: maxX - minX,
    height: maxY - minY,
    offsetX: -minX,
    offsetY: -minY,
    z: minZ - 1,
    view: result.view,
    labelBoxes: result.labelBoxes ?? {},
  };
}

/**
 * Deterministic lifecycle layout for `state@1`: pseudostates and pill states
 * rank on one level from the `initial` state, guarded transitions forward,
 * retry and back transitions in a corridor, self-transitions as arcs. A
 * composite owns its `substate` children, which are laid out inside its frame.
 */
export function layoutLifecycle(
  document: SemanticDocument,
  options: LayoutOptions,
  source?: ViewDocument,
): LayoutResult {
  const diagnostics = validateDocument(document, {
    registry: options.registry,
    ...(options.bindings ? { bindings: options.bindings } : {}),
  });
  if (diagnostics.some((item) => item.severity === "error")) {
    return refusedLayout(
      [{ code: "document-invalid", path: "document", message: "Invalid state document" }],
      diagnostics,
    );
  }
  if (!Number.isFinite(options.targetWidth) || options.targetWidth <= 0) {
    return refusedLayout([
      {
        code: "target-width-invalid",
        path: "targetWidth",
        message: `the target width is a positive number of CSS px, got ${String(options.targetWidth)}`,
      },
    ]);
  }
  const profile = options.registry.get(STATE_PROFILE_ID);
  if (profile === undefined) {
    return refusedLayout([
      { code: "entity-profile-unsupported", path: "profileRefs", message: `${STATE_PROFILE_ID} profile not registered` },
    ]);
  }

  const resolvedNotation = resolveNotation(stateNotation, profile, document);
  const entities = Object.values(document.entities).sort((a, b) => byCodeUnit(a.id, b.id));
  const states = entities.filter((entity) => entity.type === "state");

  const initialIds = new Set<string>();
  const boxes = new Map<EntityRef, MeasuredStateBox>();
  for (const state of states) {
    const variant = resolvedNotation.entities[state.id]?.variant;
    if (variant === "start") initialIds.add(state.id);
    const name = attrText(state, "name") ?? state.id;
    boxes.set(state.id, measureStateBox(name, variant, attrText(state, "description"), options.measureLines));
  }

  const edges: LifecycleEdge[] = [];
  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (relation.type !== "transition") continue;
    const from = relation.endpoints.find((endpoint) => endpoint.role === "source")?.target as EntityRef | undefined;
    const to = relation.endpoints.find((endpoint) => endpoint.role === "target")?.target as EntityRef | undefined;
    if (from === undefined || to === undefined) continue;
    const kind = attrEnum(relation, "kind");
    const label = transitionLabelOf(relation);
    edges.push({
      id: relation.id,
      relation,
      from,
      to,
      retry: kind === "retry" || resolvedNotation.relations[relation.id]?.provisional === true,
      emphasis: attrEnum(relation, "emphasis") === "emphasis" ? "emphasis" : "default",
      ...(label === undefined ? {} : { label }),
    });
  }

  // A composite owns its `substate` children. They are laid out once, as a
  // nested machine of their own, and the frame is sized to hold them: without
  // this the children rank beside their parent and float outside an empty box.
  const childrenOf = new Map<EntityRef, EntityRef[]>();
  const parentOf = new Map<EntityRef, EntityRef>();
  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (relation.type !== "substate") continue;
    const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target as EntityRef | undefined;
    const child = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target as EntityRef | undefined;
    if (parent === undefined || child === undefined) continue;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child]);
    parentOf.set(child, parent);
  }
  const nested = new Map<EntityRef, NestedComposite>();
  for (const parent of [...childrenOf.keys()].sort(byCodeUnit)) {
    const laid = layOutComposite(document, parent, childrenOf, options);
    if (laid === undefined) continue;
    nested.set(parent, laid);
    // The frame holds the nested machine below its header band.
    const measured = boxes.get(parent);
    if (measured === undefined) continue;
    boxes.set(parent, {
      ...measured,
      width: Math.max(measured.width, Math.ceil(laid.width + LIFECYCLE_GEOMETRY.paddingX * 2)),
      height: Math.max(
        measured.height,
        Math.ceil(laid.height + LIFECYCLE_GEOMETRY.paddingY * 2 + LIFECYCLE_GEOMETRY.compositeHeader),
      ),
    });
  }

  // Only the states no composite owns take a rank of their own.
  const topStates = states.filter((state) => !parentOf.has(state.id));
  const topIds = topStates.map((state) => state.id);
  const topEdges = edges.filter((edge) => !parentOf.has(edge.from) && !parentOf.has(edge.to));

  const cycles = breakLifecycleCycles(topIds, topEdges, initialIds);
  const ranked = rankStates(topIds, cycles.forward);
  const direction: FlowDirection = "left-to-right";
  const placedLr = placeStates(direction, ranked, boxes, cycles.back, cycles.selfLoops, options.measureLines);
  // Rule P-R1: keep LR while the machine fits the target, otherwise stack TB.
  const chosenDirection: FlowDirection = placedLr.width <= options.targetWidth ? "left-to-right" : "top-to-bottom";
  const placed = chosenDirection === "left-to-right"
    ? placedLr
    : placeStates(chosenDirection, ranked, boxes, cycles.back, cycles.selfLoops, options.measureLines);

  const entityOccurrences: Record<string, EntityOccurrence> = {};
  const occurrenceOf = new Map<EntityRef, OccurrenceRef>();
  const occurrenceFor = (entityId: EntityRef, kind: "e" | "r"): OccurrenceRef => {
    const local = entityId.slice(entityId.indexOf(":") + 1);
    const authored = Object.values(source?.entityOccurrences ?? {}).find((entry) => entry.entity === entityId);
    return (kind === "e" ? authored?.id : undefined) ?? occurrenceRef(`${kind}.${local}`);
  };
  for (const state of topStates) {
    const occurrence = occurrenceFor(state.id, "e");
    occurrenceOf.set(state.id, occurrence);
    const frameZ = nested.get(state.id)?.z;
    entityOccurrences[occurrence] = {
      id: occurrence,
      entity: state.id,
      geometry: placed.stateRects.get(state.id) ?? { x: 0, y: 0, width: LIFECYCLE_GEOMETRY.minWidth, height: LIFECYCLE_GEOMETRY.minHeight },
      ...(frameZ === undefined ? {} : { z: frameZ }),
    };
  }

  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const edge of topEdges) {
    const occurrence = occurrenceRef(`r.${edge.id.slice(edge.id.indexOf(":") + 1)}`);
    const from = occurrenceOf.get(edge.from);
    const to = occurrenceOf.get(edge.to);
    if (from === undefined || to === undefined) continue;
    const waypoints = placed.waypoints.get(edge.id) ?? [];
    relationOccurrences[occurrence] = {
      id: occurrence,
      relation: edge.relation.id,
      endpoints: [
        { role: "source", occurrence: from },
        { role: "target", occurrence: to },
      ],
      waypoints,
      strokeStyle: edge.retry ? "dashed" : "solid",
      arrowhead: "arrow",
      ...(edge.emphasis === "emphasis" ? { emphasis: "emphasis" } : {}),
    };
  }

  const view = {
    ...createView({
      viewId: options.viewId ?? source?.viewId ?? viewRef("state"),
      semanticDocumentId: document.documentId,
      revision: document.revision,
    }),
    entityOccurrences,
    relationOccurrences,
  };

  const labelBoxes: Record<string, Rect> = {};
  for (const label of placed.labels) labelBoxes[`occurrence:r.${label.relation.slice(label.relation.indexOf(":") + 1)}`] = label.box;

  // A composite's children were laid out in frame coordinates: their boxes,
  // routes and labels move to the frame's content origin, below its header
  // band and inside its padding, so the machine is drawn where it belongs.
  for (const [parent, laid] of nested) {
    const frame = placed.stateRects.get(parent);
    if (frame === undefined) continue;
    const originX = frame.x + LIFECYCLE_GEOMETRY.paddingX + laid.offsetX;
    const originY = frame.y + LIFECYCLE_GEOMETRY.compositeHeader + LIFECYCLE_GEOMETRY.paddingY + laid.offsetY;
    const shift = (point: Vec2): Vec2 => ({ x: point.x + originX, y: point.y + originY });
    const shiftBox = (box: Rect): Rect => ({ x: box.x + originX, y: box.y + originY, width: box.width, height: box.height });
    for (const occurrence of Object.values(laid.view.entityOccurrences)) {
      entityOccurrences[occurrence.id] = { ...occurrence, geometry: shiftBox(occurrence.geometry) };
    }
    for (const occurrence of Object.values(laid.view.relationOccurrences)) {
      relationOccurrences[occurrence.id] = {
        ...occurrence,
        ...(occurrence.waypoints === undefined ? {} : { waypoints: occurrence.waypoints.map(shift) }),
      };
    }
    for (const [key, box] of Object.entries(laid.labelBoxes)) labelBoxes[key] = shiftBox(box);
  }

  const width = Math.max(1, placed.width);
  const height = Math.max(1, placed.height);
  const zoom = Math.min(1, options.targetWidth / width);
  const warnings: LayoutWarning[] = [];

  return {
    status: "laid-out",
    view,
    labelBoxes,
    fit: {
      direction: chosenDirection,
      width,
      height,
      zoom,
      pans: width * zoom > options.targetWidth + 0.5,
      phone: options.targetWidth <= 390,
    },
    warnings,
    orientations: { root: chosenDirection === "left-to-right" ? "columns" : "rows" },
  };
}
