import {
  createView,
  DATAFLOW_PROFILE_ID,
  entityRef,
  notationForProfile,
  occurrenceRef,
  parseProcessFlowExtension,
  PROCESS_PROFILE_ID,
  resolveNotation,
  validateDocument,
  viewRef,
  type Entity,
  type EntityOccurrence,
  type EntityRef,
  type OccurrenceRef,
  type Relation,
  type RelationOccurrence,
  type ResolvedNotationEntity,
  type ResolvedNotationRelation,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";
import type { Rect, Vec2 } from "../transform.js";
import { scaleEdgeLabelMeasurer, type LineMeasurer } from "./measure.js";
import { layoutWrappedProcess } from "./processWrap.js";
import { refusedLayout, type FlowDirection, type LayoutOptions, type LayoutResult, type LayoutWarning } from "./types.js";

export const PROCESS_LAYOUT_SPACING = {
  rankGap: 48,
  siblingGap: 24,
  lanePadding: 16,
  laneHeaderSize: 36,
  corridorGap: 24,
  parallelOffset: 10,
} as const;

/** Narrowest target width at which an over-wide process flow wraps onto rows instead of switching to TB. */
const PROCESS_WRAP_MIN_WIDTH = 900;

/**
 * Free width a phone column keeps beside the boxes for a route lane and its
 * 12 px label. A TB band whose boxes leave less than this to the column edge has
 * no room to route between them, so a wrapping flow wraps instead of sitting
 * two-up. It only decides the opt-in wrapped path: the generic narrow path
 * keeps a band that fits its target, because one reading column merges the
 * branches into a single chain.
 */
const NARROW_LABEL_RESERVE = 48;

export const PROCESS_BOX_BOUNDS = {
  minWidth: 140,
  maxWidth: 220,
  minHeight: 52,
  maxHeight: 84,
  paddingX: 16,
  paddingY: 10,
  titleSize: 14,
  titleLineHeight: 18,
  subtitleSize: 12,
  subtitleLineHeight: 16,
  badgeSize: 20,
  badgeGap: 8,
  cornerRadius: 10,
} as const;

/**
 * `process@1` step cards are 16:9, never the component card ratio (`460 × 200`,
 * the anatomy every component card keeps): a workflow step is its own anatomy.
 * Widths snap to a multiple of `widthStep` so the exact ratio stays on whole
 * pixels — `144 × 81` or `160 × 90` — and the corner number and the centred
 * block never need a fractional viewBox. The card stays close to a phone
 * column: two of them (344 px) fit a 390 px phone column beside their routes,
 * and the narrowest pair (144 + 24 + 144 = 312 px) fits a 320 px one, so a
 * narrow two-branch flow keeps its branches side by side at either width; see
 * `NARROW_LABEL_RESERVE` for the opt-in wrapped path that spends the gutter
 * instead.
 */
export const PROCESS_CARD_BOUNDS = {
  minWidth: 144,
  maxWidth: 160,
  widthStep: 16,
  aspectWidth: 16,
  aspectHeight: 9,
} as const;

/** Height of a 16:9 process card for a given width. */
export function processCardHeight(width: number): number {
  return Math.round((width * PROCESS_CARD_BOUNDS.aspectHeight) / PROCESS_CARD_BOUNDS.aspectWidth);
}

/** Nearest 16:9 process card width at or above `idealWidth`, inside the card bounds. */
export function processCardWidth(idealWidth: number): number {
  const b = PROCESS_CARD_BOUNDS;
  const stepped = Math.ceil(idealWidth / b.widthStep) * b.widthStep;
  return Math.max(b.minWidth, Math.min(b.maxWidth, stepped));
}

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

function attrText(entityOrRel: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = entityOrRel.attributes[key];
  return attr !== undefined && attr.kind === "text" && attr.value !== "" ? attr.value : undefined;
}

function attrEnum(entityOrRel: { readonly attributes: Entity["attributes"] }, key: string): string | undefined {
  const attr = entityOrRel.attributes[key];
  return attr !== undefined && attr.kind === "enum" ? attr.value : undefined;
}

function attrQuantity(entityOrRel: { readonly attributes: Entity["attributes"] }, key: string): number | undefined {
  const attr = entityOrRel.attributes[key];
  return attr !== undefined && attr.kind === "quantity" ? attr.value : undefined;
}

export interface MeasuredProcessStepBox {
  readonly width: number;
  readonly height: number;
  readonly titleLines: readonly string[];
  readonly subtitleLines: readonly string[];
}

function approxTextWidth(value: string, fontSize: number): number {
  return Array.from(value).length * fontSize * 0.56;
}

function wrapLines(
  textValue: string,
  maxWidth: number,
  maxLines: number,
  fontSize: number,
  measureLines?: LineMeasurer,
): readonly string[] {
  const measureWidth = (candidate: string): number => {
    const fallbackW = approxTextWidth(candidate, fontSize);
    if (measureLines === undefined) return fallbackW;
    const baseSize = fontSize >= 14 ? 32 : 24;
    const measured = measureLines({
      text: candidate,
      role: fontSize >= 14 ? "title" : "subtitle",
      availableWidth: Number.MAX_SAFE_INTEGER,
      allocatedLines: 1,
      folded: false,
    });
    return Math.max(fallbackW, measured.width * (fontSize / baseSize));
  };
  const ellipsizeToFit = (value: string, forceEllipsis = false): string => {
    if (!forceEllipsis && measureWidth(value) <= maxWidth) return value;
    const chars = Array.from(value);
    while (chars.length > 1 && measureWidth(`${chars.join("")}…`) > maxWidth) {
      chars.pop();
    }
    return `${chars.join("").trimEnd()}…`;
  };
  /**
   * Every emitted line has to fit the text column, the first one included: a
   * single word wider than the box (`CUSTOMER_MANAGEMENT` in a 160 px card) used
   * to be pushed whole, painting 192 px inside a 128 px column.
   */
  const emitLine = (value: string): string => (measureWidth(value) > maxWidth ? ellipsizeToFit(value, true) : value);
  const words = textValue.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  let truncated = false;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current === "" ? word : `${current} ${word}`;
    if (current !== "" && measureWidth(candidate) > maxWidth) {
      if (lines.length + 1 < maxLines) {
        lines.push(emitLine(current));
        current = word;
      } else {
        lines.push(ellipsizeToFit(current, true));
        current = "";
        truncated = true;
        break;
      }
    } else {
      current = candidate;
    }
  }
  if (!truncated && current !== "") {
    lines.push(emitLine(current));
  }
  return lines.slice(0, maxLines);
}

function measureProcessTextLines(
  title: string,
  subtitle: string | undefined,
  innerWidth: number,
  measureLines?: LineMeasurer,
  subtitleLines = 1,
): Pick<MeasuredProcessStepBox, "titleLines" | "subtitleLines"> {
  const b = PROCESS_BOX_BOUNDS;
  return {
    titleLines: wrapLines(title, innerWidth, 2, b.titleSize, measureLines),
    subtitleLines: subtitle ? wrapLines(subtitle, innerWidth, subtitleLines, b.subtitleSize, measureLines) : [],
  };
}

/**
 * Measure a compact process-box footprint within `[140, 220] x [52, 84]` px.
 *
 * `numbered` is accepted for source compatibility and no longer changes the
 * box: the step number is painted in the box corner and never reserves title
 * width, so the content block stays centred on the whole box. A `process@1`
 * step card is measured by `measureProcessCardBox`.
 */
export function measureProcessStepBox(
  title: string,
  subtitle: string | undefined,
  _numbered: boolean,
  measureLines?: LineMeasurer,
): MeasuredProcessStepBox {
  const b = PROCESS_BOX_BOUNDS;
  const titleW = approxTextWidth(title, b.titleSize);
  const subW = subtitle ? approxTextWidth(subtitle, b.subtitleSize) : 0;
  const width = Math.max(b.minWidth, Math.min(b.maxWidth, Math.ceil(Math.max(titleW, subW) + b.paddingX * 2)));
  const innerWidth = Math.max(40, width - b.paddingX * 2);
  const lines = measureProcessTextLines(title, subtitle, innerWidth, measureLines);
  const textHeight =
    Math.max(1, lines.titleLines.length) * b.titleLineHeight +
    (lines.subtitleLines.length > 0 ? 2 + lines.subtitleLines.length * b.subtitleLineHeight : 0);
  const height = Math.max(b.minHeight, Math.min(b.maxHeight, Math.ceil(textHeight + b.paddingY * 2)));
  return { width, height, ...lines };
}

/**
 * Measure a `process@1` step card: the width snaps to `PROCESS_CARD_BOUNDS` and
 * the height is the exact 16:9 ratio, so a host rect can never stretch a step
 * out of the ratio.
 *
 * The corner number is painted in the card corner and never reserves title
 * width: the content block is centred in the whole card.
 *
 * `idealWidth` is the width the caller wants the card in (a host rect, a
 * pinned view geometry). The lines wrap against the width the card actually
 * gets, never the natural one: a card snapped narrower than its title measured
 * would otherwise paint a line past its own text column.
 */
export function measureProcessCardBox(
  title: string,
  subtitle: string | undefined,
  measureLines?: LineMeasurer,
  idealWidth?: number,
): MeasuredProcessStepBox {
  const b = PROCESS_BOX_BOUNDS;
  const titleW = approxTextWidth(title, b.titleSize);
  const subW = subtitle ? approxTextWidth(subtitle, b.subtitleSize) : 0;
  const width = processCardWidth(idealWidth ?? Math.max(titleW, subW) + b.paddingX * 2);
  const innerWidth = Math.max(40, width - b.paddingX * 2);
  // Two title lines and two subtitle lines fit even the 144 × 81 card.
  return { width, height: processCardHeight(width), ...measureProcessTextLines(title, subtitle, innerWidth, measureLines, 2) };
}

interface ProcessEdge {
  readonly id: string;
  readonly relation: Relation;
  readonly from: EntityRef;
  readonly to: EntityRef;
  readonly provisional: boolean;
  readonly emphasis: "default" | "emphasis";
  readonly label?: string;
}

interface CycleBreakResult {
  readonly forwardEdges: readonly ProcessEdge[];
  readonly backEdges: readonly ProcessEdge[];
  readonly selfLoops: readonly ProcessEdge[];
  readonly reversedIds: ReadonlySet<string>;
}

function reachesInDag(adj: ReadonlyMap<string, string[]>, from: string, to: string): boolean {
  if (from === to) return true;
  const seen = new Set<string>([from]);
  const stack = [from];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const next of adj.get(current) ?? []) {
      if (next === to) return true;
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

/**
 * Break cycles using two-pass DFS from start / zero-in-degree nodes in
 * deterministic forward order:
 * 1. DFS over non-provisional edges first so forward paths are never reversed
 *    to accommodate a provisional (`retry` / `exception`) edge.
 * 2. Check provisional edges against the resulting DAG: any edge whose target
 *    already reaches its source becomes a back-edge.
 */
function breakCyclesDfs(
  steps: readonly Entity[],
  edges: readonly ProcessEdge[],
  resolvedEntities: Readonly<Record<string, ResolvedNotationEntity>>,
): CycleBreakResult {
  const stepIds = steps.map((s) => s.id).sort(byCodeUnit);
  const selfLoops: ProcessEdge[] = [];
  const nonSelf: ProcessEdge[] = [];
  for (const edge of edges) {
    if (edge.from === edge.to) selfLoops.push(edge);
    else nonSelf.push(edge);
  }

  const normalInDegree = new Map<string, number>(stepIds.map((id) => [id, 0]));
  const totalInDegree = new Map<string, number>(stepIds.map((id) => [id, 0]));
  const normalOutgoing = new Map<string, ProcessEdge[]>(stepIds.map((id) => [id, []]));
  const provisionalEdges: ProcessEdge[] = [];
  for (const edge of nonSelf) {
    totalInDegree.set(edge.to, (totalInDegree.get(edge.to) ?? 0) + 1);
    if (edge.provisional) {
      provisionalEdges.push(edge);
    } else {
      normalInDegree.set(edge.to, (normalInDegree.get(edge.to) ?? 0) + 1);
      normalOutgoing.get(edge.from)?.push(edge);
    }
  }
  for (const list of normalOutgoing.values()) {
    list.sort((a, b) => byCodeUnit(a.to, b.to) || byCodeUnit(a.id, b.id));
  }

  const startPriority = (id: string): number => {
    const variant = resolvedEntities[id]?.variant;
    if (variant === "start") return 0;
    if ((totalInDegree.get(id) ?? 0) === 0) return 1;
    if ((normalInDegree.get(id) ?? 0) === 0) return 2;
    return 3;
  };
  const roots = [...stepIds].sort(
    (a, b) => startPriority(a) - startPriority(b) || (normalInDegree.get(a) ?? 0) - (normalInDegree.get(b) ?? 0) || byCodeUnit(a, b),
  );

  const color = new Map<string, 0 | 1 | 2>(stepIds.map((id) => [id, 0]));
  const reversedIds = new Set<string>();
  const dagAdj = new Map<string, string[]>(stepIds.map((id) => [id, []]));

  const visit = (nodeId: string): void => {
    color.set(nodeId, 1);
    for (const edge of normalOutgoing.get(nodeId) ?? []) {
      const targetColor = color.get(edge.to) ?? 0;
      if (targetColor === 1) {
        reversedIds.add(edge.id);
      } else {
        dagAdj.get(edge.from)?.push(edge.to);
        if (targetColor === 0) visit(edge.to);
      }
    }
    color.set(nodeId, 2);
  };
  for (const root of roots) {
    if (color.get(root) === 0) visit(root);
  }

  for (const edge of [...provisionalEdges].sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (reachesInDag(dagAdj, edge.to, edge.from)) {
      reversedIds.add(edge.id);
    } else {
      dagAdj.get(edge.from)?.push(edge.to);
    }
  }

  const forwardEdges = nonSelf.filter((edge) => !reversedIds.has(edge.id));
  const backEdges = nonSelf.filter((edge) => reversedIds.has(edge.id));
  return { forwardEdges, backEdges, selfLoops, reversedIds };
}

interface RankedGraph {
  readonly rankOf: ReadonlyMap<string, number>;
  readonly ranks: readonly (readonly string[])[];
  readonly dummies: ReadonlySet<string>;
  readonly segments: readonly { readonly edgeId: string; readonly from: string; readonly to: string }[];
}

function rankAndOrderForwardGraph(
  stepIds: readonly string[],
  forwardEdges: readonly ProcessEdge[],
): RankedGraph {
  const sortedIds = [...stepIds].sort(byCodeUnit);
  const adj = new Map<string, string[]>(sortedIds.map((id) => [id, []]));
  const indegree = new Map<string, number>(sortedIds.map((id) => [id, 0]));
  for (const edge of forwardEdges) {
    adj.get(edge.from)?.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }
  const rankOf = new Map<string, number>(sortedIds.map((id) => [id, 0]));
  const ready = sortedIds.filter((id) => (indegree.get(id) ?? 0) === 0);
  while (ready.length > 0) {
    ready.sort(byCodeUnit);
    const current = ready.shift()!;
    for (const next of adj.get(current) ?? []) {
      rankOf.set(next, Math.max(rankOf.get(next) ?? 0, (rankOf.get(current) ?? 0) + 1));
      const rem = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, rem);
      if (rem === 0) ready.push(next);
    }
  }

  const rankCount = sortedIds.length === 0 ? 0 : Math.max(...rankOf.values()) + 1;
  const ranks: string[][] = Array.from({ length: rankCount }, () => []);
  for (const id of sortedIds) ranks[rankOf.get(id) ?? 0]!.push(id);

  const dummies = new Set<string>();
  const segments: { readonly edgeId: string; readonly from: string; readonly to: string }[] = [];
  for (const edge of forwardEdges) {
    const fromRank = rankOf.get(edge.from) ?? 0;
    const toRank = rankOf.get(edge.to) ?? 0;
    let prev: string = edge.from;
    for (let r = fromRank + 1; r < toRank; r += 1) {
      const dummyId = `~${edge.id}~${r}`;
      dummies.add(dummyId);
      rankOf.set(dummyId, r);
      ranks[r]!.push(dummyId);
      segments.push({ edgeId: edge.id, from: prev, to: dummyId });
      prev = dummyId;
    }
    segments.push({ edgeId: edge.id, from: prev, to: edge.to });
  }
  for (const rank of ranks) rank.sort(byCodeUnit);

  const down = new Map<string, string[]>();
  const up = new Map<string, string[]>();
  for (const seg of segments) {
    (down.get(seg.from) ?? down.set(seg.from, []).get(seg.from)!).push(seg.to);
    (up.get(seg.to) ?? up.set(seg.to, []).get(seg.to)!).push(seg.from);
  }

  const countCrossings = (order: readonly (readonly string[])[]): number => {
    const pos = new Map<string, number>();
    for (const rank of order) rank.forEach((key, idx) => pos.set(key, idx));
    let total = 0;
    for (let r = 0; r + 1 < order.length; r += 1) {
      const pairs = segments
        .filter((seg) => rankOf.get(seg.from) === r)
        .map((seg) => [pos.get(seg.from) ?? 0, pos.get(seg.to) ?? 0] as const);
      for (let i = 0; i < pairs.length; i += 1) {
        for (let j = i + 1; j < pairs.length; j += 1) {
          if ((pairs[i]![0] - pairs[j]![0]) * (pairs[i]![1] - pairs[j]![1]) < 0) total += 1;
        }
      }
    }
    return total;
  };

  const reorderRank = (order: string[][], r: number, neighbors: ReadonlyMap<string, string[]>, adjacent: number): void => {
    const adjPos = new Map<string, number>();
    order[adjacent]!.forEach((key, idx) => adjPos.set(key, idx));
    const current = order[r]!;
    const weight = new Map<string, number>();
    current.forEach((key, idx) => {
      const linked = neighbors.get(key) ?? [];
      weight.set(
        key,
        linked.length === 0 ? idx : linked.reduce((sum, other) => sum + (adjPos.get(other) ?? 0), 0) / linked.length,
      );
    });
    current.sort((left, right) => (weight.get(left)! - weight.get(right)!) || byCodeUnit(left, right));
  };

  let order = ranks.map((rank) => [...rank]);
  let best = order.map((rank) => [...rank]);
  let bestCrossings = countCrossings(best);
  for (let sweep = 0; sweep < 24 && bestCrossings > 0; sweep += 1) {
    if (sweep % 2 === 0) {
      for (let r = 1; r < order.length; r += 1) reorderRank(order, r, up, r - 1);
    } else {
      for (let r = order.length - 2; r >= 0; r -= 1) reorderRank(order, r, down, r + 1);
    }
    const crossings = countCrossings(order);
    if (crossings < bestCrossings) {
      bestCrossings = crossings;
      best = order.map((rank) => [...rank]);
    }
  }

  return { rankOf, ranks: best, dummies, segments };
}

interface PlacedGeometry {
  readonly direction: FlowDirection;
  readonly stepRects: ReadonlyMap<EntityRef, Rect>;
  readonly laneRects: ReadonlyMap<EntityRef, Rect>;
  readonly waypointsByRelation: ReadonlyMap<string, readonly Vec2[]>;
  readonly width: number;
  readonly height: number;
  /** Own label boxes per relation id (wrapped layout only); absent = the painter places labels. */
  readonly labelBoxesByRelation?: ReadonlyMap<string, Rect>;
  /** Relation ids with a label that found no clean place (wrapped layout only). */
  readonly unplacedLabels?: readonly string[];
  /** Relation ids that found no valid route (wrapped layout only); they carry no waypoints. */
  readonly unroutedEdges?: readonly string[];
  /** Relation ids whose label stayed unplaced because the label budget ran out (wrapped layout only). */
  readonly labelBudgetExceededLabels?: readonly string[];
  /**
   * Widest rank band along the cross axis, before the route corridors widen the
   * frame: the room a rank's siblings need side by side. This — not `width` — is
   * what decides restacking, because a corridor or a back-edge lane never means
   * the siblings no longer fit their band.
   */
  readonly bandWidth?: number;
  /** True when the mandatory routing grid alone exceeded the hard node cap (wrapped layout only). */
  readonly gridBudgetExceeded?: boolean;
}

/**
 * F2 narrow stacking: when a rank band does not fit the phone `targetWidth`,
 * stack lanes/chains vertically in a single column so the narrow viewBox fits
 * ~430 px with `xmin >= -2`. Steps are ordered by weakly connected chain
 * (then rank), centred on the widest box; an edge whose endpoints are adjacent
 * gets a short orthogonal jog, and a skip edge leaves the column through a
 * lateral lane rather than through the cards in between.
 */
function stackProcessNarrow(
  steps: readonly Entity[],
  lanes: readonly Entity[],
  laneOfStep: ReadonlyMap<EntityRef, EntityRef>,
  boxes: ReadonlyMap<EntityRef, MeasuredProcessStepBox>,
  edges: readonly { readonly id: string; readonly from: EntityRef; readonly to: EntityRef }[],
  rankOf: ReadonlyMap<string, number>,
): PlacedGeometry {
  const neighbours = new Map<EntityRef, Set<EntityRef>>();
  for (const step of steps) neighbours.set(step.id, new Set());
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    neighbours.get(edge.from)?.add(edge.to);
    neighbours.get(edge.to)?.add(edge.from);
  }
  const seen = new Set<EntityRef>();
  const components: EntityRef[][] = [];
  const sortedSteps = [...steps].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const step of sortedSteps) {
    if (seen.has(step.id)) continue;
    const queue: EntityRef[] = [step.id];
    seen.add(step.id);
    const members: EntityRef[] = [];
    while (queue.length > 0) {
      const current = queue.pop()!;
      members.push(current);
      for (const next of neighbours.get(current) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    members.sort((a, b) => (rankOf.get(a) ?? 0) - (rankOf.get(b) ?? 0) || (a < b ? -1 : a > b ? 1 : 0));
    components.push(members);
  }
  components.sort((a, b) => (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0));
  const order = components.flat();
  let maxWidth = 1;
  for (const id of order) {
    const box = boxes.get(id);
    if (box !== undefined) maxWidth = Math.max(maxWidth, box.width);
  }
  const stepRects = new Map<EntityRef, Rect>();
  let cursorY = 0;
  for (const id of order) {
    const box = boxes.get(id) ?? { width: PROCESS_BOX_BOUNDS.minWidth, height: PROCESS_BOX_BOUNDS.minHeight };
    const x = (maxWidth - box.width) / 2;
    stepRects.set(id, { x, y: cursorY, width: box.width, height: box.height });
    cursorY += box.height + PROCESS_LAYOUT_SPACING.rankGap;
  }
  const height = order.length === 0 ? 1 : cursorY - PROCESS_LAYOUT_SPACING.rankGap;
  const laneRects = new Map<EntityRef, Rect>();
  if (lanes.length > 0) {
    for (const lane of lanes) {
      let union: Rect | undefined;
      for (const [stepId, rect] of stepRects) {
        if (laneOfStep.get(stepId) !== lane.id) continue;
        union =
          union === undefined
            ? { ...rect }
            : {
                x: Math.min(union.x, rect.x),
                y: Math.min(union.y, rect.y),
                width: Math.max(union.x + union.width, rect.x + rect.width) - Math.min(union.x, rect.x),
                height: Math.max(union.y + union.height, rect.y + rect.height) - Math.min(union.y, rect.y),
              };
      }
      if (union !== undefined) {
        const pad = PROCESS_LAYOUT_SPACING.lanePadding;
        laneRects.set(lane.id, {
          x: Math.max(0, union.x - pad),
          y: Math.max(0, union.y - pad),
          width: union.width + 2 * pad,
          height: union.height + 2 * pad,
        });
      }
    }
  }
  const waypointsByRelation = new Map<string, readonly Vec2[]>();
  const s = PROCESS_LAYOUT_SPACING;
  /**
   * A stacked column puts every step on one axis, so a skip edge has no free
   * vertical channel between its endpoints: docking both centres and jogging at
   * the midpoint runs straight through every card in between — the 320 px
   * diamond's `start -> B` crossed `A`. Such an edge leaves the column instead,
   * dropping into the free band under its source, running down a lateral lane
   * right of every card, and re-entering through the free band above its target.
   * Every segment then lies in a band no card occupies.
   *
   * A back edge has neither of those free bands — it runs up the column, so the
   * band under its source is where its target is — and `end.y - start.y` is
   * negative for every one of them. It rounds the column instead: it docks on
   * the card sides at the two card centres and uses the same lateral lane, so a
   * retry (`end -> a`) in a phone-width column never paints down through the
   * card in between.
   */
  const crossesCard = (from: Vec2, to: Vec2, own: ReadonlySet<EntityRef>): boolean => {
    const left = Math.min(from.x, to.x);
    const right = Math.max(from.x, to.x);
    const top = Math.min(from.y, to.y);
    const bottom = Math.max(from.y, to.y);
    for (const [id, rect] of stepRects) {
      if (own.has(id)) continue;
      if (
        left < rect.x + rect.width - 0.5 &&
        right > rect.x + 0.5 &&
        top < rect.y + rect.height - 0.5 &&
        bottom > rect.y + 0.5
      ) {
        return true;
      }
    }
    return false;
  };
  const clears = (route: readonly Vec2[], own: ReadonlySet<EntityRef>): boolean => {
    for (let index = 1; index < route.length; index += 1) {
      if (crossesCard(route[index - 1]!, route[index]!, own)) return false;
    }
    return true;
  };
  const cardRight = [...stepRects.values()].reduce((right, rect) => Math.max(right, rect.x + rect.width), 1);
  const blocked: {
    readonly edge: { readonly id: string; readonly from: EntityRef; readonly to: EntityRef };
    readonly start: Vec2;
    readonly end: Vec2;
    readonly fromRect: Rect;
    readonly toRect: Rect;
    readonly span: number;
    /** Back edges round the column through the card sides; forward edges use the free bands. */
    readonly back: boolean;
  }[] = [];
  for (const edge of edges) {
    const r1 = stepRects.get(edge.from);
    const r2 = stepRects.get(edge.to);
    if (r1 === undefined || r2 === undefined) continue;
    const start: Vec2 = { x: r1.x + r1.width / 2, y: r1.y + r1.height };
    const end: Vec2 = { x: r2.x + r2.width / 2, y: r2.y };
    const own = new Set<EntityRef>([edge.from, edge.to]);
    const midY = (start.y + end.y) / 2;
    const route: Vec2[] =
      Math.abs(start.x - end.x) <= 1e-6 && clears([start, end], own)
        ? [start, end]
        : [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
    if (clears(route, own)) {
      waypointsByRelation.set(edge.id, route);
      continue;
    }
    blocked.push({
      edge,
      start,
      end,
      fromRect: r1,
      toRect: r2,
      span: Math.abs(end.y - start.y),
      back: end.y < start.y,
    });
  }
  // Shortest jump innermost: a lane only has to clear the cards it passes.
  blocked.sort((left, right) => left.span - right.span || byCodeUnit(left.edge.id, right.edge.id));
  let frameWidth = maxWidth;
  blocked.forEach((item, track) => {
    const laneX = cardRight + s.corridorGap * (track + 1);
    if (item.back) {
      const exit: Vec2 = { x: item.fromRect.x + item.fromRect.width, y: item.fromRect.y + item.fromRect.height / 2 };
      const entry: Vec2 = { x: item.toRect.x + item.toRect.width, y: item.toRect.y + item.toRect.height / 2 };
      waypointsByRelation.set(item.edge.id, [
        exit,
        { x: laneX, y: exit.y },
        { x: laneX, y: entry.y },
        entry,
      ]);
      frameWidth = Math.max(frameWidth, laneX + s.corridorGap);
      return;
    }
    const outY = item.start.y + s.rankGap / 2;
    const inY = item.end.y - s.rankGap / 2;
    waypointsByRelation.set(item.edge.id, [
      item.start,
      { x: item.start.x, y: outY },
      { x: laneX, y: outY },
      { x: laneX, y: inY },
      { x: item.end.x, y: inY },
      item.end,
    ]);
    frameWidth = Math.max(frameWidth, laneX + s.corridorGap);
  });
  return {
    direction: "top-to-bottom",
    stepRects,
    laneRects,
    waypointsByRelation,
    width: Math.max(1, frameWidth),
    height: Math.max(1, height),
  };
}

/**
 * Stage lanes: one horizontal band per declared stage, steps ranked inside
 * their lane (local columns by global rank, compressed), lanes stacked along
 * the flow. Inter-lane edges drop vertically through the inter-lane gap with
 * a short horizontal jog; intra-lane edges flow left-to-right. Keeps the
 * 14-step flows compact so `LR` fits 1280px at zoom 1 with few crossings.
 */
function buildStageGeometryLR(
  steps: readonly Entity[],
  lanes: readonly Entity[],
  laneOfStep: ReadonlyMap<EntityRef, EntityRef>,
  ranked: RankedGraph,
  boxes: ReadonlyMap<EntityRef, MeasuredProcessStepBox>,
  forwardEdges: readonly ProcessEdge[],
  backEdges: readonly ProcessEdge[],
  selfLoops: readonly ProcessEdge[],
): PlacedGeometry {
  const s = PROCESS_LAYOUT_SPACING;
  const stepRects = new Map<EntityRef, Rect>();
  const laneRects = new Map<EntityRef, Rect>();
  const waypointsByRelation = new Map<string, readonly Vec2[]>();

  const stepPosById = new Map<EntityRef, number>();
  for (const step of steps) {
    const r = ranked.rankOf.get(step.id) ?? 0;
    stepPosById.set(step.id, r);
  }
  const laneBarycentre = (laneId: EntityRef): number => {
    const members = steps.filter((st) => laneOfStep.get(st.id) === laneId);
    if (members.length === 0) return Number.POSITIVE_INFINITY;
    return members.reduce((sum, st) => sum + (stepPosById.get(st.id) ?? 0), 0) / members.length;
  };
  const sortedLanes = [...lanes].sort((a, b) => {
    const ordA = attrQuantity(a, "order");
    const ordB = attrQuantity(b, "order");
    if (ordA !== undefined && ordB !== undefined) return ordA - ordB || byCodeUnit(a.id, b.id);
    if (ordA !== undefined) return -1;
    if (ordB !== undefined) return 1;
    return laneBarycentre(a.id) - laneBarycentre(b.id) || byCodeUnit(a.id, b.id);
  });

  const parallelBuckets = new Map<string, ProcessEdge[]>();
  for (const edge of [...forwardEdges, ...backEdges]) {
    const key = `${edge.from}\n${edge.to}`;
    (parallelBuckets.get(key) ?? parallelBuckets.set(key, []).get(key)!).push(edge);
  }
  const parallelShift = new Map<string, number>();
  for (const list of parallelBuckets.values()) {
    list.sort((a, b) => byCodeUnit(a.id, b.id));
    list.forEach((edge, idx) => {
      parallelShift.set(edge.id, (idx - (list.length - 1) / 2) * s.parallelOffset);
    });
  }

  interface LaneLayout {
    readonly laneId: EntityRef | undefined;
    readonly columns: readonly (readonly EntityRef[])[];
    readonly columnWidths: readonly number[];
    readonly columnHeights: readonly number[];
    readonly laneWidth: number;
    readonly laneHeight: number;
  }
  const buildColumns = (members: readonly Entity[]): Pick<LaneLayout, "columns" | "columnWidths" | "columnHeights" | "laneWidth" | "laneHeight"> => {
    const byRank = new Map<number, EntityRef[]>();
    for (const st of members) {
      const r = ranked.rankOf.get(st.id) ?? 0;
      (byRank.get(r) ?? byRank.set(r, []).get(r)!).push(st.id);
    }
    const sortedRanks = [...byRank.keys()].sort((a, b) => a - b);
    const columns = sortedRanks.map((r) => {
      const ids = byRank.get(r)!;
      ids.sort((a, b) => byCodeUnit(a, b));
      return ids;
    });
    const columnWidths = columns.map((col) => Math.max(...col.map((id) => boxes.get(id)!.width)));
    const columnHeights = columns.map((col) => {
      const total = col.reduce((sum, id) => sum + boxes.get(id)!.height, 0);
      return total + (col.length - 1) * s.siblingGap;
    });
    const contentWidth =
      columns.length === 0
        ? 0
        : columnWidths.reduce((a, b) => a + b, 0) + (columns.length - 1) * s.rankGap;
    const contentHeight = columnHeights.length === 0 ? 0 : Math.max(...columnHeights);
    return {
      columns,
      columnWidths,
      columnHeights,
      laneWidth: s.laneHeaderSize + s.lanePadding * 2 + contentWidth,
      laneHeight: Math.max(56, contentHeight + s.lanePadding * 2),
    };
  };
  const laneLayouts: LaneLayout[] = [];
  let maxLaneContentWidth = 0;
  for (const lane of sortedLanes) {
    const laneId = lane.id as EntityRef;
    const members = steps
      .filter((st) => laneOfStep.get(st.id) === laneId)
      .sort((a, b) => (ranked.rankOf.get(a.id) ?? 0) - (ranked.rankOf.get(b.id) ?? 0) || byCodeUnit(a.id, b.id));
    const built = buildColumns(members);
    maxLaneContentWidth = Math.max(maxLaneContentWidth, built.laneWidth - s.laneHeaderSize - s.lanePadding * 2);
    laneLayouts.push({ laneId, ...built });
  }
  const unlanedSteps = steps
    .filter((st) => laneOfStep.get(st.id) === undefined)
    .sort((a, b) => (ranked.rankOf.get(a.id) ?? 0) - (ranked.rankOf.get(b.id) ?? 0) || byCodeUnit(a.id, b.id));
  if (unlanedSteps.length > 0) {
    const built = buildColumns(unlanedSteps);
    maxLaneContentWidth = Math.max(maxLaneContentWidth, built.laneWidth - s.laneHeaderSize - s.lanePadding * 2);
    laneLayouts.push({ laneId: undefined, ...built });
  }
  const fullLaneWidth = s.laneHeaderSize + s.lanePadding * 2 + maxLaneContentWidth;

  let bandCursor = 0;
  const laneTopById = new Map<EntityRef, number>();
  let unlanedTop: number | undefined;
  for (const layout of laneLayouts) {
    if (layout.laneId === undefined) unlanedTop = bandCursor;
    else laneTopById.set(layout.laneId, bandCursor);
    if (layout.laneId !== undefined) {
      laneRects.set(layout.laneId, { x: 0, y: bandCursor, width: Math.max(fullLaneWidth, layout.laneWidth), height: layout.laneHeight });
    }
    let xCursor = s.laneHeaderSize + s.lanePadding;
    layout.columns.forEach((col, colIdx) => {
      const colW = layout.columnWidths[colIdx]!;
      const colH = layout.columnHeights[colIdx]!;
      let yCursor = bandCursor + s.lanePadding + (layout.laneHeight - s.lanePadding * 2 - colH) / 2;
      for (const id of col) {
        const box = boxes.get(id)!;
        const x = xCursor + (colW - box.width) / 2;
        stepRects.set(id, { x, y: yCursor, width: box.width, height: box.height });
        yCursor += box.height + s.siblingGap;
      }
      xCursor += colW + s.rankGap;
    });
    bandCursor += layout.laneHeight;
  }
  const totalWidth = Math.max(fullLaneWidth, ...laneLayouts.map((l) => l.laneWidth));
  const totalHeight = bandCursor;

  const laneIndexById = new Map<EntityRef, number>(sortedLanes.map((l, idx) => [l.id as EntityRef, idx]));
  const unlanedIdx = unlanedSteps.length > 0 ? sortedLanes.length : -1;
  const laneIndexOf = (lane: EntityRef | undefined): number => {
    if (lane === undefined) return unlanedIdx;
    return laneIndexById.get(lane) ?? 0;
  };
  const laneTopOf = (lane: EntityRef | undefined): number => {
    if (lane === undefined) return unlanedTop ?? 0;
    return laneTopById.get(lane) ?? 0;
  };
  const colIndexByStep = new Map<EntityRef, { lane: EntityRef | undefined; col: number }>();
  laneLayouts.forEach((layout) => {
    layout.columns.forEach((col, colIdx) => {
      for (const id of col) colIndexByStep.set(id, { lane: layout.laneId, col: colIdx });
    });
  });
  for (const edge of [...forwardEdges, ...backEdges]) {
    const r1 = stepRects.get(edge.from);
    const r2 = stepRects.get(edge.to);
    if (r1 === undefined || r2 === undefined) continue;
    const shift = parallelShift.get(edge.id) ?? 0;
    const laneFrom = laneOfStep.get(edge.from);
    const laneTo = laneOfStep.get(edge.to);
    if (laneFrom !== undefined && laneFrom === laneTo) {
      const fromCol = colIndexByStep.get(edge.from)?.col ?? 0;
      const toCol = colIndexByStep.get(edge.to)?.col ?? 0;
      const start = { x: r1.x + r1.width, y: r1.y + r1.height / 2 + shift };
      const end = { x: r2.x, y: r2.y + r2.height / 2 + shift };
      if (Math.abs(fromCol - toCol) > 1) {
        const laneTop = laneTopById.get(laneFrom) ?? 0;
        const bypassY = laneTop + s.lanePadding / 2 + shift * 0.5;
        waypointsByRelation.set(edge.id, [start, { x: start.x, y: bypassY }, { x: end.x, y: bypassY }, end]);
      } else if (Math.abs(start.y - end.y) < 1e-6) {
        waypointsByRelation.set(edge.id, [start, end]);
      } else {
        const midX = (start.x + end.x) / 2;
        waypointsByRelation.set(edge.id, [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]);
      }
    } else {
      const fromIdx = laneIndexOf(laneFrom);
      const toIdx = laneIndexOf(laneTo);
      if (fromIdx > toIdx) {
        const headerX = s.laneHeaderSize / 2 + shift;
        const fromTop = laneTopOf(laneFrom);
        const bypassY = fromTop + s.lanePadding + shift * 0.5;
        const startTop = { x: r1.x + r1.width / 2, y: r1.y };
        const endSide = { x: r2.x, y: r2.y + r2.height / 2 + shift };
        waypointsByRelation.set(edge.id, [startTop, { x: startTop.x, y: bypassY }, { x: headerX, y: bypassY }, { x: headerX, y: endSide.y }, endSide]);
      } else {
        const start = { x: r1.x + r1.width / 2 + shift, y: r1.y + r1.height };
        const end = { x: r2.x + r2.width / 2 + shift, y: r2.y };
        const fromTop = laneTopOf(laneFrom);
        const fromLayout = laneLayouts.find((l) => (l.laneId ?? null) === (laneFrom ?? null));
        const gapMidY = fromLayout === undefined ? (start.y + end.y) / 2 : fromTop + fromLayout.laneHeight;
        const midY = Math.min(Math.max(gapMidY, Math.min(start.y, end.y) + 8), Math.max(start.y, end.y) - 8);
        const safeMidY = Number.isFinite(midY) ? midY : (start.y + end.y) / 2;
        if (Math.abs(start.x - end.x) < 1e-6) {
          waypointsByRelation.set(edge.id, [start, end]);
        } else {
          waypointsByRelation.set(edge.id, [start, { x: start.x, y: safeMidY }, { x: end.x, y: safeMidY }, end]);
        }
      }
    }
  }

  for (const edge of selfLoops) {
    const r1 = stepRects.get(edge.from);
    if (r1 === undefined) continue;
    const out = s.corridorGap;
    const start = { x: r1.x + r1.width * 0.75, y: r1.y };
    const end = { x: r1.x + r1.width * 0.25, y: r1.y };
    waypointsByRelation.set(edge.id, [start, { x: start.x, y: start.y - out }, { x: end.x, y: end.y - out }, end]);
  }

  return {
    direction: "left-to-right",
    stepRects,
    laneRects,
    waypointsByRelation,
    width: Math.max(1, totalWidth),
    height: Math.max(1, totalHeight),
  };
}

function buildGeometryForDirection(
  direction: FlowDirection,
  steps: readonly Entity[],
  lanes: readonly Entity[],
  laneOfStep: ReadonlyMap<EntityRef, EntityRef>,
  ranked: RankedGraph,
  boxes: ReadonlyMap<EntityRef, MeasuredProcessStepBox>,
  forwardEdges: readonly ProcessEdge[],
  backEdges: readonly ProcessEdge[],
  selfLoops: readonly ProcessEdge[],
  measureLines: LineMeasurer | undefined,
  /**
   * True for `process@1` step cards, whose measured box is exactly 16:9. A card
   * is never stretched along the rank axis: inheriting the rank maximum on one
   * axis alone turned `144 × 81` into `160 × 81` beside a wider sibling.
   * `dataflow@1` lineage keeps the historical stretch on that axis.
   */
  cardRatio: boolean,
): PlacedGeometry {
  const s = PROCESS_LAYOUT_SPACING;
  const lr = direction === "left-to-right";
  const rankCount = ranked.ranks.length;

  // Per-rank along-axis size and cross-axis size.
  const rankAlongSize: number[] = Array.from({ length: rankCount }, () => 0);
  for (let r = 0; r < rankCount; r += 1) {
    for (const key of ranked.ranks[r]!) {
      if (ranked.dummies.has(key)) continue;
      const box = boxes.get(key as EntityRef)!;
      rankAlongSize[r] = Math.max(rankAlongSize[r]!, lr ? box.width : box.height);
    }
    if (rankAlongSize[r] === 0) rankAlongSize[r] = lr ? PROCESS_BOX_BOUNDS.minWidth : PROCESS_BOX_BOUNDS.minHeight;
  }

  // Per-gap rankGap: 48 px base, widened as integer up to 160 px when a label on an adjacent-rank LR edge needs space.
  const rankGaps: number[] = Array.from({ length: Math.max(0, rankCount - 1) }, () => s.rankGap);
  if (lr) {
    for (const edge of forwardEdges) {
      if (!edge.label) continue;
      const rFrom = ranked.rankOf.get(edge.from) ?? 0;
      const rTo = ranked.rankOf.get(edge.to) ?? 0;
      if (rTo - rFrom !== 1) continue;
      const labelW = measureLines
        ? measureLines({ text: edge.label, role: "edge-label", availableWidth: 400, allocatedLines: 1, folded: false }).width
        : approxTextWidth(edge.label, 12);
      const needed = Math.min(160, Math.max(s.rankGap, Math.ceil(labelW + 24)));
      rankGaps[rFrom] = Math.max(rankGaps[rFrom]!, needed);
    }
  }

  const rankAlongPos: number[] = [];
  let alongCursor = 0;
  for (let r = 0; r < rankCount; r += 1) {
    rankAlongPos.push(alongCursor);
    alongCursor += rankAlongSize[r]! + (r + 1 < rankCount ? rankGaps[r]! : 0);
  }
  const totalAlong = alongCursor;

  // Determine cross-axis coordinates for each step (and dummy).
  const initialCrossIdx = new Map<string, number>();
  for (let r = 0; r < rankCount; r += 1) {
    ranked.ranks[r]!.forEach((key, idx) => initialCrossIdx.set(key, idx));
  }

  const crossCenter = new Map<string, number>();
  const stepRects = new Map<EntityRef, Rect>();
  const laneRects = new Map<EntityRef, Rect>();

  interface CorridorAssignment {
    readonly edge: ProcessEdge;
    readonly scope: EntityRef | "unlaned" | "global";
    readonly side: "low" | "high";
    readonly trackIndex: number;
    readonly corridorPos: number;
  }

  const rankSpanOf = (edge: ProcessEdge): { readonly min: number; readonly max: number } => {
    const r1 = ranked.rankOf.get(edge.from) ?? 0;
    const r2 = ranked.rankOf.get(edge.to) ?? 0;
    return { min: Math.min(r1, r2), max: Math.max(r1, r2) };
  };

  const intervalsInterleave = (a: { min: number; max: number }, b: { min: number; max: number }): boolean =>
    (a.min < b.min && b.min < a.max && a.max < b.max) || (b.min < a.min && a.min < b.max && b.max < a.max);

  const assignCorridorTracks = (
    edges: readonly ProcessEdge[],
  ): { readonly tracks: readonly (readonly ProcessEdge[])[]; readonly trackOf: ReadonlyMap<string, number> } => {
    const sorted = [...edges].sort((a, b) => {
      const sa = rankSpanOf(a);
      const sb = rankSpanOf(b);
      return (sa.max - sa.min) - (sb.max - sb.min) || sa.min - sb.min || byCodeUnit(a.id, b.id);
    });
    const tracks: ProcessEdge[][] = [];
    const spansByTrack: { min: number; max: number }[][] = [];
    const trackOf = new Map<string, number>();
    for (const edge of sorted) {
      const span = rankSpanOf(edge);
      let chosen = -1;
      for (let t = 0; t < tracks.length; t += 1) {
        const conflict = spansByTrack[t]!.some((other) => Math.max(span.min, other.min) < Math.min(span.max, other.max));
        if (!conflict) {
          chosen = t;
          break;
        }
      }
      if (chosen === -1) {
        chosen = tracks.length;
        tracks.push([]);
        spansByTrack.push([]);
      }
      tracks[chosen]!.push(edge);
      spansByTrack[chosen]!.push(span);
      trackOf.set(edge.id, chosen);
    }
    return { tracks, trackOf };
  };

  const splitSidesNonInterleaving = (
    edges: readonly ProcessEdge[],
    preferSide: (edge: ProcessEdge) => "low" | "high",
  ): { readonly low: ProcessEdge[]; readonly high: ProcessEdge[] } => {
    const low: ProcessEdge[] = [];
    const high: ProcessEdge[] = [];
    const sorted = [...edges].sort((a, b) => {
      const sa = rankSpanOf(a);
      const sb = rankSpanOf(b);
      return (sa.max - sa.min) - (sb.max - sb.min) || sa.min - sb.min || byCodeUnit(a.id, b.id);
    });
    for (const edge of sorted) {
      const span = rankSpanOf(edge);
      const pref = preferSide(edge);
      const alt = pref === "low" ? "high" : "low";
      const prefList = pref === "low" ? low : high;
      const altList = alt === "low" ? low : high;
      const prefInterleaves = prefList.some((other) => intervalsInterleave(span, rankSpanOf(other)));
      const altInterleaves = altList.some((other) => intervalsInterleave(span, rankSpanOf(other)));
      if (prefInterleaves && !altInterleaves) altList.push(edge);
      else prefList.push(edge);
    }
    return { low, high };
  };

  let mainCrossExtent = 0;
  const intraCorridors: CorridorAssignment[] = [];
  let globalBackEdges: readonly ProcessEdge[] = [];

  if (lanes.length === 0) {
    globalBackEdges = backEdges;
    const rankCrossHeights: number[] = [];
    for (let r = 0; r < rankCount; r += 1) {
      let totalCross = 0;
      const items = ranked.ranks[r]!;
      items.forEach((key, idx) => {
        const size = ranked.dummies.has(key)
          ? 24
          : lr
            ? boxes.get(key as EntityRef)!.height
            : boxes.get(key as EntityRef)!.width;
        totalCross += size + (idx + 1 < items.length ? s.siblingGap : 0);
      });
      rankCrossHeights.push(totalCross);
      mainCrossExtent = Math.max(mainCrossExtent, totalCross);
    }

    for (let r = 0; r < rankCount; r += 1) {
      const items = ranked.ranks[r]!;
      let cursor = (mainCrossExtent - rankCrossHeights[r]!) / 2;
      for (const key of items) {
        if (ranked.dummies.has(key)) {
          crossCenter.set(key, cursor + 12);
          cursor += 24 + s.siblingGap;
          continue;
        }
        const id = key as EntityRef;
        const box = boxes.get(id)!;
        // A 16:9 card keeps its measured box on both axes; only a lineage box
        // inherits the rank along size.
        const stepWidth = lr && !cardRatio ? rankAlongSize[r]! : box.width;
        const stepHeight = !lr && !cardRatio ? rankAlongSize[r]! : box.height;
        const x = lr ? rankAlongPos[r]! : cursor;
        const y = lr ? cursor : rankAlongPos[r]!;
        stepRects.set(id, { x, y, width: stepWidth, height: stepHeight });
        crossCenter.set(id, lr ? y + stepHeight / 2 : x + stepWidth / 2);
        cursor += (lr ? stepHeight : stepWidth) + s.siblingGap;
      }
    }
  } else {
    // Order lanes by authored `order` (if any) or barycentre across their steps' global cross positions.
    const stepPosById = new Map<EntityRef, number>();
    for (const step of steps) stepPosById.set(step.id, initialCrossIdx.get(step.id) ?? 0);

    const laneBarycentre = (laneId: EntityRef): number => {
      const members = steps.filter((step) => laneOfStep.get(step.id) === laneId);
      if (members.length === 0) return Number.POSITIVE_INFINITY;
      return members.reduce((sum, step) => sum + (stepPosById.get(step.id) ?? 0), 0) / members.length;
    };

    const sortedLanes = [...lanes].sort((a, b) => {
      const ordA = attrQuantity(a, "order");
      const ordB = attrQuantity(b, "order");
      if (ordA !== undefined && ordB !== undefined) return ordA - ordB || byCodeUnit(a.id, b.id);
      if (ordA !== undefined) return -1;
      if (ordB !== undefined) return 1;
      return laneBarycentre(a.id) - laneBarycentre(b.id) || byCodeUnit(a.id, b.id);
    });

    const unlanedSteps = steps.filter((step) => laneOfStep.get(step.id) === undefined);
    const bandIds: (EntityRef | undefined)[] = [
      ...sortedLanes.map((l) => l.id),
      ...(unlanedSteps.length > 0 ? [undefined] : []),
    ];
    const bandIndexOfLane = new Map<EntityRef | undefined, number>(bandIds.map((id, idx) => [id, idx]));

    // Assign every forward dummy to a lane band so skip edges never pierce intermediate boxes.
    const dummiesByBandRank = new Map<string, { readonly id: string; readonly edge: ProcessEdge; readonly otherBand: EntityRef | undefined }[]>();
    const hasStepInBandRank = new Set<string>();
    for (const step of steps) {
      const b = laneOfStep.get(step.id);
      const r = ranked.rankOf.get(step.id) ?? 0;
      hasStepInBandRank.add(`${b ?? ""}\n${r}`);
    }
    for (const edge of forwardEdges) {
      const rFrom = ranked.rankOf.get(edge.from) ?? 0;
      const rTo = ranked.rankOf.get(edge.to) ?? 0;
      if (rTo - rFrom < 2) continue;
      const laneFrom = laneOfStep.get(edge.from);
      const laneTo = laneOfStep.get(edge.to);
      for (let r = rFrom + 1; r < rTo; r += 1) {
        const dummyId = `~${edge.id}~${r}`;
        let assigned: EntityRef | undefined;
        let otherBand: EntityRef | undefined;
        if (laneFrom === laneTo) {
          assigned = laneFrom;
          otherBand = laneFrom;
        } else {
          const fromBusy = hasStepInBandRank.has(`${laneFrom ?? ""}\n${r}`);
          const toBusy = hasStepInBandRank.has(`${laneTo ?? ""}\n${r}`);
          if (!fromBusy && toBusy) {
            assigned = laneFrom;
            otherBand = laneTo;
          } else if (fromBusy && !toBusy) {
            assigned = laneTo;
            otherBand = laneFrom;
          } else {
            assigned = r - rFrom <= rTo - r ? laneFrom : laneTo;
            otherBand = assigned === laneFrom ? laneTo : laneFrom;
          }
        }
        const key = `${assigned ?? ""}\n${r}`;
        (dummiesByBandRank.get(key) ?? dummiesByBandRank.set(key, []).get(key)!).push({ id: dummyId, edge, otherBand });
      }
    }

    // Partition back-edges: same-lane back-edges get intra-lane corridors inside their lane;
    // cross-lane back-edges use global corridors / gutters.
    const intraEdgesByBand = new Map<EntityRef | undefined, ProcessEdge[]>();
    const crossLaneBacks: ProcessEdge[] = [];
    for (const edge of backEdges) {
      const lFrom = laneOfStep.get(edge.from);
      const lTo = laneOfStep.get(edge.to);
      if (lFrom === lTo) {
        (intraEdgesByBand.get(lFrom) ?? intraEdgesByBand.set(lFrom, []).get(lFrom)!).push(edge);
      } else {
        crossLaneBacks.push(edge);
      }
    }
    globalBackEdges = crossLaneBacks;

    const alongStart = s.laneHeaderSize;
    let bandCursor = 0;
    for (const laneId of bandIds) {
      const bandSteps = new Set(
        steps.filter((st) => laneOfStep.get(st.id) === laneId).map((st) => st.id),
      );

      // Compute ordered items per rank (real steps + assigned dummies).
      const bandItemsByRank: { readonly keys: string[]; readonly hasRealOrMultiple: boolean; readonly totalSize: number }[] = [];
      let maxBandCross: number = lr ? PROCESS_BOX_BOUNDS.minHeight : PROCESS_BOX_BOUNDS.minWidth;
      for (let r = 0; r < rankCount; r += 1) {
        const rankOrder = new Map(ranked.ranks[r]!.map((k, idx) => [k, idx]));
        const realInRank = ranked.ranks[r]!.filter((k) => !ranked.dummies.has(k) && bandSteps.has(k as EntityRef));
        const dummiesInRank = dummiesByBandRank.get(`${laneId ?? ""}\n${r}`) ?? [];
        const myIdx = bandIndexOfLane.get(laneId) ?? 0;
        const beforeDummies = dummiesInRank
          .filter((d) => d.otherBand !== laneId && (bandIndexOfLane.get(d.otherBand) ?? 0) < myIdx)
          .sort((a, b) => (rankOrder.get(a.id) ?? 0) - (rankOrder.get(b.id) ?? 0));
        const sameLaneDummies = dummiesInRank.filter((d) => d.otherBand === laneId);
        const afterDummies = dummiesInRank
          .filter((d) => d.otherBand !== laneId && (bandIndexOfLane.get(d.otherBand) ?? 0) > myIdx)
          .sort((a, b) => (rankOrder.get(a.id) ?? 0) - (rankOrder.get(b.id) ?? 0));
        const middleMerged = [...realInRank, ...sameLaneDummies.map((d) => d.id)].sort(
          (a, b) => (rankOrder.get(a) ?? 0) - (rankOrder.get(b) ?? 0),
        );
        const keys = [...beforeDummies.map((d) => d.id), ...middleMerged, ...afterDummies.map((d) => d.id)];
        const hasRealOrMultiple = realInRank.length > 0 || keys.length > 1;
        let sum = 0;
        if (hasRealOrMultiple) {
          keys.forEach((key, idx) => {
            const size = ranked.dummies.has(key)
              ? 16
              : lr
                ? boxes.get(key as EntityRef)!.height
                : boxes.get(key as EntityRef)!.width;
            sum += size + (idx + 1 < keys.length ? s.siblingGap : 0);
          });
        }
        bandItemsByRank.push({ keys, hasRealOrMultiple, totalSize: sum });
        maxBandCross = Math.max(maxBandCross, sum);
      }

      // Reserve intra-lane corridor tracks for same-lane back-edges so they stay inside their lane.
      // Prefer the band boundary (low vs high) with fewer crossing cross-lane forward edges.
      const bandIntra = intraEdgesByBand.get(laneId) ?? [];
      const myBandIdx = bandIndexOfLane.get(laneId) ?? 0;
      const preferIntraSide = (edge: ProcessEdge): "low" | "high" => {
        const span = rankSpanOf(edge);
        let lowCross = 0;
        let highCross = 0;
        for (const fEdge of forwardEdges) {
          const rf = ranked.rankOf.get(fEdge.from) ?? 0;
          const rt = ranked.rankOf.get(fEdge.to) ?? 0;
          if (Math.max(span.min, rf) >= Math.min(span.max, rt)) continue;
          const bf = bandIndexOfLane.get(laneOfStep.get(fEdge.from)) ?? myBandIdx;
          const bt = bandIndexOfLane.get(laneOfStep.get(fEdge.to)) ?? myBandIdx;
          if ((bf === myBandIdx && bt < myBandIdx) || (bt === myBandIdx && bf < myBandIdx) || (bf < myBandIdx && bt > myBandIdx) || (bt < myBandIdx && bf > myBandIdx)) {
            lowCross += 1;
          }
          if ((bf === myBandIdx && bt > myBandIdx) || (bt === myBandIdx && bf > myBandIdx) || (bf < myBandIdx && bt > myBandIdx) || (bt < myBandIdx && bf > myBandIdx)) {
            highCross += 1;
          }
        }
        return lowCross < highCross ? "low" : "high";
      };
      const intraSides = splitSidesNonInterleaving(bandIntra, preferIntraSide);
      const lowIntra = assignCorridorTracks(intraSides.low);
      const highIntra = assignCorridorTracks(intraSides.high);
      const lowIntraSpace = lowIntra.tracks.length * s.corridorGap;
      const highIntraSpace = highIntra.tracks.length * s.corridorGap;

      const bandSpan = maxBandCross + s.lanePadding * 2 + lowIntraSpace + highIntraSpace;
      if (laneId !== undefined) {
        const rect: Rect = lr
          ? { x: 0, y: bandCursor, width: alongStart + totalAlong + s.lanePadding, height: bandSpan }
          : { x: bandCursor, y: 0, width: bandSpan, height: alongStart + totalAlong + s.lanePadding };
        laneRects.set(laneId, rect);
      }

      for (let r = 0; r < rankCount; r += 1) {
        const { keys, hasRealOrMultiple, totalSize } = bandItemsByRank[r]!;
        let cursor = bandCursor + s.lanePadding + lowIntraSpace + (maxBandCross - totalSize) / 2;
        for (const key of keys) {
          if (ranked.dummies.has(key)) {
            const dummySize = hasRealOrMultiple ? 16 : 0;
            crossCenter.set(key, cursor + dummySize / 2);
            cursor += dummySize + s.siblingGap;
            continue;
          }
          const id = key as EntityRef;
          const box = boxes.get(id)!;
          // A 16:9 card keeps its measured box on both axes; only a lineage box
          // inherits the rank along size.
          const stepWidth = lr && !cardRatio ? rankAlongSize[r]! : box.width;
          const stepHeight = !lr && !cardRatio ? rankAlongSize[r]! : box.height;
          const x = lr ? alongStart + rankAlongPos[r]! : cursor;
          const y = lr ? cursor : alongStart + rankAlongPos[r]!;
          stepRects.set(id, { x, y, width: stepWidth, height: stepHeight });
          crossCenter.set(id, lr ? y + stepHeight / 2 : x + stepWidth / 2);
          cursor += (lr ? stepHeight : stepWidth) + s.siblingGap;
        }
      }

      const scope = laneId ?? "unlaned";
      for (const edge of intraSides.low) {
        const t = lowIntra.trackOf.get(edge.id) ?? 0;
        const pos = bandCursor + s.lanePadding + (lowIntra.tracks.length - 1 - t) * s.corridorGap;
        intraCorridors.push({ edge, scope, side: "low", trackIndex: t, corridorPos: pos });
      }
      for (const edge of intraSides.high) {
        const t = highIntra.trackOf.get(edge.id) ?? 0;
        const pos = bandCursor + s.lanePadding + lowIntraSpace + maxBandCross + (t + 1) * s.corridorGap;
        intraCorridors.push({ edge, scope, side: "high", trackIndex: t, corridorPos: pos });
      }

      bandCursor += bandSpan;
    }
    mainCrossExtent = bandCursor;
  }

  // Group parallel edges with identical (from, to) so they offset symmetrically.
  const parallelBuckets = new Map<string, ProcessEdge[]>();
  for (const edge of [...forwardEdges, ...backEdges]) {
    const key = `${edge.from}\n${edge.to}`;
    (parallelBuckets.get(key) ?? parallelBuckets.set(key, []).get(key)!).push(edge);
  }
  const parallelShift = new Map<string, number>();
  for (const list of parallelBuckets.values()) {
    list.sort((a, b) => byCodeUnit(a.id, b.id));
    list.forEach((edge, idx) => {
      parallelShift.set(edge.id, (idx - (list.length - 1) / 2) * s.parallelOffset);
    });
  }

  // Stagger bend positions for forward edges that share a rank gutter.
  const gutterEdges = new Map<number, ProcessEdge[]>();
  for (const edge of forwardEdges) {
    const rFrom = ranked.rankOf.get(edge.from) ?? 0;
    const rTo = ranked.rankOf.get(edge.to) ?? 0;
    if (rTo - rFrom === 1) {
      (gutterEdges.get(rFrom) ?? gutterEdges.set(rFrom, []).get(rFrom)!).push(edge);
    }
  }
  const gutterSlot = new Map<string, number>();
  for (const list of gutterEdges.values()) {
    const angled = list
      .filter((e) => Math.abs((crossCenter.get(e.from) ?? 0) - (crossCenter.get(e.to) ?? 0)) > 1e-3)
      .sort((a, b) =>
        ((crossCenter.get(a.from) ?? 0) - (crossCenter.get(b.from) ?? 0)) ||
        ((crossCenter.get(a.to) ?? 0) - (crossCenter.get(b.to) ?? 0)) ||
        byCodeUnit(a.id, b.id),
      );
    angled.forEach((edge, idx) => {
      const denom = angled.length + 1;
      gutterSlot.set(edge.id, (idx + 1) / denom);
    });
  }

  const waypointsByRelation = new Map<string, readonly Vec2[]>();

  for (const edge of forwardEdges) {
    const r1 = stepRects.get(edge.from)!;
    const r2 = stepRects.get(edge.to)!;
    const shift = parallelShift.get(edge.id) ?? 0;
    const rFrom = ranked.rankOf.get(edge.from) ?? 0;
    const rTo = ranked.rankOf.get(edge.to) ?? 0;

    if (lr) {
      const startDock: Vec2 = { x: r1.x + r1.width, y: r1.y + r1.height / 2 + shift };
      const endDock: Vec2 = { x: r2.x, y: r2.y + r2.height / 2 + shift };
      if (Math.abs(startDock.y - endDock.y) <= 1e-6 && rTo - rFrom === 1) {
        waypointsByRelation.set(edge.id, [startDock, endDock]);
      } else if (rTo - rFrom === 1) {
        const frac = gutterSlot.get(edge.id) ?? 0.5;
        const midX = startDock.x + (endDock.x - startDock.x) * frac;
        waypointsByRelation.set(edge.id, [startDock, { x: midX, y: startDock.y }, { x: midX, y: endDock.y }, endDock]);
      } else {
        // Multi-rank skip: route along clear dummy track above/below intermediate boxes.
        const points: Vec2[] = [startDock];
        let prevX = startDock.x;
        let prevY = startDock.y;
        for (let r = rFrom + 1; r < rTo; r += 1) {
          const dummyY = (crossCenter.get(`~${edge.id}~${r}`) ?? startDock.y) + shift;
          const rankLeft = (lanes.length > 0 ? s.laneHeaderSize : 0) + rankAlongPos[r]!;
          const rankRight = rankLeft + rankAlongSize[r]!;
          const entryX = rankLeft - rankGaps[r - 1]! / 2;
          if (Math.abs(dummyY - prevY) > 1e-6) {
            points.push({ x: entryX, y: prevY }, { x: entryX, y: dummyY });
          }
          prevX = rankRight + rankGaps[r]! / 2;
          prevY = dummyY;
        }
        if (Math.abs(endDock.y - prevY) > 1e-6) {
          points.push({ x: prevX, y: prevY }, { x: prevX, y: endDock.y });
        }
        points.push(endDock);
        waypointsByRelation.set(edge.id, points);
      }
    } else {
      const startDock: Vec2 = { x: r1.x + r1.width / 2 + shift, y: r1.y + r1.height };
      const endDock: Vec2 = { x: r2.x + r2.width / 2 + shift, y: r2.y };
      if (Math.abs(startDock.x - endDock.x) <= 1e-6 && rTo - rFrom === 1) {
        waypointsByRelation.set(edge.id, [startDock, endDock]);
      } else if (rTo - rFrom === 1) {
        const frac = gutterSlot.get(edge.id) ?? 0.5;
        const midY = startDock.y + (endDock.y - startDock.y) * frac;
        waypointsByRelation.set(edge.id, [startDock, { x: startDock.x, y: midY }, { x: endDock.x, y: midY }, endDock]);
      } else {
        const points: Vec2[] = [startDock];
        let prevX = startDock.x;
        let prevY = startDock.y;
        for (let r = rFrom + 1; r < rTo; r += 1) {
          const dummyX = (crossCenter.get(`~${edge.id}~${r}`) ?? startDock.x) + shift;
          const rankTop = (lanes.length > 0 ? s.laneHeaderSize : 0) + rankAlongPos[r]!;
          const rankBottom = rankTop + rankAlongSize[r]!;
          const entryY = rankTop - rankGaps[r - 1]! / 2;
          if (Math.abs(dummyX - prevX) > 1e-6) {
            points.push({ x: prevX, y: entryY }, { x: dummyX, y: entryY });
          }
          prevX = dummyX;
          prevY = rankBottom + rankGaps[r]! / 2;
        }
        if (Math.abs(endDock.x - prevX) > 1e-6) {
          points.push({ x: prevX, y: prevY }, { x: endDock.x, y: prevY });
        }
        points.push(endDock);
        waypointsByRelation.set(edge.id, points);
      }
    }
  }

  // Dedicated retry/back-edge corridors: upper-half back-edges prefer the low
  // corridor, lower-half prefer the high corridor; same-lane edges stay inside
  // their lane, tracks pack non-interleavingly by increasing span, and docks
  // sharing a step side are ordered to avoid crossings and collisions.
  const midCross = mainCrossExtent / 2;
  const globalSides = splitSidesNonInterleaving(globalBackEdges, (edge) => {
    const avg = ((crossCenter.get(edge.from) ?? midCross) + (crossCenter.get(edge.to) ?? midCross)) / 2;
    return avg < midCross - 1 ? "low" : "high";
  });
  const globalLowTracks = assignCorridorTracks(globalSides.low);
  const globalHighTracks = assignCorridorTracks(globalSides.high);

  let minCross = 0;
  let maxCross = mainCrossExtent;

  const allCorridorAssignments: CorridorAssignment[] = [
    ...intraCorridors,
    ...globalSides.low.map((edge): CorridorAssignment => {
      const t = globalLowTracks.trackOf.get(edge.id) ?? 0;
      const pos = -(t + 1) * s.corridorGap;
      minCross = Math.min(minCross, pos);
      return { edge, scope: "global", side: "low", trackIndex: t, corridorPos: pos };
    }),
    ...globalSides.high.map((edge): CorridorAssignment => {
      const t = globalHighTracks.trackOf.get(edge.id) ?? 0;
      const pos = mainCrossExtent + (t + 1) * s.corridorGap;
      maxCross = Math.max(maxCross, pos);
      return { edge, scope: "global", side: "high", trackIndex: t, corridorPos: pos };
    }),
  ];

  // Check if a perpendicular leg from `stepId`'s `side` edge to `corridorPos` is blocked by another step box.
  const isCrossLegBlocked = (alongCenter: number, fromCross: number, toCross: number, ignoreId: EntityRef): boolean => {
    const lo = Math.min(fromCross, toCross);
    const hi = Math.max(fromCross, toCross);
    for (const [id, rect] of stepRects) {
      if (id === ignoreId) continue;
      const rAlongStart = lr ? rect.x : rect.y;
      const rAlongEnd = lr ? rect.x + rect.width : rect.y + rect.height;
      const rCrossStart = lr ? rect.y : rect.x;
      const rCrossEnd = lr ? rect.y + rect.height : rect.x + rect.width;
      if (alongCenter > rAlongStart - 1 && alongCenter < rAlongEnd + 1 && lo < rCrossEnd - 1 && hi > rCrossStart + 1) {
        return true;
      }
    }
    return false;
  };

  interface CorridorEndPlan {
    readonly item: CorridorAssignment;
    readonly isIncoming: boolean;
    readonly stepId: EntityRef;
    readonly gutterBypass: boolean;
  }

  const alongOrigin = lanes.length > 0 ? s.laneHeaderSize : 0;
  const dockAlongByEdgeEnd = new Map<string, number>();
  const gutterEscapeCount = new Map<string, number>();

  const directDockBuckets = new Map<string, CorridorEndPlan[]>();
  const endPlans = new Map<string, { readonly startBypass: boolean; readonly endBypass: boolean }>();
  for (const item of allCorridorAssignments) {
    const r1 = stepRects.get(item.edge.from)!;
    const r2 = stepRects.get(item.edge.to)!;
    const c1Along = lr ? r1.x + r1.width / 2 : r1.y + r1.height / 2;
    const c1Cross = item.side === "low" ? (lr ? r1.y : r1.x) : (lr ? r1.y + r1.height : r1.x + r1.width);
    const c2Along = lr ? r2.x + r2.width / 2 : r2.y + r2.height / 2;
    const c2Cross = item.side === "low" ? (lr ? r2.y : r2.x) : (lr ? r2.y + r2.height : r2.x + r2.width);
    const startBypass = isCrossLegBlocked(c1Along, c1Cross, item.corridorPos, item.edge.from);
    const endBypass = isCrossLegBlocked(c2Along, c2Cross, item.corridorPos, item.edge.to);
    endPlans.set(item.edge.id, { startBypass, endBypass });
    if (!startBypass) {
      const k = `${item.edge.from}\n${item.side}`;
      (directDockBuckets.get(k) ?? directDockBuckets.set(k, []).get(k)!).push({
        item,
        isIncoming: false,
        stepId: item.edge.from,
        gutterBypass: false,
      });
    }
    if (!endBypass) {
      const k = `${item.edge.to}\n${item.side}`;
      (directDockBuckets.get(k) ?? directDockBuckets.set(k, []).get(k)!).push({
        item,
        isIncoming: true,
        stepId: item.edge.to,
        gutterBypass: false,
      });
    }
  }

  // Allocate distinct, crossing-free dock along-coordinates for every (step, side) bucket.
  for (const list of directDockBuckets.values()) {
    list.sort((a, b) => {
      if (a.isIncoming !== b.isIncoming) return a.isIncoming ? 1 : -1;
      const tDiff = a.isIncoming
        ? b.item.trackIndex - a.item.trackIndex
        : a.item.trackIndex - b.item.trackIndex;
      return tDiff || byCodeUnit(a.item.edge.id, b.item.edge.id);
    });
    const rect = stepRects.get(list[0]!.stepId)!;
    const alongStart = lr ? rect.x : rect.y;
    const alongSpan = lr ? rect.width : rect.height;
    const center = alongStart + alongSpan / 2;
    const spacing = list.length <= 1 ? 0 : Math.min(s.parallelOffset, Math.max(4, (alongSpan - 24) / (list.length - 1)));
    list.forEach((plan, idx) => {
      const pos = center + (idx - (list.length - 1) / 2) * spacing;
      dockAlongByEdgeEnd.set(`${plan.item.edge.id}\n${plan.isIncoming ? "to" : "from"}`, pos);
    });
  }

  for (const item of allCorridorAssignments) {
    const { edge, side, corridorPos } = item;
    const r1 = stepRects.get(edge.from)!;
    const r2 = stepRects.get(edge.to)!;
    const { startBypass, endBypass } = endPlans.get(edge.id)!;
    const rFrom = ranked.rankOf.get(edge.from) ?? 0;
    const rTo = ranked.rankOf.get(edge.to) ?? 0;

    const makePoint = (along: number, cross: number): Vec2 => (lr ? { x: along, y: cross } : { x: cross, y: along });
    const stepCrossBounds = (rect: Rect) =>
      lr ? { start: rect.y, size: rect.height } : { start: rect.x, size: rect.width };
    const stepAlongBounds = (rect: Rect) =>
      lr ? { start: rect.x, size: rect.width } : { start: rect.y, size: rect.height };

    const b1Cross = stepCrossBounds(r1);
    const b2Cross = stepCrossBounds(r2);
    const b1Along = stepAlongBounds(r1);
    const b2Along = stepAlongBounds(r2);

    const nextEscapeIdx = (key: string): number => {
      const cur = gutterEscapeCount.get(key) ?? 0;
      gutterEscapeCount.set(key, cur + 1);
      return cur;
    };

    const pts: Vec2[] = [];
    if (startBypass && rFrom > 0) {
      const esc = nextEscapeIdx(`${edge.from}\nfrom`);
      const crossDir = side === "low" ? -1 : 1;
      const dockCross = b1Cross.start + b1Cross.size / 2 + crossDir * Math.min(b1Cross.size * 0.3, 8 + esc * 6);
      const gutterAlong = alongOrigin + rankAlongPos[rFrom]! - rankGaps[rFrom - 1]! * Math.max(0.15, 0.25 - esc * 0.05);
      pts.push(makePoint(b1Along.start, dockCross), makePoint(gutterAlong, dockCross), makePoint(gutterAlong, corridorPos));
    } else {
      const startAlong = dockAlongByEdgeEnd.get(`${edge.id}\nfrom`) ?? b1Along.start + b1Along.size / 2;
      const startCross = side === "low" ? b1Cross.start : b1Cross.start + b1Cross.size;
      pts.push(makePoint(startAlong, startCross), makePoint(startAlong, corridorPos));
    }

    if (endBypass && rTo + 1 < rankCount) {
      const esc = nextEscapeIdx(`${edge.to}\nto`);
      const crossDir = side === "low" ? -1 : 1;
      const dockCross = b2Cross.start + b2Cross.size / 2 + crossDir * Math.min(b2Cross.size * 0.3, 8 + esc * 6);
      const gutterAlong = alongOrigin + rankAlongPos[rTo]! + rankAlongSize[rTo]! + rankGaps[rTo]! * Math.max(0.15, 0.25 - esc * 0.05);
      pts.push(makePoint(gutterAlong, corridorPos), makePoint(gutterAlong, dockCross), makePoint(b2Along.start + b2Along.size, dockCross));
    } else {
      const endAlong = dockAlongByEdgeEnd.get(`${edge.id}\nto`) ?? b2Along.start + b2Along.size / 2;
      const endCross = side === "low" ? b2Cross.start : b2Cross.start + b2Cross.size;
      pts.push(makePoint(endAlong, corridorPos), makePoint(endAlong, endCross));
    }

    waypointsByRelation.set(edge.id, pts);
  }

  selfLoops.forEach((edge, idx) => {
    const r1 = stepRects.get(edge.from)!;
    const out = s.corridorGap + idx * 12;
    if (lr) {
      const startDock: Vec2 = { x: r1.x + r1.width * 0.75, y: r1.y };
      const endDock: Vec2 = { x: r1.x + r1.width * 0.25, y: r1.y };
      const topY = r1.y - out;
      minCross = Math.min(minCross, topY);
      waypointsByRelation.set(edge.id, [startDock, { x: startDock.x, y: topY }, { x: endDock.x, y: topY }, endDock]);
    } else {
      const startDock: Vec2 = { x: r1.x + r1.width, y: r1.y + r1.height * 0.75 };
      const endDock: Vec2 = { x: r1.x + r1.width, y: r1.y + r1.height * 0.25 };
      const rightX = r1.x + r1.width + out;
      maxCross = Math.max(maxCross, rightX);
      waypointsByRelation.set(edge.id, [startDock, { x: rightX, y: startDock.y }, { x: rightX, y: endDock.y }, endDock]);
    }
  });

  // Shift cross-axis coordinates if low-side corridor extended into negative values.
  const crossShift = minCross < 0 ? -minCross : 0;
  if (crossShift > 0) {
    for (const [id, rect] of stepRects) {
      stepRects.set(id, lr ? { ...rect, y: rect.y + crossShift } : { ...rect, x: rect.x + crossShift });
    }
    for (const [id, rect] of laneRects) {
      laneRects.set(id, lr ? { ...rect, y: rect.y + crossShift } : { ...rect, x: rect.x + crossShift });
    }
    for (const [id, pts] of waypointsByRelation) {
      waypointsByRelation.set(
        id,
        pts.map((pt) => (lr ? { x: pt.x, y: pt.y + crossShift } : { x: pt.x + crossShift, y: pt.y })),
      );
    }
  }

  const alongExtent = (lanes.length > 0 ? s.laneHeaderSize + s.lanePadding : 0) + totalAlong;
  const crossExtent = maxCross - minCross;
  return {
    direction,
    stepRects,
    laneRects,
    waypointsByRelation,
    width: lr ? alongExtent : crossExtent,
    height: lr ? crossExtent : alongExtent,
    bandWidth: mainCrossExtent,
  };
}

/** Deterministic single-level process flow layout executing `diagram-notation@1` and rule `P-R1`. */
export function layoutProcess(
  document: SemanticDocument,
  options: LayoutOptions,
  source?: ViewDocument,
): LayoutResult {
  const diagnostics = validateDocument(document, {
    registry: options.registry,
    ...(options.bindings ? { bindings: options.bindings } : {}),
  });
  if (diagnostics.some((d) => d.severity === "error")) {
    return refusedLayout(
      [{ code: "document-invalid", path: "document", message: "Invalid process document" }],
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

  const profileId = document.profileRefs[0] === DATAFLOW_PROFILE_ID ? DATAFLOW_PROFILE_ID : PROCESS_PROFILE_ID;
  const isDataflow = profileId === DATAFLOW_PROFILE_ID;
  const profile = options.registry.get(profileId);
  // `profileId` here is only ever `process@1` or `dataflow@1` (both
  // `diagram-notation@1`); the explicit per-profile call keeps the overloads
  // on the V1 block instead of the V1|V2 union.
  const notationBlock = isDataflow
    ? notationForProfile(DATAFLOW_PROFILE_ID)
    : notationForProfile(PROCESS_PROFILE_ID);
  if (profile === undefined || notationBlock === undefined) {
    return refusedLayout([
      { code: "entity-profile-unsupported", path: "profileRefs", message: `${profileId} profile not registered` },
    ]);
  }

  const resolvedNotation = resolveNotation(notationBlock, profile, document);
  const flowExt = parseProcessFlowExtension(document);

  const entities = Object.values(document.entities).sort((a, b) => byCodeUnit(a.id, b.id));
  const steps: Entity[] = [];
  const lanes: Entity[] = [];
  for (const entity of entities) {
    const resolved = resolvedNotation.entities[entity.id] as ResolvedNotationEntity | undefined;
    if (resolved?.role === "lane") lanes.push(entity);
    else steps.push(entity);
  }

  const laneOfStep = new Map<EntityRef, EntityRef>();
  const edges: ProcessEdge[] = [];
  for (const relation of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    const resolvedRel = resolvedNotation.relations[relation.id] as ResolvedNotationRelation | undefined;
    if (resolvedRel?.encoding === "containment") {
      const laneEnd = relation.endpoints.find((ep) => ep.role === "lane" || ep.role === "stage")?.target as
        | EntityRef
        | undefined;
      const stepEnd = relation.endpoints.find((ep) => ep.role === "step" || ep.role === "node")?.target as
        | EntityRef
        | undefined;
      if (laneEnd !== undefined && stepEnd !== undefined) laneOfStep.set(stepEnd, laneEnd);
      continue;
    }
    const from = relation.endpoints.find((ep) => ep.role === "source")?.target as EntityRef | undefined;
    const to = relation.endpoints.find((ep) => ep.role === "target")?.target as EntityRef | undefined;
    if (from === undefined || to === undefined) continue;
    const kind = attrEnum(relation, "kind");
    const emphasis = attrEnum(relation, "emphasis") === "emphasis" ? "emphasis" : "default";
    const label = attrText(relation, "label");
    edges.push({
      id: relation.id,
      relation,
      from,
      to,
      provisional: resolvedRel?.provisional === true || kind === "exception",
      emphasis,
      ...(label === undefined ? {} : { label }),
    });
  }

  const boxes = new Map<EntityRef, MeasuredProcessStepBox>();
  for (const step of steps) {
    const title = attrText(step, "name") ?? step.id;
    const subtitle = attrText(step, "subtitle") ?? (isDataflow ? attrText(step, "format") : undefined);
    boxes.set(step.id, isDataflow ? measureProcessStepBox(title, subtitle, false, options.measureLines) : measureProcessCardBox(title, subtitle, options.measureLines));
  }
  /** The same `process@1` cards re-measured at one width band (`idealWidth`). */
  const cardBoxesAt = (idealWidth: number): Map<EntityRef, MeasuredProcessStepBox> => {
    const cardBoxes = new Map<EntityRef, MeasuredProcessStepBox>();
    for (const step of steps) {
      cardBoxes.set(step.id, measureProcessCardBox(attrText(step, "name") ?? step.id, attrText(step, "subtitle"), options.measureLines, idealWidth));
    }
    return cardBoxes;
  };

  const cycleBroken = breakCyclesDfs(steps, edges, resolvedNotation.entities);
  const ranked = rankAndOrderForwardGraph(
    steps.map((s) => s.id),
    cycleBroken.forwardEdges,
  );

  // Stage lanes: one horizontal band per declared stage, steps ranked inside
  // their lane, lanes stacked along the flow. Uses compact stage geometry for
  // every laned flow except explicitly authored TB, so the 14-step flows fit
  // 1280px at zoom 1 with horizontal bands instead of a diagonal staircase.
  // Unlaned flows and explicitly authored TB keep the legacy single-level
  // geometry (REQ-R7-28).
  const useStageLanes = lanes.length > 0 && flowExt?.direction !== "TB";
  if (useStageLanes) {
    const placed = buildStageGeometryLR(
      steps,
      lanes,
      laneOfStep,
      ranked,
      boxes,
      cycleBroken.forwardEdges,
      cycleBroken.backEdges,
      cycleBroken.selfLoops,
    );
    return finishProcessLayout(document, options, source, steps, lanes, edges, placed, "left-to-right", resolvedNotation, isDataflow);
  }

  // Rule P-R1: keep LR when B_lr <= targetWidth (or explicitly authored), else switch to TB.
  const lrGeometry = buildGeometryForDirection(
    "left-to-right",
    steps,
    lanes,
    laneOfStep,
    ranked,
    boxes,
    cycleBroken.forwardEdges,
    cycleBroken.backEdges,
    cycleBroken.selfLoops,
    options.measureLines,
    !isDataflow,
  );
  const chosenDirection: FlowDirection =
    flowExt?.direction === "LR"
      ? "left-to-right"
      : flowExt?.direction === "TB"
        ? "top-to-bottom"
        : lrGeometry.width <= options.targetWidth
          ? "left-to-right"
          : "top-to-bottom";

  // Focus interim fix: an unlaned `process@1` flow that does not fit in one
  // row wraps its ranks onto rows (a phone holds one rank per row) and routes
  // every edge from its own endpoints, instead of the legacy vertical restack
  // that merged branches into one chain. Authored `LR` and `TB` directions,
  // lanes and dataflow keep their historical geometry.
  // Wrapping applies to the phone width and to a wide reading column (>= 900 px,
  // the Focus wide variant); the mid range keeps rule P-R1 (switch to TB) as pinned.
  const wrapEligible =
    !isDataflow &&
    lanes.length === 0 &&
    steps.length > 0 &&
    flowExt?.direction !== "LR" &&
    // Default OFF: only a host that asks (the Focus dossier path) gets the wrapped
    // layout; every other consumer keeps the historical geometry byte for byte.
    options.processRowWrap === true &&
    (options.targetWidth <= 390 || options.targetWidth >= PROCESS_WRAP_MIN_WIDTH);
  if (wrapEligible && lrGeometry.width > options.targetWidth) {
    const narrowTarget = options.targetWidth <= 390;
    const stackedTb =
      flowExt?.direction === "TB" || narrowTarget
        ? buildGeometryForDirection("top-to-bottom", steps, lanes, laneOfStep, ranked, boxes, cycleBroken.forwardEdges, cycleBroken.backEdges, cycleBroken.selfLoops, options.measureLines, !isDataflow)
        : undefined;
    // A phone column must keep `NARROW_LABEL_RESERVE` free beside the boxes:
    // a stacked TB band that only fits by eating that gutter has no room for the
    // routes and labels between its boxes, so the flow wraps instead.
    const fitsColumn = (geometry: PlacedGeometry): boolean =>
      narrowTarget ? geometry.width + NARROW_LABEL_RESERVE <= options.targetWidth : geometry.width <= options.targetWidth;
    const keepTb = stackedTb !== undefined && (flowExt?.direction === "TB" ? !narrowTarget || fitsColumn(stackedTb) : fitsColumn(stackedTb));
    if (flowExt?.direction === "TB" && !narrowTarget) {
      // authored TB at a wide target keeps the authored geometry
    } else if (keepTb) {
      return finishProcessLayout(document, options, source, steps, lanes, edges, stackedTb!, "top-to-bottom", resolvedNotation, isDataflow);
    } else {
      const wrapped = wrapProcessGeometry(steps, ranked, boxes, edges, cycleBroken, resolvedNotation.entities, options, !isDataflow);
      return finishProcessLayout(document, options, source, steps, lanes, edges, wrapped, wrapped.direction, resolvedNotation, isDataflow);
    }
  }

  const placed =
    chosenDirection === "left-to-right"
      ? lrGeometry
      : buildGeometryForDirection(
          "top-to-bottom",
          steps,
          lanes,
          laneOfStep,
          ranked,
          boxes,
          cycleBroken.forwardEdges,
          cycleBroken.backEdges,
          cycleBroken.selfLoops,
          options.measureLines,
          !isDataflow,
        );

  // F2: a TB layout wider than the phone target stacks lanes/chains instead
  // of reporting a ~990 px viewBox at 390 px. Wide keeps the authored TB.
  // The route-and-label gutter (`NARROW_LABEL_RESERVE`) never decides this on
  // its own: two 160 px cards fit a 390 px column (344 px) and keep their branch
  // routing, while stacking them into one reading column merges the branches
  // into a chain and drags every skip edge across the card in between. Only a
  // band that does not fit its target stacks — that is what stacking is for.
  // The test is the band (`bandWidth`), never the frame: a back-edge corridor
  // or a lateral lane widens the frame past the target while the siblings still
  // fit their band, and restacking them then merges the branches for free.
  // The narrowest 16:9 card is spent before the band is: a two-branch diamond
  // whose 160 px siblings overflow a 320 px column (160 + 24 + 160 = 344) still
  // sits two-up at `PROCESS_CARD_BOUNDS.minWidth` (144 + 24 + 144 = 312), and
  // one reading column would chain the branches, fold both bypass routes into
  // one lane and grow every arrowhead that lands on a half-length last run.
  if (
    chosenDirection === "top-to-bottom" &&
    options.targetWidth <= 390 &&
    (placed.bandWidth ?? placed.width) > options.targetWidth
  ) {
    const narrowed = isDataflow
      ? undefined
      : buildGeometryForDirection(
          "top-to-bottom",
          steps,
          lanes,
          laneOfStep,
          ranked,
          cardBoxesAt(PROCESS_CARD_BOUNDS.minWidth),
          cycleBroken.forwardEdges,
          cycleBroken.backEdges,
          cycleBroken.selfLoops,
          options.measureLines,
          true,
        );
    if (narrowed !== undefined && (narrowed.bandWidth ?? narrowed.width) <= options.targetWidth) {
      return finishProcessLayout(document, options, source, steps, lanes, edges, narrowed, chosenDirection, resolvedNotation, isDataflow);
    }
    const stacked = stackProcessNarrow(
      steps,
      lanes,
      laneOfStep,
      boxes,
      [...cycleBroken.forwardEdges, ...cycleBroken.backEdges],
      ranked.rankOf,
    );
    return finishProcessLayout(document, options, source, steps, lanes, edges, stacked, chosenDirection, resolvedNotation, isDataflow);
  }
  return finishProcessLayout(document, options, source, steps, lanes, edges, placed, chosenDirection, resolvedNotation, isDataflow);
}

function wrapProcessGeometry(
  steps: readonly Entity[],
  ranked: RankedGraph,
  boxes: ReadonlyMap<EntityRef, MeasuredProcessStepBox>,
  edges: readonly ProcessEdge[],
  cycleBroken: CycleBreakResult,
  resolvedEntities: Readonly<Record<string, ResolvedNotationEntity | undefined>>,
  options: LayoutOptions,
  cardRatio: boolean,
): PlacedGeometry {
  const metrics = options.metrics?.labelMargin ?? 4;
  // Flow edge labels paint at 12 px against the 18 px measurement base.
  const measureLabel =
    options.measureLines === undefined
      ? undefined
      : scaleEdgeLabelMeasurer(options.measureLines, options.metrics?.edgeLabelSize ?? 12, 18);
  const backIds = new Set(cycleBroken.backEdges.map((edge) => edge.id));
  const labelSize = (edge: ProcessEdge): { width: number; height: number } | undefined => {
    if (edge.label === undefined) return undefined;
    const size =
      measureLabel === undefined
        ? { width: approxTextWidth(edge.label, 12) + 8, height: 18.7 }
        : measureLabel({ text: edge.label, role: "edge-label", availableWidth: 400, allocatedLines: 1, folded: false });
    return { width: size.width, height: size.height };
  };
  const wrapEdges = edges
    .filter((edge) => edge.from !== edge.to && boxes.has(edge.from) && boxes.has(edge.to))
    .map((edge) => {
      const size = labelSize(edge);
      return {
        id: edge.id,
        from: edge.from as string,
        to: edge.to as string,
        back: backIds.has(edge.id),
        ...(size === undefined ? {} : { label: size }),
      };
    });
  const out = layoutWrappedProcess({
    steps: steps.map((step) => {
      const box = boxes.get(step.id)!;
      const variant = resolvedEntities[step.id]?.variant as string | undefined;
      return {
        id: step.id as string,
        width: box.width,
        height: box.height,
        centreSidesOnly: !(variant === undefined || variant === "task" || variant === "subprocess"),
        cardRatio,
      };
    }),
    ranks: ranked.ranks.map((rank) => rank.filter((id) => !ranked.dummies.has(id))),
    edges: wrapEdges,
    selfLoops: cycleBroken.selfLoops
      .filter((edge) => boxes.has(edge.from))
      .map((edge) => {
        const size = labelSize(edge);
        return { id: edge.id, from: edge.from as string, ...(size === undefined ? {} : { label: size }) };
      }),
    targetWidth: options.targetWidth,
    labelMargin: metrics,
  });
  const stepRects = new Map<EntityRef, Rect>();
  for (const [id, rect] of out.rects) stepRects.set(id as EntityRef, rect);
  return {
    direction: out.multiColumn ? "left-to-right" : "top-to-bottom",
    stepRects,
    laneRects: new Map(),
    waypointsByRelation: out.routes,
    width: out.width,
    height: out.height,
    labelBoxesByRelation: out.labels,
    unplacedLabels: out.unplacedLabels,
    unroutedEdges: out.unroutedEdges,
    labelBudgetExceededLabels: out.labelBudgetExceededLabels,
    gridBudgetExceeded: out.gridBudgetExceeded,
  };
}

function finishProcessLayout(
  document: SemanticDocument,
  options: LayoutOptions,
  source: ViewDocument | undefined,
  steps: readonly Entity[],
  lanes: readonly Entity[],
  edges: readonly ProcessEdge[],
  placed: PlacedGeometry,
  chosenDirection: FlowDirection,
  resolvedNotation: { readonly relations: Readonly<Record<string, ResolvedNotationRelation | undefined>> },
  isDataflow: boolean,
): LayoutResult {
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  const stepOccIdByEntity = new Map<EntityRef, OccurrenceRef>();
  for (const lane of lanes) {
    const occId =
      Object.values(source?.entityOccurrences ?? {}).find((o) => o.entity === lane.id)?.id ??
      occurrenceRef(`e.${lane.id.slice(lane.id.indexOf(":") + 1)}`);
    const rect = placed.laneRects.get(lane.id) ?? { x: 0, y: 0, width: 140, height: 60 };
    entityOccurrences[occId] = { id: occId, entity: lane.id, geometry: rect, z: -1 };
  }
  for (const step of steps) {
    const occId =
      Object.values(source?.entityOccurrences ?? {}).find((o) => o.entity === step.id)?.id ??
      occurrenceRef(`e.${step.id.slice(step.id.indexOf(":") + 1)}`);
    stepOccIdByEntity.set(step.id, occId);
    const rect = placed.stepRects.get(step.id) ?? { x: 0, y: 0, width: PROCESS_BOX_BOUNDS.minWidth, height: PROCESS_BOX_BOUNDS.minHeight };
    entityOccurrences[occId] = { id: occId, entity: step.id, geometry: rect };
  }

  const relationOccurrences: Record<string, RelationOccurrence> = {};
  const labelBoxes: Record<string, Rect> = {};
  const unplacedOccurrences: string[] = [];
  const unroutedOccurrences: string[] = [];
  const labelBudgetOccurrences: string[] = [];
  for (const edge of edges) {
    const occId =
      Object.values(source?.relationOccurrences ?? {}).find((o) => o.relation === edge.id)?.id ??
      occurrenceRef(`r.${edge.id.slice(edge.id.indexOf(":") + 1)}`);
    const ownBox = placed.labelBoxesByRelation?.get(edge.id);
    if (ownBox !== undefined) labelBoxes[occId] = ownBox;
    if (placed.unplacedLabels?.includes(edge.id) === true) unplacedOccurrences.push(occId);
    if (placed.unroutedEdges?.includes(edge.id) === true) unroutedOccurrences.push(occId);
    if (placed.labelBudgetExceededLabels?.includes(edge.id) === true) labelBudgetOccurrences.push(occId);
    const fromOcc = stepOccIdByEntity.get(edge.from)!;
    const toOcc = stepOccIdByEntity.get(edge.to)!;
    const resolvedRel = resolvedNotation.relations[edge.id];
    const waypoints = placed.waypointsByRelation.get(edge.id) ?? [];
    relationOccurrences[occId] = {
      id: occId,
      relation: edge.relation.id,
      endpoints: [
        { role: "source", occurrence: fromOcc },
        { role: "target", occurrence: toOcc },
      ],
      waypoints,
      strokeStyle: edge.provisional ? "dashed" : "solid",
      arrowhead: resolvedRel?.ends === "none" ? "none" : "arrow",
      ...(edge.emphasis === "emphasis" ? { emphasis: "emphasis" } : {}),
    };
  }

  // An unrouted relation is never reported as laid out: the result is
  // refused, one explicit refusal per unrouted relation, so no renderer can
  // reconstruct a missing route (empty waypoints would draw endpoint-to-
  // endpoint). Wrapped-layout path only: legacy geometries never set
  // `unroutedEdges`. The Focus path already refuses on this diagnostic.
  if (unroutedOccurrences.length > 0) {
    const gridNote = placed.gridBudgetExceeded === true ? " (mandatory routing grid exceeds the hard node cap)" : "";
    return refusedLayout(
      unroutedOccurrences.map((occId) => ({
        code: "route-obstructed" as const,
        path: `relationOccurrences.${occId}`,
        refs: [occId],
        message: `no valid route (ports, obstacles or routing budget) for ${occId}${gridNote}`,
      })),
    );
  }

  const view = {
    ...createView({
      viewId: options.viewId ?? source?.viewId ?? viewRef(isDataflow ? "dataflow" : "process"),
      semanticDocumentId: document.documentId,
      revision: document.revision,
    }),
    entityOccurrences,
    relationOccurrences,
  };

  const width = Math.max(1, placed.width);
  const height = Math.max(1, placed.height);
  const zoom = Math.min(1, options.targetWidth / width);
  const budgetSet = new Set(labelBudgetOccurrences);
  const warnings: LayoutWarning[] = [
    ...unplacedOccurrences
      .filter((occId) => !budgetSet.has(occId))
      .map((occId) => ({
        code: "label-unplaced" as const,
        refs: [occId],
        message: `no segment holds the label of ${occId}`,
      })),
    ...labelBudgetOccurrences.map((occId) => ({
      code: "label-budget-exhausted" as const,
      refs: [occId],
      message: `label placement budget exhausted before a segment held the label of ${occId}`,
    })),
  ];

  return {
    status: "laid-out",
    view,
    fit: {
      direction: chosenDirection,
      width,
      height,
      zoom,
      pans: width * zoom > options.targetWidth + 0.5,
      phone: options.targetWidth <= 390,
    },
    warnings,
    ...(placed.labelBoxesByRelation === undefined ? {} : { labelBoxes }),
    orientations: { root: chosenDirection === "left-to-right" ? "columns" : "rows" },
  };
}

/** Derive deterministic topological step numbers (`1`, `2`, `2a`, `2b`, ...) for a `process@1` document. */
export function computeProcessStepNumbers(
  document: SemanticDocument,
  steps: readonly Entity[],
): ReadonlyMap<EntityRef, string> {
  const profileNotation = notationForProfile(PROCESS_PROFILE_ID);
  const edges: ProcessEdge[] = [];
  const resolvedEntities: Record<string, ResolvedNotationEntity> = {};
  for (const step of steps) {
    const kind = attrEnum(step, "kind");
    resolvedEntities[step.id] = {
      role: "flow-node",
      nature: "activity",
      variant: (kind as ResolvedNotationEntity["variant"]) ?? "task",
    };
  }
  for (const rel of Object.values(document.relations).sort((a, b) => byCodeUnit(a.id, b.id))) {
    if (rel.type !== "transition") continue;
    const from = rel.endpoints.find((e) => e.role === "source")?.target as EntityRef | undefined;
    const to = rel.endpoints.find((e) => e.role === "target")?.target as EntityRef | undefined;
    if (!from || !to) continue;
    const kind = attrEnum(rel, "kind");
    const provisional =
      profileNotation !== undefined &&
      kind !== undefined &&
      kind === "retry";
    edges.push({
      id: rel.id,
      relation: rel,
      from,
      to,
      provisional: provisional || kind === "exception",
      emphasis: "default",
    });
  }
  const broken = breakCyclesDfs(steps, edges, resolvedEntities);
  const ranked = rankAndOrderForwardGraph(steps.map((s) => s.id), broken.forwardEdges);
  const numbers = new Map<EntityRef, string>();
  ranked.ranks.forEach((rank, rankIdx) => {
    const realIds = rank.filter((id) => !ranked.dummies.has(id)) as EntityRef[];
    realIds.forEach((id, pos) => {
      const step = document.entities[id];
      const authored = step ? attrText(step, "stepNumber") : undefined;
      if (authored !== undefined) {
        numbers.set(id, authored);
      } else if (realIds.length === 1) {
        numbers.set(id, String(rankIdx + 1));
      } else {
        const suffix = pos < 26 ? String.fromCharCode(97 + pos) : `.${pos + 1}`;
        numbers.set(id, `${rankIdx + 1}${suffix}`);
      }
    });
  });
  return numbers;
}
