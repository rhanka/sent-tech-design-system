import { withArchimateMetrics } from "../layout/archimateGeometry.js";
import { archimateRelationOf, type ArchimateRelationSpec } from "./archimate-sparx.js";
import {
  archimate2Profile,
  createProfileRegistry,
  dataflowProfile,
  erdProfile,
  flowIndex,
  generic2Profile,
  parentOccurrenceOf,
  parseProcessFlowExtension,
  processProfile,
  representativeOf,
  resolveArrowhead,
  sequenceProfile,
  resolveDashPattern,
  resolveLinkEmphasis,
  shippedExecutorBindings,
  stateProfile,
  STATE_PROFILE_ID,
  uml2Profile,
  validateDocument,
  type ArrowheadKind,
  type Diagnostic,
  type FlowIndex,
  type FlowStep,
  type LinkEmphasis,
  type StrokeStyle,
} from "@sentropic/diagram-core";
import { FLOW_BADGE_FONT_SIZE, type FlowArrow, type FlowBundle, type FlowVisibleTarget } from "../layout/flows.js";
import { NARROW_TEXT_FLOOR_CSS_PX } from "../layout/narrowTwoUp.js";
import { narrowWrapWords } from "./narrowText.js";
import { narrowTypographyAtZoom } from "../layout/narrowTypography.js";
import { rectContainsRect, rectFromPoints } from "../geometry.js";
import { computeProcessStepNumbers } from "../layout/process.js";
import { DEFAULT_FLOW_STRINGS, type Visible } from "./flowModel.js";
import type { DiagramSceneFigureLabels } from "./diagramSceneTypes.js";
import { measureErdCard, renderErdMarkerSvg, erdText, wrapErdText, placeErdRoleLabels, ERD_GEOMETRY, type ErdCard } from "./erd.js";
import { measureProcessBox, PROCESS_BOX_GEOMETRY, type ProcessBoxModel } from "./process.js";
import { measureState, stateTransitionLabel, type StateBoxModel } from "./lifecycle.js";
import type { EntityRef, ErdCardinality } from "@sentropic/diagram-core";
/**
 * `DiagramSceneFigure` — the pure half of the scene host (DC-2a lot L4,
 * SPEC_EVOL_DC2A §4.3, §5, §6.7, Appendix D).
 *
 * Everything here is a function of its arguments: no `window`, no
 * `document`, no timer. The Svelte and Vue hosts own the DOM reads (figure
 * width, viewport height, token values, reduced-motion query) and feed
 * them in.
 *
 * The host consumes the public API of `@sentropic/diagram-canvas` only
 * (layout, scene, camera). The semantic-document and view types are read
 * off the layout signature, so this package names no other diagram layer.
 */
import {
  buildScene,
  sceneNodes,
  sceneEdges,
} from "../scene.js";
import {
  cameraFit,
  clampZoom,
  DEFAULT_EDGE_LABEL_SIZE,
  DEFAULT_LINK_PRIMARY_STROKE_WIDTH,
  DEFAULT_LINK_RELATED_STROKE_WIDTH,
  DEFAULT_LINK_STROKE_WIDTH,
  DEFAULT_LINK_EMPHASIS_STROKE_WIDTH,
  DEFAULT_MIN_READABLE_SCALE,
  FIT_PAINT_INSET,
  MIN_EDGE_LABEL_CSS_PX,
  MIN_ERD_EDGE_LABEL_CSS_PX,
  PORTRAIT_LABEL_PAINT_SLACK_CSS_PX,
  type CameraFit,
} from "../camera.js";
import { diagramAnatomyOf, isR7ConnectorPresentation } from "../r7Mode.js";
import { rectUnion, rectsIntersect } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";
import {
  CONTENT_INSET,
  DEFAULT_ALLOCATED_LINES,
  scaleEdgeLabelMeasurer,
  type LineMeasurer,
} from "../layout/measure.js";
import {
  type LayoutMetrics,
  type LayoutOptions,
  type LayoutResult,
  type LevelOrientation,
  type RowPackOptions,
} from "../layout/types.js";
// hf-narrow L6e: the metric defaults are imported from the leaf module rather
// than through `../layout/types.js`, because this module and `layout/measured.js`
// import each other (L6d) and a default read through that cycle could be
// `undefined` at module-eval time (L6d §6).
import { DEFAULT_LAYOUT_METRICS } from "../layout/metrics.js";
import type { LayoutHints } from "../layout/hints.js";
import type { LayoutCacheStats } from "../layout/cache.js";
import { layoutFolded, layoutMeasured } from "../layout/measured.js";
import { placeEdgeLabels, relationRoute } from "../layout/labels.js";

import { measureBundleLabel, type BundleLabelGroup } from "../layout/bundleLabel.js";
import { edgeLabelPlacement, LABEL_CLEARANCE_REFERENCE_SCALE } from "../layout/labels.js";
import {
  resolveCategoryTokenToPaint,
  resolveDirectDiagramTone,
  type DiagramTonePaint,
} from "./categoryTone.js";
import { archimateMarkFor, getArchimateGlyph, getDiagramGlyph } from "./registry.js";
import { anatomyZoneGeometry, lineBoxHeight, ZONE_GEOMETRY } from "./diagramCardModel.js";
import {
  buildSceneLinkLegend,
  collectLegendEntityMarks,
  findLegendPocket,
  inferLegendLocale,
  LINK_LEGEND_GAP,
  measureSceneLinkLegend,
  placeSceneLinkLegend,
  resolveLegendKeySwatch,
  type AuthoredCombinedLegend,
  type AuthoredLegendKeySwatch,
  type LinkLegendAnchor,
  type SceneLinkLegend,
} from "./linkLegend.js";
import { attachPortraitLabels, clearSceneLabels, placeSceneLinkLabels, portraitLabelFindings } from "./sceneLabelClearance.js";
import { assignProcessCategorySwatches, processCategorySlotSwatch, type ProcessCategorySwatch } from "./process.js";
export interface ProcessRoleLegendEntry {
  readonly category: string;
  readonly label: string;
  readonly fill: string;
  readonly stroke: string;
  readonly rowY: number;
  readonly rowHeight: number;
}
export interface ProcessRoleLegend {
  readonly title: string;
  readonly rect: Rect;
  readonly anchor: "right" | "bottom";
  readonly entries: readonly ProcessRoleLegendEntry[];
  readonly padding: number;
  readonly headerHeight: number;
  readonly rowHeight: number;
  readonly rowGap: number;
  readonly swatchWidth: number;
  readonly swatchHeight: number;
  readonly swatchGap: number;
  readonly fontSize: number;
}
import type { DiagramAnatomy } from "./diagramCardModel.js";

import { connectorPath, DEFAULT_EDGE_CORNER_RADIUS, parseConnectorPath } from "./connectorPath.js";
import { connectorStrokeWidth } from "./connectorStyle.js";
import {
  computeNeighborArrivalSpacing,
  extractEdgeArrivalSegment,
  resolveConnectorHead,
  resolveConnectorHeadCssSpec,
  type EdgeArrivalSegment,
  type SceneEdgeHead,
} from "../layout/connectorHead.js";
export { connectorPath, parseConnectorPath, simplifyElbowPoints, DEFAULT_EDGE_CORNER_RADIUS } from "./connectorPath.js";
export {
  CONNECTOR_HEAD_SPECS,
  computeNeighborArrivalSpacing,
  extractEdgeArrivalSegment,
  resolveConnectorHead,
  resolveConnectorHeadCssSpec,
  type ConnectorHeadCssSpec,
  type ConnectorWeightTier,
  type EdgeArrivalSegment,
  type SceneEdgeHead,
} from "../layout/connectorHead.js";
export {
  ARROWHEAD_MARKER_GEOMETRY,
  connectorDashArray,
  connectorDashPaint,
  connectorMarkerIds,
  connectorMarkerKind,
  connectorMarkerRef,
  extraConnectorMarkers,
  type ConnectorMarkerEdgeInput,
  type ConnectorMarkerIds,
  type ConnectorMarkerSpec,
} from "./connectorStyle.js";
export {
  ALL_LINK_LEGEND_STYLES,
  buildSceneLinkLegend,
  collectLegendEntityMarks,
  collectLinkLegendStyles,
  defaultLegendMarkLabel,
  defaultLegendTitle,
  defaultLinkStyleLabel,
  findLegendPocket,
  inferLegendLocale,
  LINK_LEGEND_ARROWHEAD_ORDER,
  LINK_LEGEND_CORNER_RADIUS,
  LINK_LEGEND_EMPHASIS_ORDER,
  LINK_LEGEND_FONT_SIZE,
  LINK_LEGEND_GAP,
  LINK_LEGEND_HEADER_GAP,
  LINK_LEGEND_HEADER_HEIGHT,
  LINK_LEGEND_MIN_WIDTH,
  LINK_LEGEND_PADDING,
  LINK_LEGEND_POCKET_CLEARANCE,
  LINK_LEGEND_ROW_GAP,
  LINK_LEGEND_ROW_HEIGHT,
  LINK_LEGEND_STROKE_ORDER,
  LINK_LEGEND_SWATCH_GAP,
  LINK_LEGEND_SWATCH_HEIGHT,
  LINK_LEGEND_SWATCH_WIDTH,
  linkLegendBoxStyle,
  linkLegendSwatchGeometry,
  linkStyleKey,
  measureLegendProbe,
  measureSceneLinkLegend,
  placeSceneLinkLegend,
  resolveLegendKeySwatch,
  type AuthoredCombinedLegend,
  type AuthoredLegendKeySwatch,
  type BuildSceneLinkLegendInput,
  type LegendEntityMark,
  type LegendEntityMarkKind,
  type LegendLocale,
  type LinkLegendAnchor,
  type LinkLegendEdgeInput,
  type LinkLegendEntry,
  type LinkLegendStyleKey,
  type LinkLegendSwatchGeometry,
  type MeasuredSceneLinkLegend,
  type MeasureSceneLinkLegendInput,
  type SceneLinkLegend,
  type SceneLinkLegendAnchor,
} from "./linkLegend.js";
export {
  DEFAULT_EDGE_LABEL_SIZE,
  DEFAULT_LINK_STROKE_WIDTH,
  DEFAULT_LINK_RELATED_STROKE_WIDTH,
  DEFAULT_LINK_PRIMARY_STROKE_WIDTH,
  DEFAULT_LINK_EMPHASIS_STROKE_WIDTH,
  isR7ConnectorPresentation,
};

/** The semantic document the layout engine reads. */
export type SceneDocument = Parameters<typeof layoutMeasured>[0];
/** A view document: the optional retained source view, and the emitted view. */
export type SceneView = NonNullable<Parameters<typeof layoutMeasured>[2]>;
/** An occurrence id of a view (`occurrence:…`). */
export type SceneOccurrenceRef = NonNullable<LayoutOptions["collapsed"]>[number];
export type ScenePresentation = NonNullable<LayoutOptions["presentation"]>;
type SceneEntityPresentation = ScenePresentation["entities"][string];
export type SceneLaidOut = Extract<LayoutResult, { readonly status: "laid-out" }>;
export type SceneOrientations = Readonly<Record<string, LevelOrientation>>;

/** Named public boundary keeps host declaration emission in the canvas layer. */
export interface SceneLayoutCache {
  layout(document: SceneDocument, options: LayoutOptions, sourceView?: SceneView): LayoutResult;
  layoutFolded(document: SceneDocument, sourceView: SceneView, options: LayoutOptions): LayoutResult;
  has(document: SceneDocument, options: LayoutOptions, sourceView?: SceneView): boolean;
  clear(): void;
  dispose(): void;
  stats(): LayoutCacheStats;
}

/**
 * Default layout report width. The measured path never re-packs on it (D-3).
 * Hosts use the measured frame width for the camera fit (Z-8).
 */
export const DEFAULT_SCENE_TARGET_WIDTH = 1440;
/**
 * Edge-label wrapping width of the measured path (`measured.ts`, §4.6.3
 * step 5). The engine does not export it; the label replay must measure
 * with the same allocation or the replayed boxes drift from the engine's.
 */
export const EDGE_LABEL_ALLOCATION = 400;
/**
 * PR #441 L6c (design §5): the phone narrow path gives a link label at most two
 * lines of whole words, cut with `…` past that — the full text travels in the
 * label's `title`.
 */
export const NARROW_EDGE_LABEL_MAX_LINES = 2;
/** Wrapping width of a repriced phone link label, world px at the floor size. */
export const NARROW_EDGE_LABEL_ALLOCATION = 220;
/** Zoom ratio of one button or key step. */
export const ZOOM_STEP_RATIO = 1.2;
/** Zoom ratio per wheel delta unit (Ctrl + wheel, trackpad pinch). */
export const WHEEL_ZOOM_RATE = 0.0015;

export interface DiagramSceneSize {
  readonly width: number;
  readonly height: number;
}

/** Drawing union size at zoom 1, available without measuring rendered elements. */
export function sceneContentSize(result: LayoutResult | undefined): DiagramSceneSize {
  return result?.status === "laid-out" ? { width: result.fit.width, height: result.fit.height } : { width: 0, height: 0 };
}

/** Presentation data keyed by profile:type (or type), kept outside semantic profiles. */
export type SceneIconBindings = Readonly<Record<string, { readonly icon?: string; readonly role?: string; readonly shape?: "component" | "flow" | "erd" | "note" }>>;
export const ROLE_ICONS: Readonly<Record<string, string>> = { card: "base", zone: "cluster", store: "db", actor: "user", api: "api", runtime: "server" };

export function resolveScenePresentation(document: SceneDocument, presentation: ScenePresentation,
  bindings: SceneIconBindings = {}, strict = true, view?: SceneView, resolveGlyph: (name: string) => import("./diagramCardModel.js").DiagramGlyphPaths | undefined = getDiagramGlyph,
  options: { readonly depthParityStart?: 0 | 1 } = {}) {
  const missing: string[] = [];
  /**
   * View-level anatomy default (DE-1): a view pins `diagram-anatomy/v1 | v2`
   * and its boxes inherit the pin unless they carry their own. Absent
   * everywhere means `"v1"` — existing views do not move.
   */
  const withViewAnatomy = <T extends { readonly anatomy?: DiagramAnatomy; readonly align?: "left" | "center" }>(id: string, entry: T): T => {
    const anatomy = diagramAnatomyOf(presentation, view, id);
    const resolved = entry.anatomy === undefined && anatomy === "v2" ? { ...entry, anatomy } : entry;
    // View-level centring applies only when explicitly requested on compact v2 anatomy.
    if (resolved.anatomy !== "v2" && resolved.align === "center") {
      const { align: _ignored, ...rest } = resolved;
      return rest as T;
    }
    return resolved;
  };
  /**
   * Owner 05/12 — existing vs proposed. An entry may carry the authored
   * `status: "proposed"` word; the renderers only know the neutral `proposed`
   * flag (dashed box/frame border), so the word is projected onto it here.
   * `status: "existing"` (or absent) stays solid.
   */
  const withProposedStatus = <T extends object>(entry: T): T =>
    (entry as { readonly status?: unknown; readonly proposed?: unknown }).status === "proposed" &&
    (entry as { readonly proposed?: unknown }).proposed !== true
      ? ({ ...entry, proposed: true } as T)
      : entry;
  const entities = Object.fromEntries(Object.entries(presentation.entities).map(([id, raw]) => {
    const entry = withProposedStatus(raw);
    if (entry.form !== "card" && entry.form !== "container" && entry.form !== "legend") return [id, withViewAnatomy(id, entry)];
    const entityId = view?.entityOccurrences[id]?.entity ?? id.replace(/^occurrence:e\./, "entity:");
    const entity = document.entities[entityId];
    if (entity?.profile === "erd@1" || entity?.profile === "process@1" || entity?.profile === "dataflow@1" || entity?.profile === "state@1") {
      return [id, withViewAnatomy(id, entry)];
    }
    const binding = bindings[entity === undefined ? "" : entity.profile + ":" + entity.type] ?? bindings[entity?.type ?? ""];
    if (binding?.shape !== undefined && binding.shape !== "component") return [id, withViewAnatomy(id, { ...entry, icon: entry.icon ?? "none" })];
    const role = binding?.role ?? (entry.form === "card" ? "card" : "zone");
    const icon = entry.icon ?? binding?.icon ?? ROLE_ICONS[role];
    if (icon === "none") return [id, withViewAnatomy(id, { ...entry, icon: "none" })];
    if (icon === undefined || resolveGlyph(icon) === undefined) {
      missing.push(id);
      return [id, withViewAnatomy(id, { ...entry, icon: strict ? "unknown" : "none" })];
    }
    return [id, withViewAnatomy(id, { ...entry, icon })];
  }));
  /**
   * Owner addendum 1 — stamp nesting depth from the view groups (or from
   * semantic `contains` relations when no view is supplied) onto zone
   * entries (top level `0`), so frames alternate without page code. Entries
   * pinning their own depth keep it; card entries are untouched (their
   * semantic tints never change). The selectable `startParity` rides along
   * the same way when the scene selects it.
   */
  const startParity = options.depthParityStart ?? 0;
  const hasViewGroups = view !== undefined && Object.keys(view.groups).length > 0;
  const semanticParentOf = new Map<string, string>();
  if (!hasViewGroups && document.relations !== undefined) {
    for (const relation of Object.values(document.relations)) {
      const baseType = document.typeDefinitions?.[relation.type]?.baseType ?? relation.type;
      if (baseType !== "contains" && !(relation.profile === "archimate@2" && baseType === "groupingContainment")) continue;
      const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target;
      const child = relation.endpoints.find((endpoint) => endpoint.role === "child")?.target;
      if (parent !== undefined && child !== undefined) semanticParentOf.set(child, parent);
    }
  }
  const depthOf = (id: string): number => {
    let depth = 0;
    const seen = new Set<string>();
    if (hasViewGroups) {
      for (let parent = parentOccurrenceOf(view, id as SceneOccurrenceRef); parent !== undefined && !seen.has(parent); parent = parentOccurrenceOf(view, parent)) {
        seen.add(parent);
        depth += 1;
      }
      return depth;
    }
    const entityId = view?.entityOccurrences[id]?.entity ?? id.replace(/^occurrence:e\./, "entity:");
    for (let parent = semanticParentOf.get(entityId); parent !== undefined && !seen.has(parent); parent = semanticParentOf.get(parent)) {
      seen.add(parent);
      depth += 1;
    }
    return depth;
  };
  /**
   * Owner 02/12 — complete wrapper boxes: a `generic@2` container carries its
   * kicker and description as domain data (optional `kicker` / `description`
   * attributes). Missing presentation slots inherit the semantic name,
   * kicker and description. Authored presentation text takes precedence.
   */
  const withDomainText = (id: string, entry: SceneEntityPresentation): SceneEntityPresentation => {
    if (entry.form !== "container") return entry;
    const entityId = view?.entityOccurrences[id]?.entity ?? id.replace(/^occurrence:e\./, "entity:");
    const entity = document.entities[entityId];
    if (entity?.profile !== "generic@2") return entry;
    const textOf = (name: string): string | undefined => {
      const value = entity.attributes?.[name];
      return value?.kind === "text" && typeof value.value === "string" && value.value.trim() !== "" ? value.value : undefined;
    };
    const title = entry.text.title === undefined ? textOf("name") : undefined;
    const kicker = entry.text.kicker === undefined ? textOf("kicker") : undefined;
    const body = entry.text.body === undefined && entry.text.detail === undefined && entry.text.subtitle === undefined
      ? textOf("description") : undefined;
    if (title === undefined && kicker === undefined && body === undefined) return entry;
    return { ...entry, text: {
      ...entry.text,
      ...(title === undefined ? {} : { title }),
      ...(kicker === undefined ? {} : { kicker }),
      ...(body === undefined ? {} : { body }),
    } };
  };
  const stamped = Object.fromEntries(Object.entries(entities).map(([id, raw]) => {
    const entry = withDomainText(id, raw);
    const zone = entry as { readonly form?: string; readonly depth?: number; readonly depthParityStart?: 0 | 1; readonly proposed?: boolean };
    if (zone.form !== "container" && zone.form !== "legend") return [id, entry];
    // Lean stamps: the top level and the default parity need no key
    // (absent means `0` / `0` everywhere downstream). Explicit depth pins are
    // preserved while still inheriting a non-default scene `depthParityStart`.
    // A proposed zone keeps its status flag through the stamp.
    const depth = zone.depth === undefined ? depthOf(id) : undefined;
    const needsParity = zone.depthParityStart === undefined && startParity !== 0;
    if ((depth === undefined || depth === 0) && !needsParity) return [id, entry];
    return [id, {
      ...entry,
      ...(depth === undefined || depth === 0 ? {} : { depth }),
      ...(needsParity ? { depthParityStart: startParity } : {}),
    }];
  }));
  return { presentation: { ...presentation, entities: stamped }, missing };
}

export interface SceneLayoutInput {
  readonly iconBindings?: SceneIconBindings;
  readonly strictIcons?: boolean;
  /**
   * Owner addendum 1 — selectable start parity for the depth rule: `1`
   * flips which parity the top level takes. Absent means `0`.
   */
  readonly depthParityStart?: 0 | 1;
  /** Opt-in informational `zone-surface-same` diagnostic on untinted leaf cards inside `surface1` zones. */
  readonly reportSurfaceSame?: boolean;
  /** Opt-in non-blocking convention lints (DE-2 asks 5 & 6). Off by default. */
  readonly conventions?: LayoutOptions["conventions"];
  /** Automatic link-style legend anchor (`"right"` default; `"none"` suppresses). */
  readonly legend?: LinkLegendAnchor;
  /** Heading for the automatic link-style legend strip (defaults to `"Legend"`). */
  readonly legendTitle?: string;
  /** Optional custom labels for automatic link-style legend entries, keyed by `linkStyleKey(...)`. */
  readonly legendLabels?: Readonly<Record<string, string>>;
  /** View-level category palette overrides (`category` -> palette slot, token, or CSS colour). */
  readonly palette?: Readonly<Record<string, string>>;
  readonly resolveGlyph?: (name: string) => import("./diagramCardModel.js").DiagramGlyphPaths | undefined;
  readonly cache?: SceneLayoutCache;
  readonly document: SceneDocument;
  /** Retained source view (authored occurrences, fold groups). Optional: the engine synthesises one. */
  readonly view?: SceneView;
  readonly registry: LayoutOptions["registry"];
  readonly bindings?: LayoutOptions["bindings"];
  readonly presentation: ScenePresentation;
  readonly measureLines: LineMeasurer;
  readonly collapsed: readonly SceneOccurrenceRef[];
  readonly hints?: LayoutHints;
  readonly metrics?: Partial<LayoutMetrics>;
  readonly flows?: LayoutOptions["flows"];
  readonly flowTokens?: LayoutOptions["flowTokens"];
  readonly rowPack?: RowPackOptions;
  readonly targetWidth?: number;
  readonly minReadableScale?: number;
  /** hf-narrow Fix-3: the host display scale that sizes the narrow phone column ({@link LayoutOptions.maxDisplayScale}). */
  readonly maxDisplayScale?: number;
  readonly phoneKeepsWideCards?: boolean;
  /** Opt-in wrapped `process@1` layout (Focus dossier path); default off. */
  readonly processRowWrap?: boolean;
  /** Opt-in phone two-up packing; the host enables it when the pair fits the design column (`narrowPairEnabled`). */
  readonly narrowTwoUp?: boolean;
  readonly previousOrientation?: SceneOrientations;
}

/**
 * One full layout pass (§6.5: fold → measure → place → route, never patched).
 * Row-pack is always selected: an absent `rowPack` resolves to the DS
 * defaults. `measureText` is the compatibility measurer the measured path
 * never calls; it is derived from the shared line measurer so the type's
 * required field carries no second metric source.
 */
export function layoutScene(input: SceneLayoutInput): LayoutResult {
  const resolved = resolveScenePresentation(input.document, input.presentation, input.iconBindings, input.strictIcons, input.view, input.resolveGlyph,
    input.depthParityStart === undefined ? {} : { depthParityStart: input.depthParityStart });
  const hasAuthoredLegend =
    isR7ConnectorPresentation(resolved.presentation, input.view, input.document) &&
    Object.values(resolved.presentation.entities).some((entry) => entry.form === "legend");
  const forwardLegendMeta = input.hints?.composition !== undefined || hasAuthoredLegend;
  const archimateLayoutMetrics = withArchimateMetrics(input.document, input.metrics);
  const options: LayoutOptions = {
    registry: input.registry,
    ...(input.flows === undefined ? {} : { flows: input.flows }),
    ...(input.flowTokens === undefined ? {} : { flowTokens: input.flowTokens }),
    ...(input.bindings === undefined ? {} : { bindings: input.bindings }),
    measureText: (text) => {
      const layout = input.measureLines({
        text,
        role: "body",
        availableWidth: Number.MAX_SAFE_INTEGER,
        allocatedLines: 1,
        folded: false,
      });
      return { width: layout.width, height: layout.height };
    },
    presentation: resolved.presentation,
    measureLines: input.measureLines,
    collapsed: input.collapsed,
    ...(input.hints === undefined ? {} : { hints: input.hints }),
    ...(archimateLayoutMetrics === undefined ? {} : { metrics: archimateLayoutMetrics }),
    rowPack: input.rowPack ?? {},
    targetWidth: input.targetWidth ?? DEFAULT_SCENE_TARGET_WIDTH,
    ...(input.minReadableScale === undefined ? {} : { minReadableScale: input.minReadableScale }),
    ...(input.maxDisplayScale === undefined ? {} : { maxDisplayScale: input.maxDisplayScale }),
    ...(input.phoneKeepsWideCards === undefined ? {} : { phoneKeepsWideCards: input.phoneKeepsWideCards }),
    ...(input.processRowWrap === undefined ? {} : { processRowWrap: input.processRowWrap }),
    ...(input.narrowTwoUp === undefined ? {} : { narrowTwoUp: input.narrowTwoUp }),
    ...(input.previousOrientation === undefined ? {} : { previousOrientation: input.previousOrientation }),
    ...(input.reportSurfaceSame === undefined ? {} : { reportSurfaceSame: input.reportSurfaceSame }),
    ...(input.conventions === undefined ? {} : { conventions: input.conventions }),
    ...(input.hints?.composition !== undefined && input.legend !== undefined ? { legend: input.legend } : {}),
    ...(forwardLegendMeta && input.legendTitle !== undefined ? { legendTitle: input.legendTitle } : {}),
    ...(forwardLegendMeta && input.legendLabels !== undefined ? { legendLabels: input.legendLabels } : {}),
  };
  const result = input.cache !== undefined
    ? (input.view === undefined
      ? input.cache.layout(input.document, options)
      : input.cache.layoutFolded(input.document, input.view, options))
    : input.view === undefined
    ? layoutMeasured(input.document, options)
    : layoutFolded(input.document, input.view, options);
  return result.status !== "laid-out" || resolved.missing.length === 0 ? result : { ...result, warnings: [...result.warnings, ...resolved.missing.map(id => ({ code: "card-icon-missing" as const, refs: [id], message: "No icon resolves for this component; strict mode displays unknown" }))] };
}

/** Collapsed occurrence ids recorded by a view's fold groups. */
export function collapsedOccurrencesOf(view: SceneView | undefined): SceneOccurrenceRef[] {
  if (view === undefined) return [];
  const found: SceneOccurrenceRef[] = [];
  for (const key of Object.keys(view.groups).sort()) {
    const group = view.groups[key] as { readonly occurrence?: SceneOccurrenceRef; readonly collapsed?: boolean };
    if (group.collapsed === true && group.occurrence !== undefined) found.push(group.occurrence);
  }
  return found;
}

export type SceneNodeKind = "card" | "zone" | "legend-key" | "label" | "erd" | "process" | "state";

export interface SceneNodeModel {
  readonly occurrence: SceneOccurrenceRef;
  readonly entity: string;
  readonly kind: SceneNodeKind;
  /** Zones only: drawn as the atomic card (collapsed) or as the frame. */
  readonly collapsed: boolean;
  readonly rect: Rect;
  readonly z?: number;
  readonly presentation?: SceneEntityPresentation;
  /** Text of a node with no card form (L-R12 label) or of a legend key. */
  readonly text: string;
  /** Resolved category fill & stroke swatch for `r7` `legend-key` items. */
  readonly swatch?: AuthoredLegendKeySwatch;
  /** Normalized category key or legacy tone name for this node. */
  readonly tone?: string;
  /** Resolved category colour paint for cards and zones (`r7` + direct category tones). */
  readonly tonePaint?: DiagramTonePaint;
  /** Combined link-style & entity-mark legend entries painted inside an `r7` authored legend frame. */
  readonly combinedLegend?: AuthoredCombinedLegend;
  readonly erd?: ErdCard;
  readonly processBox?: ProcessBoxModel;
  readonly stateBox?: StateBoxModel;
}

/**
 * Paint plane of a node, relative to the connectors. A scene paints, bottom
 * to top: every `frame`, the connectors, every `box`, then badges and labels.
 *
 * A `frame` is the surface of an expanded zone: it carries an opaque fill and
 * holds the boxes its relations join, so a connector painted under it is
 * hidden along its whole run inside the zone while its label, painted last,
 * stays visible. The frame also paints its own footer text where routes run:
 * the connector layer is masked over it (`sceneConnectorMask`), so a route
 * leaving a zone passes behind its footer text. A `box` is atomic (card, collapsed zone, legend
 * key, label node): a route ends on its border and stays under it. An ERD card paints on the
 * `frame` plane: its notation ends every relationship with a cardinality marker and labels the
 * connector, so the card must sit under both (DESIGN-r2 §10.2).
 *
 * The order matches the scene frame (`scene.ts`): a container sits on a
 * negative plane, a connector between two cards on plane 0, under the cards.
 */
export type ScenePaintPlane = "frame" | "box";

export function scenePaintPlane(
  node: Pick<SceneNodeModel, "kind" | "collapsed" | "processBox"> & { readonly stateBox?: StateBoxModel; readonly z?: number },
): ScenePaintPlane {
  if (node.kind === "process" && node.processBox?.kind === "lane") return "frame";
  if (node.kind === "state" && node.stateBox?.variant === "composite" && (node.z ?? 0) < 0) return "frame";
  // RC2: an ERD paints cards, then connectors, then IE cardinality markers,
  // then relationship pills (DESIGN-r2 §10.2). Painting a card as a `box` puts
  // it above the connectors, so it hides the markers its own relationships end
  // with. The plane is part of the shared scene model, so the static SVG and
  // every framework host obey the same order from one rule.
  if (node.kind === "erd") return "frame";
  return node.kind === "zone" && !node.collapsed ? "frame" : "box";
}

/** The nodes of one paint plane, in the scene's own bottom-to-top order. */
export function sceneNodesOnPlane<
  T extends Pick<SceneNodeModel, "kind" | "collapsed" | "processBox"> & { readonly stateBox?: StateBoxModel; readonly z?: number },
>(
  nodes: readonly T[],
  plane: ScenePaintPlane,
): readonly T[] {
  return nodes.filter((node) => scenePaintPlane(node) === plane);
}

/** World margin of the connector mask around the scene bounds: stroke, arrow heads and markers stay inside. */
export const CONNECTOR_MASK_MARGIN = 64;
/**
 * World slack of a connector cutout beyond the label clearance. The cutout is
 * derived from the measured footer width and the frozen line box; the slack
 * absorbs the difference between that measure and the rendered ink: measured
 * in a browser at the readability floor, the ink reaches half a world unit
 * past the measured box, and a connector end is painted one stroke further.
 */
export const CONNECTOR_CUTOUT_SLACK = 3;

export interface SceneConnectorMask {
  /** The painted region: the scene bounds grown by `CONNECTOR_MASK_MARGIN`. */
  readonly region: Rect;
  /** The boxes cut out of it (`SceneModel.connectorCutouts`). */
  readonly cutouts: readonly Rect[];
}

/**
 * The mask of the connector layer: everything is painted but the footer text
 * of the expanded zones. `undefined` when there is nothing to cut out (no
 * expanded zone with a footer): the layer then needs no mask at all.
 */
export function sceneConnectorMask(scene: Pick<SceneModel, "bounds" | "connectorCutouts">): SceneConnectorMask | undefined {
  if (scene.bounds === undefined || scene.connectorCutouts.length === 0) return undefined;
  const { x, y, width, height } = scene.bounds;
  return {
    region: { x: x - CONNECTOR_MASK_MARGIN, y: y - CONNECTOR_MASK_MARGIN, width: width + 2 * CONNECTOR_MASK_MARGIN, height: height + 2 * CONNECTOR_MASK_MARGIN },
    cutouts: scene.connectorCutouts,
  };
}

export interface SceneEdgeModel {
  readonly directed: boolean;
  readonly arrows: readonly FlowArrow[];
  readonly flow?: FlowStep;
  readonly bundle?: FlowBundle;
  readonly occurrence: SceneOccurrenceRef;
  readonly combCarrier?: string;
  readonly points: readonly Vec2[];
  readonly markers?: string;
  /** True when this edge uses the r7 rounded-elbow / dedicated link-token connector path (REQ-R7-11..17). */
  readonly r7?: true;
  /** Closed dash-pattern word from the view/presentation (`solid | dashed | dotted`). */
  readonly strokeStyle?: StrokeStyle;
  /** Closed arrowhead word from the view/presentation (`arrow | none`). */
  readonly arrowhead?: ArrowheadKind;
  /** archimate@2 relation: its notation line style and heads, painted by the Sparx-faithful painter. */
  readonly archimate?: ArchimateRelationSpec;
  /** Closed link-emphasis word from the view/presentation (`default | emphasis`). */
  readonly emphasis?: LinkEmphasis;
  /** Single-source trimmed arrowhead geometry computed at `clearanceZoom` (DE3-L2b). */
  readonly head?: SceneEdgeHead;
}

export interface SceneLabelModel {
  readonly occurrence: SceneOccurrenceRef;
  readonly lines: readonly string[];
  readonly box: Rect;
  readonly title?: string;
  readonly bundle?: { readonly header: string; readonly groups: readonly BundleLabelGroup[] };
  readonly leader?: readonly Vec2[];
  readonly erd?: boolean;
  /** A pill sized and placed by the ERD plan: painted at 12 world units on its own box (§8). */
  readonly erdPill?: true;
  readonly onRoute?: true;
}

type SceneLabelPlacement = ReturnType<typeof placeSceneLinkLabels<SceneLabelModel>>;
const labelPlacementByLayout = new WeakMap<SceneLaidOut, Map<string, SceneLabelPlacement>>();

export interface SceneBadgeModel {
  readonly id: string;
  readonly occurrence: SceneOccurrenceRef;
  readonly kind: "step" | "count";
  readonly text: string;
  readonly box: Rect;
  readonly target: Visible;
  /** Painted font size, world px: present only on a narrow drawing (design §6). */
  readonly fontSize?: number;
}
export interface SceneModel {
  /** World font size for an edge label in a fitted overview, when enlarged for readability. */
  readonly overviewEdgeLabelSize?: number;
  /**
   * hf-narrow r7 L3 (design §2, §6): the phone typography the layout resolved —
   * every visible role at `max(authored, floor / designScale)`. Absent on a
   * desktop drawing, so every painter keeps its frozen sizes there and the wide
   * output stays byte-identical.
   */
  readonly narrowTypography?: import("../layout/narrowTypography.js").NarrowTypography;
  readonly badges: readonly SceneBadgeModel[];
  readonly flows: FlowIndex;
  readonly flowTargets: Readonly<Record<string, FlowVisibleTarget>>;
  readonly nodeTargets: readonly { readonly occurrence: SceneOccurrenceRef; readonly entity: string; readonly anchor: { readonly x: number; readonly y: number } }[];
  readonly flowRepresentatives: Readonly<Record<string, string>>;
  readonly flowEnds: Readonly<Record<string, readonly string[]>>;
  readonly flowAncestors: Readonly<Record<string, readonly string[]>>;
  readonly flowSummaryLabels: Readonly<Record<string, string>>;
  readonly contentSize: DiagramSceneSize;
  /** Bottom to top, in the scene's paint order. */
  readonly nodes: readonly SceneNodeModel[];
  readonly edges: readonly SceneEdgeModel[];
  readonly labels: readonly SceneLabelModel[];
  /** True when the scene uses the r7 connector path (`REQ-R7-11..17`); false for existing v1, ERD, and flow scenes (`REQ-R7-28`). */
  readonly r7Connectors: boolean;
  /** True for `process@1` scenes that keep rounded `r7` routing at `2.5px` `edgeStroke` (`REQ-R7-28`). */
  readonly processConnectors?: true;
  /**
   * Footer text box of every expanded zone, grown by the label clearance: the
   * one text a frame paints where routes run. A route may cross a zone footer
   * or follow it on its way out (the router keeps every route out of a title
   * band, not out of a footer band), so the connector layer is masked over
   * these boxes: a connector is painted above the frame surface and passes
   * behind the footer text, never through it.
   */
  readonly connectorCutouts: readonly Rect[];
  /**
   * Automatic legend of the visible link styles actually used in this fold
   * state, anchored on an edge strip outside the functional zones (`undefined`
   * when fewer than two distinct styles are visible or `legend: "none"`).
   */
  readonly linkLegend?: SceneLinkLegend;
  /**
   * Role legend for `process@1` stage flows: one square swatch per distinct
   * step `category` resolved through the category palette (`undefined` when
   * fewer than two roles are used). Painted as `data-scene-legend` in every
   * host so `renderSceneSvg`, Svelte and Vue stay byte-identical.
   */
  readonly processLegend?: ProcessRoleLegend;
  /**
   * Fit bbox (BF-7): `rectUnion(scene.bounds, placed label boxes, linkLegend.rect)`.
   * `undefined` for an empty scene.
   */
  readonly bounds?: Rect;
  readonly orientations: SceneOrientations;
}

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * PR #441 L6c (design §5): a link label is at most two lines of whole words.
 *
 * The repriced phone label used to be measured with the scene's word-breaking
 * measurer, so a long word came out split (« composan | ts ») and four words
 * could stack one per line in a box the label box never hugged. This measures
 * the words once, wraps at spaces into at most
 * {@link NARROW_EDGE_LABEL_MAX_LINES} lines, and cuts the tail with `…` — the
 * box is the longest line by the number of lines, so it hugs the text. The
 * caller keeps the full text for the label's `title`.
 */
function narrowEdgeLabelLayout(
  text: string,
  measure: LineMeasurer,
): { readonly lines: readonly string[]; readonly width: number; readonly height: number; readonly truncated: boolean } {
  const widthOf = (run: string): number => measure({
    text: run, role: "edge-label", availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false,
  }).width;
  const lineHeight = measure({
    text: "Mg", role: "edge-label", availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false,
  }).height;
  const wrap = narrowWrapWords(text, NARROW_EDGE_LABEL_ALLOCATION, NARROW_EDGE_LABEL_MAX_LINES, widthOf);
  const width = Math.max(0, ...wrap.lines.map(widthOf));
  return { lines: wrap.lines, width, height: Math.max(1, wrap.lines.length) * lineHeight, truncated: wrap.truncated };
}

function edgeLabelOf(document: SceneDocument, relation: string): string | undefined {
  const attributes = document.relations[relation]?.attributes as
    | Readonly<Record<string, { readonly kind?: unknown; readonly value?: unknown }>>
    | undefined;
  const label = attributes?.["label"];
  return label !== undefined && label.kind === "text" && typeof label.value === "string" && label.value !== ""
    ? label.value
    : undefined;
}

type SceneResolveInput = Pick<SceneLayoutInput, "document" | "presentation" | "measureLines" | "metrics" | "iconBindings" | "strictIcons" | "view" | "resolveGlyph" | "flows" | "depthParityStart" | "legend" | "legendTitle" | "legendLabels" | "palette">;

/**
 * The drawable scene of one laid-out result: nodes at emitted geometry,
 * routes, and the emitted edge-label boxes and measured lines. Older results
 * without label boxes fall back to replay with the
 * engine's own placement function, measurer, margin and blockers (cards,
 * collapsed boxes and the title band of each expanded zone — an expanded
 * zone's interior is not a blocker on the row-pack path).
 */
export function resolveScene(
  result: SceneLaidOut,
  input: SceneResolveInput,
  viewport?: Omit<SceneCameraInput, "bounds">,
): SceneModel {
  let scene = resolveSceneAtZoom(result, input);
  const erdOverview = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "erd@1";
  if (!viewport?.fitToWindow || (!scene.r7Connectors && !erdOverview)) return scene;

  const labelSize = input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
  const labelFloor = erdOverview ? MIN_ERD_EDGE_LABEL_CSS_PX : MIN_EDGE_LABEL_CSS_PX;
  let paintZoom = Math.max(LABEL_CLEARANCE_REFERENCE_SCALE, labelFloor / labelSize);
  // Enlarging labels can extend the bounds. Repeat only when the resulting
  // fit needs more clearance, with a bound for extremely small viewports.
  for (let pass = 0; pass < 4 && scene.bounds !== undefined; pass += 1) {
    const { zoom } = sceneFit({ ...viewport, bounds: scene.bounds });
    if (!(zoom > 0 && zoom < paintZoom)) break;
    paintZoom = zoom;
    scene = resolveSceneAtZoom(result, input, paintZoom);
  }
  return scene;
}

/**
 * Re-resolve one laid-out result at an explicit paint zoom so r7 arrowheads,
 * label clearances and cutouts are world-sized for the zoom they are painted
 * at (not the 0.45 reference). Used by the static target's paint-zoom pass.
 */
export function resolveSceneAtZoom(
  result: SceneLaidOut,
  rawInput: SceneResolveInput,
  paintZoom?: number,
): SceneModel {
  const archimateMetrics = withArchimateMetrics(rawInput.document, rawInput.metrics);
  const input: SceneResolveInput = archimateMetrics === undefined ? rawInput : { ...rawInput, metrics: archimateMetrics };
  const view = result.view;
  const resolved = resolveScenePresentation(input.document, input.presentation, input.iconBindings, input.strictIcons, view, input.resolveGlyph,
    input.depthParityStart === undefined ? {} : { depthParityStart: input.depthParityStart });
  const frame = buildScene({ document: input.document, views: { [view.viewId]: view } }, view.viewId);
  const bundledMembers = new Set(Object.values(result.edgeBundles ?? {}).flatMap(bundle => bundle.members.slice(1)));
  const items = frame.items.filter(item => item.kind !== "edge" || !bundledMembers.has(item.occurrence));
  const visibleEdges = new Set(items.filter(item => item.kind === "edge").map(item => item.occurrence as string));
  const collapsed = new Set<string>(collapsedOccurrencesOf(view));
  const rawNodes = sceneNodes(frame);
  const erdDoc = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "erd@1";
  // PR #441 L6c (design §2): the narrow roles as this zoom paints them. A plan
  // prices its text at its own design scale; a camera that lands below it would
  // paint under the floor, so the roles follow the zoom the drawing lands at.
  const paintedTypography = narrowTypographyAtZoom(result.narrowTypography, paintZoom);
  const r7Connectors = !erdDoc && (result.routeSpacing !== undefined || isR7ConnectorPresentation(input.presentation, input.view ?? view, input.document));
  const isProcessDoc = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "process@1";
  const isDataflowDoc = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "dataflow@1";
  const isStateDoc = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "state@1";
  const isFlowDoc = isProcessDoc || isDataflowDoc || isStateDoc;
  const processDirection: "left-to-right" | "top-to-bottom" =
    result.fit.direction === "top-to-bottom" ? "top-to-bottom" : "left-to-right";
  const processNumbered = isProcessDoc ? (parseProcessFlowExtension(input.document)?.numbered ?? true) : false;
  const processStepNumbers = isProcessDoc && processNumbered
    ? computeProcessStepNumbers(
        input.document,
        Object.values(input.document.entities).filter((e) => e.type === "step"),
      )
    : undefined;
  const laneBandIndexByEntity = new Map<string, number>();
  if (isFlowDoc && !isStateDoc) {
    rawNodes
      .filter((n) => {
        const laneType = input.document.entities[n.entity]?.type;
        return laneType === "lane" || (isDataflowDoc && laneType === "stage");
      })
      .sort((a, b) =>
        (processDirection === "left-to-right" ? a.rect.y - b.rect.y : a.rect.x - b.rect.x) ||
        byCodeUnit(a.entity, b.entity),
      )
      .forEach((laneNode, idx) => laneBandIndexByEntity.set(laneNode.entity, idx));
  }
  const processCategorySwatches: ReadonlyMap<string, ProcessCategorySwatch> = (() => {
    if (!isProcessDoc) return new Map();
    const order: string[] = [];
    const seenCategories = new Set<string>();
    for (const node of rawNodes) {
      const attr = input.document.entities[node.entity]?.attributes["category"];
      const value = attr !== undefined && attr.kind === "text" && attr.value !== "" ? attr.value : undefined;
      if (value !== undefined && !seenCategories.has(value)) {
        seenCategories.add(value);
        order.push(value);
      }
    }
    const configured = new Map<string, ProcessCategorySwatch>();
    for (const binding of resolved.presentation.categoryTokens) {
      if (!seenCategories.has(binding.category) || configured.has(binding.category)) continue;
      configured.set(binding.category, resolveLegendKeySwatch(binding.token, binding.category));
    }
    return assignProcessCategorySwatches(order, configured);
  })();
  const legendParentByKeyEntity = new Map<string, string>();
  if (r7Connectors) {
    for (const rel of Object.values(input.document.relations)) {
      const baseRelType = rel.type.includes(":") ? rel.type.split(":").pop() : rel.type;
      if (baseRelType !== "contains") continue;
      const parentEndpoint = rel.endpoints.find((ep) => ep.role === "parent")?.target;
      const childEndpoint = rel.endpoints.find((ep) => ep.role === "child")?.target;
      if (parentEndpoint !== undefined && childEndpoint !== undefined) {
        legendParentByKeyEntity.set(childEndpoint, parentEndpoint);
      }
    }
  }
  const readEntityAttr = (entityId: string | undefined, key: string): string | undefined => {
    if (entityId === undefined) return undefined;
    const attr = input.document.entities[entityId]?.attributes[key];
    if (attr === undefined || typeof attr !== "object" || !("value" in attr)) return undefined;
    return typeof attr.value === "string" && attr.value.length > 0 ? attr.value : undefined;
  };
  const legendKeyCategories = new Set<string>();
  if (r7Connectors) {
    for (const candidate of Object.values(input.document.entities)) {
      if (candidate.type !== "legend-key") continue;
      const cat = readEntityAttr(candidate.id, "category");
      if (cat !== undefined) legendKeyCategories.add(cat);
    }
  }
  const resolveTokenForCategory = (category: string, keyEntityId?: string): string | undefined => {
    const paletteOverride = input.palette?.[category]
      ?? (keyEntityId !== undefined ? input.palette?.[keyEntityId] : undefined);
    if (paletteOverride !== undefined) return paletteOverride;
    const parentLegend = keyEntityId === undefined ? undefined : legendParentByKeyEntity.get(keyEntityId);
    const tokenEntry =
      resolved.presentation.categoryTokens.find(
        (entry) =>
          entry.category === category &&
          (parentLegend === undefined || entry.legendRef === parentLegend),
      ) ?? resolved.presentation.categoryTokens.find((entry) => entry.category === category);
    return tokenEntry?.token;
  };
  const nodes: SceneNodeModel[] = rawNodes.map((node) => {
    const presentation = resolved.presentation.entities[node.occurrence];
    const form = presentation?.form;
    const titled = presentation?.text.title !== undefined && presentation.text.title !== "";
    const entity = input.document.entities[node.entity];
    const erd = entity?.profile === "erd@1";
    const isState = entity?.profile === "state@1";
    const isProcess = entity?.profile === "process@1" || entity?.profile === "dataflow@1";
    const kind: SceneNodeKind =
      erd ? "erd" : isState ? "state" : isProcess ? "process" : form === "legend-key"
        ? "legend-key"
        : !titled
          ? "label"
          : form === "card"
            ? "card"
            : form === "container" || form === "legend"
              ? "zone"
              : "label";
    const stepNum = processStepNumbers?.get(node.entity as EntityRef);
    const bandIdx = laneBandIndexByEntity.get(node.entity);
    const processBox = isProcess
      ? measureProcessBox(input.document, node.entity as EntityRef, {
          width: node.rect.width,
          height: node.rect.height,
          direction: processDirection,
          ...(stepNum === undefined ? {} : { stepNumber: stepNum }),
          ...(bandIdx === undefined ? {} : { bandIndex: bandIdx }),
          measureLines: input.measureLines,
          categorySwatches: processCategorySwatches,
        })
      : undefined;
    const stateBox = isState
      ? measureState(input.document, node.entity as EntityRef, {
          width: node.rect.width,
          height: node.rect.height,
          direction: processDirection,
          measureLines: input.measureLines,
        })
      : undefined;
    const keyFallbackName = r7Connectors && kind === "legend-key" ? readEntityAttr(node.entity, "name") : undefined;
    const swatch = (() => {
      if (!r7Connectors || kind !== "legend-key") return undefined;
      const category = readEntityAttr(node.entity, "category");
      const token = category === undefined ? undefined : resolveTokenForCategory(category, node.entity);
      return resolveLegendKeySwatch(token, category);
    })();
    let resolvedTone: string | undefined;
    let resolvedTonePaint: DiagramTonePaint | undefined;
    if (r7Connectors && (kind === "card" || kind === "zone") && presentation?.form !== "legend") {
      const refCategory = readEntityAttr(presentation?.categoryRef, "category");
      const entityCategory = readEntityAttr(node.entity, "category");
      const candidateCategory = refCategory ?? entityCategory ?? presentation?.categoryRef;
      if (candidateCategory !== undefined) {
        const keyEntityId = refCategory !== undefined ? presentation?.categoryRef : undefined;
        const effectiveToken = resolveTokenForCategory(candidateCategory, keyEntityId);
        const isLegendKeyCategory =
          legendKeyCategories.has(candidateCategory) ||
          (keyEntityId !== undefined && input.document.entities[keyEntityId]?.type === "legend-key");
        if (effectiveToken !== undefined || isLegendKeyCategory) {
          resolvedTone = candidateCategory;
          resolvedTonePaint = resolveCategoryTokenToPaint(effectiveToken, candidateCategory);
        } else {
          const direct = resolveDirectDiagramTone(candidateCategory);
          if (direct !== undefined) {
            resolvedTone = candidateCategory;
            resolvedTonePaint = direct;
          }
        }
      }
    } else if (!r7Connectors && (kind === "card" || kind === "zone") && presentation?.categoryRef !== undefined) {
      resolvedTone = presentation.categoryRef;
    }
    return {
      occurrence: node.occurrence,
      entity: node.entity,
      kind,
      collapsed: (kind === "zone" || kind === "erd") && collapsed.has(node.occurrence),
      // The card is measured on the frame the layout gave it: the plan owns the
      // 16:9 width, the scene only paints inside it (DESIGN-r2 §4.1, §6.1).
      ...(erd ? { erd: measureErdCard(input.document, node.entity as EntityRef, collapsed.has(node.occurrence), input.measureLines, node.rect.width) } : {}),
      ...(processBox === undefined ? {} : { processBox }),
      ...(stateBox === undefined ? {} : { stateBox }),
      rect: node.rect,
      z: node.z,
      ...(presentation === undefined ? {} : { presentation }),
      ...(swatch === undefined ? {} : { swatch }),
      ...(resolvedTone === undefined ? {} : { tone: resolvedTone }),
      ...(resolvedTonePaint === undefined ? {} : { tonePaint: resolvedTonePaint }),
      text: processBox?.title ?? stateBox?.title ?? (presentation?.text.title || undefined) ?? (presentation?.text.body || undefined) ?? keyFallbackName ?? "",
    };
  });

  const measuredLabels = new Map(
    (result.measurements?.slots ?? []).filter((slot) => slot.role === "edge-label").map((slot) => [slot.occurrence as string, slot.layout]),
  );
  const headerHeights = new Map<string, number>(
    (result.measurements?.headers ?? []).map((header) => [header.occurrence as string, header.height] as const),
  );
  const blockers: Rect[] = [];
  const connectorCutouts: Rect[] = [];
  const footerWidths = new Map<string, number>(
    (result.measurements?.slots ?? []).filter((slot) => slot.role === "footer").map((slot) => [slot.occurrence as string, slot.layout.width] as const),
  );
  const margin = input.metrics?.labelMargin ?? DEFAULT_LAYOUT_METRICS.labelMargin;
  const erd = erdDoc;
  const processDefaultLabelSize = isFlowDoc ? 12 : undefined;
  const effectiveInputLabelSize = input.metrics?.edgeLabelSize ?? processDefaultLabelSize;
  const edgeLabelMeasure = scaleEdgeLabelMeasurer(input.measureLines, r7Connectors ? effectiveInputLabelSize : undefined, DEFAULT_EDGE_LABEL_SIZE);
  const baseLabelSize = effectiveInputLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
  // Floor slip: downstream fits (measured bounds, scrollbars, zoom quantum)
  // may paint up to ~2% below the resolve zoom, so the 8 CSS px floor holds
  // a 2% margin — a label sized exactly at the floor would otherwise render
  // a fraction under it in a live frame.
  const edgeLabelFloorSlip = 1.02;
  // Readability floor of the fitted overview: r7 keeps the DC-2a 8 px
  // reference; ERD role labels hold 12 px (owner report of 02/12).
  // An ERD plan sizes its pills itself (12 world units, 8 CSS px floor at the plan scale).
  // L6a (design §2, §5): on the phone narrow path (`fit.narrowFloor`), reprice
  // the 18-unit edge-label role to the same 10 CSS px painted floor as card
  // text. Desktop and pre-r7 static callers stay unchanged (r7 8 px, ERD 12 px).
  const isNarrow = result.fit.narrowFloor === true;
  const erdLabelFloor = erd && result.erdLabels === undefined ? MIN_ERD_EDGE_LABEL_CSS_PX : undefined;
  const labelFloor = isNarrow
    ? Math.max(NARROW_TEXT_FLOOR_CSS_PX, erdLabelFloor ?? 0)
    : r7Connectors ? MIN_EDGE_LABEL_CSS_PX : erdLabelFloor;
  const overviewEdgeLabelSize = labelFloor !== undefined && paintZoom !== undefined && baseLabelSize * paintZoom < (isNarrow ? labelFloor : labelFloor * edgeLabelFloorSlip)
    ? Math.ceil(labelFloor * edgeLabelFloorSlip / paintZoom * 64) / 64
    : undefined;
  const labelScale = overviewEdgeLabelSize === undefined ? 1 : overviewEdgeLabelSize / baseLabelSize;
  // Head clearance is computed at the paint zoom: r7 shafts and heads are
  // world-unit geometry (fixed rapport 3.5/2, emphasis 5/2), so the world
  // clearance holding the CSS-px stroke and the spec head shrinks as the
  // paint zoom grows. Without an explicit paint zoom, keep the 0.45
  // reference the v1 and flow paths were validated against (REQ-R7-28).
  const clearanceZoom = paintZoom ?? LABEL_CLEARANCE_REFERENCE_SCALE;
  // World-unit connector paint occupies more world units at a smaller zoom.
  const relationPresentation = input.presentation.relations;
  const baseLinkStrokeWidth = r7Connectors
    ? (input.metrics?.linkStrokeWidth ?? (isFlowDoc ? 2.5 : DEFAULT_LINK_STROKE_WIDTH))
    : 1.5;
  // The first paint measures the host DOM plaque, whose box rounds a hair wider
  // than the slot this model reserved, and the non-scaling stroke is painted at
  // a width the projected reserve under-prices below the 0.45 reference scale.
  // The phone holds a quarter CSS pixel of paint slack so a slot that fits
  // exactly never paints as touching the connector beside it.
  const paintClearance = margin + baseLinkStrokeWidth / (2 * clearanceZoom)
    + (result.fit.narrowCards === true ? PORTRAIT_LABEL_PAINT_SLACK_CSS_PX / clearanceZoom : 0);
  const zoneInset = input.metrics?.containerPadding ?? ZONE_GEOMETRY.contentInsetInline;
  const pendingCutouts: { readonly node: SceneNodeModel; readonly inner: number; readonly lineHeight: number; readonly bottom: number }[] = [];
  for (const node of nodes) {
    if (node.kind === "process" && node.processBox?.kind === "lane") {
      const header = PROCESS_BOX_GEOMETRY.laneHeaderSize;
      blockers.push(
        node.processBox.direction === "left-to-right"
          ? { x: node.rect.x, y: node.rect.y, width: header, height: node.rect.height }
          : { x: node.rect.x, y: node.rect.y, width: node.rect.width, height: header },
      );
      continue;
    }
    if (node.kind !== "zone" || node.collapsed || node.presentation?.form === "legend") {
      blockers.push(node.rect);
      continue;
    }
    const height = headerHeights.get(node.occurrence);
    if (height === undefined) continue;
    const zoneGeo = anatomyZoneGeometry(node.presentation?.anatomy);
    const ruleClearance = (zoneGeo.ruleHeight / 2 + 1) / clearanceZoom;
    blockers.push({
      x: node.rect.x,
      y: node.rect.y,
      width: node.rect.width,
      height: zoneGeo.headerInset + height + zoneGeo.ruleHeight / 2 + ruleClearance,
    });
    // A zone footer has one allocated line. Reserve its fixed chrome from
    // the presentation instead of measuring the scene again during replay.
    const reserve = node.presentation?.text.footer?.trim()
      ? lineBoxHeight(zoneGeo.footer.size) + zoneGeo.ruleHeight + 2 * zoneGeo.ruleMargin + zoneGeo.footerBottomInset : 0;
    if (reserve > 0) {
      blockers.push({ x: node.rect.x, y: node.rect.y + node.rect.height - reserve - zoneGeo.borderWidth - ruleClearance,
        width: node.rect.width, height: reserve + zoneGeo.borderWidth + ruleClearance });
      const inner = Math.max(0, node.rect.width - 2 * zoneInset);
      const lineHeight = lineBoxHeight(zoneGeo.footer.size);
      const bottom = node.rect.y + node.rect.height - zoneGeo.borderWidth - zoneGeo.footerBottomInset;
      pendingCutouts.push({ node, inner, lineHeight, bottom });
    }
  }

  const allFlows = flowIndex(input.document);
  const flowTargets = result.flowTargets ?? {};
  const flows: FlowIndex = {
    scenarios: allFlows.scenarios.map((scenario) => ({ ...scenario, steps: scenario.steps.filter((step) => flowTargets[step.relation] !== undefined) })),
    byRelation: Object.fromEntries(Object.entries(allFlows.byRelation).filter(([id]) => flowTargets[id] !== undefined)),
    byEntity: Object.fromEntries(Object.entries(allFlows.byEntity).map(([id,steps]) => [id,steps.filter((step) => flowTargets[step] !== undefined)])),
  };
  const flowAncestors: Record<string,string[]> = {};
  for (const node of nodes) {
    const parents: string[] = [];
    for (let parent = parentOccurrenceOf(view,node.occurrence); parent !== undefined; parent = parentOccurrenceOf(view,parent)) parents.push(parent);
    flowAncestors[node.occurrence] = parents;
  }
  const flowRepresentatives: Record<string,string> = Object.fromEntries(nodes.map((node) => [node.entity,node.occurrence]));
  for (const occurrence of Object.values(view.entityOccurrences).sort((a,b) => byCodeUnit(a.id,b.id))) {
    const box = representativeOf(view,collapsed,occurrence.id);
    if (flowRepresentatives[occurrence.entity] === undefined && nodes.some((node) => node.occurrence === box)) flowRepresentatives[occurrence.entity] = box;
  }
  const flowEnds: Record<string,string[]> = {};
  for (const [id,target] of Object.entries(flowTargets)) {
    if (target.kind === "internal") { flowEnds[id] = [target.box]; continue; }
    const occurrence = view.relationOccurrences[target.occurrence];
    flowEnds[id] = occurrence?.endpoints.map((end) => view.portOccurrences[end.occurrence]?.ownerOccurrence ?? end.occurrence) ?? [];
  }
  const edges: SceneEdgeModel[] = [];
  const entries: { id: string; route: readonly Vec2[]; size: { width: number; height: number } }[] = [];
  const labelLines = new Map<string, readonly string[]>();
  const narrowRewrappedSizes = new Map<string, { readonly width: number; readonly height: number }>();
  /** PR #441 L6c: the untruncated text of every repriced phone label, for its tooltip. */
  const narrowLabelTexts = new Map<string, string>();
  const combSuppressedArrowheads = new Set<string>();
  const combCarrierLabels = new Map<string, string>();
  const combCarriers = new Map<string, string>();
  for (const comb of result.combGroups ?? []) {
    for (const member of comb.members) combCarriers.set(member, comb.carrier);
    if (comb.label !== undefined) combCarrierLabels.set(String(comb.carrier), comb.label);
    if (comb.kind === "fan-in") {
      for (const member of comb.members) {
        if (member !== comb.carrier) combSuppressedArrowheads.add(String(member));
      }
    }
  }
  const placeLinkLabels = r7Connectors && !isFlowDoc;
  const unplacedLabelIds = new Set(placeLinkLabels
    ? result.warnings.flatMap(warning => warning.code === "label-unplaced" ? warning.refs : [])
    : []);
  for (const id of Object.keys(view.relationOccurrences).sort(byCodeUnit)) {
    if (!visibleEdges.has(id)) continue;
    const occurrence = view.relationOccurrences[id]!;
    if (occurrence.waypoints === undefined || !visibleEdges.has(id)) continue;
    const points = relationRoute(view, occurrence.id) ?? [];
    if (points.length < 2) continue;
    const flow = flows.byRelation[occurrence.relation];
    const bundle = result.flowBundles?.find((entry) => entry.carrier === occurrence.id);
    // Preserve both flow presentation and ERD endpoint markers.
    const semantic = input.document.relations[occurrence.relation];
    let markers: string | undefined;
    if (semantic?.profile === 'erd@1') {
      const first = points[0]!, second = points[1]!, last = points[points.length-1]!, before = points[points.length-2]!;
      markers = renderErdMarkerSvg(erdText(semantic.attributes,'fromCardinality') as ErdCardinality, first, {x:second.x-first.x,y:second.y-first.y}) + renderErdMarkerSvg(erdText(semantic.attributes,'toCardinality') as ErdCardinality,last,{x:before.x-last.x,y:before.y-last.y});
    }
    const relStyle = relationPresentation?.[occurrence.id] ?? relationPresentation?.[occurrence.relation];
    const rawStrokeStyle = occurrence.strokeStyle ?? relStyle?.strokeStyle;
    const resolvedStrokeStyle = rawStrokeStyle === undefined ? undefined : resolveDashPattern(rawStrokeStyle)?.style;
    const rawArrowhead = occurrence.arrowhead ?? relStyle?.arrowhead;
    const resolvedArrowhead = rawArrowhead === undefined ? undefined : resolveArrowhead(rawArrowhead)?.canonicalKind;
    // H2.7 + Review P2 #4: fan-in draws one arrowhead on the carrier (or zero when style is "none");
    // fan-out draws one arrowhead per target (or zero when style is "none").
    const effectiveArrowhead = combSuppressedArrowheads.has(occurrence.id) ? "none" : resolvedArrowhead;
    const rawEmphasis = occurrence.emphasis ?? relStyle?.emphasis;
    const resolvedEmphasis = rawEmphasis === undefined ? undefined : resolveLinkEmphasis(rawEmphasis)?.emphasis;
    const isR7Edge = r7Connectors && markers === undefined && flow === undefined;
    const combCarrier = combCarriers.get(id);
    const archimateSpec = archimateRelationOf(semantic);
    edges.push({
      ...(markers === undefined ? {} : { markers }),
      ...(isR7Edge ? { r7: true as const } : {}),
      occurrence: occurrence.id,
      ...(combCarrier === undefined ? {} : { combCarrier }),
      points,
      directed: flow !== undefined,
      arrows: result.arrowBoxes?.[occurrence.id] ?? [],
      ...(flow === undefined ? {} : { flow }),
      ...(bundle === undefined ? {} : { bundle }),
      ...(isR7Edge && resolvedStrokeStyle !== undefined && resolvedStrokeStyle !== "solid" ? { strokeStyle: resolvedStrokeStyle } : {}),
      ...(archimateSpec !== undefined ? { archimate: archimateSpec, arrowhead: "none" as const } : isR7Edge && effectiveArrowhead !== undefined && effectiveArrowhead !== "arrow" ? { arrowhead: effectiveArrowhead } : {}),
      ...(isR7Edge && resolvedEmphasis === "emphasis" ? { emphasis: resolvedEmphasis } : {}),
    });
    if (result.labelBoxes !== undefined && result.labelBoxes[id] === undefined && !unplacedLabelIds.has(id)) continue;
    const label = result.edgeBundles?.[id]?.label ?? combCarrierLabels.get(id) ?? (semantic?.profile === 'erd@1'
      ? ['fromRole','toRole'].map(role => erdText(semantic.attributes,role)).filter(Boolean).join(' / ') || edgeLabelOf(input.document, occurrence.relation)
      : semantic?.profile === STATE_PROFILE_ID
        ? stateTransitionLabel(semantic) ?? edgeLabelOf(input.document, occurrence.relation)
        : edgeLabelOf(input.document, occurrence.relation));
    if (label === undefined) continue;
    const narrowRewrap = isNarrow && overviewEdgeLabelSize !== undefined && !erd && semantic?.profile !== STATE_PROFILE_ID && result.edgeBundles?.[id] === undefined;
    const layout = narrowRewrap
      ? narrowEdgeLabelLayout(label, scaleEdgeLabelMeasurer(input.measureLines, overviewEdgeLabelSize, DEFAULT_EDGE_LABEL_SIZE))
      : measuredLabels.get(id) ?? edgeLabelMeasure({
          text: label,
          role: "edge-label",
          availableWidth: EDGE_LABEL_ALLOCATION,
          allocatedLines: DEFAULT_ALLOCATED_LINES["edge-label"],
          folded: false,
        });
    const planned = semantic?.profile === 'erd@1' ? result.erdLabels?.[id] : undefined;
    const lines = planned ?? (semantic?.profile === 'erd@1' ? wrapErdText(label, ERD_GEOMETRY.labelWidth, input.measureLines) : layout.lines);
    labelLines.set(id, lines);
    if (narrowRewrap) narrowRewrappedSizes.set(id, { width: layout.width, height: layout.height });
    // PR #441 L6c (design §5): every phone label carries its full text as a
    // tooltip — a repriced or cut label never hides a word the reader cannot reach.
    if (isNarrow) narrowLabelTexts.set(id, label);
    entries.push({ id, route: points, size: semantic?.profile === 'erd@1' ? { width: ERD_GEOMETRY.labelWidth, height: lines.length * ERD_GEOMETRY.lineHeight } : { width: layout.width, height: layout.height } });
  }
  const labels: SceneLabelModel[] = [];
  let bounds: Rect | undefined;
  for (const item of items) {
    const box = item.kind === "edge" ? item.bounds : item.rect;
    bounds = bounds === undefined ? box : rectUnion(bounds, box);
  }
  // sequence@1 paints its own time-space matrix. The view only carries the
  // participant headers and the frames, so the camera would frame the header
  // row and clip every lifeline and message under it: it frames the drawing.
  if (input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "sequence@1") {
    bounds = { x: 0, y: 0, width: result.fit.width, height: result.fit.height };
  }
  let placements: ReadonlyMap<string, { readonly box: Rect } | undefined> = erd && result.labelBoxes === undefined ? placeErdRoleLabels(entries, blockers, margin) : result.labelBoxes === undefined
    ? placeEdgeLabels(entries, blockers, margin)
    : new Map(Object.entries(result.labelBoxes).map(([id, box]) => [id, { box }]));
  // A missed layout slot still needs a measured pill for paint-time placement.
  // Layout warnings identify misses without reviving intentionally shared labels.
  if (unplacedLabelIds.size > 0) {
    const placementsWithFallbacks = new Map(placements);
    for (const entry of entries) {
      if (!unplacedLabelIds.has(entry.id) || placements.get(entry.id) !== undefined) continue;
      const seed = edgeLabelPlacement(entry.route, entry.size);
      if (seed !== undefined) placementsWithFallbacks.set(entry.id, seed);
    }
    placements = placementsWithFallbacks;
  }
  // A label is the label of a drawn connector: a placement whose relation has
  // no route in this scene is dropped, so a label never paints without a line.
  const labelled = new Set(entries.map((entry) => entry.id));
  for (const [id, placement] of placements) {
    if (placement === undefined || !labelled.has(id)) continue;
    const { box } = placement;
    const rewrapped = narrowRewrappedSizes.get(id);
    const scaledBox = rewrapped !== undefined
      ? {
          x: box.x + (box.width - rewrapped.width) / 2,
          y: box.y + (box.height - rewrapped.height) / 2,
          width: rewrapped.width,
          height: rewrapped.height,
        }
      : labelScale === 1 ? box : {
          x: box.x - box.width * (labelScale - 1) / 2,
          y: box.y - box.height * (labelScale - 1) / 2,
          width: box.width * labelScale,
          height: box.height * labelScale,
        };
    const bundle = result.edgeBundles?.[id];
    const chip = bundle?.relations === undefined ? undefined
      : bundle.chip ?? measureBundleLabel(bundle.relations, edgeLabelMeasure, input.metrics?.bundleLabelMaxWidth);
    // PR #441 L6c (design §5): a repriced phone label carries its full text as
    // a tooltip, so the `…` never hides a word the reader cannot reach.
    const narrowTitle = narrowLabelTexts.get(id);
    labels.push({ occurrence: id as SceneOccurrenceRef, lines: labelLines.get(id) ?? [], box: scaledBox, ...(erd ? { erd: true } : {}), ...(erd && result.erdLabels !== undefined ? { erdPill: true as const } : {}), ...("leader" in placement ? { leader: placement.leader as readonly Vec2[] } : {}),
      ...(bundle === undefined ? (narrowTitle === undefined ? {} : { title: narrowTitle }) : { title: bundle.title }),
      ...(chip === undefined ? {} : { bundle: labelScale === 1 ? chip : {
        ...chip, groups: chip.groups.map(group => ({ ...group, top: group.top * labelScale, height: group.height * labelScale })),
      } }) });
  }

  const badges: SceneBadgeModel[] = [];
  for (const step of flows.scenarios.flatMap((scenario) => scenario.steps)) {
    const target = flowTargets[step.relation];
    if (target === undefined || target.kind === "internal" || !target.badge || badges.some((badge) => badge.occurrence === target.occurrence)) continue;
    const box = result.badgeBoxes?.[target.occurrence];
    if (box === undefined) continue;
    const bundle = result.flowBundles?.find((entry) => entry.id === (target.kind === "bundle" ? target.id : ""));
    const text = bundle === undefined ? step.badge : (input.flows?.countTemplate ?? "{n}").replaceAll("{n}",String(bundle.members.length));
    const narrowBadgeFontSize = paintedTypography !== undefined
      ? paintedTypography.roles.flowBadge
      : isNarrow && paintZoom !== undefined && FLOW_BADGE_FONT_SIZE * paintZoom < NARROW_TEXT_FLOOR_CSS_PX
        ? Math.ceil(NARROW_TEXT_FLOOR_CSS_PX * edgeLabelFloorSlip / paintZoom * 64) / 64
        : undefined;
    badges.push({ id: target.occurrence, occurrence: target.occurrence, kind: bundle === undefined ? "step" : "count", text, box, target: target.kind === "bundle" ? { kind: "bundle", id: target.id } : { kind: "edge", occurrence: target.occurrence }, ...(narrowBadgeFontSize === undefined ? {} : { fontSize: narrowBadgeFontSize }) });
    bounds = bounds === undefined ? box : rectUnion(bounds,box);
  }
  for (const arrows of Object.values(result.arrowBoxes ?? {})) for (const arrow of arrows) bounds = bounds === undefined ? arrow.box : rectUnion(bounds,arrow.box);
  const cornerRadius = r7Connectors ? (input.metrics?.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS) : 0;
  const strokeMetrics =
    isFlowDoc && input.metrics?.linkStrokeWidth === undefined
      ? { ...input.metrics, linkStrokeWidth: 2.5, linkRelatedStrokeWidth: 2.5, linkEmphasisStrokeWidth: 2.5 }
      : input.metrics;
  const r7Arrivals: { readonly edgeIdx: number; readonly arrival: EdgeArrivalSegment; readonly strokeWidthCss: number }[] = [];
  const headInputs = new Map<string, Omit<Parameters<typeof resolveConnectorHead>[0], "points">>();
  for (let idx = 0; idx < edges.length; idx += 1) {
    const edge = edges[idx]!;
    if (!edge.r7 || edge.arrowhead === "none") continue;
    const arrival = extractEdgeArrivalSegment(String(edge.occurrence), edge.points, cornerRadius);
    if (arrival === undefined) continue;
    r7Arrivals.push({
      edgeIdx: idx,
      arrival,
      strokeWidthCss: connectorStrokeWidth(edge, strokeMetrics),
    });
  }
  if (r7Arrivals.length > 0) {
    const arrivalList = r7Arrivals.map((entry) => entry.arrival);
    for (const item of r7Arrivals) {
      const edge = edges[item.edgeIdx]!;
      const cssSpec = resolveConnectorHeadCssSpec({
        ...(edge.emphasis === undefined ? {} : { emphasis: edge.emphasis }),
        ...(edge.strokeStyle === undefined ? {} : { strokeStyle: edge.strokeStyle }),
        strokeWidthCss: item.strokeWidthCss,
      });
      const neighborSpacing = computeNeighborArrivalSpacing(
        item.arrival,
        arrivalList,
        undefined,
        result.fit.narrowCards === true,
      );
      const headInput = { cssSpec, cornerRadius, clearanceZoom, neighborSpacing };
      headInputs.set(edge.occurrence, headInput);
      const head = resolveConnectorHead({ ...headInput, points: edge.points });
      if (head !== undefined) {
        edges[item.edgeIdx] = { ...edge, head };
        bounds = bounds === undefined ? head.box : rectUnion(bounds, head.box);
      }
    }
  }
  for (const { node, inner, lineHeight, bottom } of pendingCutouts) {
    if (!r7Connectors) {
      const pad = paintClearance + CONNECTOR_CUTOUT_SLACK;
      connectorCutouts.push({
        x: node.rect.x + zoneInset - pad,
        y: bottom - lineHeight - pad,
        width: Math.min(footerWidths.get(node.occurrence) ?? inner, inner) + 2 * pad,
        height: lineHeight + 2 * pad,
      });
      continue;
    }
    const r7CutoutPad = (width: number) => Math.max(
      margin + width / (2 * clearanceZoom) + CONNECTOR_CUTOUT_SLACK,
      margin + width / (2 * DEFAULT_MIN_READABLE_SCALE) + width / (2 * clearanceZoom) + 1.15,
    );
    const basePad = r7CutoutPad(baseLinkStrokeWidth);
    let pad = basePad;
    for (const edge of edges) {
      if (!edge.r7) continue;
      const edgePad = r7CutoutPad(connectorStrokeWidth(edge, input.metrics));
      if (edgePad <= pad) continue;
      const cutoutLeft = node.rect.x + zoneInset - edgePad;
      const cutoutRight = cutoutLeft + Math.min(footerWidths.get(node.occurrence) ?? inner, inner) + 2 * edgePad;
      const cutoutTop = bottom - lineHeight - edgePad;
      const cutoutBottom = Math.min(node.rect.y + node.rect.height, bottom + edgePad);
      if (edge.points.slice(1).some((point, i) => {
        const prev = edge.points[i]!;
        return Math.min(prev.x, point.x) <= cutoutRight && cutoutLeft <= Math.max(prev.x, point.x)
          && Math.min(prev.y, point.y) <= cutoutBottom && cutoutTop <= Math.max(prev.y, point.y);
      })) pad = edgePad;
    }
    const cutoutTop = bottom - lineHeight - pad;
    const cutoutBottom = Math.min(node.rect.y + node.rect.height, bottom + pad);
    connectorCutouts.push({
      x: node.rect.x + zoneInset - pad,
      y: cutoutTop,
      width: Math.min(footerWidths.get(node.occurrence) ?? inner, inner) + 2 * pad,
      height: cutoutBottom - cutoutTop,
    });
  }
  const hasVisibleAuthoredLegend = nodes.some((node) => node.presentation?.form === "legend");
  // Portrait scenes with an expanded functional zone anchor their automatic
  // link legend on the right strip instead of tucking it into a side gap beside
  // the expanded zone; fully folded flat card grids keep `"auto"` so they can
  // take their empty 2+1 corner pocket. Desktop stays `"auto"`.
  const hasExpandedFunctionalZone = nodes.some(
    (node) => node.kind === "zone" && !node.collapsed && node.presentation?.form !== "legend",
  );
  const effectiveLegendAnchor = input.legend ?? (
    isProcessDoc || isStateDoc
      ? "none"
      : r7Connectors
        ? (result.fit.narrowCards && hasExpandedFunctionalZone ? "right" : "auto")
        : "right"
  );
  const interiorLegendRect =
    !hasVisibleAuthoredLegend &&
    result.legendResolved &&
    (result.linkLegend?.anchor === "free-cell" || result.linkLegend?.anchor === "pocket")
      ? result.linkLegend.rect
      : undefined;
  const labelBlockers = [
    ...blockers,
    ...(interiorLegendRect === undefined ? [] : [interiorLegendRect]),
    ...badges.map(badge => badge.box),
    ...edges.flatMap(edge => edge.arrows.map(arrow => arrow.box)),
  ];
  // Prefer on-route positions inside the stacked phone column.
  const clearLimit = result.fit.phone ? bounds : undefined;
  const pillPadding = margin / 2 * (overviewEdgeLabelSize ?? baseLabelSize) / DEFAULT_EDGE_LABEL_SIZE;
  let linkLabels: SceneLabelPlacement | undefined;
  if (placeLinkLabels && labels.length > 0) {
    const connectors = edges.map(edge => {
      const endpoints = view.relationOccurrences[edge.occurrence]!.endpoints.map(({ occurrence }) =>
        view.portOccurrences[occurrence]?.ownerOccurrence ?? occurrence);
      const [source, target] = endpoints;
      const targetAncestors = new Set(flowAncestors[target ?? ""]);
      const enclosingZone = (flowAncestors[source ?? ""] ?? []).find(id => targetAncestors.has(id));
      const zone = nodes.find(node => node.occurrence === enclosingZone);
      const routeBounds = rectFromPoints(edge.points);
      return {
        occurrence: edge.occurrence,
        ...(edge.combCarrier === undefined ? {} : { combCarrier: edge.combCarrier }),
        pairKey: endpoints.sort(byCodeUnit).join("|"),
        points: edge.points,
        strokeWidth: edge.r7 ? connectorStrokeWidth(edge, strokeMetrics) : 1.5,
        cornerRadius: edge.r7 ? cornerRadius : 0,
        ...(edge.r7 ? {} : { fixed: true as const }),
        ...(edge.head === undefined ? {} : { head: edge.head, headInput: headInputs.get(edge.occurrence)! }),
        ...(zone === undefined || routeBounds === undefined || !rectContainsRect(zone.rect, routeBounds)
          ? {} : { within: zone.rect }),
      };
    });
    // Link labels are placed on their own routes even in portrait: parallel
    // labelled links need their tracks spread before a pill fits on each one,
    // and the shared-lane shortcut of the wide path would hide that geometry.
    const shapes = [...labelBlockers, ...connectorCutouts];
    const placementOptions = {
      ...(clearLimit === undefined ? {} : { limit: clearLimit }),
      ...(result.routeSpacing === undefined ? {} : { routeSpacing: result.routeSpacing.routeSpacing }),
      ...(bounds === undefined || (result.composition?.nominalAspect === undefined && !isNarrow) ? {} : { nominalFrame: bounds }),
    };
    // A live fold revisit reuses the layout. Reuse its pill geometry when
    // the paint zoom and all placement inputs still match.
    const key = JSON.stringify([labels, connectors, shapes, margin, pillPadding, placementOptions]);
    let memo = labelPlacementByLayout.get(result);
    if (memo === undefined) {
      memo = new Map();
      labelPlacementByLayout.set(result, memo);
    }
    linkLabels = memo.get(key);
    if (linkLabels === undefined) {
      linkLabels = placeSceneLinkLabels(labels, connectors, shapes, margin, pillPadding, placementOptions);
      if (memo.size >= 8) memo.delete(memo.keys().next().value!);
      memo.set(key, linkLabels);
    }
  }
  for (const [index, edge] of edges.entries()) {
    const rerouted = linkLabels?.rerouted.get(edge.occurrence);
    if (rerouted === undefined) continue;
    const { head: _head, ...previous } = edge;
    const { points, head } = rerouted;
    edges[index] = { ...previous, points, ...(head === undefined ? {} : { head }) };
    const routeBounds = rectFromPoints(points);
    if (routeBounds !== undefined) bounds = bounds === undefined ? routeBounds : rectUnion(bounds, routeBounds);
    if (head !== undefined) bounds = bounds === undefined ? head.box : rectUnion(bounds, head.box);
  }
  const routeExtraMargin = (edge: SceneEdgeModel) => edge.r7
    ? Math.max(0, connectorStrokeWidth(edge, strokeMetrics) - baseLinkStrokeWidth) / (2 * clearanceZoom)
    : 0;
  // The portrait plaque rules read the connector as it is painted, so a label
  // and the route it is measured against always come from the same pass.
  const portraitRoutes = () => edges.map(edge => ({
    occurrence: edge.occurrence,
    points: edge.points,
    paintPoints: edge.r7
      ? parseConnectorPath(connectorPath(edge.points, cornerRadius, edge.head?.pullbackWorld))
      : edge.points,
    extraMargin: routeExtraMargin(edge),
  }));
  const allBlockers = [...labelBlockers, ...edges.flatMap(edge => edge.head === undefined ? [] : [edge.head.box])];
  // A planned pill is final geometry: an ERD pill (DESIGN-r2 §6.1), and a flow
  // whose layout anchored its own pills on their edge (wrapped process), both
  // keep the layout's boxes, since the paint-time clearing would push them
  // aside. The ERD plan wins over link placement; a process doc places none.
  const keepsPlannedPills = erd && result.erdLabels !== undefined;
  const keepsAnchoredPills = isProcessDoc && result.labelBoxes !== undefined;
  let clearedLabels = keepsPlannedPills
    ? labels
    : linkLabels?.labels ?? (keepsAnchoredPills ? labels : result.fit.narrowCards
    ? attachPortraitLabels(labels, portraitRoutes(), allBlockers, paintClearance, cornerRadius, bounds)
    : r7Connectors
    ? clearSceneLabels(labels, edges.map(edge => edge.points),
      allBlockers,
      paintClearance, cornerRadius,
      edges.map(routeExtraMargin),
      clearLimit)
    : clearSceneLabels(labels, edges.map(edge => edge.points),
      allBlockers,
      paintClearance,
      0,
      undefined,
      clearLimit));
  // A phone plaque is an opaque cover: a connector the placement rerouted after
  // the plaque was set can run under it, and the reader loses that stretch of
  // line. Re-attach the crossed plaques beside their carrier with a leader, so
  // the drawing keeps its label and the connector keeps its ink.
  // Only a placement that rerouted a connector can have left a plaque behind:
  // it clears each pill against the lanes its own pass could see, and moving a
  // relation onto another lane afterwards invalidates that clearance. A channel
  // placed without a reroute keeps every pill exactly where it was measured —
  // the saturated phone fan then stays « toujours sur le tracé », no leaders.
  const rerouted = linkLabels?.rerouted.size ?? 0;
  // Nor is there a slot to chase where the engine itself reports it could not
  // space the labels: there the plaque keeps its measured slot on its own path.
  const engineReportedLimit = result.warnings.some(warning =>
    warning.code === "label-unplaced" || warning.code === "label-budget-exhausted"
    || warning.code === "route-obstructed" || warning.code === "route-spacing-conflict"
    || warning.code === "channel-capacity-exceeded");
  if (result.fit.narrowCards && !keepsPlannedPills && !keepsAnchoredPills && rerouted > 0 && !engineReportedLimit) {
    const routes = portraitRoutes();
    // Only a plaque that really crosses a foreign run is re-attached: a plaque
    // that merely sits closer than the reserve keeps its place on its own path,
    // which is the stronger portrait rule.
    const crossed = new Set(portraitLabelFindings(clearedLabels, routes, 0, cornerRadius));
    if (crossed.size > 0) {
      const moving = clearedLabels.filter(label => crossed.has(label.occurrence));
      const kept = clearedLabels.filter(label => !crossed.has(label.occurrence));
      // The reservation is pinned to the label-clearance reference scale, not to
      // the camera: a reserve read from the live paint zoom makes the new slot a
      // step function of the fit, and the frame never settles on a stable one.
      const reattached = attachPortraitLabels(moving, routes, [...allBlockers, ...kept.map(label => label.box)],
        margin + baseLinkStrokeWidth / (2 * LABEL_CLEARANCE_REFERENCE_SCALE)
        + PORTRAIT_LABEL_PAINT_SLACK_CSS_PX / LABEL_CLEARANCE_REFERENCE_SCALE, cornerRadius, bounds);
      const byOccurrence = new Map(reattached.map(label => [label.occurrence, label]));
      clearedLabels = clearedLabels.map(label => byOccurrence.get(label.occurrence) ?? label);
    }
  }
  if (result.fit.narrowCards) {
    // On r7, opaque pills already paint above the SVG connector layer. Omit
    // the mask cutout when a zoomed pill covers enough of any painted edge
    // that the remaining exposed stroke would drop near the visibility floor.
    const clippedLength = (a: Vec2, b: Vec2, box: Rect): number => {
      const dx = b.x - a.x, dy = b.y - a.y;
      let t0 = 0, t1 = 1;
      for (const [p, q] of [
        [-dx, a.x - box.x], [dx, box.x + box.width - a.x],
        [-dy, a.y - box.y], [dy, box.y + box.height - a.y],
      ] as const) {
        if (p === 0) { if (q < 0) return 0; }
        else {
          const r = q / p;
          if (p < 0) { if (r > t1) return 0; if (r > t0) t0 = r; }
          else { if (r < t0) return 0; if (r < t1) t1 = r; }
        }
      }
      return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
    };
    const paintedEdges = linkLabels === undefined ? [] : edges.map(edge => ({
      painted: parseConnectorPath(connectorPath(edge.points, cornerRadius, edge.head?.pullbackWorld)),
    })).map(({ painted }) => ({
      painted,
      total: painted.slice(1).reduce((sum, pt, idx) => sum + Math.hypot(pt.x - painted[idx]!.x, pt.y - painted[idx]!.y), 0),
    }));
    const hidesTooMuch = (label: SceneLabelModel): boolean => {
      if (linkLabels === undefined) return false;
      for (const { painted, total } of paintedEdges) {
        if (total <= 0) continue;
        let covered = 0;
        for (let i = 1; i < painted.length; i += 1) {
          covered += clippedLength(painted[i - 1]!, painted[i]!, label.box);
        }
        if (covered > 0 && (covered >= total * 0.30 || total - covered < Math.min(22, total * 0.65))) {
          return true;
        }
      }
      return false;
    };
    connectorCutouts.push(
      ...clearedLabels.filter(label => label.leader === undefined && !hidesTooMuch(label)).map(label => label.box),
    );
  }
  const clearedLabelBoxes = clearedLabels.map(({ box }) => ({
    x: box.x - margin,
    y: box.y - margin,
    width: box.width + 2 * margin,
    height: box.height + 2 * margin,
  }));
  for (const padded of clearedLabelBoxes) {
    bounds = bounds === undefined ? padded : rectUnion(bounds, padded);
  }
  const pocketLegendCollides =
    result.legendResolved &&
    result.linkLegend?.anchor === "pocket" &&
    clearedLabelBoxes.some((labelBox) => rectsIntersect(labelBox, result.linkLegend!.rect));
  const legendNeedsReposition =
    result.legendResolved
    && result.linkLegend !== undefined
    && result.linkLegend.anchor !== "free-cell"
    && bounds !== undefined
    && (
      result.linkLegend.anchor === "pocket"
        ? pocketLegendCollides
        : (
            overviewEdgeLabelSize !== undefined
            || (result.linkLegend.anchor === "right" && bounds.x + bounds.width + LINK_LEGEND_GAP > result.linkLegend.rect.x)
            || (result.linkLegend.anchor === "bottom" && bounds.y + bounds.height + LINK_LEGEND_GAP > result.linkLegend.rect.y)
          )
    );
  const legendLocale = inferLegendLocale(
    input.legendTitle ?? nodes.find((n) => n.presentation?.form === "legend")?.presentation?.text.title,
  );
  const entityMarks = r7Connectors
    ? collectLegendEntityMarks(nodes, resolved.presentation, legendLocale)
    : [];
  const authoredCombinedMeasure =
    r7Connectors && hasVisibleAuthoredLegend
      ? measureSceneLinkLegend({
          edges,
          measureLines: input.measureLines,
          ...(input.legendTitle === undefined ? {} : { title: input.legendTitle }),
          ...(input.legendLabels === undefined ? {} : { labels: input.legendLabels }),
          ...(effectiveInputLabelSize === undefined ? {} : { fontSize: effectiveInputLabelSize }),
          ...(entityMarks.length === 0 ? {} : { entityMarks }),
          locale: legendLocale,
        })
      : undefined;
  const finalNodes: SceneNodeModel[] =
    authoredCombinedMeasure === undefined
      ? nodes
      : nodes.map((node) => {
          if (node.presentation?.form !== "legend" || node.collapsed) return node;
          const memberKeys = nodes.filter(
            (candidate) =>
              candidate.kind === "legend-key" &&
              (legendParentByKeyEntity.get(candidate.entity) === node.entity ||
                (candidate.rect.x >= node.rect.x - 1 &&
                  candidate.rect.x + candidate.rect.width <= node.rect.x + node.rect.width + 1 &&
                  candidate.rect.y >= node.rect.y - 1 &&
                  candidate.rect.y + candidate.rect.height <= node.rect.y + node.rect.height + 1)),
          );
          const containerInset = input.metrics?.containerPadding ?? 28;
          const headerBottom =
            anatomyZoneGeometry(node.presentation.anatomy === "v2" ? "v2" : "v1").headerInset +
            (headerHeights.get(node.occurrence) ?? 0) +
            containerInset;
          const maxKeyRelBottom =
            memberKeys.length > 0
              ? Math.max(...memberKeys.map((keyNode) => keyNode.rect.y + keyNode.rect.height - node.rect.y))
              : headerBottom;
          const minKeyRelLeft =
            memberKeys.length > 0
              ? Math.min(...memberKeys.map((keyNode) => keyNode.rect.x - node.rect.x))
              : containerInset;
          const minKeyRelTop =
            memberKeys.length > 0
              ? Math.min(...memberKeys.map((keyNode) => keyNode.rect.y - node.rect.y))
              : headerBottom;
          const maxKeyRelRight =
            memberKeys.length > 0
              ? Math.max(...memberKeys.map((keyNode) => keyNode.rect.x + keyNode.rect.width - node.rect.x))
              : minKeyRelLeft;
          const combinedInnerW = authoredCombinedMeasure.width - 2 * authoredCombinedMeasure.padding;
          const sideBySide =
            result.fit.narrowCards === true &&
            memberKeys.length > 0 &&
            node.rect.width - minKeyRelLeft - (maxKeyRelRight + minKeyRelLeft) >= combinedInnerW - 1;
          const topOffset = sideBySide
            ? minKeyRelTop
            : maxKeyRelBottom + authoredCombinedMeasure.headerGap + authoredCombinedMeasure.rowGap;
          const leftOffset = sideBySide ? maxKeyRelRight + minKeyRelLeft : undefined;
          const adjustRowY = (rowY: number): number =>
            rowY - authoredCombinedMeasure.padding - authoredCombinedMeasure.headerHeight - authoredCombinedMeasure.headerGap;
          return {
            ...node,
            combinedLegend: {
              entries: authoredCombinedMeasure.entries.map((entry) => ({
                ...entry,
                rowY: adjustRowY(entry.rowY),
              })),
              ...(authoredCombinedMeasure.entityMarks === undefined
                ? {}
                : {
                    entityMarks: authoredCombinedMeasure.entityMarks.map((mark) => ({
                      ...mark,
                      rowY: adjustRowY(mark.rowY),
                    })),
                  }),
              padding: sideBySide ? minKeyRelLeft : containerInset,
              ...(leftOffset === undefined ? {} : { leftOffset }),
              headerGap: authoredCombinedMeasure.headerGap,
              rowHeight: authoredCombinedMeasure.rowHeight,
              rowGap: authoredCombinedMeasure.rowGap,
              swatchWidth: authoredCombinedMeasure.swatchWidth,
              swatchHeight: authoredCombinedMeasure.swatchHeight,
              swatchGap: authoredCombinedMeasure.swatchGap,
              fontSize: authoredCombinedMeasure.fontSize,
              topOffset,
            },
          };
        });
  const linkLegend = hasVisibleAuthoredLegend
    ? undefined
    : result.legendResolved
      ? (legendNeedsReposition
          ? (() => {
              const measuredLegend = {
                ...result.linkLegend!,
                width: result.linkLegend!.rect.width,
                height: result.linkLegend!.rect.height,
              };
              if (result.linkLegend!.anchor === "pocket") {
                const pocket = findLegendPocket(
                  measuredLegend,
                  bounds!,
                  [...nodes.map((n) => n.rect), ...clearedLabelBoxes],
                  edges.map((e) => e.points),
                );
                return pocket !== undefined
                  ? placeSceneLinkLegend(measuredLegend, "pocket", bounds!, pocket)
                  : placeSceneLinkLegend(measuredLegend, "right", bounds!);
              }
              return placeSceneLinkLegend(measuredLegend, result.linkLegend!.anchor, bounds!);
            })()
          : result.linkLegend)
      : buildSceneLinkLegend({
          edges,
          contentBounds: bounds,
          measureLines: input.measureLines,
          nodes: nodes.map((n) => n.rect),
          labelBoxes: clearedLabelBoxes,
          ...(entityMarks.length === 0 ? {} : { entityMarks }),
          locale: legendLocale,
          anchor: effectiveLegendAnchor,
          ...(input.legendTitle === undefined ? {} : { title: input.legendTitle }),
          ...(input.legendLabels === undefined ? {} : { labels: input.legendLabels }),
          ...(effectiveInputLabelSize === undefined ? {} : { fontSize: effectiveInputLabelSize }),
        });
  if (linkLegend !== undefined) {
    bounds = bounds === undefined ? linkLegend.rect : rectUnion(bounds, linkLegend.rect);
  }
  let processLegend: ProcessRoleLegend | undefined;
  if (isProcessDoc) {
    const seen = new Map<string, string>();
    for (const node of finalNodes) {
      const category = node.processBox?.category;
      if (category !== undefined && !seen.has(category)) {
        const label = category.charAt(0).toUpperCase() + category.slice(1);
        seen.set(category, label);
      }
    }
    if (seen.size >= 2 && bounds !== undefined) {
      const padding = 12;
      const headerHeight = 20;
      const headerGap = 8;
      const rowHeight = 20;
      const rowGap = 4;
      const swatchWidth = 24;
      const swatchHeight = 16;
      const swatchGap = 8;
      const fontSize = 12;
      const labels = [...seen.entries()].sort((a, b) => byCodeUnit(a[0], b[0]));
      const maxLabelWidth = Math.max(...labels.map(([, label]) => label.length * fontSize * 0.56));
      const width = Math.ceil(padding * 2 + swatchWidth + swatchGap + maxLabelWidth);
      const height = Math.ceil(padding * 2 + headerHeight + headerGap + labels.length * rowHeight + (labels.length - 1) * rowGap);
      const belowNarrow = isNarrow && result.fit.direction === "top-to-bottom";
      const rect = belowNarrow
        ? { x: bounds.x, y: bounds.y + bounds.height + 16, width, height }
        : { x: bounds.x + bounds.width + 16, y: bounds.y, width, height };
      const entries = labels.map(([category, label], idx) => {
        const swatch = processCategorySwatches.get(category) ?? processCategorySlotSwatch(idx);
        return {
          category,
          label,
          fill: swatch.fill,
          stroke: swatch.stroke,
          rowY: padding + headerHeight + headerGap + idx * (rowHeight + rowGap),
          rowHeight,
        };
      });
      processLegend = {
        title: legendLocale === "fr" ? "Rôles" : "Roles",
        rect,
        anchor: belowNarrow ? "bottom" : "right",
        entries,
        padding,
        headerHeight,
        rowHeight,
        rowGap,
        swatchWidth,
        swatchHeight,
        swatchGap,
        fontSize,
      };
      bounds = rectUnion(bounds, rect);
    }
  }
  if (bounds !== undefined) {
    const x = Math.floor(bounds.x * 64) / 64, y = Math.floor(bounds.y * 64) / 64;
    bounds = { x, y, width: Math.ceil((bounds.x + bounds.width) * 64) / 64 - x, height: Math.ceil((bounds.y + bounds.height) * 64) / 64 - y };
  }
  const nodeTargets = finalNodes.filter((node) => Object.values(flowEnds).some((ends) => ends.some((id) => id === node.occurrence || (flowAncestors[id] ?? []).includes(node.occurrence)))).map((node) => ({ occurrence: node.occurrence, entity: node.entity, anchor: { x: node.rect.x, y: node.rect.y } }));
  return {
    badges, flows, flowTargets, nodeTargets, flowEnds, flowRepresentatives, flowAncestors,
    flowSummaryLabels: Object.fromEntries(Object.entries(view.summaryLabels ?? {}).map(([id,definition]) => [id,definition.label])),
    contentSize: sceneContentSize(result),
    nodes: finalNodes,
    edges,
    labels: clearedLabels,
    ...(overviewEdgeLabelSize === undefined ? {} : { overviewEdgeLabelSize }),
    ...(paintedTypography === undefined ? {} : { narrowTypography: paintedTypography }),
    r7Connectors,
    ...(isFlowDoc ? { processConnectors: true as const } : {}),
    connectorCutouts,
    ...(linkLegend === undefined ? {} : { linkLegend }),
    ...(processLegend === undefined ? {} : { processLegend }),
    ...(bounds === undefined ? {} : { bounds }),
    orientations: result.orientations ?? {},
  };
}

/** Default labels for `DiagramSceneFigure`, including DE-1b containment and « Tout voir » controls. */
export const DEFAULT_SCENE_LABELS: DiagramSceneFigureLabels & {
  readonly contains: string;
  readonly viewAll: string;
  readonly fullscreen: string;
} = Object.freeze({
  ...DEFAULT_FLOW_STRINGS,
  controls: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit",
  viewAll: "View all",
  fullscreen: "Fullscreen",
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  viewport: "Diagram",
  expand: (title: string) => `Expand ${title}`,
  collapse: (title: string) => `Collapse ${title}`,
  contains: "includes",
  legend: "Legend",
});

/** Full presentation text retained alongside the textual relations (A14, DE-1b). */
export function sceneTextRows(
  scene: SceneModel,
  document: SceneDocument,
  labels?: Partial<Pick<DiagramSceneFigureLabels, "contains">>,
): readonly string[] {
  const containsLabel = labels?.contains ?? DEFAULT_SCENE_LABELS.contains;
  const rows = scene.nodes.map(node => Object.values(node.presentation?.text ?? {}).filter(Boolean).join(" · "));
  for (const relation of Object.values(document.relations)) {
    const names = relation.endpoints.map(end => { const value = document.entities[end.target]?.attributes["name"]; return value?.kind === "text" ? String(value.value) : end.target; });
    const explicit = edgeLabelOf(document, relation.id);
    // W1-28: only replace the literal "contains" relation type so refined
    // containment subtypes (e.g. "owns" with baseType "contains") keep their name.
    const fallback = relation.type === "contains" ? containsLabel : relation.type;
    rows.push(names.join(" → ") + " · " + (explicit ?? fallback));
  }
  return rows;
}

/* ───────────────────────────── camera ───────────────────────────── */

export interface SceneCameraInput {
  readonly bounds?: Rect;
  readonly viewWidth: number;
  readonly portrait?: boolean;
  readonly windowHeight: number;
  readonly viewHeight?: number;
  readonly scrollbarHeight?: number;
  readonly maxDisplayScale?: number;
  readonly minReadableScale?: number;
  readonly unconstrained?: boolean;
  /** Opt-in fit-to-window framing (`calc(100vh - 24px)`, DE-2 ask 9). Default `false`. */
  readonly fitToWindow?: boolean;
}

/**
 * Quantum of the applied fit zoom, scale units. `sceneFit` floors every fit
 * to it, so a fit does not follow sub-quantum changes of its bounds. The
 * hosts print the resulting zoom as it is: one value for the world
 * transform, the camera state, `data-zoom`, `--st-diagram-zoom`, the flow
 * hit size and the painted-bounds read. Nothing is rounded again downstream.
 */
export const FIT_QUANTUM = 1e-3;

/**
 * Paint-zoom resolve for r7 scenes (defect B « rapport fixe »): reference
 * resolve, then r7 head, label-clearance and cutout sizing at the actual fit
 * zoom instead of the 0.45 reference, so the 3.5/2 resting and 5/2 emphasis
 * world-unit ratios hold in every state. Shared by the static SVG target and
 * the live Svelte/Vue hosts so all three paint the same world-unit geometry
 * (REQ-R7-19). v1 and flow scenes keep the reference sizing (REQ-R7-28).
 */
export function resolveSceneAtPaintZoom(
  result: SceneLaidOut,
  input: SceneResolveInput,
  viewport: Omit<SceneCameraInput, "bounds">,
  isProcess: boolean,
): SceneModel {
  const resolvedViewport = isProcess ? { ...viewport, maxDisplayScale: 1 } : viewport;
  const isNarrow = result.fit.narrowFloor === true;
  if (isNarrow && !isProcess) {
    // Seed narrow paint zoom from the placed nodes' own box (a guaranteed
    // subset of `scene.bounds`, so its fit zoom is an upper bound on the final
    // zoom). When that upper bound is already below the reference floor, skip
    // the wasted reference-zoom pass — identical geometry, half the work.
    const labelSize = input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
    const floorPx = NARROW_TEXT_FLOOR_CSS_PX;
    let paintZoom = Math.max(
      LABEL_CLEARANCE_REFERENCE_SCALE,
      floorPx / labelSize,
      floorPx / FLOW_BADGE_FONT_SIZE,
    );
    let nodeBounds: Rect | undefined;
    const collapsedGroups = new Set(
      Object.values(result.view.groups ?? {})
        .filter((group) => group.collapsed === true)
        .map((group) => group.id),
    );
    for (const occ of Object.values(result.view.entityOccurrences)) {
      const rect = occ.geometry;
      if (rect === undefined) continue;
      if (occ.group !== undefined && collapsedGroups.has(occ.group)) continue;
      nodeBounds = nodeBounds === undefined ? rect : rectUnion(nodeBounds, rect);
    }
    const seedZoom = nodeBounds === undefined ? undefined : sceneFit({ bounds: nodeBounds, ...resolvedViewport }).zoom;
    let scene: SceneModel;
    if (seedZoom !== undefined && seedZoom > 0 && seedZoom < paintZoom) {
      paintZoom = seedZoom;
      scene = resolveSceneAtZoom(result, input, paintZoom);
    } else {
      scene = resolveScene(result, input, resolvedViewport);
    }
    for (let pass = 0; pass < 4 && scene.bounds !== undefined; pass += 1) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (!(zoom > 0 && zoom < paintZoom)) break;
      paintZoom = zoom;
      scene = resolveSceneAtZoom(result, input, paintZoom);
    }
    if (scene.r7Connectors && scene.bounds !== undefined) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (zoom > LABEL_CLEARANCE_REFERENCE_SCALE + 1e-9 && zoom >= paintZoom) {
        const candidate = resolveSceneAtZoom(result, input, zoom);
        // Only accept the zoom-up pass if it does not unwrap a narrow label and
        // widen the bounds back below the zoom the labels were priced for.
        if (
          candidate.bounds !== undefined
          && sceneFit({ bounds: candidate.bounds, ...resolvedViewport }).zoom >= zoom - 1e-9
        ) {
          scene = candidate;
        }
      }
    }
    return scene;
  }
  let scene = resolveScene(result, input, resolvedViewport);
  // Bounded loop mirroring the fitToWindow pass in resolveScene.
  if (scene.r7Connectors && !isProcess) {
    const labelSize = input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
    const floorPx = MIN_EDGE_LABEL_CSS_PX;
    let paintZoom = Math.max(
      LABEL_CLEARANCE_REFERENCE_SCALE,
      floorPx / labelSize,
    );
    for (let pass = 0; pass < 4 && scene.bounds !== undefined; pass += 1) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (!(zoom > 0 && zoom < paintZoom)) break;
      paintZoom = zoom;
      scene = resolveSceneAtZoom(result, input, paintZoom);
    }
    // Above the reference, one paint-zoom pass sizes heads and clearances to
    // the spec CSS px (13.5 pullback, 14.8 length) instead of keeping the
    // conservative reference oversize. Single pass: shrinking the world
    // clearances only ever shrinks the bounds, so the final fit stays within
    // a few percent of the zoom the heads were sized at.
    if (scene.r7Connectors && scene.bounds !== undefined) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (zoom > LABEL_CLEARANCE_REFERENCE_SCALE + 1e-9) {
        scene = resolveSceneAtZoom(result, input, zoom);
      }
    }
  }
  return scene;
}

/** §5.1 / BF-2 fit of the scene bounds, as `cameraFit` computes it on the `FIT_QUANTUM` grid. */
export function sceneFit(input: SceneCameraInput): CameraFit {
  return cameraFit({
    ...(input.bounds === undefined ? {} : { bounds: input.bounds }),
    viewWidth: input.viewWidth,
    windowHeight: input.windowHeight,
    ...(input.portrait ? { portrait: true } : {}),
    ...(input.viewHeight === undefined ? {} : { viewHeight: input.viewHeight }),
    ...(input.scrollbarHeight === undefined ? {} : { scrollbarHeight: input.scrollbarHeight }),
    ...(input.maxDisplayScale === undefined ? {} : { maxDisplayScale: input.maxDisplayScale }),
    ...(input.minReadableScale === undefined ? {} : { minReadableScale: input.minReadableScale }),
    ...(input.unconstrained === undefined ? {} : { unconstrained: input.unconstrained }),
    ...(input.fitToWindow === undefined ? {} : { fitToWindow: input.fitToWindow }),
    zoomQuantum: FIT_QUANTUM,
  });
}

/**
 * The camera zoom for a request (Z-1, Z-7, Z-8). `undefined` means « no
 * request yet »: the camera sits at the fit. Any number lands inside the
 * current `[minZoom, maxZoom]`, whatever input produced it.
 */
export function resolveZoom(requested: number | undefined, fit: CameraFit): number {
  return requested === undefined || !Number.isFinite(requested) ? fit.zoom : clampZoom(requested, fit);
}

export interface ScenePlacement {
  /** Scroll extent of the drawing at this zoom, CSS px. */
  readonly contentWidth: number;
  readonly contentHeight: number;
  /** Translation of the world origin inside the scroll extent, CSS px. */
  readonly translateX: number;
  readonly translateY: number;
  /** An axis overflows the fit box: the viewport scrolls it from its start (BF-2). */
  readonly overflowX: boolean;
  readonly overflowY: boolean;
}

/**
 * Where the drawing sits in the fit box at a zoom: centred on every axis it
 * fits, flush with the start on an axis it overflows (the viewport scrolls
 * that axis). Transform only — geometry is never touched (Z-6).
 *
 * `anchorY: "start"` pins the vertical axis to the top even when the drawing
 * fits: design §4 asks the portrait camera for `translateY = FIT_PAINT_INSET −
 * ink.y · zoom` and `scrollTop = 0`, so a phone reader always starts at the
 * beginning of the drawing instead of at the middle of an empty 9:16 frame.
 */
export function scenePlacement(
  bounds: Rect | undefined,
  zoom: number,
  fit: Pick<CameraFit, "fitWidth" | "fitHeight">,
  options: { readonly anchorY?: "center" | "start" | undefined } = {},
): ScenePlacement {
  if (bounds === undefined) {
    return { contentWidth: 0, contentHeight: 0, translateX: 0, translateY: 0, overflowX: false, overflowY: false };
  }
  const contentWidth = bounds.width * zoom + 2 * FIT_PAINT_INSET;
  const contentHeight = bounds.height * zoom + 2 * FIT_PAINT_INSET;
  // Half a CSS px of tolerance: a fit computed by division must not scroll.
  const overflowX = contentWidth > fit.fitWidth + 0.5;
  const overflowY = contentHeight > fit.fitHeight + 0.5;
  const startX = overflowX ? FIT_PAINT_INSET : (fit.fitWidth - bounds.width * zoom) / 2;
  const startY = overflowY || options.anchorY === "start" ? FIT_PAINT_INSET : (fit.fitHeight - bounds.height * zoom) / 2;
  return {
    contentWidth,
    contentHeight,
    translateX: startX - bounds.x * zoom,
    translateY: startY - bounds.y * zoom,
    overflowX,
    overflowY,
  };
}

/* ─────────────────────────── transition ─────────────────────────── */

/** A CSS `<time>` token value (`240ms`, `0.24s`) in milliseconds; 0 when absent or unreadable. */
export function parseDurationMs(value: string | undefined): number {
  if (value === undefined) return 0;
  const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)\s*$/.exec(value);
  if (match === null) return 0;
  const amount = Number(match[1]) * (match[2] === "s" ? 1000 : 1);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** A consumer can override the capped theme duration or disable animation with zero. */
export function foldTransitionMs(override: number | undefined, token: string | undefined): number {
  if (override !== undefined && Number.isFinite(override)) return Math.max(0, override);
  return Math.min(100, parseDurationMs(token));
}

/** A unitless number token value; `undefined` when absent or unreadable. */
export function parseScale(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

/**
 * Parse a CSS length token (`px`, unitless, `rem`, `em`, `pt`, `pc`, `in`, `cm`, `mm`, `q`)
 * into CSS px / world units. Resolves `rem` against `rootFontSize` (default 16) and `em`
 * against `elementFontSize` (default `rootFontSize`, 16).
 */
export function parseCssLengthPx(
  value: string | undefined,
  context: { readonly rootFontSize?: number; readonly elementFontSize?: number } = {},
): number | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z%]*)$/i.exec(trimmed);
  if (match === null) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  const unit = match[2]!.toLowerCase();
  const rootPx =
    context.rootFontSize !== undefined && Number.isFinite(context.rootFontSize) && context.rootFontSize > 0
      ? context.rootFontSize
      : 16;
  const elementPx =
    context.elementFontSize !== undefined && Number.isFinite(context.elementFontSize) && context.elementFontSize > 0
      ? context.elementFontSize
      : rootPx;
  switch (unit) {
    case "":
    case "px":
      return amount;
    case "rem":
      return amount * rootPx;
    case "em":
      return amount * elementPx;
    case "pt":
      return amount * (96 / 72);
    case "pc":
      return amount * 16;
    case "in":
      return amount * 96;
    case "cm":
      return amount * (96 / 2.54);
    case "mm":
      return amount * (96 / 25.4);
    case "q":
      return amount * (96 / 101.6);
    default:
      return undefined;
  }
}

/**
 * Resolve the effective edge-label font size from both the DE-2 `edgeLabelSize`
 * token and the legacy `edgeLabelFontSize` token. Core themes define both at
 * `18px`, so r7 also honours consumer overrides on `edgeLabelFontSize`
 * when `edgeLabelSize` has its default value.
 */
export function resolveEdgeLabelSizeToken(
  edgeLabelSize: number | undefined,
  edgeLabelFontSize: number | undefined,
): number | undefined {
  if (edgeLabelSize !== undefined && edgeLabelSize > 0 && edgeLabelSize !== DEFAULT_EDGE_LABEL_SIZE) {
    return edgeLabelSize;
  }
  if (edgeLabelFontSize !== undefined && edgeLabelFontSize > 0 && edgeLabelFontSize !== DEFAULT_EDGE_LABEL_SIZE) {
    return edgeLabelFontSize;
  }
  if (edgeLabelSize !== undefined && edgeLabelSize > 0) return edgeLabelSize;
  if (edgeLabelFontSize !== undefined && edgeLabelFontSize > 0) return edgeLabelFontSize;
  return undefined;
}

export type Easing = (progress: number) => number;

const linear: Easing = (progress) => progress;

/**
 * The easing of a CSS `cubic-bezier(x1, y1, x2, y2)` token value. Any other
 * value (absent token, keyword) is linear: the host holds no easing literal.
 */
export function parseEasing(value: string | undefined): Easing {
  if (value === undefined) return linear;
  const match = /^\s*cubic-bezier\(\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)\s*$/.exec(value);
  if (match === null) return linear;
  const [x1, y1, x2, y2] = match.slice(1, 5).map(Number) as [number, number, number, number];
  if (![x1, y1, x2, y2].every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) return linear;
  const bezier = (a: number, b: number, t: number): number => {
    const inverse = 1 - t;
    return 3 * inverse * inverse * t * a + 3 * inverse * t * t * b + t * t * t;
  };
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    // x(t) is monotonic for control abscissae in [0, 1]: bisect for t.
    let low = 0;
    let high = 1;
    for (let step = 0; step < 32; step += 1) {
      const middle = (low + high) / 2;
      if (bezier(x1, x2, middle) < progress) low = middle;
      else high = middle;
    }
    return bezier(y1, y2, (low + high) / 2);
  };
}

export function interpolateRect(from: Rect, to: Rect, eased: number): Rect {
  const mix = (a: number, b: number): number => a + (b - a) * eased;
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), width: mix(from.width, to.width), height: mix(from.height, to.height) };
}

/**
 * Displayed rectangles of a transition (T-1): every occurrence present in
 * both states moves from its previous to its new rectangle; an occurrence
 * with no previous rectangle sits at its final one (the host fades it in).
 * `eased >= 1` returns the final rectangles themselves, so a finished or
 * instant transition is exactly the layout output.
 */
export function displayedRects(
  from: ReadonlyMap<string, Rect>,
  to: ReadonlyMap<string, Rect>,
  eased: number,
): ReadonlyMap<string, Rect> {
  if (eased >= 1) return to;
  const displayed = new Map<string, Rect>();
  for (const [id, target] of to) {
    const origin = from.get(id);
    displayed.set(id, origin === undefined ? target : interpolateRect(origin, target, eased));
  }
  return displayed;
}

export function rectsOf(scene: SceneModel): ReadonlyMap<string, Rect> {
  return new Map(scene.nodes.map((node) => [node.occurrence as string, node.rect] as const));
}

/** Whether two rectangle sets are the same drawing: same ids, same numbers. */
export function sameRects(left: ReadonlyMap<string, Rect>, right: ReadonlyMap<string, Rect>): boolean {
  if (left.size !== right.size) return false;
  for (const [id, a] of left) {
    const b = right.get(id);
    if (b === undefined || a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) return false;
  }
  return true;
}

export { scaleEdgeLabelMeasurer };
export type { DiagramSceneFigureProps, DiagramSceneFigureLabels, DiagramSceneCamera } from "./diagramSceneTypes.js";

/**
 * Slim non-`generic@1` profile registry bridge for hosts (such as Focus)
 * that keep `@sentropic/diagram-core` out of their direct dependency graph
 * while retaining their own local `foldableGenericProfile` for `generic@1`.
 */
export const shippedSceneRegistry: LayoutOptions["registry"] = createProfileRegistry([
  generic2Profile,
  archimate2Profile,
  uml2Profile,
  erdProfile,
  processProfile,
  dataflowProfile,
  sequenceProfile,
  stateProfile,
]);

let cachedSceneBindings: NonNullable<LayoutOptions["bindings"]> | undefined;

/** Non-`generic@1` verified executor bindings, computed lazily on first `rows` access. */
export const shippedSceneBindings: NonNullable<LayoutOptions["bindings"]> = {
  schemaVersion: "1",
  get rows() {
    if (cachedSceneBindings === undefined) {
      cachedSceneBindings = {
        schemaVersion: "1",
        rows: shippedExecutorBindings.rows.filter((row) => shippedSceneRegistry.has(row.profileId)),
      };
    }
    return cachedSceneBindings.rows;
  },
};

/** Validate a semantic document via `@sentropic/diagram-core` without importing it directly in host packages. */
export function validateSceneDocument(
  document: SceneDocument,
  options: { readonly registry?: LayoutOptions["registry"]; readonly bindings?: LayoutOptions["bindings"] } = {},
): readonly Diagnostic[] {
  return validateDocument(document, {
    registry: options.registry ?? shippedSceneRegistry,
    bindings: options.bindings ?? shippedSceneBindings,
  });
}

/**
 * First paint input (M1.4b): the scheduling subset of an author result.
 * Entity types come from the fixture document; unknown types are reported
 * with their ref and emit no card (M1.4b: an unknown symbol reports its
 * ref — never a silent substitution, never an empty card).
 */
export interface ArchimateM1SceneEntity {
  readonly id: string;
  readonly type: string;
  readonly name: string;
}

export interface ArchimateM1SceneCard {
  readonly entityId: string;
  readonly title: string;
  readonly icon: string;
  readonly iconFace: string;
  readonly layer: "application" | "none";
  readonly group?: string;
}

export interface ArchimateM1Scene {
  readonly cards: readonly ArchimateM1SceneCard[];
  readonly groupLabel: string;
  readonly associationLabel: string;
  readonly diagnostics: readonly { readonly code: "unknown-symbol"; readonly ref: string }[];
}

/** Map the authored scheduling graph to first-paint scene cards. */
export function projectArchimateM1Scene(input: {
  readonly entities: readonly ArchimateM1SceneEntity[];
  readonly grouping: { readonly group: string; readonly member: string };
  readonly association: { readonly relation: string; readonly source: string; readonly target: string };
}): ArchimateM1Scene {
  const diagnostics: { readonly code: "unknown-symbol"; readonly ref: string }[] = [];
  const cards = input.entities.flatMap((entity): readonly ArchimateM1SceneCard[] => {
    if (entity.type === "grouping") return [];
    if (entity.type !== "application-component") {
      diagnostics.push({ code: "unknown-symbol", ref: entity.type });
      return [];
    }
    const mark = archimateMarkFor(entity.type);
    const face = getArchimateGlyph("archimate-application-component")?.face;
    if (mark === undefined || face === undefined) {
      diagnostics.push({ code: "unknown-symbol", ref: entity.type });
      return [];
    }
    return [{
      entityId: entity.id,
      title: entity.name,
      icon: "archimate-application-component",
      iconFace: face,
      layer: mark.layer,
      ...(entity.id === input.grouping.member ? { group: input.grouping.group } : {}),
    }];
  });
  const short = (id: string): string => id.replace(/^entity:/, "");
  return {
    cards,
    groupLabel: short(input.grouping.group),
    associationLabel: `${input.association.relation.replace(/^relation:/, "")}: ${short(input.association.source)} → ${short(input.association.target)}`,
    diagnostics,
  };
}
