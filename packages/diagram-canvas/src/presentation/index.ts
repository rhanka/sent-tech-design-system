export { renderSceneSvg, type RenderSceneSvgOptions } from "./renderSceneSvg.js";
export {
  combUniqueBranchPoints,
  containsSvgAnchor,
  defaultEdgeExternalMarkPlacementFromPoints,
  defaultExternalMarkPlacement,
  DIAGRAM_LINK_FOCUS_CSS,
  diagramLinksEqual,
  escapeLinkXml,
  nextSvgInstanceIdPrefix,
  renderExternalLinkMark,
  renderLinkedArchimateSparxCard,
  renderLinkedSceneSvg,
  renderLinkedSequenceSvg,
  resolveDiagramSceneLinks,
  svgIdPrefixOf,
  validateDiagramHref,
  validateDiagramLink,
  wrapSvgEdgeWithLink,
  wrapSvgNodeWithLink,
  type DiagramEntityLink,
  type DiagramLinkMap,
  type DiagramLinkPolicy,
  type DiagramLinksInput,
  type DiagramSceneLinks,
  type EdgeExternalMarkOptions,
  type ExternalMarkPlacement,
  type LinkedArchimateSparxNodeInput,
  type RenderLinkedSceneSvgOptions,
  type RenderLinkedSequenceSvgOptions,
  type ResolvedDiagramSceneLinks,
  type WrapSvgEdgeOptions,
  type WrapSvgNodeOptions,
} from "./linkedSceneSvg.js";
export {
  ARROW_DIRECTION_CONVENTION,
  DEFAULT_ZONE_TAG_ACRONYM_ALLOWLIST,
  isOpaqueAcronymZoneTag,
  lintArrowDirection,
  lintDiagramConventions,
  lintZoneTagAcronyms,
  type ArrowDirectionEdgeInput,
  type DiagramConventionLintOptions,
  type LintArrowDirectionInput,
  type LintDiagramConventionsInput,
  type LintZoneTagAcronymsInput,
  type ZoneTagLintEntry,
} from "../layout/conventions.js";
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
import {
  renderCardSvg,
  renderCardSvgFromPresentation,
  projectCardProps,
  type CardSvgResult,
} from "./renderCardSvg.js";
import {
  renderZoneSvg,
  renderZoneSvgFromPresentation,
  projectZoneProps,
  zoneContent,
  type ZoneSvgResult,
} from "./renderZoneSvg.js";
import {
  cardLineMeasurer,
  type CardLineLayout,
  type CardMeasureRequest,
} from "./diagramCardModel.js";
import type {
  CardDiagnostic,
  CardLayout,
  CardLineMeasure,
  CardPresentationInput,
  DiagramCardProps,
  DiagramGlyphPaths,
} from "./renderCardSvg.js";
import type {
  DiagramZoneProps,
  ZoneChildSpec,
  ZoneDiagnostic,
  ZoneLayout,
  ZonePresentationInput,
} from "./diagramCardModel.js";

export { renderCardSvg, renderCardSvgFromPresentation, projectCardProps };
export { renderZoneSvg, renderZoneSvgFromPresentation, projectZoneProps, zoneContent };
export {
  DIAGRAM_TONE_DEFAULTS,
  DIAGRAM_TONE_SLOTS,
  diagramToneCssDefaults,
  resolveCategoryTokenToPaint,
  resolveDirectDiagramTone,
  resolveSlotFromToken,
  type DiagramTonePaint,
  type DiagramToneSlot,
  type DiagramToneSlotDefaults,
} from "./categoryTone.js";
/**
 * The canvas `LineMeasurer` bridge (diagram-canvas `MeasureRequest` shape):
 * pass `cardLineMeasurer()` straight as the injected measurer. Exported
 * through this subpath so hosts never reach into the barrel.
 */
export { cardLineMeasurer };
export type { CardSvgResult, ZoneSvgResult };
export type {
  CardDiagnostic,
  CardLayout,
  CardLineLayout,
  CardLineMeasure,
  CardMeasureRequest,
  CardPresentationInput,
  DiagramCardProps,
  DiagramGlyphPaths,
};
export type {
  DiagramZoneProps,
  ZoneChildSpec,
  ZoneDiagnostic,
  ZoneLayout,
  ZonePresentationInput,
};

export { ERD_GEOMETRY, measureErdCard, renderErdCardSvg, erdMarkerGeometry, renderErdMarkerSvg, renderErdTable } from "./erd.js";
export type { ErdCard, ErdRow, ErdMarker } from "./erd.js";
export { PROCESS_BOX_GEOMETRY, measureProcessBox, renderDataFlowTable, renderProcessBoxSvg, renderProcessTable } from "./process.js";
export type { ProcessBoxModel, ProcessBoxVariant } from "./process.js";
export {
  measureState,
  renderStateBoxSvg,
  renderStateTable,
  stateTransitionLabel,
  STATE_BOX_GEOMETRY,
} from "./lifecycle.js";
export type { StateBoxModel, StateBoxVariant } from "./lifecycle.js";
export { measureArchimateBox, renderArchimateNodeSvg, renderArchimateTable } from "./archimate.js";
export type { ArchimateBox, ArchimateBoxOptions } from "./archimate.js";
export {
  ARCHIMATE_LINE_PATTERNS,
  ARCHIMATE_RELATION_STYLES,
  ARCHIMATE_SPARX_GEOMETRY,
  archimateEntityOf,
  archimateLinkDecoration,
  archimatePolyPath,
  archimateRelationOf,
  archimateTextOverflow,
  archimateZoneTab,
  renderArchimateEdgeSvg,
  renderArchimateHeadLayer,
  renderArchimateShaftLayer,
  renderArchimateShaftSvg,
  renderArchimateShaftsByOccurrence,
  renderArchimateSparxCard,
} from "./archimate-sparx.js";
export { ARCHIMATE_LEGIBLE_PX, ARCHIMATE_SHEET_MIN_GAP, ARCHIMATE_SHEET_SCALE, archimateLegibleType, fitArchimateSheet, routeArchimateSheet } from "./archimate-sheet.js";
export type {
  ArchimateSheetCard,
  ArchimateSheetCrowdedSide,
  ArchimateSheetFit,
  ArchimateSheetFitInput,
  ArchimateSheetRelation,
  ArchimateSheetRouteInput,
  ArchimateSheetRoutes,
} from "./archimate-sheet.js";
export type {
  ArchimateEdgeDiagnostic,
  ArchimateEdgePaint,
  ArchimateHeadKind,
  ArchimateLinkDecoration,
  ArchimateRelationSpec,
  ArchimateRelationStyle,
  ArchimateSparxNodeInput,
  ArchimateSparxText,
  ArchimateSparxType,
  ArchimateTextOverflow,
  ArchimateTextSlot,
} from "./archimate-sparx.js";
export {
  ARCHIMATE_CARD,
  ARCHIMATE_GAP,
  ARCHIMATE_HEADER_ROW,
  ARCHIMATE_JUNCTION_SIZE,
  ARCHIMATE_MAX_DISPLAY_SCALE,
  ARCHIMATE_MIN_READABLE_SCALE,
  ARCHIMATE_SCENE_METRICS,
  ARCHIMATE_ZONE_PADDING,
  isArchimateDocument,
  withArchimateMetrics,
} from "../layout/archimateGeometry.js";
export { archimateEdgeDiagnostics, archimateEdgeFragment, archimateEdgeFragments, archimateHeadLayer, archimateNodeFragment, archimateNodeLinkDecoration, archimateNodeOverflow, archimateNodeTab, isArchimateNode } from "./archimate-fragment.js";
