import { isNarrowLayoutWidth } from "../layout/types.js";
import { supportsAuthoredGeometry } from "../layout/authoredSupport.js";
import { implicitTitle, inheritedAnatomy } from "../layout/persistablePresentation.js";
import { entityVerdict } from "../visibility.js";
import { archimateCaptions } from "./archimateLabels.js";
import { isArchimateDocument, withArchimateMetrics } from "../layout/archimateGeometry.js";
import type { ArchimateRelationSpec } from "./archimate-sparx.js";
import { getProfilePainter } from "./profilePainters.js";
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
  sequenceProfile,
  embeddedExecutorBindings,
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
import { type Visible } from "./flowModel.js";
import type { DiagramSceneFigureLabels } from "./diagramSceneTypes.js";
import { defined, languageOf, presentationLabels, resolveSceneLocale, resolveSceneLabels, type ScenePresentationLabels } from "./diagramSceneLabels.js";
export { resolveSceneEditorLabels } from "./diagramSceneEditorLabels.js";
export { DEFAULT_SCENE_LABELS, resolveSceneLocale, resolveSceneLabels, sceneLabelOptions } from "./diagramSceneLabels.js";
import type { ErdCard } from "./erd.js";
import type { ProcessBoxModel, ProcessCategorySwatch } from "./process.js";
import type { StateBoxModel } from "./lifecycle.js";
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
import { DEFAULT_EDGE_LABEL_LINE_HEIGHT } from "../camera.js";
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
  diagramAnatomyOf, isR7ConnectorPresentation,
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
import { centeredLabelBox, edgeLabelPlacement, LABEL_CLEARANCE_REFERENCE_SCALE, type LabelEntry } from "../layout/labels.js";
import { clamp, distanceToPolyline, expandRect, intervalOverlap, polylineIntersectsRect, padRect, polylineLength, rectCenter, segmentDistance } from "../geometry.js";
import { type LineLayout, architectureLabelOptions, edgeLabelWraps, measureWholeEdgeLabel, preservesEdgeLabelWords } from "../layout/measure.js";
import {
  resolveCategoryTokenToPaint,
  resolveDirectDiagramTone,
  type DiagramTonePaint,
} from "./categoryTone.js";
import { archimateMarkFor, getArchimateGlyph, getDiagramGlyph } from "./registry.js";
import { anatomyZoneGeometry, lineBoxHeight, ZONE_GEOMETRY } from "./diagramCardModel.js";
import {
  authoredLinkLabel,
  edgeLabelOf,
  linkStyle,
  legendRowMetrics,
  linkLegendBoxStyle,
  buildSceneLinkLegend,
  collectLegendEntityMarks,
  cornerLegendRect,
  findLegendPocket,
  inferLegendLocale,
  localizeLegendTitle,
  legendTitleLanguage,
  LINK_LEGEND_GAP,
  measureSceneLinkLegend,
  placeSceneLinkLegend,
  resolveLegendKeySwatch,
  type LegendLocale,
  type AuthoredCombinedLegend,
  type AuthoredLegendKeySwatch,
  type LinkLegendAnchor,
  type SceneLinkLegend,
} from "./linkLegend.js";
import { attachPortraitLabels, blockedLabelLeader, clearSceneLabels, connectorHeadBoxes, placeFixedRouteLabel, placeSceneLinkLabels } from "./sceneLabelClearance.js";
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
  readonly belowFrame?: true;
  readonly entries: readonly ProcessRoleLegendEntry[];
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

/** Retain the live process legend's themed text size; SVG sizes its own text. */
export function processLegendBoxStyle({ fontSize: _fontSize, ...box }: ProcessRoleLegend): string {
  if (!box.belowFrame) {
    const { x, y, width, height } = box.rect;
    return `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  }
  return linkLegendBoxStyle(box);
}
import type { DiagramAnatomy } from "./diagramCardModel.js";

import { DEFAULT_EDGE_CORNER_RADIUS, paintedConnectorPoints } from "./connectorPath.js";
import { pinnedArchitectureLabelMeasure, placeArchitectureLabels } from "./architectureLabels.js";
import { architectureLinks } from "../r7Mode.js";
import { connectorStrokeWidth, sceneConnectorPaint, sceneStrokeMetrics } from "./connectorStyle.js";
import {
  computeNeighborArrivalSpacing,
  extractEdgeArrivalSegment,
  resolveConnectorHead,
  resolveConnectorHeadCssSpec,
  type EdgeArrivalSegment,
  type SceneEdgeHead,
} from "../layout/connectorHead.js";
export { sceneBridges, type LinkBridges } from "./linkBridges.js";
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
  options: Pick<SceneLayoutInput, "depthParityStart" | "locale" | "hostLocale"> & ScenePresentationLabels & { readonly collapsed?: readonly SceneOccurrenceRef[] } = {}) {
  const missing: string[] = [];
  const locale = sceneInputLocale(document, options);
  const explicitLocale = sceneInputLocale(document, { locale: options.locale });
  const labels = presentationLabels(locale, options);
  /**
   * View-level anatomy default (DE-1): a view pins `diagram-anatomy/v1 | v2`
   * and its boxes inherit the pin unless they carry their own. Absent
   * everywhere means `"v1"` — existing views do not move.
   */
  const withViewAnatomy = <T extends { readonly anatomy?: DiagramAnatomy; readonly align?: "left" | "center" }>(id: string, entry: T): T => {
    const anatomy = diagramAnatomyOf(presentation, view, id);
    const resolved = entry.anatomy === undefined && anatomy === "v2"
      ? { ...entry, anatomy, ...(view?.presentation.entityAnatomy?.[id] === undefined && { [inheritedAnatomy]: true }) }
      : entry;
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
  const entityIdFor = (id: string) => view?.entityOccurrences[id]?.entity ?? id.replace(/^occurrence:e\./, "entity:");
  const entities = Object.fromEntries(Object.entries(presentation.entities).map(([id, raw]) => {
    let entry = withProposedStatus(raw);
    if (entry.form !== "card" && entry.form !== "container" && entry.form !== "legend") return [id, withViewAnatomy(id, entry)];
    const entityId = entityIdFor(id);
    const entity = document.entities[entityId];
    const saved = view?.presentation.diagram?.entities[id] as SceneEntityPresentation | undefined;
    if (entry.form === "card" && entry.completeTitle === undefined) {
      // A compact card pinned on a frozen @1 presentation keeps its original
      // slot budgets. A view-wide anatomy default is not a per-card pin.
      if (saved?.form === "card" && saved.completeTitle !== undefined) {
        entry = { ...entry, completeTitle: saved.completeTitle };
      } else if (entity?.profile === "generic@2" && presentation.contractPin?.version === "1"
        && (entry.anatomy ?? view?.presentation.entityAnatomy?.[id]) === "v2") {
        const compact = { ...entry, completeTitle: false, [implicitTitle]: true };
        entry = compact;
      }
    }
    if (entry.form === "legend") {
      const title = localizeLegendTitle(entry.text.title, explicitLocale);
      if (title !== undefined && title !== entry.text.title) entry = { ...entry, text: { ...entry.text, title } };
    }
    if (entity?.profile === "erd@1" || entity?.profile === "process@1" || entity?.profile === "dataflow@1" || entity?.profile === "state@1") {
      return [id, withViewAnatomy(id, entry)];
    }
    if (entity?.profile === "archimate@2" && !entry.fixedComponent && entry.text.kicker === undefined) {
      const kicker = labelForType(labels.archimateElementTypes, entity.type) ?? labels.archimateElement;
      if (kicker !== undefined) entry = { ...entry, text: { ...entry.text, kicker } };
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
  const parentOf = (id: string) => hasViewGroups ? parentOccurrenceOf(view, id as SceneOccurrenceRef) : semanticParentOf.get(id);
  const depthOf = (id: string): number => {
    const seen = new Set<string>();
    for (let parent = parentOf(hasViewGroups ? id : entityIdFor(id)); parent !== undefined && !seen.has(parent); parent = parentOf(parent)) {
      seen.add(parent);
    }
    return seen.size;
  };
  /**
   * Owner 02/12 — complete wrapper boxes: a `generic@2` container carries its
   * kicker and description as domain data (optional `kicker` / `description`
   * attributes). Missing presentation slots inherit the semantic name,
   * kicker and description. Authored presentation text takes precedence.
   */
  // Fill only the folded occurrence. Index direct members from the same
  // containment source as depth, before hidden descendants leave the scene.
  const folds = new Set<string>(options.collapsed);
  const children = new Map<string, string[]>();
  if (folds.size) {
    for (const [id, child] of Object.entries(presentation.entities)) {
      const entityId = entityIdFor(id);
      const parent = parentOf(hasViewGroups ? id : entityId);
      if (!parent) continue;
      const entity = document.entities[entityId];
      if (!entity || (view && !entityVerdict(view, entity).visible)) continue;
      const name = entity.attributes?.name;
      const title = child.text.title?.trim() || (name?.kind === "text" ? name.value : "");
      const members = children.get(parent) ?? [];
      members.push(title);
      children.set(parent, members);
    }
  }
  const withDomainText = (id: string, entry: SceneEntityPresentation): SceneEntityPresentation => {
    if (entry.form !== "container") return entry;
    const entityId = entityIdFor(id);
    const entity = document.entities[entityId];
    if (entity?.profile !== "generic@2" && entity?.profile !== "generic@1") return entry;
    const textOf = (name: string): string | undefined => {
      const value = entity.attributes?.[name];
      return value?.kind === "text" && typeof value.value === "string" && value.value.trim() !== "" ? value.value : undefined;
    };
    const text = { ...entry.text };
    if (!text.title?.trim()) text.title = textOf("name") ?? "";
    const kicker = textOf("kicker");
    if (!text.kicker?.trim() && kicker) text.kicker = kicker;
    const missingBody = () => ![text.subtitle, text.body, text.detail].some(value => value?.trim());
    const description = textOf("description");
    if (missingBody() && description) text.body = description;
    if (folds.has(id)) {
      const members = children.get(hasViewGroups ? id : entityId) ?? [];
      const type = labelForType(labels.containerTypes, entity.type) ?? entity.type;
      if (!text.kicker?.trim()) text.kicker = type;
      if (missingBody()) {
        const preview = members.filter(Boolean).slice(0, 2);
        text.body = preview.join(" · ") || textOf("name") || type;
      }
      if (!text.footer?.trim()) {
        const template = members.length === 1 ? labels.memberCount?.one ?? "{n} element" : labels.memberCount?.other ?? "{n} elements";
        text.footer = template.replaceAll("{n}", String(members.length));
      }
    }
    return { ...entry, text };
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

export interface SceneLayoutInput extends ScenePresentationLabels {
  readonly authoredGeometry?: LayoutOptions["authoredGeometry"];
  /** Paint-only line jumps for architecture and ArchiMate. Defaults to off. */
  readonly linkBridges?: import("./linkBridges.js").LinkBridges;
  /** Preserve the original DC-2a layout of full, unstyled diagrams.
   * Compact cards and explicit link styles still select R7. */
  readonly legacyConnectors?: boolean;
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
  /** Locale for generated scene text. Accepts en/fr language tags. */
  readonly locale?: string | undefined;
  /** Host locale used for generated text when the figure does not specify one. */
  readonly hostLocale?: string | undefined;
  readonly legendMarks?: DiagramSceneFigureLabels["legendMarks"];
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
  /** Opt-in DS-1 Portrait 9:16 zoom-out mode (stacks zones, keeps wide card boxes); default off. */
  readonly compactPortrait?: boolean;
  /** Opt-in foldable leaf cards (toggle + header-only collapse); default off. */
  readonly foldableCards?: boolean;
  /** Opt-in: seat every regular edge label ON its route polyline with no leader; default off. */
  readonly onRouteLabels?: boolean;
  readonly previousOrientation?: SceneOrientations;
}

/** The flow profiles share a connector painter and portrait glyph. */
export function sceneUsesFlowConnectors(profileRefs: readonly string[]): boolean {
  return profileRefs.length === 1 && (profileRefs[0] === "process@1" || profileRefs[0] === "dataflow@1" || profileRefs[0] === "state@1");
}

function sceneInputLocale(document: SceneDocument, input: Pick<SceneLayoutInput, "locale" | "hostLocale">) {
  const language = languageOf(input.locale) ?? languageOf(input.hostLocale);
  return language === undefined ? undefined : resolveSceneLocale(document.profileRefs, language);
}

// The generated ArchiMate key names the same relationships as the page's
// accessible descriptions, even when a host supplies a default heading.
function legendInputLocale(input: Pick<SceneLayoutInput, "document" | "locale" | "hostLocale">) {
  return sceneInputLocale(input.document, isArchimateDocument(input.document) ? input : { locale: input.locale });
}

/**
 * One full layout pass (§6.5: fold → measure → place → route, never patched).
 * Authored geometry skips packing. Otherwise an absent `rowPack` uses
 * the DS defaults. `measureText` is the compatibility measurer the measured path
 * never calls; it is derived from the shared line measurer so the type's
 * required field carries no second metric source.
 */
export function layoutScene(input: SceneLayoutInput): LayoutResult {
  const resolved = resolveScenePresentation(input.document, input.presentation, input.iconBindings, input.strictIcons, input.view, input.resolveGlyph,
    { ...input, collapsed: input.legacyConnectors ? [] : input.collapsed });
  const architecture = architectureLinks(input.document, input.view, input.hints, input.presentation, input.legacyConnectors);
  const hasAuthoredLegend =
    (architecture || isR7ConnectorPresentation(resolved.presentation, input.view, input.document)) &&
    Object.values(resolved.presentation.entities).some((entry) => entry.form === "legend");
  const forwardLegendMeta = input.hints?.composition !== undefined || architecture || hasAuthoredLegend;
  const archimateLayoutMetrics = withArchimateMetrics(input.document, input.metrics);
  const explicitLocale = legendInputLocale(input);
  const legendTitle = localizeLegendTitle(input.legendTitle, explicitLocale);
  const hostLocale = sceneInputLocale(input.document, { hostLocale: input.hostLocale });
  const options: LayoutOptions = {
    registry: input.registry,
    ...(supportsAuthoredGeometry && input.authoredGeometry !== undefined ? { authoredGeometry: input.authoredGeometry } : {}),
    ...(architecture ? { architectureLinks: true } : {}),
    ...defined({ flows: input.flows, flowTokens: input.flowTokens, bindings: input.bindings }),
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
    ...defined({ hints: input.hints, metrics: archimateLayoutMetrics }),
    rowPack: input.rowPack ?? {},
    targetWidth: input.targetWidth ?? DEFAULT_SCENE_TARGET_WIDTH,
    ...defined({
      minReadableScale: input.minReadableScale,
      phoneKeepsWideCards: input.phoneKeepsWideCards,
      processRowWrap: input.processRowWrap,
      compactPortrait: input.compactPortrait,
      foldableCards: input.foldableCards,
      previousOrientation: input.previousOrientation,
      reportSurfaceSame: input.reportSurfaceSame,
      conventions: input.conventions,
      legend: architecture || input.hints?.composition !== undefined ? input.legend : undefined,
    }),
    ...(forwardLegendMeta && defined({
      legendTitle, legendLabels: input.legendLabels, legendLocale: explicitLocale,
      legendHostLocale: hostLocale, legendMarks: input.legendMarks,
    })),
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
  /** Repeated ERD phone cards share their primary occurrence's fold group. */
  readonly foldOccurrence?: SceneOccurrenceRef;
  readonly collapsed: boolean;
  readonly rect: Rect;
  readonly z?: number;
  readonly presentation?: SceneEntityPresentation;
  readonly fullSizeCard?: true;
  readonly componentFootprint?: true;
  /** Distance up to the preceding band on this column grid. */
  readonly columnRise?: number;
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
  return {
    region: padRect(scene.bounds, CONNECTOR_MASK_MARGIN),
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
  /** Authored label shared by the link or every member of its bundle. */
  readonly authoredLabel?: string | undefined;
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
  /** Preserve spaces between adjacent DOM spans, except within a split word. */
  readonly spaceBefore?: readonly boolean[];
  /** Resolved together with the linked shaft, before any host-specific paint. */
  readonly pill?: {
    readonly stroke: string;
    readonly width: number;
    readonly nonScaling?: true;
    readonly surface?: string;
    readonly text?: string;
  };
  readonly occurrence: SceneOccurrenceRef;
  readonly lines: readonly string[];
  readonly box: Rect;
  readonly title?: string;
  readonly bundle?: { readonly header: string; readonly groups: readonly BundleLabelGroup[] };
  readonly leader?: readonly Vec2[];
  readonly erd?: boolean;
  /** The grid uses ordinary scene labels. Phone panels retain their compact type. */
  readonly erdPill?: true;
  readonly erdPhone?: true | undefined;
  readonly onRoute?: true;
  readonly repaired?: true;
}

/** The live hosts use an inset outline so the planned label box never grows. */
export function sceneLabelPillStyle(label: SceneLabelModel, architecture: boolean): string {
  const { pill } = label;
  if (!pill) return "";
  const radius = architecture && label.lines.length > 1 ? 10 : 999;
  // These two live shafts take CSS widths, independent of the r7 camera metrics.
  const width = label.erd ? `var(--st-component-diagramZone-borderWidth, ${pill.width}px)`
    : pill.nonScaling ? "var(--st-component-diagramScene-processStrokeWidth, 2.5px)" : `${pill.width}px`;
  return `;border-radius:${radius}px;--st-component-diagramScene-labelBorderWidth:${width};--st-component-diagramScene-labelBorder:${pill.stroke}`
    + (pill.surface ? `;--st-component-diagramScene-labelSurface:${pill.surface};--st-component-diagramScene-labelText:${pill.text}` : "")
    + (label.erdPill ? `;box-sizing:border-box;font-size:${label.erdPhone ? 12 : DEFAULT_EDGE_LABEL_SIZE}px;line-height:${label.erdPhone ? 16 : DEFAULT_EDGE_LABEL_LINE_HEIGHT}px;padding:4px 8px` : "");
}

type SceneLabelPlacement = ReturnType<typeof placeSceneLinkLabels<SceneLabelModel>> & {
  repair?: { key: string; measure: LineMeasurer; labels: SceneLabelModel[] };
};
const labelPlacementByLayout = new WeakMap<SceneLaidOut, Map<string, SceneLabelPlacement>>();
const overviewWidthsByLayout = new WeakMap<SceneLaidOut, {
  measure: LineMeasurer;
  version: string | undefined;
  labelSize: number;
  widths: Map<string, number>;
}>();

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
   * Automatic legend for visible marks with meaning in the current fold state.
   * Omitted when there are no rows or when `legend` is `"none"`.
   */
  readonly linkLegend?: SceneLinkLegend;
  readonly locale?: LegendLocale;
  readonly legendLanguage?: LegendLocale;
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

type SceneResolveInput = Pick<SceneLayoutInput, "legacyConnectors" | "document" | "presentation" | "measureLines" | "metrics" | "iconBindings" | "strictIcons" | "view" | "resolveGlyph" | "flows" | "depthParityStart" | "legend" | "legendTitle" | "locale" | "hostLocale" | "legendMarks" | "legendLabels" | "palette" | "compactPortrait" | "foldableCards" | "onRouteLabels"> & ScenePresentationLabels;

export type PhoneLegendsBelowFrame = "none" | "links" | "roles" | "all";

type SceneViewport = Omit<SceneCameraInput, "bounds"> & {
  readonly phoneLegendsBelowFrame?: PhoneLegendsBelowFrame;
};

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
  viewport?: SceneViewport,
): SceneModel {
  let scene = resolveSceneAtZoom(result, input, undefined, viewport?.viewWidth, viewport?.phoneLegendsBelowFrame);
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
    scene = resolveSceneAtZoom(result, input, paintZoom, viewport.viewWidth, viewport.phoneLegendsBelowFrame);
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
  frameWidth = 0,
  phoneLegendsBelowFrame: PhoneLegendsBelowFrame = "all",
): SceneModel {
  const archimateMetrics = withArchimateMetrics(rawInput.document, rawInput.metrics);
  const explicitLocale = legendInputLocale(rawInput);
  const locale = sceneInputLocale(rawInput.document, rawInput);
  const legendTitle = localizeLegendTitle(rawInput.legendTitle, explicitLocale);
  const input: SceneResolveInput = { ...rawInput, ...(legendTitle === undefined ? {} : { legendTitle }), ...(archimateMetrics === undefined ? {} : { metrics: archimateMetrics }) };
  const view = result.view;
  const foldedOccurrences = collapsedOccurrencesOf(view);
  const resolved = resolveScenePresentation(input.document, input.presentation, input.iconBindings, input.strictIcons, view, input.resolveGlyph,
    { ...input, collapsed: input.legacyConnectors ? [] : foldedOccurrences });
  const frame = buildScene({ document: input.document, views: { [view.viewId]: view } }, view.viewId);
  const bundledMembers = new Set(Object.values(result.edgeBundles ?? {}).flatMap(bundle => bundle.members.slice(1)));
  const items = frame.items.filter(item => item.kind !== "edge" || !bundledMembers.has(item.occurrence));
  const visibleEdges = new Set(items.filter(item => item.kind === "edge").map(item => item.occurrence as string));
  const collapsed = new Set<string>(foldedOccurrences);
  const rawNodes = sceneNodes(frame);
  const profile = input.document.profileRefs.length === 1 ? input.document.profileRefs[0] : undefined;
  const erdDoc = profile === "erd@1";
  const r7Connectors = !erdDoc && (result.routeSpacing !== undefined || isR7ConnectorPresentation(input.presentation, input.view ?? view, input.document));
  const isProcessDoc = profile === "process@1";
  const isDataflowDoc = profile === "dataflow@1";
  const isStateDoc = profile === "state@1";
  const architecture = profile === "generic@1" || profile === "generic@2";
  const narrowFrame = isNarrowLayoutWidth(frameWidth);
  const automatic = architecture && (!result.composition || result.fit.narrowCards);
  const isFlowDoc = sceneUsesFlowConnectors(input.document.profileRefs);
  const processDirection: "left-to-right" | "top-to-bottom" =
    result.fit.direction === "top-to-bottom" ? "top-to-bottom" : "left-to-right";
  const processNumbered = isProcessDoc ? (parseProcessFlowExtension(input.document)?.numbered ?? true) : false;
  const processStepNumbers = isProcessDoc && processNumbered
    ? getProfilePainter("process").computeProcessStepNumbers(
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
    const painter = getProfilePainter("process");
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
      configured.set(binding.category, painter.declaredProcessCategorySwatch(resolveCategoryTokenToPaint(binding.token, binding.category)));
    }
    // Option B: a view that declares a palette — `categoryTokens` on the
    // presentation, or the `palette` prop — tints its step cards. The prop wins
    // over the presentation entry, as it does everywhere else in the scene.
    for (const category of seenCategories) {
      const override = input.palette?.[category];
      if (override === undefined) continue;
      configured.set(category, painter.declaredProcessCategorySwatch(resolveCategoryTokenToPaint(override, category)));
    }
    return painter.assignProcessCategorySwatches(order, configured);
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
    const entry = resolved.presentation.entities[node.occurrence];
    const fullSizeCard = entry?.form === "card" && result.fullSizeCards?.[node.occurrence] === true;
    const presentation = fullSizeCard ? { ...entry, anatomy: "v1" as const, align: "left" as const } : entry;
    const form = presentation?.form;
    const titled = presentation?.text.title !== undefined && presentation.text.title !== "";
    const entity = input.document.entities[node.entity];
    const erd = entity?.profile === "erd@1";
    const foldOccurrence = result.erdFoldTargets?.[node.occurrence] ?? node.occurrence;
    const isCollapsed = collapsed.has(foldOccurrence);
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
      ? getProfilePainter("process").measureProcessBox(input.document, node.entity as EntityRef, {
          width: node.rect.width,
          height: node.rect.height,
          direction: processDirection,
          ...(stepNum === undefined ? {} : { stepNumber: stepNum }),
          // `numbered: false` also suppresses an authored `stepNumber`, so the
          // extension's opt-out is not undone by the entity attribute.
          ...(isProcessDoc ? { numbered: processNumbered } : {}),
          ...(bandIdx === undefined ? {} : { bandIndex: bandIdx }),
          measureLines: input.measureLines,
          categorySwatches: processCategorySwatches,
        })
      : undefined;
    const stateBox = isState
      ? getProfilePainter("state").measureState(input.document, node.entity as EntityRef, {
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
    const previousBand = presentation?.columnCount && !isCollapsed ? rawNodes
      .filter(other => resolved.presentation.entities[other.occurrence]?.bandLayer && !collapsed.has(other.occurrence) &&
        other.rect.x === node.rect.x && other.rect.width === node.rect.width && other.rect.y < node.rect.y)
      .sort((a, b) => b.rect.y - a.rect.y)[0] : undefined;
    return {
      occurrence: node.occurrence,
      entity: node.entity,
      kind,
      ...(fullSizeCard ? { fullSizeCard: true as const } : {}),
      ...(result.componentFootprints && (entry?.form === "card" || (entry?.form === "container" && isCollapsed))
        ? { componentFootprint: true as const } : {}),
      ...(previousBand ? { columnRise: node.rect.y - previousBand.rect.y - previousBand.rect.height } : {}),
      ...(foldOccurrence === node.occurrence ? {} : { foldOccurrence }),
      collapsed: (kind === "zone" || kind === "erd" || (kind === "card" && input.foldableCards === true)) && isCollapsed,
      // The card is measured on the frame the layout gave it: the plan owns the
      // width and the height of any wrapped phone rows (DESIGN-r2 §4.1, §6.1).
      ...(erd ? { erd: getProfilePainter("erd").measureErdCard(input.document, node.entity as EntityRef, isCollapsed, input.measureLines, node.rect.width, { grow: result.fit.erdPhone === true, scale: result.fit.zoom, frameHeight: node.rect.height }) } : {}),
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

  const headerHeights = new Map<string, number>(
    (result.measurements?.headers ?? []).map(header => [header.occurrence, header.height]),
  );
  const measuredLabels = new Map<string, LineLayout>();
  const footerWidths = new Map<string, number>();
  for (const { role, occurrence, layout } of result.measurements?.slots ?? []) {
    if (role === "edge-label") measuredLabels.set(occurrence, layout);
    if (role === "footer") footerWidths.set(occurrence, layout.width);
  }
  const blockers: Rect[] = [];
  const connectorCutouts: Rect[] = [];
  const margin = input.metrics?.labelMargin ?? DEFAULT_LAYOUT_METRICS.labelMargin;
  const erd = erdDoc;
  const processDefaultLabelSize = isFlowDoc ? 12 : undefined;
  const effectiveInputLabelSize = input.metrics?.edgeLabelSize ?? processDefaultLabelSize;
  const edgeLabelMeasure = scaleEdgeLabelMeasurer(input.measureLines, r7Connectors ? effectiveInputLabelSize : undefined, DEFAULT_EDGE_LABEL_SIZE);
  // The standalone Focus reader supplies the pinned dossier measurer and
  // omits the browser font probe. Only the other hosts can use live advances.
  const liveMeasure = (typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__) && input.measureLines.version?.startsWith("computed-font:")
    ? input.measureLines : undefined;
  // The Focus dossier builds its presentation from the document and has no
  // caller for the canvas-only legacy wrap mode.
  const wholeWords = (typeof __ST_FOCUS_DOSSIER__ !== "undefined" && __ST_FOCUS_DOSSIER__) || input.presentation.edgeLabelWrap !== "legacy";
  const baseLabelSize = effectiveInputLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
  // Floor slip: downstream fits (measured bounds, scrollbars, zoom quantum)
  // may paint up to ~2% below the resolve zoom, so the 8 CSS px floor holds
  // a 2% margin — a label sized exactly at the floor would otherwise render
  // a fraction under it in a live frame.
  const edgeLabelFloorSlip = 1.02;
  // Readability floor of the fitted overview: r7 keeps the DC-2a 8 px
  // reference; ERD role labels hold 12 px (owner report of 02/12).
  // An ERD plan sizes its pills itself (12 world units, 8 CSS px floor at the plan scale).
  const labelFloor = r7Connectors ? MIN_EDGE_LABEL_CSS_PX : erd && result.erdLabels === undefined ? MIN_ERD_EDGE_LABEL_CSS_PX : undefined;
  let overviewEdgeLabelSize = labelFloor !== undefined && paintZoom !== undefined && baseLabelSize * paintZoom < labelFloor * edgeLabelFloorSlip
    ? Math.ceil(labelFloor * edgeLabelFloorSlip / paintZoom * 64) / 64
    : undefined;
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
  const paintClearance = margin + baseLinkStrokeWidth / (2 * clearanceZoom);
  const zoneInset = input.metrics?.containerPadding ?? ZONE_GEOMETRY.contentInsetInline;
  const pendingCutouts: { readonly node: SceneNodeModel; readonly inner: number; readonly lineHeight: number; readonly bottom: number }[] = [];
  for (const node of nodes) {
    if (node.kind === "process" && node.processBox?.kind === "lane") {
      const header = getProfilePainter("process").PROCESS_BOX_GEOMETRY.laneHeaderSize;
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
  const labelInfo = new Map<string, LabelEntry & { text: string; lines: readonly string[] }>();
  const captions = new Map<string, NonNullable<typeof relationPresentation>[string]>();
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
    if (occurrence.waypoints === undefined) continue;
    const points = relationRoute(view, occurrence.id) ?? [];
    if (points.length < 2) continue;
    const flow = flows.byRelation[occurrence.relation];
    const bundle = result.flowBundles?.find((entry) => entry.carrier === occurrence.id);
    // Preserve both flow presentation and ERD endpoint markers.
    const semantic = input.document.relations[occurrence.relation];
    let markers: string | undefined;
    if (semantic?.profile === 'erd@1') {
      const erdPainter = getProfilePainter("erd");
      const first = points[0]!, second = points[1]!, last = points[points.length-1]!, before = points[points.length-2]!;
      markers = erdPainter.renderErdMarkerSvg(erdPainter.erdText(semantic.attributes,'fromCardinality') as ErdCardinality, first, {x:second.x-first.x,y:second.y-first.y}) + erdPainter.renderErdMarkerSvg(erdPainter.erdText(semantic.attributes,'toCardinality') as ErdCardinality,last,{x:before.x-last.x,y:before.y-last.y});
    }
    const relStyle = relationPresentation?.[occurrence.id] ?? relationPresentation?.[occurrence.relation];
    const { strokeStyle, arrowhead, emphasis } = linkStyle(occurrence, relStyle);
    // H2.7 + Review P2 #4: fan-in draws one arrowhead on the carrier (or zero when style is "none");
    // fan-out draws one arrowhead per target (or zero when style is "none").
    const effectiveArrowhead = combSuppressedArrowheads.has(occurrence.id) ? "none" : arrowhead;
    const isR7Edge = r7Connectors && markers === undefined && flow === undefined;
    const combCarrier = combCarriers.get(id);
    const archimateSpec = semantic?.profile === "archimate@2" ? getProfilePainter("archimate").archimateRelationOf(semantic) : undefined;
    const caption = archimateSpec && relStyle?.label;
    if (caption) captions.set(occurrence.id, relStyle!);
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
      ...(isR7Edge && strokeStyle !== "solid" ? { strokeStyle } : {}),
      ...(isR7Edge && strokeStyle === "dotted"
        ? { authoredLabel: authoredLinkLabel(edgeLabelOf(input.document, occurrence.relation), result.edgeBundles?.[id]) }
        : {}),
      ...(archimateSpec !== undefined ? { archimate: archimateSpec, arrowhead: "none" as const } : isR7Edge && effectiveArrowhead !== "arrow" ? { arrowhead: effectiveArrowhead } : {}),
      ...(isR7Edge && emphasis === "emphasis" ? { emphasis } : {}),
    });
    if (caption) continue;
    if (result.labelBoxes !== undefined && result.labelBoxes[id] === undefined && !unplacedLabelIds.has(id)) continue;
    const label = result.edgeBundles?.[id]?.label ?? combCarrierLabels.get(id) ?? (semantic?.profile === 'erd@1'
      ? ['fromRole','toRole'].map(role => getProfilePainter("erd").erdText(semantic.attributes,role)).filter(Boolean).join(' / ') || edgeLabelOf(input.document, occurrence.relation)
      : semantic?.profile === STATE_PROFILE_ID
        ? getProfilePainter("state").stateTransitionLabel(semantic) ?? edgeLabelOf(input.document, occurrence.relation)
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
    const erdPainterForLabel = semantic?.profile === 'erd@1' ? getProfilePainter("erd") : undefined;
    const lines = planned ?? (erdPainterForLabel !== undefined ? erdPainterForLabel.wrapErdText(label, erdPainterForLabel.ERD_GEOMETRY.labelWidth, input.measureLines) : layout.lines);
    const size = erdPainterForLabel === undefined ? { width: layout.width, height: layout.height }
      : { width: erdPainterForLabel.ERD_GEOMETRY.labelWidth, height: lines.length * erdPainterForLabel.ERD_GEOMETRY.lineHeight };
    labelInfo.set(id, { id, route: points, size, text: label, lines });
  }
  const entries = [...labelInfo.values()];
  const labels: SceneLabelModel[] = [];
  let bounds: Rect | undefined;
  for (const item of items) {
    const box = item.kind === "edge" ? item.bounds : item.rect;
    bounds = bounds === undefined ? box : rectUnion(bounds, box);
  }
  // A piece that already exceeds the frame at the readability floor must
  // stay whole. Cap its enlargement against the original drawing so fitting
  // a wider pill cannot repeatedly enlarge it as the camera zoom decreases.
  if (wholeWords && architecture && r7Connectors && entries.length > 0) {
    // Resolve intrinsic label widths on first paint so a later refit can
    // change scale without asking the layout measurer to replay the labels.
    let cached = overviewWidthsByLayout.get(result);
    if (cached?.measure !== input.measureLines || cached.version !== input.measureLines.version
      || cached.labelSize !== baseLabelSize) {
      cached = { measure: input.measureLines, version: input.measureLines.version, labelSize: baseLabelSize, widths: new Map() };
      overviewWidthsByLayout.set(result, cached);
    }
    const { widths } = cached;
    let widest = 0;
    for (const { text, lines, size } of entries) {
      let width = size.width;
      if (!Number.isFinite(width) || !preservesEdgeLabelWords(text, lines)) {
        width = widths.get(text) ?? measureWholeEdgeLabel(edgeLabelMeasure, {
          text, role: "edge-label", folded: false, availableWidth: EDGE_LABEL_ALLOCATION, allocatedLines: 3,
        }).width;
        widths.set(text, width);
      }
      widest = Math.max(widest, width + 12);
    }
    if (overviewEdgeLabelSize !== undefined && paintZoom !== undefined && frameWidth > 0 && bounds !== undefined
      && widest * overviewEdgeLabelSize / baseLabelSize * paintZoom > frameWidth) {
      const capped = Math.min(overviewEdgeLabelSize, baseLabelSize * Math.max(1, bounds.width / widest));
      overviewEdgeLabelSize = capped > baseLabelSize ? capped : undefined;
    }
  }
  const labelScale = (overviewEdgeLabelSize ?? baseLabelSize) / baseLabelSize;
  const scaleChip = (chip: ReturnType<typeof measureBundleLabel>) => ({
    ...chip, groups: chip.groups.map(group => ({ ...group, top: group.top * labelScale, height: group.height * labelScale })),
  });
  // sequence@1 paints its own time-space matrix. The view only carries the
  // participant headers and the frames, so the camera would frame the header
  // row and clip every lifeline and message under it: it frames the drawing.
  if (profile === "sequence@1") {
    bounds = { x: 0, y: 0, width: result.fit.width, height: result.fit.height };
  }
  let placements: ReadonlyMap<string, { readonly box: Rect } | undefined> = erd && result.labelBoxes === undefined ? getProfilePainter("erd").placeErdRoleLabels(entries, blockers, margin) : result.labelBoxes === undefined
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
  for (const [id, placement] of placements) {
    const info = labelInfo.get(id);
    if (!placement || !info) continue;
    const { box } = placement;
    const scaledBox = labelScale === 1 ? box : {
      x: box.x - box.width * (labelScale - 1) / 2,
      y: box.y - box.height * (labelScale - 1) / 2,
      width: box.width * labelScale,
      height: box.height * labelScale,
    };
    const bundle = result.edgeBundles?.[id];
    const chip = bundle?.relations === undefined ? undefined
      : bundle.chip ?? measureBundleLabel(bundle.relations, edgeLabelMeasure, input.metrics?.bundleLabelMaxWidth, bundle.members.length, false);
    // The placement box was sized for the wrap the layout chose, while
    // `info.lines` was remeasured at the wide allocation: mixing the two
    // paints one line inside a two-line box (or wider than its box). Take
    // lines and box from the one wrap nearest the placed box instead.
    let lines = info.lines;
    let finalBox = scaledBox;
    if (automatic && r7Connectors && bundle === undefined && !erd) {
      const options = architectureLabelOptions(info.text, liveMeasure ?? pinnedArchitectureLabelMeasure, labelScale);
      let match = options[0]!;
      let distance = Infinity;
      for (const option of options) {
        const gap = Math.abs(option.width - scaledBox.width) + Math.abs(option.height - scaledBox.height);
        if (gap < distance) { distance = gap; match = option; }
      }
      lines = match.lines;
      finalBox = {
        x: scaledBox.x + (scaledBox.width - match.width) / 2,
        y: scaledBox.y + (scaledBox.height - match.height) / 2,
        width: match.width,
        height: match.height,
      };
    }
    labels.push({ occurrence: id as SceneOccurrenceRef, lines, box: finalBox, ...(erd ? { erd: true } : {}), ...(erd && result.erdLabels !== undefined ? { erdPill: true as const, erdPhone: result.fit.erdPhone } : {}), ...("leader" in placement ? { leader: placement.leader as readonly Vec2[] } : {}),
      ...(bundle === undefined ? {} : { title: bundle.title }),
      ...(chip === undefined ? {} : { bundle: labelScale === 1 ? chip : scaleChip(chip) }) });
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
  const strokeMetrics = sceneStrokeMetrics(isFlowDoc, input.metrics);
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
      const sizing = architecture
        ? { worldStroke: item.strokeWidthCss }
        : { neighborSpacing: computeNeighborArrivalSpacing(item.arrival, arrivalList) };
      const headInput = { cssSpec, cornerRadius, clearanceZoom, ...sizing };
      headInputs.set(edge.occurrence, headInput);
      const head = resolveConnectorHead({ ...headInput, points: edge.points });
      if (head !== undefined) {
        edges[item.edgeIdx] = { ...edge, head };
        bounds = bounds === undefined ? head.box : rectUnion(bounds, head.box);
      }
    }
  }
  for (const { node, inner, lineHeight, bottom } of pendingCutouts) {
    const left = node.rect.x + zoneInset;
    const width = Math.min(footerWidths.get(node.occurrence) ?? inner, inner);
    const slab = (pad: number) => {
      const y = bottom - lineHeight - pad;
      const height = r7Connectors
        ? Math.min(node.rect.y + node.rect.height, bottom + pad) - y
        : lineHeight + 2 * pad;
      return { x: left - pad, y, width: width + 2 * pad, height };
    };
    let pad = paintClearance + CONNECTOR_CUTOUT_SLACK;
    if (r7Connectors) {
      const r7CutoutPad = (width: number) => {
        const strokeRoom = margin + width / (2 * clearanceZoom);
        return Math.max(strokeRoom + CONNECTOR_CUTOUT_SLACK,
          margin + width / (2 * DEFAULT_MIN_READABLE_SCALE) + width / (2 * clearanceZoom) + 1.15);
      };
      // Compact footers reserve both overview and reading clearance until fit.
      if (!architecture || (node.presentation?.anatomy === "v2" && paintZoom === undefined)) {
        pad = r7CutoutPad(baseLinkStrokeWidth);
      }
      for (const edge of edges) {
        if (!edge.r7) continue;
        const edgePad = r7CutoutPad(connectorStrokeWidth(edge, input.metrics));
        if (edgePad <= pad) continue;
        const x = left - edgePad;
        const right = x + width + 2 * edgePad;
        const top = bottom - lineHeight - edgePad;
        const floor = Math.min(node.rect.y + node.rect.height, bottom + edgePad);
        if (edge.points.slice(1).some((point, i) => {
          const prev = edge.points[i]!;
          return Math.min(prev.x, point.x) <= right && x <= Math.max(prev.x, point.x)
            && Math.min(prev.y, point.y) <= floor && top <= Math.max(prev.y, point.y);
        })) pad = edgePad;
      }
    }
    connectorCutouts.push(slab(pad));
  }
  const hasVisibleAuthoredLegend = nodes.some((node) => node.presentation?.form === "legend");
  const effectiveLegendAnchor = input.legend ?? (isProcessDoc || isStateDoc || isArchimateDocument(input.document) ? "none" : r7Connectors ? "auto" : "right");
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
  ];
  const arrows = edges.flatMap(edge => edge.arrows.map(arrow => arrow.box));
  // Prefer on-route positions inside the stacked phone column.
  const clearLimit = result.fit.phone ? bounds : undefined;
  const pillPadding = margin / 2 * (overviewEdgeLabelSize ?? baseLabelSize) / DEFAULT_EDGE_LABEL_SIZE;
  let linkLabels: SceneLabelPlacement | undefined;
  if (placeLinkLabels && labels.length > 0) {
    // The shared parallel-channel solver can spread more than two lanes.
    const parallelChannel = architecture && edges.length > 2 && nodes.length === 2;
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
        combCarrier: edge.combCarrier,
        pairKey: endpoints.sort(byCodeUnit).join("|"),
        points: edge.points,
        strokeWidth: edge.r7 ? connectorStrokeWidth(edge, strokeMetrics) : 1.5,
        cornerRadius: edge.r7 ? cornerRadius : 0,
        ...(edge.r7 && (!architecture || parallelChannel) ? {} : { fixed: true as const }),
        ...(edge.head === undefined ? {} : { head: edge.head, headInput: headInputs.get(edge.occurrence)! }),
        ...(zone === undefined || routeBounds === undefined || !rectContainsRect(zone.rect, routeBounds)
          ? {} : { within: zone.rect }),
      };
    });
    // Link labels are placed on their own routes even in portrait: parallel
    // labelled links need their tracks spread before a pill fits on each one,
    // and the shared-lane shortcut of the wide path would hide that geometry.
    const shapes = [...labelBlockers, ...arrows, ...connectorCutouts];
    const placementOptions = {
      limit: clearLimit,
      routeSpacing: result.routeSpacing?.routeSpacing,
      nominalFrame: result.composition?.nominalAspect === undefined ? undefined : bounds,
    };
    // A live fold revisit reuses the layout. Reuse its pill geometry when
    // the paint zoom and all placement inputs still match.
    // Both live hosts tag their canvas measurer with the loaded font.
    // A font load can change the advances even if the seed boxes match.
    // Only automatic grids can add lanes. Keep retained views on their
    // layout routes so overview labels do not enlarge the fitted frame.
    const allowDetours = !result.componentFootprints && profile === "generic@2"
      && input.view === undefined && !result.composition && !parallelChannel;
    const content = result.componentFootprints ? nodes.filter(node =>
      node.kind !== "legend-key" && node.presentation?.form !== "legend")
      .reduce<Rect | undefined>((union, node) => union ? rectUnion(union, node.rect) : node.rect, undefined) : undefined;
    const key = JSON.stringify([labels, connectors, shapes, margin, pillPadding, placementOptions, liveMeasure?.version, allowDetours, content]);
    let memo = labelPlacementByLayout.get(result);
    if (memo === undefined) {
      memo = new Map();
      labelPlacementByLayout.set(result, memo);
    }
    linkLabels = memo.get(key);
    if (linkLabels === undefined) {
      linkLabels = architecture && !parallelChannel
        ? {
            // A measured callout is for retained routes. On an automatic grid
            // its leader would trigger the detour pass and bend a straight link.
            labels: placeArchitectureLabels(labels, connectors, shapes,
              (overviewEdgeLabelSize ?? baseLabelSize) / DEFAULT_EDGE_LABEL_SIZE,
              !!result.fit.narrowCards, !!result.composition, liveMeasure, false, result.componentFootprints || input.onRouteLabels === true,
              liveMeasure !== undefined && !allowDetours, content, undefined,
              nodes.filter(node => node.kind === "card" || node.collapsed).map(node => node.rect),
              nodes.filter(node => node.kind === "zone" && !node.collapsed && node.presentation?.form !== "legend").map(node => node.rect)),
            rerouted: new Map(),
          }
        : placeSceneLinkLabels(labels, connectors, shapes, margin, pillPadding, placementOptions);
      // On automatic generic@2 grids a crowded label can use a new lane. Keep
      // the other pills and their routes fixed while trying that detour.
      if (allowDetours) {
        const seated = linkLabels.labels;
        const pending = seated.filter(label => label.leader && !label.bundle);
        if (pending.length) {
          const ids = new Set(pending.map(label => label.occurrence));
          const obstacles = [...shapes, ...seated.filter(label => !ids.has(label.occurrence)).map(label => label.box)];
          const retry = placeSceneLinkLabels(pending, connectors.map(({ fixed: _fixed, ...link }) =>
            ids.has(link.occurrence) ? link : { ...link, fixed: true as const }), obstacles, margin, 0, placementOptions);
          const placed = new Map(retry.labels.map(label => [label.occurrence, label]));
          linkLabels = { labels: seated.map(label => placed.get(label.occurrence) ?? label), rerouted: retry.rerouted };
        }
      }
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
  const worldStroke = (edge: SceneEdgeModel) => connectorStrokeWidth(edge, strokeMetrics);
  const routeExtraMargin = (edge: SceneEdgeModel) => edge.r7
    ? Math.max(0, worldStroke(edge) - baseLinkStrokeWidth) / (2 * clearanceZoom)
    : 0;
  const sampleEdge = (edge: SceneEdgeModel, radius = cornerRadius) =>
    paintedConnectorPoints(edge.points, radius, edge.head?.pullbackWorld);
  const edgePaint = (edge: SceneEdgeModel) => edge.r7 ? sampleEdge(edge) : edge.points;
  const labelRoute = (edge: SceneEdgeModel, repair: boolean) => ({
    occurrence: edge.occurrence,
    points: edge.points,
    paintPoints: repair && !edge.r7 ? sampleEdge(edge, 0) : edgePaint(edge),
    extraMargin: repair ? (edge.r7 ? worldStroke(edge) / 2 : 0.75 / clearanceZoom) : routeExtraMargin(edge),
  });
  const edgeByOcc = new Map(edges.map(edge => [edge.occurrence, edge]));
  const heads = arrows.concat(edges.flatMap(connectorHeadBoxes));
  const allBlockers = [...labelBlockers, ...heads];
  // A planned pill is final geometry: an ERD pill (DESIGN-r2 §6.1), and a flow
  // whose layout anchored its own pills on their edge (wrapped process), both
  // keep the layout's boxes, since the paint-time clearing would push them
  // aside. The ERD plan wins over link placement; a process doc places none.
  const keepsPlannedPills = erd && result.erdLabels !== undefined;
  const keepsAnchoredPills = isProcessDoc && result.labelBoxes !== undefined;
  const cleared = keepsPlannedPills
    ? labels
    : linkLabels?.labels ?? (keepsAnchoredPills ? labels : result.fit.narrowCards
    ? attachPortraitLabels(labels, edges.map(edge => labelRoute(edge, false)),
      allBlockers, paintClearance, cornerRadius, bounds)
    : clearSceneLabels(labels, edges.map(edge => edge.points), allBlockers, paintClearance,
      r7Connectors ? cornerRadius : 0, r7Connectors ? edges.map(routeExtraMargin) : undefined, clearLimit));
  const captionLabels = captions.size
    ? archimateCaptions(captions, edges, nodes, cleared, edgeLabelMeasure, labelScale, cornerRadius)
    : [];
  const captionSet = new Set(captionLabels);
  const rawClearedLabels = captionLabels.length > 0 ? [...cleared, ...captionLabels] : cleared;
  // DS-1C: seat every regular edge label ON its route polyline, centred on
  // the segment it labels, with no leader line pushing it off to the side.
  // ERD planned pills, process anchored pills, bundles, and ArchiMate
  // specialization captions keep their authored placement.
  let clearedLabels = (() => {
    if (result.componentFootprints || input.onRouteLabels !== true || keepsPlannedPills || keepsAnchoredPills) return rawClearedLabels;
    const painted = new Map<SceneOccurrenceRef, readonly Vec2[]>();
    const paintedOf = (e: SceneEdgeModel) => {
      let p = painted.get(e.occurrence);
      if (!p) painted.set(e.occurrence, p = edgePaint(e));
      return p;
    };
    const overlap = (a: Rect, b: Rect, pad = 0) =>
      Math.max(0, intervalOverlap(a.x, a.x + a.width, b.x, b.x + b.width) + 2 * pad)
      * Math.max(0, intervalOverlap(a.y, a.y + a.height, b.y, b.y + b.height) + 2 * pad);
    const overlapPenalty = (box: Rect, obstacles: readonly Rect[], padding: number, penalty: number, cost: number) => {
      for (const blocker of obstacles) {
        const area = overlap(box, blocker, padding);
        if (area > 0) cost += penalty + area * 10;
      }
      return cost;
    };
    const crossesOf = (box: Rect, own: SceneOccurrenceRef) => edges.filter(edge => {
      if (edge.occurrence === own) return false;
      const points = paintedOf(edge);
      return points.length > 1 && polylineIntersectsRect(points, box, 1);
    }).length;
    const taken: Rect[] = [];
    const results = new Array<SceneLabelModel>(rawClearedLabels.length);
    const toPlace: number[] = [];
    rawClearedLabels.forEach((label, idx) => {
      const edge = edgeByOcc.get(label.occurrence);
      if (label.bundle !== undefined || label.erdPill || captionSet.has(label) || !edge || edge.points.length < 2) {
        results[idx] = label;
        return;
      }
      const { box } = label;
      const clean = !label.leader
        && distanceToPolyline(rectCenter(box), paintedOf(edge)) <= 1
        && allBlockers.every(b => !overlap(box, b, 1))
        && taken.every(o => !overlap(box, o, 6))
        && !crossesOf(box, label.occurrence);
      if (clean) { taken.push(box); results[idx] = { ...label, onRoute: true }; }
      else toPlace.push(idx);
    });
    toPlace.sort((ia, ib) => polylineLength(paintedOf(edgeByOcc.get(rawClearedLabels[ia]!.occurrence)!)) - polylineLength(paintedOf(edgeByOcc.get(rawClearedLabels[ib]!.occurrence)!)) || ia - ib);
    for (const idx of toPlace) {
      const label = rawClearedLabels[idx]!;
      const pts = paintedOf(edgeByOcc.get(label.occurrence)!);
      const { width, height } = label.box;
      let bestBox = label.box, bestScore = Infinity;
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1]!, b = pts[i]!, len = segmentDistance(a, b);
        if (len < 1) continue;
        const h = Math.abs(a.y - b.y) < 0.01, v = Math.abs(a.x - b.x) < 0.01;
        const span = h ? width : v ? height : Math.hypot(width, height);
        const fracs = new Set([0.5]);
        if (len > 20) {
          const steps = clamp(Math.ceil(len / 32), 4, 32);
          for (let k = 1; k < steps; k += 1) fracs.add(k / steps);
          if (span + 16 < len) fracs.add((span / 2 + 8) / len).add(1 - (span / 2 + 8) / len);
          const blocked: [number, number][] = [];
          if (h || v) {
            const start = h ? a.x : a.y, end = h ? b.x : b.y;
            const axis = h ? a.y : a.x;
            const across = (h ? height : width) / 2;
            for (const blocker of allBlockers) {
              const near = h ? blocker.y : blocker.x;
              if (axis <= near - across - 1 || axis >= near + (h ? blocker.height : blocker.width) + across + 1) continue;
              const offset = h ? blocker.x : blocker.y;
              const lo = offset - span / 2 - 1, hi = offset + (h ? blocker.width : blocker.height) + span / 2 + 1;
              if (Math.max(lo, Math.min(start, end)) >= Math.min(hi, Math.max(start, end))) continue;
              const t0 = (lo - start) / (end - start), t1 = (hi - start) / (end - start);
              blocked.push([Math.max(0, Math.min(t0, t1)), Math.min(1, Math.max(t0, t1))]);
            }
          }
          let cur = 0;
          for (const [lo, hi] of blocked.sort((u, v) => u[0] - v[0])) {
            if (lo > cur + 0.01) fracs.add((cur + lo) / 2);
            cur = Math.max(cur, hi);
          }
          if (cur < 0.99) fracs.add((cur + 1) / 2);
        }
        for (const t of fracs) {
          const cand = centeredLabelBox({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, label.box);
          let score = Math.abs(t - 0.5) * 40 - Math.min(len, 400) * 0.05 + (h || v ? 0 : 200) + (v && width > height * 2 ? 20 : 0) + Math.max(0, span - len) * 4;
          score = overlapPenalty(cand, allBlockers, 1, 500_000, score);
          score = overlapPenalty(cand, taken, 6, 200_000, score);
          const cr = crossesOf(cand, label.occurrence);
          if (cr > 0) score += 25_000 + cr * 5_000;
          if (score < bestScore) { bestScore = score; bestBox = cand; }
        }
      }
      taken.push(bestBox);
      const { leader: _l, ...rest } = label;
      results[idx] = { ...rest, box: bestBox, onRoute: true };
    }
    return results;
  })();
  // The original placement already keys the routes and blockers. Repair also
  // depends on the paint zoom and the measurer, even if its seed boxes match.
  const placement = clearedLabels === linkLabels?.labels ? linkLabels : undefined;
  const repairKey = `${clearanceZoom}/${labelScale}/${input.metrics?.bundleLabelMaxWidth}`;
  const cachedRepair = placement?.repair;
  if (wholeWords && cachedRepair?.key === repairKey && cachedRepair.measure === input.measureLines) {
    clearedLabels = cachedRepair.labels;
  } else if (wholeWords && clearedLabels.length > 0) {
    const repairMeasure = architecture && !liveMeasure
      ? scaleEdgeLabelMeasurer(pinnedArchitectureLabelMeasure, effectiveInputLabelSize)
      : edgeLabelMeasure;
    const routes = edges.map(edge => ({
      ...labelRoute(edge, true),
      combCarrier: edge.combCarrier,
      // Enlarged overview pills can exhaust clearance on fixed routes even
      // on wide cards. Keep the initial gap to the pill's own connector.
      leaderClearance: edge.r7 && !result.fit.narrowCards
        && (margin * clearanceZoom >= 1.25 || (liveMeasure && overviewEdgeLabelSize === undefined)) ? margin : undefined,
    }));
    const shapes = [...allBlockers, ...connectorCutouts];
    // Legacy SVG markers do not have a scene head box. Reserve the marker
    // envelope when moving a pill, without changing the original placement.
    // The marker's farthest vertex is 1.05 × hypot(9, 5) units from the dock.
    if (!r7Connectors) for (const edge of edges) {
      if (edge.arrowhead !== "none" && !edge.directed && !edge.markers) {
        shapes.push(padRect({ ...edge.points.at(-1)!, width: 0, height: 0 }, 11));
      }
    }
    const maxWidth = nodes.reduce((width, node) =>
      node.kind === "card" || node.collapsed ? Math.min(width, 1.2 * node.rect.width) : width, Infinity);
    const target = Math.max(1, (maxWidth - 8) / labelScale);
    const widths = [Math.min(EDGE_LABEL_ALLOCATION, target), 400, 320, 280, 240, 196, 160, 132, 108, 84, 66, 52, 40];
    const rank = (choice: SceneLabelModel) => (choice.box.width <= maxWidth ? 0 : 2) + Number(choice.lines.length > 3);
    const repairs = clearedLabels.map(label => {
      const route = routes.find(other => other.occurrence === label.occurrence);
      const bundle = result.edgeBundles?.[label.occurrence];
      const text = label.bundle?.header ?? labelInfo.get(label.occurrence)?.text ?? captions.get(label.occurrence)?.label;
      if (!route || !text) return undefined;
      const brokenLeader = (typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__) && liveMeasure && label.leader && blockedLabelLeader(label.leader, route, routes,
        [...shapes, ...clearedLabels.filter(other => other !== label).map(other => other.box)], clearanceZoom);
      const { onRoute: _onRoute, leader: _leader, ...plain } = label;
      if (bundle?.relations && label.bundle?.groups.length) {
        const split = bundle.relations.some((row, index) =>
          !preservesEdgeLabelWords(row, label.bundle!.groups[index]?.lines ?? []));
        if (!split) return undefined;
        const chip = measureBundleLabel(bundle.relations, edgeLabelMeasure, input.metrics?.bundleLabelMaxWidth, bundle.members.length);
        return { route, split, choices: [{ ...plain, lines: chip.layout.lines, bundle: scaleChip(chip), box: { ...label.box, width: chip.layout.width * labelScale, height: chip.layout.height * labelScale } }] };
      }
      const split = !preservesEdgeLabelWords(text, label.lines)
        && label.lines.join("").replace(/\s+/gu, "") === text.replace(/\s+/gu, "");
      const tooWide = (typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__) && liveMeasure && architecture && label.lines.length === 1
        && label.box.width > maxWidth && /[\s·/_.-]\S/u.test(text);
      if (!split && !brokenLeader && !tooWide) return undefined;
      const choices = edgeLabelWraps(text, widths, 3, repairMeasure, true).map(layout => ({
        ...plain, lines: layout.lines, repaired: true as const,
        box: { ...label.box, width: layout.width * labelScale + 8, height: layout.height * labelScale + 6 },
      }));
      const tier = Math.min(...choices.map(rank));
      // Rewrapping an oversized pill must preserve clearance even when
      // the overview uses a smaller gap to the pill's own connector.
      const requireCalloutClearance = tooWide && !result.fit.narrowCards && edgeByOcc.get(label.occurrence)?.r7 === true;
      return { route, split: split || tooWide, requireCalloutClearance, choices: choices.filter(choice => rank(choice) === tier)
        .sort((a, b) => a.lines.length - b.lines.length) };
    });
    const footprint = (label: SceneLabelModel) => label.leader
      ? [label.box, expandRect(rectFromPoints(label.leader)!, 0.25)] : [label.box];
    const original = clearedLabels.map(footprint);
    const retained = input.view !== undefined || result.composition !== undefined;
    const seatLabels = (reserve: boolean) => {
      const occupied = original.map((parts, i) => reserve || !repairs[i] ? parts : []);
      return clearedLabels.map((label, i) => {
        const repair = repairs[i];
        if (!repair) return label;
        occupied[i] = [];
        const originalLeaderLength = label.leader && polylineLength(label.leader) * clearanceZoom;
        const candidate = placeFixedRouteLabel<SceneLabelModel>(repair.choices, repair.route, routes,
          shapes.concat(occupied.flat()), clearanceZoom, cornerRadius, margin,
          heads.concat(occupied.flatMap(parts => parts.slice(0, 1))),
          repair.split && retained, !liveMeasure || repair.split ? undefined : originalLeaderLength ?? 0,
          repair.requireCalloutClearance, originalLeaderLength);
        const placed = candidate ?? label;
        occupied[i] = footprint(placed);
        return placed;
      });
    };
    const moved = seatLabels(!retained);
    // A retained drawing can reuse all of its preferred seats if no refused
    // pill needs its old space. Automatic grids reserve it from the outset.
    const changes = retained ? moved.flatMap((label, i) => label === clearedLabels[i] ? [] : footprint(label)) : [];
    const needsRetry = retained && original.some((parts, i) => repairs[i] && moved[i] === clearedLabels[i]
      && parts.some(part => changes.some(box => rectsIntersect(part, box))));
    clearedLabels = needsRetry ? seatLabels(true) : moved;
    if (placement) placement.repair = { key: repairKey, measure: input.measureLines, labels: clearedLabels };
  }
  if (result.fit.narrowCards) {
    // On r7, opaque pills already paint above the SVG connector layer. Omit
    // the mask cutout when a zoomed pill covers enough of any painted edge
    // that the remaining exposed stroke would drop near the visibility floor.
    const paintedEdges = linkLabels && !architecture ? edges.map(edge => {
      const painted = sampleEdge(edge);
      return { painted, total: polylineLength(painted) };
    }) : [];
    const hidesTooMuch = (box: Rect) => paintedEdges.some(({ painted, total }) => {
      const covered = polylineLength(painted, box);
      return covered > 0 && (covered >= total * 0.30 || total - covered < Math.min(22, total * 0.65));
    });
    for (const label of clearedLabels) {
      if (label.leader === undefined && !hidesTooMuch(label.box)) connectorCutouts.push(label.box);
    }
  }
  const clearedLabelBoxes = clearedLabels.map(({ box }) => padRect(box, margin));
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
  const authoredLegendTitle = nodes.find((node) => node.presentation?.form === "legend")?.presentation?.text.title;
  const legendHint = legendTitleLanguage(input.legendTitle) ?? legendTitleLanguage(authoredLegendTitle);
  const legendLocale = explicitLocale ?? legendHint ?? locale ?? "en";
  const entityMarks = r7Connectors
    ? collectLegendEntityMarks(nodes, resolved.presentation, legendLocale, input.legendMarks)
    : [];
  const legendOptions = {
    edges, measureLines: input.measureLines, entityMarks, locale: legendLocale,
    ...defined({ title: input.legendTitle, labels: input.legendLabels, fontSize: effectiveInputLabelSize }),
  };
  const authoredCombinedMeasure = r7Connectors && hasVisibleAuthoredLegend
    ? measureSceneLinkLegend(legendOptions) : undefined;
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
          const topOffset = maxKeyRelBottom + authoredCombinedMeasure.headerGap + authoredCombinedMeasure.rowGap;
          const adjustRow = <T extends { rowY: number }>(row: T) => ({
            ...row, rowY: row.rowY - authoredCombinedMeasure.padding - authoredCombinedMeasure.headerHeight - authoredCombinedMeasure.headerGap,
          });
          return {
            ...node,
            combinedLegend: {
              entries: authoredCombinedMeasure.entries.map(adjustRow),
              ...(authoredCombinedMeasure.entityMarks === undefined
                ? {}
                : {
                    entityMarks: authoredCombinedMeasure.entityMarks.map(adjustRow),
                  }),
              padding: containerInset,
              ...legendRowMetrics(authoredCombinedMeasure),
              topOffset,
            },
          };
        });
  const useCornerLegend = result.componentFootprints && effectiveLegendAnchor === "auto";
  let linkLegend = hasVisibleAuthoredLegend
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
          ...legendOptions,
          contentBounds: bounds,
          nodes: nodes.map((n) => n.rect),
          labelBoxes: clearedLabelBoxes,
          anchor: effectiveLegendAnchor,
          includeArchimate: input.legend !== undefined,
        });
  if (useCornerLegend && linkLegend && bounds) {
    const measured = { ...linkLegend, width: linkLegend.rect.width, height: linkLegend.rect.height };
    const pocket = cornerLegendRect(measured, bounds, nodes.map(node => node.rect), clearedLabelBoxes,
      edges.map(edge => edge.points), result.fit.narrowCards ? 9 / 16 : 16 / 9);
    linkLegend = placeSceneLinkLegend(measured, "pocket", bounds, pocket);
  }
  // Keep an expanded automatic key at the top. An open portrait
  // drawing can scroll, so put the key outside its functional column.
  if (!useCornerLegend && automatic && labels.length > 0 && effectiveLegendAnchor === "auto" && collapsed.size === 0 && bounds &&
      linkLegend?.anchor === "pocket" && (result.fit.narrowCards || linkLegend.rect.y > bounds.y)) {
    linkLegend = placeSceneLinkLegend({ ...linkLegend, width: linkLegend.rect.width, height: linkLegend.rect.height }, "right", bounds);
  }
  // Use the measured frame, even with a pinned layout or in full screen.
  // The legend is a sibling of the camera and must stay out of every fit pass.
  if (!useCornerLegend && linkLegend && narrowFrame && (phoneLegendsBelowFrame === "all" || phoneLegendsBelowFrame === "links")) {
    linkLegend = { ...linkLegend, anchor: "bottom", belowFrame: true };
  } else if (linkLegend !== undefined) {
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
        const swatch = processCategorySwatches.get(category) ?? getProfilePainter("process").processCategorySlotSwatch(idx);
        return {
          category,
          label,
          fill: swatch.fill,
          stroke: swatch.stroke,
          rowY: padding + headerHeight + headerGap + idx * (rowHeight + rowGap),
          rowHeight,
        };
      });
      const belowFrame = narrowFrame && (phoneLegendsBelowFrame === "all" || phoneLegendsBelowFrame === "roles");
      processLegend = {
        title: legendLocale === "fr" ? "Rôles" : "Roles",
        rect,
        anchor: belowFrame ? "bottom" : "right",
        ...(belowFrame ? { belowFrame: true } : {}),
        entries,
        padding,
        headerHeight,
        headerGap,
        rowHeight,
        rowGap,
        swatchWidth,
        swatchHeight,
        swatchGap,
        fontSize,
      };
      if (!belowFrame) bounds = rectUnion(bounds, rect);
    }
  }
  if (bounds !== undefined) {
    const x = Math.floor(bounds.x * 64) / 64, y = Math.floor(bounds.y * 64) / 64;
    bounds = { x, y, width: Math.ceil((bounds.x + bounds.width) * 64) / 64 - x, height: Math.ceil((bounds.y + bounds.height) * 64) / 64 - y };
  }
  const paintedLabels = clearedLabels.map(label => {
    const edge = edgeByOcc.get(label.occurrence);
    if (!edge || label.bundle || !(r7Connectors || isFlowDoc || label.erd || edge.archimate)) return label;
    const pill = {
      ...sceneConnectorPaint(edge, isFlowDoc, strokeMetrics),
      // The legacy label surface and text stay white and navy in both modes.
      ...(label.erd || edge.archimate ? {
        surface: "var(--st-semantic-surface-default, #ffffff)",
        text: "var(--st-semantic-text-primary, #172033)",
      } : {}),
    };
    if (!architecture || !edge.r7) return { ...label, pill };
    const text = labelInfo.get(label.occurrence)?.text ?? "";
    let offset = 0;
    const spaceBefore = label.lines.map(line => {
      const start = text.indexOf(line, offset);
      const space = start > offset && /\s/.test(text.slice(offset, start));
      if (start >= 0) offset = start + line.length;
      return space;
    });
    return { ...label, spaceBefore, pill };
  });
  const nodeTargets = finalNodes.filter((node) => Object.values(flowEnds).some((ends) => ends.some((id) => id === node.occurrence || (flowAncestors[id] ?? []).includes(node.occurrence)))).map((node) => ({ occurrence: node.occurrence, entity: node.entity, anchor: { x: node.rect.x, y: node.rect.y } }));
  return {
    badges, flows, flowTargets, nodeTargets, flowEnds, flowRepresentatives, flowAncestors,
    flowSummaryLabels: Object.fromEntries(Object.entries(view.summaryLabels ?? {}).map(([id,definition]) => [id,definition.label])),
    contentSize: sceneContentSize(result),
    nodes: finalNodes,
    edges,
    labels: paintedLabels,
    ...(overviewEdgeLabelSize === undefined ? {} : { overviewEdgeLabelSize }),
    r7Connectors,
    ...(isFlowDoc ? { processConnectors: true as const } : {}),
    connectorCutouts,
    ...(linkLegend === undefined ? {} : { linkLegend }),
    ...(locale === undefined ? {} : { locale }),
    ...(legendLocale === "fr" || locale === "fr" ? { legendLanguage: legendLocale } : {}),
    ...(processLegend === undefined ? {} : { processLegend }),
    ...(bounds === undefined ? {} : { bounds }),
    orientations: result.orientations ?? {},
  };
}

function labelForType(labels: Readonly<Record<string, string>> | undefined, type: string): string | undefined {
  return labels !== undefined && Object.hasOwn(labels, type) ? labels[type] : undefined;
}

/** Full presentation text retained alongside the textual relations (A14, DE-1b). */
export function sceneTextRows(
  scene: SceneModel,
  document: SceneDocument,
  labels?: Pick<Partial<DiagramSceneFigureLabels>, "contains" | "relationTypes" | "archimateRelationshipTypes" | "archimateRelationship">,
): readonly string[] {
  const defaults = resolveSceneLabels(scene.locale);
  const containsLabel = labels?.contains ?? defaults.contains;
  const rows = scene.nodes.map(node => Object.values(node.presentation?.text ?? {}).filter(Boolean).join(" · "));
  for (const relation of Object.values(document.relations)) {
    const names = relation.endpoints.map(end => { const value = document.entities[end.target]?.attributes["name"]; return value?.kind === "text" ? String(value.value) : end.target; });
    const explicit = edgeLabelOf(document, relation.id);
    // W1-28: only replace the literal "contains" relation type so refined
    // containment subtypes (e.g. "owns" with baseType "contains") keep their name.
    const fallback = relation.profile === "archimate@2"
      ? labelForType(labels?.archimateRelationshipTypes, relation.type) ?? labelForType(defaults.archimateRelationshipTypes, relation.type)
        ?? labels?.archimateRelationship ?? defaults.archimateRelationship ?? relation.type
      : relation.type === "contains"
        ? containsLabel
        : (relation.profile === "generic@2" ? labelForType(labels?.relationTypes, relation.type) ?? labelForType(defaults.relationTypes, relation.type) : undefined) ?? relation.type;
    rows.push(names.join(" → ") + " · " + (explicit ?? fallback));
  }
  return rows;
}

/* ───────────────────────────── camera ───────────────────────────── */

export interface SceneCameraInput {
  readonly bounds?: Rect;
  readonly viewWidth: number;
  readonly portrait?: boolean;
  readonly architecture?: boolean;
  readonly narrowFrame?: boolean;
  readonly windowHeight: number;
  readonly viewHeight?: number;
  readonly scrollbarHeight?: number;
  readonly maxDisplayScale?: number;
  readonly minReadableScale?: number;
  readonly unconstrained?: boolean;
  /** DS-1 Portrait 9:16 zoom-out mode: fit full width with no phone floor clamp. */
  readonly fitFullWidth?: boolean;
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
  viewport: SceneViewport,
  isProcess: boolean,
): SceneModel {
  // The width-only fast path is only valid when no height constraint
  // shapes the fit: take it only when the real fit zoom (every viewport
  // parameter applied) equals the width-only fit zoom (portrait width
  // fit with default caps and floors). Height-constrained, window-capped
  // or fit-to-window viewports take the full sceneFit path below.
  const fitBounds = { x: 0, y: 0, width: result.fit.width, height: result.fit.height };
  const widthOnlyZoom = result.componentFootprints && result.fit.narrowCards
    ? sceneFit({ bounds: fitBounds, viewWidth: viewport.viewWidth, windowHeight: viewport.windowHeight,
      portrait: true, ...defined({ architecture: viewport.architecture, narrowFrame: viewport.narrowFrame }) }).zoom
    : undefined;
  const realFitZoom = widthOnlyZoom !== undefined && viewport.viewHeight === undefined && viewport.fitToWindow !== true
    ? sceneFit({ bounds: fitBounds, ...viewport }).zoom : undefined;
  if (widthOnlyZoom !== undefined && realFitZoom === widthOnlyZoom) {
    // World strokes and heads are fixed. Only repaint if an exterior
    // label has expanded the measured width past the reading floor.
    const zoom = Math.min(result.fit.zoom, viewport.viewWidth / (result.fit.width + 4));
    const scene = resolveSceneAtZoom(result, input, zoom, viewport.viewWidth, viewport.phoneLegendsBelowFrame);
    const painted = scene.bounds && viewport.viewWidth / (scene.bounds.width + 4);
    const size = scene.overviewEdgeLabelSize ?? input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
    return painted && painted < zoom && painted * size < MIN_EDGE_LABEL_CSS_PX
      ? resolveSceneAtZoom(result, input, painted, viewport.viewWidth, viewport.phoneLegendsBelowFrame) : scene;
  }
  let scene = resolveScene(result, input, viewport);
  // Bounded loop mirroring the fitToWindow pass in resolveScene.
  if (scene.r7Connectors && !isProcess) {
    const labelSize = input.metrics?.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE;
    let paintZoom = Math.max(LABEL_CLEARANCE_REFERENCE_SCALE, MIN_EDGE_LABEL_CSS_PX / labelSize);
    for (let pass = 0; pass < 4 && scene.bounds !== undefined; pass += 1) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...viewport });
      if (!(zoom > 0 && zoom < paintZoom)) break;
      paintZoom = zoom;
      scene = resolveSceneAtZoom(result, input, paintZoom, viewport.viewWidth, viewport.phoneLegendsBelowFrame);
    }
    // Above the reference, one paint-zoom pass sizes heads and clearances to
    // the spec CSS px (13.5 pullback, 14.8 length) instead of keeping the
    // conservative reference oversize. Single pass: shrinking the world
    // clearances only ever shrinks the bounds, so the final fit stays within
    // a few percent of the zoom the heads were sized at.
    if (scene.bounds !== undefined) {
      const { zoom } = sceneFit({ bounds: scene.bounds, ...viewport });
      if (zoom > LABEL_CLEARANCE_REFERENCE_SCALE + 1e-9) {
        scene = resolveSceneAtZoom(result, input, zoom, viewport.viewWidth, viewport.phoneLegendsBelowFrame);
      }
    }
  }
  return scene;
}

/** §5.1 / BF-2 fit of the scene bounds, as `cameraFit` computes it on the `FIT_QUANTUM` grid. */
export function sceneFit(input: SceneCameraInput): CameraFit {
  return cameraFit({ ...input, zoomQuantum: FIT_QUANTUM });
}

export function sceneViewportFit(input: SceneCameraInput, clientWidth: number | undefined, scrollbarHeight: number, legendBelow: boolean) {
  // Fit the full frame first. Scrollbars left by a user zoom must not
  // keep the next fit at the readability floor.
  const frame = sceneFit(input);
  if (!frame.pans) return { fit: frame, height: frame.fitHeight };
  const fit = sceneFit({
    ...input,
    viewWidth: clientWidth ?? input.viewWidth,
    scrollbarHeight,
    // Keep the frame's height when accounting for its own vertical bar.
    // Otherwise the page legend moves and can repeatedly toggle the page
    // scrollbar, which changes the available width for the next fit.
    ...(legendBelow ? { viewHeight: frame.fitHeight } : {}),
  });
  return { fit, height: fit.fitHeight + scrollbarHeight };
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
declare const __ST_FOCUS_DOSSIER__: boolean;
const sceneProfiles = [
  generic2Profile,
  archimate2Profile,
  // The dossier's source validator excludes UML before layout.
  ...(typeof __ST_FOCUS_DOSSIER__ === "undefined" || !__ST_FOCUS_DOSSIER__ ? [uml2Profile] : []),
  erdProfile,
  processProfile,
  dataflowProfile,
  sequenceProfile,
  stateProfile,
];
export const shippedSceneRegistry: LayoutOptions["registry"] = createProfileRegistry(sceneProfiles);

let cachedSceneBindings: NonNullable<LayoutOptions["bindings"]> | undefined;

/** Non-`generic@1` verified executor bindings, computed lazily on first `rows` access. */
export const shippedSceneBindings: NonNullable<LayoutOptions["bindings"]> = {
  schemaVersion: "1",
  get rows() {
    if (cachedSceneBindings === undefined) {
      // Bind only this bridge's declared profiles. Pulling in the full
      // shipped table also bundles unrelated profiles in Focus.
      cachedSceneBindings = embeddedExecutorBindings(sceneProfiles);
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
