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
} from "./conventions.js";
export { measureBundleLabel, type BundleLabelGroup } from "./bundleLabel.js";
export { channelMetrics, channelGap, channelCapacity, type LayoutChannel, type ChannelMetrics } from "./channels.js";
export {
  checkRouteSpacing,
  DEFAULT_ROUTE_BORDER_CLEARANCE,
  DEFAULT_ROUTE_SPACING,
  segmentToRectDistance,
  type ChannelCapacitySummary,
  type CheckedRoute,
  type CheckRouteSpacingInput,
  type RouteSpacingConflict,
  type RouteSpacingConflictKind,
  type RouteSpacingReport,
} from "./routeSpacing.js";
/**
 * The layout engine (SPEC §10.5, rules L-R1–L-R11): a `generic@1`
 * `SemanticDocument` in, a `diagram-core` `ViewDocument` out. Pure computation,
 * no DOM, no dependency beyond `@sentropic/diagram-core`; text is measured by an
 * injected function. See README, "Layout".
 */

export {
  chooseRankGap,
  diagnoseLabels,
  layoutDocument,
  residualUnplaceable,
  type LabelOutcome,
  type RankGapChoice,
  type ResidualReason,
  type SegmentResidual,
} from "./engine.js";
export { computeNominalCompositionPlan, layoutFolded, layoutMeasured, type LayoutExecutionContext } from "./measured.js";
export {
  computeProcessStepNumbers,
  layoutProcess,
  measureProcessCardBox,
  measureProcessStepBox,
  processCardHeight,
  processCardWidth,
  PROCESS_BOX_BOUNDS,
  PROCESS_CARD_BOUNDS,
  PROCESS_LAYOUT_SPACING,
  type MeasuredProcessStepBox,
} from "./process.js";
export {
  layoutSequence,
  sequenceGeometry,
  sequenceMessagePoints,
  wrapSequenceText,
  selfLoopDrop,
  SEQUENCE_GEOMETRY,
  SEQUENCE_TEXT,
  type SequenceColumn,
  type SequenceFrame,
  type SequenceGeometry,
  type SequenceMessageRow,
  type SequenceTextMeasure,
} from "./sequence.js";
export {
  layoutLifecycle,
  LIFECYCLE_GEOMETRY,
  measureStateBox,
  type MeasuredStateBox,
  type StateTransitionLabel,
} from "./lifecycle.js";
export {
  createLayoutCache,
  type LayoutCache,
  type LayoutCacheConfig,
  type LayoutCacheOptions,
  type LayoutCachePlanStats,
  type LayoutCacheStats,
} from "./cache.js";
export {
  groupCombCandidates,
  solveCombs,
  type CombCandidateGroup,
  type CombEdgeCandidate,
  type CombFallbackRecord,
  type CombGroupingResult,
  type LayoutCombGroup,
  type SolveCombsInput,
  type SolvedCombPlan,
} from "./comb.js";
export {
  ASPECT_16_9_TARGET,
  ASPECT_16_9_TOLERANCE,
  ASPECT_TAU_LADDER,
  auditSiblingZonePaintedGaps,
  buildLayoutKeyRecord,
  chooseAspectTau,
  combineRootWithLegendBounds,
  computeAspectSlack,
  computeCompositionPlanKey,
  computePlanDigest,
  createSubtreeMemo,
  foldNeutralView,
  type AspectSlackResult,
  type AspectTauCandidate,
  type ChosenAspectTau,
  type FrozenAutoPackLevel,
  type NominalCompositionPlan,
  type SubtreeMemo,
  type SubtreeMemoEntry,
  type SubtreeMemoStats,
  type SubtreeNodeSnapshot,
} from "./plan.js";
export {
  digestOf,
  LAYOUT_ENGINE_VERSION,
  layoutFingerprint,
  layoutFingerprintInputs,
  type LayoutFingerprintInput,
} from "./fingerprint.js";
export {
  chooseOrientation,
  packColumns,
  packRows,
  packScore,
  seatShelves,
  PACK_FILL_TOLERANCE,
  PACK_SCORE_EPSILON,
  type OrientationChoice,
  type PackBox,
  type PackOptions,
  type PackOrientation,
  type PackPosition,
  type PackResult,
  type SeatedShelves,
} from "./pack.js";
export {
  distributeWholeExcess,
  findFirstEmptyRootCell,
  layoutGridScope,
  layoutInheritedGridScope,
  layoutStackScope,
  type ComposedCellPlacement,
  type ComposedGridReport,
  type ComposedGutter,
  type ComposedPaintedGap,
  type ComposedTrackLine,
  type FreeCellItemSpec,
  type GridLayoutInput,
  type GridLayoutResult,
  type InheritedColumnSpec,
  type InheritedGridLayoutInput,
  type InheritedWidthContribution,
  type LayoutCompositionReport,
  type StackLayoutInput,
  type StackLayoutResult,
} from "./compose.js";
export {
  effectiveStretch,
  groupLeaves,
  isLayoutGroup,
  resolveGaps,
  resolveOrder,
  resolveRowGaps,
  validateHints,
  type HintScope,
  type LayoutBand,
  type LayoutCell,
  type LayoutCellAlign,
  type LayoutComposition,
  type LayoutGrid,
  type LayoutGroup,
  type LayoutHints,
  type LayoutPeripheralColumn,
  type LayoutStack,
  type ResolvedGaps,
  type ResolvedRowGaps,
} from "./hints.js";
export {
  CONTENT_INSET,
  DEFAULT_ALLOCATED_LINES,
  FIXED_CARD_HEIGHT,
  FIXED_CARD_WIDTH,
  headerAvailableWidth,
  headerBandHeight,
  headerOverflows,
  innerWidthOf,
  LEGEND_KEY_HEIGHT,
  measureHeader,
  RULE_GAP,
  scaleEdgeLabelMeasurer,
  SWATCH_ALLOCATION,
  TOGGLE_ALLOCATION,
  UNWRAPPED_PROBE_WIDTH,
  type EntityMeasurementInput,
  type FootprintDecl,
  type HeaderMeasurement,
  type LayoutMeasurements,
  type LineLayout,
  type LineMeasurer,
  type MeasurementOverflow,
  type MeasureRequest,
  type SlotMeasurement,
} from "./measure.js";
export { BARYCENTRE_SWEEPS, dummyKey, orderLevel, type LevelEdge, type LevelOrder } from "./rank.js";
export { parallelRelations, sideToward } from "./dock.js";
export { ROW_FILL_ROUNDS } from "./place.js";
export {
  edgeLabelCandidates,
  edgeLabelPlacement,
  labelBoxOnSegment,
  placeEdgeLabels,
  placeEdgeLabelsPacked,
  placePackedLabel,
  relationRoute,
  type LabelEntry,
  type LabelPlacement,
  type PackedLabelEntry,
} from "./labels.js";
export { bendCount, routeEdges, simplifyRoute, subdivideChannelTracks, type LayerCorridor, type LayerStack, type LayerStackGroup, type NoTravelStrips, type RouteGate, type RouteOutcome, type RouteRequest } from "./route.js";
export { orderSheetCells, type SheetCell, type SheetOrder, type SheetOrderInput, type SheetSpan } from "./sheetOrder.js";
export { allocateTrays, discoverTrays, routeCrossings, type Tray, type TrayAllocation, type TrayCut, type TrayDemand, type TrayRoute } from "./trays.js";
export * from "./types.js";

export { FLOW_BADGE_FONT_SIZE, FLOW_BADGE_LINE_HEIGHT, DEFAULT_FLOW_TOKENS, type FlowTokens, type FlowArrow, type FlowBundle, type FlowVisibleTarget } from "./flows.js";
