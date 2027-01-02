/**
 * Automatic link-style legend for `SceneModel` (DE-2, OWNER-ADDENDA ask 4).
 *
 * Inspects the visible connector styles actually drawn in the current fold
 * state, orders them in a fixed canonical order, and places a self-contained
 * legend strip anchored on an edge (right by default) outside the flow of
 * functional zones. Suppressed when there are no meaningful rows or when
 * `anchor === "none"`.
 *
 * Pure geometry and presentation data: zero DOM, zero framework dependencies.
 */
import {
  resolveArrowhead,
  resolveDashPattern,
  resolveLinkEmphasis,
  type CanonicalArrowheadKind,
  type LinkEmphasis,
  type RelationOccurrence,
  type RelationPresentation,
  type SemanticDocument,
  type StrokeStyle,
} from "@sentropic/diagram-core";

import { DEFAULT_EDGE_LABEL_SIZE } from "../camera.js";
import { expandRect, polylineIntersectsRect } from "../geometry.js";
import type { LineMeasurer } from "../layout/measure.js";
import type { LayoutMetrics } from "../layout/types.js";
import type { Rect, Vec2 } from "../transform.js";
import type { ArchimateHeadKind, ArchimateRelationSpec } from "./archimate-sparx.js";
import { resolveCategoryTokenToPaint } from "./categoryTone.js";
import { connectorDashArray, connectorMarkerKind, connectorStrokeWidth, LINK_EMPHASIS_STROKE, LINK_STROKE } from "./connectorStyle.js";
import { cardLineMeasurer } from "./diagramCardModel.js";
import { resolveSceneLabels } from "./diagramSceneLabels.js";

/** Supported locale codes for default legend labels. */
export type LegendLocale = "en" | "fr";

/** Entity mark kinds rendered inside the legend. */
export type LegendEntityMarkKind = "proposed" | "folded-zone";

/** Where the automatic link-style legend strip sits relative to the functional drawing. */
export type LinkLegendAnchor = "right" | "bottom" | "free-cell" | "auto" | "none";

/** Resolved anchor emitted on `SceneLinkLegend`, including H2 `"free-cell"` and DE3-L1b `"pocket"`. */
export type SceneLinkLegendAnchor = Exclude<LinkLegendAnchor, "none" | "auto"> | "pocket";

/** Sort orders for the basic connector styles. */
export const LINK_LEGEND_STROKE_ORDER: readonly StrokeStyle[] = Object.freeze([
  "solid",
  "dashed",
  "dotted",
]);

export const LINK_LEGEND_EMPHASIS_ORDER: readonly LinkEmphasis[] = Object.freeze([
  "default",
  "emphasis",
]);

export const LINK_LEGEND_ARROWHEAD_ORDER: readonly CanonicalArrowheadKind[] = Object.freeze([
  "arrow",
  "none",
]);

/** The 12 basic combinations used to probe legend labels and widths. */
export const ALL_LINK_LEGEND_STYLES: readonly (LinkLegendStyleKey & { readonly key: string })[] = Object.freeze(
  LINK_LEGEND_STROKE_ORDER.flatMap((strokeStyle) =>
    LINK_LEGEND_EMPHASIS_ORDER.flatMap((emphasis) =>
      LINK_LEGEND_ARROWHEAD_ORDER.map((arrowhead) =>
        Object.freeze({
          strokeStyle,
          arrowhead,
          emphasis,
          key: `${strokeStyle}:${arrowhead}:${emphasis}`,
        }),
      ),
    ),
  ),
);

/** World-unit geometry constants shared by SVG, Svelte and Vue renderers (DE3-L1b compact anatomy). */
export const LINK_LEGEND_GAP = 48;
export const LINK_LEGEND_PADDING = 12;
export const LINK_LEGEND_HEADER_HEIGHT = 24;
export const LINK_LEGEND_HEADER_GAP = 6;
export const LINK_LEGEND_SWATCH_WIDTH = 44;
export const LINK_LEGEND_SWATCH_HEIGHT = 16;
export const LINK_LEGEND_SWATCH_GAP = 10;
export const LINK_LEGEND_ROW_HEIGHT = 24;
export const LINK_LEGEND_ROW_GAP = 6;
export const LINK_LEGEND_MIN_WIDTH = 160;
export const LINK_LEGEND_CORNER_RADIUS = 8;
export const LINK_LEGEND_POCKET_CLEARANCE = 24;
export const LINK_LEGEND_FONT_SIZE = DEFAULT_EDGE_LABEL_SIZE;

export interface LinkLegendEdgeInput {
  readonly markers?: string;
  readonly directed?: boolean;
  readonly archimate?: ArchimateRelationSpec;
  readonly strokeStyle?: StrokeStyle;
  readonly arrowhead?: "arrow" | CanonicalArrowheadKind;
  readonly emphasis?: LinkEmphasis;
  /** Authored label shared by all links represented by this connector. */
  readonly authoredLabel?: string | undefined;
  readonly points?: readonly Vec2[];
}

export interface LinkLegendStyleKey {
  readonly strokeStyle: StrokeStyle;
  readonly arrowhead: CanonicalArrowheadKind;
  readonly emphasis: LinkEmphasis;
}

export interface LinkLegendEntry extends LinkLegendStyleKey {
  // ArchiMate uses its own notation key instead of a generic connector triple.
  /** Deterministic key: `<strokeStyle>:<arrowhead>:<emphasis>`. */
  readonly key: string;
  /** Human-readable label shown beside the sample swatch. */
  readonly label: string;
  /** Count of visible connectors using this style in the current fold state. */
  readonly count: number;
  /** Top offset of this row inside the legend box (world units). */
  readonly rowY: number;
  /** Height of this row inside the legend box (world units). */
  readonly rowHeight: number;
}

export interface LegendEntityMark {
  readonly kind: LegendEntityMarkKind;
  readonly label: string;
  readonly rowY: number;
  readonly rowHeight: number;
}

export interface AuthoredLegendKeySwatch {
  readonly fill: string;
  readonly stroke: string;
}

export interface AuthoredCombinedLegend {
  readonly entries: readonly LinkLegendEntry[];
  readonly entityMarks?: readonly LegendEntityMark[];
  readonly padding: number;
  readonly headerGap: number;
  readonly rowHeight: number;
  readonly rowGap: number;
  readonly swatchWidth: number;
  readonly swatchHeight: number;
  readonly swatchGap: number;
  readonly fontSize: number;
  readonly topOffset: number;
}

export interface SceneLinkLegend {
  /** Render after the viewport in CSS pixels, independently of pan and zoom. */
  readonly belowFrame?: true;
  readonly anchor: SceneLinkLegendAnchor;
  readonly title: string;
  /** Outer bounding rectangle in world coordinates, outside the functional flow or in an open pocket/cell. */
  readonly rect: Rect;
  /** Visible styles with labels in fixed canonical order. */
  readonly entries: readonly LinkLegendEntry[];
  /** Conditional entity marks (proposed status, folded `[+]` zone); omitted when none apply. */
  readonly entityMarks?: readonly LegendEntityMark[];
  readonly padding: number;
  readonly headerHeight: number;
  readonly headerGap: number;
  readonly rowHeight: number;
  readonly rowGap: number;
  readonly swatchWidth: number;
  readonly swatchHeight: number;
  readonly swatchGap: number;
  readonly fontSize: number;
}

export interface LinkLegendSwatchGeometry {
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly linePath: string;
  readonly arrowPath?: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dashArray?: string;
  readonly arrowFill?: string;
  readonly arrowStroke?: string;
  readonly arrowStrokeWidth?: number;
}

const EDGE_STROKE = LINK_STROKE;
const EMPHASIS_STROKE = LINK_EMPHASIS_STROKE;
const measureLegendFallback = cardLineMeasurer();

/** Stable canonical key for a connector style triple. */
export function linkStyleKey(style: LinkLegendStyleKey): string {
  return `${style.strokeStyle}:${style.arrowhead}:${style.emphasis}`;
}

/** Bundling, layout and paint must agree on the style behind a legend row. */
export function linkStyle(occurrence: RelationOccurrence, style?: RelationPresentation): LinkLegendStyleKey {
  return {
    strokeStyle: resolveDashPattern(occurrence.strokeStyle ?? style?.strokeStyle)?.style ?? "solid",
    arrowhead: resolveArrowhead(occurrence.arrowhead ?? style?.arrowhead)?.canonicalKind ?? "arrow",
    emphasis: resolveLinkEmphasis(occurrence.emphasis ?? style?.emphasis)?.emphasis ?? "default",
  };
}

export function edgeLabelOf(document: SemanticDocument, relation: string): string | undefined {
  const label = document.relations[relation]?.attributes?.["label"];
  return label?.kind === "text" && typeof label.value === "string" && label.value !== "" ? label.value : undefined;
}

/** Resolve a connector's authored label, including unanimous labels on a bundle. */
export function authoredLinkLabel(label: string | undefined, bundle?: {
  readonly members: readonly string[];
  readonly relations?: readonly string[];
}): string | undefined {
  if (bundle === undefined) return label;
  const { members, relations } = bundle;
  return relations?.length === members.length && relations.every((label) => label === relations[0])
    ? relations[0]
    : undefined;
}

/** An explicit figure locale precedes a recognizable heading and the host language. */
export function inferLegendLocale(title?: string, explicitLocale?: LegendLocale, hostLocale?: LegendLocale): LegendLocale {
  return explicitLocale ?? legendTitleLanguage(title) ?? hostLocale ?? "en";
}

export function legendTitleLanguage(title?: string): LegendLocale | undefined {
  if (title === undefined) return undefined;
  if (/\bl[ée]gende\b|\bpointill|\bpropos[ée]|\bnon orient[ée]/i.test(title)) return "fr";
  if (/\blegend\b/i.test(title)) return "en";
}

export function localizeLegendTitle(title: string | undefined, explicitLocale?: LegendLocale): string | undefined {
  return explicitLocale !== undefined && /^(?:legend|l[ée]gende)$/i.test(title ?? "")
    ? defaultLegendTitle(explicitLocale)
    : title;
}

/** Default localized legend heading (`"Legend"` / `"Légende"`). */
export function defaultLegendTitle(locale: LegendLocale = "en"): string {
  return locale === "fr" ? "Légende" : "Legend";
}

/** Default localized label for a conditional entity mark (`proposed` / `folded-zone`). */
export function defaultLegendMarkLabel(kind: LegendEntityMarkKind, locale: LegendLocale = "en"): string {
  if (kind === "proposed") return locale === "fr" ? "Élément proposé" : "Proposed element";
  return locale === "fr" ? "Zone repliée [+]" : "Folded zone [+]";
}

/** Localized meaning for a connector style, when the registry defines one. */
export function defaultLinkStyleLabel(style: LinkLegendStyleKey, locale: LegendLocale = "en"): string | undefined {
  if (style.strokeStyle === "dotted") return undefined;
  const parts: string[] = [];
  if (style.emphasis === "emphasis") parts.push(locale === "fr" ? "Principal" : "Emphasis");
  if (style.strokeStyle === "dashed") {
    parts.push(locale === "fr" ? "Lien proposé" : "Proposed link");
  } else if (parts.length === 0) {
    parts.push(locale === "fr" ? "Lien" : "Link");
  }
  if (style.arrowhead === "none") {
    parts.push(locale === "fr" ? "Non orienté" : "Undirected");
  }
  return parts.join(" · ");
}

/**
 * Resolve a legend-key token/category pair to a CSS fill & stroke expression
 * compatible with Sentropic tokens (`st-*`), palette slots, and dot-notation pins.
 */
export function resolveLegendKeySwatch(token: string | undefined, category?: string): AuthoredLegendKeySwatch {
  const stroke = "var(--st-semantic-border-default, #94a3b8)";
  const paint = resolveCategoryTokenToPaint(token, category);
  return { fill: paint.swatchFill, stroke };
}

/**
 * Whether an entity entry is proposed. Two spellings reach the collector: the
 * authored `status: "proposed"` word, and the neutral `proposed: true` flag the
 * Focus layout stamps once it has consumed that word.
 */
function readProposed(entry: unknown): boolean {
  if (entry === undefined || entry === null || typeof entry !== "object") return false;
  const fields = entry as { readonly status?: unknown; readonly proposed?: unknown };
  return fields.status === "proposed" || fields.proposed === true;
}

/** Collect visible conditional entity marks (`proposed`, `[+]` folded zone) in canonical order. */
export function collectLegendEntityMarks(
  nodes: readonly {
    readonly occurrence?: string;
    readonly entity?: string;
    readonly kind?: string;
    readonly collapsed?: boolean;
    readonly presentation?: object | undefined;
  }[],
  presentation?: { readonly entities?: Readonly<Record<string, unknown>> },
  locale: LegendLocale = "en",
  labels?: Readonly<Partial<Record<LegendEntityMarkKind, string>>>,
): readonly { readonly kind: LegendEntityMarkKind; readonly label: string }[] {
  let hasProposed = false;
  let hasFoldedZone = false;
  for (const node of nodes) {
    const entityEntry =
      node.occurrence !== undefined ? presentation?.entities?.[node.occurrence] : undefined;
    if (readProposed(node.presentation) || readProposed(entityEntry)) hasProposed = true;
    if (node.kind === "zone" && node.collapsed === true) hasFoldedZone = true;
  }
  const marks: { readonly kind: LegendEntityMarkKind; readonly label: string }[] = [];
  if (hasProposed) marks.push({ kind: "proposed", label: labels?.proposed ?? defaultLegendMarkLabel("proposed", locale) });
  if (hasFoldedZone) marks.push({ kind: "folded-zone", label: labels?.["folded-zone"] ?? defaultLegendMarkLabel("folded-zone", locale) });
  return marks;
}

function styleRank(style: LinkLegendStyleKey): number {
  const stroke = LINK_LEGEND_STROKE_ORDER.indexOf(style.strokeStyle);
  const emphasis = LINK_LEGEND_EMPHASIS_ORDER.indexOf(style.emphasis);
  // Other registry heads rank at -1. Stable sorting preserves first appearance on ties.
  const arrowhead = LINK_LEGEND_ARROWHEAD_ORDER.indexOf(style.arrowhead);
  return stroke * 4 + emphasis * 2 + arrowhead;
}

type LegendStyleCount = LinkLegendStyleKey & { readonly key: string; count: number; authoredLabel?: string | undefined };

/** Collect distinct visible connector styles and unanimous authored labels. */
export function collectLinkLegendStyles(
  edges: readonly LinkLegendEdgeInput[],
): readonly Readonly<LegendStyleCount>[] {
  const counts = new Map<string, LegendStyleCount>();
  for (const edge of edges) {
    if (edge.markers !== undefined || edge.directed === true || edge.archimate !== undefined) continue;
    const strokeStyle: StrokeStyle = edge.strokeStyle ?? "solid";
    const arrowhead: CanonicalArrowheadKind = connectorMarkerKind(edge.arrowhead);
    const emphasis: LinkEmphasis = edge.emphasis === "emphasis" ? "emphasis" : "default";
    const triple: LinkLegendStyleKey = { strokeStyle, arrowhead, emphasis };
    const key = linkStyleKey(triple);
    const existing = counts.get(key);
    if (existing !== undefined) {
      existing.count += 1;
      if (existing.authoredLabel !== edge.authoredLabel) existing.authoredLabel = undefined;
    } else {
      counts.set(key, { ...triple, key, count: 1, authoredLabel: edge.authoredLabel });
    }
  }
  return [...counts.values()].sort((left, right) => styleRank(left) - styleRank(right));
}

export interface MeasureSceneLinkLegendInput {
  readonly edges: readonly LinkLegendEdgeInput[];
  readonly measureLines: LineMeasurer;
  /** Only an explicit placement request adds ArchiMate relationships. */
  readonly includeArchimate?: boolean;
  /** Legend heading text (defaults to `"Legend"` or localized equivalent). */
  readonly title?: string;
  /** Optional custom labels keyed by `linkStyleKey(...)`. */
  readonly labels?: Readonly<Record<string, string>>;
  /** Optional world-unit font size override (defaults to `edgeLabelSize`, 18). */
  readonly fontSize?: number;
  /** Conditional entity marks (`proposed`, `folded-zone`) to include below link rows. */
  readonly entityMarks?: readonly { readonly kind: LegendEntityMarkKind; readonly label?: string }[];
  /** Explicit locale override (`"en"` or `"fr"`). */
  readonly locale?: LegendLocale;
}

export interface MeasuredSceneLinkLegend {
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly entries: readonly LinkLegendEntry[];
  readonly entityMarks?: readonly LegendEntityMark[];
  readonly padding: number;
  readonly headerHeight: number;
  readonly headerGap: number;
  readonly rowHeight: number;
  readonly rowGap: number;
  readonly swatchWidth: number;
  readonly swatchHeight: number;
  readonly swatchGap: number;
  readonly fontSize: number;
}

export interface BuildSceneLinkLegendInput extends MeasureSceneLinkLegendInput {
  readonly contentBounds: Rect | undefined;
  /** Anchor edge strip or `"auto"` pocket probe (`"auto"` by default). `"none"` suppresses the legend. */
  readonly anchor?: LinkLegendAnchor;
  /** Visible node rectangles for `"auto"` corner-pocket collision checks. */
  readonly nodes?: readonly Rect[];
  /** Visible edge label rectangles for `"auto"` corner-pocket collision checks. */
  readonly labelBoxes?: readonly Rect[];
  /** Minimum clearance from nodes, labels, and routed segments for `"pocket"` (`24` px by default). */
  readonly pocketClearance?: number;
}

function measureLegendLineWidth(measureLines: LineMeasurer, text: string): number {
  const request = { text, role: "edge-label" as const, availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false };
  const layout = measureLines(request);
  // CardLineMeasure without lineWidths reports the allocation as its width.
  return layout.width >= request.availableWidth || !Number.isFinite(layout.width)
    ? measureLegendFallback(request).width
    : layout.width;
}

/**
 * Pure legend probe for composed layout cache keys (H2.2 / S-1): measures the
 * resolved legend title and all 12 basic connector style labels using the
 * exact request arguments of `measureSceneLinkLegend`.
 */
export function measureLegendProbe(
  measureLines: LineMeasurer,
  title?: string,
  labels?: Readonly<Record<string, string>>,
  locale: LegendLocale = "en",
  marks?: Readonly<Partial<Record<LegendEntityMarkKind, string>>>,
): readonly number[] {
  return [
    title ?? defaultLegendTitle(locale),
    ...ALL_LINK_LEGEND_STYLES.map((style) => labels?.[style.key] ?? defaultLinkStyleLabel(style, locale)),
    ...(["proposed", "folded-zone"] as const).map((kind) =>
      marks?.[kind] ?? defaultLegendMarkLabel(kind, locale)),
  ].map((label) => label === undefined ? 0 : measureLegendLineWidth(measureLines, label));
}

/**
 * Pure geometry sizing for the automatic link-style legend (H2.2): returns
 * dimensions and row layout independent of anchor placement, or `undefined`
 * when no meaningful rows remain.
 */
export function measureSceneLinkLegend(input: MeasureSceneLinkLegendInput): MeasuredSceneLinkLegend | undefined {
  const collected = collectLinkLegendStyles(input.edges);
  const locale = inferLegendLocale(input.title, input.locale);
  const linkRows: Omit<LinkLegendEntry, "rowY" | "rowHeight">[] = collected.flatMap(({ authoredLabel, ...item }) => {
    // The standard connector is a reference swatch alongside other styles.
    const standardOnly = item.key === "solid:arrow:default" && collected.length === 1;
    const meaning = input.labels?.[item.key] ?? (standardOnly ? undefined : defaultLinkStyleLabel(item, locale));
    const label = meaning ?? (authoredLabel?.trim()
      && !/(?:^|[^\p{L}])(?:dashed|dotted|tirets?|pointill[ée]s?)(?:$|[^\p{L}])/iu.test(authoredLabel) ? authoredLabel : undefined);
    return label === undefined ? [] : [{ ...item, label }];
  });
  if (input.includeArchimate) {
    // Several relationships share a stroke. The notation, never the
    // generic meaning of that stroke, identifies a row.
    const relations = new Map<string, { spec: ArchimateRelationSpec; count: number }>();
    for (const { archimate } of input.edges) {
      if (!archimate) continue;
      const prior = relations.get(archimate.type);
      if (prior) prior.count++;
      else relations.set(archimate.type, { spec: archimate, count: 1 });
    }
    const names = resolveSceneLabels(locale).archimateRelationshipTypes;
    for (const type of [...relations.keys()].sort()) {
      const { spec, count } = relations.get(type)!;
      linkRows.push({
        // Keep the projected row serializable in the existing legend contract.
        key: `archimate:${type}:${spec.style.source ?? ""}:${spec.style.target ?? ""}`,
        label: names?.[type] ?? type, count,
        strokeStyle: spec.style.line ?? "solid", arrowhead: spec.style.target ? "arrow" : "none", emphasis: "default",
      });
    }
  }
  // The fold affordance can accompany the key when the diagram needs one.
  const marks = input.entityMarks ?? [];
  if (linkRows.length === 0 && !marks.some((mark) => mark.kind === "proposed")) return undefined;

  const title = input.title ?? defaultLegendTitle(locale);
  const fontSize = input.fontSize ?? LINK_LEGEND_FONT_SIZE;
  const scale = fontSize > 0 && Number.isFinite(fontSize) ? fontSize / LINK_LEGEND_FONT_SIZE : 1;
  const headerHeight = Math.ceil(LINK_LEGEND_HEADER_HEIGHT * scale);
  const headerGap = Math.ceil(LINK_LEGEND_HEADER_GAP * scale);
  const rowHeight = Math.max(LINK_LEGEND_SWATCH_HEIGHT, Math.ceil(LINK_LEGEND_ROW_HEIGHT * scale));
  const rowGap = Math.ceil(LINK_LEGEND_ROW_GAP * scale);
  const firstRowY = LINK_LEGEND_PADDING + headerHeight + headerGap;
  const rowStride = rowHeight + rowGap;
  const measureWidth = (text: string): number => measureLegendLineWidth(input.measureLines, text) * scale;
  const scaledTitleWidth = measureWidth(title);

  let maxLabelWidth = 0;
  const rowGeometry = (label: string, index: number) => {
    maxLabelWidth = Math.max(maxLabelWidth, measureWidth(label));
    return { rowY: firstRowY + index * rowStride, rowHeight };
  };
  const entries = linkRows.map((entry, index) => ({ ...entry, ...rowGeometry(entry.label, index) }));
  const entityMarks = marks.map(({ kind, label = defaultLegendMarkLabel(kind, locale) }, index) =>
    ({ kind, label, ...rowGeometry(label, entries.length + index) }),
  );

  const totalRows = entries.length + entityMarks.length;
  const contentWidth = Math.max(
    scaledTitleWidth,
    LINK_LEGEND_SWATCH_WIDTH + LINK_LEGEND_SWATCH_GAP + maxLabelWidth,
  );
  const width = Math.ceil(Math.max(LINK_LEGEND_MIN_WIDTH, 2 * LINK_LEGEND_PADDING + contentWidth));
  const height = firstRowY + totalRows * rowStride - rowGap + LINK_LEGEND_PADDING;

  return {
    title,
    width,
    height,
    entries,
    ...(entityMarks.length === 0 ? {} : { entityMarks }),
    padding: LINK_LEGEND_PADDING,
    headerHeight,
    headerGap,
    rowHeight,
    rowGap,
    swatchWidth: LINK_LEGEND_SWATCH_WIDTH,
    swatchHeight: LINK_LEGEND_SWATCH_HEIGHT,
    swatchGap: LINK_LEGEND_SWATCH_GAP,
    fontSize,
  };
}

function rectsOverlapWithClearance(a: Rect, b: Rect, clearance: number): boolean {
  return (
    a.x < b.x + b.width + clearance - 0.5 &&
    a.x + a.width + clearance - 0.5 > b.x &&
    a.y < b.y + b.height + clearance - 0.5 &&
    a.y + a.height + clearance - 0.5 > b.y
  );
}

/**
 * Find the first empty corner pocket inside `contentBounds` clear of all nodes,
 * labels, and connector segments by `clearance` world units (`24` px default).
 */
export function findLegendPocket(
  size: { readonly width: number; readonly height: number },
  contentBounds: Rect,
  blockers: readonly Rect[],
  routes: readonly (readonly Vec2[])[],
  clearance = LINK_LEGEND_POCKET_CLEARANCE,
): Rect | undefined {
  const { x, y } = contentBounds;
  const { width, height } = size;
  if (width > contentBounds.width || height > contentBounds.height) return undefined;
  const right = x + contentBounds.width - width;
  const bottom = y + contentBounds.height - height;
  for (const [left, top] of [[x, y], [right, bottom], [x, bottom], [right, y]] as const) {
    const candidate = { x: left, y: top, width, height };
    if (blockers.some((blocker) => rectsOverlapWithClearance(candidate, blocker, clearance))) continue;
    const padded = expandRect(candidate, clearance);
    if (padded.width < 0 || padded.height < 0 ||
      !routes.some((points) => points.length >= 2 && polylineIntersectsRect(points, padded))) return candidate;
  }
  return undefined;
}

/** Find a free drawing corner, minimizing the dimensions needed to fit the target frame. */
export function cornerLegendRect(
  size: Pick<Rect, "width" | "height">,
  bounds: Rect,
  nodes: readonly Rect[],
  labels: readonly Rect[],
  routes: readonly (readonly Vec2[])[],
  aspect: number,
): Rect {
  const gap = 16;
  const right = bounds.x + bounds.width;
  const bottom = bounds.y + bounds.height;
  const candidates: Rect[] = [];
  for (const x of [bounds.x, right - size.width]) {
    for (const y of [bounds.y, bottom - size.height]) {
      candidates.push({ ...size, x, y });
      candidates.push({ ...size, x: x === bounds.x ? bounds.x - size.width - gap : right + gap, y });
      candidates.push({ ...size, x, y: y === bounds.y ? bounds.y - size.height - gap : bottom + gap });
    }
  }
  const extent = (rect: Rect) => {
    const width = Math.max(right, rect.x + rect.width) - Math.min(bounds.x, rect.x);
    const height = Math.max(bottom, rect.y + rect.height) - Math.min(bounds.y, rect.y);
    return { fit: aspect < 1 ? width : Math.max(width, height * aspect), area: width * height };
  };
  const blocked = (rect: Rect) => {
    // A route only touching the clearance boundary is not an obstacle, matching
    // the 0.5 tolerance rectsOverlapWithClearance applies to nodes and labels.
    const padded = expandRect(rect, gap - 0.5);
    if (nodes.some(node => rectsOverlapWithClearance(rect, node, gap)) ||
        labels.some(label => rectsOverlapWithClearance(rect, label, gap)) ||
        routes.some(route => polylineIntersectsRect(route, padded))) return true;
    const sameRow = nodes.filter(node => node.y < rect.y + rect.height && node.y + node.height > rect.y);
    const sameColumn = nodes.filter(node => node.x < rect.x + rect.width && node.x + node.width > rect.x);
    return (sameRow.some(node => node.x < rect.x) && sameRow.some(node => node.x > rect.x)) ||
      (sameColumn.some(node => node.y < rect.y) && sameColumn.some(node => node.y > rect.y));
  };
  const byExtent = (a: Rect, b: Rect) => {
    const first = extent(a), second = extent(b);
    return first.fit - second.fit || first.area - second.area;
  };
  const free = candidates.sort(byExtent).find(rect => !blocked(rect));
  if (free) return free;
  // Guaranteed last resort: outside every node, label and route point, so a
  // place always exists even when routes lie on all four edges of bounds.
  let minX = bounds.x, minY = bounds.y, maxX = right, maxY = bottom;
  for (const rect of [...nodes, ...labels]) {
    minX = Math.min(minX, rect.x); minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width); maxY = Math.max(maxY, rect.y + rect.height);
  }
  for (const route of routes) for (const point of route) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  const lastResorts: Rect[] = [
    { ...size, x: minX - size.width - gap, y: bounds.y },
    { ...size, x: maxX + gap, y: bounds.y },
    { ...size, x: bounds.x, y: minY - size.height - gap },
    { ...size, x: bounds.x, y: maxY + gap },
  ];
  return lastResorts.sort(byExtent)[0]!;
}

/** Row metrics shared by standalone legends and legends inside an authored card. */
export function legendRowMetrics(measured: MeasuredSceneLinkLegend) {
  return {
    headerGap: measured.headerGap,
    rowHeight: measured.rowHeight,
    rowGap: measured.rowGap,
    swatchWidth: measured.swatchWidth,
    swatchHeight: measured.swatchHeight,
    swatchGap: measured.swatchGap,
    fontSize: measured.fontSize,
  };
}

/** Place a measured link-style legend at its anchored edge or inside an explicit cell / pocket rect. */
export function placeSceneLinkLegend(
  measured: MeasuredSceneLinkLegend,
  anchor: SceneLinkLegendAnchor,
  contentBounds: Rect,
  explicitRect?: Rect,
): SceneLinkLegend {
  const inCell = anchor === "free-cell" || anchor === "pocket";
  const cell = inCell ? explicitRect : undefined;
  const { width, height } = measured;
  const rect = {
    x: cell?.x ?? (anchor === "bottom" ? contentBounds.x : contentBounds.x + contentBounds.width + LINK_LEGEND_GAP),
    y: cell?.y ?? (anchor === "bottom" ? contentBounds.y + contentBounds.height + LINK_LEGEND_GAP : contentBounds.y),
    width,
    height,
  };

  return {
    anchor: inCell && !cell ? "right" : anchor,
    title: measured.title,
    rect,
    entries: measured.entries,
    ...(measured.entityMarks === undefined ? {} : { entityMarks: measured.entityMarks }),
    padding: measured.padding,
    headerHeight: measured.headerHeight,
    ...legendRowMetrics(measured),
  };
}

/**
 * Compute the automatic link-style legend and its anchored world rectangle
 * (trying empty corner pockets first when `anchor === "auto"`, else outside
 * `contentBounds`). Returns `undefined` when suppressed or there are no
 * meaningful rows.
 */
export function buildSceneLinkLegend(input: BuildSceneLinkLegendInput): SceneLinkLegend | undefined {
  const anchor = input.anchor ?? "auto";
  if (anchor === "none" || input.contentBounds === undefined) return undefined;
  const measured = measureSceneLinkLegend({ ...input, includeArchimate: input.includeArchimate ?? (input.anchor !== undefined) });
  if (measured === undefined) return undefined;
  if (anchor === "auto") {
    const pocket = findLegendPocket(
      measured,
      input.contentBounds,
      [...(input.nodes ?? []), ...(input.labelBoxes ?? [])],
      input.edges.map((edge) => edge.points ?? []).filter((pts) => pts.length >= 2),
      input.pocketClearance,
    );
    if (pocket !== undefined) {
      return placeSceneLinkLegend(measured, "pocket", input.contentBounds, pocket);
    }
    return placeSceneLinkLegend(measured, "right", input.contentBounds);
  }
  return placeSceneLinkLegend(measured, anchor, input.contentBounds);
}

/**
 * Shared positioning and geometry for link and process legends in HTML hosts.
 */
export function linkLegendBoxStyle(legend: Pick<SceneLinkLegend,
  "rect" | "belowFrame" | "padding" | "headerHeight" | "headerGap" | "rowHeight" | "rowGap" |
  "swatchWidth" | "swatchHeight" | "swatchGap"> & { readonly fontSize?: number }, opacity?: number): string {
  return (
    (legend.belowFrame ? "" : `left:${legend.rect.x}px;top:${legend.rect.y}px;width:${legend.rect.width}px;height:${legend.rect.height}px;`) +
    `--st-diagram-legend-padding:${legend.padding}px;` +
    `--st-diagram-legend-header-height:${legend.headerHeight}px;` +
    `--st-diagram-legend-header-gap:${legend.headerGap}px;` +
    `--st-diagram-legend-row-height:${legend.rowHeight}px;` +
    `--st-diagram-legend-row-gap:${legend.rowGap}px;` +
    `--st-diagram-legend-swatch-width:${legend.swatchWidth}px;` +
    `--st-diagram-legend-swatch-height:${legend.swatchHeight}px;` +
    `--st-diagram-legend-swatch-gap:${legend.swatchGap}px;` +
    `--st-diagram-legend-radius:${LINK_LEGEND_CORNER_RADIUS}px` +
    (legend.fontSize === undefined ? "" : `;--st-diagram-legend-font-size:${legend.fontSize}px`) +
    (opacity === undefined ? "" : `;opacity:${opacity}`)
  );
}

// Source and target glyphs in the shared 44 × 16 legend viewport. Keep
// serving (open), triggering (filled) and specialization (hollow) distinct.
const sourceHeads = new Map<string, string>([
  ["diamond-filled", "M2 8L10 3L18 8L10 13Z"],
  ["diamond-hollow", "M2 8L10 3L18 8L10 13Z"],
  ["dot", "M2 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"],
  ["open-sm", "M10 4L2 8L10 12"],
] satisfies [ArchimateHeadKind, string][]);
const targetHeads = new Map<string, string>([
  ["arrow", "M31 2L42 8L31 14Z"],
  ["triangle", "M31 2L42 8L31 14Z"],
  ["open", "M31 2L42 8L31 14"],
  ["open-sm", "M34 4L42 8L34 12"],
  ["half", "M31 2L42 8"],
] satisfies [ArchimateHeadKind, string][]);

/**
 * Inline SVG swatch geometry for a legend entry. Draws the sample line and
 * arrowhead directly without `<marker>` ids so SVG, Svelte and Vue stay
 * id-collision-free and DOM-identical.
 */
export function linkLegendSwatchGeometry(
  style: LinkLegendStyleKey & { readonly key?: string },
  widths?: Pick<LayoutMetrics, "linkStrokeWidth" | "linkRelatedStrokeWidth" | "linkEmphasisStrokeWidth">,
): LinkLegendSwatchGeometry {
  const emphasized = style.emphasis === "emphasis";
  const stroke = emphasized ? EMPHASIS_STROKE : EDGE_STROKE;
  const strokeWidth = connectorStrokeWidth(style, widths);
  const dashArray = connectorDashArray(style.strokeStyle);
  const tipX = LINK_LEGEND_SWATCH_WIDTH - 2;
  if (style.key?.startsWith("archimate:")) {
    const [, , source, target] = style.key.split(":");
    const diamond = source === "diamond-filled" || source === "diamond-hollow";
    const start = diamond ? 18 : source === "dot" ? 10 : 2;
    const end = target === "triangle" || target === "arrow" ? tipX - 11 : tipX;
    const heads = [source && sourceHeads.get(source), target && targetHeads.get(target)].join("");
    return {
      viewBox: `0 0 ${LINK_LEGEND_SWATCH_WIDTH} ${LINK_LEGEND_SWATCH_HEIGHT}`,
      width: LINK_LEGEND_SWATCH_WIDTH, height: LINK_LEGEND_SWATCH_HEIGHT,
      linePath: `M${start} 8H${end}`, stroke, strokeWidth,
      ...(dashArray === undefined ? {} : { dashArray }),
      ...(heads ? {
        arrowPath: heads, arrowStroke: stroke, arrowStrokeWidth: 1.5,
        arrowFill: source === "diamond-filled" || source === "dot" || target === "arrow" ? stroke : "none",
      } : {}),
    };
  }
  const hasArrow = style.arrowhead !== "none";
  const lineEnd = hasArrow ? tipX - 8 : tipX;
  const linePath = `M2 8H${lineEnd}`;
  const arrowBaseX = tipX - 10;

  return {
    viewBox: `0 0 ${LINK_LEGEND_SWATCH_WIDTH} ${LINK_LEGEND_SWATCH_HEIGHT}`,
    width: LINK_LEGEND_SWATCH_WIDTH,
    height: LINK_LEGEND_SWATCH_HEIGHT,
    linePath,
    ...(hasArrow ? { arrowPath: `M${arrowBaseX} 3L${tipX} 8L${arrowBaseX} 13Z` } : {}),
    stroke,
    strokeWidth,
    ...(dashArray === undefined ? {} : { dashArray }),
    ...(hasArrow ? { arrowFill: stroke } : {}),
  };
}
