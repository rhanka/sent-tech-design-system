import { DIAGRAM_SCENE_SPACING as spacing } from './spacing.generated.js';
/**
 * Fixed footprints and the measurement API (M3 §4.6.1/§4.6.2/§4.6.4).
 *
 * The engine holds no font metric and no DOM: text measurement is injected
 * through `LineMeasurer`, and the returned `LineLayout` is the shared result
 * that layout and rendering both consume. Layout never alters text; overflow
 * is reported, never truncated, clipped or ellipsised.
 */
import type { EntityRef, OccurrenceRef } from "@sentropic/diagram-core";

import type { TextRole } from "./types.js";

declare const __ST_FOCUS_DOSSIER__: boolean;

export type { TextRole };

/** Fixed card footprint, card pixels at zoom 1 (M3 §4.6.1). */
export const FIXED_CARD_WIDTH = 460;
export const FIXED_CARD_HEIGHT = 200;
/** Legend-key fixed height; its width follows the legend inner width. */
export const LEGEND_KEY_HEIGHT = 64;
/** Content insets on all four sides of an expanded box. */
export const CONTENT_INSET = spacing.containerPadding;
/** Rule gaps of the frozen spacing values. */
export const RULE_GAP = 4;
/** Subtitle to rule gap inside an expanded header band. */
export const SUBTITLE_TO_RULE_GAP = 4;
/** Rule to first-child gap inside an expanded box. */
export const RULE_TO_FIRST_CHILD_GAP = spacing.containerPadding;
/** Last-child to bottom gap inside an expanded box. */
export const LAST_CHILD_TO_BOTTOM_GAP = spacing.containerPadding;
/** Fold-control reservation reducing title/kicker width when `toggle`.
 *  66 px: the hrpn header's inline-end room for the +/− control
 *  (tints.css `header { padding-right: 66px }`), shared with
 *  `CARD_GEOMETRY.toggleAllocation` / `ZONE_GEOMETRY.toggleAllocation`. */
export const TOGGLE_ALLOCATION = 66;
/** Swatch reservation reducing a legend-key label width. */
export const SWATCH_ALLOCATION = 32;
/** Probing width for the unwrapped header width of §4.6.2 order (a). */
export const UNWRAPPED_PROBE_WIDTH = 100000;

export interface FootprintDecl {
  readonly width: number;
  readonly height: number;
  readonly fixedAxes: "both" | "height" | "none";
}

export interface MeasureRequest {
  readonly text: string;
  readonly role: TextRole;
  /** Available wrapping width in card pixels for this slot in this entity state. */
  readonly availableWidth: number;
  /** Allocated lines for this slot in this state; overflow is lines beyond this count. */
  readonly allocatedLines: number;
  /** True when the slot belongs to a collapsed (card-form) occurrence. */
  readonly folded: boolean;
}

export interface LineLayout {
  readonly lines: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly overflow: boolean;
}

export type LineMeasurer = ((request: MeasureRequest) => LineLayout) & {
  readonly version?: string;
  /** @internal Worker measurement batches stop before publishing speculative geometry. */
  readonly checkpoint?: () => void;
};

const edgeLabelPieces = (text: string) => text.match(/[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu) ?? [];

export function preservesEdgeLabelWords(text: string, lines: readonly string[]): boolean {
  return edgeLabelPieces(text).join(" ") === lines.flatMap(edgeLabelPieces).join(" ");
}

/** Enumerate distinct wraps in allocation order. */
export function edgeLabelWraps(text: string, widths: readonly number[], allocatedLines: number,
  measure: LineMeasurer, wholeWords: boolean, maxLines = Infinity,
) {
  const wraps = new Map<string, LineLayout>();
  for (const availableWidth of widths) {
    const request = { text, role: "edge-label" as const, folded: false, availableWidth, allocatedLines };
    const layout = wholeWords ? measureWholeEdgeLabel(measure, request) : measure(request);
    const key = layout.lines.join("\n");
    if (layout.lines.length <= maxLines && !wraps.has(key)) wraps.set(key, layout);
  }
  return [...wraps.values()];
}

/** Wrap on whitespace, using measured advances for seating and painting. */
export function spaceWrappedLabel(text: string, width: number, measure: LineMeasurer): LineLayout {
  const probe = (line: string) => measure({
    text: line, role: "edge-label", folded: false, availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1,
  });
  const words = text.trim().split(/\s+/u);
  const lines: string[] = [];
  let current = words[0]!;
  for (const word of words.slice(1)) {
    const candidate = current + " " + word;
    if (probe(candidate).width <= width) current = candidate;
    else { lines.push(current); current = word; }
  }
  lines.push(current);
  const metrics = lines.map(probe);
  const measuredWidth = Math.max(0, ...metrics.map(line => line.width));
  return { lines, width: measuredWidth, height: metrics.reduce((height, line) => height + line.height, 0),
    overflow: measuredWidth > width };
}

/** Sizes used by the grid, the router and the final on-shaft sweep.
 * Keep the text margin even at the narrowest whole-word wrap. */
export function architectureLabelOptions(text: string, measure: LineMeasurer, scale = 1) {
  const advances = new Map<string, LineLayout>();
  const probe: LineMeasurer = request => {
    let layout = advances.get(request.text);
    if (!layout) {
      layout = measure(request);
      advances.set(request.text, layout);
    }
    return layout;
  };
  const wraps = new Map<string, LineLayout>();
  for (const width of [Infinity, 320, 240, 180, 144, 120, 100, 80, 60, 0]) {
    const wrap = spaceWrappedLabel(text, width / scale, probe);
    wraps.set(wrap.lines.join("\n"), {
      ...wrap, width: (wrap.width * 1.09 + 20) * scale, height: (22 * wrap.lines.length + 8) * scale,
    });
  }
  return [...wraps.values()];
}

/** Keep the measurer's wrap unless it cuts an unbreakable piece. */
export function measureWholeEdgeLabel(measure: LineMeasurer, request: MeasureRequest): LineLayout {
  const layout = measure(request);
  const usable = (candidate: LineLayout) =>
    Number.isFinite(candidate.width) && preservesEdgeLabelWords(request.text, candidate.lines);
  if (usable(layout)) return layout;
  const measureAt = (availableWidth: number) => {
    const candidate = measure({ ...request, availableWidth });
    return usable(candidate) ? candidate : undefined;
  };

  const pieces = edgeLabelPieces(request.text);
  const measured = pieces.map(text => measure({ ...request, text, availableWidth: Infinity, allocatedLines: 1 }));
  const longest = measured.reduce((width, piece) => Math.max(width, piece.width), 0);
  // The standalone reader's pinned measurers report finite advances even
  // with an unbounded allocation. The fallback probes are for injected hosts.
  if ((typeof __ST_FOCUS_DOSSIER__ !== "undefined" && __ST_FOCUS_DOSSIER__) || Number.isFinite(longest)) {
    const width = Math.max(request.availableWidth, longest);
    // The card bridge scales widths in both directions. Leave one
    // floating-point tolerance when a piece exactly fills the allocation.
    return measureAt(width + width * Number.EPSILON * 4) ?? {
      lines: pieces,
      width: longest,
      height: measured.reduce((height, piece) => height + piece.height, 0),
      overflow: longest > request.availableWidth || pieces.length > request.allocatedLines,
    };
  }
  // Some injected measurers return the allocation as their width. Probe at
  // finite allocations when they cannot report an unbounded text advance.
  let width = Math.max(1, Number.isFinite(request.availableWidth) ? request.availableWidth : 1);
  for (let attempt = 0; attempt < 16; attempt++, width *= 2) {
    const wrapped = measureAt(width);
    if (wrapped) return wrapped;
  }
  return Number.isFinite(layout.width) ? layout : { ...layout, width: 0 };
}

/**
 * Scale an injected `LineMeasurer` for the `edge-label` role when a caller
 * overrides `metrics.edgeLabelSize` away from the default 18 px token size
 * (REQ-R7-11). Returns `measureLines` unchanged at the default size.
 */
export function scaleEdgeLabelMeasurer(
  measureLines: LineMeasurer,
  edgeLabelSize: number | undefined,
  baseSize: number = 18,
): LineMeasurer {
  if (
    edgeLabelSize === undefined ||
    !Number.isFinite(edgeLabelSize) ||
    edgeLabelSize <= 0 ||
    Math.abs(edgeLabelSize - baseSize) < 1e-9
  ) {
    return measureLines;
  }
  const scale = edgeLabelSize / baseSize;
  const scaled: LineMeasurer = (request: MeasureRequest): LineLayout => {
    if (request.role !== "edge-label") return measureLines(request);
    const availableWidth = Number.isFinite(request.availableWidth)
      ? request.availableWidth / scale
      : request.availableWidth;
    const measured = measureLines({ ...request, availableWidth });
    return {
      ...measured,
      width: measured.width * scale,
      height: measured.height * scale,
    };
  };
  return scaled;
}

export interface EntityMeasurementInput {
  readonly entity: EntityRef;
  readonly occurrence: OccurrenceRef;
  readonly effectiveType: string;
  readonly folded: boolean;
  readonly toggle: boolean;
  readonly slots: Readonly<Partial<Record<TextRole, string>>>;
  readonly availableWidth: number;
  readonly allocatedLines: Readonly<Partial<Record<TextRole, number>>>;
}

export interface SlotMeasurement {
  readonly occurrence: OccurrenceRef;
  readonly role: TextRole;
  readonly layout: LineLayout;
}

export interface HeaderMeasurement {
  readonly occurrence: OccurrenceRef;
  readonly kicker?: LineLayout;
  readonly title: LineLayout;
  readonly subtitle?: LineLayout;
  /**
   * Owner 02/12 (DS-DEFECTS D1): a container header's description — its
   * `body` then `detail` slots — wrapped under the title and never shortened.
   */
  readonly description?: LineLayout;
  readonly height: number;
  readonly overflow: boolean;
}

export interface MeasurementOverflow {
  readonly occurrence: OccurrenceRef;
  readonly slot: TextRole;
  readonly neededHeight: number;
  readonly allocatedHeight: number;
  readonly lines: number;
  readonly allocatedLines: number;
}

export interface LayoutMeasurements {
  readonly headers: readonly HeaderMeasurement[];
  readonly slots: readonly SlotMeasurement[];
  readonly overflows: readonly MeasurementOverflow[];
}

/** Frozen line allocation per slot (M3 §4.6.2). */
export const DEFAULT_ALLOCATED_LINES: Readonly<Record<TextRole, number>> = {
  kicker: 1,
  title: 2,
  body: 4,
  detail: 3,
  footer: 1,
  subtitle: 2,
  "legend-label": 2,
  "edge-label": 1,
  "flow-badge": 1,
};

/** Card inner width for a state: outer width minus content insets. */
export function innerWidthOf(outerWidth: number): number {
  return outerWidth - 2 * CONTENT_INSET;
}

/**
 * Header wrapping width for title/kicker: the card inner width, reduced by
 * the toggle allocation when a fold control is rendered (M3 §4.6.2).
 */
export function headerAvailableWidth(innerWidth: number, toggle: boolean): number {
  return toggle ? innerWidth - TOGGLE_ALLOCATION : innerWidth;
}

/**
 * Header band height consumed by placement (M3 §4.6.2/§4.6.3).
 *
 * Owner 02/12: a complete wrapper header also paints its description under
 * the subtitle, so the band reserves every description line with the same
 * gap the subtitle takes. A header without a description measures exactly
 * as before.
 */
export function headerBandHeight(
  kicker: LineLayout | undefined,
  title: LineLayout,
  subtitle: LineLayout | undefined,
  description?: LineLayout,
): number {
  let height = title.height;
  if (kicker !== undefined) height += RULE_GAP + kicker.height;
  if (subtitle !== undefined) height += SUBTITLE_TO_RULE_GAP + subtitle.height;
  if (description !== undefined) height += SUBTITLE_TO_RULE_GAP + description.height;
  return height;
}

/** Measure one header through the shared measurer (M3 §4.6.3 step 3). */
export function measureHeader(input: EntityMeasurementInput, measure: LineMeasurer): HeaderMeasurement {
  const allocated = (role: TextRole): number => input.allocatedLines[role] ?? DEFAULT_ALLOCATED_LINES[role];
  const at = (role: TextRole, text: string, availableWidth: number): LineLayout =>
    measure({ text, role, availableWidth, allocatedLines: allocated(role), folded: input.folded });
  const titleWidth = headerAvailableWidth(input.availableWidth, input.toggle);
  const kicker = input.slots.kicker === undefined ? undefined : at("kicker", input.slots.kicker, titleWidth);
  const title = at("title", input.slots.title ?? "", titleWidth);
  const subtitle =
    input.slots.subtitle === undefined ? undefined : at("subtitle", input.slots.subtitle, input.availableWidth);
  const descriptionText = [input.slots.body, input.slots.detail]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join("\n");
  // The description is never shortened: its line box counts every line.
  // Folded, it is the card body, not part of the header band.
  const description = descriptionText === "" || input.folded || !input.toggle ? undefined
    : at("subtitle", descriptionText, input.availableWidth);
  const height = headerBandHeight(kicker, title, subtitle, description);
  return {
    occurrence: input.occurrence,
    ...(kicker === undefined ? {} : { kicker }),
    title,
    ...(subtitle === undefined ? {} : { subtitle }),
    ...(description === undefined ? {} : { description }),
    height,
    overflow: (kicker?.overflow ?? false) || title.overflow || (subtitle?.overflow ?? false),
  };
}

/** Collect overflow outcomes for header slots (M3 §4.6.4). */
export function headerOverflows(
  input: EntityMeasurementInput,
  header: HeaderMeasurement,
  lineHeightOf: (role: TextRole) => number,
): MeasurementOverflow[] {
  const out: MeasurementOverflow[] = [];
  const entries: readonly (readonly [TextRole, LineLayout | undefined])[] = [
    ["kicker", header.kicker],
    ["title", header.title],
    ["subtitle", header.subtitle],
  ];
  for (const [role, layout] of entries) {
    if (layout === undefined || !layout.overflow) continue;
    const allocatedLines = input.allocatedLines[role] ?? DEFAULT_ALLOCATED_LINES[role];
    out.push({
      occurrence: header.occurrence,
      slot: role,
      neededHeight: layout.height,
      allocatedHeight: allocatedLines * lineHeightOf(role),
      lines: layout.lines.length,
      allocatedLines,
    });
  }
  return out;
}
