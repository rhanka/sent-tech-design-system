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
import type { FlowArrow, FlowBundle, FlowVisibleTarget } from "../layout/flows.js";
import { rectContainsRect, rectFromPoints } from "../geometry.js";
import {
  centreOnExposedStraight,
  compactPaintedPath,
  exposedInkSegments,
  inkSeatTier,
  inkSegmentDistance,
  inkTouchesBox,
  labelInkNeed,
  pillInkFootprint,
  pillLineWidth,
  retainNearest,
  roundedSurfaceOccluders,
  runSeatCentres,
  sharedTrackCovers,
  SEAT_CENTRES_PER_RUN,
  SEAT_GENERATION_BUDGET,
  type InkOccluder,
  type InkSegment,
  type SeatSearchBudget,
} from "./labelInk.js";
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
  cameraFit,
  clampZoom,
  CONTENT_INSET,
  DEFAULT_ALLOCATED_LINES,
  DEFAULT_EDGE_LABEL_SIZE,
  DEFAULT_LAYOUT_METRICS,
  DEFAULT_LINK_PRIMARY_STROKE_WIDTH,
  DEFAULT_LINK_RELATED_STROKE_WIDTH,
  DEFAULT_LINK_STROKE_WIDTH,
  DEFAULT_LINK_EMPHASIS_STROKE_WIDTH,
  DEFAULT_MIN_READABLE_SCALE,
  FIT_PAINT_INSET,
  MIN_EDGE_LABEL_CSS_PX,
  MIN_ERD_EDGE_LABEL_CSS_PX,
  MIN_R7_EDGE_LABEL_CSS_PX,
  diagramAnatomyOf, isR7ConnectorPresentation, isR7LabelContract,
  layoutFolded,
  layoutMeasured,
  placeEdgeLabels,
  rectUnion,
  rectsIntersect,
  relationRoute,
  scaleEdgeLabelMeasurer,
  sceneNodes,
  sceneEdges,
  type CameraFit,
  type LayoutCacheStats,
  type LayoutHints,
  type LayoutMetrics,
  type LayoutOptions,
  type LayoutResult,
  type LevelOrientation,
  type LineMeasurer,
  type Rect,
  type RowPackOptions,
  type Vec2,
} from "../index.js";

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
import { attachPortraitLabels, clearSceneLabels, placeSceneLinkLabels } from "./sceneLabelClearance.js";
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
  readonly anchor: "right";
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
import { cardLineMeasurer, defaultCardMeasure, type DiagramAnatomy } from "./diagramCardModel.js";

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
  /**
   * Treatment of a multi-word r7 link label whose one-line width exceeds the
   * free run of its route (owner report of 09/12, PR #440): `wrapped` breaks
   * it at word boundaries onto at most three lines and keeps the pill centred
   * on the route; `leader` keeps one line beside the route behind a short
   * leader; `longer-segment` keeps one line centred on the route's longest
   * segment. Absent means `DEFAULT_EDGE_LABEL_TREATMENT`. Only constrained
   * labels differ between treatments; every other label is placed as before.
   */
  readonly edgeLabelTreatment?: EdgeLabelTreatment;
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
  readonly phoneKeepsWideCards?: boolean;
  /** Opt-in wrapped `process@1` layout (Focus dossier path); default off. */
  readonly processRowWrap?: boolean;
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
    ...(input.phoneKeepsWideCards === undefined ? {} : { phoneKeepsWideCards: input.phoneKeepsWideCards }),
    ...(input.processRowWrap === undefined ? {} : { processRowWrap: input.processRowWrap }),
    ...(input.previousOrientation === undefined ? {} : { previousOrientation: input.previousOrientation }),
    ...(input.reportSurfaceSame === undefined ? {} : { reportSurfaceSame: input.reportSurfaceSame }),
    ...(input.conventions === undefined ? {} : { conventions: input.conventions }),
    ...(input.edgeLabelTreatment === undefined ? {} : { edgeLabelTreatment: input.edgeLabelTreatment }),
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
  /** The pill drops its border: no room for the 6 CSS px card clearance (PR #440 r5, last resort). */
  readonly bare?: true;
}

/**
 * RD-26 r6: an on-route pill no seat could clear off another connector's
 * painted ink at this zoom. The pill keeps the seat it had, so the clearance
 * gate reports it; `against` names the connectors whose ink sits inside the
 * label margin plus half their stroke.
 */
export interface SceneLabelInkConflict {
  readonly occurrence: SceneOccurrenceRef;
  readonly against: readonly SceneOccurrenceRef[];
}

/**
 * RD-26 r8: an on-route pill the clearance repair re-seated at this zoom, with
 * the measured seat it came from and the seat it took. A pill that already
 * cleared the gate's painted ink is absent from this list: the repair returns
 * it untouched, so `from` and `to` only ever describe an ink conflict.
 */
export interface SceneLabelInkRepair {
  readonly occurrence: SceneOccurrenceRef;
  readonly from: Rect;
  readonly to: Rect;
  /**
   * The zone the seat was kept inside (minus the label margin), when the
   * measured seat itself sat inside one. Absent when no guard applied, which
   * includes a pill the layout already paints outside its zone.
   */
  readonly zone?: Rect;
  /** The label margin the zone guard allowed the seat to use. */
  readonly margin?: number;
}

/**
 * RD-26 r9: the mask cutouts a scene's pills punch out of the connector layer,
 * and how many seat-search passes it took to settle them. The published
 * `connectorCutouts` carry this same list, and the publication audit rebuilds
 * its painted ink from those cutouts: the repair measured against the mask the
 * gate sees, which is what the browser reads back from the SVG mask.
 */
export interface SceneLabelInkMask {
  readonly cutouts: readonly Rect[];
  readonly passes: number;
  /**
   * How far each cutout reaches past the pill box it hides. A stroke cut flush
   * with the pill's edge would still touch the label margin the gate measures,
   * so the hole carries the pill's ink clearance outward.
   */
  readonly pad: number;
}

type SceneLabelPlacement = ReturnType<typeof placeSceneLinkLabels<SceneLabelModel>>;
const labelPlacementByLayout = new WeakMap<SceneLaidOut, Map<string, SceneLabelPlacement>>();

export interface SceneBadgeModel { readonly id: string; readonly occurrence: SceneOccurrenceRef; readonly kind: "step" | "count"; readonly text: string; readonly box: Rect; readonly target: Visible }
export interface SceneModel {
  /** World font size for an edge label in a fitted overview, when enlarged for readability. */
  readonly overviewEdgeLabelSize?: number;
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
  /** RD-26 r6: on-route pills still touching another connector's painted ink at this zoom. */
  readonly labelInkConflicts?: readonly SceneLabelInkConflict[];
  /** RD-26 r8: on-route pills the ink repair re-seated at this zoom. */
  readonly labelInkRepairs?: readonly SceneLabelInkRepair[];
  /** RD-26 r9: the mask cutouts the repair measured its seats against. */
  readonly labelInkMask?: SceneLabelInkMask;
  /** True when the scene uses the r7 connector path (`REQ-R7-11..17`); false for existing v1, ERD, and flow scenes (`REQ-R7-28`). */
  readonly r7Connectors: boolean;
  /** True when the scene asked for the r7 label box contract (pill + floor);
   * a scene that only takes the blanket architecture route keeps plain labels
   * (see `isR7LabelContract`). */
  readonly r7LabelContract: boolean;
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

function edgeLabelOf(document: SceneDocument, relation: string): string | undefined {
  const attributes = document.relations[relation]?.attributes as
    | Readonly<Record<string, { readonly kind?: unknown; readonly value?: unknown }>>
    | undefined;
  const label = attributes?.["label"];
  return label !== undefined && label.kind === "text" && typeof label.value === "string" && label.value !== ""
    ? label.value
    : undefined;
}

type SceneResolveInput = Pick<SceneLayoutInput, "document" | "presentation" | "measureLines" | "metrics" | "iconBindings" | "strictIcons" | "view" | "resolveGlyph" | "flows" | "depthParityStart" | "legend" | "legendTitle" | "legendLabels" | "palette" | "edgeLabelTreatment"> & {
  /**
   * The full layout input this scene was laid out with. The §11.2 phone retry
   * re-lays out at the frame width, and that pass needs the layout-only fields
   * the resolve view does not carry (`registry`, `collapsed`, `hints`,
   * `bindings`); without them `layoutScene` refuses the document, so a host
   * that hands over only the resolve view can never retry. Absent keeps the
   * caller's own object as the retry input.
   */
  readonly layoutInput?: SceneLayoutInput;
};

/**
 * How a constrained multi-word r7 link label is treated (owner report of
 * 09/12, PR #440). `wrapped` is option A of the preview proposals, `leader`
 * option B and `longer-segment` option C; the owner's choice is a one-line
 * switch of `DEFAULT_EDGE_LABEL_TREATMENT` or a per-scene
 * `edgeLabelTreatment` input.
 */
export type EdgeLabelTreatment = "wrapped" | "leader" | "longer-segment";

/** Recommended treatment (option A): wrapped on the route, pill centred. */
export const DEFAULT_EDGE_LABEL_TREATMENT: EdgeLabelTreatment = "wrapped";

/**
 * Greedy word wrap of an edge label: whole words only, never a break inside
 * a word, at most `maxLines` lines. When `maxWidth` cannot hold the text in
 * `maxLines` lines even with the widest word on its own line, the widest
 * word still paints whole, so a line may exceed `maxWidth` by that word.
 */
export function wrapEdgeLabelWords(
  text: string,
  measureWidth: (line: string) => number,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) return [text];
  const greedy = (width: number): string[] => {
    const lines: string[] = [];
    let current = words[0]!;
    for (const word of words.slice(1)) {
      const candidate = `${current} ${word}`;
      if (measureWidth(candidate) <= width) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
    return lines;
  };
  const atMax = greedy(maxWidth);
  if (atMax.length <= maxLines) return atMax;
  const longestWord = Math.max(...words.map((word) => measureWidth(word)));
  const oneLine = measureWidth(words.join(" "));
  if (!Number.isFinite(longestWord) || !Number.isFinite(oneLine) || oneLine >= Number.MAX_SAFE_INTEGER) {
    return atMax;
  }
  let lo = Math.ceil(longestWord);
  let hi = Math.ceil(oneLine);
  while (lo < hi) {
    const mid = Math.floor(lo + (hi - lo) / 2);
    if (greedy(mid).length <= maxLines) hi = mid;
    else lo = mid + 1;
  }
  return greedy(lo);
}

/** Longest straight run of a route, and the segment indexes achieving it. */
function longestRouteSegment(points: readonly Vec2[]): { readonly length: number; readonly index: number } {
  let best = { length: -1, index: -1 };
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!;
    const b = points[index]!;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (length > best.length) best = { length, index: index - 1 };
  }
  return best;
}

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
  const base = prepareZoomBase(result, input);
  return resolveSceneWithBase(base, result, viewport);
}

function resolveSceneWithBase(
  base: PreparedZoomBase,
  result: SceneLaidOut,
  viewport?: Omit<SceneCameraInput, "bounds">,
): SceneModel {
  let scene = resolveSceneAtZoomWithBase(base, result);
  const input = base.input;
  const erdOverview = base.erdDoc;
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
    scene = resolveSceneAtZoomWithBase(base, result, paintZoom);
  }
  return scene;
}

/** Option-B seat of a constrained multi-word label (owner report of 09/12):
 * the pill beside a straight run of its own route, behind a short leader, on
 * the first side whose box clears every shape by its own margin and every other
 * pill. Runs are tried longest first — a U leg between two cards leaves no
 * room beside it, but the space past its bottom run seats the pill. */
function leaderLabelSeat(
  box: Rect, points: readonly Vec2[], shapes: readonly Rect[], others: readonly Rect[], margin: number,
): { readonly box: Rect; readonly leader: readonly Vec2[] } | undefined {
  const runs = points.slice(1).map((point, runIndex) => {
    const from = points[runIndex]!;
    return {
      from, to: point,
      length: Math.abs(point.x - from.x) + Math.abs(point.y - from.y),
      mid: { x: (from.x + point.x) / 2, y: (from.y + point.y) / 2 },
    };
  }).sort((left, right) => right.length - left.length);
  for (const run of runs) {
    const horizontal = run.from.y === run.to.y;
    const offset = (horizontal ? box.height : box.width) / 2 + margin + 12;
    for (const side of [1, -1]) {
      const centre = horizontal ? { x: run.mid.x, y: run.mid.y + side * offset } : { x: run.mid.x + side * offset, y: run.mid.y };
      const seat = { x: centre.x - box.width / 2, y: centre.y - box.height / 2, width: box.width, height: box.height };
      const padded = { x: seat.x - margin, y: seat.y - margin, width: seat.width + 2 * margin, height: seat.height + 2 * margin };
      // A blocker holding the route point itself (an expanded zone’s
      // interior) cannot veto a seat beside its own route; cards and title
      // bands, which the route only docks on, still can.
      const blocked = shapes.some((shape) => rectsIntersect(shape, padded)
        && !(shape.x <= run.mid.x && run.mid.x <= shape.x + shape.width && shape.y <= run.mid.y && run.mid.y <= shape.y + shape.height));
      if (blocked || others.some((other) => rectsIntersect(other, seat))) continue;
      const edgePoint = horizontal
        ? { x: centre.x, y: centre.y - side * (box.height / 2) }
        : { x: centre.x - side * (box.width / 2), y: centre.y };
      return { box: seat, leader: [run.mid, edgePoint] };
    }
  }
  return undefined;
}

/** The gap between two axis-aligned boxes on their closest axis (negative when they overlap). */
function rectAxisGap(a: Rect, b: Rect): number {
  return Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));
}

/** RD-26 r6: the painted ink of one connector, as the label clearance gate measures it. */
interface ScenePaintedInk {
  readonly occurrence: SceneOccurrenceRef;
  readonly combCarrier: string | undefined;
  /** The label margin plus the painted half stroke, in world units. */
  readonly need: number;
  /** The pieces of the painted path the surfaces above the connector layer leave exposed. */
  readonly segments: readonly InkSegment[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** One opaque surface the gate reads above the connector layer, with its corner radius. */
interface SceneInkSurface {
  readonly rect: Rect;
  /** World-unit corner radius; the gate clamps it to half the shorter side. */
  readonly radius: number;
}

/**
 * Corner radii of the surfaces painted above the connector layer, in world
 * units, as the shipped theme paints them: `diagramCard.radius` and
 * `diagramZone.radius` are both `0` (square cards and zones), a flow badge is a
 * `999px` pill and the link legend paints `--st-diagram-legend-radius` (`8px`).
 * The gate reads them off the computed style, so the model reads the same
 * tokens here instead of assuming a uniform inset.
 */
const INK_CARD_CORNER_RADIUS = 0;
const INK_LEGEND_CORNER_RADIUS = 8;

/** The gate's tolerance on a shared track, in world units. */
const INK_TOLERANCE = 1 / 64;

/**
 * Whether a pill's own comb lets it sit on `other`'s ink: same comb, and the
 * offending piece lies on the pill's own visible track.
 */
function combTrackSkip(
  other: ScenePaintedInk,
  own: ScenePaintedInk | undefined,
  box: Rect,
  reach: number,
): ((a: Vec2, b: Vec2) => boolean) | undefined {
  if (own === undefined || other.combCarrier === undefined || other.combCarrier !== own.combCarrier) return undefined;
  const grown: Rect = { x: box.x - reach, y: box.y - reach, width: box.width + 2 * reach, height: box.height + 2 * reach };
  return (a, b) => sharedTrackCovers(grown, a, b, own.segments, INK_TOLERANCE);
}

/**
 * The surfaces the gate lets hide connector ink, in its own paint order: cards,
 * collapsed zones (the zone frames paint under the connector layer and never
 * hide a route), numbered flow badges and the link legend. A jump label that
 * happens to be a scene node is not one of them: the gate reads surfaces by
 * class, not by model kind.
 */
function inkSurfacesOf(
  nodes: readonly SceneNodeModel[],
  badges: readonly SceneBadgeModel[],
  legend: Rect | undefined,
): SceneInkSurface[] {
  return [
    ...nodes
      .filter((node) => node.kind === "card" || (node.kind === "zone" && node.collapsed))
      .map((node) => ({ rect: node.rect, radius: INK_CARD_CORNER_RADIUS })),
    ...badges.map((badge) => ({
      rect: badge.box,
      radius: Math.min(badge.box.width, badge.box.height) / 2,
    })),
    ...(legend === undefined ? [] : [{ rect: legend, radius: INK_LEGEND_CORNER_RADIUS }]),
  ];
}

/**
 * The occlusion shapes the gate builds: the painted surfaces, with their real
 * corner radius, plus the connector mask cutouts that hide ink under zone
 * footers. Matching that list exactly is the point: an occluder of our own would
 * seat a pill where the gate reports a conflict, or report one it accepts.
 */
function inkOccludersOf(surfaces: readonly SceneInkSurface[], cutouts: readonly Rect[]): InkOccluder[] {
  return [
    ...surfaces.flatMap((surface) => roundedSurfaceOccluders(surface.rect, surface.radius)),
    ...cutouts,
  ];
}

/**
 * The ink of every edge as the clearance gate measures it. One builder feeds
 * both the seat search and `paintLabelAuditViolations`, so the repair and the
 * audit cannot disagree about what a violation is.
 */
function paintedInkOf(
  edges: readonly SceneEdgeModel[],
  cornerRadius: number,
  strokeMetrics: Parameters<typeof connectorStrokeWidth>[1],
  margin: number,
  occluders: readonly InkOccluder[],
  precomputedCompacted?: readonly (readonly Vec2[])[],
): ScenePaintedInk[] {
  return edges.map((edge, edgeIndex) => {
    const painted = precomputedCompacted?.[edgeIndex]
      ?? compactPaintedPath(parseConnectorPath(connectorPath(edge.points, cornerRadius, edge.head?.pullbackWorld)));
    const strokeWidth = connectorStrokeWidth(edge, strokeMetrics);
    const halfStroke = strokeWidth / 2;
    let edgeMinX = Number.POSITIVE_INFINITY, edgeMaxX = Number.NEGATIVE_INFINITY;
    let edgeMinY = Number.POSITIVE_INFINITY, edgeMaxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < painted.length; i += 1) {
      const pt = painted[i]!;
      if (pt.x < edgeMinX) edgeMinX = pt.x;
      if (pt.x > edgeMaxX) edgeMaxX = pt.x;
      if (pt.y < edgeMinY) edgeMinY = pt.y;
      if (pt.y > edgeMaxY) edgeMaxY = pt.y;
    }
    const edgeOccluders: InkOccluder[] = [];
    for (let i = 0; i < occluders.length; i += 1) {
      const occ = occluders[i]!;
      if ("radius" in occ) {
        if (occ.x + occ.radius >= edgeMinX && occ.x - occ.radius <= edgeMaxX
          && occ.y + occ.radius >= edgeMinY && occ.y - occ.radius <= edgeMaxY) {
          edgeOccluders.push(occ);
        }
      } else if (occ.x + occ.width >= edgeMinX && occ.x <= edgeMaxX
        && occ.y + occ.height >= edgeMinY && occ.y <= edgeMaxY) {
        edgeOccluders.push(occ);
      }
    }
    const segments: InkSegment[] = [];
    let minX = Number.POSITIVE_INFINITY, maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY;
    for (let index = 1; index < painted.length; index += 1) {
      const exposed = exposedInkSegments(painted[index - 1]!, painted[index]!, edgeOccluders, halfStroke);
      for (let k = 0; k < exposed.length; k += 1) {
        const seg = exposed[k]!;
        segments.push(seg);
        const a = seg[0], b = seg[1];
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y;
        if (a.y > maxY) maxY = a.y;
        if (b.x < minX) minX = b.x;
        if (b.x > maxX) maxX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.y > maxY) maxY = b.y;
      }
    }
    return {
      occurrence: edge.occurrence,
      combCarrier: edge.combCarrier,
      need: labelInkNeed(margin, strokeWidth),
      segments, minX, maxX, minY, maxY,
    };
  });
}

/**
 * How many times the seat search may be re-run before its cutout set is taken
 * as final. One pass seats the pills against the stroke mask the layout
 * publishes; each further pass replaces the label cutouts with the boxes the
 * previous pass chose. Two passes settle every r7 fixture; the bound keeps a
 * pathological scene from looping.
 */
const LABEL_INK_MASK_PASSES = 3;

/** A connector polyline with its painted length, as the cutout rule weighed it. */
interface PaintedRoute {
  readonly painted: readonly Vec2[];
  readonly total: number;
}

/** The part of `a`–`b` inside `box`, in the segment's own units. */
function clippedLength(a: Vec2, b: Vec2, box: Rect): number {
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
}

/**
 * Whether hiding this pill would erase too much of a route to keep the
 * connector readable. Measured on the pill's box, the surface that hides the
 * stroke; the gate refuses a connector left less than half painted, so a pill
 * that would take a third of one keeps its stroke instead.
 */
function hidesTooMuchOf(routes: readonly PaintedRoute[]): (label: SceneLabelModel) => boolean {
  return (label: SceneLabelModel): boolean => {
    for (const { painted, total } of routes) {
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
}

/**
 * The hole one pill punches in the connector layer: its box carried outward by
 * the clearance it asks of the ink it hides. A stroke cut flush with the pill's
 * edge would still touch the label margin the same gate measures.
 */
function pillCutout(box: Rect, pad: number): Rect {
  return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
}

/**
 * The cutouts the painted pills punch out of the connector layer. One rule
 * serves every caller: a pill that would leave too little of a stroke visible
 * keeps its stroke, every other pill hides the ink under it. The mask, the
 * seat search and the publication audit share this list, so a seat is never
 * judged against ink the gate cannot see (or the reverse).
 *
 * A pill is an opaque surface, so the hole it leaves in a stroke is painted
 * fact, not a narrow-card concession. In a narrow-card scene every pill sits on
 * its own route by design; in a wide scene a pill only hides ink it could not
 * clear (see `foreignInkSeat`), so this list stays empty unless the mode asks
 * for it.
 */
function labelCutoutsOf(
  labels: readonly SceneLabelModel[],
  routes: readonly PaintedRoute[],
  pad: number,
  enabled: boolean,
): Rect[] {
  if (!enabled) return [];
  const hidesTooMuch = hidesTooMuchOf(routes);
  return labels
    .filter(label => label.leader === undefined && !hidesTooMuch(label))
    .map(label => pillCutout(label.box, pad));
}

/** Whether two cutout lists punch the same holes, in the same order. */
function sameCutouts(left: readonly Rect[], right: readonly Rect[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((box, index) => {
    const other = right[index]!;
    return box.x === other.x && box.y === other.y && box.width === other.width && box.height === other.height;
  });
}

/**
 * The measurer behind a pill's text ink at this zoom, memoized per line. The
 * seat search and the publication audit both widen a pill to the text it
 * paints, and they must measure it the same way (`browser.mjs` measures every
 * text range), so both build their footprint from this one function.
 */
const fallbackEdgeLineMeasure = cardLineMeasurer(defaultCardMeasure);

function measureUnwrappedEdgeLineWidth(
  measure: SceneResolveInput["measureLines"],
  line: string,
): number {
  const request = {
    text: line,
    role: "edge-label" as const,
    availableWidth: Number.MAX_SAFE_INTEGER,
    allocatedLines: 1,
    folded: false,
  };
  const width = measure(request).width;
  // CardLineMeasure without lineWidths reports the allocation as its width.
  return width >= request.availableWidth || !Number.isFinite(width)
    ? fallbackEdgeLineMeasure(request).width
    : width;
}

function pillLineMeasurer(
  measureLines: SceneResolveInput["measureLines"],
  edgeLabelSize: number | undefined,
  labelScale: number,
): (line: string) => number {
  const measure = scaleEdgeLabelMeasurer(measureLines, edgeLabelSize, DEFAULT_EDGE_LABEL_SIZE);
  const cache = new Map<string, number>();
  return (line) => {
    const cached = cache.get(line);
    if (cached !== undefined) return cached;
    const width = measureUnwrappedEdgeLineWidth(measure, line) * labelScale;
    cache.set(line, width);
    return width;
  };
}

/** Whether one connector's exposed ink comes closer than its own `need` to `box`. */
function inkTouchesEntry(box: Rect, entry: ScenePaintedInk, own: ScenePaintedInk | undefined): boolean {
  const reach = own === undefined ? 0 : entry.need;
  return inkTouchesBox(box, entry.segments, entry.need, combTrackSkip(entry, own, box, reach));
}

/** Other connectors whose painted ink comes closer than its own need to `box`. */
function foreignInkOffenders(
  box: Rect,
  own: ScenePaintedInk | undefined,
  ink: readonly ScenePaintedInk[],
): SceneOccurrenceRef[] {
  const offenders: SceneOccurrenceRef[] = [];
  for (const entry of ink) {
    if (entry === own) continue;
    if (entry.maxX < box.x - entry.need || entry.minX > box.x + box.width + entry.need
      || entry.maxY < box.y - entry.need || entry.minY > box.y + box.height + entry.need) continue;
    if (inkTouchesEntry(box, entry, own)) offenders.push(entry.occurrence);
  }
  return offenders;
}

/** `foreignInkOffenders` for the seat search, which only asks whether any ink is there. */
function touchesForeignInk(box: Rect, own: ScenePaintedInk | undefined, ink: readonly ScenePaintedInk[]): boolean {
  for (const entry of ink) {
    if (entry === own) continue;
    if (entry.maxX < box.x - entry.need || entry.minX > box.x + box.width + entry.need
      || entry.maxY < box.y - entry.need || entry.minY > box.y + box.height + entry.need) continue;
    if (inkTouchesEntry(box, entry, own)) return true;
  }
  return false;
}

/** The Option A guard invariant: a pill stays inside the zone enclosing its route. */
function boxInsideZone(box: Rect, zone: Rect | undefined, margin: number): boolean {
  if (zone === undefined) return true;
  const centreX = box.x + box.width / 2;
  const centreY = box.y + box.height / 2;
  const insideX = box.width > zone.width
    ? centreX >= zone.x && centreX <= zone.x + zone.width
    : box.x >= zone.x - margin - 1e-6 && box.x + box.width <= zone.x + zone.width + margin + 1e-6;
  const insideY = box.height > zone.height
    ? centreY >= zone.y && centreY <= zone.y + zone.height
    : box.y >= zone.y - margin - 1e-6 && box.y + box.height <= zone.y + zone.height + margin + 1e-6;
  return insideX && insideY;
}

/** The zone both ends of a relation share, when the guard encloses the relation in one. */
function enclosingZone(
  occurrence: SceneOccurrenceRef,
  view: SceneLaidOut["view"],
  ancestors: Readonly<Record<string, readonly string[]>>,
  rects: ReadonlyMap<string, Rect>,
): Rect | undefined {
  const relation = view.relationOccurrences[occurrence];
  if (relation === undefined) return undefined;
  const endpoints = relation.endpoints.map(({ occurrence: port }) => view.portOccurrences[port]?.ownerOccurrence ?? port);
  const [source, target] = endpoints;
  const targetAncestors = new Set(ancestors[target ?? ""]);
  const enclosing = (ancestors[source ?? ""] ?? []).find((id) => targetAncestors.has(id));
  return enclosing === undefined ? undefined : rects.get(enclosing);
}

/** RD-26 r6: one footprint the ink search may give a pill (its lines, its box, and the ink it paints). */
interface ForeignInkVariant {
  readonly lines: readonly string[];
  readonly width: number;
  readonly height: number;
  /** Width of the ink the gate measures: the box, or the text spilling past its sides. */
  readonly inkWidth: number;
}

/**
 * RD-26 r6: the seat nearest the measured placement that keeps an on-route
 * pill off another connector's painted ink, searched along the straight runs
 * of the pill's own route (its centre stays on the exposed paint, both
 * directions, bounded per run and in total). Ranked acceptance: ink with cards
 * and zone, then ink with the zone — and nothing when no seat clears ink: the
 * caller keeps its measured seat and reports the conflict.
 *
 * Two invariants bound the search. A seat never paints the pill over a card,
 * and a seat never leaves the zone the measured seat sits in: containment is
 * the owner's guard, not a preference, so it is filtered while enumerating
 * rather than relaxed when the search fails. A pill that truly has no legal
 * seat keeps its measured seat and is reported.
 */
function foreignInkSeat(input: {
  readonly own: ScenePaintedInk | undefined;
  readonly ink: readonly ScenePaintedInk[];
  readonly route: readonly Vec2[];
  /** The exposed ink of the pill's own connector: a seat centre stays on a straight piece of it. */
  readonly exposed: readonly InkSegment[];
  readonly centre: Vec2;
  readonly cornerRadius: number;
  readonly cards: readonly Rect[];
  readonly cardNeed: number;
  readonly zone: Rect | undefined;
  readonly margin: number;
  readonly variants: readonly ForeignInkVariant[];
  /** Caps the seats the search retains and evaluates. */
  readonly maxSeats: number;
}): { readonly lines: readonly string[]; readonly box: Rect } | undefined {
  const { ink, own, zone, margin, variants } = input;
  const foreignInk = ink.filter((entry) => entry !== own);
  const budget: SeatSearchBudget = { remaining: SEAT_GENERATION_BUDGET };
  type Seat = { readonly lines: readonly string[]; readonly box: Rect; readonly inkWidth: number };
  let zoneSeat: Seat | undefined;
  for (const variant of variants) {
    // The budget is one pill's, not one footprint's: a spent budget ends the
    // footprint and run enumeration too, instead of walking every run of every
    // shape to find nothing.
    if (budget.remaining <= 0) break;
    // One bounded buffer per footprint: the nearest seats of *this* shape, so a
    // candidate of the measured shape cannot crowd out every re-wrapped one.
    const retained: { value: Seat; distance: number }[] = [];
    const boxAt = (seatCentre: Vec2): Rect => ({
      x: seatCentre.x - variant.width / 2, y: seatCentre.y - variant.height / 2,
      width: variant.width, height: variant.height,
    });
    for (let index = 1; index < input.route.length; index += 1) {
      if (budget.remaining <= 0) break;
      const a = input.route[index - 1]!;
      const b = input.route[index]!;
      const horizontal = a.y === b.y && a.x !== b.x;
      const vertical = a.x === b.x && a.y !== b.y;
      if (!horizontal && !vertical) continue;
      // The exposed pieces cut the corner pockets and the arrowhead pullback
      // cuts the arrival end, so every seat centre is measured against the
      // paint the gate sees rather than assumed on it.
      const centres = runSeatCentres({
        run: [a, b],
        centre: horizontal ? input.centre.x : input.centre.y,
        cornerRadius: input.cornerRadius,
        exposed: input.exposed,
        along: horizontal ? variant.inkWidth : variant.height,
        across: horizontal ? variant.height : variant.inkWidth,
        cardNeed: input.cardNeed,
        cards: input.cards,
        ink: foreignInk,
        limit: SEAT_CENTRES_PER_RUN,
        budget,
        // A seat the guard or the card invariant rejects must not take one of
        // the retained slots: the nearest legal seat has to survive the cap.
        admissible: (seatCentre) => {
          const box = boxAt(seatCentre);
          if (input.cards.some((card) => rectAxisGap(box, card) < -1e-6)) return false;
          return boxInsideZone(box, zone, margin);
        },
      });
      for (const seatCentre of centres) {
        const box = boxAt(seatCentre);
        const distance = Math.hypot(seatCentre.x - input.centre.x, seatCentre.y - input.centre.y);
        retainNearest(retained, { lines: variant.lines, box, inkWidth: variant.inkWidth }, distance, input.maxSeats);
      }
    }
    const seenBoxes = new Set<string>();
    for (const { value } of retained) {
      const { box } = value;
      const key = `${Math.round(box.x * 2)},${Math.round(box.y * 2)},${Math.round(box.width * 2)},${Math.round(box.height * 2)}`;
      if (seenBoxes.has(key)) continue;
      seenBoxes.add(key);
      if (touchesForeignInk(pillInkFootprint(box, value.inkWidth), own, ink)) continue;
      // Ink outranks the 6 CSS px cushion where the measured seat broke it; the
      // zone and the card invariant were already enforced on the way in.
      const tier = inkSeatTier({
        cardsClear: input.cards.every((card) => rectAxisGap(box, card) >= input.cardNeed - 1e-6),
        cardOverlap: input.cards.some((card) => rectAxisGap(box, card) < -1e-6),
        zoneClear: boxInsideZone(box, zone, margin),
      });
      if (tier === undefined) continue;
      if (tier === "clear") return { lines: value.lines, box };
      zoneSeat ??= value;
    }
  }
  return zoneSeat === undefined ? undefined : { lines: zoneSeat.lines, box: zoneSeat.box };
}

/**
 * Re-resolve one laid-out result at an explicit paint zoom so r7 arrowheads,
 * label clearances and cutouts are world-sized for the zoom they are painted
 * at (not the 0.45 reference). Used by the static target's paint-zoom pass.
 */
function prepareZoomBase(
  result: SceneLaidOut,
  rawInput: SceneResolveInput,
) {
  const archimateMetrics = withArchimateMetrics(rawInput.document, rawInput.metrics);
  const input: SceneResolveInput = archimateMetrics === undefined ? rawInput : { ...rawInput, metrics: archimateMetrics };
  const view = result.view;
  const resolved = resolveScenePresentation(input.document, input.presentation, input.iconBindings, input.strictIcons, view, input.resolveGlyph,
    input.depthParityStart === undefined ? {} : { depthParityStart: input.depthParityStart });
  const frame = buildScene({ document: input.document, views: { [view.viewId]: view } }, view.viewId, { includeRevision: false });
  const bundledMembers = new Set(Object.values(result.edgeBundles ?? {}).flatMap(bundle => bundle.members.slice(1)));
  const items = frame.items.filter(item => item.kind !== "edge" || !bundledMembers.has(item.occurrence));
  const visibleEdges = new Set(items.filter(item => item.kind === "edge").map(item => item.occurrence as string));
  const collapsed = new Set<string>(collapsedOccurrencesOf(view));
  const rawNodes = sceneNodes(frame);
  const erdDoc = input.document.profileRefs.length === 1 && input.document.profileRefs[0] === "erd@1";
  const r7Connectors = !erdDoc && (result.routeSpacing !== undefined || isR7ConnectorPresentation(input.presentation, input.view ?? view, input.document));
  // The label box contract follows the scenes that asked for r7, not the blanket
  // architecture route: a full-card scene keeps its measured label boxes.
  const r7LabelContract = r7Connectors && isR7LabelContract(input.presentation, input.view ?? view, input.document);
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
  const footerWidths = new Map<string, number>(
    (result.measurements?.slots ?? []).filter((slot) => slot.role === "footer").map((slot) => [slot.occurrence as string, slot.layout.width] as const),
  );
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
  return {
    input,
    view,
    resolved,
    frame,
    items,
    visibleEdges,
    erdDoc,
    r7Connectors,
    r7LabelContract,
    isProcessDoc,
    isStateDoc,
    isFlowDoc,
    nodes,
    measuredLabels,
    headerHeights,
    footerWidths,
    legendParentByKeyEntity,
    processCategorySwatches,
    flows,
    flowTargets,
    flowAncestors,
    flowRepresentatives,
    flowEnds,
    combSuppressedArrowheads,
    combCarrierLabels,
    combCarriers,
  };
}

type PreparedZoomBase = ReturnType<typeof prepareZoomBase>;

export function resolveSceneAtZoom(
  result: SceneLaidOut,
  rawInput: SceneResolveInput,
  paintZoom?: number,
): SceneModel {
  return resolveSceneAtZoomWithBase(prepareZoomBase(result, rawInput), result, paintZoom);
}

function resolveSceneAtZoomWithBase(
  base: PreparedZoomBase,
  result: SceneLaidOut,
  paintZoom?: number,
): SceneModel {
  const {
    input, view, resolved, frame, items, visibleEdges, erdDoc, r7Connectors, r7LabelContract,
    isProcessDoc, isStateDoc, isFlowDoc, nodes, measuredLabels, headerHeights, footerWidths,
    legendParentByKeyEntity, processCategorySwatches,
    flows, flowTargets, flowAncestors, flowRepresentatives, flowEnds,
    combSuppressedArrowheads, combCarrierLabels, combCarriers,
  } = base;
  const blockers: Rect[] = [];
  const connectorCutouts: Rect[] = [];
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
  // reference on the flow documents only. On every other r7 scene the label
  // is 18 world units at every display scale (lot R2, A-04) above a 7 px
  // floor (owner report of 09/12: between the old 8 px floor, too large,
  // and no floor, too small at phone fit). ERD role labels hold 12 px
  // (owner report of 02/12). An ERD plan sizes its pills itself (12 world
  // units, 8 CSS px floor at the plan scale).
  /** Minimum CSS px between a link pill outer edge and a card (PR #440 r5). */
  const PILL_CARD_CLEARANCE_CSS_PX = 6;
  const labelFloor = r7Connectors
    ? (isFlowDoc ? MIN_EDGE_LABEL_CSS_PX : r7LabelContract ? MIN_R7_EDGE_LABEL_CSS_PX : undefined)
    : erd && result.erdLabels === undefined ? MIN_ERD_EDGE_LABEL_CSS_PX : undefined;
  const overviewEdgeLabelSize = labelFloor !== undefined && paintZoom !== undefined && baseLabelSize * paintZoom < labelFloor * edgeLabelFloorSlip
    ? Math.ceil(labelFloor * edgeLabelFloorSlip / paintZoom * 64) / 64
    : undefined;
  const labelScale = overviewEdgeLabelSize === undefined ? 1 : overviewEdgeLabelSize / baseLabelSize;
  // Head clearance is computed at the paint zoom: r7 shafts and heads are
  // world-unit geometry (fixed rapport 3.5/2, emphasis 5/2), so the world
  // clearance holding the CSS-px stroke and the spec head shrinks as the
  // paint zoom grows. Without an explicit paint zoom, keep the 0.45
  // reference the v1 and flow paths were validated against (REQ-R7-28).
  const clearanceZoom = paintZoom ?? LABEL_CLEARANCE_REFERENCE_SCALE;
  // A seat is a layout decision, so it must not move with the paint zoom: a
  // scene that only takes the blanket architecture route keeps the placement
  // clearances it had before lot R2 (the reference scale, i.e. no re-resolve),
  // while its heads and cutouts still paint at the world spec of the zoom.
  const placementZoom = r7LabelContract ? clearanceZoom : LABEL_CLEARANCE_REFERENCE_SCALE;
  // World-unit connector paint occupies more world units at a smaller zoom.
  const relationPresentation = input.presentation.relations;
  const baseLinkStrokeWidth = r7Connectors
    ? (input.metrics?.linkStrokeWidth ?? (isFlowDoc ? 2.5 : DEFAULT_LINK_STROKE_WIDTH))
    : 1.5;
  const paintClearance = margin + baseLinkStrokeWidth / (2 * clearanceZoom);
  const placementClearance = margin + baseLinkStrokeWidth / (2 * placementZoom);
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
    const ruleClearance = (zoneGeo.ruleHeight / 2 + 1) / placementZoom;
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

  const edges: SceneEdgeModel[] = [];
  const entries: { id: string; route: readonly Vec2[]; size: { width: number; height: number } }[] = [];
  const labelLines = new Map<string, readonly string[]>();
  const placeLinkLabels = r7LabelContract && !isFlowDoc;
  const edgeLabelTreatment = input.edgeLabelTreatment ?? DEFAULT_EDGE_LABEL_TREATMENT;
  const wrappedLabelSizes = new Map<string, { readonly width: number; readonly height: number }>();
  const constrainedLabelIds = new Set<string>();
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
    const layout = measuredLabels.get(id) ?? edgeLabelMeasure({
      text: label,
      role: "edge-label",
      availableWidth: EDGE_LABEL_ALLOCATION,
      allocatedLines: DEFAULT_ALLOCATED_LINES["edge-label"],
      folded: false,
    });
    const planned = semantic?.profile === 'erd@1' ? result.erdLabels?.[id] : undefined;
    let lines = planned ?? (semantic?.profile === 'erd@1' ? wrapErdText(label, ERD_GEOMETRY.labelWidth, input.measureLines) : layout.lines);
    let labelSize = semantic?.profile === 'erd@1' ? { width: ERD_GEOMETRY.labelWidth, height: lines.length * ERD_GEOMETRY.lineHeight } : { width: layout.width, height: layout.height };
    // Constrained multi-word label (owner report of 09/12): when the free
    // run of the route — its longest straight segment less the clearances
    // the pill keeps on both sides — cannot hold the one-line label, the
    // selected treatment applies. Widths are compared at the effective
    // (floor-scaled) size the pill paints at, on the layout route, before
    // any placement reroute. `wrapped` breaks the text at word boundaries
    // onto at most three lines; the wrapped size is stored at the base
    // size placements expect.
    if (placeLinkLabels && semantic?.profile !== 'erd@1' && label.split(/\s+/).filter(Boolean).length >= 2) {
      const pillPadEff = margin / 2 * (overviewEdgeLabelSize ?? baseLabelSize) / DEFAULT_EDGE_LABEL_SIZE;
      const freeWidth = longestRouteSegment(points).length - 2 * margin - 2 * pillPadEff;
      const constrained = freeWidth > 0 && layout.width * labelScale > freeWidth;
      if (constrained) constrainedLabelIds.add(id);
      if (constrained && edgeLabelTreatment === "wrapped") {
        const measureWidthEff = (line: string): number =>
          measureUnwrappedEdgeLineWidth(edgeLabelMeasure, line) * labelScale;
        const wrapped = wrapEdgeLabelWords(label, measureWidthEff, freeWidth, 3);
        if (wrapped.length > 1) {
          lines = wrapped;
          const lineHeightBase = layout.height / Math.max(1, layout.lines.length);
          labelSize = {
            width: Math.max(...wrapped.map((line) => measureWidthEff(line))) / labelScale,
            height: wrapped.length * lineHeightBase,
          };
          wrappedLabelSizes.set(id, labelSize);
        }
      }
    }
    labelLines.set(id, lines);
    entries.push({ id, route: points, size: labelSize });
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
    const scaledBox = labelScale === 1 ? box : {
      x: box.x - box.width * (labelScale - 1) / 2,
      y: box.y - box.height * (labelScale - 1) / 2,
      width: box.width * labelScale,
      height: box.height * labelScale,
    };
    const bundle = result.edgeBundles?.[id];
    const chip = bundle?.relations === undefined ? undefined
      : bundle.chip ?? measureBundleLabel(bundle.relations, edgeLabelMeasure, input.metrics?.bundleLabelMaxWidth);
    // A wrapped label keeps the placement centre (on the route) and takes
    // the wrapped size, scaled like every other label box. An ERD planned pill
    // keeps the box its plan routed at and paints as a pill.
    const wrappedSize = wrappedLabelSizes.get(id);
    const sizedBox = wrappedSize === undefined ? scaledBox : {
      x: scaledBox.x + (scaledBox.width - wrappedSize.width * labelScale) / 2,
      y: scaledBox.y + (scaledBox.height - wrappedSize.height * labelScale) / 2,
      width: wrappedSize.width * labelScale,
      height: wrappedSize.height * labelScale,
    };
    labels.push({ occurrence: id as SceneOccurrenceRef, lines: labelLines.get(id) ?? [], box: sizedBox, ...(erd ? { erd: true } : {}), ...(erd && result.erdLabels !== undefined ? { erdPill: true as const } : {}), ...("leader" in placement ? { leader: placement.leader as readonly Vec2[] } : {}),
      ...(result.edgeBundles?.[id] === undefined ? {} : { title: result.edgeBundles[id]!.title }),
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
    badges.push({ id: target.occurrence, occurrence: target.occurrence, kind: bundle === undefined ? "step" : "count", text, box, target: target.kind === "bundle" ? { kind: "bundle", id: target.id } : { kind: "edge", occurrence: target.occurrence } });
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
      const neighborSpacing = computeNeighborArrivalSpacing(item.arrival, arrivalList);
      // Lot R2: on every r7 scene that is not a flow document, the head spec
      // numbers are world units — the head keeps its proportion to the line at
      // every display scale instead of holding a CSS px size.
      const headInput = { cssSpec, cornerRadius, clearanceZoom, neighborSpacing, ...(isFlowDoc ? {} : { unit: "world" as const }) };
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
  const effectiveLegendAnchor = input.legend ?? (isProcessDoc || isStateDoc ? "none" : r7Connectors ? "auto" : "right");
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
  // A pill of a scene that only takes the blanket architecture route keeps the
  // measured label box: no floor rescale, no padding (the box the DC-2a probe
  // records). A scene that asked for r7 pays both.
  const pillPadding = r7LabelContract ? margin / 2 * (overviewEdgeLabelSize ?? baseLabelSize) / DEFAULT_EDGE_LABEL_SIZE : 0;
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
        // A constrained label under options B/C keeps its layout route:
        // making room by rerouting it would dissolve the case the
        // treatment exists for.
        ...(edge.r7 && !(edgeLabelTreatment !== "wrapped" && constrainedLabelIds.has(String(edge.occurrence))) ? {} : { fixed: true as const }),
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
      ...(bounds === undefined || result.composition?.nominalAspect === undefined ? {} : { nominalFrame: bounds }),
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
    ? Math.max(0, connectorStrokeWidth(edge, strokeMetrics) - baseLinkStrokeWidth) / (2 * placementZoom)
    : 0;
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
    ? attachPortraitLabels(labels, edges.map(edge => ({
      occurrence: edge.occurrence,
      points: edge.points,
      paintPoints: edge.r7
        ? parseConnectorPath(connectorPath(edge.points, cornerRadius, edge.head?.pullbackWorld))
        : edge.points,
      extraMargin: routeExtraMargin(edge),
    })), allBlockers, placementClearance, cornerRadius, bounds)
    : r7Connectors
    ? clearSceneLabels(labels, edges.map(edge => edge.points),
      allBlockers,
      placementClearance, cornerRadius,
      edges.map(routeExtraMargin),
      clearLimit)
    : clearSceneLabels(labels, edges.map(edge => edge.points),
      allBlockers,
      placementClearance,
      0,
      undefined,
      clearLimit));
  // Options B and C for a constrained multi-word label (owner report of
  // 09/12): the pill keeps its one line. `leader` moves it beside the
  // route's longest segment behind a short leader, on the first side that
  // clears every shape and pill by `margin`; `longer-segment` centres it on
  // that segment. A label no side can seat keeps its on-route placement.
  if (placeLinkLabels && edgeLabelTreatment !== "wrapped") {
    const pointsByOccurrence = new Map(edges.map((edge) => [String(edge.occurrence), edge.points] as const));
    clearedLabels = clearedLabels.map((label, index) => {
      const points = pointsByOccurrence.get(String(label.occurrence));
      if (points === undefined || !constrainedLabelIds.has(String(label.occurrence))) return label;
      const segment = longestRouteSegment(points);
      if (segment.index < 0) return label;
      const a = points[segment.index]!;
      const b = points[segment.index + 1]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (edgeLabelTreatment === "longer-segment") {
        return { ...label, box: { x: mid.x - label.box.width / 2, y: mid.y - label.box.height / 2, width: label.box.width, height: label.box.height } };
      }
      const others = clearedLabels.filter((_, otherIndex) => otherIndex !== index).map((other) => other.box);
      const seat = leaderLabelSeat(label.box, points, labelBlockers, others, margin);
      if (seat === undefined) return label;
      const { onRoute: _onRoute, ...rest } = label;
      return { ...rest, box: seat.box, leader: seat.leader };
    });
  }
  // Option A guard (owner r3): a wrapped on-route pill never crosses its
  // enclosing zone border. When the centred box would, its centre slides
  // along the route segment it sits on until the box is inside the zone
  // (inset by the label margin); a pill wider than the zone interior on
  // that axis centres on the zone instead — the layout light-spacing
  // diagnostic already names such a link.
  if (placeLinkLabels) {
    const zoneByOccurrence = new Map<string, Rect>();
    for (const edge of edges) {
      const endpoints = view.relationOccurrences[edge.occurrence]!.endpoints.map(({ occurrence }) =>
        view.portOccurrences[occurrence]?.ownerOccurrence ?? occurrence);
      const [source, target] = endpoints;
      const targetAncestors = new Set(flowAncestors[target ?? ""]);
      const enclosingZone = (flowAncestors[source ?? ""] ?? []).find((id) => targetAncestors.has(id));
      const zone = nodes.find((node) => node.occurrence === enclosingZone);
      if (zone !== undefined) zoneByOccurrence.set(String(edge.occurrence), zone.rect);
    }
    const pointsByOccurrence = new Map(edges.map((edge) => [String(edge.occurrence), edge.points] as const));
    clearedLabels = clearedLabels.map((label) => {
      if (label.onRoute !== true) return label;
      const zone = zoneByOccurrence.get(String(label.occurrence));
      const points = pointsByOccurrence.get(String(label.occurrence));
      if (zone === undefined || points === undefined) return label;
      const centreX = label.box.x + label.box.width / 2;
      const centreY = label.box.y + label.box.height / 2;
      let horizontal: boolean | undefined;
      let segLo = 0;
      let segHi = 0;
      for (let index = 1; index < points.length; index += 1) {
        const a = points[index - 1]!;
        const b = points[index]!;
        if (a.y === b.y && Math.abs(centreY - a.y) <= 1 && centreX >= Math.min(a.x, b.x) - 1 && centreX <= Math.max(a.x, b.x) + 1) { horizontal = true; segLo = Math.min(a.x, b.x); segHi = Math.max(a.x, b.x); break; }
        if (a.x === b.x && Math.abs(centreX - a.x) <= 1 && centreY >= Math.min(a.y, b.y) - 1 && centreY <= Math.max(a.y, b.y) + 1) { horizontal = false; segLo = Math.min(a.y, b.y); segHi = Math.max(a.y, b.y); break; }
      }
      if (horizontal === undefined) return label;
      const { x, y, width, height } = label.box;
      // RD-26 O-2 §10.2: the slide must keep the centre on its segment; when
      // the zone interior cannot be reached from this segment, on-route wins.
      // The painted path cuts corners by the corner radius, so keep the
      // centre off the corner pockets at both segment ends.
      const insetLo = segHi - segLo > 2 * cornerRadius ? segLo + cornerRadius : segLo;
      const insetHi = segHi - segLo > 2 * cornerRadius ? segHi - cornerRadius : segHi;
      const clampToSegment = (centre: number): number => Math.min(Math.max(centre, insetLo), insetHi);
      const shifted = horizontal
        ? { x: clampToSegment(width / 2 + (width > zone.width - 2 * margin ? zone.x + (zone.width - width) / 2 : Math.min(Math.max(x, zone.x + margin), zone.x + zone.width - margin - width))) - width / 2, y }
        : { x, y: clampToSegment(height / 2 + (height > zone.height - 2 * margin ? zone.y + (zone.height - height) / 2 : Math.min(Math.max(y, zone.y + margin), zone.y + zone.height - margin - height))) - height / 2 };
      return shifted.x === x && shifted.y === y ? label : { ...label, box: { ...shifted, width, height } };
    });
  }
  // PR #440 r5: the pill outer edge keeps at least PILL_CARD_CLEARANCE_CSS_PX
  // from every card (its border is the link stroke width). In order: wrap the
  // label onto more lines, reduce the horizontal padding, and as a last resort
  // drop the pill border. The pill stays centred on its route.
  if (placeLinkLabels && edgeLabelTreatment === "wrapped") {
    const need = PILL_CARD_CLEARANCE_CSS_PX / Math.min(clearanceZoom, result.fit.zoom);
    const cardRects = nodes.filter((node) => node.kind === "card").map((node) => node.rect);
    // Sharp route segments with bounding boxes, shared by every label's
    // clearance checks below (bbox separation rejects most pairs cheaply).
    const routeSegments = edges.map((edge) => ({
      occurrence: edge.occurrence,
      needRoute: margin + connectorStrokeWidth(edge, strokeMetrics) / 2,
      segments: edge.points.slice(1).map((point, index) => {
        const from = edge.points[index]!;
        return {
          a: from, b: point,
          minx: Math.min(from.x, point.x), maxx: Math.max(from.x, point.x),
          miny: Math.min(from.y, point.y), maxy: Math.max(from.y, point.y),
        };
      }),
    }));
    // Uniform grid over segment bounding boxes (expanded by the largest
    // clearance need) so a candidate box only tests nearby segments.
    const SEG_CELL = 512;
    const maxRouteNeed = Math.max(0, ...routeSegments.map((route) => route.needRoute)) + 1;
    const segGrid = new Map<number, number[]>();
    const segKey = (cx: number, cy: number): number => (cx + 20000) * 40001 + (cy + 20000);
    const flatSegments: { readonly route: number; readonly seg: (typeof routeSegments)[number]["segments"][number] }[] = [];
    let gridMinX = Number.POSITIVE_INFINITY, gridMaxX = Number.NEGATIVE_INFINITY;
    let gridMinY = Number.POSITIVE_INFINITY, gridMaxY = Number.NEGATIVE_INFINITY;
    routeSegments.forEach((route, routeIndex) => {
      for (const seg of route.segments) {
        const flatIndex = flatSegments.length;
        flatSegments.push({ route: routeIndex, seg });
        const x0 = Math.floor((seg.minx - maxRouteNeed) / SEG_CELL);
        const x1 = Math.floor((seg.maxx + maxRouteNeed) / SEG_CELL);
        const y0 = Math.floor((seg.miny - maxRouteNeed) / SEG_CELL);
        const y1 = Math.floor((seg.maxy + maxRouteNeed) / SEG_CELL);
        if (x0 < gridMinX) gridMinX = x0;
        if (x1 > gridMaxX) gridMaxX = x1;
        if (y0 < gridMinY) gridMinY = y0;
        if (y1 > gridMaxY) gridMaxY = y1;
        for (let cx = x0; cx <= x1; cx += 1) {
          for (let cy = y0; cy <= y1; cy += 1) {
            const key = segKey(cx, cy);
            const cell = segGrid.get(key);
            if (cell === undefined) segGrid.set(key, [flatIndex]);
            else cell.push(flatIndex);
          }
        }
      }
    });
    const segSeen = new Int32Array(flatSegments.length);
    let segQueryId = 0;
    const nearbySegments = (box: Rect, needRoute: number): readonly number[] => {
      if (flatSegments.length === 0) return [];
      const x0 = Math.max(gridMinX, Math.floor((box.x - needRoute) / SEG_CELL));
      const x1 = Math.min(gridMaxX, Math.floor((box.x + box.width + needRoute) / SEG_CELL));
      const y0 = Math.max(gridMinY, Math.floor((box.y - needRoute) / SEG_CELL));
      const y1 = Math.min(gridMaxY, Math.floor((box.y + box.height + needRoute) / SEG_CELL));
      if (x0 > x1 || y0 > y1) return [];
      segQueryId += 1;
      if (segQueryId === 2_147_483_000) { segSeen.fill(0); segQueryId = 1; }
      const found: number[] = [];
      for (let cx = x0; cx <= x1; cx += 1) {
        for (let cy = y0; cy <= y1; cy += 1) {
          for (const idx of segGrid.get(segKey(cx, cy)) ?? []) {
            if (segSeen[idx] !== segQueryId) { segSeen[idx] = segQueryId; found.push(idx); }
          }
        }
      }
      return found;
    };
    const edgePointsByOccurrence = new Map(edges.map((edge) => [edge.occurrence, edge.points] as const));
    const rectByOccurrence = new Map<string, Rect>(nodes.map((node) => [node.occurrence, node.rect] as const));
    const minAxisGap = (box: Rect): number => {
      let best = Number.POSITIVE_INFINITY;
      for (const rect of cardRects) { const gap = rectAxisGap(box, rect); if (gap < best) best = gap; }
      return best;
    };
    const clearsCards = (box: Rect, threshold: number): boolean => {
      for (const rect of cardRects) { if (rectAxisGap(box, rect) < threshold) return false; }
      return true;
    };
    const measureCache = new Map<string, number>();
    const measureWidthEff = (line: string): number => {
      const cached = measureCache.get(line);
      if (cached !== undefined) return cached;
      const width = measureUnwrappedEdgeLineWidth(edgeLabelMeasure, line) * labelScale;
      measureCache.set(line, width);
      return width;
    };
    clearedLabels = clearedLabels.map((label) => {
      if (label.onRoute !== true || label.bundle !== undefined || label.erd === true) return label;
      const nearest = minAxisGap(label.box);
      const cardTrigger = nearest < need;
      // Route clearance is measured against the sharp route segments (the
      // painted corner arcs cut the corner pockets short and would
      // overstate clearance near bends).
      const segRectDist = inkSegmentDistance;
      const clearsRoutesBuffered = (candidate: SceneLabelModel): boolean => {
        for (const idx of nearbySegments(candidate.box, maxRouteNeed)) {
          const { route: routeIndex, seg } = flatSegments[idx]!;
          const route = routeSegments[routeIndex]!;
          if (route.occurrence === label.occurrence) continue;
          const needRoute = route.needRoute + 1;
          if (seg.maxx < candidate.box.x - needRoute || seg.minx > candidate.box.x + candidate.box.width + needRoute
            || seg.maxy < candidate.box.y - needRoute || seg.miny > candidate.box.y + candidate.box.height + needRoute) continue;
          if (segRectDist(candidate.box, seg.a, seg.b) < needRoute) return false;
        }
        return true;
      };
      // RD-26 O-2 §10.2: the pill step also repairs borderline route
      // clearance (within 1 world unit of the strict need), not only card
      // clearance. A label already clear of both keeps its placement.
      if (!cardTrigger && clearsRoutesBuffered(label)) return label;
      const deficit = Math.max(0, need - nearest);
      const text = label.lines.join(" ");
      const pad = pillPadding;
      const textWidth = Math.max(...label.lines.map((line) => measureWidthEff(line)));
      const lineHeight = label.box.height / Math.max(1, label.lines.length);
      const centreX = label.box.x + label.box.width / 2;
      const centreY = label.box.y + label.box.height / 2;
      const rebuilt = (lines: readonly string[], width: number): SceneLabelModel => {
        const height = lines.length * lineHeight;
        return { ...label, lines, box: { x: centreX - width / 2, y: centreY - height / 2, width, height } };
      };
      const clears = (candidate: SceneLabelModel): boolean => clearsCards(candidate.box, need - 1e-6);
      // RD-26 O-2 §10.2: wrapping grows the box perpendicular to the route;
      // a candidate must also keep clearance from unrelated routes, or the
      // card fix trades one violation for another. These runs are orthogonal,
      // so the shared exact predicate agrees with a bounding-box test.
      const clearsRoutes = (candidate: SceneLabelModel): boolean => {
        for (const idx of nearbySegments(candidate.box, maxRouteNeed)) {
          const { route: routeIndex, seg } = flatSegments[idx]!;
          const route = routeSegments[routeIndex]!;
          if (route.occurrence === label.occurrence) continue;
          if (seg.maxx < candidate.box.x - route.needRoute || seg.minx > candidate.box.x + candidate.box.width + route.needRoute
            || seg.maxy < candidate.box.y - route.needRoute || seg.miny > candidate.box.y + candidate.box.height + route.needRoute) continue;
          if (segRectDist(candidate.box, seg.a, seg.b) < route.needRoute) return false;
        }
        return true;
      };
      const clearsBoth = (candidate: SceneLabelModel): boolean => clears(candidate) && clearsRoutes(candidate);
      // 1. Wrap: a narrower measure, at most three lines then two; then
      // 2. reduce the horizontal padding down to the text.
      const wrapped = wrapEdgeLabelWords(text, measureWidthEff, Math.max(0, textWidth - 2 * deficit), 3);
      const lines = wrapped.length <= 3 && wrapped.join("\n") !== label.lines.join("\n") ? wrapped : label.lines;
      const linesWidth = Math.max(...lines.map((line) => measureWidthEff(line)));
      const wrapped2 = wrapEdgeLabelWords(text, measureWidthEff, Math.max(0, textWidth - 2 * deficit), 2);
      const tightWidth = lines === label.lines ? Math.max(linesWidth, label.box.width - 2 * deficit) : linesWidth;
      // Slide candidates must also stay inside the enclosing zone (the
      // Option A guard invariant) and keep a buffered card gap, so a slide
      // never trades a route defect for a zone or card defect.
      const slideZone = enclosingZone(label.occurrence, view, flowAncestors, rectByOccurrence);
      const zoneContains = (box: Rect): boolean => boxInsideZone(box, slideZone, margin);
      // When the measured placement already sits outside the zone (the
      // guard could not contain it on its segment), slides are not
      // zone-constrained either.
      const zoneConstrained = slideZone !== undefined && zoneContains(label.box);
      const slideCardNeed = need + 1 / Math.max(0.05, Math.min(clearanceZoom, result.fit.zoom));
      // RD-26 O-2 §10.2: slide search across every straight run of the own
      // route (painted portion only). Variants in order: current box,
      // two-line wrap, three-line wrap, tight box; within a variant the
      // centre nearest the measured placement wins. A candidate must clear
      // cards (when card clearance triggered) and unrelated routes with the
      // buffered need, so borderline placements are not traded sideways.
      const ownPoints = edgePointsByOccurrence.get(label.occurrence);
      if (ownPoints !== undefined) {
        const wrapAt = (width: number): { readonly lines: readonly string[]; readonly width: number } => {
          const wrappedLines = wrapEdgeLabelWords(text, measureWidthEff, width, 3);
          return { lines: wrappedLines, width: Math.max(...wrappedLines.map((line) => measureWidthEff(line))) + 2 * pad };
        };
        const slideVariants: readonly { readonly lines: readonly string[]; readonly width: number }[] = [
          { lines: label.lines, width: label.box.width },
          ...(label.lines.length > 1 ? [{ lines: [text], width: textWidth }] : []),
          ...(cardTrigger && wrapped2.length <= 2 && wrapped2.join("\n") !== label.lines.join("\n")
            ? [{ lines: wrapped2, width: Math.max(...wrapped2.map((line) => measureWidthEff(line))) + 2 * pad }] : []),
          ...(cardTrigger && lines !== label.lines ? [{ lines, width: linesWidth + 2 * pad }] : []),
          ...(cardTrigger ? [wrapAt(textWidth / 2), wrapAt(textWidth / 3)] : []),
          ...(cardTrigger ? [{ lines, width: tightWidth }] : []),
          // Last resort: the unwrapped line at the wrapped width. The text
          // may spill past the pill sides, but the box keeps decisive route
          // and card clearance where every contained footprint crosses a
          // neighbouring route.
          ...(cardTrigger ? [{ lines: [text], width: lines !== label.lines ? linesWidth + 2 * pad : label.box.width }] : []),
        ];
        type SlideCandidate = { readonly box: Rect; readonly distance: number };
        for (const variant of slideVariants) {
          const height = variant.lines.length * lineHeight;
          const candidates: SlideCandidate[] = [];
          for (let index = 1; index < ownPoints.length; index += 1) {
            const a = ownPoints[index - 1]!;
            const b = ownPoints[index]!;
            const segHorizontal = a.y === b.y && a.x !== b.x;
            const segVertical = a.x === b.x && a.y !== b.y;
            if (!segHorizontal && !segVertical) continue;
            const segLo = segHorizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
            const segHi = segHorizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
            if (segHi - segLo <= 2 * cornerRadius) continue;
            const lo = segLo + cornerRadius;
            const hi = segHi - cornerRadius;
            const segCoord = segHorizontal ? a.y : a.x;
            const alongOrig = segHorizontal ? centreX : centreY;
            const alongSize = segHorizontal ? variant.width : height;
            const rawCentres = [
              alongOrig, lo, hi, (lo + hi) / 2,
              ...Array.from({ length: 9 }, (_, i) => lo + (hi - lo) * i / 8),
            ];
            // Card-derived centres only add distinct clamped positions when
            // they land strictly inside (lo, hi); outside values clamp to
            // the already-sampled endpoints.
            for (const rect of cardRects) {
              const cardLo = segHorizontal ? rect.x : rect.y;
              const cardHi = cardLo + (segHorizontal ? rect.width : rect.height);
              const before = cardLo - need - alongSize / 2;
              const after = cardHi + need + alongSize / 2;
              if ((before > lo && before < hi) || (after > lo && after < hi)) rawCentres.push(before, after);
            }
            const seenCentres = new Set<number>();
            for (const raw of rawCentres) {
              const centre = Math.min(Math.max(raw, lo), hi);
              const centreKey = Math.round(centre * 1000);
              if (seenCentres.has(centreKey)) continue;
              seenCentres.add(centreKey);
              const box: Rect = segHorizontal
                ? { x: centre - variant.width / 2, y: segCoord - height / 2, width: variant.width, height }
                : { x: segCoord - variant.width / 2, y: centre - height / 2, width: variant.width, height };
              candidates.push({ box, distance: Math.hypot((segHorizontal ? centre : segCoord) - centreX, (segHorizontal ? segCoord : centre) - centreY) });
            }
          }
          candidates.sort((left, right) => left.distance - right.distance);
          // Bounded search: nearest centres first, duplicates skipped, so a
          // label in a dense scene cannot fan out into hundreds of checks.
          const seenBoxes = new Set<string>();
          let evaluated = 0;
          for (const { box } of candidates) {
            if (evaluated >= 64) break;
            const key = `${Math.round(box.x * 2)},${Math.round(box.y * 2)},${Math.round(box.width * 2)},${Math.round(box.height * 2)}`;
            if (seenBoxes.has(key)) continue;
            seenBoxes.add(key);
            evaluated += 1;
            const candidate: SceneLabelModel = { ...label, lines: variant.lines, box };
            const cardsOk = !cardTrigger || clearsCards(box, slideCardNeed - 1e-6);
            if ((!zoneConstrained || zoneContains(box)) && cardsOk && clearsRoutesBuffered(candidate)) return candidate;
          }
        }
      }
      if (!cardTrigger) return label;
      if (lines !== label.lines) {
        const padded = rebuilt(lines, linesWidth + 2 * pad);
        if (clearsBoth(padded)) return padded;
        if (wrapped2.length <= 2 && wrapped2.join("\n") !== lines.join("\n")) {
          const padded2 = rebuilt(wrapped2, Math.max(...wrapped2.map((line) => measureWidthEff(line))) + 2 * pad);
          if (clearsBoth(padded2)) return padded2;
        }
      }
      const tight = rebuilt(lines, tightWidth);
      if (clearsBoth(tight)) return tight;
      // No candidate clears both under the strict route check (which also
      // counts occluded and comb-shared segments): keep the previous
      // card-clearance order rather than regressing card clearance.
      if (lines !== label.lines) {
        const padded = rebuilt(lines, linesWidth + 2 * pad);
        if (clears(padded)) return padded;
      }
      if (clears(tight)) return tight;
      return { ...tight, bare: true };
    });
  }
  // RD-26 r6: the clearance gate measures a pill against the painted ink of
  // every other connector (label margin plus half that connector's stroke),
  // not only against cards. The card refit above trades card clearance for
  // route clearance, so a pill it re-wrapped or narrowed can end up on a
  // neighbour's ink. Such a pill slides along its own run until it clears;
  // a pill that already clears keeps its exact seat, so no other placement
  // moves. Ink outranks the card preference: a seat that clears ink but not
  // the 6 CSS px card gap is taken before a seat that clears cards on an
  // ink conflict, because only the former is gated.
  let labelInkConflicts: SceneLabelInkConflict[] | undefined;
  let labelInkRepairs: SceneLabelInkRepair[] | undefined;
  let labelInkMask: SceneLabelInkMask | undefined;
  const inkCandidate = placeLinkLabels
    && clearedLabels.some((label) => label.onRoute === true && label.bundle === undefined && label.erd !== true);
  // The cutouts the pills punch out of the connector layer are occlusion
  // geometry like any card, so the seat search has to measure against the set
  // the gate will see. Seat against the strokes, take the boxes the seats land
  // on, seat again against those: the list published below is the one the last
  // pass measured, so repair, audit and browser read one identical mask. The
  // routes are read in every mode: a pill hides its stroke behind an opaque
  // background whatever the card mode, so the "hides too much" rule has to
  // measure the same routes in a wide scene as in a narrow one.
  const sampledRoutes = edges.map(edge => parseConnectorPath(connectorPath(edge.points, cornerRadius, edge.head?.pullbackWorld)));
  const paintedRoutes: PaintedRoute[] = sampledRoutes.map(painted => ({
    painted,
    total: painted.slice(1).reduce((sum, point, index) =>
      sum + Math.hypot(point.x - painted[index]!.x, point.y - painted[index]!.y), 0),
  }));
  // The pill's cutout clears every stroke it cuts by the widest clearance the
  // gate asks for: the label margin plus half the heaviest painted stroke. A
  // stroke that ends exactly on the pill's edge fails that clearance by the
  // width of the pill it hides behind.
  const labelCutoutPad = CONNECTOR_CUTOUT_SLACK + edges.reduce(
    (widest, edge) => Math.max(widest, labelInkNeed(margin, connectorStrokeWidth(edge, strokeMetrics))),
    labelInkNeed(margin, baseLinkStrokeWidth),
  );
  if (!inkCandidate) {
    connectorCutouts.push(...labelCutoutsOf(clearedLabels, paintedRoutes, labelCutoutPad, result.fit.narrowCards === true));
  } else {
    const inkCardRects = nodes.filter((node) => node.kind === "card").map((node) => node.rect);
    const inkCardNeed = PILL_CARD_CLEARANCE_CSS_PX / Math.min(clearanceZoom, result.fit.zoom);
    const rectsByOccurrence = new Map<string, Rect>(nodes.map((node) => [node.occurrence, node.rect] as const));
    const routesByOccurrence = new Map(edges.map((edge) => [edge.occurrence, edge.points] as const));
    const compactedRoutes = sampledRoutes.map(compactPaintedPath);
    const baseInkSurfaces = inkSurfacesOf(nodes, badges, result.linkLegend?.rect);
    // The one text measurer behind both this repair and the publication audit.
    const measureLabelLine = pillLineMeasurer(input.measureLines, input.metrics?.edgeLabelSize, labelScale);
    // The pills that hide their stroke instead of moving: no in-zone seat clears
    // them, so the pill stays where the layout put it and the connector layer is
    // cut under it. Sticky across passes — a hole already punched is painted
    // fact, and re-seating after it would ask a search that has nothing to find.
    const hidingPills = new Set<string>();
    const hidesTooMuch = hidesTooMuchOf(paintedRoutes);
    const repairLabels = (labels: readonly SceneLabelModel[], cutouts: readonly Rect[]) => {
      // What the gate counts as painted: the centreline clipped out of every
      // surface painted above the connector layer, with the gate's own rounded
      // outline, not the whole path — and the pills' own cutouts included.
      const ink = paintedInkOf(
        edges, cornerRadius, strokeMetrics, margin,
        inkOccludersOf(baseInkSurfaces, [...connectorCutouts, ...cutouts]),
        compactedRoutes);
      const inkByOccurrence = new Map(ink.map((entry) => [entry.occurrence, entry] as const));
      const conflicts: SceneLabelInkConflict[] = [];
      const repairs: SceneLabelInkRepair[] = [];
      const holes: Rect[] = [];
      const seated = labels.map((label) => {
        if (label.onRoute !== true || label.bundle !== undefined || label.erd === true) return label;
        // A pill that already hides its stroke keeps its seat: its own hole
        // cleared the ink that blocked every other seat, so re-seating would
        // only trade a painted fact for a search that has nothing left to find.
        if (hidingPills.has(label.occurrence)) holes.push(pillCutout(label.box, labelCutoutPad));
        const text = label.lines.join(" ");
        const measureWidthEff = measureLabelLine;
        const lineWidth = pillLineWidth(label.lines, measureWidthEff);
        // A pill whose text spills past its sides paints ink wider than its box.
        const inkBox = pillInkFootprint(label.box, lineWidth);
        const ownInk = inkByOccurrence.get(label.occurrence);
        const offenders = foreignInkOffenders(inkBox, ownInk, ink);
        if (offenders.length === 0) return label;
        const route = routesByOccurrence.get(label.occurrence);
        if (route === undefined || ownInk === undefined) {
          conflicts.push({ occurrence: label.occurrence, against: offenders });
          return label;
        }
        const pad = pillPadding;
        const lineHeight = label.box.height / Math.max(1, label.lines.length);
        const joinedWidth = measureWidthEff(text);
        const oneLineWidth = joinedWidth + 2 * pad;
        const wrapVariant = (width: number, maxLines: number): ForeignInkVariant => {
          const lines = wrapEdgeLabelWords(text, measureWidthEff, Math.max(1, width), maxLines);
          const boxWidth = Math.max(...lines.map((line) => measureWidthEff(line))) + 2 * pad;
          return { lines, width: boxWidth, height: lines.length * lineHeight, inkWidth: boxWidth };
        };
        const spill: ForeignInkVariant = {
          lines: label.lines, width: label.box.width, height: label.box.height, inkWidth: Math.max(label.box.width, lineWidth),
        };
        const oneLine: ForeignInkVariant = { lines: [text], width: oneLineWidth, height: lineHeight, inkWidth: oneLineWidth };
        // The pill must contain the ink it paints: start from a footprint that
        // holds the text, and keep the spilling box only as a last resort.
        const contained = lineWidth <= label.box.width + 1e-6;
        const variants: readonly ForeignInkVariant[] = contained
          ? [spill, ...(label.lines.length > 1 || oneLineWidth > label.box.width + 1e-6 ? [oneLine] : []),
            wrapVariant(joinedWidth / 2, 3), wrapVariant(joinedWidth / 3, 3)]
          : [oneLine, wrapVariant(joinedWidth / 2, 3), wrapVariant(joinedWidth / 3, 3), spill];
        const zone = enclosingZone(label.occurrence, view, flowAncestors, rectsByOccurrence);
        // The guard only holds a pill the layout already paints inside its zone.
        const guardZone = zone !== undefined && boxInsideZone(label.box, zone, margin) ? zone : undefined;
        // Every seat stays on the route, so a connector whose ink cannot reach
        // the route swept by the largest footprint can never block one.
        const reachX = Math.max(...variants.map((variant) => variant.inkWidth)) / 2;
        const reachY = Math.max(...variants.map((variant) => variant.height)) / 2;
        let routeMinX = Number.POSITIVE_INFINITY, routeMaxX = Number.NEGATIVE_INFINITY;
        let routeMinY = Number.POSITIVE_INFINITY, routeMaxY = Number.NEGATIVE_INFINITY;
        for (const point of route) {
          if (point.x < routeMinX) routeMinX = point.x;
          if (point.x > routeMaxX) routeMaxX = point.x;
          if (point.y < routeMinY) routeMinY = point.y;
          if (point.y > routeMaxY) routeMaxY = point.y;
        }
        const sweptLeft = routeMinX - reachX, sweptRight = routeMaxX + reachX;
        const sweptTop = routeMinY - reachY, sweptBottom = routeMaxY + reachY;
        const reachableInk = ink.filter((entry) => entry.occurrence === label.occurrence
          || (entry.maxX >= sweptLeft - entry.need && entry.minX <= sweptRight + entry.need
            && entry.maxY >= sweptTop - entry.need && entry.minY <= sweptBottom + entry.need));
        const seenVariants = new Set<string>();
        const seat = foreignInkSeat({
          own: ownInk,
          ink: reachableInk,
          route,
          // The gate's membership rule: a straight *exposed* piece of the pill's
          // own ink under the centre, which a corner pocket or the arrowhead
          // pullback can remove.
          exposed: ownInk.segments,
          centre: { x: label.box.x + label.box.width / 2, y: label.box.y + label.box.height / 2 },
          cornerRadius,
          cards: inkCardRects,
          cardNeed: inkCardNeed,
          // The zone guard, restored: the repair keeps the pill inside the zone
          // the measured seat sits in, and a pill already outside it is not
          // zone-constrained (the guard could not contain it on its own segment).
          zone: guardZone,
          margin,
          variants: variants.filter((variant) => {
            // Two variants with the same lines in the same box search the same seats.
            const key = `${variant.lines.join("\\n")}|${variant.inkWidth}|${variant.height}`;
            if (seenVariants.has(key)) return false;
            seenVariants.add(key);
            return true;
          }),
          maxSeats: 96,
        });
        if (seat === undefined) {
          // No legal seat: a pill is an opaque surface, so the honest reading is
          // that it hides the ink under it rather than that it collides with it.
          // Cut its box out of the connector layer and keep the measured seat —
          // unless the hole would erase a route, in which case the pill keeps
          // its stroke and the gate sees the conflict.
          if (!hidesTooMuch(label)) {
            hidingPills.add(label.occurrence);
            holes.push(pillCutout(label.box, labelCutoutPad));
            return label;
          }
          // Keep the measured seat and report it, so the gate sees the conflict
          // instead of a pill that silently left its zone.
          conflicts.push({ occurrence: label.occurrence, against: offenders });
          return label;
        }
        repairs.push({
          occurrence: label.occurrence, from: label.box, to: seat.box,
          ...(guardZone === undefined ? {} : { zone: guardZone, margin }),
        });
        return { ...label, lines: seat.lines, box: seat.box };
      });
      return { labels: seated, conflicts, repairs, holes };
    };
    const measured = clearedLabels;
    // A wide scene cuts only the pills the seat search had to hide; a narrow-card
    // scene puts every pill on its own route by design, so every pill cuts. The
    // holes ride with the punched boxes: both are cut out of the connector layer,
    // so both have to reach the ink the next pass measures.
    const cutoutsOf = (labels: readonly SceneLabelModel[], holes: readonly Rect[]): Rect[] => [
      ...labelCutoutsOf(labels, paintedRoutes, labelCutoutPad, result.fit.narrowCards === true),
      ...holes,
    ];
    let cutouts = cutoutsOf(measured, []);
    let outcome = repairLabels(measured, cutouts);
    let passes = 1;
    while (passes < LABEL_INK_MASK_PASSES) {
      const next = cutoutsOf(outcome.labels, outcome.holes);
      if (sameCutouts(next, cutouts)) break;
      cutouts = next;
      outcome = repairLabels(measured, cutouts);
      passes += 1;
    }
    clearedLabels = outcome.labels;
    if (outcome.conflicts.length > 0) labelInkConflicts = outcome.conflicts;
    if (outcome.repairs.length > 0) labelInkRepairs = outcome.repairs;
    labelInkMask = { cutouts, passes, pad: labelCutoutPad };
    connectorCutouts.push(...cutouts);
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
  const finalNodes: readonly SceneNodeModel[] =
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
          const topOffset = maxKeyRelBottom + authoredCombinedMeasure.headerGap + authoredCombinedMeasure.rowGap;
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
              padding: containerInset,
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
                  nodes.map((n) => n.rect),
                  edges.map((e) => e.points),
                  undefined,
                  clearedLabelBoxes,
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
      const rect = { x: bounds.x + bounds.width + 16, y: bounds.y, width, height };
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
        anchor: "right",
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
    r7LabelContract,
    labels: clearedLabels,
    ...(labelInkConflicts === undefined ? {} : { labelInkConflicts }),
    ...(labelInkRepairs === undefined ? {} : { labelInkRepairs }),
    ...(labelInkMask === undefined ? {} : { labelInkMask }),
    ...(overviewEdgeLabelSize === undefined ? {} : { overviewEdgeLabelSize }),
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
/**
 * RD-26 O-2 §10/§11.2 paint audit: count labels displaced from their own
 * painted route, labels losing clearance to unrelated routes, and labels
 * under the 8 CSS px floor at the actual paint scale. Zero means the compact
 * scene may be published at this width.
 */
function paintLabelAuditViolations(scene: SceneModel, scale: number, input: SceneResolveInput): number {
  if (!scene.r7Connectors || scene.bounds === undefined || !(scale > 0)) return 0;
  const metrics = input.metrics;
  const cornerRadius = metrics?.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS;
  const labelMargin = metrics?.labelMargin ?? DEFAULT_LAYOUT_METRICS.labelMargin;
  // Same predicate and same occluders as the seat search: what the gate counts
  // as painted ink, read off the same surfaces and the same rounded outline.
  const ink = paintedInkOf(
    scene.edges, cornerRadius, metrics, labelMargin,
    inkOccludersOf(inkSurfacesOf(scene.nodes, scene.badges, scene.linkLegend?.rect), scene.connectorCutouts));
  const inkByOccurrence = new Map(ink.map((entry) => [entry.occurrence, entry] as const));
  let violations = 0;
  const baseLabelSize = metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
  const labelScale = (scene.overviewEdgeLabelSize ?? baseLabelSize) / baseLabelSize;
  const measureLabelLine = pillLineMeasurer(input.measureLines, metrics?.edgeLabelSize, labelScale);
  if ((scene.overviewEdgeLabelSize ?? baseLabelSize) * scale < MIN_EDGE_LABEL_CSS_PX - 1e-9) violations += 1;
  for (const label of scene.labels) {
    if (label.leader !== undefined || label.erd === true) continue;
    const own = inkByOccurrence.get(label.occurrence);
    if (own === undefined) continue;
    const centre = { x: label.box.x + label.box.width / 2, y: label.box.y + label.box.height / 2 };
    // A pill the mask cuts out hides its own ink under itself, so the gate has
    // no run to ask about; the audit keeps asking, because "the pill sits on its
    // own connector" is the layout-quality signal that refuses a compact phone
    // scene the browser would otherwise publish with a route under a pill.
    if (!centreOnExposedStraight(centre, own.segments)) {
      violations += 1;
    }
    // The same footprint the seat search measured: the box, widened to the
    // text that spills past its sides.
    const footprint = pillInkFootprint(label.box, pillLineWidth(label.lines, measureLabelLine));
    for (const other of ink) {
      if (other === own) continue;
      if (other.maxX < footprint.x - other.need || other.minX > footprint.x + footprint.width + other.need
        || other.maxY < footprint.y - other.need || other.minY > footprint.y + footprint.height + other.need) continue;
      if (inkTouchesEntry(footprint, other, own)) {
        violations += 1;
      }
    }
  }
  return violations;
}

interface PaintZoomMemoEntry {
  readonly input: SceneResolveInput;
  readonly viewport: Omit<SceneCameraInput, "bounds">;
  readonly isProcess: boolean;
  readonly scene: SceneModel;
}

const PAINT_ZOOM_MEMO_LIMIT = 4;
const paintZoomMemo = new WeakMap<SceneLaidOut, PaintZoomMemoEntry[]>();

function shallowEqualPlain(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA);
  const keysB = Object.keys(recB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const key = keysA[i]!;
    if (!Object.prototype.hasOwnProperty.call(recB, key) || !Object.is(recA[key], recB[key])) return false;
  }
  return true;
}

function sameResolveInput(a: SceneResolveInput, b: SceneResolveInput): boolean {
  return Object.is(a.document, b.document)
    && Object.is(a.presentation, b.presentation)
    && Object.is(a.view, b.view)
    && Object.is(a.measureLines, b.measureLines)
    && Object.is(a.resolveGlyph, b.resolveGlyph)
    && a.strictIcons === b.strictIcons
    && a.depthParityStart === b.depthParityStart
    && a.legend === b.legend
    && a.legendTitle === b.legendTitle
    && a.edgeLabelTreatment === b.edgeLabelTreatment
    && shallowEqualPlain(a.metrics, b.metrics)
    && shallowEqualPlain(a.flows, b.flows)
    && shallowEqualPlain(a.iconBindings, b.iconBindings)
    && shallowEqualPlain(a.legendLabels, b.legendLabels)
    && shallowEqualPlain(a.palette, b.palette);
}

export function resolveSceneAtPaintZoom(
  result: SceneLaidOut,
  input: SceneResolveInput,
  viewport: Omit<SceneCameraInput, "bounds">,
  isProcess: boolean,
): SceneModel {
  // Memoise per laid-out result (WeakMap frees automatically when the fold
  // layout memo drops a state) so revisiting a memoised fold state at the same
  // viewport does not re-run paint-zoom label clearance and pill routing.
  const canMemo = !(viewport.viewWidth <= 600 && result.fit.phone === true);
  if (canMemo) {
    const entries = paintZoomMemo.get(result);
    if (entries !== undefined) {
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const entry = entries[i]!;
        if (entry.isProcess === isProcess && shallowEqualPlain(entry.viewport, viewport) && sameResolveInput(entry.input, input)) {
          return entry.scene;
        }
      }
    }
  }
  const scene = resolveSceneAtPaintZoomInner(result, input, viewport, isProcess, true);
  if (canMemo) {
    const entries = paintZoomMemo.get(result) ?? [];
    entries.push({
      input: {
        ...input,
        ...(input.metrics === undefined ? {} : { metrics: { ...input.metrics } }),
        ...(input.flows === undefined ? {} : { flows: { ...input.flows } }),
      },
      viewport: { ...viewport },
      isProcess,
      scene,
    });
    if (entries.length > PAINT_ZOOM_MEMO_LIMIT) entries.shift();
    paintZoomMemo.set(result, entries);
  }
  return scene;
}

function resolveSceneAtPaintZoomInner(
  result: SceneLaidOut,
  input: SceneResolveInput,
  viewport: Omit<SceneCameraInput, "bounds">,
  isProcess: boolean,
  allowPhoneRetry: boolean,
): SceneModel {
  const resolvedViewport = isProcess ? { ...viewport, maxDisplayScale: 1 } : viewport;
  const base = prepareZoomBase(result, input);
  let scene = resolveSceneWithBase(base, result, resolvedViewport);
  // Bounded loop mirroring the fitToWindow pass in resolveScene.
  if (scene.r7Connectors && !isProcess) {
    const labelSize = input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
    let paintZoom = Math.max(LABEL_CLEARANCE_REFERENCE_SCALE, MIN_EDGE_LABEL_CSS_PX / labelSize);
    for (let pass = 0; pass < 4 && scene.bounds !== undefined; pass += 1) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (!(zoom > 0 && zoom < paintZoom)) break;
      paintZoom = zoom;
      scene = resolveSceneAtZoomWithBase(base, result, paintZoom);
    }
    // Above the reference, one paint-zoom pass re-sizes the world clearances to
    // the final fit; the head spec of a non-flow r7 scene is in world units and
    // does not follow the zoom (lot R2). Single pass: shrinking the world
    // clearances only ever shrinks the bounds, so the final fit stays within
    // a few percent of the zoom the clearances were sized at.
    if (scene.bounds !== undefined) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...resolvedViewport });
      if (zoom > LABEL_CLEARANCE_REFERENCE_SCALE + 1e-9) scene = resolveSceneAtZoomWithBase(base, result, zoom);
    }
  }
  // RD-26 O-2 §11.2: at phone widths the compact scene must pass the label
  // audits at the actual paint scale. When it cannot, re-layout at the real
  // content width (the measured engine then applies its stacked-zones
  // structural fallback when its compact pass is inadmissible) and adopt the
  // phone scene only when its audit is clean.
  //
  // The retry only makes sense when the layout we hold was itself laid out for
  // a phone width. A host that pins a wider `targetWidth` asked for that
  // composition: re-laying out at the frame width would publish a scene its own
  // layout input does not describe, and pay a second layout on every narrow
  // resize (`fit.phone` is exactly the "target width is at most
  // PHONE_MAX_WIDTH" flag of the layout we are reading).
  if (
    allowPhoneRetry && scene.r7Connectors && !isProcess && viewport.viewWidth <= 600 && scene.bounds !== undefined
    && result.fit.phone === true
  ) {
    const scale = sceneFit({ bounds: scene.bounds, ...resolvedViewport }).zoom;
    const mainViolations = paintLabelAuditViolations(scene, scale, input);
    if (mainViolations > 0) {
      // The retry re-lays out, so it needs the whole layout input: a host that
      // hands over only the resolve view would make `layoutScene` refuse the
      // document, and the §11.2 phone fallback could never publish.
      const phoneLayoutInput: SceneLayoutInput = {
        ...(input.layoutInput ?? (input as unknown as SceneLayoutInput)),
        targetWidth: viewport.viewWidth,
      };
      const phoneLaid = layoutScene(phoneLayoutInput);
      if (phoneLaid.status === "laid-out") {
        const phoneScene = resolveSceneAtPaintZoomInner(phoneLaid, input, viewport, isProcess, false);
        if (phoneScene.bounds !== undefined) {
          const phoneScale = sceneFit({ bounds: phoneScene.bounds, ...resolvedViewport }).zoom;
          if (paintLabelAuditViolations(phoneScene, phoneScale, input) === 0) return phoneScene;
        }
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
 */
export function scenePlacement(bounds: Rect | undefined, zoom: number, fit: Pick<CameraFit, "fitWidth" | "fitHeight">): ScenePlacement {
  if (bounds === undefined) {
    return { contentWidth: 0, contentHeight: 0, translateX: 0, translateY: 0, overflowX: false, overflowY: false };
  }
  const contentWidth = bounds.width * zoom + 2 * FIT_PAINT_INSET;
  const contentHeight = bounds.height * zoom + 2 * FIT_PAINT_INSET;
  // Half a CSS px of tolerance: a fit computed by division must not scroll.
  const overflowX = contentWidth > fit.fitWidth + 0.5;
  const overflowY = contentHeight > fit.fitHeight + 0.5;
  const startX = overflowX ? FIT_PAINT_INSET : (fit.fitWidth - bounds.width * zoom) / 2;
  const startY = overflowY ? FIT_PAINT_INSET : (fit.fitHeight - bounds.height * zoom) / 2;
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
