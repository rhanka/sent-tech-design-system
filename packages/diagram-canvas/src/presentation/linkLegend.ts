/** Shared measurement and paint geometry for the diagram corner legend. */
import type {
  CanonicalArrowheadKind,
  DiagramPresentation,
  EntityRef,
  LayoutComposition,
  LinkEmphasis,
  OccurrenceRef,
  SemanticDocument,
  StrokeStyle,
  ViewDocument,
} from "@sentropic/diagram-core";
import { localIdOf, occurrenceRef, parentOccurrenceOf } from "@sentropic/diagram-core";

import { DEFAULT_EDGE_LABEL_SIZE } from "../camera.js";
import type { LineMeasurer } from "../layout/measure.js";
import type { LayoutMetrics, LayoutOptions } from "../layout/types.js";
import { rectUnion } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";
import { entityVerdict, type SceneExclusion } from "../visibility.js";
import { resolveCategoryTokenToPaint } from "./categoryTone.js";
import { connectorDashArray, connectorMarkerKind, connectorStrokeWidth, LINK_EMPHASIS_STROKE, LINK_STROKE } from "./connectorStyle.js";
import { cardLineMeasurer } from "./diagramCardModel.js";

/** Supported locale codes for default legend labels. */
export type LegendLocale = "en" | "fr";

/** Entity mark kinds rendered inside the legend only when >= 2 link styles exist (DE3-L1b). */
export type LegendEntityMarkKind = "proposed" | "folded-zone";

/** Corner of the figure a legend may occupy (owner rule: never between two significant components). */
export type LegendCorner = "bottom-left" | "bottom-right" | "top-left" | "top-right";

/** Where the automatic link-style legend strip sits relative to the functional drawing. */
export type LinkLegendAnchor = "right" | "bottom" | "free-cell" | "auto" | "none";

/**
 * View-level legend option: absent or `"none"` (default) draws no legend; a
 * {@link LegendCorner} opts in to the single corner slot. The historical edge
 * anchors stay accepted as deprecated aliases of the top-right corner.
 */
export type DiagramLegendOption = LinkLegendAnchor | LegendCorner;

/** Folded (`"icon"`) or expanded (`"expanded"`) presentation of the single corner legend slot. */
export type LegendMode = "icon" | "expanded";

/** Resolved anchor emitted on `SceneLinkLegend`, including H2 `"free-cell"` and DE3-L1b `"pocket"`. */
export type SceneLinkLegendAnchor = Exclude<LinkLegendAnchor, "none" | "auto"> | "pocket" | LegendCorner;

/** Every corner in the owner's priority order (top-right, bottom-right, bottom-left, then top-left). */
export const LEGEND_CORNER_ORDER: readonly LegendCorner[] = Object.freeze([
  "top-right",
  "bottom-right",
  "bottom-left",
  "top-left",
]);

/** Default corner, per the owner rule. */
export const DEFAULT_LEGEND_CORNER: LegendCorner = "top-right";

/** Default presentation of the single corner slot: folded icon (`"icon"`). */
export const DEFAULT_LEGEND_MODE: LegendMode = "icon";

/** Edge of the figure a corner legend is anchored on. */
export type LegendCornerEdge = "top" | "bottom";

/** Top/left of a box of `width` x `height` whose corner sits `gap` outside `bounds`. */
export interface LegendCornerPlacement {
  readonly x: number;
  readonly y: number;
}

/** Edge a corner is anchored on (`top-right` and `top-left` sit above the drawing). */
export function legendCornerEdge(corner: LegendCorner): LegendCornerEdge {
  return corner === "top-right" || corner === "top-left" ? "top" : "bottom";
}

/** True for a resolved corner option. */
export function isLegendCorner(value: unknown): value is LegendCorner {
  return typeof value === "string" && (LEGEND_CORNER_ORDER as readonly string[]).includes(value);
}

/**
 * Resolve an authored legend setting, falling back to the host option for
 * `"host"` or absent settings. An absent or `"none"` effective option is off.
 */
export function resolveLegendCorner(
  hostOption: DiagramLegendOption | undefined,
  authored?: LayoutComposition["legend"],
): LegendCorner | undefined {
  const option = authored === undefined || authored === "host" ? hostOption : authored;
  if (option === undefined || option === "none") return undefined;
  if (isLegendCorner(option)) return option;
  return DEFAULT_LEGEND_CORNER;
}

/**
 * True when a corner legend box sits in a gutter between two significant
 * components instead of hugging the figure edge: the drawing must then be
 * re-anchored on the corner edge and only ever grow outward.
 */
export function cornerLegendNeedsReanchor(
  rect: Rect,
  corner: LegendCorner,
  contentBounds: Rect,
  gap = LINK_LEGEND_GAP,
): boolean {
  if (legendCornerEdge(corner) === "top") return rect.y + rect.height + gap > contentBounds.y + 0.5;
  return rect.y < contentBounds.y + contentBounds.height - 0.5 - gap;
}

/**
 * Pure corner placement of a `width` x `height` box in one corner of the
 * figure, `gap` world units outside `contentBounds` (never inside the drawing,
 * so the box never lands between two components). Every candidate is derived
 * from the drawing's own edge, so narrowing or widening the drawing keeps the
 * box on the requested corner.
 */
export function placeLegendInCorner(
  size: { readonly width: number; readonly height: number },
  contentBounds: Rect,
  corner: LegendCorner = DEFAULT_LEGEND_CORNER,
  gap = LINK_LEGEND_GAP,
): LegendCornerPlacement {
  const right = corner === "top-right" || corner === "bottom-right";
  return {
    x: right ? contentBounds.x + contentBounds.width - size.width : contentBounds.x,
    y:
      legendCornerEdge(corner) === "top"
        ? contentBounds.y - gap - size.height
        : contentBounds.y + contentBounds.height + gap,
  };
}

/** Canonical sort orders over the three closed connector registry axes. */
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

/** All 12 closed connector style combinations in canonical legend order. */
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
/** Side of the folded legend icon (world units, scaled with `fontSize`). */
export const LEGEND_ICON_SIZE = 40;
/** Distance between the icon's own glyph lines and its box edge. */
export const LEGEND_ICON_GLYPH_INSET = 9;

export interface LinkLegendEdgeInput {
  readonly markers?: string;
  readonly directed?: boolean;
  readonly strokeStyle?: StrokeStyle;
  readonly arrowhead?: "arrow" | CanonicalArrowheadKind;
  readonly emphasis?: LinkEmphasis;
  readonly points?: readonly Vec2[];
}

export interface LinkLegendStyleKey {
  readonly strokeStyle: StrokeStyle;
  readonly arrowhead: CanonicalArrowheadKind;
  readonly emphasis: LinkEmphasis;
}

export interface LinkLegendEntry extends LinkLegendStyleKey {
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

export interface LegendSwatchInput extends AuthoredLegendKeySwatch {
  readonly kind: "category" | "role";
  readonly key: string;
  readonly label: string;
}

export interface LegendSwatch extends LegendSwatchInput {
  readonly rowY: number;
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
  readonly anchor: SceneLinkLegendAnchor;
  readonly title: string;
  /** Outer bounding rectangle in world coordinates, outside the functional flow or in an open pocket/cell. */
  readonly rect: Rect;
  /** Visible styles in fixed canonical order (always length >= 2). */
  readonly entries: readonly LinkLegendEntry[];
  readonly swatches?: readonly LegendSwatch[];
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
  /** Folded icon (`"icon"`, default) or opened panel (`"expanded"`). */
  readonly mode: LegendMode;
  /** Side of the folded icon square when `mode === "icon"`. */
  readonly iconSize: number;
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

/** Infer legend locale (`"fr"` or `"en"`) from an explicit override or French heading hint. */
export function inferLegendLocale(title?: string, explicitLocale?: LegendLocale): LegendLocale {
  if (explicitLocale !== undefined) return explicitLocale;
  if (title !== undefined && /\bl[ée]gende\b|\bpointill|\bpropos[ée]|\bnon orient[ée]/i.test(title)) {
    return "fr";
  }
  return "en";
}

/** Default localized legend heading (`"Legend"` / `"Légende"`). */
export function defaultLegendTitle(locale: LegendLocale = "en"): string {
  return locale === "fr" ? "Légende" : "Legend";
}

/** Default localized label for a conditional entity mark (`proposed` / `folded-zone`). */
export function defaultLegendMarkLabel(kind: LegendEntityMarkKind, locale: LegendLocale = "en"): string {
  if (kind === "proposed") return locale === "fr" ? "Proposé" : "Proposed";
  return locale === "fr" ? "Zone repliée [+]" : "Folded zone [+]";
}

/** Default human-readable label derived strictly from the closed registry words. */
export function defaultLinkStyleLabel(style: LinkLegendStyleKey, locale: LegendLocale = "en"): string {
  const parts: string[] = [];
  if (style.emphasis === "emphasis") parts.push(locale === "fr" ? "Principal" : "Emphasis");
  if (style.strokeStyle === "dashed") {
    parts.push(locale === "fr" ? "Proposé (pointillés)" : "Proposed (dashed)");
  } else if (style.strokeStyle === "dotted") {
    parts.push(locale === "fr" ? "Pointillés" : "Dotted");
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

export function indexLegendParents(document: SemanticDocument): ReadonlyMap<string, string> {
  const parents = new Map<string, string>();
  for (const relation of Object.values(document.relations)) {
    if (relation.type.split(":").pop() !== "contains") continue;
    const parent = relation.endpoints.find(end => end.role === "parent")?.target;
    const child = relation.endpoints.find(end => end.role === "child")?.target;
    if (parent !== undefined && child !== undefined) parents.set(child, parent);
  }
  return parents;
}

export function readEntityTextAttribute(
  document: SemanticDocument, entity: string | undefined, key: string,
): string | undefined {
  const attribute = entity === undefined ? undefined : document.entities[entity]?.attributes[key];
  const value = attribute !== undefined && typeof attribute === "object" && "value" in attribute
    ? attribute.value
    : undefined;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function resolveLegendCategoryToken(
  bindings: DiagramPresentation["categoryTokens"], parent: string | undefined, category: string,
): string | undefined {
  return (bindings.find(entry => entry.category === category && (parent === undefined || entry.legendRef === parent))
    ?? bindings.find(entry => entry.category === category))?.token;
}

/** Read the same authored title and category rows for layout measurement and paint. */
export function collectAuthoredLegend(
  document: SemanticDocument,
  view: ViewDocument,
  presentation: DiagramPresentation,
  visible: Iterable<OccurrenceRef>,
  exclusions: readonly SceneExclusion[],
  parents?: ReadonlyMap<string, string>,
  palette?: Readonly<Record<string, string>>,
): { readonly authored: boolean; readonly title: string | undefined; readonly swatches: readonly LegendSwatchInput[] } {
  const visibleIds = new Set(visible);
  const legends = [...visibleIds].filter(id => presentation.entities[id]?.form === "legend");
  if (legends.length === 0) return { authored: false, title: undefined, swatches: [] };
  legends.sort((a, b) => (view.entityOccurrences[a]?.z ?? 0) - (view.entityOccurrences[b]?.z ?? 0)
    || (a < b ? -1 : a > b ? 1 : 0));
  const title = legends.map(id => presentation.entities[id]?.text.title).find(text => text !== undefined && text !== "");
  const parentByKey = parents ?? indexLegendParents(document);
  const swatches: LegendSwatchInput[] = [];
  const keys = new Set<string>();
  // A fold on the former legend zone does not close the corner panel. Its keys still obey view filters.
  const legendIds = new Set(legends);
  for (const { occurrence, reason, cause } of exclusions) {
    if (reason !== "group-collapsed" || cause === undefined || presentation.entities[occurrence]?.form !== "legend-key") continue;
    const owner = view.groups[cause]?.occurrence;
    const member = view.entityOccurrences[occurrence];
    const entity = member === undefined ? undefined : document.entities[member.entity];
    if (owner !== undefined && legendIds.has(owner) && entity !== undefined && entityVerdict(view, entity).visible) {
      visibleIds.add(occurrence);
    }
  }
  const members = [...visibleIds].flatMap(id => {
    const member = view.entityOccurrences[id];
    return member !== undefined && presentation.entities[id]?.form === "legend-key" ? [member] : [];
  });
  for (const id of legends) {
    const legend = view.entityOccurrences[id]!;
    const order = presentation.legends[id]?.order ?? [];
    const rank = new Map(order.map((entity, index) => [entity, index]));
    const children = members.filter(member =>
      parentByKey.get(member.entity) === legend.entity || parentOccurrenceOf(view, member.id) === id,
    );
    children.sort((a, b) => (rank.get(a.entity) ?? order.length) - (rank.get(b.entity) ?? order.length)
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const { id: keyId, entity } of children) {
      if (keys.has(entity)) continue;
      keys.add(entity);
      const category = readEntityTextAttribute(document, entity, "category");
      const label = authoredLegendKeyLabel(document, presentation.entities[keyId], entity, category);
      const token = category === undefined ? undefined : palette?.[category] ?? palette?.[entity]
        ?? resolveLegendCategoryToken(presentation.categoryTokens, parentByKey.get(entity), category);
      swatches.push({ kind: "category", key: entity, label, ...resolveLegendKeySwatch(token, category) });
    }
  }
  return { authored: true, title, swatches };
}

function authoredLegendKeyLabel(
  document: SemanticDocument, entry: DiagramPresentation["entities"][string] | undefined,
  entity: EntityRef, category: string | undefined,
): string {
  return entry?.text.title || entry?.text.body || readEntityTextAttribute(document, entity, "name") || category || entity;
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
  if (hasProposed) marks.push({ kind: "proposed", label: defaultLegendMarkLabel("proposed", locale) });
  if (hasFoldedZone) marks.push({ kind: "folded-zone", label: defaultLegendMarkLabel("folded-zone", locale) });
  return marks;
}

function styleRank(style: LinkLegendStyleKey): number {
  const stroke = LINK_LEGEND_STROKE_ORDER.indexOf(style.strokeStyle);
  const emphasis = LINK_LEGEND_EMPHASIS_ORDER.indexOf(style.emphasis);
  const arrowhead = LINK_LEGEND_ARROWHEAD_ORDER.indexOf(style.arrowhead);
  return stroke * 4 + emphasis * 2 + arrowhead;
}

/**
 * Collect distinct visible connector styles in fixed canonical order.
 * Returns an empty list when fewer than two distinct styles are drawn
 * (single-style and edgeless scenes omit the legend).
 */
export function collectLinkLegendStyles(
  edges: readonly LinkLegendEdgeInput[],
): readonly (LinkLegendStyleKey & { readonly key: string; readonly count: number })[] {
  const counts = new Map<string, LinkLegendStyleKey & { count: number }>();
  for (const edge of edges) {
    if (edge.markers !== undefined || edge.directed === true) continue;
    const strokeStyle: StrokeStyle = edge.strokeStyle ?? "solid";
    const arrowhead: CanonicalArrowheadKind = connectorMarkerKind(edge.arrowhead);
    const emphasis: LinkEmphasis = edge.emphasis === "emphasis" ? "emphasis" : "default";
    const triple: LinkLegendStyleKey = { strokeStyle, arrowhead, emphasis };
    const key = linkStyleKey(triple);
    const existing = counts.get(key);
    if (existing !== undefined) {
      existing.count += 1;
    } else {
      counts.set(key, { ...triple, count: 1 });
    }
  }
  if (counts.size < 2) return [];
  return [...counts.entries()]
    .map(([key, value]) => ({
      key,
      strokeStyle: value.strokeStyle,
      arrowhead: value.arrowhead,
      emphasis: value.emphasis,
      count: value.count,
    }))
    .sort((left, right) => styleRank(left) - styleRank(right));
}

export interface MeasureSceneLinkLegendInput {
  readonly swatches?: readonly LegendSwatchInput[];
  readonly authored?: boolean;
  readonly edges: readonly LinkLegendEdgeInput[];
  readonly measureLines: LineMeasurer;
  /** Legend heading text (defaults to `"Legend"` or localized equivalent). */
  readonly title?: string;
  /** Optional custom labels keyed by `linkStyleKey(...)`. */
  readonly labels?: Readonly<Record<string, string>>;
  /** Optional world-unit font size override (defaults to `edgeLabelSize`, 18). */
  readonly fontSize?: number;
  /** Conditional entity marks (`proposed`, `folded-zone`) to include below link rows when >= 2 styles exist. */
  readonly entityMarks?: readonly { readonly kind: LegendEntityMarkKind; readonly label?: string }[];
  /** Explicit locale override (`"en"` or `"fr"`). */
  readonly locale?: LegendLocale;
}

export interface MeasuredSceneLinkLegend {
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly entries: readonly LinkLegendEntry[];
  readonly swatches?: readonly LegendSwatch[];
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
  /**
   * Corner of the figure, or `"none"`/absent to draw no legend at all (the
   * legend is optional and off unless asked). The historical `"right"`/`"bottom"`/
   * `"auto"` edge anchors stay accepted as deprecated aliases of
   * {@link DEFAULT_LEGEND_CORNER}: an anchored legend always sits in a corner now.
   */
  readonly anchor?: DiagramLegendOption;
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
 * resolved legend title and all 12 closed connector style labels using the
 * exact request arguments of `measureSceneLinkLegend`.
 */
export function measureLegendProbe(
  measureLines: LineMeasurer,
  title?: string,
  labels?: Readonly<Record<string, string>>,
): readonly number[] {
  const resolvedTitle = title ?? "Legend";
  const locale = inferLegendLocale(resolvedTitle);
  return [
    measureLegendLineWidth(measureLines, resolvedTitle),
    ...ALL_LINK_LEGEND_STYLES.map((style) =>
      measureLegendLineWidth(measureLines, labels?.[style.key] ?? defaultLinkStyleLabel(style, locale)),
    ),
  ];
}

/** Include authored text that can change the size of a composed layout's legend. */
export function measureComposedLegendProbe(
  measureLines: LineMeasurer, document: SemanticDocument, options: LayoutOptions, sourceView?: ViewDocument,
): readonly number[] {
  const probe = measureLegendProbe(measureLines, options.legendTitle, options.legendLabels);
  const composition = options.hints?.composition;
  const presentation = options.presentation;
  if (composition === undefined || presentation === undefined
    || resolveLegendCorner(options.legend, composition.legend) === undefined) return probe;

  const entries = Object.entries(presentation.entities);
  const legends = entries.filter(([, entry]) => entry.form === "legend");
  if (legends.length === 0) return probe;
  const titles = legends.flatMap(([, entry]) => entry.text.title ? [entry.text.title] : []);
  const synthesizedEntities = sourceView === undefined ? new Map(Object.values(document.entities)
    .map(({ id }) => [occurrenceRef(`e.${localIdOf(id)}`), id] as const)) : undefined;
  const labels = entries.flatMap(([id, entry]) => {
    if (entry.form !== "legend-key") return [];
    const entity = sourceView?.entityOccurrences[id]?.entity ?? synthesizedEntities?.get(id as OccurrenceRef);
    if (entity === undefined) return [];
    return [authoredLegendKeyLabel(document, entry, entity, readEntityTextAttribute(document, entity, "category"))];
  });
  return [...probe, ...titles.flatMap(title => measureLegendProbe(measureLines, title, options.legendLabels)),
    ...labels.map(label => measureLegendLineWidth(measureLines, label))];
}

/**
 * Pure geometry sizing for the automatic link-style legend (H2.2): returns
 * dimensions and row layout independent of anchor placement, or `undefined`
 * when fewer than two distinct connector styles are visible.
 */
export function measureSceneLinkLegend(input: MeasureSceneLinkLegendInput): MeasuredSceneLinkLegend | undefined {
  const styles = collectLinkLegendStyles(input.edges);
  const collected = styles.length >= 2 ? styles : [];
  if (collected.length === 0 && !input.authored && !input.swatches?.length) return undefined;

  const locale = inferLegendLocale(input.title, input.locale);
  const title = input.title ?? defaultLegendTitle(locale);
  const fontSize = input.fontSize ?? LINK_LEGEND_FONT_SIZE;
  const scale = fontSize > 0 && Number.isFinite(fontSize) ? fontSize / LINK_LEGEND_FONT_SIZE : 1;
  const headerHeight = scale === 1 ? LINK_LEGEND_HEADER_HEIGHT : Math.ceil(LINK_LEGEND_HEADER_HEIGHT * scale);
  const headerGap = scale === 1 ? LINK_LEGEND_HEADER_GAP : Math.ceil(LINK_LEGEND_HEADER_GAP * scale);
  const rowHeight = Math.max(
    LINK_LEGEND_SWATCH_HEIGHT,
    scale === 1 ? LINK_LEGEND_ROW_HEIGHT : Math.ceil(LINK_LEGEND_ROW_HEIGHT * scale),
  );
  const rowGap = scale === 1 ? LINK_LEGEND_ROW_GAP : Math.ceil(LINK_LEGEND_ROW_GAP * scale);
  const measureWidth = (text: string): number => measureLegendLineWidth(input.measureLines, text) * scale;
  const scaledTitleWidth = measureWidth(title);

  let maxLabelWidth = 0;
  const entries: LinkLegendEntry[] = collected.map((item, index) => {
    const label = input.labels?.[item.key] ?? defaultLinkStyleLabel(item, locale);
    const scaledWidth = measureWidth(label);
    if (scaledWidth > maxLabelWidth) maxLabelWidth = scaledWidth;
    const rowY =
      LINK_LEGEND_PADDING +
      headerHeight +
      headerGap +
      index * (rowHeight + rowGap);
    return {
      ...item,
      label,
      rowY,
      rowHeight,
    };
  });

  const entityMarks: LegendEntityMark[] = (collected.length === 0 ? [] : input.entityMarks ?? []).map((mark, idx) => {
    const label = mark.label ?? defaultLegendMarkLabel(mark.kind, locale);
    const scaledWidth = measureWidth(label);
    if (scaledWidth > maxLabelWidth) maxLabelWidth = scaledWidth;
    const rowY =
      LINK_LEGEND_PADDING +
      headerHeight +
      headerGap +
      (entries.length + idx) * (rowHeight + rowGap);
    return {
      kind: mark.kind,
      label,
      rowY,
      rowHeight,
    };
  });

  const swatches = (input.swatches ?? []).map((swatch, index): LegendSwatch => {
    maxLabelWidth = Math.max(maxLabelWidth, measureWidth(swatch.label));
    return {
      ...swatch,
      rowY: LINK_LEGEND_PADDING + headerHeight + headerGap + (entries.length + entityMarks.length + index) * (rowHeight + rowGap),
      rowHeight,
    };
  });
  const totalRows = entries.length + entityMarks.length + swatches.length;
  const contentWidth = Math.max(
    scaledTitleWidth,
    LINK_LEGEND_SWATCH_WIDTH + LINK_LEGEND_SWATCH_GAP + maxLabelWidth,
  );
  const width = Math.ceil(Math.max(LINK_LEGEND_MIN_WIDTH, 2 * LINK_LEGEND_PADDING + contentWidth));
  const height =
    2 * LINK_LEGEND_PADDING +
    headerHeight +
    headerGap +
    totalRows * rowHeight +
    Math.max(0, totalRows - 1) * rowGap;

  return {
    title,
    width,
    height,
    entries,
    ...(entityMarks.length === 0 ? {} : { entityMarks }),
    ...(swatches.length === 0 ? {} : { swatches }),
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

function segmentIntersectsRectWithClearance(a: Vec2, b: Vec2, rect: Rect, clearance: number): boolean {
  const left = rect.x - clearance;
  const top = rect.y - clearance;
  const right = rect.x + rect.width + clearance;
  const bottom = rect.y + rect.height + clearance;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const tests: readonly [number, number][] = [
    [-dx, a.x - left],
    [dx, right - a.x],
    [-dy, a.y - top],
    [dy, bottom - a.y],
  ];
  for (const [p, q] of tests) {
    if (Math.abs(p) <= 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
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
  if (size.width > contentBounds.width || size.height > contentBounds.height) return undefined;
  const candidates: readonly Rect[] = [
    { x: contentBounds.x, y: contentBounds.y, width: size.width, height: size.height },
    {
      x: contentBounds.x + contentBounds.width - size.width,
      y: contentBounds.y + contentBounds.height - size.height,
      width: size.width,
      height: size.height,
    },
    {
      x: contentBounds.x,
      y: contentBounds.y + contentBounds.height - size.height,
      width: size.width,
      height: size.height,
    },
    {
      x: contentBounds.x + contentBounds.width - size.width,
      y: contentBounds.y,
      width: size.width,
      height: size.height,
    },
  ];
  for (const candidate of candidates) {
    if (blockers.some((blocker) => rectsOverlapWithClearance(candidate, blocker, clearance))) continue;
    let hitsRoute = false;
    for (const points of routes) {
      for (let i = 1; i < points.length; i += 1) {
        if (segmentIntersectsRectWithClearance(points[i - 1]!, points[i]!, candidate, clearance)) {
          hitsRoute = true;
          break;
        }
      }
      if (hitsRoute) break;
    }
    if (!hitsRoute) return candidate;
  }
  return undefined;
}

/** Place the measured panel at a corner. The legacy cell rectangle is ignored. */
export function placeSceneLinkLegend(
  measured: MeasuredSceneLinkLegend,
  anchor: DiagramLegendOption | SceneLinkLegendAnchor,
  contentBounds: Rect,
  _legacyCell?: Rect,
): SceneLinkLegend {
  const corner = isLegendCorner(anchor) ? anchor : DEFAULT_LEGEND_CORNER;
  const position = placeLegendInCorner(measured, contentBounds, corner);
  return {
    anchor: corner,
    title: measured.title,
    rect: { ...position, width: measured.width, height: measured.height },
    entries: measured.entries,
    ...(measured.swatches === undefined ? {} : { swatches: measured.swatches }),
    ...(measured.entityMarks === undefined ? {} : { entityMarks: measured.entityMarks }),
    padding: measured.padding,
    headerHeight: measured.headerHeight,
    headerGap: measured.headerGap,
    rowHeight: measured.rowHeight,
    rowGap: measured.rowGap,
    swatchWidth: measured.swatchWidth,
    swatchHeight: measured.swatchHeight,
    swatchGap: measured.swatchGap,
    fontSize: measured.fontSize,
    mode: DEFAULT_LEGEND_MODE,
    iconSize: legendIconSize(measured.fontSize),
  };
}

/**
 * Compute the automatic link-style legend and its anchored world rectangle
 * (trying empty corner pockets first when `anchor === "auto"`, else outside
 * `contentBounds`). Returns `undefined` when suppressed or when fewer than
 * two distinct styles are drawn.
 */
export function buildSceneLinkLegend(input: BuildSceneLinkLegendInput): SceneLinkLegend | undefined {
  const corner = resolveLegendCorner(input.anchor);
  if (corner === undefined || input.contentBounds === undefined) return undefined;
  const measured = measureSceneLinkLegend(input);
  if (measured === undefined) return undefined;
  return placeSceneLinkLegend(measured, corner, input.contentBounds);
}

/** Every corner box a legend of this size may occupy around `contentBounds`, in owner priority order. */
export function legendCornerCandidates(
  size: { readonly width: number; readonly height: number },
  contentBounds: Rect,
  gap = LINK_LEGEND_GAP,
): readonly (Rect & { readonly corner: LegendCorner })[] {
  return LEGEND_CORNER_ORDER.map((corner) => {
    const placed = placeLegendInCorner(size, contentBounds, corner, gap);
    return { corner, x: placed.x, y: placed.y, width: size.width, height: size.height };
  });
}

/** Side of the folded icon square at a legend font size (`40` at `18` px). */
export function legendIconSize(fontSize = LINK_LEGEND_FONT_SIZE): number {
  const scale = fontSize > 0 && Number.isFinite(fontSize) ? fontSize / LINK_LEGEND_FONT_SIZE : 1;
  return Math.max(LEGEND_ICON_SIZE, Math.ceil(LEGEND_ICON_SIZE * scale));
}

/** Glyph geometry of the folded legend icon, in its own `0 0 size size` square. */
export interface LegendIconGeometry {
  readonly size: number;
  readonly inset: number;
  /** Three sample lines (solid, dashed, dotted) drawn inside the icon. */
  readonly lines: readonly { readonly d: string; readonly dashArray?: string }[];
}

/** Folded legend icon: three link samples (solid, dashed, dotted) in a small square. */
export function legendIconGeometry(fontSize = LINK_LEGEND_FONT_SIZE): LegendIconGeometry {
  const size = legendIconSize(fontSize);
  const inset = Math.max(4, Math.round(LEGEND_ICON_GLYPH_INSET * (size / LEGEND_ICON_SIZE)));
  const step = (size - 2 * inset) / 3;
  const lines = [0, 1, 2].map((index) => {
    const y = Math.round((inset + step * index + step / 2) * 100) / 100;
    const dashArray = index === 1 ? "5 3" : index === 2 ? "2 3" : undefined;
    return { d: `M${inset} ${y}H${size - inset}`, ...(dashArray === undefined ? {} : { dashArray }) };
  });
  return { size, inset, lines };
}

/** Place the button immediately beyond the panel, aligned with its outer corner. */
export function legendIconRect(
  legend: SceneLinkLegend,
  corner: LegendCorner = isLegendCorner(legend.anchor) ? legend.anchor : DEFAULT_LEGEND_CORNER,
): Rect {
  const right = corner === "top-right" || corner === "bottom-right";
  const top = legendCornerEdge(corner) === "top";
  const placed = {
    x: right ? legend.rect.x + legend.rect.width - legend.iconSize : legend.rect.x,
    y: top ? legend.rect.y - legend.iconSize - 4 : legend.rect.y + legend.rect.height + 4,
  };
  return { x: placed.x, y: placed.y, width: legend.iconSize, height: legend.iconSize };
}

/** Reserve the panel and, in icon mode, the button outside it. */
export function legendBounds(legend: SceneLinkLegend): Rect {
  return legend.mode === "icon" ? rectUnion(legend.rect, legendIconRect(legend)) : legend.rect;
}

/** Apply a presentation mode to a placed legend. */
export function withLegendMode(legend: SceneLinkLegend, mode: LegendMode): SceneLinkLegend {
  return legend.mode === mode ? legend : { ...legend, mode };
}

/**
 * Shared inline CSS positioning and geometry custom properties for HTML legend
 * hosts (Svelte and Vue), keeping every box, header, gap, row and swatch pixel
 * identical to `buildSceneLinkLegend` and `renderSceneSvg` at every `edgeLabelSize`.
 */
export function linkLegendBoxStyle(legend: SceneLinkLegend, opacity?: number): string {
  return (
    `left:${legend.rect.x}px;top:${legend.rect.y}px;width:${legend.rect.width}px;height:${legend.rect.height}px;` +
    `--st-diagram-legend-padding:${legend.padding}px;` +
    `--st-diagram-legend-header-height:${legend.headerHeight}px;` +
    `--st-diagram-legend-header-gap:${legend.headerGap}px;` +
    `--st-diagram-legend-row-height:${legend.rowHeight}px;` +
    `--st-diagram-legend-row-gap:${legend.rowGap}px;` +
    `--st-diagram-legend-swatch-width:${legend.swatchWidth}px;` +
    `--st-diagram-legend-swatch-height:${legend.swatchHeight}px;` +
    `--st-diagram-legend-swatch-gap:${legend.swatchGap}px;` +
    `--st-diagram-legend-radius:${LINK_LEGEND_CORNER_RADIUS}px;` +
    `--st-diagram-legend-font-size:${legend.fontSize}px;` +
    `--st-diagram-legend-icon-size:${legend.iconSize}px` +
    (opacity === undefined ? "" : `;opacity:${opacity}`)
  );
}

/**
 * Inline CSS of the folded icon button a host paints while the legend is
 * collapsed: the icon square in the panel's outer corner (the panel box itself
 * stays reserved), so opening the panel never moves the drawing.
 */
export function legendIconStyle(
  legend: SceneLinkLegend,
  corner?: LegendCorner,
  opacity?: number,
): string {
  const rect = legendIconRect(legend, corner);
  return (
    `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;` +
    `--st-diagram-legend-radius:${LINK_LEGEND_CORNER_RADIUS}px;` +
    `--st-diagram-legend-font-size:${legend.fontSize}px;` +
    `--st-diagram-legend-icon-size:${legend.iconSize}px` +
    (opacity === undefined ? "" : `;opacity:${opacity}`)
  );
}

/**
 * Inline SVG swatch geometry for a legend entry. Draws the sample line and
 * arrowhead directly without `<marker>` ids so SVG, Svelte and Vue stay
 * id-collision-free and DOM-identical.
 */
export function linkLegendSwatchGeometry(
  style: LinkLegendStyleKey,
  widths?: Pick<LayoutMetrics, "linkStrokeWidth" | "linkRelatedStrokeWidth" | "linkEmphasisStrokeWidth">,
): LinkLegendSwatchGeometry {
  const emphasized = style.emphasis === "emphasis";
  const stroke = emphasized ? EMPHASIS_STROKE : EDGE_STROKE;
  const strokeWidth = connectorStrokeWidth(style, widths);
  const dashArray = connectorDashArray(style.strokeStyle);
  const tipX = LINK_LEGEND_SWATCH_WIDTH - 2;
  const lineEnd = style.arrowhead === "none" ? tipX : tipX - 8;
  const linePath = `M2 8H${lineEnd}`;
  const arrowBaseX = tipX - 10;

  if (style.arrowhead === "none") {
    return {
      viewBox: `0 0 ${LINK_LEGEND_SWATCH_WIDTH} ${LINK_LEGEND_SWATCH_HEIGHT}`,
      width: LINK_LEGEND_SWATCH_WIDTH,
      height: LINK_LEGEND_SWATCH_HEIGHT,
      linePath,
      stroke,
      strokeWidth,
      ...(dashArray === undefined ? {} : { dashArray }),
    };
  }
  return {
    viewBox: `0 0 ${LINK_LEGEND_SWATCH_WIDTH} ${LINK_LEGEND_SWATCH_HEIGHT}`,
    width: LINK_LEGEND_SWATCH_WIDTH,
    height: LINK_LEGEND_SWATCH_HEIGHT,
    linePath,
    arrowPath: `M${arrowBaseX} 3L${tipX} 8L${arrowBaseX} 13Z`,
    stroke,
    strokeWidth,
    ...(dashArray === undefined ? {} : { dashArray }),
    arrowFill: stroke,
  };
}
