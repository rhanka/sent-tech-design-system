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
import type { Rect, Vec2 } from "../transform.js";
import {
  refusedLayout,
  type FlowDirection,
  type LayoutOptions,
  type LayoutResult,
  type LayoutWarning,
} from "./types.js";

/** Geometry of the three lifecycle primitives and the two state box bounds. */
export const LIFECYCLE_GEOMETRY = {
  /** Solid `initial` pseudostate disc: `16 px` diameter. */
  initialSize: 16,
  /** `final` bullseye: `20 px` outer disc, `14 px` inner ring. */
  finalOuterSize: 20,
  finalInnerSize: 14,
  /** `normal` / `composite` box bounds, tuned to stay inside a `72ch` column. */
  minWidth: 120,
  maxWidth: 200,
  minHeight: 44,
  maxHeight: 72,
  paddingX: 14,
  paddingY: 10,
  titleSize: 14,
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
  for (const edge of nonSelf) outgoing.get(edge.from)?.push(edge);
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
  /** The `(x, y)` midpoint of a rectangle, rounded to world units. */
  const centre = (rect: Rect): Vec2 => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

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

  const crossSize: number[] = [];
  let mainCrossExtent = 0;
  for (const rank of ranked.ranks) {
    let total = 0;
    rank.forEach((key, index) => {
      total += (ranked.dummies.has(key) ? 20 : crossOf(boxes.get(key as EntityRef)!)) + (index + 1 < rank.length ? g.siblingGap : 0);
    });
    crossSize.push(total);
    mainCrossExtent = Math.max(mainCrossExtent, total);
  }
  // The high side holds the corridor, one lane per back edge, then the label
  // lanes of the states whose trigger is read above them; the low side holds
  // the self-transition arcs, one lane each.
  const topLane = g.selfLoopGap + back.length * g.selfLoopStep + Math.max(0, ...ranked.ranks.flat()
    .filter((key) => !ranked.dummies.has(key))
    .map((key) => labelLane(boxes.get(key as EntityRef)!)));
  // The low side hosts the self-transition arcs; every label stacked there
  // needs its own band below the first arc, or two arcs collide.
  const selfLabelHeights = selfLoops
    .map((edge) => measureTransitionLabel(edge, 1, measureLines))
    .map((measured) => (measured.lines.length === 0 ? 0 : measured.height + LABEL_STACK_GAP));
  const bottomLane = g.selfLoopGap + Math.max(1, selfLoops.length) * g.selfLoopStep +
    selfLabelHeights.reduce((total, height) => total + height, 0);
  // A transition that skips a rank runs on a lane below every state it passes,
  // and its guard is read under that lane: the low side must reach the lowest
  // lane plus the labels stacked on it, or the canvas clips the route.
  let skipDepth = 0;
  for (const edge of ranked.forward) {
    const [from, to] = ranksOf(edge);
    if (to - from < 2) continue;
    let lowest = 0;
    for (let rank = from; rank <= to; rank += 1) {
      const bandHeight = ranked.ranks[rank]!.reduce((total, key) => {
        const size = ranked.dummies.has(key) ? { width: 20, height: 20 } : boxes.get(key as EntityRef)!;
        return total + crossOf(size);
      }, 0) + Math.max(0, ranked.ranks[rank]!.length - 1) * g.siblingGap;
      lowest = Math.max(lowest, (mainCrossExtent - bandHeight) / 2 + bandHeight);
    }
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
      cursor += crossOf(size) + g.siblingGap;
    }
  }

  const waypoints = new Map<string, readonly Vec2[]>();
  const labels: StateTransitionLabel[] = [];
  const addLabel = (edge: LifecycleEdge, box: Rect): void => {
    labels.push({ relation: edge.id, text: edge.label!, lines: box.width === 0 ? [] : linesOf.get(edge.id) ?? [], box });
  };
  const linesOf = new Map<string, readonly string[]>();
  const measureInto = (edge: LifecycleEdge, maxLines: number): MeasuredLabel => {
    const measured = measureTransitionLabel(edge, maxLines, measureLines);
    if (measured.lines.length > 0) linesOf.set(edge.id, measured.lines);
    return measured;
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
    const start = centre(source);
    const end = centre(target);
    // A transition that skips a rank leaves on the cross-axis low side, runs
    // along a lane under every state box it passes, and docks on the far side:
    // a straight chord would cut through the states between its ends.
    const crossings: number[] = [];
    for (let rank = ranksOf(edge)[0] + 1; rank < ranksOf(edge)[1]; rank += 1) crossings.push(rank);
    if (crossings.length > 0) {
      // The lane clears the lowest box of every rank the transition passes,
      // and stacks below the lane already used by a shorter skip.
      let lane = lr ? source.y + source.height : source.x + source.width;
      for (const rank of crossings) {
        for (const key of ranked.ranks[rank]!) {
          const rect = stateRects.get(key as EntityRef);
          if (rect === undefined) continue;
          lane = Math.max(lane, lr ? rect.y + rect.height : rect.x + rect.width);
        }
      }
      lane += g.skipLaneStep;
      // TB runs the lane down the band its own slot reserved, right of the
      // state boxes, so the guard it carries has room beside it.
      if (!lr) {
        const slot = labelSlots.get(edge.id);
        if (slot !== undefined) lane = slot.cross + g.skipLaneStep;
      }
      const exit = lr
        ? { x: source.x + source.width / 2, y: source.y + source.height }
        : { x: source.x + source.width, y: source.y + source.height / 2 };
      const dock = lr
        ? { x: target.x + target.width / 2, y: target.y + target.height }
        : { x: target.x, y: target.y + target.height / 2 };
      // One waypoint per passed rank keeps the route on its lane across the
      // whole detour, then drops back onto the target border.
      const detour: Vec2[] = crossings.flatMap((rank) => {
        const rects = ranked.ranks[rank]!
          .filter((key) => key.startsWith(`~${edge.id}~`))
          .sort(byCodeUnit)
          .map((key) => stateRects.get(key as EntityRef))
          .filter((rect): rect is Rect => rect !== undefined);
        return rects.map((rect) => (lr
          ? { x: rect.x + rect.width / 2, y: lane }
          : { x: lane, y: rect.y + rect.height / 2 }));
      });
      const laneExit = lr ? { x: exit.x, y: lane } : { x: lane, y: exit.y };
      const laneDock = lr ? { x: dock.x, y: lane } : { x: lane, y: dock.y };
      waypoints.set(edge.id, [exit, laneExit, ...detour, laneDock, dock]);
    } else if (lr) {
      const exit = { x: source.x + source.width, y: start.y };
      const dock = { x: target.x, y: end.y };
      waypoints.set(edge.id, Math.abs(exit.y - dock.y) < 0.01
        ? [exit, dock]
        : [exit, { x: (exit.x + dock.x) / 2, y: exit.y }, { x: (exit.x + dock.x) / 2, y: dock.y }, dock]);
    } else {
      const exit = { x: start.x, y: source.y + source.height };
      const dock = { x: end.x, y: target.y };
      waypoints.set(edge.id, Math.abs(exit.x - dock.x) < 0.01
        ? [exit, dock]
        : [exit, { x: exit.x, y: (exit.y + dock.y) / 2 }, { x: dock.x, y: (exit.y + dock.y) / 2 }, dock]);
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
      const lane = route[1]!.y;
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
    const lane = route[1]!.x;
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
  backSorted.forEach((edge, index) => {
    const source = stateRects.get(edge.from);
    const target = stateRects.get(edge.to);
    if (source === undefined || target === undefined) return;
    const [from, to] = ranksOf(edge);
    const lane = -(g.selfLoopGap + index * g.selfLoopStep);
    if (lr) {
      const start = { x: source.x + source.width * 0.75, y: source.y };
      const dock = { x: target.x + target.width * 0.75, y: target.y };
      waypoints.set(edge.id, [
        { x: start.x, y: start.y },
        { x: start.x, y: lane },
        { x: dock.x, y: lane },
        { x: dock.x, y: dock.y },
      ]);
    } else {
      const start = { x: source.x, y: source.y + source.height * 0.75 };
      const dock = { x: target.x, y: target.y + target.height * 0.75 };
      waypoints.set(edge.id, [
        start,
        { x: lane, y: start.y },
        { x: lane, y: dock.y },
        dock,
      ]);
    }
    if (Math.abs(from - to) === 1) return;
    const measured = measureInto(edge, 1);
    if (measured.lines.length === 0) return;
    const midAlong = ((lr ? source.x + source.width : source.y + source.height) + (lr ? target.x : target.y)) / 2;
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

  // A self-transition loops on the empty low cross side of its own state.
  const selfSorted = [...selfLoops].sort((a, b) => byCodeUnit(a.id, b.id));
  selfSorted.forEach((edge, index) => {
    const rect = stateRects.get(edge.from);
    if (rect === undefined) return;
    const out = g.selfLoopGap + index * g.selfLoopStep;
    if (lr) {
      // A loop leaves and re-enters on the same border, inset from both corners
      // so no route segment ever runs along the box itself.
      const start = { x: rect.x + rect.width * 0.75, y: rect.y + rect.height };
      const dock = { x: rect.x + rect.width * 0.25, y: rect.y + rect.height };
      waypoints.set(edge.id, [start, { x: start.x, y: rect.y + rect.height + out }, { x: dock.x, y: rect.y + rect.height + out }, dock]);
    } else {
      const start = { x: rect.x + rect.width, y: rect.y + rect.height * 0.75 };
      const dock = { x: rect.x + rect.width, y: rect.y + rect.height * 0.25 };
      waypoints.set(edge.id, [start, { x: rect.x + rect.width + out, y: start.y }, { x: rect.x + rect.width + out, y: dock.y }, dock]);
    }
    const measured = measureInto(edge, 1);
    if (measured.lines.length === 0) return;
    labels.push({
      relation: edge.id,
      text: edge.label!,
      lines: measured.lines,
      box: lr
        ? { x: rect.x + rect.width / 2 - measured.width / 2, y: rect.y + rect.height + out + 2, width: measured.width, height: measured.height }
        : { x: rect.x + rect.width + out + 2, y: rect.y + rect.height / 2 - measured.height / 2, width: measured.width, height: measured.height },
    });
  });

  // The cross-axis span carries the state stack plus its corridor and arc lanes;
  // the along-axis span only ever carries states and their gaps.
  const crossSpan = mainCrossExtent + topLane + totalBottomLane;
  return {
    stateRects,
    waypoints,
    labels,
    width: lr ? totalAlong : crossSpan,
    height: lr ? crossSpan : totalAlong,
  };
}

/**
 * Deterministic lifecycle layout for `state@1`: pseudostates and pill states
 * rank on one level from the `initial` state, guarded transitions forward,
 * retry and back transitions in a corridor, self-transitions as arcs.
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

  const cycles = breakLifecycleCycles(states.map((state) => state.id), edges, initialIds);
  const ranked = rankStates(states.map((state) => state.id), cycles.forward);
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
  for (const state of states) {
    const occurrence = occurrenceFor(state.id, "e");
    occurrenceOf.set(state.id, occurrence);
    entityOccurrences[occurrence] = {
      id: occurrence,
      entity: state.id,
      geometry: placed.stateRects.get(state.id) ?? { x: 0, y: 0, width: LIFECYCLE_GEOMETRY.minWidth, height: LIFECYCLE_GEOMETRY.minHeight },
    };
  }

  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const edge of edges) {
    const occurrence = occurrenceRef(`r.${edge.id.slice(edge.id.indexOf(":") + 1)}`);
    const from = occurrenceOf.get(edge.from)!;
    const to = occurrenceOf.get(edge.to)!;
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
