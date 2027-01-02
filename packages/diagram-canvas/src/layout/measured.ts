import { parseProcessFlowExtension, relationBaseType } from "@sentropic/diagram-core";
import { validateFlows } from "@sentropic/diagram-core";
import { relationVerdict } from "../visibility.js";
import { DEFAULT_FLOW_TOKENS, planFlows, placeFlowMarks } from "./flows.js";
import { getProfilePainter } from "../presentation/profilePainters.js";
import { DEFAULT_EDGE_LABEL_SIZE, DEFAULT_LINK_EMPHASIS_STROKE_WIDTH, FIT_PAINT_INSET, PHONE_READING_FLOOR, resolveMinReadableScale } from "../camera.js";
import { inheritedAnatomy, persistableDiagramPresentation } from "./persistablePresentation.js";
import { authoredLayout } from "./authoredSupport.js";
import { portraitRows, restackPortraitGrid, seatPortraitShelves, spansPortraitRow } from "./dossierPortrait.js";
import { architectureGrid, LABEL_RUN, MAX_CARD_GAP_X, MAX_CARD_GAP_Y } from "./architectureGrid.js";
import { architectureLabelOptions } from "./measure.js";
import { CONNECTOR_HEAD_SPECS, resolveConnectorHead } from "./connectorHead.js";
import { DEFAULT_EDGE_CORNER_RADIUS } from "../presentation/connectorPath.js";
import { pinnedArchitectureLabelMeasure, placeArchitectureLabels } from "../presentation/architectureLabels.js";
import { architectureRoutes, arrivalRun, type PortraitCorridorSpec } from "./architectureRoutes.js";
import { diagramAnatomyOf, missingR7EntityFields, isR7ConnectorPresentation } from "../r7Mode.js";
/**
 * Measured diagram layout (M3 §4.6–§4.8, layout half of §5.6; placement by
 * SPEC_EVOL_DC2A §3–§4).
 *
 * One `layoutMeasured` / `layoutFolded` call performs, in order: resolve,
 * size bottom-up (shelf packing toward the target aspect at every level, the
 * root included), header measurement, seating, body and label measurement,
 * dock and route, label placement, emit with measurements. Folding is
 * fold→measure→place→route from the retained source through the M1-c
 * projection (`collapsedOf`); never incremental.
 *
 * Unless authoredGeometry fixes the rectangles, each level is packed
 * by `pack.ts` toward `rowPack.targetAspect` (16:9 by default), its
 * orientation derived from the fold state, its sibling gaps the DS token gaps
 * capped on both axes. A gutter is wider than its base gap only where a
 * placed label sits in it (§3.5, BF-6): pass 1 packs at the base gaps and
 * freezes the shelves, later passes widen or release gutters without ever
 * re-wrapping a shelf.
 *
 * Fixed footprints (§4.6.1/§4.6.5) are never enlarged, for docking or any
 * other reason. Overflow (§4.6.4) keeps every character and reports
 * `card-overflow` / `zone-overflow`; docks beyond a side's capacity keep the
 * box, fit in declared order and route the rest from the nearest free anchor
 * with one `docking-overflow` per occurrence. No slot is ever truncated,
 * clipped or ellipsised.
 */
import {
  ARCHIMATE2_PROFILE_ID,
  ARCHIMATE_NESTABLE_TYPES,
  ARCHIMATE_RELATIONSHIP_IDS,
  collapsedOf,
  createTypeResolver,
  foldGroupId,
  GENERIC_PROFILE_ID,
  hasErrors,
  isArrowheadKind,
  isLinkEmphasis,
  isPresentationContractV2Pin,
  isStrokeStyle,
  localIdOf,
  occurrenceRef,
  parentOccurrenceOf,
  projectView,
  resolveArrowhead,
  validateDocument,
  validateView,
  viewRef,
  type DiagramForm,
  type DiagramPresentation,
  type EntityOccurrence,
  type EntityRef,
  type LayoutGrid,
  type OccurrenceRef,
  type PortOccurrence,
  type PortRef,
  type PortSide,
  type ProfileRegistry,
  type RelationOccurrence,
  type RelationPresentation,
  type RelationRef,
  type SemanticDocument,
  type ViewDocument,
} from "@sentropic/diagram-core";

import { dockEdges, sideToward, type Dock, type EdgeDocks } from "./dock.js";
import { solveCombs, type CombEdgeCandidate, type SolvedCombPlan } from "./comb.js";
import {
  findFirstEmptyRootCell,
  layoutGridScope,
  layoutInheritedGridScope,
  layoutStackScope,
  narrowRestackGridForPhone,
  sortNarrowStackByAdjacency,
  type ComposedGridReport,
  type ComposedGutter,
  type FreeCellItemSpec,
  type GridLayoutResult,
  type InheritedWidthContribution,
  type LayoutCompositionReport,
  type StackLayoutResult,
} from "./compose.js";
import {
  ASPECT_16_9_TARGET,
  ASPECT_16_9_TOLERANCE,
  ASPECT_TAU_LADDER,
  auditSiblingZonePaintedGaps,
  chooseAspectTau,
  combineRootWithLegendBounds,
  computeAspectSlack,
  computePlanDigest,
  foldNeutralView,
  type FrozenAutoPackLevel,
  type NominalCompositionPlan,
  type SubtreeMemo,
  type SubtreeMemoEntry,
  type SubtreeNodeSnapshot,
} from "./plan.js";
import { isAncestor, type LayoutEdge, type LayoutGraph, type LayoutNode } from "./graph.js";
import {
  effectiveStretch,
  groupLeaves,
  isLayoutGroup,
  resolveGaps,
  resolveOrder,
  resolveRowGaps,
  validateHints,
  type LayoutGroup,
  type LayoutHints,
} from "./hints.js";
import { measureSceneBox } from "./sceneMeasure.js";
import { ARCHIMATE_CHEVRON_DEPTH, ARCHIMATE_CARD, ARCHIMATE_GAP, ARCHIMATE_JUNCTION_SIZE, ARCHIMATE_ZONE_PADDING, archimateEntityOf, isArchimateDocument, usesArchimateNotation } from "./archimateGeometry.js";

/** Relation types of archimate@2 that share one head through a fan. */
const ARCHIMATE_FAN_TYPES: ReadonlySet<string> = new Set(["composition", "aggregation", "specialization"]);
import { DIAGRAM_SCENE_SPACING } from "./spacing.generated.js";
import { anatomyCardGeometry, anatomyZoneGeometry, CARD_GEOMETRY, cardMeasureFromLines, COMPLETE_CARD_GEOMETRY, ZONE_GEOMETRY, zoneDepthSurface, zoneDescriptionOf, type DiagramAnatomy } from "../presentation/diagramCardModel.js";
import {
  authoredLinkLabel,
  edgeLabelOf,
  linkStyle,
  collectLegendEntityMarks,
  cornerLegendRect,
  findLegendPocket,
  inferLegendLocale,
  legendTitleLanguage,
  LINK_LEGEND_GAP,
  linkStyleKey,
  measureSceneLinkLegend,
  placeSceneLinkLegend,
  type LinkLegendEdgeInput,
  type SceneLinkLegend,
} from "../presentation/linkLegend.js";
import { LABEL_CLEARANCE_REFERENCE_SCALE, pad, placePackedLabel } from "./labels.js";
import {
  CONTENT_INSET,
  DEFAULT_ALLOCATED_LINES,
  FIXED_CARD_HEIGHT,
  FIXED_CARD_WIDTH,
  headerAvailableWidth,
  headerOverflows,
  innerWidthOf,
  LEGEND_KEY_HEIGHT,
  measureHeader,
  preservesEdgeLabelWords,
  scaleEdgeLabelMeasurer,
  spaceWrappedLabel,
  SWATCH_ALLOCATION,
  TOGGLE_ALLOCATION,
  UNWRAPPED_PROBE_WIDTH,
  type EntityMeasurementInput,
  type HeaderMeasurement,
  type LayoutMeasurements,
  type LineLayout,
  type LineMeasurer,
  type MeasurementOverflow,
  type MeasureRequest,
  type SlotMeasurement,
} from "./measure.js";
import { measureBundleLabel } from "./bundleLabel.js";
import { channelCapacity, channelGap, channelMetrics, type LayoutChannel } from "./channels.js";
import { chooseOrientation, narrowCardRows, packColumns, packRows, seatShelves, type PackBox } from "./pack.js";
import { createRouteRepairMemo, labelDetour, routeEdges, routesConflict, subdivideChannelTracks } from "./route.js";
import {
  checkRouteSpacing,
  DEFAULT_ROUTE_BORDER_CLEARANCE,
  DEFAULT_ROUTE_SPACING,
  segmentToPassableBorderDistance,
  segmentToRectDistance,
  type CheckedRoute,
} from "./routeSpacing.js";
import { lintDiagramConventions, type ArrowDirectionEdgeInput, type ZoneTagLintEntry } from "./conventions.js";
import { realizationRows } from "./archimateRows.js";
import { attachToShaft, archimateDock, archimateInset } from "./archimateAttachment.js";
import { intervalOverlap, manhattanDistance, rectsIntersect, segmentBounds, segmentDistance } from "../geometry.js";
import type { Rect, Vec2 } from "../transform.js";
import { evaluateVisibility } from "../visibility.js";
import {
  DEFAULT_LAYOUT_METRICS,
  MIN_ZOOM,
  PHONE_MAX_WIDTH,
  isNarrowLayoutWidth,
  refusedLayout,
  resolveRowPack,
  ROOT_LEVEL_KEY,
  validateRowPack,
  type LayoutMetrics,
  type LayoutOptions,
  type LayoutRefusal,
  type LayoutResult,
  type LayoutWarning,
  type LevelOrientation,
  type TextRole,
} from "./types.js";

/** Classification of one occurrence (M3 §4.6.3 step 1). */
type OccurrenceKind =
  | "leaf"
  | "container-collapsed"
  | "container-expanded"
  | "legend-collapsed"
  | "legend-expanded"
  | "legend-key";

/** Edge-label wrapping width: the label allocation of §4.6.3 step 5. */
const EDGE_LABEL_WIDTH = 400;

/** One end of a drawn relation, resolved from its projected endpoint occurrence. */
type DrawnEnd = { readonly entity: EntityRef; readonly port?: PortRef };

/**
 * A relation occurrence the projected view draws, with both ends resolved to
 * visible entity or port occurrences. Docking, routing and emission key every
 * record by the relation OCCURRENCE id (cast once where the shared dock and
 * route modules type it as a relation id; both treat it opaquely), never by
 * the semantic relation id, so authored occurrence identities survive.
 */
type DrawnEdge = {
  readonly occurrence: OccurrenceRef;
  readonly relation: RelationRef;
  readonly source: DrawnEnd;
  readonly target: DrawnEnd;
};

const byString = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

function semanticName(document: SemanticDocument, entity: EntityRef): string {
  const attributes = document.entities[entity]?.attributes as
    | Record<string, { readonly kind?: unknown; readonly value?: unknown }>
    | undefined;
  const name = attributes?.["name"];
  return name !== undefined && name.kind === "text" && typeof name.value === "string" ? name.value : "";
}

function formOf(presentation: DiagramPresentation, occurrence: OccurrenceRef): DiagramForm | undefined {
  return (presentation.entities as Record<string, { form: DiagramForm }>)[occurrence]?.form;
}

function relationPresentationFor(
  relations: Readonly<Record<string, RelationPresentation>> | undefined,
  occurrence: OccurrenceRef,
  relation: RelationRef,
): RelationPresentation | undefined {
  if (relations === undefined) return undefined;
  return relations[occurrence] ?? relations[relation];
}

const ALLOWED_RELATION_OCCURRENCE_FIELDS = new Set([
  "id",
  "relation",
  "endpoints",
  "waypoints",
  "strokeStyle",
  "arrowhead",
  "emphasis",
]);

function validateRelationPresentations(
  relations: Readonly<Record<string, RelationPresentation>> | undefined,
  contractPin: DiagramPresentation["contractPin"] | undefined,
  sourceView: ViewDocument | undefined,
): LayoutRefusal[] {
  const refusals: LayoutRefusal[] = [];
  const isV2 = contractPin !== undefined && isPresentationContractV2Pin(contractPin);
  const isFrozenV1 = contractPin !== undefined && !isV2;

  if (relations !== undefined && (relations === null || typeof relations !== "object" || Array.isArray(relations))) {
    refusals.push({ code: "document-invalid", path: "presentation.relations", message: "connector styles must be keyed by relation" });
  } else if (relations !== undefined) {
    const keys = Object.keys(relations).sort(byString);
    if (isFrozenV1 && keys.length > 0) {
      for (const key of keys) {
        refusals.push({
          code: "document-invalid",
          path: `presentation.relations.${key}`,
          message: "presentation.relations requires diagram-presentation@2; frozen diagram-presentation@1 cannot persist DE-2 connector styles",
        });
      }
    }
    for (const key of keys) {
      const entry = relations[key] as unknown as Record<string, unknown> | undefined;
      if (entry === undefined) continue;
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
        refusals.push({ code: "document-invalid", path: `presentation.relations.${key}`, message: "connector style must be a record" });
        continue;
      }
      for (const field of Object.keys(entry).sort(byString)) {
        if (field === "label" && typeof entry[field] === "string" && entry[field].length <= 120) continue;
        if (field === "labelPlacement" && typeof entry.label === "string" &&
            (entry[field] === "on-link" || entry[field] === "beside" || entry[field] === "offset")) continue;
        if (field !== "strokeStyle" && field !== "arrowhead" && field !== "emphasis") {
          refusals.push({
            code: "document-invalid",
            path: `presentation.relations.${key}.${field}`,
            message: `unknown connector presentation field ${field}; select connectors by closed registry words only`,
          });
        }
      }
      if (entry["strokeStyle"] !== undefined && !isStrokeStyle(entry["strokeStyle"])) {
        refusals.push({
          code: "document-invalid",
          path: `presentation.relations.${key}.strokeStyle`,
          message: `strokeStyle ${String(entry["strokeStyle"])} is not a closed dash-pattern registry word`,
        });
      }
      if (entry["arrowhead"] !== undefined && !isArrowheadKind(entry["arrowhead"])) {
        refusals.push({
          code: "document-invalid",
          path: `presentation.relations.${key}.arrowhead`,
          message: `arrowhead ${String(entry["arrowhead"])} is not a closed arrowhead registry word`,
        });
      }
      if (entry["emphasis"] !== undefined && !isLinkEmphasis(entry["emphasis"])) {
        refusals.push({
          code: "document-invalid",
          path: `presentation.relations.${key}.emphasis`,
          message: `emphasis ${String(entry["emphasis"])} is not a closed link-emphasis registry word`,
        });
      }
    }
  }

  if (sourceView !== undefined) {
    for (const key of Object.keys(sourceView.relationOccurrences).sort(byString)) {
      const occurrence = sourceView.relationOccurrences[key] as unknown as Record<string, unknown> | undefined;
      if (occurrence === undefined) continue;
      if (occurrence === null || typeof occurrence !== "object" || Array.isArray(occurrence)) {
        refusals.push({ code: "document-invalid", path: `sourceView.relationOccurrences.${key}`, message: "relation occurrence must be a record" });
        continue;
      }
      for (const field of Object.keys(occurrence).sort(byString)) {
        if (!ALLOWED_RELATION_OCCURRENCE_FIELDS.has(field)) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.${field}`,
            message: `unknown connector occurrence field ${field}; select connectors by closed registry words only`,
          });
        }
      }
      const strokeStyle = occurrence["strokeStyle"];
      if (strokeStyle !== undefined) {
        if (!isStrokeStyle(strokeStyle)) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.strokeStyle`,
            message: `strokeStyle ${String(strokeStyle)} is not a closed dash-pattern registry word`,
          });
        } else if (isFrozenV1 && strokeStyle === "dotted") {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.strokeStyle`,
            message: "strokeStyle dotted requires diagram-presentation@2 under view validation",
          });
        }
      }
      const arrowhead = occurrence["arrowhead"];
      if (arrowhead !== undefined) {
        if (!isArrowheadKind(arrowhead)) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.arrowhead`,
            message: `arrowhead ${String(arrowhead)} is not a closed arrowhead registry word`,
          });
        } else if (isFrozenV1) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.arrowhead`,
            message: "arrowhead requires diagram-presentation@2 under view validation",
          });
        }
      }
      const emphasis = occurrence["emphasis"];
      if (emphasis !== undefined) {
        if (!isLinkEmphasis(emphasis)) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.emphasis`,
            message: `emphasis ${String(emphasis)} is not a closed link-emphasis registry word`,
          });
        } else if (isFrozenV1) {
          refusals.push({
            code: "document-invalid",
            path: `sourceView.relationOccurrences.${key}.emphasis`,
            message: "emphasis requires diagram-presentation@2 under view validation",
          });
        }
      }
    }
  }
  return refusals;
}

/** Slot text for one occurrence: typed presentation slots, else the semantic name as title. */
function slotTexts(
  document: SemanticDocument,
  presentation: DiagramPresentation,
  occurrence: OccurrenceRef,
  entity: EntityRef,
): Partial<Record<TextRole, string>> {
  const text = (presentation.entities as Record<string, { text: Partial<Record<TextRole, string>> }>)[occurrence]
    ?.text;
  const slots: Partial<Record<TextRole, string>> = {};
  if (text?.kicker !== undefined) slots.kicker = text.kicker;
  const title = text?.title ?? semanticName(document, entity);
  if (title !== "") slots.title = title;
  if (text?.body !== undefined) slots.body = text.body;
  if (text?.detail !== undefined) slots.detail = text.detail;
  if (text?.subtitle !== undefined) slots.subtitle = text.subtitle;
  if (text?.footer !== undefined) slots.footer = text.footer;
  return slots;
}

/** Compatibility adapter: one shared line per legacy measurement. */
function stripProjections(sourceView: ViewDocument): ViewDocument {
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const [key, occurrence] of Object.entries(sourceView.relationOccurrences)) {
    relationOccurrences[key] = {
      ...occurrence,
      endpoints: occurrence.endpoints.map((endpoint) =>
        endpoint.sourceOccurrence === undefined
          ? { role: endpoint.role, occurrence: endpoint.occurrence }
          : { role: endpoint.role, occurrence: endpoint.sourceOccurrence },
      ),
    };
  }
  return { ...sourceView, relationOccurrences };
}

function stampFoldGroups(
  sourceView: ViewDocument | undefined,
  collapsed: ReadonlySet<OccurrenceRef>,
): Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }> {
  const groups: Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }> = {};
  if (sourceView !== undefined) {
    for (const [key, group] of Object.entries(sourceView.groups)) {
      const typed = group as { id: string; occurrence?: OccurrenceRef; collapsed?: boolean };
      if (typed.occurrence === undefined) {
        groups[key] = { id: typed.id, occurrence: undefined as never };
        continue;
      }
      if (collapsed.has(typed.occurrence)) {
        groups[key] = { id: typed.id, occurrence: typed.occurrence, collapsed: true };
        continue;
      }
      if (typed.collapsed === undefined) {
        const { collapsed: _absent, ...rest } = typed as { collapsed?: boolean; id: string; occurrence: OccurrenceRef };
        void _absent;
        groups[key] = rest as { id: string; occurrence: OccurrenceRef };
        continue;
      }
      groups[key] = { id: typed.id, occurrence: typed.occurrence, collapsed: false };
    }
  }
  for (const id of collapsed) {
    const bound = Object.keys(groups).find((key) => groups[key]?.occurrence === id);
    if (bound !== undefined) continue;
    const raw = id as string;
    const local = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw;
    const generated = `grp.${local.length}.${local}`;
    if (groups[generated] !== undefined) continue;
    groups[generated] = { id: generated, occurrence: id, collapsed: true };
  }
  return groups as Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }>;
}

const clean = (value: number): number => (value === 0 ? 0 : value);

/** Rounds of the header/width fixed point: widths settle in one or two. */
const HEADER_ROUNDS = 6;
/** Two gutters of one slot index form one lane when their starts differ by less than this, px. */
const LANE_TOLERANCE = 0.5;
/** Lanes offered to routes on each side outside the drawing, at most. */
const OUTER_LANES = 6;
/** MAJ-1: at most one widening round after pass 1 (BF-6); afterwards the set only shrinks. */
const WIDEN_ROUNDS = 1;

export interface LayoutExecutionContext {
  readonly plan?: NominalCompositionPlan;
  readonly memo?: SubtreeMemo;
  /** Optional pre-validated graph from an immediately preceding `computeNominalCompositionPlan` on the same inputs. */
  readonly graph?: LayoutGraph;
}

interface PlanSizingReport {
  readonly rootWidth: number;
  readonly rootHeight: number;
  readonly xTrackIds: readonly string[];
  readonly yTrackIds: readonly string[];
  readonly capX: number;
  readonly capY: number;
  readonly legendSize?: { readonly width: number; readonly height: number };
  readonly effectiveLegendAnchor: "right" | "bottom" | "free-cell" | "auto" | "none";
  readonly legendInsideCell: boolean;
}

interface PlanPassCapture {
  autoPackLevels: Record<string, FrozenAutoPackLevel>;
  innerWiden: Record<string, number>;
  southUExtra?: Record<string, number>;
  sizingReport?: PlanSizingReport;
  paintedBounds?: { readonly width: number; readonly height: number };
  legendCell?: { readonly bandId: string; readonly colId: string };
}

interface PlanExecutionShared {
  graph?: LayoutGraph;
  readonly sceneBoxCache?: Map<string, ReturnType<typeof measureSceneBox>>;
}

interface PlanExecutionContext {
  readonly mode: "nominal-plan" | "state";
  readonly plan?: NominalCompositionPlan;
  readonly memo?: SubtreeMemo;
  readonly tauOverride?: number;
  readonly sigmaColsOverride?: Readonly<Record<string, number>>;
  readonly sigmaBandsOverride?: Readonly<Record<string, number>>;
  readonly legendCellOverride?: { readonly bandId: string; readonly colId: string };
  readonly sizingOnly?: boolean;
  readonly capture?: PlanPassCapture;
  readonly shared?: PlanExecutionShared;
}

const sameRecord = (left: Readonly<Record<string, number>>, right: Readonly<Record<string, number>>): boolean => {
  const lk = Object.keys(left);
  const rk = Object.keys(right);
  if (lk.length !== rk.length) return false;
  return lk.every((k) => left[k] === right[k]);
};

/**
 * Compute the fold-independent nominal composition plan (H2-STEP0 §4.2 S-1).
 * Runs with `collapsed = ∅` on the fold-neutral view, freezing auto-packed
 * shelf partitions (by child entity ref), inner-container label widenings, and
 * — when `aspect === "16:9"` — the chosen τ, whole-unit slack σ, and at most
 * one post-route painted-bounds correction pass.
 */
export function computeNominalCompositionPlan(
  document: SemanticDocument,
  options: LayoutOptions,
  sourceView?: ViewDocument,
): { readonly status: "ok"; readonly plan: NominalCompositionPlan; readonly graph?: LayoutGraph } | { readonly status: "refused"; readonly result: LayoutResult } {
  const neutralView = sourceView === undefined ? undefined : foldNeutralView(sourceView);
  const { previousOrientation: _ignoredPrev, ...restOptions } = options;
  void _ignoredPrev;
  const nominalOptions: LayoutOptions = {
    ...restOptions,
    collapsed: [],
  };
  const shared: PlanExecutionShared = { sceneBoxCache: new Map() };
  const want16x9 = options.hints?.composition?.aspect === "16:9";

  if (!want16x9) {
    const tau = 1.78;
    const capture: PlanPassCapture = { autoPackLevels: {}, innerWiden: {} };
    const pass = layoutMeasuredPass(document, nominalOptions, neutralView, new Set(), {
      mode: "nominal-plan",
      tauOverride: tau,
      capture,
      shared,
    });
    if (pass.status === "refused") {
      return { status: "refused", result: pass };
    }
    const autoPackLevels = Object.fromEntries(
      Object.entries(capture.autoPackLevels).sort(([left], [right]) => byString(left, right)),
    );
    const innerWiden = Object.fromEntries(
      Object.entries(capture.innerWiden).sort(([left], [right]) => byString(left, right)),
    );
    const southUExtra =
      capture.southUExtra !== undefined && Object.keys(capture.southUExtra).length > 0
        ? Object.fromEntries(Object.entries(capture.southUExtra).sort(([left], [right]) => byString(left, right)))
        : undefined;
    const sigmaCols: Record<string, number> = {};
    const sigmaBands: Record<string, number> = {};
    const legendCell = capture.legendCell;
    const planDigest = computePlanDigest({
      tau,
      autoPackLevels,
      innerWiden,
      ...(southUExtra === undefined ? {} : { southUExtra }),
      sigmaCols,
      sigmaBands,
      ...(legendCell === undefined ? {} : { legendCell }),
    });
    return {
      status: "ok",
      plan: {
        planDigest,
        tau,
        autoPackLevels,
        innerWiden,
        ...(southUExtra === undefined ? {} : { southUExtra }),
        sigmaCols,
        sigmaBands,
        ...(legendCell === undefined ? {} : { legendCell }),
      },
      ...(shared.graph === undefined ? {} : { graph: shared.graph }),
    };
  }

  // S-1 Step 4: search the fixed τ ladder at nominal (sizing-only, no hysteresis).
  const ladderCandidates: { readonly tau: number; readonly width: number; readonly height: number }[] = [];
  let chosenSizingReport: PlanSizingReport | undefined;
  let capturedLegendCell: { readonly bandId: string; readonly colId: string } | undefined;
  const sizingByTau = new Map<number, PlanSizingReport>();
  for (const tau of ASPECT_TAU_LADDER) {
    const cap: PlanPassCapture = { autoPackLevels: {}, innerWiden: {} };
    const sizingPass = layoutMeasuredPass(document, nominalOptions, neutralView, new Set(), {
      mode: "nominal-plan",
      tauOverride: tau,
      sizingOnly: true,
      capture: cap,
      shared,
    });
    if (sizingPass.status === "refused") {
      return { status: "refused", result: sizingPass };
    }
    const report = cap.sizingReport;
    if (report === undefined) {
      return { status: "refused", result: sizingPass };
    }
    if (capturedLegendCell === undefined && cap.legendCell !== undefined) {
      capturedLegendCell = cap.legendCell;
    }
    sizingByTau.set(tau, report);
    const combined = combineRootWithLegendBounds(
      report.rootWidth,
      report.rootHeight,
      report.legendSize,
      report.effectiveLegendAnchor,
      report.legendInsideCell,
    );
    ladderCandidates.push({ tau, width: combined.width, height: combined.height });
  }
  const chosenTau = chooseAspectTau(ladderCandidates, ASPECT_16_9_TARGET);
  chosenSizingReport = sizingByTau.get(chosenTau.tau)!;

  // S-1 Step 5: initial slack σ from nominal bounds.
  const slack1 = computeAspectSlack({
    width: chosenTau.width,
    height: chosenTau.height,
    xTrackIds: chosenSizingReport.xTrackIds,
    yTrackIds: chosenSizingReport.yTrackIds,
    capX: chosenSizingReport.capX,
    capY: chosenSizingReport.capY,
  });
  /**
   * H2.6: when the slack needed to reach τ exceeds the gutter cap, the target
   * format is out of reach. Paying the capped σ anyway buys void without the
   * format, so the reserve is dropped and the scene stays at its natural size
   * (`aspect-unreached` still reports the miss).
   */
  const slackAtCap = slack1.capReached;

  // S-1 Step 6a: nominal routed pass #1.
  const capture1: PlanPassCapture = { autoPackLevels: {}, innerWiden: {} };
  const pass1 = layoutMeasuredPass(document, nominalOptions, neutralView, new Set(), {
    mode: "nominal-plan",
    tauOverride: chosenTau.tau,
    sigmaColsOverride: slackAtCap ? {} : slack1.sigmaCols,
    sigmaBandsOverride: slackAtCap ? {} : slack1.sigmaBands,
    ...(capturedLegendCell === undefined ? {} : { legendCellOverride: capturedLegendCell }),
    capture: capture1,
    shared,
  });
  if (pass1.status === "refused") {
    return { status: "refused", result: pass1 };
  }
  const painted1 = capture1.paintedBounds ?? { width: chosenTau.width, height: chosenTau.height };
  const ratio1 = painted1.height > 0 && painted1.width > 0 ? painted1.width / painted1.height : ASPECT_16_9_TARGET;
  const dist1 = Math.abs(Math.log(ratio1 / ASPECT_16_9_TARGET));

  let bestCapture = capture1;
  let bestSigmaCols = slackAtCap ? {} : slack1.sigmaCols;
  let bestSigmaBands = slackAtCap ? {} : slack1.sigmaBands;
  let bestRatio = ratio1;
  let postRouteCorrectionRounds = 0;

  // S-1 Step 6b: at most ONE post-route correction from painted bounds when outside ±2%.
  // Once the gutter cap is hit the target is out of reach; the reserve is already
  // dropped, so a correction round could only re-add the void.
  if (!slackAtCap && Math.abs(ratio1 / ASPECT_16_9_TARGET - 1) > ASPECT_16_9_TOLERANCE) {
    const sumX1 = Object.values(slack1.sigmaCols).reduce((sum, v) => sum + v, 0);
    const sumY1 = Object.values(slack1.sigmaBands).reduce((sum, v) => sum + v, 0);
    const baseW = Math.max(1, painted1.width - sumX1);
    const baseH = Math.max(1, painted1.height - sumY1);
    const slack2 = computeAspectSlack({
      width: baseW,
      height: baseH,
      xTrackIds: chosenSizingReport.xTrackIds,
      yTrackIds: chosenSizingReport.yTrackIds,
      capX: chosenSizingReport.capX,
      capY: chosenSizingReport.capY,
    });
    if (!sameRecord(slack2.sigmaCols, slack1.sigmaCols) || !sameRecord(slack2.sigmaBands, slack1.sigmaBands)) {
      postRouteCorrectionRounds = 1;
      const capture2: PlanPassCapture = { autoPackLevels: {}, innerWiden: {} };
      const pass2 = layoutMeasuredPass(document, nominalOptions, neutralView, new Set(), {
        mode: "nominal-plan",
        tauOverride: chosenTau.tau,
        sigmaColsOverride: slack2.capReached ? {} : slack2.sigmaCols,
        sigmaBandsOverride: slack2.capReached ? {} : slack2.sigmaBands,
        ...(capturedLegendCell === undefined ? {} : { legendCellOverride: capturedLegendCell }),
        capture: capture2,
        shared,
      });
      if (pass2.status === "laid-out") {
        const painted2 = capture2.paintedBounds ?? painted1;
        const ratio2 = painted2.height > 0 && painted2.width > 0 ? painted2.width / painted2.height : ASPECT_16_9_TARGET;
        const dist2 = Math.abs(Math.log(ratio2 / ASPECT_16_9_TARGET));
        // Keep the better of the two (smaller |ln(A/A*)|; ties keep the first).
        if (dist2 < dist1 - 1e-9) {
          bestCapture = capture2;
          bestSigmaCols = slack2.sigmaCols;
          bestSigmaBands = slack2.sigmaBands;
          bestRatio = ratio2;
        }
      }
    }
  }

  const autoPackLevels = Object.fromEntries(
    Object.entries(bestCapture.autoPackLevels).sort(([left], [right]) => byString(left, right)),
  );
  const innerWiden = Object.fromEntries(
    Object.entries(bestCapture.innerWiden).sort(([left], [right]) => byString(left, right)),
  );
  const southUExtra =
    bestCapture.southUExtra !== undefined && Object.keys(bestCapture.southUExtra).length > 0
      ? Object.fromEntries(Object.entries(bestCapture.southUExtra).sort(([left], [right]) => byString(left, right)))
      : undefined;
  const nominalAspect = clean(Math.round(bestRatio * 1_000_000) / 1_000_000);
  const unreached = Math.abs(bestRatio / ASPECT_16_9_TARGET - 1) > ASPECT_16_9_TOLERANCE;
  const finalLegendCell = capturedLegendCell ?? bestCapture.legendCell;
  const planDigest = computePlanDigest({
    tau: chosenTau.tau,
    autoPackLevels,
    innerWiden,
    ...(southUExtra === undefined ? {} : { southUExtra }),
    sigmaCols: bestSigmaCols,
    sigmaBands: bestSigmaBands,
    ...(finalLegendCell === undefined ? {} : { legendCell: finalLegendCell }),
  });
  return {
    status: "ok",
    plan: {
      planDigest,
      tau: chosenTau.tau,
      autoPackLevels,
      innerWiden,
      ...(southUExtra === undefined ? {} : { southUExtra }),
      sigmaCols: bestSigmaCols,
      sigmaBands: bestSigmaBands,
      ...(finalLegendCell === undefined ? {} : { legendCell: finalLegendCell }),
      nominalAspect,
      postRouteCorrectionRounds,
      ...(unreached ? { aspectUnreached: { achieved: nominalAspect, target: ASPECT_16_9_TARGET } } : {}),
    },
    ...(shared.graph === undefined ? {} : { graph: shared.graph }),
  };
}

/**
 * Fold-click perf: once gutter widening has converged, south-U headroom is the
 * only reason left to run another full place+route+label pass of the outer
 * gutter loop. At most this many such south-U-only passes run; then the
 * current pass is kept. Headroom-only growth does not justify re-routing up to
 * the round cap on every fold or preset click. No existing layout suite needs
 * more than one.
 */
export const MAX_SOUTH_U_ONLY_PASSES = 4;
export const MAX_GUTTER_ROUNDS = 24;

/** Whether the outer gutter loop runs another full pass. Pure, for tests. */
export function continueGutterRounds(state: {
  readonly round: number;
  readonly gutterWork: boolean;
  readonly pendingSouthU: boolean;
  readonly southUOnlyPasses: number;
}): boolean {
  if (state.round >= MAX_GUTTER_ROUNDS) return false;
  if (state.gutterWork) return true;
  return state.pendingSouthU && state.southUOnlyPasses < MAX_SOUTH_U_ONLY_PASSES;
}

export function layoutMeasured(
  document: SemanticDocument,
  options: LayoutOptions,
  sourceView?: ViewDocument,
  execution?: LayoutExecutionContext,
): LayoutResult {
  const relationStyleRefusals = validateRelationPresentations(
    options.presentation?.relations,
    options.presentation?.contractPin ?? sourceView?.presentation.diagram?.contractPin,
    sourceView,
  );
  if (relationStyleRefusals.length > 0) {
    return refusedLayout(relationStyleRefusals);
  }
  if (authoredLayout) options = authoredLayout.placementOptions(document.profileRefs, options, sourceView);
  if (authoredLayout && options.authoredGeometry) {
    if (!sourceView || sourceView.semanticDocumentId !== document.documentId ||
        document.profileRefs.length !== 1 || !["generic@2", "archimate@2"].includes(document.profileRefs[0]!)) {
      return refusedLayout([{ code: "document-invalid", path: "sourceView",
        message: "authored geometry requires a retained view of this generic@2 or archimate@2 document" }]);
    }
    if (options.hints?.composition) return refusedLayout([{ code: "layout-hint-invalid", path: "hints.composition",
      message: "a composition and authored geometry cannot both place a scene" }]);
  }
  if (document.profileRefs.length === 1 && document.profileRefs[0] === "erd@1") return getProfilePainter("erd").layoutErd(document, options, sourceView);
  if (document.profileRefs.length === 1 && document.profileRefs[0] === "sequence@1") return getProfilePainter("sequence").layoutSequence(document, options);
  if (
    document.profileRefs.length === 1 &&
    (document.profileRefs[0] === "process@1" || document.profileRefs[0] === "dataflow@1")
  ) {
    return getProfilePainter("process").layoutProcess(document, options, sourceView);
  }
  if (document.profileRefs.length === 1 && document.profileRefs[0] === "state@1") {
    return getProfilePainter("state").layoutLifecycle(document, options, sourceView);
  }
  let stateCtx: PlanExecutionContext | undefined;
  if (options.hints?.composition !== undefined) {
    let nominalPlan = execution?.plan;
    let prevalidatedGraph = execution?.graph;
    if (nominalPlan === undefined) {
      const built = computeNominalCompositionPlan(document, options, sourceView);
      if (built.status === "refused") return built.result;
      nominalPlan = built.plan;
      prevalidatedGraph = built.graph;
    }
    stateCtx = {
      mode: "state",
      plan: nominalPlan,
      ...(execution?.memo === undefined ? {} : { memo: execution.memo }),
      ...(prevalidatedGraph === undefined ? {} : { shared: { graph: prevalidatedGraph } }),
    };
  }
  const first = layoutMeasuredPass(document, options, sourceView, new Set(), stateCtx);
  if (first.status !== "laid-out" || first.flowTargets === undefined) return first;
  const forced = new Set<string>();
  const failed = new Set(first.warnings.filter((w) => w.code === "route-obstructed" || w.code === "badge-unplaced").flatMap((w) => w.refs));
  const plan = planFlows(document, first.view, options.registry, options, new Set());
  for (const [key, members] of plan.groups) {
    if (members.length >= 2 && !first.flowBundles?.some((b) => b.id === key) && members.some((m) => failed.has(m.occurrence))) forced.add(key);
  }
  if (forced.size === 0) return first;
  const repaired = layoutMeasuredPass(document, options, sourceView, forced, stateCtx);
  return repaired.status === "laid-out" ? { ...repaired, flowRepairPasses: 1 } : repaired;
}

function layoutMeasuredPass(
  document: SemanticDocument,
  options: LayoutOptions,
  sourceView: ViewDocument | undefined,
  forced: ReadonlySet<string>,
  planCtx?: PlanExecutionContext,
): LayoutResult {
  if (!Number.isFinite(options.targetWidth) || options.targetWidth <= 0) {
    return refusedLayout([
      {
        code: "target-width-invalid",
        path: "targetWidth",
        message: `the target width is a positive number of CSS px, got ${String(options.targetWidth)}`,
      },
    ]);
  }
  if (sourceView !== undefined && Object.values(sourceView.entityOccurrences).some((occurrence) => document.entities[occurrence.entity]?.type === "flow-scenario")) {
    return refusedLayout([{ code: "document-invalid", path: "sourceView.entityOccurrences", message: "flow scenarios have no view occurrence" }]);
  }
  const presentation = options.presentation;
  if (presentation === undefined) {
    return refusedLayout([{ code: "document-invalid", path: "presentation", message: "measured layout needs presentation.diagram" }]);
  }
  /**
   * Per-occurrence pinned anatomy (DE-1): the presentation entry selects
   * `diagram-anatomy/v1 | v2`, falling back to `sourceView.presentation.anatomy`;
   * absent everywhere means `"v1"` so existing views keep the frozen `460 × 200`
   * footprint by construction.
   */
  let fullSizeCards: Readonly<Record<string, true>> | undefined;
  let uniformFullHeight: number = CARD_GEOMETRY.height;
  const occurrenceAnatomy = (occurrence: OccurrenceRef): DiagramAnatomy =>
    fullSizeCards?.[occurrence] ? "v1" : diagramAnatomyOf(presentation, sourceView, occurrence);
  if (options.measureLines === undefined) {
    return refusedLayout([
      {
        code: "measure-lines-missing",
        path: "measureLines",
        message: "measured layout needs an injected LineMeasurer through options.measureLines",
      },
    ]);
  }
  const measure = options.measureLines;
  // Architecture changes the packing and camera, never the card anatomy.
  const retained = authoredLayout && options.authoredGeometry && sourceView
    ? authoredLayout.retainedRects(sourceView, options.authoredGeometry) : undefined;
  if (typeof retained === "string") return refusedLayout([{ code: "document-invalid", path: "authoredGeometry", message: retained }]);
  // The full component footprint applies to automatic architecture scenes
  // with complete component copy. Compact notation and authored packing
  // retain their presentation and layout contracts.
  const automaticArchitecture = !retained && sourceView === undefined && options.architectureLinks === true &&
    isPresentationContractV2Pin(presentation.contractPin) && presentation.edgeLabelWrap !== "legacy" &&
    !options.hints?.composition && !options.hints?.grouping && !options.hints?.ordering && !options.hints?.rootOrder &&
    Object.values(presentation.entities).some(entry => entry.form === "card" || entry.form === "container") &&
    Object.values(presentation.entities).every(entry => {
      const text = entry.form === "container"
        ? { ...entry.text, subtitle: zoneDescriptionOf(entry.text) ?? entry.text.subtitle ?? "" } : entry.text;
      return missingR7EntityFields(entry.form, text).length === 0;
    });

  const narrowCards = !retained && isNarrowLayoutWidth(options.targetWidth);
  const twoUpPortrait = narrowCards && (automaticArchitecture ||
    (options.compactPortrait === true && options.phoneKeepsWideCards === true));
  const completeText = narrowCards && options.compactPortrait !== true && !options.architectureLinks;
  const cardWidthOf = (occurrence: OccurrenceRef): number =>
    anatomyCardGeometry(occurrenceAnatomy(occurrence)).width;
  const narrowScale = resolveMinReadableScale(options.minReadableScale, 1);
  const sceneBoxCache = planCtx?.shared?.sceneBoxCache ?? new Map<string, ReturnType<typeof measureSceneBox>>();
  const sceneBoxAt = (id: OccurrenceRef, width: number | undefined, collapsed: boolean, rowHeight?: number) => {
    const foldableCard = options.foldableCards === true;
    const key = `${id}|${width}|${collapsed}|${foldableCard}` + (rowHeight === undefined ? "" : `|${rowHeight}`);
    let box = sceneBoxCache.get(key);
    if (box === undefined) {
      const rawEntry = presentation.entities[id];
      const archimateEntity = document.entities[projected.entityOccurrences[id]?.entity!];
      const entry = rawEntry === undefined ? undefined : { ...rawEntry, anatomy: occurrenceAnatomy(id) };
      const kind = kinds.get(keyOf(id)!);
      const expanded = kind === "container-expanded" || kind === "legend-expanded";
      const fullHeight = fullSizeCards?.[id] ? uniformFullHeight : undefined;
      box = measureSceneBox(expanded && entry?.form === "card" ? { ...entry, form: "container" } : entry,
        id, fullHeight === undefined ? width : CARD_GEOMETRY.width, collapsed, measure, metrics.containerPadding,
        completeText,
        fullHeight ?? fixed?.get(keyOf(id)!)?.height,
        foldableCard && kind === "leaf", archimateEntity?.profile, fullHeight ?? rowHeight,
        automaticArchitecture && (kind === "leaf" || kind === "container-collapsed"));
      // ArchiMate keeps one card size per sheet and 72 above the first row.
      if (archimateEntity && usesArchimateNotation(archimateEntity, rawEntry?.fixedComponent)) {
        if (kind === "leaf" || collapsed) {
          const side = archimateEntity.type === "junction" ? ARCHIMATE_JUNCTION_SIZE : undefined;
          const height = options.hints?.archimateCardAspect === "4:3" ? ARCHIMATE_CARD.width * 3 / 4 : ARCHIMATE_CARD.height;
          const cardHeight = collapsed && kind === "leaf" && side === undefined ? Math.min(height, 84) : side ?? height;
          box = { ...box, width: side ?? ARCHIMATE_CARD.width, height: cardHeight, diagnostics: [] };
        } else if (expanded) {
          const floor = ARCHIMATE_ZONE_PADDING.top - anatomyZoneGeometry(occurrenceAnatomy(id)).headerInset - metrics.containerPadding;
          box = { ...box, header: { ...box.header, height: floor }, diagnostics: [] };
        }
      }
      sceneBoxCache.set(key, box);
      if (width === undefined && collapsed) {
        // Placement can reuse the measurement at the width chosen by the card.
        sceneBoxCache.set(`${id}|${box.width}|true|${foldableCard}`, box);
      }
    }
    return box;
  };
  let semanticGraph = planCtx?.shared?.graph;
  if (semanticGraph === undefined) {
    const validationOptions =
      options.bindings === undefined ? { registry: options.registry } : { registry: options.registry, bindings: options.bindings };
    const diagnostics = [...validateDocument(document, validationOptions), ...validateFlows(document)];
    if (hasErrors(diagnostics)) {
      return refusedLayout(
        [{ code: "document-invalid", path: "document", message: "diagram-core refuses this document" }],
        diagnostics,
      );
    }
    const read = readMeasuredGraph(document, options.registry);
    if ("refusals" in read) return refusedLayout(read.refusals);
    semanticGraph = read.graph;
    if (planCtx?.shared !== undefined) planCtx.shared.graph = semanticGraph;
  }
  const arch = options.architectureLinks === true;
  const r7Pres = isR7ConnectorPresentation(presentation, sourceView, document);
  // Keep authored R7 compositions (H2 / r7-category-tone) on their validated layout.
  // Newly opted-in complete generic@2 v1-anatomy compositions choose facing sides.
  const nativeComposed = arch && options.hints?.composition !== undefined && !r7Pres;
  const chooseFaces = arch && (!options.hints?.composition || narrowCards || !r7Pres);
  // Retaining an ArchiMate drawing must preserve its native connector clearances.
  const r7Routing = (retained !== undefined && document.profileRefs[0] === "generic@2") || arch || r7Pres;
  const routeSpacing = r7Routing ? (options.metrics?.routeSpacing ?? DEFAULT_ROUTE_SPACING) : 0;
  const borderClearance = r7Routing
    ? (options.metrics?.routeBorderClearance ?? DEFAULT_ROUTE_BORDER_CLEARANCE)
    : (options.metrics?.clearance ?? DEFAULT_LAYOUT_METRICS.clearance);
  const dockCornerInset = routeSpacing > 0 ? Math.ceil(routeSpacing / Math.SQRT2) : 0;
  const baseSlotSpacing = options.metrics?.trackSpacing ?? channelMetrics({}, true).trackSpacing;
  const metrics: LayoutMetrics = {
    ...DEFAULT_LAYOUT_METRICS,
    ...options.metrics,
    routeSpacing,
    routeBorderClearance: borderClearance,
    slotSpacing:
      options.metrics?.slotSpacing ??
      (r7Routing ? Math.max(routeSpacing, baseSlotSpacing) : baseSlotSpacing),
  };
  const hints: LayoutHints = options.hints ?? {};
  let composition = hints.composition;
  const zoneRule = r7Routing || composition !== undefined;
  const gaps = resolveGaps(options.hints, metrics);
  const globalStretch = hints.stretch ?? false;
  // Row-pack tunes automatic placement. Authored rectangles bypass packing.
  const rowPack = resolveRowPack(options.rowPack);
  // Portrait rows share the outer arrival with their gutter. Leave the
  // same wall clearance on all four sides of a nested frame. Wide zones
  // keep room for a full arrival inside the frame.
  const contentInset = automaticArchitecture && narrowCards ? 2 * borderClearance : arch && !composition
    ? Math.max(0, metrics.containerPadding - DIAGRAM_SCENE_SPACING.containerPadding) + arrivalRun(metrics.linkStrokeWidth ?? 3.5) + borderClearance
    : metrics.containerPadding;
  const baseGaps = resolveRowGaps(hints, metrics);
  // Budget four extra tracks along a row and one across it before routing.
  // A pill can wrap in this space without changing the path or the packing.
  const rowGaps = arch && !composition ? {
    ...baseGaps,
    cardX: hints.cardGapX ?? Math.min(baseGaps.maxX, baseGaps.cardX + 4 * routeSpacing),
    cardY: hints.cardGapY ?? Math.min(baseGaps.maxY, baseGaps.cardY + routeSpacing),
  } : { ...baseGaps };
  let zoneGutter = resolveRowGaps(hints, metrics, zoneRule).zoneX;
  {
    const refusals: LayoutRefusal[] = [...validateRowPack(rowPack)];
    // §3.7: a sibling-gap override above the axis cap refuses; it is never silently capped.
    const refuseGap = (path: string, name: string, value: number, cap: number): void => {
      if (Number.isFinite(value) && value >= 0 && value <= cap) return;
      refusals.push({
        code: "layout-hint-invalid",
        path,
        message: `the sibling gap ${name} is within [0, ${String(cap)}] (axis cap), got ${String(value)}`,
      });
    };
    refuseGap("hints.cardGapX", "cardGapX", rowGaps.cardX, rowGaps.maxX);
    refuseGap("hints.zoneGapX", "zoneGapX", hints.zoneGapX ?? rowGaps.zoneX, rowGaps.maxX);
    refuseGap("hints.cardGapY", "cardGapY", rowGaps.cardY, rowGaps.maxY);
    refuseGap("hints.zoneGapY", "zoneGapY", hints.zoneGapY ?? rowGaps.zoneY, rowGaps.maxY);
    // A group's `gapAfter` lands on whichever axis its level packs along: it is held to both caps.
    const visitGap = (group: LayoutGroup, path: string): void => {
      if (group.gapAfter !== undefined) {
        refuseGap(`${path}.gapAfter`, `gapAfter of group ${group.id}`, group.gapAfter, Math.min(rowGaps.maxX, rowGaps.maxY));
      }
      for (const item of group.items) if (isLayoutGroup(item)) visitGap(item, `${path}.items.${item.id}`);
    };
    for (const group of hints.grouping ?? []) visitGap(group, `hints.grouping.${group.id}`);
    if (refusals.length > 0) return refusedLayout(refusals);
  }

  // Step 1 — resolve: the measured path never rebuilds occurrences or
  // endpoints. It takes the M1-c projectView output as the authority for
  // occurrence records, identities, group membership, styles, titles,
  // filters, exclusions and endpoint provenance, and only assigns geometry
  // to the visible projected occurrences. Every transition recomputes from
  // the retained source.
  const occurrenceOf = (entity: EntityRef): OccurrenceRef => occurrenceRef(`e.${localIdOf(entity)}`);
  // Authored 16:9 grids rely on their individual card measurements for text and aspect.
  if (!retained && hints.composition?.aspect !== "16:9" && sourceView?.presentation.anatomy === "v2") {
    const groups = new Set(Object.values(sourceView.groups).map(group => group.occurrence));
    const leaves = Object.values(sourceView.entityOccurrences).filter(({ id, entity }) => {
      const entry = presentation.entities[id];
      const profile = document.entities[entity]?.profile;
      return entry?.form === "card" && !entry.fixedComponent && !entry.bandLayer &&
        (entry.anatomy === undefined || inheritedAnatomy in entry) &&
        sourceView.presentation.entityAnatomy?.[id] === undefined && !groups.has(id) &&
        semanticGraph.nodes.get(entity)?.kind === "node" && (profile === "generic@1" || profile === "generic@2");
    });
    const compact = anatomyCardGeometry("v2");
    const probe = ({ id, entity }: typeof leaves[number], anatomy: DiagramAnatomy, completeText: boolean) =>
      measureSceneBox({ ...presentation.entities[id]!, anatomy }, id, undefined, false,
        measure, undefined, completeText, undefined, options.foldableCards, document.entities[entity]?.profile);
    const original = leaves.map(leaf => probe(leaf, "v2", completeText));
    if (original.some(box => box.width > compact.width || box.height > compact.height ||
      box.diagnostics.some(diagnostic => diagnostic.code === "card-overflow"))) {
      // Reserve the full anatomy's text height only under the original complete-text policy.
      if (completeText) {
        uniformFullHeight = leaves.reduce((max, leaf) => Math.max(max, probe(leaf, "v1", true).height), uniformFullHeight);
      }
      fullSizeCards = Object.fromEntries(leaves.map(({ id }) => [id, true]));
    }
  }
  const collapsedOccurrences =
    options.collapsed !== undefined
      ? new Set<OccurrenceRef>(options.collapsed)
      : sourceView !== undefined
        ? new Set<OccurrenceRef>([...collapsedOf(sourceView)] as OccurrenceRef[])
        : new Set<OccurrenceRef>();
  const synthesizeRetained = (): ViewDocument => {
    // Memberships mirror the semantic containment tree, with the M1-c fold
    // group ids, so the projection can fold the synthesized view: without
    // them every member would stay visible under any collapse. A fold
    // binding requires a container or a validated ArchiMate parent whose
    // notation allows children. The projection supplies routing ancestors.
    const foldResolver = createTypeResolver(document);
    const bindsFoldGroup = (parent: EntityRef): boolean => {
      const entity = document.entities[parent];
      const profile = entity === undefined ? undefined : options.registry.get(entity.profile as never);
      if (entity === undefined || profile === undefined) return false;
      const resolution = foldResolver.resolve(profile, entity.type);
      return resolution.ok && (entity.profile === ARCHIMATE2_PROFILE_ID ? ARCHIMATE_NESTABLE_TYPES.includes(entity.type) : resolution.resolved.container);
    };
    const entityOccurrences: Record<string, EntityOccurrence> = {};
    const synthesizedGroups: Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }> = {};
    for (const id of semanticGraph.nodes.keys()) {
      const occurrence = occurrenceOf(id);
      const parent = semanticGraph.nodes.get(id)?.parent;
      const group = parent === undefined || !bindsFoldGroup(parent) ? undefined : foldGroupId(occurrenceOf(parent));
      entityOccurrences[occurrence] = {
        id: occurrence,
        entity: id,
        ...(group === undefined ? {} : { group }),
        geometry: { x: 0, y: 0, width: FIXED_CARD_WIDTH, height: 200 },
      };
      if (group !== undefined) {
        const parentOccurrence = occurrenceOf(parent as EntityRef);
        synthesizedGroups[group] ??= { id: group, occurrence: parentOccurrence };
      }
    }
    const portOccurrences: Record<string, PortOccurrence> = {};
    const coded = (value: string): string => `${value.length}.${value}`;
    for (const portId of Object.keys(document.ports ?? {}).sort(byString)) {
      const port = (document.ports as Record<string, { owner?: EntityRef }>)[portId];
      const owner = (port as { owner?: EntityRef })?.owner;
      if (owner === undefined || !semanticGraph.nodes.has(owner)) continue;
      const occurrence = occurrenceRef(`p.s.${coded(localIdOf(portId as PortRef))}`);
      portOccurrences[occurrence] = {
        id: occurrence,
        port: portId as PortRef,
        ownerOccurrence: occurrenceOf(owner),
        side: "south",
        order: 0,
        anchor: 0,
      };
    }
    const relationOccurrences: Record<string, RelationOccurrence> = {};
    // Relation endpoints don't take card ports. Retain them through projection
    // and attach to the transfer after all ordinary routes have settled.
    for (const key of semanticGraph.shaftRelations ?? []) {
      const relation = document.relations[key]!;
      const id = occurrenceRef(`r.${localIdOf(relation.id)}`);
      relationOccurrences[id] = { id, relation: relation.id, endpoints: relation.endpoints.map(({ role, target }) => ({
        role, occurrence: occurrenceRef(`${target.startsWith("relation:") ? "r" : "e"}.${localIdOf(target)}`),
      })) };
    }
    for (const edge of semanticGraph.edges) {
      const occurrence = occurrenceRef(`r.${localIdOf(edge.id)}`);
      const sourceOccurrence =
        edge.source.port === undefined
          ? occurrenceOf(edge.source.entity)
          : occurrenceRef(`p.s.${coded(localIdOf(edge.source.port))}`);
      const targetOccurrence =
        edge.target.port === undefined
          ? occurrenceOf(edge.target.entity)
          : occurrenceRef(`p.s.${coded(localIdOf(edge.target.port))}`);
      const style = relationPresentationFor(presentation.relations, occurrence, edge.id);
      relationOccurrences[occurrence] = {
        id: occurrence,
        relation: edge.id,
        endpoints: [
          { role: "source", occurrence: sourceOccurrence },
          { role: "target", occurrence: targetOccurrence },
        ],
        ...(style?.strokeStyle === undefined ? {} : { strokeStyle: style.strokeStyle }),
        ...(style?.arrowhead === undefined ? {} : { arrowhead: style.arrowhead }),
        ...(style?.emphasis === undefined ? {} : { emphasis: style.emphasis }),
      };
    }
    return {
      viewId: options.viewId ?? viewRef("layout"),
      semanticDocumentId: document.documentId,
      revision: document.revision,
      entityOccurrences,
      relationOccurrences,
      portOccurrences,
      groups: synthesizedGroups,
      filters: [],
      presentation: { camera: { x: 0, y: 0, zoom: 1 }, diagram: persistableDiagramPresentation(presentation) },
    };
  };
  let projected: ViewDocument;
  if (sourceView !== undefined) {
    try {
      const stripped = stripProjections(sourceView);
      projected = projectView(document, stripped, [...collapsedOccurrences]);
    } catch {
      const stampedGroups = stampFoldGroups(sourceView, collapsedOccurrences) as ViewDocument["groups"];
      projected = { ...sourceView, groups: stampedGroups };
    }
  } else {
    const retained = synthesizeRetained();
    try {
      projected = projectView(document, retained, [...collapsedOccurrences]);
    } catch {
      projected = retained;
    }
  }
  const flowOccurrences = new Set<string>();
  for (const occurrence of Object.values(projected.relationOccurrences)) {
    if (document.relations[occurrence.relation]?.type !== "flow-step") continue;
    if (flowOccurrences.has(occurrence.relation)) return refusedLayout([{ code: "document-invalid", path: "sourceView.relationOccurrences", message: "one flow step must have at most one occurrence per view" }]);
    flowOccurrences.add(occurrence.relation);
  }
  const flowPlan = planFlows(document, projected, options.registry, options, forced);
  const hasFlows = flowOccurrences.size > 0;
  const flowTokens = { ...DEFAULT_FLOW_TOKENS, ...options.flowTokens };
  const visibleOccurrences = evaluateVisibility({ document, view: projected }).visible;
  const indexed = retained && authoredLayout.occurrenceGraph(semanticGraph, projected, visibleOccurrences);
  if (typeof indexed === "string") return refusedLayout([{ code: "document-invalid", path: "sourceView.groups", message: indexed }]);
  const graph = indexed?.graph ?? semanticGraph;
  const keyOf = (id: OccurrenceRef) => indexed ? indexed.keys.get(id) : projected.entityOccurrences[id]?.entity;
  const entityToOccurrences = new Map<EntityRef, OccurrenceRef[]>();
  for (const occurrence of Object.values(projected.entityOccurrences)) {
    const key = keyOf(occurrence.id);
    if (key === undefined) continue;
    const list = entityToOccurrences.get(key) ?? [];
    list.push(occurrence.id);
    entityToOccurrences.set(key, list);
  }
  for (const list of entityToOccurrences.values()) list.sort(byString);
  // The projected occurrence visibility is the authority for geometry: an
  // entity is drawn when the projected view shows at least one of its
  // occurrences, never because its semantic ancestors stay visible. The
  // representative prefers a visible occurrence so headers, slots and
  // warnings name a drawing the scene actually contains.
  const visibleEntities = new Set<EntityRef>();
  for (const id of [...visibleOccurrences].sort(byString)) {
    const entity = keyOf(id as OccurrenceRef);
    if (entity !== undefined && graph.nodes.has(entity)) visibleEntities.add(entity);
  }
  const visible = (id: EntityRef): boolean => visibleEntities.has(id);
  const representativeOf = (entity: EntityRef): OccurrenceRef => {
    const list = entityToOccurrences.get(entity) ?? [];
    return (
      list.find((occurrence) => visibleOccurrences.has(occurrence)) ?? list[0] ?? occurrenceOf(entity)
    );
  };
  const anatomyOverrides = Object.fromEntries(Object.keys(projected.entityOccurrences).flatMap((id) => {
    const anatomy = presentation.entities[id]?.anatomy ?? sourceView?.presentation.entityAnatomy?.[id];
    return anatomy === undefined || anatomy === (projected.presentation.anatomy ?? "v1") ? [] : [[id, anatomy]];
  }));
  const { entityAnatomy: _previousAnatomy, ...projectedPresentation } = projected.presentation;
  const foldMetadata: MeasuredFoldMetadata = {
    keyOf,
    groups: projected.groups as Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }>,
    filters: [...projected.filters],
    presentationState: {
      ...projectedPresentation,
      ...(Object.keys(anatomyOverrides).length === 0 ? {} : { entityAnatomy: anatomyOverrides }),
      diagram: persistableDiagramPresentation(presentation, !!retained),
    },
    summaryLabels: projected.summaryLabels,
    projected,
    representativeOf,
  };
  // An entity draws collapsed when its projected representative occurrence is
  // folded; hidden members keep their leaf kind but never reach geometry.
  const isCollapsed = (id: EntityRef): boolean => collapsedOccurrences.has(representativeOf(id));
  const classify = (id: EntityRef): OccurrenceKind => {
    const node = graph.nodes.get(id)!;
    const form = formOf(presentation, representativeOf(id));
    if (form === "legend-key") return "legend-key";
    if (form === "legend") return isCollapsed(id) ? "legend-collapsed" : "legend-expanded";
    if (form === "container" || node.kind === "container") {
      return isCollapsed(id) ? "container-collapsed" : "container-expanded";
    }
    return "leaf";
  };
  const kinds = new Map<EntityRef, OccurrenceKind>();
  for (const id of graph.nodes.keys()) kinds.set(id, classify(id));

  const containerEntities = new Set<EntityRef>();
  for (const node of graph.nodes.values()) {
    const kind = kinds.get(node.id);
    if (
      node.kind === "container" ||
      kind === "container-expanded" ||
      kind === "container-collapsed" ||
      kind === "legend-expanded" ||
      kind === "legend-collapsed"
    ) {
      containerEntities.add(node.id);
    }
  }
  const hintRefusals = validateHints(hints, {
    roots: new Set(graph.roots),
    parentOf: new Map([...graph.nodes.values()].map((node) => [node.id, node.parent] as const)),
    containers: containerEntities,
  });
  if (hintRefusals.length > 0) return refusedLayout(hintRefusals);

  const childOrder = (parent: EntityRef, children: readonly EntityRef[]): EntityRef[] => {
    const live = children.filter(visible);
    if (kinds.get(parent) === "legend-expanded") {
      const order = (presentation.legends as Record<string, { order: readonly EntityRef[] }>)[representativeOf(parent)]
        ?.order;
      return resolveOrder(live, order);
    }
    return resolveOrder(live, hints.ordering?.[parent]);
  };

  // Placement follows the projected visibility: a visible entity is laid out
  // inside its nearest visible expanded ancestor, while a visible entity
  // under a collapsed or hidden ancestor is lifted to the enclosing level.
  // For groupings that mirror the containment tree this is exactly the
  // semantic nesting; it only differs when an authored grouping does.
  const placementParentOf = (id: EntityRef): EntityRef | undefined => {
    let current = graph.nodes.get(id)?.parent;
    while (current !== undefined) {
      if (visible(current)) {
        const kind = kinds.get(current);
        if (kind === "container-expanded" || kind === "legend-expanded") return current;
      }
      current = graph.nodes.get(current)?.parent;
    }
    return undefined;
  };
  const placedChildrenOf = (id: EntityRef): EntityRef[] => {
    const kind = kinds.get(id);
    if (kind !== "container-expanded" && kind !== "legend-expanded") return [];
    return [...graph.nodes.keys()].filter((child) => visible(child) && placementParentOf(child) === id);
  };

  const isArchimate = isArchimateDocument(document);
  const fixed = retained && authoredLayout.placeAuthored(retained, [...visibleEntities].sort(byString), representativeOf, placementParentOf, id => {
    const kind = kinds.get(id);
    if (kind !== "container-collapsed" && kind !== "legend-collapsed") return undefined;
    if (isArchimate) return ARCHIMATE_CARD;
    const { width, height } = anatomyCardGeometry(occurrenceAnatomy(representativeOf(id)));
    return { width, height };
  });
  // Phone restack gate (owner rule: wide views stay byte-identical to
  // origin/main). Hoisted above the tab floor so both the zone width floor and
  // the painter's tab inset read the same flag; `hints` is the raw options
  // value here, before any restack rewrite below.
  const keepColumnsGate = !fixed && isArchimate && options.hints?.keepStageColumns === true;
  const archimatePhone =
    !keepColumnsGate && isArchimate &&
    isNarrowLayoutWidth(options.targetWidth);
  // Set when the routing pass proves the phone restack is stacked; published
  // on `fit` at the end (declared here because the routing section runs
  // deep inside the pass).
  const fitFlags: { stackedArchimatePhone?: boolean } = {};

  const groupEffectiveOf = (group: LayoutGroup, parentEffective: boolean): boolean =>
    effectiveStretch(group.stretch, parentEffective);

  /** Stretch context of one member: its innermost group, else the global flag. */
  const contextStretchOf = (member: EntityRef): boolean => {
    let bestEffective = globalStretch;
    let bestDepth = -1;
    const visit = (group: LayoutGroup, depth: number, parentEffective: boolean): void => {
      const effective = groupEffectiveOf(group, parentEffective);
      if (groupLeaves(group).includes(member) && depth > bestDepth) {
        bestEffective = effective;
        bestDepth = depth;
      }
      for (const item of group.items) if (isLayoutGroup(item)) visit(item, depth + 1, effective);
    };
    for (const group of hints.grouping ?? []) visit(group, 0, globalStretch);
    return bestDepth >= 0 ? bestEffective : globalStretch;
  };

  // Widths: (a) unwrapped header width at the toggle-reduced allocation,
  // (b) packed children plus insets, (c) stretch as an authored override.
  const unwrappedHeaderWidth = (id: EntityRef): number => {
    const slots = slotTexts(document, presentation, representativeOf(id), id);
    const width = headerAvailableWidth(UNWRAPPED_PROBE_WIDTH, true);
    let widest = 0;
    for (const role of ["kicker", "title"] as const) {
      const text = slots[role];
      if (text === undefined) continue;
      widest = Math.max(widest, measure({ text, role, availableWidth: width, allocatedLines: 1, folded: false }).width);
    }
    return widest;
  };
  // Owner 02/12 (DS-DEFECTS D2): an unfolded container widens for its
  // description the way it widens for its title — one line across the frame
  // between the header-rule insets — up to the complete-box ceiling; a longer
  // description wraps (every line reserved) instead of stretching the scene.
  const headerFloorOf = (id: EntityRef): number => {
    const occurrence = representativeOf(id);
    const geometry = anatomyZoneGeometry(occurrenceAnatomy(occurrence));
    const hasIcon = presentation.entities[occurrence]?.icon !== "none";
    const reserve = geometry.headerTextInset - (hasIcon ? 0 : geometry.iconSize + geometry.iconTextGap);
    const header = unwrappedHeaderWidth(id) + reserve;
    const slots = slotTexts(document, presentation, occurrence, id);
    const description = kinds.get(id) === "legend-expanded" ? undefined : zoneDescriptionOf(slots);
    if (description === undefined) return Math.max(geometry.collapsedWidth, header);
    const oneLine = measure({ text: description, role: "subtitle", availableWidth: UNWRAPPED_PROBE_WIDTH, allocatedLines: 1, folded: false }).width;
    const { maxWidth, maxTitleWidth, widthStep, titleLines } = COMPLETE_CARD_GEOMETRY;
    let floor = Math.max(geometry.collapsedWidth,
      Math.min(maxWidth, Math.max(header, oneLine + geometry.ruleInsetStart + geometry.ruleInsetEnd)));
    const title = slots.title;
    if (title !== undefined && title.length <= 80) {
      const ceiling = Math.min(header, maxTitleWidth);
      while (floor < ceiling && measure({ text: title, role: "title", availableWidth: floor - reserve,
        allocatedLines: titleLines, folded: false }).overflow) {
        floor = Math.min(ceiling, floor + widthStep);
      }
    }
    return floor;
  };
  // H2.6 (d): on fresh v2 scenes (no r7 source view) a zone header wider than
  // its content wraps at the content width instead of widening the whole
  // column; r7-migrated scenes keep their source-anchored header measures. The
  // header floor still applies when the content defines no width of its own,
  // so an empty zone never loses its header floor.
  const toggleOff = CARD_GEOMETRY.toggleBoxSize + CARD_GEOMETRY.toggleInset;
  const tabMeasure = cardMeasureFromLines(measure, false);
  const queryZoneTab = (id: EntityRef, width: number, height: number, full?: boolean) => {
    const occ = representativeOf(id), ent = archimateEntityOf(document, id), hdr = presentation.entities[occ];
    if (!usesArchimateNotation(ent, hdr?.fixedComponent)) return undefined;
    const s = slotTexts(document, presentation, occ, id);
    return getProfilePainter("archimate").archimateZoneTab({
      ...(hdr?.align ? { align: hdr.align } : {}), ...(hdr?.foldSide ? { foldSide: hdr.foldSide } : {}),
      ...(archimatePhone ? { phoneInset: true } : {}),
      document, entity: id, width, height, zone: true, measure: tabMeasure,
      text: { title: s.title ?? "", ...(s.kicker === undefined ? {} : { kicker: s.kicker }), ...(full ? { ...(s.subtitle === undefined ? {} : { subtitle: s.subtitle }), ...(s.detail === undefined ? {} : { detail: s.detail }), ...(s.body === undefined ? {} : { body: s.body }) } : {}) },
    });
  };
  const archimateTabFloor = (id: EntityRef): number => {
    if (!isArchimate || archimateEntityOf(document, id)?.type !== "grouping") return 0;
    const t = queryZoneTab(id, UNWRAPPED_PROBE_WIDTH, ARCHIMATE_ZONE_PADDING.top);
    // The toggleInset clearance before a right-side fold button is a phone
    // restack rule only; wide keeps the origin/main floor (t.width + toggleOff).
    return t ? Math.min(2 * ARCHIMATE_CARD.width, t.width + (presentation.entities[representativeOf(id)]?.foldSide === "left" ? 0 : toggleOff + (archimatePhone ? CARD_GEOMETRY.toggleInset : 0))) : 0;
  };
  const headerWrapsToContent = sourceView === undefined;
  const zoneWidthOf = (floor: number, contentWidth: number, hasContent: boolean): number => {
    const outer = hasContent && headerWrapsToContent ? contentWidth : Math.max(floor, contentWidth);
    // A leaf card wider than the phone frame (460 px `v1`) cannot be painted
    // narrower, so a frame never narrows below the cards it holds: the drawing
    // scales to the column instead of leaving cards painted past their frame.
    return narrowRestackActive ? Math.min(outer, Math.max(narrowZoneMax, hasContent && phoneLeafOverflows() ? contentWidth : 0)) : outer;
  };
  const isStretchedBox = (id: EntityRef): boolean => {
    const kind = kinds.get(id);
    return kind === "container-expanded" || kind === "legend-expanded";
  };
  // Seat detached legends against the final drawing, after routing.
  const detachedLegend = automaticArchitecture ? [...graph.nodes.keys()].sort(byString).find(id =>
    visible(id) && kinds.get(id) === "legend-expanded" && placementParentOf(id) === undefined &&
    !graph.edges.some(edge => edge.source.entity === id || edge.target.entity === id)) : undefined;
  const detachedLegendGap = 4;
  const detachedLegendInset = 12;
  const detachedLegendRowHeight = 26;
  // §6.4: declaration order of the root level; unlisted roots follow in UTF-16 order.
  const rootOrder = resolveOrder(
    [...graph.nodes.keys()].filter((id) => visible(id) && id !== detachedLegend && placementParentOf(id) === undefined).sort(byString),
    hints.rootOrder,
  );
  // F1 narrow restack: below the phone width, a composed root grid with more
  // than one stage column is re-solved single-column (bands/cells stacked
  // vertically), ordered so linked zones stay adjacent: a long cross-stack
  // link must route around the zones between its endpoints and would widen
  // the narrow viewBox back to (or past) the wide one. Wide keeps the
  // authored grid. Collapsed inputs share the same treatment because
  // `rootOrder` already reflects the fold state.
  // Real single-column restack for composed generic@2 staged grids
  // (containers with zones and labelled cross-band links): the root grid is
  // only the first half — zone interiors stay column via `stacks`, but card
  // widths and cross-band routes must also fit the phone width, otherwise
  // the narrow viewBox stays ~1330 wide (defect A). All narrow-only branches
  // below are gated on `narrowRestackActive`, so wide stays byte-identical.
  // Tiny scenes (two visible roots or fewer) keep the authored layout: there
  // is no multi-zone stack to win back, and forcing vertical docks obstructs
  // their short links (defect B r7 scene).
  // Layered ArchiMate views read down the phone by default. Each
  // authored staged grid — the root AND each nested container — is re-solved
  // single-column (organization's actors hold four stage columns inside), so
  // the drawing fits the phone width instead of overflowing it sideways.
  // Pilot grid adjustments must never move retained rectangles or locks.
  // `archimatePhone` is hoisted above the tab floor (line ~1290) so the zone
  // width floor and the painter's tab inset read the same gate; `keepColumns`
  // here is the same condition on the resolved `hints`.
  const keepColumns = !fixed && isArchimate && hints.keepStageColumns === true;
  const narrowRestackActive =
    !twoUpPortrait && !keepColumns && (archimatePhone
      ? composition?.grids !== undefined && rootOrder.length > 0
      : options.targetWidth <= PHONE_MAX_WIDTH &&
        composition?.grids.root !== undefined &&
        Array.isArray(composition.grids.root.stage_columns) &&
        composition.grids.root.stage_columns.length > 1 &&
        rootOrder.length > 2);
  // Reserve the phone column for zones and its padded interior for leaves.
  const narrowZoneMax = options.targetWidth - 10;
  const narrowLeafMax = narrowZoneMax - 2 * contentInset;
  /** True when some leaf card's anatomy is wider than the phone frame itself. */
  const phoneLeafOverflows = (): boolean =>
    narrowRestackActive && (arch || options.phoneKeepsWideCards === true) && [...kinds].some(([id, kind]) => kind === "leaf" && cardWidthOf(representativeOf(id)) > narrowZoneMax);
  const topRootOf = (id: EntityRef): EntityRef => {
    let current = id;
    let parent = placementParentOf(current);
    while (parent !== undefined) {
      current = parent;
      parent = placementParentOf(current);
    }
    return current;
  };
  if (narrowRestackActive) {
    const pairWeight = new Map<string, number>();
    const pairKey = (left: EntityRef, right: EntityRef): string =>
      left < right ? `${left}|${right}` : `${right}|${left}`;
    for (const edge of graph.edges) {
      const left = topRootOf(edge.source.entity);
      const right = topRootOf(edge.target.entity);
      if (left === right) continue;
      const key = pairKey(left, right);
      pairWeight.set(key, (pairWeight.get(key) ?? 0) + 1);
    }
    const stackedOrder = sortNarrowStackByAdjacency(
      rootOrder,
      (left, right) => pairWeight.get(pairKey(left, right)) ?? 0,
    );
    composition = {
      ...composition!,
      grids: {
        ...composition!.grids,
        root: narrowRestackGridForPhone(composition!.grids.root!, stackedOrder),
      },
    };
  }
  // archimate@2 phone: the nested staged grids are re-solved single-column too,
  // each scope ordered by its own relation adjacency (a link between two
  // children keeps them neighbours), so no card row overflows the column.
  if ((archimatePhone || twoUpPortrait) && composition?.grids !== undefined) {
    const grids = composition.grids;
    const restacked: Record<string, LayoutGrid> = {};
    const childScopeOf = (id: EntityRef, members: ReadonlySet<EntityRef>): EntityRef | undefined => {
      let current: EntityRef | undefined = id;
      while (current !== undefined) {
        if (members.has(current)) return current;
        current = placementParentOf(current);
      }
      return undefined;
    };
    const adjacencyOrder = (children: readonly EntityRef[]): EntityRef[] => {
      if (children.length <= 2) return [...children];
      const members = new Set(children);
      const weight = new Map<string, number>();
      const keyOf = (left: EntityRef, right: EntityRef): string =>
        left < right ? `${left}|${right}` : `${right}|${left}`;
      for (const edge of graph.edges) {
        const left = childScopeOf(edge.source.entity, members);
        const right = childScopeOf(edge.target.entity, members);
        if (left === undefined || right === undefined || left === right) continue;
        const key = keyOf(left, right);
        weight.set(key, (weight.get(key) ?? 0) + 1);
      }
      return sortNarrowStackByAdjacency(children, (left, right) => weight.get(keyOf(left, right)) ?? 0);
    };
    for (const scopeKey of Object.keys(grids).sort(byString)) {
      const grid = (grids as Readonly<Record<string, LayoutGrid | undefined>>)[scopeKey];
      if (grid === undefined) continue;
      const children = scopeKey === "root" ? rootOrder : placedChildrenOf(scopeKey as EntityRef);
      // Inherited cells still name the wide tracks. Materialise the root
      // tracks before collapsing them, or a child in column 2+ loses its box.
      const tracks = hints.composition?.grids.root.stage_columns;
      const local = grid.stage_columns === "inherit" && Array.isArray(tracks) ? { ...grid, stage_columns: tracks } : grid;
      restacked[scopeKey] = twoUpPortrait
        ? restackPortraitGrid(local, () => adjacencyOrder(children), id => spansPortraitRow(id, placedChildrenOf))
        : narrowRestackGridForPhone(local, adjacencyOrder(children));
    }
    composition = { ...composition, grids: restacked as typeof composition.grids };
  }
  const orderedChildren = new Map<EntityRef, EntityRef[]>();
  const orderedChildrenOf = (id: EntityRef): EntityRef[] => {
    let ordered = orderedChildren.get(id);
    if (ordered === undefined) {
      ordered = childOrder(id, placedChildrenOf(id));
      orderedChildren.set(id, ordered);
    }
    return ordered;
  };
  /** §4.1 level key: `root`, or the representative occurrence of the placement parent. */
  const levelKeyOf = (parent: EntityRef | undefined): string =>
    parent === undefined ? ROOT_LEVEL_KEY : representativeOf(parent);

  // DC-2a placement (§3.3): one packing function for the root and every
  // expanded zone. A level is a `Run` of boxes in reading order; authored
  // groups partition it into sub-runs, each packed on its own in its authored
  // direction (§3.7: `rows` = horizontal shelves, `columns` = vertical
  // shelves), the ungrouped siblings forming one more run.
  type RunItem =
    | { readonly entity: EntityRef }
    | { readonly run: Run; readonly gapAfter: number | undefined };
  interface Run {
    /** Orientation, shelf and gutter key: the level key, suffixed for a sub-run. */
    readonly key: string;
    readonly mode: "auto" | LevelOrientation;
    readonly items: readonly RunItem[];
    readonly stretch: boolean;
  }
  const buildGroupRun = (group: LayoutGroup, key: string, parentEffective: boolean): Run => {
    const stretch = effectiveStretch(group.stretch, parentEffective);
    const items: RunItem[] = [];
    for (const item of group.items) {
      if (isLayoutGroup(item)) {
        const run = buildGroupRun(item, `${key}/${item.id}`, stretch);
        if (run.items.length > 0) items.push({ run, gapAfter: item.gapAfter });
      } else if (visible(item)) {
        items.push({ entity: item });
      }
    }
    return { key, mode: group.direction, items, stretch };
  };
  const buildLevelRun = (parent: EntityRef | undefined, ordered: readonly EntityRef[]): Run => {
    const key = levelKeyOf(parent);
    const inherited = parent === undefined ? globalStretch : contextStretchOf(parent);
    const parts = groupsForLevel(ordered, hints);
    if (parts === undefined) return { key, mode: "auto", items: ordered.map((entity) => ({ entity })), stretch: inherited };
    const items: RunItem[] = parts.map((part) =>
      part.group === undefined
        ? {
            run: { key: `${key}#rest`, mode: "auto", items: part.members.map((entity) => ({ entity })), stretch: inherited },
            gapAfter: undefined,
          }
        : { run: buildGroupRun(part.group, `${key}#${part.group.id}`, globalStretch), gapAfter: part.group.gapAfter },
    );
    return { key, mode: "auto", items, stretch: false };
  };
  const itemHasZone = (item: RunItem): boolean =>
    "entity" in item ? kinds.get(item.entity) !== "leaf" : runHasZone(item.run);
  const runHasZone = (run: Run): boolean => run.items.some(itemHasZone);
  const shelfHasZone = (run: Run, shelf: readonly number[]): boolean =>
    shelf.some((slot) => itemHasZone(run.items[slot]!));

  // Drawn edges: the link occurrences the projected view draws. Internal
  // edges under a collapse are excluded by the same visibility; every
  // surviving edge carries its projected representative endpoints, and
  // geometry follows those endpoints, never the semantic ancestry.
  const resolveDrawnEnd = (occurrence: OccurrenceRef): DrawnEnd | undefined => {
    const entityOccurrence = projected.entityOccurrences[occurrence];
    if (entityOccurrence !== undefined && visibleOccurrences.has(occurrence)) {
      return { entity: keyOf(occurrence)! };
    }
    const portOccurrence = projected.portOccurrences[occurrence];
    if (portOccurrence !== undefined && visibleOccurrences.has(occurrence)) {
      const owner = projected.entityOccurrences[portOccurrence.ownerOccurrence];
      if (owner === undefined || !visibleOccurrences.has(portOccurrence.ownerOccurrence)) return undefined;
      return { entity: keyOf(owner.id)!, port: portOccurrence.port };
    }
    return undefined;
  };
  const unsupportedAttachments: LayoutWarning[] = [];
  const attachments: { id: RelationRef; shaft: RelationRef; card: EntityRef; reverse: boolean; passable: Set<EntityRef> }[] = [];
  const drawnEdges: DrawnEdge[] = [];
  for (const occurrence of Object.values(projected.relationOccurrences).sort((left, right) =>
    byString(left.id, right.id),
  )) {
    const semantic = document.relations[occurrence.relation];
    const owner = semantic === undefined ? undefined : options.registry.get(semantic.profile);
    if (semantic === undefined || owner === undefined || !isMeasuredDrawnRelation(document, owner, semantic) || !relationVerdict(projected, semantic, document).visible) continue;
    const sourceEnd = occurrence.endpoints.find((endpoint) => endpoint.role === "source");
    const targetEnd = occurrence.endpoints.find((endpoint) => endpoint.role === "target");
    if (sourceEnd === undefined || targetEnd === undefined) continue;
    const source = resolveDrawnEnd(sourceEnd.occurrence);
    const target = resolveDrawnEnd(targetEnd.occurrence);
    if (semantic.profile === ARCHIMATE2_PROFILE_ID && visibleOccurrences.has(occurrence.id)) {
      const shaft = projected.relationOccurrences[source === undefined ? sourceEnd.occurrence : targetEnd.occurrence];
      const card = source ?? target;
      if (shaft && !card) unsupportedAttachments.push({ code: "route-obstructed", refs: [occurrence.id], message: "an attachment requires a card at one end" });
      if (shaft && card) attachments.push({
        id: occurrence.id as unknown as RelationRef, shaft: shaft.id as unknown as RelationRef,
        card: card.entity, reverse: source === undefined,
        passable: new Set([...(source ? projectedAncestorsOf(sourceEnd.occurrence) : projectedAncestorsOf(targetEnd.occurrence)),
          ...shaft.endpoints.flatMap(end => projectedAncestorsOf(end.occurrence))]),
      });
    }
    if (source === undefined || target === undefined) continue;
    if (flowPlan.suppressed.has(occurrence.id)) continue;
    drawnEdges.push({ occurrence: occurrence.id, relation: occurrence.relation, source, target });
  }
  const edgeBundles: Record<string, { members: string[]; label: string; title: string; relations?: readonly string[]; chip?: ReturnType<typeof import("./bundleLabel.js").measureBundleLabel> }> = {};
  const liftedPairs = new Map<string, DrawnEdge[]>();
  for (const edge of drawnEdges) {
    // Numbered steps retain the flow planner's bundle carriers and targets.
    if (flowOccurrences.has(edge.relation)) continue;
    const projectedEdge = projected.relationOccurrences[edge.occurrence]!;
    if (!projectedEdge.endpoints.some(end => end.sourceOccurrence !== undefined)) continue;
    let key: string;
    if (r7Routing) {
      // Keep lifted cross-zone edges with distinct connector styles apart so
      // bundling never silently drops a strokeStyle, arrowhead, or emphasis from
      // the scene or its automatic link legend (REQ-R7-05 / REQ-R7-11 / REQ-R7-12).
      const relStyle = relationPresentationFor(presentation.relations, projectedEdge.id, projectedEdge.relation);
      const { strokeStyle, arrowhead, emphasis } = linkStyle(projectedEdge, relStyle);
      key = JSON.stringify([edge.source.entity, edge.target.entity, strokeStyle, arrowhead, emphasis]);
    } else {
      // Legacy @1 path preserves main endpoint-pair bundling regardless of strokeStyle (REQ-R7-28).
      key = JSON.stringify([edge.source.entity, edge.target.entity]);
    }
    const pair = liftedPairs.get(key) ?? [];
    pair.push(edge);
    liftedPairs.set(key, pair);
  }
  const bundled = new Set<string>();
  for (const pair of liftedPairs.values()) {
    if (pair.length < 2) continue;
    const first = pair[0]!;
    const relations = pair.map(edge => edgeLabelOf(document, edge.relation)).filter(label => label !== undefined);
    edgeBundles[first.occurrence] = { members: pair.map(edge => edge.occurrence),
      label: `${pair.length} liaisons`,
      relations, title: relations.join("\n") };
    pair.slice(1).forEach(edge => bundled.add(edge.occurrence));
  }
  for (let index = drawnEdges.length - 1; index >= 0; index -= 1) {
    if (bundled.has(drawnEdges[index]!.occurrence)) drawnEdges.splice(index, 1);
  }
  // Parallel labelled leaf links need room to wrap two independent pills.
  // These caps apply only to leaf rows. Sibling zones still use zoneGutter.
  // Drawing 26 item 2b: the two pills stand side by side, so each axis is
  // opened only to the larger of their smallest wraps (plus margins),
  // never to the cap on that ground alone. Applied once the wraps exist.
  let parallelPairEdges: string[] | undefined;
  if (arch && !composition) {
    const pairs = new Map<string, string>();
    for (const edge of drawnEdges) {
      if (kinds.get(edge.source.entity) !== "leaf" || kinds.get(edge.target.entity) !== "leaf") continue;
      const pair = [edge.source.entity, edge.target.entity].sort().join("|");
      const first = pairs.get(pair);
      if (first !== undefined) {
        parallelPairEdges = [first, edge.occurrence as string];
        break;
      }
      pairs.set(pair, edge.occurrence as string);
    }
  }
  // Keep the mixed-size zone packer for wide overviews with multiple open blocks.
  const cardGrid = automaticArchitecture && (narrowCards || rootOrder.filter(isStretchedBox).length <= 1);
  const gridLabelSize = Math.max(metrics.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE,
    narrowCards ? 8.16 * (2 * CARD_GEOMETRY.width + MAX_CARD_GAP_X + (rootOrder.some(isStretchedBox) ? 4 * borderClearance : 0) + 4) / options.targetWidth : 0);
  const parallelChannel = arch && drawnEdges.length > 2 && kinds.size === 2;
  const portClaims = new Map<string, number>();
  if (hasFlows) for (const edge of drawnEdges) for (const end of projected.relationOccurrences[edge.occurrence]!.endpoints) {
    if (projected.portOccurrences[end.occurrence] !== undefined) portClaims.set(end.occurrence, (portClaims.get(end.occurrence) ?? 0) + 1);
  }
  const slotOf = (edge: DrawnEdge, role: string): string | undefined => {
    const occurrence = projected.relationOccurrences[edge.occurrence]!.endpoints.find((end) => end.role === role)?.occurrence;
    return occurrence !== undefined && (portClaims.get(occurrence) ?? 0) > 1 ? occurrence : undefined;
  };
  const flowRunRanks = new Map([...flowPlan.ranks].filter(([id]) => {
    const edge = drawnEdges.find((candidate) => candidate.occurrence === id);
    return edge !== undefined && slotOf(edge,"source") === undefined && slotOf(edge,"target") === undefined;
  }));
  const filteredGraph: LayoutGraph = {
    nodes: new Map([...graph.nodes].filter(([id]) => visible(id))),
    roots: graph.roots.filter(visible),
    edges: drawnEdges.map((edge) => ({
      ...(flowRunRanks.has(edge.occurrence) ? { flowRank: flowRunRanks.get(edge.occurrence)! } : {}),
      id: edge.occurrence as unknown as RelationRef,
      source:
        edge.source.port === undefined
          ? { entity: edge.source.entity }
          : { entity: edge.source.entity, port: edge.source.port, ...(slotOf(edge,"source") === undefined ? {} : { slot: slotOf(edge,"source")! }) },
      target:
        edge.target.port === undefined
          ? { entity: edge.target.entity }
          : { entity: edge.target.entity, port: edge.target.port, ...(slotOf(edge,"target") === undefined ? {} : { slot: slotOf(edge,"target")! }) },
    })),
  };
  // Edge labels, measured once: keyed by the projected relation occurrence id.
  // Scale measured boxes when `metrics.edgeLabelSize` overrides the default 18 px token.
  const edgeLabelMeasure = scaleEdgeLabelMeasurer(measure, r7Routing ? metrics.edgeLabelSize : undefined, DEFAULT_EDGE_LABEL_SIZE);
  const labelSizes = new Map<RelationRef, { width: number; height: number }>();
  const edgeLayouts = new Map<RelationRef, LineLayout>();
  const wrappedLabels = new Map<RelationRef, readonly LineLayout[]>();
  for (const edge of drawnEdges) {
    if (flowPlan.bundles.some((bundle) => bundle.carrier === edge.occurrence)) continue;
    const label = edgeBundles[edge.occurrence]?.label ?? edgeLabelOf(document, edge.relation);
    if (label === undefined) continue;
    const bundle = edgeBundles[edge.occurrence];
    const chip = bundle?.relations === undefined ? undefined : measureBundleLabel(bundle.relations, edgeLabelMeasure, metrics.bundleLabelMaxWidth, bundle.members.length, false);
    const layout = chip === undefined ? automaticArchitecture
      ? spaceWrappedLabel(label, EDGE_LABEL_WIDTH, edgeLabelMeasure) : edgeLabelMeasure({
      text: label,
      role: "edge-label",
      availableWidth: EDGE_LABEL_WIDTH,
      allocatedLines: DEFAULT_ALLOCATED_LINES["edge-label"],
      folded: false,
    }) : chip.layout;
    if (bundle !== undefined && chip !== undefined) bundle.chip = chip;
    const occurrenceId = edge.occurrence as unknown as RelationRef;
    edgeLayouts.set(occurrenceId, layout);
    if (automaticArchitecture && chip === undefined) {
      wrappedLabels.set(occurrenceId, architectureLabelOptions(label, pinnedArchitectureLabelMeasure, gridLabelSize / DEFAULT_EDGE_LABEL_SIZE));
    }
    labelSizes.set(occurrenceId, { width: layout.width, height: layout.height });
  }
  if (parallelPairEdges !== undefined) {
    const pairWraps = parallelPairEdges.map(id =>
      wrappedLabels.get(id as unknown as RelationRef) ?? []);
    if (pairWraps.some(wraps => wraps.length > 0)) {
      const smallest = (wraps: readonly LineLayout[], pick: (layout: LineLayout) => number) =>
        wraps.length ? Math.min(...wraps.map(pick)) : 0;
      if (hints.cardGapX === undefined) {
        const needX = Math.max(...pairWraps.map(wraps => smallest(wraps, layout => layout.width))) + LABEL_RUN;
        rowGaps.cardX = Math.max(rowGaps.cardX, Math.min(rowGaps.maxX, Math.ceil(needX)));
      }
      if (hints.cardGapY === undefined) {
        const needY = Math.max(...pairWraps.map(wraps => smallest(wraps, layout => layout.height))) + 2 * metrics.labelMargin;
        rowGaps.cardY = Math.max(rowGaps.cardY, Math.min(Math.min(rowGaps.maxY, DIAGRAM_SCENE_SPACING.gapBlockMaxR7), Math.ceil(needY)));
      }
    } else {
      if (hints.cardGapX === undefined) rowGaps.cardX = rowGaps.maxX;
      if (hints.cardGapY === undefined) rowGaps.cardY = Math.min(rowGaps.maxY, DIAGRAM_SCENE_SPACING.gapBlockMaxR7);
    }
  }
  // When a newly opted-in composed scene carries a label wider than the default
  // gap, widen only the gap that carries it (pill width + 2 * routeSpacing).
  const nativeCardGapX = new Map<string, number>();
  if (nativeComposed) {
    for (const edge of drawnEdges) {
      if (kinds.get(edge.source.entity) !== "leaf" || kinds.get(edge.target.entity) !== "leaf") continue;
      const layout = edgeLayouts.get(edge.occurrence as unknown as RelationRef);
      if (layout === undefined) continue;
      const need = Math.ceil(layout.width + 18 + 2 * routeSpacing);
      const sp = placementParentOf(edge.source.entity);
      const tp = placementParentOf(edge.target.entity);
      if (sp === tp) {
        if (hints.cardGapX === undefined && need > rowGaps.cardX) {
          const key = levelKeyOf(sp);
          nativeCardGapX.set(key, Math.max(nativeCardGapX.get(key) ?? 0, need));
        }
      } else if (topRootOf(edge.source.entity) !== topRootOf(edge.target.entity) && hints.zoneGapX === undefined) {
        const zoneNeed = need - 2 * contentInset;
        if (zoneNeed > zoneGutter) zoneGutter = zoneNeed;
      }
    }
  }
  const routeSizes = new Map(labelSizes);
  for (const member of flowPlan.members) {
    if (flowPlan.suppressed.has(member.occurrence)) continue;
    const bundle = flowPlan.bundles.find((b) => b.carrier === member.occurrence);
    const text = bundle === undefined ? member.step.badge : (options.flows?.countTemplate ?? "{n}").replaceAll("{n}",String(bundle.members.length));
    const badge = measure({ text, role: "flow-badge", availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false });
    const old = routeSizes.get(member.occurrence as unknown as RelationRef);
    routeSizes.set(member.occurrence as unknown as RelationRef, { width: Math.max(old?.width ?? 0, flowTokens.flowBadgeSize, badge.width + 2 * flowTokens.flowBadgePaddingX), height: Math.max(old?.height ?? 0, flowTokens.flowBadgeSize) });
  }
  // A route may cross the boundaries of its own occurrence-group ancestors
  // (L-R8): the chain is read from the projected view, never from the
  // semantic containment tree.
  function projectedAncestorsOf(occurrence: OccurrenceRef): EntityRef[] {
    const start = projected.portOccurrences[occurrence]?.ownerOccurrence ?? occurrence;
    const found: EntityRef[] = [];
    const seen = new Set<string>();
    let current: OccurrenceRef | undefined = parentOccurrenceOf(projected, start);
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      const entity = keyOf(current);
      if (entity !== undefined && visible(entity)) found.push(entity);
      current = parentOccurrenceOf(projected, current);
    }
    return found;
  }
  /** BF-3: the lowest expanded container both entities are placed in, if any. */
  const sharedContainerOf = (left: EntityRef, right: EntityRef): EntityRef | undefined => {
    const chain = new Set<EntityRef>();
    for (let current = placementParentOf(right); current !== undefined; current = placementParentOf(current)) chain.add(current);
    for (let current = placementParentOf(left); current !== undefined; current = placementParentOf(current)) {
      if (chain.has(current)) return current;
    }
    return undefined;
  };
  // When sibling zones stack, a link may need to bypass their entire
  // headers. Reserve tracks at the sides of their common parent. This is
  // outside the sibling gutter and has no effect on leaf dimensions.
  const bypasses = new Map<EntityRef, number>();
  if (!cardGrid && arch && narrowCards && !composition) {
    for (const edge of drawnEdges) {
      const from = edge.source.entity, to = edge.target.entity;
      const parent = sharedContainerOf(from, to);
      if (parent && placementParentOf(from) !== parent && placementParentOf(to) !== parent) {
        bypasses.set(parent, (bypasses.get(parent) ?? 0) + 1);
      }
    }
  }
  const sideInset = (id: EntityRef) => cardGrid && id !== detachedLegend ? 2 * borderClearance : !bypasses.has(id) ? contentInset : Math.max(contentInset,
    2 * borderClearance + (Math.ceil((bypasses.get(id) ?? 0) / 2) - 1) * routeSpacing);
  const lineHeightOf = (role: TextRole): number =>
    measure({ text: "Mg", role, availableWidth: 1000, allocatedLines: 1, folded: false }).height;

  // H2.8 + Review P2 #3: resolve the current fold state's visible legend size
  // IMMEDIATELY after fold projection (BEFORE sizing/seating tracks), so a
  // `free-cell` legend contributes its measured box to its cell's tracks on
  // the very first sizing sweep — and a fold removing the second connector
  // style narrows that column on the same call, with memo on or off.
  const requestedLegend = cardGrid || composition?.legend === "host" ? options.legend : composition?.legend;
  const effectiveLegendAnchor = composition === undefined && !cardGrid ? "none"
    : requestedLegend ?? (isArchimate ? "none" : r7Routing ? "auto" : "right");
  const authoredLegend = [...graph.nodes.keys()].find((id) => {
    if (!visible(id)) return false;
    const kind = kinds.get(id);
    return kind === "legend-expanded" || kind === "legend-collapsed";
  });
  const hasVisibleAuthoredLegend = authoredLegend !== undefined;
  const legendEdges: LinkLegendEdgeInput[] = [];
  if (effectiveLegendAnchor !== "none" || hasVisibleAuthoredLegend) {
    for (const edge of drawnEdges) {
      const occurrence = projected.relationOccurrences[edge.occurrence];
      if (occurrence === undefined) continue;
      const semantic = document.relations[occurrence.relation];
      if (semantic?.profile === "erd@1" || semantic?.type === "flow-step") continue;
      if (semantic?.profile === ARCHIMATE2_PROFILE_ID) {
        if (requestedLegend && effectiveLegendAnchor !== "none" && !hasVisibleAuthoredLegend) {
          const archimate = getProfilePainter("archimate").archimateRelationOf(semantic);
          if (archimate) legendEdges.push({ archimate });
        }
        continue;
      }
      const relStyle = presentation.relations?.[occurrence.id] ?? presentation.relations?.[occurrence.relation];
      const style = linkStyle(occurrence, relStyle);
      legendEdges.push(!r7Routing ? {} : style.strokeStyle === "dotted"
        ? { ...style, authoredLabel: authoredLinkLabel(edgeLabelOf(document, occurrence.relation), edgeBundles[edge.occurrence]) }
        : style);
    }
  }
  const legendLocale = inferLegendLocale(
    authoredLegend === undefined ? undefined : presentation.entities[representativeOf(authoredLegend)]?.text.title,
    options.legendLocale ?? legendTitleLanguage(options.legendTitle),
    options.legendHostLocale,
  );
  const visibleEntityMarks = r7Routing
    ? collectLegendEntityMarks(
        [...graph.nodes.keys()]
          .filter((id) => visible(id))
          .map((id) => {
            const occurrence = representativeOf(id);
            const k = kinds.get(id);
            return {
              occurrence,
              entity: id,
              kind: k === "container-collapsed" || k === "legend-collapsed" || k === "container-expanded" || k === "legend-expanded" ? "zone" : "card",
              collapsed: k === "container-collapsed" || k === "legend-collapsed",
            };
          }),
        presentation,
        legendLocale,
        options.legendMarks,
      )
    : [];
  // A visible authored legend replaces the automatic strip. Only the latter
  // can request ArchiMate rows, and both use the same metrics and labels.
  const measuredLegend = (hasVisibleAuthoredLegend ? r7Routing : effectiveLegendAnchor !== "none")
    ? measureSceneLinkLegend({
        edges: legendEdges,
        includeArchimate: !hasVisibleAuthoredLegend && requestedLegend !== undefined,
        measureLines: measure,
        entityMarks: visibleEntityMarks,
        locale: legendLocale,
        ...(options.legendTitle === undefined ? {} : { title: options.legendTitle }),
        ...(options.legendLabels === undefined ? {} : { labels: options.legendLabels }),
        ...(metrics.edgeLabelSize === undefined ? {} : { fontSize: metrics.edgeLabelSize }),
      })
    : undefined;
  const stateMeasuredLegend = hasVisibleAuthoredLegend ? undefined : measuredLegend;
  const authoredCombinedLegendMeasure = hasVisibleAuthoredLegend ? measuredLegend : undefined;
  const resolvedLegendCell: { readonly bandId: string; readonly colId: string } | undefined =
    composition !== undefined && (effectiveLegendAnchor === "free-cell" || effectiveLegendAnchor === "auto")
      ? (planCtx?.mode === "state"
          ? planCtx.plan?.legendCell ?? (effectiveLegendAnchor === "auto" ? findFirstEmptyRootCell(composition.grids.root, rootOrder) : undefined)
          : planCtx?.legendCellOverride ?? findFirstEmptyRootCell(composition.grids.root, rootOrder))
      : undefined;
  if (planCtx?.mode === "nominal-plan" && planCtx.capture !== undefined && resolvedLegendCell !== undefined && (effectiveLegendAnchor === "free-cell" || effectiveLegendAnchor === "auto")) {
    planCtx.capture.legendCell = resolvedLegendCell;
  }
  const rootFreeCellItem: FreeCellItemSpec | undefined =
    effectiveLegendAnchor === "free-cell" && resolvedLegendCell !== undefined && stateMeasuredLegend !== undefined
      ? {
          bandId: resolvedLegendCell.bandId,
          colId: resolvedLegendCell.colId,
          width: stateMeasuredLegend.width,
          height: stateMeasuredLegend.height,
        }
      : undefined;

  /** Shelves and orientation of one run, decided at the base gaps (BF-6: frozen afterwards). */
  interface FrozenRun {
    readonly orientation: LevelOrientation;
    readonly shelves: readonly (readonly number[])[];
    readonly grid?: ReturnType<typeof architectureGrid>;
  }
  interface PassPlan {
    readonly frozen: ReadonlyMap<string, FrozenRun>;
    /** Gutter id → gap asked for it (label thickness plus its two margins), within the axis cap. */
    readonly widen: ReadonlyMap<string, number>;
    readonly external: ReadonlySet<string>;
    readonly southUExtra?: ReadonlyMap<EntityRef, number>;
  }
  interface PassOutcome {
    readonly result: LayoutResult;
    readonly chosen: ReadonlyMap<string, FrozenRun>;
    /** Gutters in which a label that found no room would fit once widened. */
    readonly requested: ReadonlyMap<string, number>;
    /** Widened gutters in which no placed label sits: empty lanes (§3.5). */
    readonly unused: readonly string[];
    readonly unplaced: number;
    readonly southUDemand: ReadonlyMap<EntityRef, number>;
  }

  const nominalPlan = planCtx?.mode === "state" ? planCtx.plan : undefined;
  const subtreeMemo = planCtx?.mode === "state" ? planCtx.memo : undefined;
  const innerWidenMap: ReadonlyMap<string, number> | undefined =
    nominalPlan === undefined ? undefined : new Map(Object.entries(nominalPlan.innerWiden));
  const nominalSouthUExtraMap: ReadonlyMap<EntityRef, number> | undefined =
    nominalPlan?.southUExtra === undefined
      ? undefined
      : new Map(Object.entries(nominalPlan.southUExtra) as [EntityRef, number][]);
  const expandedRootStageTrackIds = (): ReadonlySet<string> => {
    const out = new Set<string>();
    const rootGrid = composition?.grids.root;
    if (rootGrid === undefined) return out;
    if (!Array.isArray(rootGrid.stage_columns)) {
      const hasExpanded = rootGrid.transverse_bands.some((band) =>
        band.items.some((item) => visible(item) && isStretchedBox(item)),
      );
      if (hasExpanded) out.add("__main__");
      return out;
    }
    const stageCols = rootGrid.stage_columns;
    for (const band of rootGrid.transverse_bands) {
      for (const item of band.items) {
        if (!visible(item) || !isStretchedBox(item)) continue;
        const cell = rootGrid.cells?.[item];
        if (cell?.column === undefined) continue;
        const c0 = stageCols.indexOf(cell.column);
        const c1 = cell.to_column === undefined ? c0 : stageCols.indexOf(cell.to_column);
        if (c0 < 0 || c1 < c0) continue;
        for (let c = c0; c <= c1; c += 1) out.add(stageCols[c]!);
      }
    }
    return out;
  };
  const activeExpandableTracks = expandedRootStageTrackIds();
  const effectiveNominalSigmaCols: Readonly<Record<string, number>> | undefined =
    nominalPlan === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(nominalPlan.sigmaCols).filter(([colId]) => activeExpandableTracks.has(colId)),
        );
  const sigmaColsMap: ReadonlyMap<string, number> | undefined =
    planCtx?.sigmaColsOverride !== undefined
      ? new Map(Object.entries(planCtx.sigmaColsOverride))
      : effectiveNominalSigmaCols !== undefined && Object.keys(effectiveNominalSigmaCols).length > 0
        ? new Map(Object.entries(effectiveNominalSigmaCols))
        : undefined;
  const sigmaBandsMap: ReadonlyMap<string, number> | undefined =
    planCtx?.sigmaBandsOverride !== undefined
      ? new Map(Object.entries(planCtx.sigmaBandsOverride))
      : nominalPlan !== undefined && Object.keys(nominalPlan.sigmaBands).length > 0
        ? new Map(Object.entries(nominalPlan.sigmaBands))
        : undefined;

  /**
   * One placement pass: size, measure headers, seat, dock, route, place
   * labels. `plan` absent is pass 1 — every gutter at its base gap, shelves
   * and orientations chosen. With a plan, shelves and orientations are the
   * frozen ones of pass 1 and the listed gutters take their asked gap.
   */
  const runPass = (
    plan: PassPlan | undefined,
    orientationOverrides?: ReadonlyMap<string, LevelOrientation>,
  ): PassOutcome => {
    const warnings: LayoutWarning[] = [...unsupportedAttachments];
    const overflows: MeasurementOverflow[] = [];
    const warnOverflow = (overflow: MeasurementOverflow, zone: boolean): void => {
      overflows.push(overflow);
      warnings.push({
        code: zone ? "zone-overflow" : "card-overflow",
        refs: [overflow.occurrence, overflow.slot],
        message: `overflow in ${overflow.slot}: needs ${overflow.neededHeight} over ${overflow.allocatedHeight}; every character is kept`,
        details: {
          occurrence: overflow.occurrence,
          slot: overflow.slot,
          neededHeight: overflow.neededHeight,
          allocatedHeight: overflow.allocatedHeight,
          lines: overflow.lines,
          allocatedLines: overflow.allocatedLines,
        },
      });
    };

    // Sizing, bottom-up. Header heights are an input of the chrome each level
    // is scored with, and widths an input of the header wrap: the sweep below
    // repeats until the widths it measured the headers at are the widths it
    // produces (a fixed point, reached in one or two rounds).
    interface PackedRun {
      readonly run: Run;
      readonly rows: boolean;
      readonly shelves: readonly (readonly number[])[];
      readonly boxes: readonly PackBox[];
      readonly positions: readonly { readonly x: number; readonly y: number }[];
      readonly width: number;
      readonly alongBase: number;
      readonly acrossBase: number;
    }
    const outerWidths = new Map<EntityRef, number>();
    const naturalWidths = new Map<EntityRef, number>();
    const packedSizes = new Map<EntityRef, { width: number; height: number }>();
    const cardsGrownForTitle = new Set<EntityRef>();
    const packedRuns = new Map<string, PackedRun>();
    const levelRuns = new Map<EntityRef, Run>();
    const composedGrids = new Map<string, GridLayoutResult>();
    const composedStacks = new Map<string, StackLayoutResult>();
    const composedUnplaced = new Map<string, readonly EntityRef[]>();
    const orientationRecord = new Map<string, LevelOrientation>();
    const chosen = new Map<string, FrozenRun>();
    const capturedAutoPack = new Map<string, FrozenAutoPackLevel>();
    const memoStoreQueue = new Map<EntityRef, string>();
    const headers = new Map<EntityRef, HeaderMeasurement>();
    const headerInputs = new Map<EntityRef, EntityMeasurementInput>();
    const headerWidths = new Map<EntityRef, number>();
    const widenForScope = (scopeKey: string): ReadonlyMap<string, number> | undefined => {
      if (nominalPlan !== undefined) {
        return scopeKey === ROOT_LEVEL_KEY ? plan?.widen : innerWidenMap;
      }
      return plan?.widen;
    };
    const activeSouthUExtra = plan?.southUExtra ?? nominalSouthUExtraMap;
    const southUExtraOf = (entity: EntityRef): number =>
      r7Routing && composition !== undefined ? (activeSouthUExtra?.get(entity) ?? 0) : 0;
    const visibleDescendantsOf = (rootEntity: EntityRef): EntityRef[] => {
      const result: EntityRef[] = [];
      const visit = (parent: EntityRef): void => {
        for (const child of orderedChildrenOf(parent)) {
          result.push(child);
          if (kinds.get(child) === "container-expanded" || kinds.get(child) === "legend-expanded") {
            visit(child);
          }
        }
      };
      visit(rootEntity);
      return result;
    };
    const descendantFoldKey = (rootEntity: EntityRef): string => {
      const folded: string[] = [];
      for (const desc of visibleDescendantsOf(rootEntity)) {
        if (isCollapsed(desc)) folded.push(desc);
      }
      folded.sort(byString);
      return folded.join(",");
    };
    const southUExtraKey = (rootEntity: EntityRef, southUExtraMap?: ReadonlyMap<EntityRef, number>): string => {
      if (southUExtraMap === undefined || southUExtraMap.size === 0) return "";
      const entries: string[] = [];
      for (const node of [rootEntity, ...visibleDescendantsOf(rootEntity)]) {
        const val = southUExtraMap.get(node);
        if (val !== undefined && val > 0) entries.push(`${node}=${String(val)}`);
      }
      entries.sort(byString);
      return entries.join(",");
    };
    const memoKeyFor = (
      entity: EntityRef,
      inheritedKey?: string,
      southUExtraMap?: ReadonlyMap<EntityRef, number>,
    ): string => {
      const uKey = southUExtraKey(entity, southUExtraMap);
      const base = `${nominalPlan!.planDigest}|${entity}|${descendantFoldKey(entity)}|${inheritedKey ?? ""}`;
      return uKey === "" ? base : `${base}|u=${uKey}`;
    };
    const restoreMemoEntry = (entry: SubtreeMemoEntry): void => {
      for (const snap of entry.descendants) {
        outerWidths.set(snap.entity, snap.outerWidth);
        if (snap.naturalWidth !== undefined) naturalWidths.set(snap.entity, snap.naturalWidth);
        packedSizes.set(snap.entity, { width: snap.packedSize.width, height: snap.packedSize.height });
        if (snap.header !== undefined) headers.set(snap.entity, snap.header);
        if (snap.headerInput !== undefined) headerInputs.set(snap.entity, snap.headerInput);
        if (snap.headerWidth !== undefined) headerWidths.set(snap.entity, snap.headerWidth);
        if (snap.composedGrid !== undefined) composedGrids.set(snap.runKey, snap.composedGrid);
        if (snap.composedStack !== undefined) composedStacks.set(snap.runKey, snap.composedStack);
        if (snap.composedUnplaced !== undefined) composedUnplaced.set(snap.runKey, snap.composedUnplaced);
        if (snap.packedRun !== undefined) packedRuns.set(snap.runKey, snap.packedRun as PackedRun);
        if (snap.levelRun !== undefined) levelRuns.set(snap.entity, snap.levelRun as Run);
        if (snap.chosen !== undefined) chosen.set(snap.runKey, snap.chosen);
        if (snap.orientation !== undefined) orientationRecord.set(snap.runKey, snap.orientation);
      }
    };
    const snapshotSubtree = (rootEntity: EntityRef): SubtreeMemoEntry => {
      const nodes = [rootEntity, ...visibleDescendantsOf(rootEntity)];
      const descendants: SubtreeNodeSnapshot[] = nodes.map((entity) => {
        const runKey = levelKeyOf(entity);
        const header = headers.get(entity);
        const headerInput = headerInputs.get(entity);
        const headerWidth = headerWidths.get(entity);
        const composedGrid = composedGrids.get(runKey);
        const composedStack = composedStacks.get(runKey);
        const unplacedList = composedUnplaced.get(runKey);
        const packedRun = packedRuns.get(runKey);
        const levelRun = levelRuns.get(entity);
        const chosenRun = chosen.get(runKey);
        const orient = orientationRecord.get(runKey);
        const packedSize = packedSizes.get(entity) ?? { width: 0, height: 0 };
        const naturalWidth = naturalWidths.get(entity);
        return {
          entity,
          runKey,
          outerWidth: outerWidths.get(entity) ?? packedSize.width,
          ...(naturalWidth === undefined ? {} : { naturalWidth }),
          packedSize: { width: packedSize.width, height: packedSize.height },
          ...(header === undefined ? {} : { header }),
          ...(headerInput === undefined ? {} : { headerInput }),
          ...(headerWidth === undefined ? {} : { headerWidth }),
          ...(composedGrid === undefined ? {} : { composedGrid }),
          ...(composedStack === undefined ? {} : { composedStack }),
          ...(unplacedList === undefined ? {} : { composedUnplaced: unplacedList }),
          ...(packedRun === undefined ? {} : { packedRun }),
          ...(levelRun === undefined ? {} : { levelRun }),
          ...(chosenRun === undefined ? {} : { chosen: chosenRun }),
          ...(orient === undefined ? {} : { orientation: orient }),
        };
      });
      const rootSize = packedSizes.get(rootEntity)!;
      return {
        naturalSize: { width: rootSize.width, height: rootSize.height },
        descendants,
      };
    };
    /** The header of one occurrence at an inner width: measured once per width, never twice at the same. */
    const headerAt = (id: EntityRef, inner: number): HeaderMeasurement => {
      const known = headers.get(id);
      if (known !== undefined && headerWidths.get(id) === inner) return known;
      const kind = kinds.get(id)!;
      // Keep the narrow three-line allowance for headers using the fallback measurement.
      const narrowAllocated = narrowRestackActive ? { ...DEFAULT_ALLOCATED_LINES, title: 3 } : { ...DEFAULT_ALLOCATED_LINES };
      const input: EntityMeasurementInput = {
        entity: id,
        occurrence: representativeOf(id),
        effectiveType: `${document.entities[id]?.profile ?? ""}:${document.entities[id]?.type ?? ""}/${formOf(presentation, representativeOf(id)) ?? graph.nodes.get(id)!.kind}`,
        folded: kind === "container-collapsed" || kind === "legend-collapsed",
        toggle: kind !== "leaf",
        slots: slotTexts(document, presentation, representativeOf(id), id),
        availableWidth: inner,
        allocatedLines: narrowAllocated,
      };
      const entry = presentation.entities[representativeOf(id)];
      // Expanded containers reserve the full rendered header even in a narrow grid.
      const useSceneBox = entry !== undefined && (!narrowRestackActive || input.folded || kind === "container-expanded");
      const width = input.folded ? packedSizes.get(id)?.width : inner + 2 * CONTENT_INSET;
      let header = useSceneBox ? sceneBoxAt(representativeOf(id), width, input.folded).header
        : measureHeader(input, measure);
      // With an even number of stages the central transfer lies below
      // the stream title. Leave a crossing lane under that title for a
      // value attached to the transfer, without moving the title itself.
      if (keepColumns && document.entities[id]?.type === "value-stream" && !input.folded &&
          entry?.align !== "left" && orderedChildrenOf(id).length % 2 === 0 && attachments.some(a => a.passable.has(id))) {
        header = { ...header, height: header.height + 2 * (borderClearance + 12) };
      }
      headers.set(id, header);
      headerInputs.set(id, input);
      headerWidths.set(id, inner);
      return header;
    };
    // First sweep: no header is known yet, so an expanded box is measured at
    // its header-driven floor width — its final width unless its children are wider.
    const headerHeightOf = (id: EntityRef, outer: number): number => (headers.get(id) ?? headerAt(id, innerWidthOf(outer))).height;

    // After packing, use only the space already occupied by the row's leaf
    // cards. Neighbouring zones and nested groups have their own heights.
    const alignCardRow = (run: Run, shelf: readonly number[], boxes: PackBox[]) => {
      if (shelf.length < 2) return;
      const cards = [];
      let height = -Infinity;
      let grew = false;
      for (const slot of shelf) {
        const item = run.items[slot]!;
        if (!("entity" in item)) continue;
        const { entity } = item;
        if (kinds.get(entity) !== "leaf" || isCollapsed(entity)) continue;
        const occurrence = representativeOf(entity);
        if (presentation.entities[occurrence]?.form !== "card") continue;
        cards.push({ slot, occurrence, entity });
        grew ||= cardsGrownForTitle.has(entity);
        height = Math.max(height, boxes[slot]!.height);
      }
      if (!grew) return;
      for (const { slot, occurrence, entity } of cards) {
        const box = boxes[slot]!;
        if (box.height >= height) continue;
        const measured = sceneBoxAt(occurrence, cardWidthOf(occurrence), false, height);
        boxes[slot] = { width: box.width, height: measured.height };
        packedSizes.set(entity, boxes[slot]);
      }
    };

    const sizeRun = (run: Run, chromeWidth: number, chromeHeight: number): { width: number; height: number } => {
      const boxes: PackBox[] = run.items.map((item) => ("entity" in item ? sizeBox(item.entity) : sizeRun(item.run, 0, 0)));
      if (run.stretch) {
        // §3.7: stretch runs before packing, on the measured widths.
        let widest = 0;
        run.items.forEach((item, slot) => {
          if ("entity" in item && isStretchedBox(item.entity)) widest = Math.max(widest, boxes[slot]!.width);
        });
        run.items.forEach((item, slot) => {
          if (!("entity" in item) || !isStretchedBox(item.entity)) return;
          naturalWidths.set(item.entity, boxes[slot]!.width);
          boxes[slot] = { width: widest, height: boxes[slot]!.height };
          outerWidths.set(item.entity, widest);
          packedSizes.set(item.entity, boxes[slot]!);
        });
      }
      const zone = runHasZone(run);
      const levelCardX = nativeCardGapX.get(run.key) ?? rowGaps.cardX;
      const hasSiblingZones = zoneRule && run.items.filter(itemHasZone).length > 1;
      const baseX = hasSiblingZones ? zoneGutter : zone ? rowGaps.zoneX : levelCardX;
      const baseY = hasSiblingZones ? zoneGutter : zone ? rowGaps.zoneY : rowGaps.cardY;
      const packOptions = {
        targetAspect: planCtx?.mode === "nominal-plan" && planCtx.tauOverride !== undefined ? planCtx.tauOverride : rowPack.targetAspect,
        gapX: baseX,
        gapY: baseY,
        chromeWidth,
        chromeHeight,
        tallBias: rowPack.tallBias,
        emptyPenaltyWeight: rowPack.emptyPenaltyWeight,
      };
      const plannedLevel = nominalPlan?.autoPackLevels[run.key];
      const frozen = plan?.frozen.get(run.key);
      let orientation: LevelOrientation;
      let shelves: readonly (readonly number[])[];
      const forcedOrientation = run.mode === "auto" ? orientationOverrides?.get(run.key) : undefined;
      const grid = cardGrid && run.items.length > 1 ? frozen?.grid ?? (() => {
        const slots = new Map<EntityRef, number>();
        const spanning: number[] = [];
        run.items.forEach((item, i) => {
          if ("entity" in item) {
            slots.set(item.entity, i);
            if (isStretchedBox(item.entity)) spanning.push(i);
          }
        });
        const slotOf = (id: EntityRef) => {
          for (let e: EntityRef | undefined = id; e !== undefined; e = placementParentOf(e)) {
            const slot = slots.get(e);
            if (slot !== undefined) return slot;
          }
        };
        const exitColumn = (id: EntityRef, slot: number | undefined) => {
          if (slot === undefined || !spanning.includes(slot)) return undefined;
          const item = run.items[slot]!;
          if (!("entity" in item)) return undefined;
          const children = packedRuns.get(levelKeyOf(item.entity));
          const index = children?.run.items.findIndex(i => "entity" in i && i.entity === id);
          return children?.shelves.find(row => row.includes(index!))?.indexOf(index!);
        };
        const outbound = new Map<number, number>();
        const links = drawnEdges.flatMap(edge => {
          const from = slotOf(edge.source.entity), to = slotOf(edge.target.entity);
          const local = from ?? to;
          if (local !== undefined && (from === undefined || to === undefined)) outbound.set(local, (outbound.get(local) ?? 0) + 1);
          return from === undefined || to === undefined || from === to ? [] : [{
            from, to, labels: wrappedLabels.get(edge.occurrence as unknown as RelationRef) ?? [],
            exitColumn: exitColumn(edge.source.entity, from) ?? exitColumn(edge.target.entity, to),
          }];
        });
        const legend = run.key !== ROOT_LEVEL_KEY ? undefined : detachedLegend ? sizeBox(detachedLegend) : stateMeasuredLegend;
        const grid = architectureGrid(boxes, links, legend, packOptions.targetAspect, spanning, chromeWidth, chromeHeight, narrowCards);
        // A frame facing the next row puts its busiest exits on that face.
        if (grid && !links.length && !spanning.length && outbound.size) {
          const rows = grid.shelves;
          for (const col of rows[0]!.keys()) {
            const column = rows.filter(row => row[col] !== undefined);
            const sorted = column.map(row => row[col]!).sort((a, b) => (outbound.get(a) ?? 0) - (outbound.get(b) ?? 0));
            column.forEach((row, i) => { row[col] = sorted[i]!; });
          }
        }
        return grid;
      })() : undefined;
      if (grid) {
        orientation = "rows";
        shelves = grid.shelves;
      } else if (narrowCards && run.mode !== "columns") {
        // P1d (TB with subgraphs, measured path): a flowchart declaring TB
        // stacks vertically (one per row) so triage sits below intake;
        // LR keeps the two-up narrowCardRows. Wide keeps auto orientation.
        const flowDirection = parseProcessFlowExtension(document)?.direction;
        if (flowDirection === "TB" || (!twoUpPortrait && options.compactPortrait === true && run.items.some(itemHasZone))) {
          orientation = "rows";
          shelves = boxes.map((_, index) => [index]);
        } else {
          orientation = "rows";
          // Keep leaf pairs intact when the extra routing space needs
          // horizontal scrolling. Expanded zones still stack by width.
          // DS-1: in explicit compactPortrait mode, budget zone runs at the
          // phone reading floor (0.45) so sibling zones stack vertically.
          const shelfFloor = options.compactPortrait === true && arch
            ? Math.max(narrowScale, PHONE_READING_FLOOR)
            : narrowScale;
          const width = arch && !run.items.some(itemHasZone)
            ? Infinity : (options.targetWidth - 2 * FIT_PAINT_INSET) / shelfFloor - chromeWidth;
          const gapOf = (index: number) => {
            const item = run.items[index]!;
            const leftZone = itemHasZone(item);
            const rightZone = itemHasZone(run.items[index + 1]!);
            if (zoneRule && leftZone && rightZone) return zoneGutter;
            return ("run" in item ? item.gapAfter : undefined)
              ?? (zoneRule ? (leftZone || rightZone ? rowGaps.zoneX : levelCardX) : baseX);
          };
          if (twoUpPortrait) {
            const spansRow = (item: RunItem) => "run" in item || spansPortraitRow(item.entity, placedChildrenOf);
            shelves = portraitRows(boxes, index =>
              spansRow(run.items[index]!) || spansRow(run.items[index + 1]!) ? Infinity : gapOf(index));
          } else {
            shelves = narrowCardRows(boxes, width, gapOf);
          }
        }
      } else if (plannedLevel !== undefined) {
        // H2 F-1 / F-2: seat visible children on the nominal plan's frozen shelves
        // (membership by child EntityRef, never re-wrapped, never flipped).
        const indexByEntity = new Map<EntityRef, number>();
        run.items.forEach((item, idx) => {
          if ("entity" in item) indexByEntity.set(item.entity, idx);
        });
        const placedSlots = new Set<number>();
        const mapped: number[][] = [];
        for (const plannedShelf of plannedLevel.shelves) {
          const indices: number[] = [];
          for (const entity of plannedShelf) {
            const idx = indexByEntity.get(entity);
            if (idx !== undefined) {
              indices.push(idx);
              placedSlots.add(idx);
            }
          }
          if (indices.length > 0) mapped.push(indices);
        }
        const remaining: number[] = [];
        run.items.forEach((_, idx) => {
          if (!placedSlots.has(idx)) remaining.push(idx);
        });
        if (remaining.length > 0) mapped.push(remaining);
        orientation = plannedLevel.orientation;
        shelves = mapped;
      } else if (forcedOrientation !== undefined) {
        orientation = forcedOrientation;
        shelves = (forcedOrientation === "rows" ? packRows : packColumns)(boxes, packOptions).rows;
      } else if (frozen !== undefined && frozen.shelves.reduce((count, shelf) => count + shelf.length, 0) === boxes.length) {
        orientation = frozen.orientation;
        shelves = frozen.shelves;
      } else if (run.mode === "auto") {
        const previousForChoice = planCtx?.mode === "nominal-plan" ? undefined : options.previousOrientation?.[run.key];
        const choice = chooseOrientation(boxes, packOptions, rowPack.orientationHysteresis, previousForChoice);
        orientation = choice.orientation;
        shelves = choice.result.rows;
      } else {
        orientation = run.mode;
        shelves = (run.mode === "rows" ? packRows : packColumns)(boxes, packOptions).rows;
      }
      // A column shelf containing one box per column paints the same single
      // row. Canonicalize that equivalent arrangement before feeding fold
      // hysteresis back; otherwise the metadata can alternate without a move.
      if (plannedLevel === undefined && run.mode === "auto" && orientation === "columns" && shelves.every(shelf => shelf.length === 1)) {
        orientation = "rows";
        shelves = [shelves.flat()];
      }
      chosen.set(run.key, { orientation, shelves, grid });
      if (planCtx?.mode === "nominal-plan" && plan === undefined && run.key !== ROOT_LEVEL_KEY) {
        const entityShelves = shelves
          .map((shelf) =>
            shelf
              .map((slot) => {
                const item = run.items[slot];
                return item !== undefined && "entity" in item ? item.entity : undefined;
              })
              .filter((e): e is EntityRef => e !== undefined),
          )
          .filter((shelf) => shelf.length > 0);
        capturedAutoPack.set(run.key, { orientation, shelves: entityShelves });
      }
      if (run.mode === "auto" && boxes.length > 0) orientationRecord.set(run.key, orientation);
      const rows = orientation === "rows";
      if (rows && cardsGrownForTitle.size > 0) {
        for (const shelf of shelves) alignCardRow(run, shelf, boxes);
      }
      const alongBase = rows ? baseX : baseY;
      const acrossBase = rows ? baseY : baseX;
      const [cardAlongBase, cardAcrossBase, zoneAlongBase, zoneAcrossBase] = rows ? [levelCardX, rowGaps.cardY, rowGaps.zoneX, rowGaps.zoneY] : [rowGaps.cardY, levelCardX, rowGaps.zoneY, rowGaps.zoneX];
      const activeWiden = widenForScope(run.key);
      // §3.5: a gutter keeps its base gap (or the authored `gapAfter` of the
      // group before it) unless the plan widens it for a label. One along gap
      // per slot index on every shelf: the grid keeps its column starts.
      // REQ-R7-14: only gutters between two zones use the fixed zone token.
      const gapAfterOf = (slot: number): number | undefined => {
        const item = run.items[slot]!;
        return "run" in item ? item.gapAfter : undefined;
      };
      const seated = (twoUpPortrait ? seatPortraitShelves : seatShelves)(
        boxes,
        shelves,
        orientation,
        (shelf, slot) => {
          if (grid) {
            const gap = shelf === 0 && grid.sideGap !== undefined ? grid.sideGap : grid.x[slot]!;
            const key = `${run.key}|along|${slot}`;
            return Math.max(gap, activeWiden?.get(key) ?? 0, activeWiden?.get(`${key}|${shelf}`) ?? 0);
          }
          const leftSlot = shelves[shelf]![slot]!;
          const rightSlot = shelves[shelf]![slot + 1]!;
          if (zoneRule) {
            const leftZone = itemHasZone(run.items[leftSlot]!);
            const rightZone = itemHasZone(run.items[rightSlot]!);
            if (leftZone && rightZone) return zoneGutter;
            return Math.max(
              gapAfterOf(leftSlot) ?? (leftZone || rightZone ? zoneAlongBase : cardAlongBase),
              activeWiden?.get(`${run.key}|along|${String(slot)}`) ?? 0,
              activeWiden?.get(`${run.key}|along|${String(slot)}|${String(shelf)}`) ?? 0,
            );
          }
          return Math.max(
            gapAfterOf(leftSlot) ?? alongBase,
            activeWiden?.get(`${run.key}|along|${String(slot)}`) ?? 0,
            activeWiden?.get(`${run.key}|along|${String(slot)}|${String(shelf)}`) ?? 0,
          );
        },
        (shelf) => {
          if (grid) return Math.max(grid.y[shelf]!, activeWiden?.get(`${run.key}|across|${shelf}`) ?? 0);
          const last = shelves[shelf]![shelves[shelf]!.length - 1]!;
          if (zoneRule) {
            const nextShelf = shelves[shelf + 1]!;
            const currentZone = shelfHasZone(run, shelves[shelf]!);
            const nextZone = shelfHasZone(run, nextShelf);
            if (currentZone && nextZone) return zoneGutter;
            const base = currentZone || nextZone ? zoneAcrossBase : cardAcrossBase;
            return Math.max(gapAfterOf(last) ?? base, activeWiden?.get(`${run.key}|across|${String(shelf)}`) ?? 0);
          }
          return Math.max(gapAfterOf(last) ?? acrossBase, activeWiden?.get(`${run.key}|across|${String(shelf)}`) ?? 0);
        },
      );
      packedRuns.set(run.key, { run, rows, shelves, boxes, positions: seated.positions, width: seated.width, alongBase, acrossBase });
      return { width: seated.width, height: seated.height };
    };
    const legendKeyCardWidth = (id: EntityRef): number => {
      const parent = graph.nodes.get(id)?.parent;
      return parent !== undefined ? cardWidthOf(representativeOf(parent)) : cardWidthOf(representativeOf(id));
    };
    const entityIsContainer = (entity: EntityRef): boolean => kinds.get(entity) !== "leaf";
    const isExpandedInheritingGrid = (entity: EntityRef): boolean =>
      isStretchedBox(entity) && composition?.grids[entity]?.stage_columns === "inherit";
    const solveStagedGridWithInherit = (
      gridScope: string,
      gridRunKey: string,
      hostGrid: import("@sentropic/diagram-core").LayoutGrid,
      visibleList: readonly EntityRef[],
      freeCellItem?: FreeCellItemSpec,
    ): GridLayoutResult => {
      const hostWiden = widenForScope(gridRunKey);
      const isRootGrid = gridScope === "root";
      const headerOffsetOf = (entity: EntityRef): number => {
        if (kinds.get(entity) !== "container-expanded") return 0;
        const zg = anatomyZoneGeometry(occurrenceAnatomy(representativeOf(entity)));
        const outer = outerWidths.get(entity) ?? headerFloorOf(entity);
        return zg.headerInset + headerHeightOf(entity, outer) + contentInset;
      };
      if (!Array.isArray(hostGrid.stage_columns)) {
        return layoutGridScope({
          scope: gridScope,
          runKey: gridRunKey,
          grid: hostGrid,
          visibleChildren: visibleList,
          sizeOf: sizeBox,
          isContainer: entityIsContainer,
          isExpandedContainer: isStretchedBox,
          rowGaps,
          zoneGutter,
          widen: hostWiden,
          headerOffsetOf,
          ...(isRootGrid && sigmaColsMap !== undefined ? { sigmaCols: sigmaColsMap } : {}),
          ...(isRootGrid && sigmaBandsMap !== undefined ? { sigmaBands: sigmaBandsMap } : {}),
          ...(freeCellItem === undefined ? {} : { freeCellItem }),
        });
      }
      const hostStageCols = hostGrid.stage_columns;
      const inheritedNodeMeta = new Map<EntityRef, {
        readonly grid: import("@sentropic/diagram-core").LayoutGrid;
        readonly firstDecl: number;
        readonly lastDecl: number;
        readonly containerSlotInset: number;
        readonly childInheritors: EntityRef[];
      }>();
      const inheritedContributions: InheritedWidthContribution[] = [];
      let contribOrder = 0;

      const collectInheritor = (
        containerId: EntityRef,
        firstDecl: number,
        lastDecl: number,
        containerSlotInset: number,
      ): void => {
        const childGrid = composition!.grids[containerId]!;
        const children = orderedChildrenOf(containerId);
        const childVisible = new Set<EntityRef>(children);
        const childInheritors: EntityRef[] = [];
        const meta = { grid: childGrid, firstDecl, lastDecl, containerSlotInset, childInheritors };
        inheritedNodeMeta.set(containerId, meta);

        // Reserve header-driven floor width across this container's span.
        inheritedContributions.push({
          colStartDecl: firstDecl,
          colEndDecl: lastDecl,
          neededWidth: headerFloorOf(containerId) + 2 * containerSlotInset,
          declOrder: contribOrder++,
        });

        const declared = new Set<EntityRef>();
        for (const band of childGrid.transverse_bands) {
          for (const item of band.items) {
            declared.add(item);
            if (!childVisible.has(item)) continue;
            const cell = childGrid.cells?.[item];
            if (cell?.column === undefined) continue;
            const cFirst = hostStageCols.indexOf(cell.column);
            const cLast = cell.to_column === undefined ? cFirst : hostStageCols.indexOf(cell.to_column);
            if (cFirst < firstDecl || cLast > lastDecl || cLast < cFirst) continue;
            const touchesEdge = cFirst === firstDecl || cLast === lastDecl;
            const slotInset = touchesEdge ? containerSlotInset + contentInset : 0;
            if (isExpandedInheritingGrid(item)) {
              childInheritors.push(item);
              collectInheritor(item, cFirst, cLast, slotInset);
            } else {
              const sz = sizeBox(item);
              inheritedContributions.push({
                colStartDecl: cFirst,
                colEndDecl: cLast,
                neededWidth: sz.width + 2 * slotInset,
                declOrder: contribOrder++,
              });
            }
          }
        }
        // Account for any unplaced trailing children inside an inheriting container.
        const unplacedInner = children.filter((child) => !declared.has(child));
        if (unplacedInner.length > 0) {
          let trailingW = 0;
          unplacedInner.forEach((child, idx) => {
            const sz = sizeBox(child);
            trailingW += sz.width;
            if (idx + 1 < unplacedInner.length) {
              const z = entityIsContainer(child) || entityIsContainer(unplacedInner[idx + 1]!);
              trailingW += z ? zoneGutter : rowGaps.cardX;
            }
          });
          inheritedContributions.push({
            colStartDecl: firstDecl,
            colEndDecl: lastDecl,
            neededWidth: trailingW + 2 * contentInset + 2 * containerSlotInset,
            declOrder: contribOrder++,
          });
        }
      };

      const hostVisible = new Set<EntityRef>(visibleList);
      const topInheritors: EntityRef[] = [];
      for (const band of hostGrid.transverse_bands) {
        for (const item of band.items) {
          if (!hostVisible.has(item) || !isExpandedInheritingGrid(item)) continue;
          const cell = hostGrid.cells?.[item];
          if (cell?.column === undefined) continue;
          const cFirst = hostStageCols.indexOf(cell.column);
          const cLast = cell.to_column === undefined ? cFirst : hostStageCols.indexOf(cell.to_column);
          if (cFirst < 0 || cLast < cFirst) continue;
          topInheritors.push(item);
          collectInheritor(item, cFirst, cLast, 0);
        }
      }

      const sizeForHost = (entity: EntityRef): { width: number; height: number } => {
        if (inheritedNodeMeta.has(entity)) {
          // Final width and height are computed in onStageColumnsResolved once shared columns are sized.
          return { width: headerFloorOf(entity), height: 0 };
        }
        return sizeBox(entity);
      };

      return layoutGridScope({
        scope: gridScope,
        runKey: gridRunKey,
        grid: hostGrid,
        ...(keepColumns && isRootGrid ? { exteriorGutter: Math.min(rowGaps.maxX, 2 * zoneGutter) } : {}),
        visibleChildren: visibleList,
        sizeOf: sizeForHost,
        isContainer: entityIsContainer,
        isExpandedContainer: isStretchedBox,
        rowGaps,
        zoneGutter,
        widen: hostWiden,
        headerOffsetOf,
        ...(isRootGrid && sigmaColsMap !== undefined ? { sigmaCols: sigmaColsMap } : {}),
        ...(isRootGrid && sigmaBandsMap !== undefined ? { sigmaBands: sigmaBandsMap } : {}),
        ...(freeCellItem === undefined ? {} : { freeCellItem }),
        inheritedContributions,
        onStageColumnsResolved: topInheritors.length === 0 ? undefined : (resolvedCols) => {
          const updatedSizes = new Map<EntityRef, { readonly width: number; readonly height: number }>();
          const realizeInheritor = (containerId: EntityRef): { width: number; height: number } => {
            const meta = inheritedNodeMeta.get(containerId)!;
            const firstActive = resolvedCols.declColToActive.get(meta.firstDecl)!;
            const lastActive = resolvedCols.declColToActive.get(meta.lastDecl)!;
            const inheritedSpanKey = `${resolvedCols.colIds.slice(firstActive, lastActive + 1).join(",")};${resolvedCols.colWidths.slice(firstActive, lastActive + 1).join(",")};${resolvedCols.colGaps.slice(firstActive, lastActive).join(",")};${String(meta.containerSlotInset)}`;
            if (subtreeMemo !== undefined && nominalPlan !== undefined) {
              const key = memoKeyFor(containerId, inheritedSpanKey, activeSouthUExtra);
              const hit = subtreeMemo.get(key);
              if (hit !== undefined) {
                restoreMemoEntry(hit);
                updatedSizes.set(containerId, hit.naturalSize);
                return hit.naturalSize;
              }
              memoStoreQueue.set(containerId, key);
            }
            for (const child of meta.childInheritors) realizeInheritor(child);
            const containerRunKey = levelKeyOf(containerId);
            const gridLayout = layoutInheritedGridScope({
              scope: containerId,
              runKey: containerRunKey,
              grid: meta.grid,
              visibleChildren: orderedChildrenOf(containerId),
              inherited: {
                colIds: resolvedCols.colIds,
                colStarts: resolvedCols.colStarts,
                colWidths: resolvedCols.colWidths,
                colGaps: resolvedCols.colGaps,
                firstColIdx: firstActive,
                lastColIdx: lastActive,
                containerSlotInset: meta.containerSlotInset,
                contentInset,
              },
              sizeOf: (child) => packedSizes.get(child) ?? sizeBox(child),
              isContainer: entityIsContainer,
              isExpandedContainer: isStretchedBox,
              rowGaps,
              zoneGutter,
              widen: widenForScope(containerRunKey),
            });
            composedGrids.set(containerRunKey, gridLayout);
            if (gridLayout.unplaced.length > 0) composedUnplaced.set(containerRunKey, gridLayout.unplaced);
            const spanWidth =
              resolvedCols.colStarts[lastActive]! +
              resolvedCols.colWidths[lastActive]! -
              resolvedCols.colStarts[firstActive]! -
              2 * meta.containerSlotInset;
            const zg = anatomyZoneGeometry(occurrenceAnatomy(representativeOf(containerId)));
            const outer = Math.max(headerFloorOf(containerId), spanWidth);
            const hdrH = headerHeightOf(containerId, outer);
            outerWidths.set(containerId, outer);
            const size = {
              width: outer,
              height: zg.headerInset + hdrH + contentInset + gridLayout.height + southUExtraOf(containerId) + contentInset
                + sceneBoxAt(representativeOf(containerId), outer, false).footerReserve,
            };
            packedSizes.set(containerId, size);
            updatedSizes.set(containerId, size);
            return size;
          };
          for (const top of topInheritors) realizeInheritor(top);
          return updatedSizes;
        },
      });
    };

    const sizeBox = (id: EntityRef): { width: number; height: number } => {
      const kind = kinds.get(id)!;
      if (kind === "leaf" || kind === "container-collapsed" || kind === "legend-collapsed") {
        const occurrence = representativeOf(id);
        const entry = presentation.entities[occurrence];
        const folded = kind !== "leaf";
        const leafCollapsed = kind === "leaf" && options.foldableCards === true && isCollapsed(id);
        const anatomyWidth = cardWidthOf(occurrence);
        // A leaf wider than the phone frame is never capped below its anatomy.
        const narrowCap = folded ? narrowZoneMax : (options.phoneKeepsWideCards === true && anatomyWidth > narrowZoneMax ? anatomyWidth : narrowLeafMax);
        const cap = options.compactPortrait === true || fullSizeCards?.[occurrence] ? Infinity : (narrowRestackActive && !arch ? narrowCap : Infinity);
        const foldedWidth = cap <= anatomyWidth ? cap : undefined;
        let measured = entry === undefined ? { width: FIXED_CARD_WIDTH, height: FIXED_CARD_HEIGHT }
          : sceneBoxAt(occurrence, folded ? foldedWidth : anatomyWidth, folded || leafCollapsed);
        if (!folded && "grewForTitle" in measured && measured.grewForTitle) cardsGrownForTitle.add(id);
        if (folded && measured.width > cap && (entry?.form === "container" || entry?.form === "legend")) {
          measured = sceneBoxAt(occurrence, cap, true);
        }
        const size = { width: Math.min(measured.width, cap), height: measured.height };
        outerWidths.set(id, size.width);
        packedSizes.set(id, size);
        return size;
      }
      if (kind === "legend-key") return { width: innerWidthOf(legendKeyCardWidth(id)), height: LEGEND_KEY_HEIGHT };
      if (
        subtreeMemo !== undefined &&
        nominalPlan !== undefined &&
        kind === "container-expanded" &&
        composition?.grids[id]?.stage_columns !== "inherit"
      ) {
        const key = memoKeyFor(id, undefined, activeSouthUExtra);
        const hit = subtreeMemo.get(key);
        if (hit !== undefined) {
          restoreMemoEntry(hit);
          return hit.naturalSize;
        }
        memoStoreQueue.set(id, key);
      }
      const zoneGeo = anatomyZoneGeometry(occurrenceAnatomy(representativeOf(id)));
      const floor = headerFloorOf(id);
      const ordered = orderedChildrenOf(id);
      const headerHeight = headerHeightOf(id, floor);
      if (kind === "legend-expanded") {
        // A legend stays a single-column list of keys (DLR-341): exempt from packing.
        let width = floor;
        let extraH = 0;
        if (r7Routing && authoredCombinedLegendMeasure !== undefined) {
          const markCount = authoredCombinedLegendMeasure.entityMarks?.length ?? 0;
          const rowCount = authoredCombinedLegendMeasure.entries.length + markCount;
          const neededInnerW = authoredCombinedLegendMeasure.width - 2 * authoredCombinedLegendMeasure.padding;
          width = Math.max(width, neededInnerW + 2 * contentInset);
          const rowsH =
            rowCount * authoredCombinedLegendMeasure.rowHeight +
            Math.max(0, rowCount - 1) * authoredCombinedLegendMeasure.rowGap;
          extraH = authoredCombinedLegendMeasure.headerGap + authoredCombinedLegendMeasure.rowGap + rowsH;
        }
        outerWidths.set(id, width);
        const detached = id === detachedLegend;
        const rowHeight = detached ? detachedLegendRowHeight : LEGEND_KEY_HEIGHT;
        const rowGap = detached ? detachedLegendGap : gaps.cardGapY;
        const padding = detached ? detachedLegendInset : contentInset;
        const keys = ordered.length * rowHeight + Math.max(0, ordered.length - 1) * rowGap;
        const size = { width, height: zoneGeo.headerInset + headerHeight + keys + extraH + 2 * padding };
        packedSizes.set(id, size);
        return size;
      }
      const composedGrid = composition?.grids[id];
      const composedStack = composition?.stacks[id];
      const runKey = levelKeyOf(id);
      const finishZoneSize = (innerW: number, innerH: number, inset: number, forceNarrowHdr = false) => {
        const has = ordered.length > 0, cw = innerW + (has ? 2 * contentInset : 0), tf = archimateTabFloor(id);
        let outer = Math.max(tf, zoneWidthOf(floor, innerW + (has ? 2 * inset : 0), has));
        let hh = forceNarrowHdr && narrowCards ? headerHeightOf(id, outer) : headerWrapsToContent && outer < floor ? headerAt(id, innerWidthOf(outer)).height : headerHeight;
        if (narrowRestackActive) {
          outer = Math.min(outer, Math.max(narrowZoneMax, tf, phoneLeafOverflows() ? cw : 0));
          hh = headerHeightOf(id, outer);
        }
        outerWidths.set(id, outer);
        const size = { width: outer, height: zoneGeo.headerInset + hh + contentInset + innerH + contentInset + sceneBoxAt(representativeOf(id), outer, false).footerReserve };
        packedSizes.set(id, size);
        return size;
      };
      if (composedStack !== undefined) {
        const stackLayout = layoutStackScope({
          scope: id,
          runKey,
          stack: composedStack,
          visibleChildren: ordered,
          sizeOf: sizeBox,
          isContainer: entityIsContainer,
          isExpandedContainer: isStretchedBox,
          rowGaps,
          zoneGutter,
          widen: widenForScope(runKey),
        });
        composedStacks.set(runKey, stackLayout);
        return finishZoneSize(stackLayout.width, stackLayout.height + southUExtraOf(id), contentInset);
      }
      if (composedGrid !== undefined && composedGrid.stage_columns !== "inherit") {
        const gridLayout = solveStagedGridWithInherit(id, runKey, composedGrid, ordered);
        composedGrids.set(runKey, gridLayout);
        if (gridLayout.unplaced.length > 0) composedUnplaced.set(runKey, gridLayout.unplaced);
        return finishZoneSize(gridLayout.width, gridLayout.height + southUExtraOf(id), contentInset);
      }
      const run = buildLevelRun(id, ordered);
      levelRuns.set(id, run);
      const level = sizeRun(
        run,
        2 * sideInset(id),
        zoneGeo.headerInset + headerHeight + contentInset + contentInset,
      );
      // V-S4 (REQ-R7-34 / DE3-L6a2): on composed r7 scenes (`r7Routing && composition !== undefined`),
      // reserve south U-channel headroom only when a south U-channel actually runs (never
      // unconditionally pre-added on Pass 1); v1 and hints-free/auto-pack DE-2 keep legacy
      // conditional uExtra untouched (REQ-R7-28).
      const packed = packedRuns.get(run.key);
      let uExtra = 0;
      if (r7Routing && composition !== undefined) {
        uExtra = southUExtraOf(id);
      } else if (packed !== undefined) {
        const zone = runHasZone(run);
        const baseGap = packed.rows ? (zone ? rowGaps.zoneX : rowGaps.cardX) : (zone ? rowGaps.zoneY : rowGaps.cardY);
        for (const edge of drawnEdges) {
          if (placementParentOf(edge.source.entity) !== id || placementParentOf(edge.target.entity) !== id) continue;
          const labelSize = labelSizes.get(edge.occurrence as unknown as RelationRef);
          if (labelSize === undefined) continue;
          const si = ordered.indexOf(edge.source.entity);
          const ti = ordered.indexOf(edge.target.entity);
          if (si < 0 || ti < 0) continue;
          const sameShelf = packed.shelves.some((shelf) => shelf.includes(si) && shelf.includes(ti));
          if (!sameShelf) continue;
          const need =
            (packed.rows ? labelSize.width : labelSize.height) + 2 * metrics.labelMargin;
          if (need > baseGap) uExtra += labelSize.height + 2 * metrics.labelMargin;
        }
      }
      return finishZoneSize(level.width, level.height + uExtra, sideInset(id), true);
    };
    let rootRun: Run = { key: ROOT_LEVEL_KEY, mode: "auto", items: [], stretch: false };
    const sizeAll = (): void => {
      outerWidths.clear();
      naturalWidths.clear();
      packedSizes.clear();
      cardsGrownForTitle.clear();
      packedRuns.clear();
      levelRuns.clear();
      composedGrids.clear();
      composedStacks.clear();
      composedUnplaced.clear();
      orientationRecord.clear();
      chosen.clear();
      capturedAutoPack.clear();
      memoStoreQueue.clear();
      if (composition?.grids.root !== undefined) {
        const rootGrid = solveStagedGridWithInherit("root", ROOT_LEVEL_KEY, composition.grids.root, rootOrder, rootFreeCellItem);
        composedGrids.set(ROOT_LEVEL_KEY, rootGrid);
        if (rootGrid.unplaced.length > 0) composedUnplaced.set(ROOT_LEVEL_KEY, rootGrid.unplaced);
        rootRun = { key: ROOT_LEVEL_KEY, mode: "auto", items: [], stretch: false };
        return;
      }
      rootRun = buildLevelRun(undefined, rootOrder);
      sizeRun(rootRun, 0, 0);
      if (detachedLegend !== undefined) sizeBox(detachedLegend);
      if (options.compactPortrait === true && !twoUpPortrait && composition === undefined) {
        // DS-1 Portrait 9:16: normalize all stacked top-level zones to the
        // widest zone so every zone shares the exact same left x and width.
        const topZones = rootOrder.filter((id) => kinds.get(id) === "container-expanded");
        if (topZones.length > 0) {
          const maxZoneW = Math.max(...topZones.map((id) => packedSizes.get(id)?.width ?? 0));
          for (const id of topZones) {
            const current = packedSizes.get(id);
            if (current !== undefined && current.width < maxZoneW) {
              outerWidths.set(id, maxZoneW);
              const updated = { width: maxZoneW, height: current.height };
              packedSizes.set(id, updated);
            }
          }
          const rootPacked = packedRuns.get(ROOT_LEVEL_KEY);
          if (rootPacked !== undefined) {
            const topZoneSet = new Set(topZones);
            const boxes = rootPacked.boxes.map((box, index) => {
              const item = rootPacked.run.items[index];
              return item !== undefined && "entity" in item && topZoneSet.has(item.entity)
                ? { ...box, width: maxZoneW }
                : box;
            });
            packedRuns.set(ROOT_LEVEL_KEY, {
              ...rootPacked,
              boxes,
              width: Math.max(rootPacked.width, maxZoneW),
            });
          }
        }
      }
    };
    const headerIds = [...graph.nodes.keys()].filter((id) => visible(id) && kinds.get(id) !== "legend-key").sort(byString);
    const measureHeaders = (): void => {
      for (const id of headerIds) {
        const kind = kinds.get(id)!;
        const folded = kind === "container-collapsed" || kind === "legend-collapsed";
        headerAt(id, folded ? innerWidthOf(packedSizes.get(id)?.width ?? cardWidthOf(representativeOf(id))) : innerWidthOf(outerWidths.get(id) ?? cardWidthOf(representativeOf(id))));
      }
    };
    if (fixed) {
      for (const [id, { width, height }] of fixed) {
        outerWidths.set(id, width);
        packedSizes.set(id, { width, height });
      }
      measureHeaders();
    } else sizeAll();
    for (let round = 0; !fixed && round < HEADER_ROUNDS; round += 1) {
      measureHeaders();
      const before = new Map(outerWidths);
      sizeAll();
      if (before.size === outerWidths.size && [...outerWidths].every(([id, width]) => before.get(id) === width)) break;
    }
    measure.checkpoint?.();
    let autoFreeCellRect: Rect | undefined;
    if (
      effectiveLegendAnchor === "auto" &&
      stateMeasuredLegend !== undefined &&
      resolvedLegendCell !== undefined
    ) {
      const rootGridLayout = composedGrids.get(ROOT_LEVEL_KEY);
      const col = rootGridLayout?.columns.find((c) => c.id === resolvedLegendCell.colId);
      const bandIdx = rootGridLayout?.bands.findIndex((b) => b.id === resolvedLegendCell.bandId) ?? -1;
      if (
        rootGridLayout !== undefined &&
        col !== undefined &&
        bandIdx >= 0 &&
        col.size >= stateMeasuredLegend.width - 1 / 64
      ) {
        const cellRectIntersectsPlacement = (rect: Rect, padY = 0): boolean =>
          rootGridLayout.placements.some(
            (p) =>
              p.relX < rect.x + rect.width - 1 / 64 &&
              rect.x < p.relX + p.width - 1 / 64 &&
              p.relY < rect.y + rect.height + padY - 1 / 64 &&
              rect.y - padY < p.relY + p.height - 1 / 64,
          );
        const startBand = rootGridLayout.bands[bandIdx]!;
        let endBandIdx = bandIdx;
        const bandEmpty = (b: number): boolean => {
          const band = rootGridLayout.bands[b]!;
          return (
            band.kind === "band" &&
            !cellRectIntersectsPlacement({ x: col.start, y: band.start, width: col.size, height: band.size })
          );
        };
        if (bandEmpty(bandIdx)) {
          while (
            endBandIdx + 1 < rootGridLayout.bands.length &&
            rootGridLayout.bands[endBandIdx]!.start + rootGridLayout.bands[endBandIdx]!.size - startBand.start <
              stateMeasuredLegend.height - 1 / 64 &&
            bandEmpty(endBandIdx + 1)
          ) {
            endBandIdx += 1;
          }
          const endBand = rootGridLayout.bands[endBandIdx]!;
          const spanHeight = endBand.start + endBand.size - startBand.start;
          if (spanHeight >= stateMeasuredLegend.height - 1 / 64) {
            const candidate: Rect = {
              x: col.start + (col.size - stateMeasuredLegend.width) / 2,
              y: startBand.start + (spanHeight - stateMeasuredLegend.height) / 2,
              width: stateMeasuredLegend.width,
              height: stateMeasuredLegend.height,
            };
            // Keep auto free-cell clear of upward-shifted peripheral headers (V-S2 / T-30).
            if (!cellRectIntersectsPlacement(candidate, Math.min(LINK_LEGEND_GAP, rowGaps.cardY))) {
              autoFreeCellRect = candidate;
            }
          }
        }
      }
    }
    if (planCtx?.sizingOnly === true && planCtx.capture !== undefined) {
      const rootGridLayout = composedGrids.get(ROOT_LEVEL_KEY);
      const legendSize =
        stateMeasuredLegend === undefined
          ? undefined
          : { width: stateMeasuredLegend.width, height: stateMeasuredLegend.height };
      planCtx.capture.sizingReport = {
        rootWidth: rootGridLayout?.width ?? 0,
        rootHeight: rootGridLayout?.height ?? 0,
        xTrackIds: (rootGridLayout?.columns ?? [])
          .filter((c) => c.kind === "stage" && activeExpandableTracks.has(c.id))
          .map((c) => c.id),
        yTrackIds: (rootGridLayout?.bands ?? []).filter((b) => b.kind === "band").map((b) => b.id),
        capX: rowGaps.maxX,
        capY: rowGaps.maxY,
        ...(legendSize === undefined ? {} : { legendSize }),
        effectiveLegendAnchor,
        legendInsideCell: (rootGridLayout?.freeCellRect ?? autoFreeCellRect) !== undefined,
      };
      return {
        result: {
          status: "laid-out",
          view: projected,
          fit: { direction: "top-to-bottom", width: 0, height: 0, zoom: 1, pans: false, phone: false },
          warnings: [],
        },
        chosen,
        requested: new Map(),
        unused: [],
        unplaced: 0,
        southUDemand: new Map(),
      };
    }
    if (planCtx?.mode === "nominal-plan" && plan === undefined && planCtx.capture !== undefined) {
      for (const [runKey, level] of capturedAutoPack) {
        planCtx.capture.autoPackLevels[runKey] = level;
      }
    }
    if (subtreeMemo !== undefined && nominalPlan !== undefined && memoStoreQueue.size > 0) {
      for (const [entityId, memoKey] of memoStoreQueue) {
        if (packedSizes.has(entityId)) {
          subtreeMemo.set(memoKey, snapshotSubtree(entityId));
        }
      }
    }
    for (const id of headerIds) {
      const size = packedSizes.get(id);
      const occurrence = representativeOf(id);
      if (presentation.entities[occurrence] !== undefined && size !== undefined) {
        for (const diagnostic of sceneBoxAt(occurrence, size.width, isCollapsed(id)).diagnostics) {
          if (diagnostic.reason !== "truncated" && diagnostic.reason !== "fallback-v1") continue;
          const isFallback = diagnostic.reason === "fallback-v1";
          warnings.push({ code: kinds.get(id) === "leaf" ? "card-overflow" : "zone-overflow", severity: "info",
            refs: [occurrence, diagnostic.slot],
            message: isFallback
              ? "compact anatomy overflow on " + diagnostic.slot + ": fell back to v1 frozen box"
              : "truncated " + diagnostic.slot + ": " + diagnostic.hiddenLength + " hidden characters; full text in title/aria",
            details: {
              slot: diagnostic.slot,
              reason: diagnostic.reason,
              ...(diagnostic.hiddenLength === undefined ? {} : { hiddenLength: diagnostic.hiddenLength }),
              neededHeight: diagnostic.neededPx,
              allocatedHeight: diagnostic.allocatedPx,
            } });
        }
      } else for (const overflow of headerOverflows(headerInputs.get(id)!, headers.get(id)!, lineHeightOf)) {
        warnOverflow(overflow, kinds.get(id) !== "leaf");
      }
    }
    if (options.reportSurfaceSame === true) {
      for (const id of headerIds) {
        const kind = kinds.get(id);
        if (kind !== "container-expanded" && kind !== "legend-expanded") continue;
        const zoneOcc = representativeOf(id);
        const zoneEntry = presentation.entities[zoneOcc] as { readonly depth?: number; readonly depthParityStart?: 0 | 1 } | undefined;
        const zoneDepth = zoneEntry?.depth ?? graph.nodes.get(id)?.depth ?? 0;
        const surface = zoneDepthSurface(zoneDepth, zoneEntry?.depthParityStart);
        if (surface !== "surface1") continue;
        for (const childId of orderedChildrenOf(id)) {
          if (kinds.get(childId) !== "leaf") continue;
          const childOcc = representativeOf(childId);
          const childEntry = presentation.entities[childOcc] as { readonly categoryRef?: string } | undefined;
          if (childEntry?.categoryRef !== undefined) continue;
          warnings.push({
            code: "zone-surface-same",
            severity: "info",
            refs: [zoneOcc, childOcc],
            message: `white leaf card ${childOcc} sits on same-colour surface1 zone ${zoneOcc}`,
            details: { zone: zoneOcc, card: childOcc, surface },
          });
        }
      }
    }

    for (const [scopeKey, missing] of [...composedUnplaced].sort(([left], [right]) => byString(left, right))) {
      warnings.push({
        severity: "info",
        code: "composition-unplaced",
        refs: missing.map((entity) => representativeOf(entity)),
        message: `${String(missing.length)} visible item(s) omitted from grid ${scopeKey} were placed in a trailing band`,
        details: { scope: scopeKey, count: missing.length },
      });
    }
    // Seating: every run at its packed positions. The root is one more run
    // with zero chrome and the same token gaps — never `rankGap` (§3.5).
    const rects = new Map<EntityRef, Rect>();
    const titleBands = new Map<EntityRef, Rect>();
    const footerBands = new Map<EntityRef, Rect>();
    const legendInner = new Map<EntityRef, number>();
    const seatedBoxes = new Map<string, Rect[]>();
    const composedEmittedGutters: ComposedGutter[] = [];
    const composedGridReports: Record<string, ComposedGridReport> = {};
    const seatComposedGrid = (gridLayout: GridLayoutResult, originX: number, originY: number): void => {
      for (const placement of gridLayout.placements) {
        const forced = placement.stretchX || placement.stretchY
          ? { width: placement.width, height: placement.height }
          : undefined;
        seatBox(placement.entity, originX + placement.relX, originY + placement.relY, forced);
      }
      composedEmittedGutters.push(...gridLayout.emitGutters(originX, originY));
      composedGridReports[gridLayout.scope] = gridLayout.toReport(originX, originY);
    };
    const seatComposedStack = (stackLayout: StackLayoutResult, originX: number, originY: number): void => {
      for (const placement of stackLayout.placements) {
        const forced = placement.stretchX || placement.stretchY
          ? { width: placement.width, height: placement.height }
          : undefined;
        seatBox(placement.entity, originX + placement.relX, originY + placement.relY, forced);
      }
      composedEmittedGutters.push(...stackLayout.emitGutters(originX, originY));
    };
    const seatRun = (run: Run, originX: number, originY: number): void => {
      const packed = packedRuns.get(run.key)!;
      const absolute: Rect[] = [];
      run.items.forEach((item, slot) => {
        const position = packed.positions[slot]!;
        const box = packed.boxes[slot]!;
        const x = originX + position.x;
        const y = originY + position.y;
        absolute.push({ x, y, width: box.width, height: box.height });
        if ("entity" in item) seatBox(item.entity, x, y);
        else seatRun(item.run, x, y);
      });
      seatedBoxes.set(run.key, absolute);
    };
    const seatBox = (id: EntityRef, x: number, y: number, forcedSize?: { readonly width: number; readonly height: number }): void => {
      const kind = kinds.get(id)!;
      if (kind === "leaf" || kind === "container-collapsed" || kind === "legend-collapsed") {
        rects.set(id, { x, y, ...packedSizes.get(id)! });
        return;
      }
      if (kind === "legend-key") {
        rects.set(id, fixed?.get(id) ?? { x, y, width: innerWidthOf(legendKeyCardWidth(id)), height: LEGEND_KEY_HEIGHT });
        return;
      }
      const natural = packedSizes.get(id)!;
      const size = forcedSize === undefined
        ? natural
        : { width: Math.max(natural.width, forcedSize.width), height: Math.max(natural.height, forcedSize.height) };
      const header = headers.get(id)!;
      const zoneGeo = anatomyZoneGeometry(occurrenceAnatomy(representativeOf(id)));
      const inner = innerWidthOf(size.width);
      rects.set(id, { x, y, width: size.width, height: size.height });
      const ruleClearance = (zoneGeo.ruleHeight / 2 + 1) / LABEL_CLEARANCE_REFERENCE_SCALE;
      titleBands.set(id, { x, y, width: size.width, height: zoneGeo.headerInset + header.height });
      const footerReserve = sceneBoxAt(representativeOf(id), size.width, false).footerReserve;
      if (footerReserve > 0) footerBands.set(id, {
        x, y: y + size.height - footerReserve - zoneGeo.borderWidth - ruleClearance,
        width: size.width, height: footerReserve + zoneGeo.borderWidth + ruleClearance,
      });
      if (fixed) return;
      const baseContentX = x + sideInset(id);
      const contentY = y + zoneGeo.headerInset + header.height + contentInset;
      if (kind === "legend-expanded") {
        legendInner.set(id, inner);
        const detached = id === detachedLegend;
        const rowHeight = detached ? detachedLegendRowHeight : LEGEND_KEY_HEIGHT;
        const rowGap = detached ? detachedLegendGap : gaps.cardGapY;
        orderedChildrenOf(id).forEach((key, index) => {
          rects.set(key, {
            x: detached ? x + CONTENT_INSET : baseContentX,
            y: contentY + (detached ? detachedLegendInset - contentInset : 0) + index * (rowHeight + rowGap),
            width: inner,
            height: rowHeight,
          });
        });
        return;
      }
      const runKey = levelKeyOf(id);
      const gridLayout = composedGrids.get(runKey);
      const stackLayout = composedStacks.get(runKey);
      const run = levelRuns.get(id);
      let offsetX = 0;
      if (zoneRule && composition?.grids[id]?.stage_columns !== "inherit") {
        const naturalWidth = naturalWidths.get(id) ?? natural.width;
        const innerNaturalW =
          gridLayout !== undefined
            ? gridLayout.width
            : stackLayout !== undefined
              ? stackLayout.width
              : run !== undefined
                ? (packedRuns.get(run.key)?.width ?? 0)
                : 0;
        const innerAvailableW = Math.max(0, size.width - 2 * sideInset(id));
        if ((size.width > naturalWidth || isArchimate) && innerAvailableW > innerNaturalW) {
          offsetX = clean((innerAvailableW - innerNaturalW) / 2);
        }
      }
      const contentX = baseContentX + offsetX;
      if (gridLayout !== undefined) {
        seatComposedGrid(gridLayout, contentX, contentY);
        return;
      }
      if (stackLayout !== undefined) {
        seatComposedStack(stackLayout, contentX, contentY);
        return;
      }
      if (run !== undefined) seatRun(run, contentX, contentY);
    };
    const rootGridLayout = composedGrids.get(ROOT_LEVEL_KEY);
    /**
     * H2.6 aspect reserve margin: when the root grid has no boundary to spend
     * the reserve on (a lone stage column), it paints one half of the share
     * east of its last column; the scene keeps the same half west of it, so the
     * framed scene gains exactly the share and the drawing stays centred.
     */
    const rootReserve = rootGridLayout?.columns.find((col) => col.id === "__aspect_reserve__")?.size ?? 0;
    if (fixed) {
      for (const [id, rect] of fixed) seatBox(id, rect.x, rect.y);
    } else if (rootGridLayout !== undefined) seatComposedGrid(rootGridLayout, rootReserve, 0);
    else seatRun(rootRun, 0, 0);

    const groupingJoins = new Set<EntityRef>();
    if (keepColumns) for (const [id, box] of rects) {
      const style = presentation.entities[representativeOf(id)];
      const parent = placementParentOf(id);
      if (style?.joinNext && titleBands.has(id) && document.entities[id]?.type === "grouping") {
        // Join adjacent frames at the middle of their gutter, preserving
        // the inherited column centres of every child in both frames.
        const next = [...rects].filter(([key, r]) => placementParentOf(key) === parent &&
          r.y === box.y && r.x >= box.x + box.width).sort((a, b) => a[1].x - b[1].x)[0];
        if (!next || !titleBands.has(next[0]) || document.entities[next[0]]?.type !== "grouping") continue;
        const [key, right] = next;
        const gap = (right.x - box.x - box.width) / 2;
        for (const [frame, x] of [[id, box.x], [key, right.x - gap]] as const) {
          const width = rects.get(frame)!.width + gap;
          rects.set(frame, { ...rects.get(frame)!, x, width });
          titleBands.set(frame, { ...titleBands.get(frame)!, x, width });
          groupingJoins.add(frame);
        }
      } else if (style?.groupingEdge && parent && document.entities[parent]?.type === "grouping" && kinds.get(id) === "leaf") {
        const frame = rects.get(parent)!;
        const x = style.groupingEdge === "left" ? frame.x : frame.x + frame.width - box.width;
        // Only the outermost card may follow its frame out to the border.
        const swept = { ...box, x: Math.min(x, box.x), width: box.width + Math.abs(x - box.x) };
        if (![...rects].some(([key, other]) => key !== id && placementParentOf(key) === parent && rectsIntersect(swept, other))) {
          rects.set(id, { ...box, x });
        }
      }
    }
    const rowDocks = keepColumns ? realizationRows(document, rects, drawnEdges,
      id => kinds.get(id) === "leaf" && !presentation.entities[representativeOf(id)]?.groupingEdge,
      placementParentOf, metrics.slotSpacing) : undefined;

    // A component spanning several service tracks is centred on the
    // services, whose tracks can have unequal padding at the frame edges.
    if (keepColumns) for (const [id, box] of rects) {
      if (placementParentOf(id) || kinds.get(id) !== "leaf" || document.entities[id]?.type !== "application-component") continue;
      const services = drawnEdges.filter(e => e.source.entity === id && document.relations[e.relation]?.type === "realization")
        .map(e => rects.get(e.target.entity)!);
      if (services.length < 2 || !services.every(s => s.y === services[0]!.y)) continue;
      const centers = services.map(s => s.x + s.width / 2);
      const x = (Math.min(...centers) + Math.max(...centers) - box.width) / 2;
      if (Math.abs(x - box.x) <= ARCHIMATE_ZONE_PADDING.left &&
          ![...rects].some(([key, other]) => key !== id && rectsIntersect({ ...box, x }, other))) rects.set(id, { ...box, x });
    }

    // Isolated values belong over their transfer. Move the rightmost first
    // so the next one can use the vacated space. Never move a connected card
    // or a child outside the grid of its own parent.
    if (keepColumns) for (const { card, shaft } of [...attachments].sort((a, b) => rects.get(b.card)!.x - rects.get(a.card)!.x)) {
      const transfer = drawnEdges.find(edge => String(edge.occurrence) === shaft);
      const box = rects.get(card);
      if (!transfer || !box || placementParentOf(card) || document.entities[card]?.type !== "value" ||
          drawnEdges.some(e => e.source.entity === card || e.target.entity === card)) continue;
      const a = rects.get(transfer.source.entity)!, b = rects.get(transfer.target.entity)!;
      if (a.x + a.width >= b.x || Math.min(a.y + a.height, b.y + b.height) <= Math.max(a.y, b.y)) continue;
      const notch = presentation.entities[representativeOf(transfer.target.entity)]?.stageShape === "chevron" ? ARCHIMATE_CHEVRON_DEPTH : 0;
      const mid = (a.x + a.width + b.x + notch) / 2;
      const x = Math.min(mid - box.width / 2, ...[...rects].flatMap(([id, other]) =>
        id !== card && other.x >= mid && other.y === box.y ? [other.x - box.width - 32] : []));
      if (x + box.width - mid < 24) continue;
      const reserve = { ...box, x: x - borderClearance, width: box.width + 2 * borderClearance };
      if (![...rects].some(([id, other]) => id !== card && rectsIntersect(reserve, other))) rects.set(card, { ...box, x });
    }

    // Bodies and labels through the same measurer.
    const slots: SlotMeasurement[] = [];
    const recordSlot = (occurrence: OccurrenceRef, role: TextRole, layout: LineLayout, zone: boolean): void => {
      slots.push({ occurrence, role, layout });
      if (role === "legend-label" && layout.height > LEGEND_KEY_HEIGHT) {
        const allocatedLines = DEFAULT_ALLOCATED_LINES[role];
        warnOverflow(
          {
            occurrence,
            slot: role,
            neededHeight: layout.height,
            allocatedHeight: LEGEND_KEY_HEIGHT,
            lines: layout.lines.length,
            allocatedLines,
          },
          zone,
        );
        return;
      }
      if (layout.overflow && (role === "edge-label" || presentation.entities[occurrence] === undefined)) {
        const allocatedLines = DEFAULT_ALLOCATED_LINES[role];
        warnOverflow(
          {
            occurrence,
            slot: role,
            neededHeight: layout.height,
            allocatedHeight: allocatedLines * lineHeightOf(role),
            lines: layout.lines.length,
            allocatedLines,
          },
          zone,
        );
      }
    };
    for (const id of [...graph.nodes.keys()].sort(byString)) {
      if (!visible(id) || id === detachedLegend) continue;
      const kind = kinds.get(id)!;
      const occurrence = representativeOf(id);
      const text = slotTexts(document, presentation, occurrence, id);
      if (kind === "legend-key") {
        const parent = graph.nodes.get(id)?.parent;
        const inner =
          parent !== undefined && legendInner.has(parent) ? legendInner.get(parent)! : innerWidthOf(legendKeyCardWidth(id));
        recordSlot(
          occurrence,
          "legend-label",
          measure({
            text: text.title ?? "",
            role: "legend-label",
            availableWidth: inner - SWATCH_ALLOCATION,
            allocatedLines: DEFAULT_ALLOCATED_LINES["legend-label"],
            folded: false,
          }),
          false,
        );
        continue;
      }
      const expanded = kind === "container-expanded" || kind === "legend-expanded";
      const inner = expanded ? innerWidthOf(outerWidths.get(id) ?? cardWidthOf(occurrence)) : innerWidthOf(cardWidthOf(occurrence));
      const rendered = sceneBoxAt(occurrence, rects.get(id)!.width, !expanded && kind !== "leaf");
      for (const role of ["body", "detail", "footer"] as const) {
        if (text[role] === undefined) continue;
        recordSlot(
          occurrence,
          role,
          (role === "footer" ? rendered.cardFooter : undefined) ?? measure({
            text: text[role]!,
            role,
            availableWidth: role === "footer" ? rendered.footerWidth : rendered.bodyWidth,
            allocatedLines: DEFAULT_ALLOCATED_LINES[role],
            folded: !expanded && kind !== "leaf",
          }),
          expanded,
        );
      }
    }
    for (const edge of [...drawnEdges].sort((left, right) => byString(left.occurrence, right.occurrence))) {
      const layout = edgeLayouts.get(edge.occurrence as unknown as RelationRef);
      if (layout === undefined) continue;
      const text = edgeBundles[edge.occurrence]?.label ?? edgeLabelOf(document, edge.relation);
      const legalWrap = presentation.edgeLabelWrap !== "legacy" && layout.width <= EDGE_LABEL_WIDTH
        && text !== undefined && preservesEdgeLabelWords(text, layout.lines);
      recordSlot(edge.occurrence, "edge-label", legalWrap ? { ...layout, overflow: false } : layout, false);
    }

    // Shapes no label may cover and no U-channel may run through: cards,
    // collapsed boxes, legend keys and the title bands, plus every expanded
    // zone the edge has no end in. The interior of the zones an edge starts
    // or ends in is free (BF-6): a label may sit inside its own zone.
    const routeShapes: Rect[] = [
      ...[...rects].filter(([id]) => !isStretchedBox(id)).map(([, rect]) => rect),
      ...titleBands.values(),
    ];
    // Footer bands constrain text placement. Routes may cross a zone's
    // footer while leaving it; a label on that route still has to clear it.
    // Header measurement ends at the rule's top. Reserve its non-scaling
    // paint plus one CSS px at the fixed reference scale for label placement.
    // Routes may cross a rule while leaving their own zone.
    const ruleClearance = (ZONE_GEOMETRY.ruleHeight / 2 + 1) / LABEL_CLEARANCE_REFERENCE_SCALE;
    const fixedShapes: Rect[] = [...routeShapes, ...[...titleBands.values()].map(band => ({
      x: band.x, y: band.y + band.height, width: band.width,
      height: ZONE_GEOMETRY.ruleHeight / 2 + ruleClearance,
    })), ...footerBands.values()];
    const zoneShapes = [...rects].filter(([id]) => isStretchedBox(id));
    const shapesByEdge = new Map<RelationRef, Rect[]>();
    const passableZonesByEdge = new Map<RelationRef, Rect[]>();
    for (const edge of drawnEdges) {
      const own = new Set<EntityRef>();
      for (const end of [edge.source.entity, edge.target.entity]) {
        for (let current = placementParentOf(end); current !== undefined; current = placementParentOf(current)) own.add(current);
      }
      const edgeId = edge.occurrence as unknown as RelationRef;
      shapesByEdge.set(edgeId, [
        ...routeShapes,
        ...zoneShapes.filter(([id]) => !own.has(id)).map(([, rect]) => rect),
      ]);
      passableZonesByEdge.set(edgeId, zoneShapes.filter(([id]) => own.has(id)).map(([, rect]) => rect));
    }
    const shapesOf = (id: RelationRef): readonly Rect[] => shapesByEdge.get(id) ?? routeShapes;
    const passableZonesOf = (id: RelationRef): readonly Rect[] => passableZonesByEdge.get(id) ?? [];
    /** BF-3 `inner(C)`: the routable interior of an expanded container (BLK-3, DE-2 15px border clearance). */
    const innerOf = (container: EntityRef): Rect | undefined => {
      const rect = rects.get(container);
      const band = titleBands.get(container);
      if (rect === undefined || band === undefined) return undefined;
      const inset = routeSpacing > 0 ? Math.max(4, borderClearance) : 4;
      const top = band.y + band.height + inset;
      return {
        x: rect.x + inset,
        y: top,
        width: Math.max(0, rect.width - 2 * inset),
        height: Math.max(0, rect.y + rect.height - top - inset),
      };
    };
    const withinOf = new Map<RelationRef, Rect>();
    for (const edge of drawnEdges) {
      const shared = sharedContainerOf(edge.source.entity, edge.target.entity);
      const inner = shared === undefined ? undefined : innerOf(shared);
      if (inner !== undefined) withinOf.set(edge.occurrence as unknown as RelationRef, inner);
    }
    // Narrow restack (defect A F1): folded span-2/3 bypasses stay inside the
    // stacked column plus one clearance gutter (0..335 for 320 px zones).
    // Without a shared container `within` stays undefined and the router
    // escapes to x≈550 to place labels. Expanded span-1 needs no bypass, so
    // it keeps `undefined` (free lanes, 392 px viewBox). Wide keeps it too.
    if (!arch && narrowRestackActive && rects.size > 0 && collapsedOccurrences.size > 0) {
      const minX = Math.min(...[...rects.values()].map((rect) => rect.x));
      const maxRight = Math.max(...[...rects.values()].map((rect) => rect.x + rect.width));
      const minY = Math.min(...[...rects.values()].map((rect) => rect.y));
      const maxBottom = Math.max(...[...rects.values()].map((rect) => rect.y + rect.height));
      const narrowWithin: Rect = { x: minX - borderClearance, y: minY, width: maxRight - minX + 2 * borderClearance, height: maxBottom - minY };
      for (const edge of drawnEdges) {
        if (topRootOf(edge.source.entity) === topRootOf(edge.target.entity)) continue;
        withinOf.set(edge.occurrence as unknown as RelationRef, narrowWithin);
      }
    }
    // Free space a label needs above and under it to be probed in a lane at
    // its base gap: the lane is then widened to the label thickness plus its
    // two margins, within the cap.
    const probeMarginOf = (height: number): number =>
      Math.min(metrics.labelMargin, (Math.min(rowGaps.cardY, rowGaps.zoneY) - height) / 2);

    // BF-6 U-channel (BLK-2): a labelled edge between two side-by-side boxes has
    // only a short bridge across a capped gutter, where no label fits — and a
    // stacked pair has only a short vertical bridge. Both ends then dock on
    // one same side so the route runs along that lane and the label sits on
    // it. Multiple labelled edges on one row step to parallel lanes
    // (usedUTracks), staggered by one label pitch. Without a free lane the
    // edge keeps its bridge and its label is reported unplaced.
    const drawingTop = Math.min(0, ...[...rects.values()].map((rect) => rect.y));
    let drawingBottom = Math.max(0, ...[...rects.values()].map((rect) => rect.y + rect.height));
    const sideOverrides = new Map<RelationRef, { readonly source: PortSide; readonly target: PortSide; readonly turn: boolean }>();
    const labelledPairs = new Map<string, number>();
    const usedUTracks = new Map<string, number>();
    const southUDemand = new Map<EntityRef, number>();
    const potentialSouthUDemand = new Map<string, { readonly containerId: EntityRef; readonly needed: number }>();
    for (const edge of [...drawnEdges].sort((left, right) => byString(left.occurrence, right.occurrence))) {
      const id = edge.occurrence as unknown as RelationRef;
      const size = routeSizes.get(id);
      const source = edge.source.entity;
      const target = edge.target.entity;
      if (size === undefined || source === target) continue;
      if (isAncestor(filteredGraph, source, target) || isAncestor(filteredGraph, target, source)) continue;
      const a = rects.get(source)!;
      const b = rects.get(target)!;
      const bridge = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
      const sideBySide = a.y < b.y + b.height && b.y < a.y + a.height && bridge >= 0;
      const vBridge = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
      const stacked = !sideBySide && a.x < b.x + b.width && b.x < a.x + a.width && vBridge >= 0;
      if (!sideBySide && !stacked) continue;
      if (sideBySide) {
        // A straight bridge long enough for the label, across a band nothing stands in, keeps its docks.
        const band: Rect = {
          x: Math.min(a.x + a.width, b.x + b.width),
          y: Math.max(a.y, b.y),
          width: bridge,
          height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
        };
        if (bridge >= size.width + 2 * metrics.labelMargin && !shapesOf(id).some((shape) => rectsIntersect(shape, band))) continue;
      } else {
        const band: Rect = {
          x: Math.max(a.x, b.x),
          y: Math.min(a.y + a.height, b.y + b.height),
          width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
          height: vBridge,
        };
        if (vBridge >= size.height + 2 * metrics.labelMargin && !shapesOf(id).some((shape) => rectsIntersect(shape, band))) continue;
      }
      const probe = metrics.labelMargin;
      const pairKey = [source, target].sort().join("|");
      const nth = labelledPairs.get(pairKey) ?? 0;
      labelledPairs.set(pairKey, nth + 1);
      const within = withinOf.get(id);
      // BLK-2: parallel U-channels on one row step to staggered lanes.
      const containerKey =
        placementParentOf(source) !== undefined && placementParentOf(source) === placementParentOf(target)
          ? placementParentOf(source)!
          : "root";
      const trackKey = `${containerKey}|${sideBySide ? Math.max(a.y + a.height, b.y + b.height) : Math.max(a.x + a.width, b.x + b.width)}`;
      const used = usedUTracks.get(trackKey) ?? 0;
      const depth = (sideBySide ? size.height : size.width) + 2 * probe;
      const pitch = Math.max(depth + 2 * metrics.labelMargin, routeSpacing > 0 ? routeSpacing : 0);
      const uEdgeClearance = routeSpacing > 0 ? borderClearance : 0;
      const laneFreeRow = (side: "south" | "north", attempt: number, ignoreWithinBottom = false): boolean => {
        const base = side === "south"
          ? Math.max(a.y + a.height, b.y + b.height) + uEdgeClearance
          : Math.min(a.y, b.y) - depth - uEdgeClearance;
        const top = side === "south" ? base + attempt * pitch : base - attempt * pitch;
        const centres = [a.x + a.width / 2, b.x + b.width / 2];
        const lane: Rect = { x: Math.min(...centres), y: top, width: Math.abs(centres[0]! - centres[1]!), height: depth };
        if (
          within !== undefined &&
          (lane.x < within.x ||
            lane.y < within.y ||
            lane.x + lane.width > within.x + within.width ||
            (!ignoreWithinBottom && lane.y + lane.height > within.y + within.height))
        ) {
          return false;
        }
        const laneCheck: Rect = uEdgeClearance > 0
          ? { x: lane.x, y: lane.y - uEdgeClearance, width: lane.width, height: lane.height + 2 * uEdgeClearance }
          : lane;
        const legs: Rect[] = [a, b].map((rect) =>
          side === "south"
            ? { x: rect.x + rect.width / 2 - 1, y: rect.y + rect.height, width: 2, height: top - (rect.y + rect.height) }
            : { x: rect.x + rect.width / 2 - 1, y: top + depth, width: 2, height: rect.y - (top + depth) },
        );
        return ![laneCheck, ...legs.filter((leg) => leg.height > 0)].some((zone) => shapesOf(id).some((shape) => rectsIntersect(shape, zone)));
      };
      const laneFreeCol = (side: "east" | "west", attempt: number): boolean => {
        const base = side === "east"
          ? Math.max(a.x + a.width, b.x + b.width) + uEdgeClearance
          : Math.min(a.x, b.x) - depth - uEdgeClearance;
        const left = side === "east" ? base + attempt * pitch : base - attempt * pitch;
        const centres = [a.y + a.height / 2, b.y + b.height / 2];
        const lane: Rect = { x: left, y: Math.min(...centres), width: depth, height: Math.abs(centres[0]! - centres[1]!) };
        if (
          within !== undefined &&
          (lane.x < within.x ||
            lane.y < within.y ||
            lane.x + lane.width > within.x + within.width ||
            lane.y + lane.height > within.y + within.height)
        ) {
          return false;
        }
        const laneCheck: Rect = uEdgeClearance > 0
          ? { x: lane.x - uEdgeClearance, y: lane.y, width: lane.width + 2 * uEdgeClearance, height: lane.height }
          : lane;
        const legs: Rect[] = [a, b].map((rect) =>
          side === "east"
            ? { x: rect.x + rect.width, y: rect.y + rect.height / 2 - 1, width: left - (rect.x + rect.width), height: 2 }
            : { x: left + depth, y: rect.y + rect.height / 2 - 1, width: rect.x - (left + depth), height: 2 },
        );
        return ![laneCheck, ...legs.filter((leg) => leg.width > 0)].some((zone) => shapesOf(id).some((shape) => rectsIntersect(shape, zone)));
      };
      const outside: "south" | "north" | undefined =
        within !== undefined || !sideBySide
          ? undefined
          : Math.min(a.y, b.y) <= drawingTop
            ? "north"
            : Math.max(a.y + a.height, b.y + b.height) >= drawingBottom
              ? "south"
              : undefined;
      let placed = false;
      if (sideBySide) {
        const preference: readonly ("south" | "north")[] =
          outside === undefined
            ? nth % 2 === 0
              ? ["south", "north"]
              : ["north", "south"]
            : nth % 2 === 0
              ? [outside, outside === "south" ? "north" : "south"]
              : [outside === "south" ? "north" : "south", outside];
        for (const side of preference) {
          for (let attempt = used; attempt < used + 3 && !placed; attempt += 1) {
            if (laneFreeRow(side, attempt)) {
              sideOverrides.set(id, { source: side, target: side, turn: true });
              usedUTracks.set(trackKey, attempt + 1);
              placed = true;
              if (r7Routing && composition !== undefined && side === "south" && containerKey !== "root") {
                const existing = activeSouthUExtra?.get(containerKey as EntityRef) ?? 0;
                if (existing > 0) {
                  southUDemand.set(
                    containerKey as EntityRef,
                    Math.max(southUDemand.get(containerKey as EntityRef) ?? 0, existing),
                  );
                }
              }
            }
          }
          if (placed) break;
        }
        if (r7Routing && composition !== undefined && !placed && within !== undefined && containerKey !== "root") {
          for (let attempt = used; attempt < used + 3; attempt += 1) {
            if (laneFreeRow("south", attempt, true)) {
              const southTop = Math.max(a.y + a.height, b.y + b.height) + uEdgeClearance + attempt * pitch;
              const overflow = Math.ceil(southTop + depth - (within.y + within.height));
              if (overflow > 0) {
                const current = activeSouthUExtra?.get(containerKey as EntityRef) ?? 0;
                potentialSouthUDemand.set(String(id), {
                  containerId: containerKey as EntityRef,
                  needed: current + overflow,
                });
              }
              break;
            }
          }
        }
      } else {
        for (const side of ["east", "west"] as const) {
          for (let attempt = used; attempt < used + 3 && !placed; attempt += 1) {
            if (laneFreeCol(side, attempt)) {
              sideOverrides.set(id, { source: side, target: side, turn: true });
              usedUTracks.set(trackKey, attempt + 1);
              placed = true;
            }
          }
          if (placed) break;
        }
      }
    }

    // When route spacing is active:
    // 1. Avoid docking on the north face of an entity directly beneath its parent
    //    zone's title band (gap < 2 * borderClearance cannot clear the title barrier).
    // 2. For cross-zone edges leaving an expanded zone `Z`, prefer an outer wall of
    //    `Z` touched by the entity that faces toward the other end (and stays inside
    //    any shared ancestor container `within`) over diving inward through `Z`'s
    //    internal sibling gutters.
    // The tab box is not re-derived here: `archimateZoneTab` is the painter's own geometry — its
    // uppercase kicker, its 0.5 px letter spacing, its 1.07 bold correction and its two-line wrap —
    // so the box a link is routed round and the box the audit checks against are the box the
    // drawing really paints (P2-4). The frame's own box still caps it: a tab is never larger than
    // the frame it folds.
    const lanes = [...titleBands.keys()].filter(id => archimateEntityOf(document, id)?.type === "grouping" &&
      (presentation.entities[representativeOf(id)]?.bandLayer || groupingJoins.has(id)));
    const tabs = new Map<EntityRef, Rect>();
    const icons = new Map<EntityRef, Rect>();
    const tabBoxOf = (id: EntityRef, rect: Rect): Rect | undefined => {
      const cached = tabs.get(id);
      if (cached) return cached;
      const tab = queryZoneTab(id, rect.width, rect.height, true);
      if (!tab) return undefined;
      if (tab.icon) icons.set(id, { ...tab.icon, x: rect.x + tab.icon.x, y: rect.y + tab.icon.y });
      const box = { x: rect.x + (tab.x ?? 0), y: rect.y, width: Math.min(rect.width, tab.width), height: Math.min(rect.height, tab.height) };
      tabs.set(id, box);
      return box;
    };
    const clearNorthDockX = (entity: EntityRef, preferredX?: number): number | undefined => {
      const p = placementParentOf(entity), rect = rects.get(entity), f = p && rects.get(p), tab = f && tabBoxOf(p, f);
      if (!rect || !f || !tab) return preferredX;
      const lo = rect.x + dockCornerInset, hi = rect.x + rect.width - dockCornerInset;
      if (hi < lo - 1e-4) return undefined;
      const ic = icons.get(p!), bl = [[tab.x - borderClearance, tab.x + tab.width + borderClearance], ...(ic ? [[ic.x - borderClearance, ic.x + ic.width + borderClearance]] : [])].sort((a, b) => a[0]! - b[0]!);
      let c = lo, best: [number, number] | undefined, hit = false;
      const t = preferredX ?? rect.x + rect.width / 2;
      for (const [b0, b1] of [...bl, [hi + 1, hi + 1]]) {
        if (b1! <= c) continue;
        const e = Math.min(hi, b0!);
        if (e > c) { if (t >= c - 1e-4 && t <= e + 1e-4) { hit = true; break; } if (!best || e - c > best[1] - best[0]) best = [c, e]; }
        c = Math.max(c, b1!); if (c > hi) break;
      }
      return hit ? t : best && (best[0] + best[1]) / 2;
    };
    const hasDirectNorthClearance = (selfId: EntityRef, otherId: EntityRef): boolean => {
      if (!isArchimate) return false;
      const s = rects.get(selfId), o = rects.get(otherId), x = clearNorthDockX(selfId);
      return !!s && !!o && x !== undefined && o.y + o.height <= s.y + 1e-4 &&
        x >= o.x + dockCornerInset - 1e-4 && x <= o.x + o.width - dockCornerInset + 1e-4 &&
        ![...rects].some(([id, r]) => id !== selfId && id !== otherId && !isAncestor(filteredGraph, id, selfId) && !isAncestor(filteredGraph, id, otherId) &&
          r.y + r.height > o.y + o.height + 1e-4 && r.y < s.y - 1e-4 && x >= r.x - borderClearance + 1e-4 && x <= r.x + r.width + borderClearance - 1e-4);
    };
    const isNorthBlockedByTitle = (entity: EntityRef): boolean => {
      const parent = placementParentOf(entity);
      if (parent === undefined) return false;
      const band = titleBands.get(parent);
      const rect = rects.get(entity);
      if (band === undefined || rect === undefined) return false;
      const frame = rects.get(parent);
      const tab = frame && tabBoxOf(parent, frame);
      if (frame && tab) {
        const x = rect.x + rect.width / 2;
        // A straight north exit may cross unoccupied header space.
        const clear = (box: Rect) => x < box.x - borderClearance || x > box.x + box.width + borderClearance;
        const icon = icons.get(parent);
        if (clear(tab) && (!icon || clear(icon))) return false;
      }
      return rect.y - (band.y + band.height) < 2 * borderClearance - 1e-4;
    };
    const sideStaysInWithin = (entity: EntityRef, side: PortSide, within: Rect | undefined): boolean => {
      if (within === undefined) return true;
      const r = rects.get(entity)!;
      // Check that exiting on `side` by `borderClearance` (and clearing any immediate
      // parent wall between `entity` and `within`) stays inside `within`.
      const need = borderClearance;
      if (side === "west") return r.x - need >= within.x - 1e-4;
      if (side === "east") return r.x + r.width + need <= within.x + within.width + 1e-4;
      if (side === "north") return r.y - need >= within.y - 1e-4;
      return r.y + r.height + need <= within.y + within.height + 1e-4;
    };
    if (routeSpacing > 0) {
      const isDescendantOrSame = (node: EntityRef, ancestor: EntityRef): boolean => {
        for (let cur: EntityRef | undefined = node; cur !== undefined; cur = placementParentOf(cur)) {
          if (cur === ancestor) return true;
        }
        return false;
      };
      const outerWallsOf = (entity: EntityRef, parent: EntityRef, within: Rect | undefined): PortSide[] => {
        const r = rects.get(entity)!;
        const p = rects.get(parent)!;
        const footerH = footerBands.get(parent)?.height ?? 0;
        const walls: PortSide[] = [];
        // When `within` is defined (nested zones inside a shared ancestor), an outer wall
        // of `parent` is only usable if exiting `parent` by `borderClearance` still stays in `within`.
        const inWithin = (side: PortSide): boolean => {
          if (within === undefined) return true;
          if (side === "west") return p.x - borderClearance >= within.x - 1e-4;
          if (side === "east") return p.x + p.width + borderClearance <= within.x + within.width + 1e-4;
          return p.y + p.height + borderClearance <= within.y + within.height + 1e-4;
        };
        if (r.x - p.x <= contentInset + 1 && inWithin("west")) walls.push("west");
        if (p.x + p.width - (r.x + r.width) <= contentInset + 1 && inWithin("east")) walls.push("east");
        if (p.y + p.height - footerH - (r.y + r.height) <= contentInset + 1 && inWithin("south")) walls.push("south");
        return walls;
      };
      const redirectSide = (selfId: EntityRef, otherId: EntityRef, chosen: PortSide, within: Rect | undefined): PortSide => {
        const self = rects.get(selfId)!;
        const other = rects.get(otherId)!;
        const selfCx = self.x + self.width / 2;
        const selfCy = self.y + self.height / 2;
        const otherCx = other.x + other.width / 2;
        const otherCy = other.y + other.height / 2;
        const parent = placementParentOf(selfId);
        // Cross-zone endpoint: prefer an outer wall of its immediate zone facing `other`
        // (never forcing a route away from `other` into an opposite saturated gutter).
        if (parent !== undefined && !isDescendantOrSame(otherId, parent)) {
          const outer = outerWallsOf(selfId, parent, within);
          if (outer.includes(chosen)) return chosen;
          const facingOuter = outer.filter((side) => {
            if (side === "west") return otherCx < selfCx;
            if (side === "east") return otherCx > selfCx;
            return otherCy > selfCy;
          });
          if (facingOuter.length > 0) {
            const score = (side: PortSide): number => {
              if (side === "west") return -(selfCx - otherCx);
              if (side === "east") return -(otherCx - selfCx);
              return -(otherCy - selfCy);
            };
            return [...facingOuter].sort((a, b) => score(a) - score(b))[0]!;
          }
        }
        if (chosen !== "north" || !isNorthBlockedByTitle(selfId)) return chosen;
        if (hasDirectNorthClearance(selfId, otherId)) return chosen;
        const candidates: PortSide[] = (["east", "west", "south"] as const).filter((s) => sideStaysInWithin(selfId, s, within));
        if (candidates.length === 0) return chosen;
        if (other.x >= self.x + self.width && candidates.includes("east")) return "east";
        if (self.x >= other.x + other.width && candidates.includes("west")) return "west";
        if (Math.abs(otherCx - selfCx) > 1e-4) {
          const pref: PortSide = otherCx > selfCx ? "east" : "west";
          if (candidates.includes(pref)) return pref;
        }
        if (parent !== undefined) {
          const parentRect = rects.get(parent)!;
          const distLeft = self.x - parentRect.x, distRight = parentRect.x + parentRect.width - (self.x + self.width);
          const tab = isArchimate ? tabBoxOf(parent, parentRect) : undefined;
          const pref: PortSide = tab && Math.abs(distLeft - distRight) < 1e-4
            ? (tab.x - parentRect.x <= parentRect.x + parentRect.width - (tab.x + tab.width) ? "east" : "west")
            : (distLeft <= distRight ? "west" : "east");
          if (candidates.includes(pref)) return pref;
        }
        return candidates[0]!;
      };
      for (const edge of drawnEdges) {
        const id = edge.occurrence as unknown as RelationRef;
        if (sideOverrides.has(id)) continue;
        const source = edge.source.entity;
        const target = edge.target.entity;
        if (source === target) continue;
        if (isAncestor(filteredGraph, source, target) || isAncestor(filteredGraph, target, source)) continue;
        const within = withinOf.get(id);
        const sDefault = sideToward(rects.get(source)!, rects.get(target)!, "top-to-bottom");
        const tDefault = sideToward(rects.get(target)!, rects.get(source)!, "top-to-bottom");
        const sSide = redirectSide(source, target, sDefault, within);
        const tSide = redirectSide(target, source, tDefault, within);
        if (sSide !== sDefault || tSide !== tDefault) {
          sideOverrides.set(id, { source: sSide, target: tSide, turn: false });
        }
      }
    }
    if (keepColumns) {
      // A parent between two children has one side per aggregation.
      // Leave the bottom face free for a realisation from below.
      const forks = new Map<EntityRef, DrawnEdge[]>();
      for (const edge of drawnEdges) if (document.relations[edge.relation]?.type === "aggregation") {
        const pair = forks.get(edge.source.entity) ?? [];
        pair.push(edge);
        forks.set(edge.source.entity, pair);
      }
      for (const edge of drawnEdges) {
        const source = edge.source.entity, target = edge.target.entity;
        const a = rects.get(source)!, b = rects.get(target)!;
        const pair = forks.get(source);
        if (pair?.length === 2 && pair.includes(edge) && pair.every(e => !e.source.port && !e.target.port &&
            rects.get(e.target.entity)!.y === b.y) && b.y > a.y + a.height &&
            pair.some(e => { const r = rects.get(e.target.entity)!; return r.x + r.width < a.x; }) &&
            pair.some(e => rects.get(e.target.entity)!.x > a.x + a.width)) {
          sideOverrides.set(edge.occurrence as unknown as RelationRef, {
            source: b.x < a.x ? "west" : "east", target: "north", turn: false,
          });
        } else if (kinds.get(source) === "leaf" && kinds.get(target) === "leaf" && !edge.source.port && !edge.target.port &&
            (a.y + a.height < b.y || b.y + b.height < a.y) && document.relations[edge.relation]?.type !== "triggering") {
          const down = a.y < b.y;
          sideOverrides.set(edge.occurrence as unknown as RelationRef, {
            source: down ? "south" : "north", target: down ? "north" : "south", turn: false,
          });
        } else if (document.relations[edge.relation]?.type === "triggering" &&
            (a.x + a.width < b.x || b.x + b.width < a.x)) {
          const east = a.x < b.x;
          sideOverrides.set(edge.occurrence as unknown as RelationRef, {
            source: east ? "east" : "west", target: east ? "west" : "east", turn: false,
          });
        }
      }
    }
    // Narrow restack (defect A F1): cross-zone links in the single stacked
    // column dock south/north so they run vertically through the inter-zone
    // gutters instead of detouring around the column to the east. Without
    // this, one span-2 link widens the narrow viewBox back to ~1330. Runs
    // even with zero route spacing (narrow shares the gutter).
    if (narrowRestackActive) {
      for (const edge of drawnEdges) {
        const source = edge.source.entity;
        const target = edge.target.entity;
        if (source === target) continue;
        if (isAncestor(filteredGraph, source, target) || isAncestor(filteredGraph, target, source)) continue;
        if (topRootOf(source) === topRootOf(target)) continue;
        const sRect = rects.get(source);
        const tRect = rects.get(target);
        if (sRect === undefined || tRect === undefined) continue;
        const sCenterY = sRect.y + sRect.height / 2;
        const tCenterY = tRect.y + tRect.height / 2;
        const sSide: PortSide = sCenterY <= tCenterY ? "south" : "north";
        const tSide: PortSide = sSide === "south" ? "north" : "south";
        if (isArchimate) {
          const sBlk = sSide === "north" && isNorthBlockedByTitle(source), tBlk = tSide === "north" && isNorthBlockedByTitle(target);
          if (sBlk || tBlk) {
            if (tBlk && sSide === "south" && !sBlk) sideOverrides.set(edge.occurrence as unknown as RelationRef, { source: "east", target: "east", turn: false });
            continue;
          }
        }
        sideOverrides.set(edge.occurrence as unknown as RelationRef, { source: sSide, target: tSide, turn: false });
      }
    } else if (isArchimate) {
      for (const edge of drawnEdges) {
        if (edge.source.port || edge.target.port) continue;
        const id = edge.occurrence as unknown as RelationRef, s = edge.source.entity, t = edge.target.entity, sr = rects.get(s), tr = rects.get(t), w = withinOf.get(id);
        if (!sr || !tr || s === t || isAncestor(filteredGraph, s, t) || isAncestor(filteredGraph, t, s)) continue;
        const ts = topRootOf(s), tt = topRootOf(t), x0 = Math.min(sr.x + sr.width, tr.x + tr.width), x1 = Math.max(sr.x, tr.x), y0 = Math.max(sr.y, tr.y), y1 = Math.min(sr.y + sr.height, tr.y + tr.height);
        if (ts === tt || x1 <= x0 || y1 <= y0 || !sideStaysInWithin(s, "south", w) || !sideStaysInWithin(t, "south", w)) continue;
        if ([...rects].some(([i, o]) => i !== s && i !== t && !isAncestor(filteredGraph, i, s) && !isAncestor(filteredGraph, i, t) && topRootOf(i) !== ts && topRootOf(i) !== tt && o.x + o.width > x0 && o.x < x1 && o.y + o.height > y0 && o.y < y1))
          sideOverrides.set(id, { source: "south", target: "south", turn: false });
      }
    }

    // Build shelf gutters helper (shared by comb trunk lookup and downstream channel audit).
    const collectShelfGutters = (withAuthored = false): (Omit<ComposedGutter, "authoredBase"> & { readonly authoredBase: boolean })[] => {
      const axisAuthored = (horizontal: boolean, isZone: boolean) =>
        (horizontal ? (isZone ? hints?.zoneGapX : hints?.cardGapX) : (isZone ? hints?.zoneGapY : hints?.cardGapY)) !== undefined;
      const out: (Omit<ComposedGutter, "authoredBase"> & { readonly authoredBase: boolean })[] = [];
      for (const [key, packed] of [...packedRuns].sort(([left], [right]) => byString(left, right))) {
        const boxes = seatedBoxes.get(key);
        if (boxes === undefined || boxes.length < 2) continue;
        const rows = packed.rows;
        const zone = runHasZone(packed.run);
        const levelCardX = nativeCardGapX.get(key) ?? rowGaps.cardX;
        const [cardAlongBase, cardAcrossBase, zoneAlongBase, zoneAcrossBase] = rows ? [levelCardX, rowGaps.cardY, rowGaps.zoneX, rowGaps.zoneY] : [rowGaps.cardY, levelCardX, rowGaps.zoneY, rowGaps.zoneX];
        const gapAfter = (slot: number) => { const item = packed.run.items[slot]!; return "run" in item ? item.gapAfter : undefined; };
        const alongOf = (rect: Rect): [number, number] => (rows ? [rect.x, rect.x + rect.width] : [rect.y, rect.y + rect.height]);
        const acrossOf = (rect: Rect): [number, number] => (rows ? [rect.y, rect.y + rect.height] : [rect.x, rect.x + rect.width]);
        const stripOf = (along: [number, number], across: [number, number]): Rect =>
          rows
            ? { x: along[0], y: across[0], width: along[1] - along[0], height: across[1] - across[0] }
            : { x: across[0], y: along[0], width: across[1] - across[0], height: along[1] - along[0] };
        const extent: [number, number] = [
          Math.min(...boxes.map((rect) => alongOf(rect)[0])),
          Math.max(...boxes.map((rect) => alongOf(rect)[1])),
        ];
        const alongStrips = new Map<number, { readonly shelf: number; readonly slot: number; readonly strip: Rect; readonly zone: boolean; readonly bordersZone: boolean }[]>();
        packed.shelves.forEach((shelf, shelfIndex) => {
          const start = acrossOf(boxes[shelf[0]!]!)[0];
          const end = Math.max(...shelf.map((slot) => acrossOf(boxes[slot]!)[1]));
          const next = packed.shelves[shelfIndex + 1];
          if (next !== undefined) {
            const nextStart = acrossOf(boxes[next[0]!]!)[0];
            const currentZone = shelfHasZone(packed.run, shelf);
            const nextZone = shelfHasZone(packed.run, next);
            const acrossZone = zoneRule ? currentZone && nextZone : zone;
            const bordersZone = currentZone || nextZone;
            const base = zoneRule
              ? (acrossZone ? zoneGutter : (gapAfter(shelf.at(-1)!) ?? (bordersZone ? zoneAcrossBase : cardAcrossBase)))
              : (gapAfter(shelf.at(-1)!) ?? packed.acrossBase);
            out.push({
              id: `${key}|across|${String(shelfIndex)}`,
              horizontal: rows,
              strips: [stripOf(extent, [end, nextStart])],
              gap: nextStart - end,
              base,
              authoredBase: withAuthored && !(zoneRule && acrossZone) && (gapAfter(shelf.at(-1)!) !== undefined || axisAuthored(!rows, zoneRule ? bordersZone : zone)),
              max: rows ? rowGaps.maxY : rowGaps.maxX,
              zone: acrossZone,
            });
          }
          shelf.forEach((slot, index) => {
            const following = shelf[index + 1];
            if (following === undefined) return;
            const strip = stripOf([alongOf(boxes[slot]!)[1], alongOf(boxes[following]!)[0]], [start, end]);
            const leftZone = itemHasZone(packed.run.items[slot]!);
            const rightZone = itemHasZone(packed.run.items[following]!);
            const pairZone = zoneRule ? leftZone && rightZone : zone;
            (alongStrips.get(index) ?? alongStrips.set(index, []).get(index)!).push({
              shelf: shelfIndex, slot, strip, zone: pairZone, bordersZone: zoneRule ? leftZone || rightZone : zone,
            });
          });
        });
        for (const [index, strips] of [...alongStrips].sort(([left], [right]) => left - right)) {
          const thickness = (strip: Rect): number => (rows ? strip.width : strip.height);
          const startOf = (strip: Rect): number => (rows ? strip.x : strip.y);
          const lane = strips.every(({ strip, zone: stripZone, bordersZone }) =>
            Math.abs(startOf(strip) - startOf(strips[0]!.strip)) <= LANE_TOLERANCE &&
            stripZone === strips[0]!.zone && bordersZone === strips[0]!.bordersZone,
          );
          const max = rows ? rowGaps.maxX : rowGaps.maxY;
          const baseFor = (slot: number, stripZone: boolean, bordersZone: boolean): number =>
            zoneRule
              ? (stripZone ? zoneGutter : (gapAfter(slot) ?? (bordersZone ? zoneAlongBase : cardAlongBase)))
              : (gapAfter(slot) ?? packed.alongBase);
          if (lane) {
            const laneZone = strips[0]!.zone;
            out.push({
              id: `${key}|along|${String(index)}`,
              horizontal: !rows,
              strips: strips.map(({ strip }) => strip),
              gap: Math.max(...strips.map(({ strip }) => thickness(strip))),
              base: Math.max(...strips.map(({ slot, zone: stripZone, bordersZone }) => baseFor(slot, stripZone, bordersZone))),
              authoredBase: withAuthored && !(zoneRule && laneZone) && (strips.some(({ slot }) => gapAfter(slot) !== undefined) || axisAuthored(rows, strips[0]!.bordersZone)),
              max,
              zone: laneZone,
            });
          } else {
            for (const { shelf, slot, strip, zone: stripZone, bordersZone } of strips) {
              out.push({
                id: `${key}|along|${String(index)}|${String(shelf)}`,
                horizontal: !rows,
                strips: [strip],
                gap: thickness(strip),
                base: baseFor(slot, stripZone, bordersZone),
                authoredBase: withAuthored && !(zoneRule && stripZone) && (gapAfter(slot) !== undefined || axisAuthored(rows, bordersZone)),
                max,
                zone: stripZone,
              });
            }
          }
        }
      }
      return out;
    };

    // H2.7: fan-in / fan-out comb grouping and trunk reservation BEFORE plain docking & routing (§4.6).
    const freeCellLegendRect = rootGridLayout?.freeCellRect ?? autoFreeCellRect;
    const sortedBarrierEntriesEarly = [...titleBands].sort(([left], [right]) => byString(left, right));
    const earlyAuditBarriers: { readonly entity?: string; readonly rect: Rect }[] = [
      ...sortedBarrierEntriesEarly.map(([entity, rect]) => ({ entity: String(entity), rect })),
      ...(freeCellLegendRect === undefined ? [] : [{ rect: freeCellLegendRect }]),
    ];
    let combPlan: SolvedCombPlan | undefined;
    if (fixed || composition?.fanIn === "comb" || composition?.fanOut === "comb") {
      const combCandidates: CombEdgeCandidate[] = [];
      for (const edge of drawnEdges) {
        if (edge.source.entity === edge.target.entity) continue;
        if (isAncestor(filteredGraph, edge.source.entity, edge.target.entity) || isAncestor(filteredGraph, edge.target.entity, edge.source.entity)) continue;
        const occurrence = projected.relationOccurrences[edge.occurrence];
        if (occurrence === undefined) continue;
        const semantic = document.relations[occurrence.relation];
        if (semantic?.profile === "erd@1" || semantic?.type === "flow-step") continue;
        // archimate@2: only composition, aggregation and specialization share a fan, each with its own kind.
        const archimateType = semantic?.profile === ARCHIMATE2_PROFILE_ID ? semantic.type : undefined;
        if (archimateType !== undefined && !ARCHIMATE_FAN_TYPES.has(archimateType)) continue;
        const relStyle = relationPresentationFor(presentation.relations, occurrence.id, occurrence.relation);
        const style = linkStyle(occurrence, relStyle);
        const styleKey = archimateType === undefined ? linkStyleKey(style) : `archimate:${archimateType}`;
        const sourceRole = occurrence.endpoints.find((ep) => ep.role === "source");
        const targetRole = occurrence.endpoints.find((ep) => ep.role === "target");
        const passable = new Set<EntityRef>([
          ...(sourceRole === undefined ? [] : projectedAncestorsOf(sourceRole.occurrence)),
          ...(targetRole === undefined ? [] : projectedAncestorsOf(targetRole.occurrence)),
        ]);
        const occRelRef = edge.occurrence as unknown as RelationRef;
        const within = withinOf.get(occRelRef);
        const effLabel = edgeBundles[edge.occurrence]?.label ?? edgeLabelOf(document, edge.relation);
        combCandidates.push({
          occurrence: edge.occurrence,
          relation: edge.relation,
          source: edge.source,
          target: edge.target,
          styleKey,
          arrowhead: style.arrowhead,
          ...(effLabel === undefined ? {} : { label: effLabel }),
          passable,
          ...(within === undefined ? {} : { within }),
        });
      }
      combPlan = solveCombs({
        candidates: combCandidates,
        fanIn: composition?.fanIn ?? "comb",
        fanOut: composition?.fanOut ?? "comb",
        r7Routing,
        rects,
        placementParentOf,
        gridReports: composedGridReports,
        gutters: fixed ? authoredLayout.authoredGutters(rects, placementParentOf)
          : [...composedEmittedGutters, ...(collectShelfGutters() as ComposedGutter[])],
        barriers: earlyAuditBarriers,
        isNorthBlockedByTitle,
        routeSpacing,
        borderClearance,
        cornerInset: dockCornerInset,
      });
      for (const fb of combPlan.fallbacks) {
        warnings.push({
          severity: "info",
          code: "comb-fallback",
          refs: fb.members,
          message: `comb group at ${fb.hub} routed separately (${fb.reason})`,
          details: { hub: fb.hub, members: fb.members, reason: fb.reason },
        });
      }
    }
    if (fixed && !combPlan?.groups.length) combPlan = undefined;
    const combMemberSet = combPlan === undefined ? undefined : combPlan.memberCombId;
    const plainEdges =
      combMemberSet === undefined || combMemberSet.size === 0
        ? drawnEdges
        : drawnEdges.filter((edge) => !combMemberSet.has(String(edge.occurrence)));
    const routingGraph: LayoutGraph =
      combMemberSet === undefined || combMemberSet.size === 0
        ? filteredGraph
        : {
            ...filteredGraph,
            edges: filteredGraph.edges.filter((edge) => !combMemberSet.has(String(edge.id))),
          };

    // Dock and route against fixed boxes (§4.6.4/§4.6.5). Slots keep the
    // declared spacing: a label sits in a lane, not at its dock, so a side
    // does not spread its slots by the label width.
    const docked = dockEdges({
      ...(hasFlows ? { flowBadgeSize: flowTokens.flowBadgeSize } : {}),
      graph: routingGraph,
      rects,
      direction: "top-to-bottom",
      metrics,
      labelSizes: new Map(),
      fixed: true,
      cornerInset: dockCornerInset,
      sideOverrides,
      ...(combPlan !== undefined && combPlan.reservedSlots.size > 0 ? { reservedSlots: combPlan.reservedSlots } : {}),
    });
    const finalDocks = new Map<RelationRef, EdgeDocks>(docked.docks);
    if (combPlan !== undefined) {
      for (const [id, docks] of combPlan.memberDocks) finalDocks.set(id, docks);
    }
    {
      const byEntity = new Map<EntityRef, { sides: PortSide[]; required: number; fitted: number }>();
      for (const overflow of docked.fixedOverflows) {
        const entry = byEntity.get(overflow.entity) ?? { sides: [], required: 0, fitted: 0 };
        entry.sides.push(overflow.side);
        entry.required += overflow.required;
        entry.fitted += overflow.fitted;
        byEntity.set(overflow.entity, entry);
      }
      for (const entity of [...byEntity.keys()].sort(byString)) {
        const entry = byEntity.get(entity)!;
        const sides = [...entry.sides].sort(byString);
        const occurrence = representativeOf(entity);
        warnings.push({
          code: "docking-overflow",
          refs: [occurrence],
          message: `sides ${sides.join(",")} of ${occurrence} need ${entry.required} docks, fit ${entry.fitted}`,
          details: {
            occurrence,
            sides: sides.join(","),
            required: entry.required,
            fitted: entry.fitted,
          },
        });
      }
    }
    /**
     * The route request of one relation, from the docks it must use. The corridor of its own
     * sibling stack is derived from those same docks (`corridorOf`): redocking a relation
     * re-derives its constraint instead of keeping the one an earlier dock implied, and a
     * relation the layout had to release (`relaxedCorridors`) simply carries no envelope.
     */
    const requestOf = (edge: DrawnEdge, docksMap: ReadonlyMap<RelationRef, EdgeDocks>) => {
      const occurrence = projected.relationOccurrences[edge.occurrence]!;
      const sourceRole = occurrence.endpoints.find((endpoint) => endpoint.role === "source")!;
      const targetRole = occurrence.endpoints.find((endpoint) => endpoint.role === "target")!;
      const occurrenceId = edge.occurrence as unknown as RelationRef;
      const pair = docksMap.get(occurrenceId)!;
      const style = relationPresentationFor(presentation.relations, occurrence.id, occurrence.relation);
      const emphasis = (occurrence.emphasis ?? style?.emphasis) === "emphasis";
      const stroke = emphasis ? metrics.linkEmphasisStrokeWidth ?? 5 : metrics.linkStrokeWidth ?? 3.5;
      const passable = new Set<EntityRef>([
        ...lanes,
        ...projectedAncestorsOf(sourceRole.occurrence),
        ...projectedAncestorsOf(targetRole.occurrence),
        ...(relaxedSiblingFrames.get(occurrenceId) ?? []),
      ]);
      const within = withinOf.get(occurrenceId);
      // P1-3: the corridor constraint is scoped to THIS relation — the smallest sibling stack it
      // really belongs to (by frame ancestry) whose envelope holds both of its docks. A relation
      // that belongs to no stack gets none and routes normally; one the layout had to release
      // keeps its corridor on record but routes without it (see the `route-corridor-escape`
      // diagnostic, derived from the final route).
      const corridor = corridorOf(pair, edge.source.entity, edge.target.entity);
      // On a comparison grid a wide frame may serve several columns. Dock
      // opposite the child, leaving the obstacle search and audit in charge.
      let start = pair.source.point, end = pair.target.point;
      let startExit = pair.source.exit, endExit = pair.target.exit;
      let stubs;
      if (keepColumns && !edge.source.port && !edge.target.port) {
        const a = rects.get(edge.source.entity)!, b = rects.get(edge.target.entity)!;
        const from = presentation.entities[sourceRole.occurrence], to = presentation.entities[targetRole.occurrence];
        const x = b.x + b.width / 2;
        const y = (to?.stageShape ? b : a).y + (to?.stageShape ? b : a).height / 2;
        if (document.relations[edge.relation]?.type === "serving" && titleBands.has(edge.source.entity) &&
            b.y + b.height < a.y && x > a.x + dockCornerInset && x < a.x + a.width - dockCornerInset &&
            x > (tabBoxOf(edge.source.entity, a)?.width ?? 0) + a.x + borderClearance) {
          start = { x, y: a.y };
          end = { x, y: b.y + b.height };
          startExit = { x: 0, y: -1 };
          endExit = { x: 0, y: 1 };
        } else if (titleBands.has(edge.target.entity) && a.x + a.width < b.x && a.y > b.y + b.height && titleBands.has(edge.source.entity)) {
          // Enter the bottom edge between the corner and the first child.
          start = { x: a.x + a.width / 2, y: a.y };
          startExit = { x: 0, y: -1 };
          end = { x: b.x + 2 * ARCHIMATE_ZONE_PADDING.left, y: b.y + b.height };
          endExit = { x: 0, y: 1 };
        } else if ((from?.stageShape || to?.stageShape) && a.x + a.width < b.x &&
            y > Math.max(a.y, b.y) + dockCornerInset && y < Math.min(a.y + a.height, b.y + b.height) - dockCornerInset) {
          start = { x: a.x + a.width, y };
          end = { x: b.x, y };
          startExit = { x: 1, y: 0 };
          endExit = { x: -1, y: 0 };
        }
        // Intersect the usable straight portions of opposing faces, not
        // their bounding boxes. Keep an existing common dock (e.g. a notch).
        const sa = archimateInset(document.entities[edge.source.entity]!, !!from?.stageShape);
        const sb = archimateInset(document.entities[edge.target.entity]!, !!to?.stageShape);
        const clamp = (p: Vec2, exit: Vec2, box: Rect, inset: number) => exit.x
          ? { ...p, y: Math.min(box.y + box.height - inset, Math.max(box.y + inset, p.y)) }
          : { ...p, x: Math.min(box.x + box.width - inset, Math.max(box.x + inset, p.x)) };
        start = clamp(start, startExit, a, sa);
        end = clamp(end, endExit, b, sb);
        const clearTab = (entity: EntityRef, point: Vec2, exit: Vec2, box: Rect, inset: number) => {
          const parent = placementParentOf(entity);
          const other = entity === edge.source.entity ? edge.target.entity : edge.source.entity;
          if (!parent || exit.y !== -1 || isAncestor(filteredGraph, parent, other)) return point;
          const tab = tabBoxOf(parent, rects.get(parent)!);
          if (!tab || point.x < tab.x - borderClearance || point.x >= tab.x + tab.width + borderClearance) return point;
          const x = tab.x + tab.width + borderClearance;
          return x <= box.x + box.width - inset ? { ...point, x } : point;
        };
        const clearStart = clearTab(edge.source.entity, start, startExit, a, sa);
        const clearEnd = clearTab(edge.target.entity, end, endExit, b, sb);
        const ordered = rowDocks?.get(edge.occurrence);
        if (ordered && startExit.y === -1 && endExit.y === 1 && clearStart === start && clearEnd === end) {
          start = { ...start, x: ordered.start };
          end = { ...end, x: ordered.end };
        } else if (startExit.x === -endExit.x && startExit.y === -endExit.y) {
          const axis = startExit.x ? "y" : "x";
          const size = startExit.x ? "height" : "width";
          const low = Math.max(a[axis] + sa, b[axis] + sb);
          const high = Math.min(a[axis] + a[size] - sa, b[axis] + b[size] - sb);
          if (low <= high) {
            let preferred = start[axis] === end[axis] ? start[axis] : (low + high) / 2;
            if (axis === "x" && kinds.get(edge.source.entity) === "leaf" && kinds.get(edge.target.entity) === "leaf") {
              const offset = (point: Vec2, box: Rect) => Math.abs(point.x - box.x - box.width / 2);
              preferred = offset(start, a) > offset(end, b) ? start.x : end.x;
              if (clearStart !== start) preferred = clearStart.x;
              if (clearEnd !== end) preferred = clearEnd.x;
            }
            const shared = Math.min(high, Math.max(low, preferred));
            start = { ...start, [axis]: shared };
            end = { ...end, [axis]: shared };
          } else {
            start = clearStart;
            end = clearEnd;
          }
        }
        // Protect both approaches in the obstacle search. A bend must
        // clear every ancestor wall crossed by the corresponding stub.
        const stub = (entity: EntityRef, point: Vec2, exit: Vec2) => {
          let length = 24;
          for (let parent = placementParentOf(entity); parent; parent = placementParentOf(parent)) {
            const frame = rects.get(parent)!;
            if (isAncestor(filteredGraph, parent, entity === edge.source.entity ? edge.target.entity : edge.source.entity)) break;
            const distance = exit.x ? exit.x > 0 ? frame.x + frame.width - point.x : point.x - frame.x
              : exit.y > 0 ? frame.y + frame.height - point.y : point.y - frame.y;
            length = Math.max(length, distance + 24);
          }
          return length;
        };
        stubs = { startStubLength: stub(edge.source.entity, start, startExit), endStubLength: stub(edge.target.entity, end, endExit) };
      }
      const envelope = relaxedCorridors.has(occurrenceId) || stackedArchimatePhone ? undefined : corridor;
      // A fixed grid has to fit the arrival plus the opposite wall's
      // clearance in one row gap. Reserve three heads before the bend.
      const run = arrivalRun(stroke, metrics.edgeCornerRadius);
      const endStubLength = chooseFaces ? run
        : Math.min(run, Math.max(arrivalRun(stroke, 0), rowGaps.cardY - borderClearance));
      return {
        ...(flowRunRanks.has(edge.occurrence) ? { flowRank: flowRunRanks.get(edge.occurrence)!, flowRun: [edge.source.entity, edge.target.entity].sort().join("|") + "|" + String(sideOverrides.get(occurrenceId)?.turn === true) } : {}),
        id: occurrenceId,
        pairKey: [edge.source.entity, edge.target.entity].sort().join("|"),
        start, startExit, end, endExit,
        // The H2 aspect search probes many provisional grids. Long arrival
        // stubs are only needed once the composition has been selected.
        ...(arch && planCtx?.mode !== "nominal-plan" && (occurrence.arrowhead ?? style?.arrowhead) !== "none"
          ? { endStubLength } : {}),
        ...stubs,
        passable,
        // BF-3: an edge whose two ends share an expanded container stays in its content box.
        ...(within === undefined ? {} : { within }),
        ...(envelope === undefined ? {} : { envelope }),
      };
    };
    const buildRequests = (docksMap: ReadonlyMap<RelationRef, EdgeDocks>) =>
      plainEdges.map((edge) => requestOf(edge, docksMap));
    // archimate@2: a fan of one relation type around one hub draws ONE head.
    // The members keep their own far dock and share the hub end exactly, as they
    // already do whenever the layout happens to dock them all on the same side;
    // the painter then groups them into one canonical head instead of one per
    // member (one composition diamond, not three).
    const fanHubEndOf = (type: string): "source" | "target" | undefined =>
      type === "composition" || type === "aggregation" ? "source" : type === "specialization" ? "target" : undefined;
    // Every relation of a shared archimate fan: the members paint ONE head, so
    // their shared dock point and shared trunk are exempt from the spacing audit
    // among themselves, exactly like the members of one comb (§4.6 step 7).
    // `fanGroupOf` names the fan, `fanHubEndOfRelation` the end that carries the
    // head — the audit exempts that trunk and nothing else (P2-2).
    const fanGroupOf = new Map<string, string>();
    const fanHubEndOfRelation = new Map<string, "source" | "target">();
    const withFanHubDocks = (source: ReadonlyMap<RelationRef, EdgeDocks>): Map<RelationRef, EdgeDocks> => {
      const docksOf = new Map<RelationRef, EdgeDocks>(source);
      fanGroupOf.clear();
      fanHubEndOfRelation.clear();
      if (!isArchimate) return docksOf;
      const fans = new Map<string, { readonly end: "source" | "target"; readonly members: { readonly id: RelationRef; readonly docks: EdgeDocks }[] }>();
      for (const edge of drawnEdges) {
        const type = document.relations[edge.relation]?.type;
        const end = type === undefined ? undefined : fanHubEndOf(type);
        if (type === undefined || end === undefined) continue;
        const id = edge.occurrence as unknown as RelationRef;
        const docks = docksOf.get(id);
        if (docks === undefined) continue;
        // An authored port owns its dock: never pull it onto a shared head.
        if (docks[end].port !== undefined) continue;
        const key = `${type}|${String(docks[end].entity)}` + (keepColumns && type === "aggregation" ? "|" + docks[end].side : "");
        const fan = fans.get(key) ?? { end, members: [] };
        fan.members.push({ id, docks });
        fans.set(key, fan);
      }
      for (const fan of [...fans.values()].sort((left, right) => byString(left.members[0]!.id, right.members[0]!.id))) {
        if (fan.members.length < 2) continue;
        // The side the members already agree on (the most of them), then the
        // slot of the smallest relation id on it: the same deterministic order
        // the layout uses, and the same dock they share at a wide width.
        const sideVotes = new Map<PortSide, number>();
        for (const member of fan.members) {
          const side = member.docks[fan.end].side;
          sideVotes.set(side, (sideVotes.get(side) ?? 0) + 1);
        }
        const side = [...sideVotes.entries()].sort((left, right) => right[1] - left[1] || byString(left[0], right[0]))[0]![0];
        const canonical = [...fan.members]
          .sort((left, right) => byString(left.id, right.id))
          .find((member) => member.docks[fan.end].side === side)!.docks[fan.end];
        for (const member of fan.members) fanGroupOf.set(String(member.id), String(fan.members[0]!.id));
        for (const member of fan.members) fanHubEndOfRelation.set(String(member.id), fan.end);
        for (const member of fan.members) {
          if (member.docks[fan.end] === canonical) continue;
          docksOf.set(member.id, fan.end === "source"
            ? { source: canonical, target: member.docks.target }
            : { source: member.docks.source, target: canonical });
        }
      }
      return docksOf;
    };
    // archimate@2 layer bands: an inter-layer link belongs in the corridor
    // BETWEEN two sibling frames — never along or outside a frame edge, and
    // never through a frame's label tab (« Application »). The stack carries
    // one envelope and one corridor set per sibling group, the tab boxes the
    // painter draws and the tracks the gaps between the frames offer.
    //
    const phoneTopZones = archimatePhone
      ? [...rects].filter(([id]) => placementParentOf(id) === undefined && isStretchedBox(id))
      : [];
    const stackedArchimatePhone =
      phoneTopZones.length >= 2 &&
      phoneTopZones.every(([, a]) => phoneTopZones.every(([, b]) => a === b || (a.x < b.x + b.width && b.x < a.x + a.width)));
    // Published on `fit` so hosts and tests key phone-only behaviour (the
    // route-corridor-escape exclusion, the tab inset) on the actual restack
    // instead of a raw width threshold.
    if (stackedArchimatePhone) fitFlags.stackedArchimatePhone = true;
    const buildLayerStack = () => isArchimate
      ? getProfilePainter("archimate").archimateLayerStack(
          rects, isStretchedBox, placementParentOf, tabBoxOf,
          (lo, hi) => subdivideChannelTracks(lo + borderClearance, hi - borderClearance, routeSpacing),
        )
      : undefined;
    let layerStack = buildLayerStack();
    /**
     * The member frame of a sibling group an end really sits in, if any: the innermost frame of that
     * group on the end's placement chain (a frame counts as its own member). A card placed directly
     * at the group's level is in no member frame, and two cards of one frame are in the same one —
     * neither has an inter-frame corridor to travel, whatever their parent has in common (P2-2).
     */
    const memberFrameOf = (id: EntityRef, frames: readonly EntityRef[]): EntityRef | undefined => {
      if (frames.includes(id)) return id;
      for (let parent = placementParentOf(id); parent !== undefined; parent = placementParentOf(parent)) {
        if (frames.includes(parent)) return parent;
      }
      return undefined;
    };
    /**
     * The corridor constraint of one relation: the envelope of the SMALLEST sibling group that has
     * one of its member frames around EACH end and whose envelope holds both docks — a link between
     * two frames of one band, never a link inside a single frame and never one between two cards
     * that merely share an ancestor. A dock outside an envelope could not be constrained by it
     * either, so that group is not a candidate for the relation.
     */
    const inStack = (point: Vec2, box: Rect): boolean =>
      point.x >= box.x - 1e-6 && point.x <= box.x + box.width + 1e-6
      && point.y >= box.y - 1e-6 && point.y <= box.y + box.height + 1e-6;
    const corridorGroupOf = (docks: EdgeDocks, source: EntityRef, target: EntityRef) => {
      if (!layerStack) return undefined;
      return layerStack.groups.filter((g) => {
        const s = memberFrameOf(source, g.frames), t = memberFrameOf(target, g.frames);
        return s !== undefined && t !== undefined && s !== t && inStack(docks.source.point, g.envelope) && inStack(docks.target.point, g.envelope);
      }).sort((a, b) => a.envelope.width * a.envelope.height - b.envelope.width * b.envelope.height)[0];
    };
    const corridorOf = (docks: EdgeDocks, source: EntityRef, target: EntityRef): Rect | undefined =>
      corridorGroupOf(docks, source, target)?.envelope;
    const relaxedCorridors = new Set<RelationRef>();
    const relaxedSiblingFrames = new Map<RelationRef, Set<EntityRef>>();
    /** The corridor every relation's own stack offers it, derived from the docks committed now. */
    const corridorsOf = (docksMap: ReadonlyMap<RelationRef, EdgeDocks>): Map<RelationRef, Rect> => {
      const out = new Map<RelationRef, Rect>();
      if (layerStack === undefined) return out;
      for (const edge of plainEdges) {
        const id = edge.occurrence as unknown as RelationRef;
        const docks = docksMap.get(id);
        if (docks === undefined) continue;
        const corridor = corridorOf(docks, edge.source.entity, edge.target.entity);
        if (corridor !== undefined) out.set(id, corridor);
      }
      return out;
    };
    /** True when `route` leaves `box`: an envelope is a corridor, so its own edges are on it. */
    const leavesBox = (route: readonly Vec2[], box: Rect): boolean =>
      route.some((point) => point.x < box.x - 1e-6 || point.x > box.x + box.width + 1e-6
        || point.y < box.y - 1e-6 || point.y > box.y + box.height + 1e-6);
    // P1-4: ONE authoritative dock map. The fan hub docks are written back into `finalDocks`, so
    // every later phase — routing, the repair stages, the label detours, the audit — sees the
    // shared head's dock, and none of them can route against a copy that disagrees. A redock
    // commits the four things a relation is drawn from TOGETHER — its docks, the requests built
    // from them (start, end, exits, corridor), its route and its obstructed mark — so a later
    // stage can never rebuild a route from the endpoints an earlier one replaced.
    const adoptDocks = (next: ReadonlyMap<RelationRef, EdgeDocks>): void => {
      finalDocks.clear();
      for (const [id, docks] of next) finalDocks.set(id, docks);
    };
    const alignNorthDocks = (docksMap: Map<RelationRef, EdgeDocks>): void => {
      if (!isArchimate) return;
      const uses = new Map<string, number[]>();
      const pushUse = (k: string, x: number) => uses.set(k, [...(uses.get(k) ?? []), x]);
      for (const d of docksMap.values()) for (const e of [d.source, d.target]) if (e.side === "north" || e.side === "south") pushUse(`${e.entity}|${e.side}`, e.point.x);
      for (const edge of plainEdges) {
        if (edge.source.port || edge.target.port) continue;
        const id = edge.occurrence as unknown as RelationRef, d = docksMap.get(id);
        if (!d) continue;
        const up = d.source.side === "north" && d.target.side === "south", down = d.source.side === "south" && d.target.side === "north";
        if (!up && !down) continue;
        const n = up ? d.source : d.target, s = up ? d.target : d.source;
        if (!isNorthBlockedByTitle(n.entity) || !hasDirectNorthClearance(n.entity, s.entity)) continue;
        const x = clearNorthDockX(n.entity, n.point.x), sr = rects.get(s.entity);
        if (x === undefined || !sr || Math.abs(x - n.point.x) < 1e-4) continue;
        const alignS = x >= sr.x + dockCornerInset - 1e-4 && x <= sr.x + sr.width - dockCornerInset + 1e-4;
        const busy = (k: string, prev: number) => (uses.get(k) ?? []).some((p) => Math.abs(p - prev) > 1e-4 && Math.abs(p - x) < routeSpacing - 1e-4);
        if (busy(`${n.entity}|north`, n.point.x) || (alignS && busy(`${s.entity}|south`, s.point.x))) continue;
        const nn = { ...n, point: { x, y: n.point.y } }, ns = alignS ? { ...s, point: { x, y: s.point.y } } : s;
        docksMap.set(id, up ? { source: nn, target: ns } : { source: ns, target: nn });
        pushUse(`${n.entity}|north`, x);
        if (alignS) pushUse(`${s.entity}|south`, x);
      }
    };
    adoptDocks(withFanHubDocks(finalDocks));
    alignNorthDocks(finalDocks);
    let requests = buildRequests(finalDocks);

    // Lanes outside the drawing, over and under it, one label pitch apart:
    // labelled routes going round the drawing spread over them instead of
    // sharing the one clearance line, so each keeps room for its label.
    //
    // Room outside the drawing is taken only where the target aspect leaves
    // some: the drawing grown to `targetAspect` (16:9) is what a fit frames
    // anyway, so lanes and labels inside it cost no display scale. Past it,
    // one lane and its label row are allowed on each side, no more.
    const outerLanes: number[] = [];
    const outerLanesX: number[] = [];
    let labelLimit: Rect | undefined;
    const markSizes = [...routeSizes.values()];
    const edgeClearance = Math.max(metrics.clearance, borderClearance);
    if (markSizes.length > 0 && rects.size > 0) {
      const pitch = Math.max(
        routeSpacing,
        ...markSizes.map((size) => size.height + 2 * metrics.labelMargin),
      );
      const pitchX = Math.max(
        routeSpacing,
        ...markSizes.map((size) => size.width + 2 * metrics.labelMargin),
      );
      const left = Math.min(...[...rects.values()].map((rect) => rect.x));
      const right = Math.max(...[...rects.values()].map((rect) => rect.x + rect.width));
      const width = right - left;
      const height = drawingBottom - drawingTop;
      // Narrow restack (defect A F1): no side corridors and no aspect spare —
      // cross-stack links route vertically through the inter-zone gutters and
      // labels stay inside the stacked column, otherwise the narrow viewBox
      // widens back to (or past) the wide one. Wide keeps the aspect spare.
      const spareX = narrowRestackActive ? 0 : Math.max(0, height * rowPack.targetAspect - width) / 2;
      const spareY = narrowRestackActive ? 0 : Math.max(0, width / rowPack.targetAspect - height) / 2;
      const allowance = edgeClearance + pitch;
      if (narrowRestackActive && !stackedArchimatePhone) {
        labelLimit = { x: left, y: drawingTop, width, height };
      } else {
        labelLimit = {
          x: left - spareX - edgeClearance - pitchX,
          y: drawingTop - spareY - allowance,
          width: width + 2 * (spareX + edgeClearance + pitchX),
          height: height + 2 * (spareY + allowance),
        };
      }
      // A layered archimate drawing offers its corridors, never a lane outside
      // the frames: a side lane IS the frame-edge hug the layer stack forbids.
      const lanes = narrowRestackActive || layerStack !== undefined
        ? 0
        : Math.min(markSizes.length, OUTER_LANES, 1 + Math.floor(spareY / pitch));
      for (let lane = 1; lane <= lanes; lane += 1) {
        outerLanes.push(drawingTop - edgeClearance - lane * pitch, drawingBottom + edgeClearance + lane * pitch);
      }
      // AC-25: dense folded roots need left/right outside corridors as well —
      // the A* grid had no X lane outside the drawing, so a route that must go
      // round via the side fell back to an obstructed elbow. One X lane per
      // side mirrors the Y lanes above. Narrow restack disables them: side
      // detours are exactly what widens the phone viewBox.
      const lanesX = stackedArchimatePhone
        ? Math.min(OUTER_LANES, Math.max(1, drawnEdges.length))
        : narrowRestackActive || layerStack !== undefined
          ? 0
          : Math.min(markSizes.length, OUTER_LANES, 1 + Math.floor(spareX / pitchX));
      for (let lane = 1; lane <= lanesX; lane += 1) {
        outerLanesX.push(left - edgeClearance - lane * (stackedArchimatePhone ? routeSpacing : pitchX), right + edgeClearance + lane * (stackedArchimatePhone ? routeSpacing : pitchX));
      }
    }
    if (stackedArchimatePhone && outerLanesX.length === 0 && rects.size > 0) {
      const left = Math.min(...[...rects.values()].map((rect) => rect.x));
      const right = Math.max(...[...rects.values()].map((rect) => rect.x + rect.width));
      const lanesX = Math.min(OUTER_LANES, Math.max(1, drawnEdges.length));
      for (let lane = 1; lane <= lanesX; lane += 1) {
        outerLanesX.push(left - edgeClearance - lane * routeSpacing, right + edgeClearance + lane * routeSpacing);
      }
    }
    // The title band of an expanded container is an obstacle for every route,
    // the ones that may cross the container wall included: a route leaving a
    // zone goes round its title, never through it.
    const sortedBarrierEntries = [...titleBands].sort(([left], [right]) => byString(left, right));
    // A layer band keeps its painted tab as obstacle (the painter's own geometry, `tabBoxOf`),
    // not the full-width title reserve: that reserve walls the band off from the corridor and
    // would force every inter-layer link round the frame edge. The AUDIT reads the very same
    // boxes — a route the router was allowed to draw beside a tab is not a clearance conflict
    // (P2-3), and a route the router had to keep off the tab is still checked against it.
    const layerFrames = new Set<EntityRef>();
    // A lone parent needs the same crossing gates as a stack of siblings.
    for (const id of titleBands.keys()) if (archimateEntityOf(document, id)) layerFrames.add(id);
    const computeLayerBarriers = () => {
      const nextTabs = [...layerFrames].flatMap((id) => {
        const tab = tabBoxOf(id, rects.get(id)!);
        if (tab === undefined) return [];
        const icon = icons.get(id), r = rects.get(id)!, ent = archimateEntityOf(document, id), hdr = presentation.entities[representativeOf(id)];
        const t = (narrowRestackActive || archimatePhone) && ent?.type === "grouping" && !hdr?.fixedComponent
          ? { x: hdr?.foldSide === "left" ? r.x + CARD_GEOMETRY.toggleInset : r.x + r.width - toggleOff, y: r.y + CARD_GEOMETRY.toggleInset, width: CARD_GEOMETRY.toggleBoxSize, height: CARD_GEOMETRY.toggleBoxSize }
          : undefined;
        return [{ entity: String(id), rect: tab }, ...(icon ? [{ entity: String(id), rect: icon }] : []), ...(t ? [{ entity: String(id), rect: t }] : [])];
      });
      return {
        layerTabs: nextTabs,
        sortedBarriers: [
          ...sortedBarrierEntries.filter(([entity]) => layerFrames.has(entity) !== true).map(([, band]) => band),
          ...nextTabs.map((entry) => entry.rect),
          ...(freeCellLegendRect === undefined ? [] : [freeCellLegendRect]),
        ],
        auditBarriers: [
          ...sortedBarrierEntries.filter(([entity]) => layerFrames.has(entity) !== true).map(([entity, rect]) => ({ entity: String(entity), rect })),
          ...nextTabs,
          ...(freeCellLegendRect === undefined ? [] : [{ rect: freeCellLegendRect }]),
        ],
      };
    };
    let { layerTabs, sortedBarriers, auditBarriers } = computeLayerBarriers();
    // The COMPLETE title band of a layer frame stays out of bounds for travel: a link crosses it
    // where no tab is painted (the band is no wall), it never runs inside it — the painted tab
    // alone let a serving link ride the « Applicatif » heading from one side to the other.
    const layerTitleStrips = sortedBarrierEntries
      .filter(([entity]) => layerFrames.has(entity) === true)
      .map(([, band]) => band);
    measure.checkpoint?.();
    const repairMemo = routeSpacing > 0 && drawnEdges.length > 1 ? createRouteRepairMemo() : undefined;
    const runRouter = (reqs: typeof requests, priority?: ReadonlySet<RelationRef>) =>
      routeEdges({
        rects,
        requests: reqs,
        avoidFallbackInteriors: true,
        clearance: borderClearance,
        routeSpacing,
        barriers: sortedBarriers,
        lanes: { xs: outerLanesX, ys: outerLanes },
        ...(layerStack === undefined || stackedArchimatePhone ? {} : { layerStack }),
        noTravel: { horizontal: layerTitleStrips },
        noTravelClearance: 0,
        ...(repairMemo === undefined ? {} : { repairMemo }),
        ...(priority === undefined ? {} : { priority }),
        ...(combPlan !== undefined && combPlan.reservedPolylines.length > 0 ? { reservedRoutes: combPlan.reservedPolylines } : {}),
      });
    // At the minimum reading zoom, reserve room for a pill and the
    // neighbouring stroke when several routes share a card face.
    const portPitch = Math.max(routeSpacing, (metrics.edgeLabelSize ?? 18) + (composition && !nativeComposed ? 2 : 4) * metrics.labelMargin);
    // DS-1 Portrait 9:16 (generic@2/v2 only — PR #515 owns ArchiMate routing):
    // keep inter-zone links inside stacked zone frames via horizontal corridors
    // and vertical aisles, avoiding side margins.
    let portraitBarriers = sortedBarriers;
    let portraitSpec: PortraitCorridorSpec | undefined;
    if (!automaticArchitecture && options.compactPortrait === true && !isArchimateDocument(document)) {
      const topZones = rootOrder
        .filter((id) => kinds.get(id) === "container-expanded" && rects.has(id))
        .map((id) => ({ id, rect: rects.get(id)! }))
        .sort((a, b) => a.rect.y - b.rect.y);
      if (topZones.length >= 2) {
        const minX = Math.min(...topZones.map((z) => z.rect.x));
        const maxX = Math.max(...topZones.map((z) => z.rect.x + z.rect.width));
        const topZoneIds = new Set(topZones.map((z) => z.id));
        const rootZoneOf = (entity: EntityRef): EntityRef | undefined => {
          for (let cur: EntityRef | undefined = entity; cur !== undefined; cur = placementParentOf(cur)) {
            if (topZoneIds.has(cur)) return cur;
          }
          return undefined;
        };
        const leafRects = [...rects].filter(([id]) => kinds.get(id) === "leaf" && rootZoneOf(id) !== undefined).map(([, r]) => r);
        const innerMinX = leafRects.length ? Math.min(...leafRects.map((r) => r.x)) : minX + borderClearance;
        const innerMaxX = leafRects.length ? Math.max(...leafRects.map((r) => r.x + r.width)) : maxX - borderClearance;
        const spread = (out: number[], lo: number, hi: number, maxK: number) => {
          if (hi < lo) return;
          const mid = (lo + hi) / 2;
          out.push(mid);
          if (routeSpacing > 0) {
            for (let k = 1; k <= maxK && mid - k * routeSpacing >= lo; k += 1) out.push(mid - k * routeSpacing);
            for (let k = 1; k <= maxK && mid + k * routeSpacing <= hi; k += 1) out.push(mid + k * routeSpacing);
          }
        };
        const merged: [number, number][] = [];
        for (const [lo, hi] of leafRects.map((r) => [r.x, r.x + r.width] as const).sort((a, b) => a[0] - b[0])) {
          const prev = merged.at(-1);
          if (prev && lo <= prev[1] + 1) prev[1] = Math.max(prev[1], hi);
          else merged.push([lo, hi]);
        }
        const aisleXs: number[] = [];
        for (let i = 1; i < merged.length; i += 1) spread(aisleXs, merged[i - 1]![1] + borderClearance, merged[i]![0] - borderClearance, 6);
        const corridorYs: number[] = [];
        for (let i = 1; i < topZones.length; i += 1) {
          spread(corridorYs, topZones[i - 1]!.rect.y + topZones[i - 1]!.rect.height + borderClearance, topZones[i]!.rect.y - borderClearance, 3);
        }
        const interZone = new Set<RelationRef>();
        for (const req of requests) {
          const d = finalDocks.get(req.id);
          const zf = d && rootZoneOf(d.source.entity), zt = d && rootZoneOf(d.target.entity);
          if (zf !== undefined && zt !== undefined && zf !== zt) interZone.add(req.id);
        }
        // Keep only the painted zone header + fold toggle blocked so links cross
        // the empty right side of a stacked header instead of outer side margins.
        const compactBarriers: Rect[] = [];
        for (const [entity, band] of sortedBarrierEntries) {
          if (layerFrames.has(entity)) continue;
          if (!topZoneIds.has(entity)) { compactBarriers.push(band); continue; }
          const hdr = headers.get(entity);
          const zg = anatomyZoneGeometry(occurrenceAnatomy(representativeOf(entity)));
          const tw = hdr ? Math.max(hdr.kicker?.width ?? 0, hdr.title.width, hdr.subtitle?.width ?? 0, hdr.description?.width ?? 0) : band.width;
          compactBarriers.push({ ...band, width: Math.min(band.width - 72, Math.max(80, zg.headerInset + zg.iconSize + zg.iconTextGap + tw + 16)) });
          const tb = Math.min(56, band.height);
          compactBarriers.push({ x: band.x + band.width - tb, y: band.y, width: tb, height: tb });
        }
        if (freeCellLegendRect !== undefined) compactBarriers.push(freeCellLegendRect);
        portraitBarriers = compactBarriers;
        portraitSpec = { minX, maxX, innerMinX, innerMaxX, aisleXs, corridorYs, interZone, zones: topZoneIds };
      }
    }
    const { xmin, ymin, width: gridWidth, height: gridHeight } = unionOf(rects, new Map(), new Map());
    const gridRouting = automaticArchitecture ? { labels: wrappedLabels, bounds: { x: xmin, y: ymin, width: gridWidth, height: gridHeight } } : undefined;
    const architecture = chooseFaces && !parallelChannel && !combPlan && !layerStack
      ? architectureRoutes(rects, portraitBarriers, requests, finalDocks, routeSpacing, borderClearance, portPitch, portraitSpec, nativeComposed, nativeComposed ? 2 * routeSpacing : borderClearance, (id) => kinds.get(id) !== "leaf", gridRouting)
      : undefined;
    if (architecture) {
      // Only discard south-U container demand when architectureRoutes actually ran.
      southUDemand.clear();
      potentialSouthUDemand.clear();
      adoptDocks(architecture.docks);
      requests = buildRequests(finalDocks);
    }
    let routed = architecture ?? runRouter(requests);
    // P1-3: the corridor a stack offers its inter-layer links is a preference,
    // never a licence to draw through the frames. A relation held in an envelope
    // that found no admissible route inside it is retried as an ordinary
    // obstacle-aware route BEFORE the obstructed elbow is accepted; the elbow is
    // the last resort it has always been, not the price of the corridor. The
    // constraint it was released from stays on record (`relaxedCorridors` says
    // only that it no longer binds), and the escape diagnostic reads the final
    // route, so nothing is reported out of habit and nothing escapes silently.
    const plainById = new Map(plainEdges.map((e) => [e.occurrence as unknown as RelationRef, e]));
    const releaseCorridors = (
      baseRequests: typeof requests,
      baseOutcome: typeof routed,
      docksMap: ReadonlyMap<RelationRef, EdgeDocks>,
      priority?: ReadonlySet<RelationRef>,
      allowDrop = true,
    ) => {
      const held = corridorsOf(docksMap), sibs = new Map<RelationRef, Set<EntityRef>>();
      if (stackedArchimatePhone) return { requests: baseRequests, outcome: baseOutcome, relaxed: [] as RelationRef[], siblingFrames: sibs };
      const blocked = (out: typeof routed) => [...held.keys()].filter((id) => !relaxedCorridors.has(id) && out.obstructed.some((b) => b === id));
      let reqs = baseRequests, out = baseOutcome, ids = blocked(out);
      if (!ids.length) return { requests: reqs, outcome: out, relaxed: [] as RelationRef[], siblingFrames: sibs };
      const tried = reqs.map((r) => {
        if (!ids.includes(r.id)) return r;
        const e = plainById.get(r.id), d = docksMap.get(r.id);
        const extras = (e && d ? corridorGroupOf(d, e.source.entity, e.target.entity)?.frames : undefined)?.filter((f) => !r.passable.has(f)) ?? [];
        if (!extras.length) return r;
        sibs.set(r.id, new Set(extras));
        return { ...r, passable: new Set([...r.passable, ...extras]) };
      });
      if (sibs.size) {
        const cand = runRouter(tried, priority);
        if (cand.obstructed.length < out.obstructed.length) {
          for (const id of [...sibs.keys()]) if (cand.obstructed.some((b) => b === id)) sibs.delete(id);
          reqs = tried.map((r, i) => (sibs.has(r.id) ? r : baseRequests[i]!));
          out = reqs.every((r, i) => r === tried[i]) ? cand : runRouter(reqs, priority);
        } else sibs.clear();
      }
      ids = allowDrop ? blocked(out) : [];
      if (!ids.length) return { requests: reqs, outcome: out, relaxed: [] as RelationRef[], siblingFrames: sibs };
      const drop = new Set(ids), unheld = reqs.map((r) => { if (!drop.has(r.id)) return r; const { envelope: _, ...rest } = r; return rest; });
      const cand = runRouter(unheld, priority);
      return cand.obstructed.length < out.obstructed.length ? { requests: unheld, outcome: cand, relaxed: ids, siblingFrames: sibs } : { requests: reqs, outcome: out, relaxed: [] as RelationRef[], siblingFrames: sibs };
    };
    const addSibs = (id: RelationRef, frames: Iterable<EntityRef>) => {
      const cur = relaxedSiblingFrames.get(id) ?? new Set<EntityRef>();
      for (const f of frames) cur.add(f);
      if (cur.size) relaxedSiblingFrames.set(id, cur);
    };
    const commitRelease = (rel: readonly RelationRef[], sibs: ReadonlyMap<RelationRef, ReadonlySet<EntityRef>>) => {
      for (const id of rel) relaxedCorridors.add(id);
      for (const [id, frames] of sibs) addSibs(id, frames);
    };
    const initialRelease = releaseCorridors(requests, routed, finalDocks, undefined, false);
    if (initialRelease.siblingFrames.size > 0) {
      commitRelease([], initialRelease.siblingFrames);
      requests = initialRelease.requests;
      routed = initialRelease.outcome;
    }
    if (isArchimate && layerStack && (routed.obstructed.length > 0 || (narrowRestackActive && initialRelease.siblingFrames.size > 0)) && !architecture) {
      const blockedSet = new Set([...routed.obstructed, ...(narrowRestackActive ? initialRelease.siblingFrames.keys() : [])]);
      const endpointIds = new Set(plainEdges.flatMap((e) => [e.source.entity, e.target.entity]));
      const byGroup = new Map<(typeof layerStack.groups)[number], RelationRef[]>();
      for (const e of plainEdges) {
        const id = e.occurrence as unknown as RelationRef, d = finalDocks.get(id);
        const g = d && blockedSet.has(id) && !relaxedCorridors.has(id) ? corridorGroupOf(d, e.source.entity, e.target.entity) : undefined;
        if (g) byGroup.set(g, [...(byGroup.get(g) ?? []), id]);
      }
      let expanded = false;
      for (const [g, ids] of byGroup) {
        if (ids.length > 2 || g.frames.some((f) => endpointIds.has(f)) || !g.corridors.length) continue;
        const vert = g.corridors.every((c) => c.horizontal), horiz = g.corridors.every((c) => !c.horizontal);
        if (!vert && !horiz) continue;
        const fset = new Set(g.frames), gap = 2 * borderClearance + (ids.length - 1) * routeSpacing, pad = vert ? Math.max(gap, ARCHIMATE_GAP) : gap;
        const axis = vert ? "x" : "y", dim = vert ? "width" : "height";
        const anc = (id: EntityRef) => g.frames.some((f) => isAncestor(filteredGraph, f, id));
        let target = Math.max(...g.frames.map((f) => rects.get(f)![axis] + rects.get(f)![dim]));
        for (const [id, r] of rects) if (!fset.has(id) && anc(id)) target = Math.max(target, r[axis] + r[dim] + pad);
        if (vert && narrowRestackActive) {
          const maxTabR = Math.max(...g.frames.map((f) => { const t = tabBoxOf(f, rects.get(f)!); return t ? t.x + t.width : 0; }));
          if (maxTabR > 0) target = Math.max(target, maxTabR + gap + toggleOff);
        }
        if (!g.frames.some((f) => rects.get(f)![axis] + rects.get(f)![dim] < target - 1e-4)) continue;
        if ([...rects].some(([id, o]) => !fset.has(id) && !anc(id) && g.frames.some((f) => { const r = rects.get(f)!; return rectsIntersect({ ...r, [dim]: target - r[axis] }, o); }))) continue;
        for (const f of g.frames) {
          const r = rects.get(f)!;
          if (r[axis] + r[dim] < target - 1e-4) { rects.set(f, { ...r, [dim]: target - r[axis] }); if (vert) { tabs.delete(f); icons.delete(f); } }
        }
        if (!vert) drawingBottom = Math.max(drawingBottom, target);
        expanded = true;
        for (const id of ids) {
          const e = plainById.get(id);
          if (e) addSibs(id, g.frames.filter((f) => !isAncestor(filteredGraph, f, e.source.entity) && !isAncestor(filteredGraph, f, e.target.entity)));
        }
      }
      if (expanded) {
        layerStack = buildLayerStack();
        ({ layerTabs, sortedBarriers, auditBarriers } = computeLayerBarriers());
        requests = buildRequests(finalDocks);
        routed = runRouter(requests);
      }
    }

    // Deterministic conflict repair (DE-2 ask 2): when strict route spacing has
    // conflicts (e.g. a fixed 96 px gutter saturated on one face or an earlier
    // route claiming a choke-point track), first try promoting conflicted routes
    // in routing order, then greedily re-dock the most-conflicted ordinary edge
    // onto a less-congested unblocked face (updating all docks together so port
    // spacing stays exact). Zero overhead when pass 1 already yields 0 conflicts.
    if (!architecture && routeSpacing > 0 && drawnEdges.length > 1) {
      const quickAudit = (outcome: typeof routed) => {
        const checked: CheckedRoute[] = [];
        for (const edge of drawnEdges) {
          const id = edge.occurrence as unknown as RelationRef;
          const pts = combPlan?.memberRoutes.get(id) ?? outcome.routes.get(id);
          if (pts === undefined) continue;
          const occ = projected.relationOccurrences[edge.occurrence]!;
          const sRole = occ.endpoints.find((ep) => ep.role === "source")!;
          const tRole = occ.endpoints.find((ep) => ep.role === "target")!;
          const style = relationPresentationFor(presentation.relations, occ.id, occ.relation);
          const rawArrow = resolveArrowhead(occ.arrowhead ?? style?.arrowhead)?.canonicalKind ?? "arrow";
          const arrowhead = combPlan?.suppressedArrowheads.has(String(edge.occurrence)) ? "none" : rawArrow;
          const combGroupId = combPlan?.memberCombId.get(String(edge.occurrence));
          const passable = new Set<string>([
            ...lanes,
            ...projectedAncestorsOf(sRole.occurrence),
            ...projectedAncestorsOf(tRole.occurrence),
            ...(relaxedSiblingFrames.get(id) ?? []),
          ]);
          checked.push({
            id: String(edge.occurrence),
            source: String(edge.source.entity),
            target: String(edge.target.entity),
            points: pts,
            ...(edge.source.port === undefined ? {} : { sourcePort: String(edge.source.port) }),
            ...(edge.target.port === undefined ? {} : { targetPort: String(edge.target.port) }),
            arrowhead,
            passable,
            ...(combGroupId === undefined ? {} : { combGroupId }),
            ...(fanGroupOf.has(String(edge.occurrence)) ? { fanGroupId: fanGroupOf.get(String(edge.occurrence))! } : {}),
            ...(fanHubEndOfRelation.has(String(edge.occurrence)) ? { fanHubEnd: fanHubEndOfRelation.get(String(edge.occurrence))! } : {}),
          });
        }
        return checkRouteSpacing({
          rects,
          routes: checked,
          routeSpacing,
          borderClearance,
          barriers: auditBarriers,
        });
      };
      const scoreOf = (outcome: typeof routed, report: ReturnType<typeof checkRouteSpacing>) =>
        outcome.obstructed.length * 10000 + outcome.escaped.length * 1000 + report.conflictCount;

      let bestReport = quickAudit(routed);
      let bestScore = scoreOf(routed, bestReport);
      let bestPriority: Set<RelationRef> | undefined;

      // Stage 1: promote conflicted / escaped / obstructed routes in routing order.
      // On large scenes (> 25 boxes) with > 5 initial conflicts, cap promotion to
      // one pass to keep cold layout latency well under budget. Every stage below
      // is gated on `bestScore > 0`: with nothing obstructed, escaped or
      // conflicting there is nothing to repair, and none of them can change
      // anything (Stage 2 only re-docks edges it ranks from those conflicts, so
      // their re-route would start from the same geometry and end unused).
      if (bestScore > 0) {
        const maxStage1Rounds = rects.size > 25 && bestReport.conflictCount > 5 && routed.obstructed.length === 0 ? 1 : 3;
        const promoted = new Set<RelationRef>();
        for (let round = 0; round < maxStage1Rounds && bestScore > 0; round += 1) {
          const beforeSize = promoted.size;
          for (const r of routed.obstructed) promoted.add(r);
          for (const r of routed.escaped) promoted.add(r);
          for (const conflict of bestReport.conflicts) {
            for (const r of conflict.routes) promoted.add(r as unknown as RelationRef);
          }
          if (promoted.size === beforeSize) break;
          const candidate = runRouter(requests, promoted);
          const candReport = quickAudit(candidate);
          const candScore = scoreOf(candidate, candReport);
          if (candScore < bestScore) {
            routed = candidate;
            bestReport = candReport;
            bestScore = candScore;
            bestPriority = new Set(promoted);
          } else {
            break;
          }
        }
      }

      // Stage 2: re-dock congested / escaped ordinary edges onto an unblocked face.
      // Skip Stage 2 on large scenes (> 25 boxes) that remain structurally saturated
      // (> 5 conflicts after Stage 1) so heavy legacy scenes stay well within budget.
      if (bestScore > 0 && (bestReport.conflictCount <= 5 || rects.size <= 25)) {
        const workingOverrides = new Map(sideOverrides);
        const allSides = ["west", "east", "south", "north"] as const;
        const sideScoreToward = (fromId: EntityRef, toId: EntityRef, side: PortSide): number => {
          const a = rects.get(fromId)!;
          const b = rects.get(toId)!;
          const dx = (b.x + b.width / 2) - (a.x + a.width / 2);
          const dy = (b.y + b.height / 2) - (a.y + a.height / 2);
          if (side === "east") return -dx;
          if (side === "west") return dx;
          if (side === "south") return -dy;
          return dy;
        };
        const maxStage2Calls = rects.size > 25 ? 6 : 18;
        let stage2Calls = 0;
        for (let round = 0; round < 4 && bestScore > 0 && stage2Calls < maxStage2Calls; round += 1) {
          const counts = new Map<string, number>();
          for (const r of routed.obstructed) counts.set(String(r), (counts.get(String(r)) ?? 0) + 10);
          for (const r of routed.escaped) counts.set(String(r), (counts.get(String(r)) ?? 0) + 5);
          for (const conflict of bestReport.conflicts) {
            for (const r of conflict.routes) counts.set(r, (counts.get(r) ?? 0) + 1);
          }
          const rankedEdges = [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || byString(a[0], b[0]))
            .map(([id]) => plainEdges.find((e) => String(e.occurrence) === id))
            .filter((e): e is DrawnEdge => {
              if (e === undefined) return false;
              if (e.source.entity === e.target.entity) return false;
              if (e.source.port !== undefined || e.target.port !== undefined) return false;
              if (isAncestor(filteredGraph, e.source.entity, e.target.entity) || isAncestor(filteredGraph, e.target.entity, e.source.entity)) return false;
              return true;
            });

          let improved = false;
          for (const edge of rankedEdges.slice(0, 2)) {
            if (stage2Calls >= maxStage2Calls) break;
            const id = edge.occurrence as unknown as RelationRef;
            const within = withinOf.get(id);
            const currentDock = finalDocks.get(id)!;
            const validSourceSides = allSides
              .filter((s) => (s !== "north" || !isNorthBlockedByTitle(edge.source.entity)) && sideStaysInWithin(edge.source.entity, s, within))
              .sort((a, b) => sideScoreToward(edge.source.entity, edge.target.entity, a) - sideScoreToward(edge.source.entity, edge.target.entity, b));
            const validTargetSides = allSides
              .filter((s) => (s !== "north" || !isNorthBlockedByTitle(edge.target.entity)) && sideStaysInWithin(edge.target.entity, s, within))
              .sort((a, b) => sideScoreToward(edge.target.entity, edge.source.entity, a) - sideScoreToward(edge.target.entity, edge.source.entity, b));
            const sourceNorthBlocked = currentDock.source.side === "north" && isNorthBlockedByTitle(edge.source.entity);
            const targetNorthBlocked = currentDock.target.side === "north" && isNorthBlockedByTitle(edge.target.entity);
            const faceCandidates: (readonly [PortSide, PortSide])[] = [];
            // For a route bypassing an intervening card via a sibling stack's expanded side lane,
            // prefer matching side-to-side faces (e.g. east->east) before mixed faces that bend
            // across adjacent straight links.
            if (isArchimate && relaxedSiblingFrames.has(id)) {
              for (const side of ["east", "south", "west", "north"] as const) {
                if (side !== currentDock.source.side && side !== currentDock.target.side && validSourceSides.includes(side) && validTargetSides.includes(side)) {
                  faceCandidates.push([side, side]);
                }
              }
            }
            const pushS = () => { for (const s of validSourceSides) if (s !== currentDock.source.side) faceCandidates.push([s, currentDock.target.side]); };
            const pushT = () => { for (const t of validTargetSides) if (t !== currentDock.target.side) faceCandidates.push([currentDock.source.side, t]); };
            if (targetNorthBlocked && !sourceNorthBlocked) { pushT(); pushS(); } else { pushS(); pushT(); }

            let bestCandOverrides: Map<RelationRef, { readonly source: PortSide; readonly target: PortSide; readonly turn: boolean }> | undefined;
            let bestCandDocks: ReadonlyMap<RelationRef, EdgeDocks> | undefined;
            let bestCandRequests: typeof requests | undefined;
            let bestCandOutcome: typeof routed | undefined;
            let bestCandReport: typeof bestReport | undefined;
            let bestCandRelaxed: readonly RelationRef[] = [];
            let bestCandSiblingFrames: ReadonlyMap<RelationRef, ReadonlySet<EntityRef>> = new Map();
            let bestCandScore = bestScore;

            for (const [s, t] of faceCandidates) {
              if (stage2Calls >= maxStage2Calls) break;
              stage2Calls += 1;
              const candOverrides = new Map(workingOverrides);
              candOverrides.set(id, { source: s, target: t, turn: false });
              const candDocked = dockEdges({
                ...(hasFlows ? { flowBadgeSize: flowTokens.flowBadgeSize } : {}),
                graph: routingGraph,
                rects,
                direction: "top-to-bottom",
                metrics,
                labelSizes: new Map(),
                fixed: true,
                cornerInset: dockCornerInset,
                sideOverrides: candOverrides,
                ...(combPlan !== undefined && combPlan.reservedSlots.size > 0 ? { reservedSlots: combPlan.reservedSlots } : {}),
              });
              if (candDocked.fixedOverflows.length > docked.fixedOverflows.length) continue;
              // P1-4: the docks stored for the candidate are the FANNED ones — the
              // same map `buildRequests` reads and the painter docks against — so a
              // kept candidate can never route against a copy that disagrees.
              const candDocks = withFanHubDocks(candDocked.docks);
              alignNorthDocks(candDocks);
              const initialCandRequests = buildRequests(candDocks);
              const initialCandOutcome = runRouter(initialCandRequests, bestPriority);
              // Re-evaluate corridor release for the new docks too (keeping envelope intact first).
              const candRelease = releaseCorridors(initialCandRequests, initialCandOutcome, candDocks, bestPriority, false);
              const candRequests = candRelease.requests;
              const candOutcome = candRelease.outcome;
              const candReport = quickAudit(candOutcome);
              const candScore = scoreOf(candOutcome, candReport);
              if (candScore < bestCandScore) {
                bestCandScore = candScore;
                bestCandOverrides = candOverrides;
                bestCandDocks = candDocks;
                bestCandRequests = candRequests;
                bestCandOutcome = candOutcome;
                bestCandReport = candReport;
                bestCandRelaxed = candRelease.relaxed;
                bestCandSiblingFrames = candRelease.siblingFrames;
                break;
              }
            }
            if (bestCandOutcome !== undefined && bestCandDocks !== undefined && bestCandRequests !== undefined && bestCandReport !== undefined && bestCandOverrides !== undefined) {
              commitRelease(bestCandRelaxed, bestCandSiblingFrames);
              const replace = <K, V>(dst: Map<K, V>, src: ReadonlyMap<K, V>) => { dst.clear(); for (const [k, v] of src) dst.set(k, v); };
              replace(workingOverrides, bestCandOverrides); replace(sideOverrides, bestCandOverrides); replace(finalDocks, bestCandDocks);
              if (combPlan !== undefined) {
                for (const [k, v] of combPlan.memberDocks) finalDocks.set(k, v);
              }
              requests = bestCandRequests;
              routed = bestCandOutcome;
              bestReport = bestCandReport;
              bestScore = bestCandScore;
              improved = true;
              break;
            }
          }
          if (!improved) break;
        }
      }
      // Stage 3: if pair conflicts still remain on a modest scene after Stage 1+2,
      // try promoting only the later-routed route of each remaining conflict (on
      // the current docks) so constrained routes claim tracks before their blockers.
      if (bestScore > 0 && rects.size <= 25) {
        const orderRank = new Map<string, number>();
        [...requests]
          .sort((a, b) => {
            const aIn = a.within !== undefined ? 0 : 1;
            const bIn = b.within !== undefined ? 0 : 1;
            if (aIn !== bIn) return aIn - bIn;
            const aDist = manhattanDistance(a.start, a.end);
            const bDist = manhattanDistance(b.start, b.end);
            if (Math.abs(aDist - bDist) > 1e-4) return aDist - bDist;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
          })
          .forEach((req, idx) => orderRank.set(String(req.id), idx));
        const victims = new Set<RelationRef>();
        for (const r of routed.obstructed) victims.add(r);
        for (const r of routed.escaped) victims.add(r);
        for (const conflict of bestReport.conflicts) {
          const sorted = [...conflict.routes].sort((a, b) => (orderRank.get(b) ?? 0) - (orderRank.get(a) ?? 0));
          if (sorted.length > 0) victims.add(sorted[0] as unknown as RelationRef);
        }
        if (victims.size > 0) {
          const candidate = runRouter(requests, victims);
          const candReport = quickAudit(candidate);
          const candScore = scoreOf(candidate, candReport);
          if (candScore < bestScore) {
            routed = candidate;
            bestReport = candReport;
            bestScore = candScore;
          }
        }
      }
    }
    // Tier 3 (last resort): only after Tier 1 (sibling frames), Tier 2 (bypass lane inside the
    // stack envelope), and Stage 1-3 re-docking/re-ordering have all failed, allow any still-
    // obstructed held relation to leave its envelope rather than draw an obstructed elbow.
    if (!architecture && routed.obstructed.length > 0) {
      const fb = releaseCorridors(requests, routed, finalDocks, undefined, true);
      if (fb.relaxed.length > 0 || fb.siblingFrames.size > 0) {
        commitRelease(fb.relaxed, fb.siblingFrames);
        requests = fb.requests;
        routed = fb.outcome;
      }
    }
    // AC-25: an 8 px dock exit can be blocked where a 2 px exit still threads
    // through — the retry is local (only the obstructed requests, same rects,
    // barriers and outer lanes, smaller inflation) and still avoids every raw
    // card and title-band interior (2 px grown boxes contain the raw boxes).
    // A retry that finds a clean A* route replaces the obstructed elbow.
    const retryRoutes = new Map(routed.routes);
    if (combPlan !== undefined) {
      for (const [id, pts] of combPlan.memberRoutes) retryRoutes.set(id, pts);
    }
    const retryObstructed = new Set(routed.obstructed);
    /**
     * P1-4: commit a re-dock ATOMICALLY. The docks, the request rebuilt from them (start, end,
     * exits, and the corridor those docks imply), the route and the obstructed mark all move
     * together, so no later stage can rebuild a route from the endpoints this one replaced, and a
     * constraint cannot be restored for a route that no longer honours it.
     */
    const commitRedock = (id: RelationRef, docks: EdgeDocks, route: readonly Vec2[]): void => {
      finalDocks.set(id, docks);
      const edge = plainEdges.find((candidate) => String(candidate.occurrence) === String(id));
      if (edge !== undefined) {
        const rebuilt = requestOf(edge, finalDocks);
        requests = requests.map((request) => (request.id === id ? rebuilt : request));
      }
      retryRoutes.set(id, route);
      retryObstructed.delete(id);
    };
    const otherRoutesOf = (id: RelationRef): (readonly Vec2[])[] => [
      ...requests
        .filter((candidate) => candidate.id !== id && !retryObstructed.has(candidate.id))
        .map((candidate) => retryRoutes.get(candidate.id)!)
        .filter((route): route is readonly Vec2[] => route !== undefined),
      ...(combPlan?.reservedPolylines ?? []),
    ];
    // The router spaces ink at the route pitch. Parallel U routes can need
    // more room for their centred labels, especially for wrapped text. Move
    // the middle runs outward as a group, keeping the existing dock order.
    const widenedTracks = new Set<RelationRef>();
    if (r7Routing && (!arch || parallelChannel) && !narrowRestackActive) {
      const banks = new Map<string, { request: typeof requests[number]; lane: number; half: number }[]>();
      for (const request of requests) {
        const route = retryRoutes.get(request.id);
        const size = labelSizes.get(request.id);
        if (size === undefined || route?.length !== 4 || request.within !== undefined
          || retryObstructed.has(request.id) || flowPlan.ranks.has(request.id)) continue;
        const { x, y } = request.startExit;
        if (x !== request.endExit.x || y !== request.endExit.y) continue;
        const bankKey = `${request.pairKey}|${x}|${y}`;
        const bank = banks.get(bankKey) ?? [];
        const lane = route[1]!.x * x + route[1]!.y * y;
        bank.push({ request, lane, half: (x === 0 ? size.height : size.width) / 2 });
        banks.set(bankKey, bank);
      }
      for (const bank of banks.values()) {
        if (bank.length < 2) continue;
        const ids = new Set(bank.map(({ request }) => request.id));
        const fixed = requests.filter(other => !retryObstructed.has(other.id) && !ids.has(other.id));
        const pairKey = bank[0]!.request.pairKey;
        const samePair = fixed.filter(other => other.pairKey === pairKey).map(other => retryRoutes.get(other.id)!);
        const fixedRoutes = [...fixed.map(other => retryRoutes.get(other.id)!), ...(combPlan?.reservedPolylines ?? [])];
        const staged = new Map<RelationRef, readonly Vec2[]>();
        let minLane = -Infinity;
        let previousLane = -Infinity;
        let widened = false;
        bank.sort((a, b) => a.lane - b.lane || byString(a.request.id, b.request.id));
        for (const { request, lane, half } of bank) {
          const { x, y } = request.startExit;
          const dock = Math.max(request.start.x * x + request.start.y * y, request.end.x * x + request.end.y * y);
          const next = Math.max(lane, dock + half + metrics.labelMargin, minLane + half, previousLane + routeSpacing);
          minLane = next + half + 2 * metrics.labelMargin;
          previousLane = next;
          if (next === lane) {
            staged.set(request.id, retryRoutes.get(request.id)!);
            continue;
          }
          const candidate = labelDetour({ request, shapes: shapesOf(request.id), passableZones: passableZonesOf(request.id),
            earlier: [...staged.values(), ...samePair],
            allFixed: [...staged.values(), ...fixedRoutes],
            xs: x === 0 ? [] : [next * x], ys: y === 0 ? [] : [next * y],
            step: borderClearance, borderClearance, routeSpacing,
            accepts: points => points.length === 4,
          });
          if (candidate === undefined) break;
          widened = true;
          staged.set(request.id, candidate);
        }
        if (widened && staged.size === bank.length) {
          for (const [id, route] of staged) {
            retryRoutes.set(id, route);
            widenedTracks.add(id);
          }
        }
      }
    }
    // Parallel unlabelled bridges use a centred comb. Docks and the middle
    // legs share the same pitch. Preserve every constraint of the router.
    const parallel = new Map<string, typeof requests>();
    for (const request of requests) {
      if (architecture || edgeLayouts.has(request.id)) continue;
      const pair = parallel.get(request.pairKey) ?? [];
      pair.push(request);
      parallel.set(request.pairKey, pair);
    }
    for (const pair of parallel.values()) {
      if (pair.length < 2) continue;
      pair.sort((a, b) => byString(a.id, b.id));
      const first = pair[0]!;
      const horizontal = Math.abs(first.start.x - first.end.x) >= Math.abs(first.start.y - first.end.y);
      const center = horizontal ? (first.start.x + first.end.x) / 2 : (first.start.y + first.end.y) / 2;
      const combPitch = Math.max(
        routeSpacing,
        (horizontal ? metrics.trackSpacing : metrics.trackSpacingBlock) ?? (horizontal ? 14 : 7),
      );
      pair.forEach((request, index) => {
        const lane = center + (index - (pair.length - 1) / 2) * combPitch;
        const points = horizontal
          ? [request.start, { x: lane, y: request.start.y }, { x: lane, y: request.end.y }, request.end]
          : [request.start, { x: request.start.x, y: lane }, { x: request.end.x, y: lane }, request.end];
        const firstLeg = points.find(point => point.x !== request.start.x || point.y !== request.start.y);
        const lastLeg = [...points].reverse().find(point => point.x !== request.end.x || point.y !== request.end.y);
        if (firstLeg === undefined || lastLeg === undefined
          || (firstLeg.x - request.start.x) * request.startExit.x + (firstLeg.y - request.start.y) * request.startExit.y <= 0
          || (lastLeg.x - request.end.x) * request.endExit.x + (lastLeg.y - request.end.y) * request.endExit.y <= 0) return;
        const firstLen = segmentDistance(firstLeg, request.start);
        const lastLen = segmentDistance(lastLeg, request.end);
        if (routeSpacing > 0 && (firstLen < borderClearance - 1e-4 || lastLen < borderClearance - 1e-4)) return;
        const within = request.within;
        if (within !== undefined && points.some(point => point.x < within.x || point.y < within.y
          || point.x > within.x + within.width || point.y > within.y + within.height)) return;
        if (requests.some(other => other.id !== request.id && other.pairKey === request.pairKey
          && routesConflict(points, retryRoutes.get(other.id)!))) return;
        if (points.slice(1).some((point, i) => {
          const prev = points[i]!;
          if (shapesOf(request.id).some(shape => {
            if (rectsIntersect(shape, segmentBounds(point, prev))) return true;
            if (!(routeSpacing > 0)) return false;
            if (i === 0 && (Math.abs(prev.x - shape.x) < 1e-4 || Math.abs(prev.x - (shape.x + shape.width)) < 1e-4 || Math.abs(prev.y - shape.y) < 1e-4 || Math.abs(prev.y - (shape.y + shape.height)) < 1e-4)) return false;
            if (i === points.length - 2 && (Math.abs(point.x - shape.x) < 1e-4 || Math.abs(point.x - (shape.x + shape.width)) < 1e-4 || Math.abs(point.y - shape.y) < 1e-4 || Math.abs(point.y - (shape.y + shape.height)) < 1e-4)) return false;
            return segmentToRectDistance(prev, point, shape) < borderClearance - 1e-4;
          })) return true;
          if (routeSpacing > 0 && passableZonesOf(request.id).some(zone => segmentToPassableBorderDistance(prev, point, zone) < borderClearance - 1e-4)) {
            return true;
          }
          return false;
        })) return;
        if (routeSpacing > 0) {
          const candidateElbows = points.slice(1, -1);
          const violatesSpacing = otherRoutesOf(request.id).some((other) => {
            for (let i = 1; i < points.length; i += 1) {
              const a1 = points[i - 1]!;
              const a2 = points[i]!;
              for (let j = 1; j < other.length; j += 1) {
                const b1 = other[j - 1]!;
                const b2 = other[j]!;
                if (Math.abs(a1.y - a2.y) < 1e-4 && Math.abs(b1.y - b2.y) < 1e-4 && Math.abs(a1.y - b1.y) < routeSpacing - 1e-4) {
                  if (intervalOverlap(Math.min(a1.x, a2.x), Math.max(a1.x, a2.x), Math.min(b1.x, b2.x), Math.max(b1.x, b2.x)) > 1e-4) return true;
                }
                if (Math.abs(a1.x - a2.x) < 1e-4 && Math.abs(b1.x - b2.x) < 1e-4 && Math.abs(a1.x - b1.x) < routeSpacing - 1e-4) {
                  if (intervalOverlap(Math.min(a1.y, a2.y), Math.max(a1.y, a2.y), Math.min(b1.y, b2.y), Math.max(b1.y, b2.y)) > 1e-4) return true;
                }
              }
            }
            for (const e1 of candidateElbows) {
              for (let k = 1; k < other.length - 1; k += 1) {
                if (segmentDistance(e1, other[k]!) < routeSpacing - 1e-4) return true;
              }
            }
            return false;
          });
          if (violatesSpacing) return;
        }
        retryRoutes.set(request.id, points);
        retryObstructed.delete(request.id);
      });
    }
    if (retryObstructed.size > 0 && !(routeSpacing > 0)) {
      const failed = new Set(retryObstructed);
      const retryRequests = requests.filter((request) => failed.has(request.id));
      const retried = routeEdges({
        rects,
        requests: retryRequests,
        avoidFallbackInteriors: true,
        clearance: 2,
        barriers: [...titleBands].sort(([left], [right]) => byString(left, right)).map(([, band]) => band),
        lanes: { xs: outerLanesX, ys: outerLanes },
      });
      for (const [id, points] of retried.routes) {
        if (!failed.has(id) || retried.obstructed.includes(id) || retried.escaped.includes(id)) continue;
        const request = requests.find((candidate) => candidate.id === id)!;
        if (requests.some((other) => other.id !== id && other.pairKey === request.pairKey
          && routesConflict(points, retryRoutes.get(other.id)!))) continue;
        // Preserve the routes that already succeeded, including their pair
        // reservations: the local retry did not search against those routes.
        retryRoutes.set(id, points);
        retryObstructed.delete(id);
      }
    }
    // BLK-3: an escape means the clamped route failed and the router fell back
    // to unclamped global routing — a containment failure, never silent.
    for (const id of [...routed.escaped].sort(byString)) {
      warnings.push({
        code: "route-obstructed",
        refs: [id],
        message: `route of ${id} leaves the content box of its shared container; no route inside it was found`,
      });
    }

    // Edge labels on the final routes, in ascending occurrence id; an
    // unplaced label keeps its route (AC-25 2 px retry routes replace the
    // obstructed elbows before labels are placed).
    // H2.7 (§4.6 step 5): comb members share ONE label on the longest free trunk segment.
    const combCarrierPlaced = new Set<string>();
    const labelBoxes = new Map<RelationRef, Rect>();
    const marks = placeFlowMarks({ plan: flowPlan, routes: retryRoutes, shapes: [...fixedShapes, ...zoneShapes.flatMap(([,rect]) => [
      { x: rect.x, y: rect.y, width: rect.width, height: metrics.labelMargin },
      { x: rect.x, y: rect.y + rect.height - metrics.labelMargin, width: rect.width, height: metrics.labelMargin },
      { x: rect.x, y: rect.y, width: metrics.labelMargin, height: rect.height },
      { x: rect.x + rect.width - metrics.labelMargin, y: rect.y, width: metrics.labelMargin, height: rect.height },
    ])], within: withinOf, ...(labelLimit === undefined ? {} : { limit: labelLimit }), measure, options, margin: metrics.labelMargin });
    warnings.push(...marks.warnings);
    const taken: Rect[] = [...marks.taken, ...(freeCellLegendRect === undefined ? [] : [freeCellLegendRect])];
    const entries = [...edgeLayouts.entries()]
      .filter(([id]) => !(combPlan?.suppressedLabels.has(String(id)) === true))
      .sort(([left], [right]) => byString(left, right))
      .map(([id, layout]) => {
        const within = withinOf.get(id);
        return {
          id,
          route: retryRoutes.get(id)!,
          size: { width: layout.width, height: layout.height },
          centered: widenedTracks.has(id),
          ...(within === undefined ? {} : { within }),
          // Widened banks have already reserved their exterior tracks. The
          // provisional frame was measured before those tracks were added.
          ...(labelLimit === undefined || widenedTracks.has(id) ? {} : { limit: labelLimit }),
        };
      });
    const unplaced: typeof entries = [];
    // Compute the envelope for the legend and fit using the same shaft
    // intervals as paint. A centred provisional box can add a whole label
    // width to the phone when a vertical run hugs the outside of a card.
    if (cardGrid && wrappedLabels.size && !parallelChannel) {
      const cornerRadius = metrics.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS;
      const cssSpec = CONNECTOR_HEAD_SPECS.default;
      const links = drawnEdges.map(edge => {
        const points = retryRoutes.get(edge.occurrence as unknown as RelationRef)!;
        const head = resolveConnectorHead({ points, cornerRadius, cssSpec, clearanceZoom: 1, worldStroke: cssSpec.strokeCss });
        return { occurrence: edge.occurrence, points, cornerRadius, strokeWidth: cssSpec.strokeCss,
          pairKey: [edge.source.entity, edge.target.entity].sort().join("|"), ...(head && { head }) };
      });
      const labels = links.flatMap(({ occurrence }) => {
        const first = wrappedLabels.get(occurrence as unknown as RelationRef)?.[0];
        return first ? [{ occurrence, lines: first.lines, box: { x: 0, y: 0, width: first.width, height: first.height } }] : [];
      });
      const { xmin: x, ymin: y, width, height } = unionOf(rects, new Map(), new Map());
      const cardRects = [...rects]
        .filter(([id]) => { const kind = kinds.get(id); return kind === "leaf" || kind === "container-collapsed"; })
        .map(([, rect]) => rect);
      for (const label of placeArchitectureLabels(labels, links, fixedShapes, gridLabelSize / DEFAULT_EDGE_LABEL_SIZE,
        narrowCards, false, pinnedArchitectureLabelMeasure, false, true, false, { x, y, width, height }, wrappedLabels, cardRects)) {
        if (!label.onRoute) continue;
        labelBoxes.set(label.occurrence as unknown as RelationRef, label.box);
        taken.push(label.box);
      }
    }
    if (combPlan !== undefined) {
      for (const comb of combPlan.groups) {
        if (comb.label === undefined) continue;
        const carrierId = comb.carrier as unknown as RelationRef;
        combCarrierPlaced.add(String(comb.carrier));
        const existingLayout = edgeLayouts.get(carrierId);
        const measuredCombLabel =
          existingLayout ??
          edgeLabelMeasure({
            text: comb.label,
            role: "edge-label",
            availableWidth: EDGE_LABEL_WIDTH,
            allocatedLines: DEFAULT_ALLOCATED_LINES["edge-label"],
            folded: false,
          });
        if (existingLayout === undefined) {
          recordSlot(comb.carrier, "edge-label", measuredCombLabel, false);
        }
        const size = { width: measuredCombLabel.width, height: measuredCombLabel.height };
        const within = withinOf.get(carrierId);
        let placedComb: ReturnType<typeof placePackedLabel>;
        for (const seg of comb.trunkSegments) {
          placedComb = placePackedLabel(
            {
              id: carrierId,
              route: seg,
              size,
              ...(within === undefined ? {} : { within }),
              ...(labelLimit === undefined ? {} : { limit: labelLimit }),
            },
            fixedShapes,
            taken,
            metrics.labelMargin,
          );
          if (placedComb !== undefined) break;
        }
        if (placedComb === undefined) {
          const fullRoute = retryRoutes.get(carrierId);
          if (fullRoute !== undefined) {
            placedComb = placePackedLabel(
              {
                id: carrierId,
                route: fullRoute,
                size,
                ...(within === undefined ? {} : { within }),
                ...(labelLimit === undefined ? {} : { limit: labelLimit }),
              },
              fixedShapes,
              taken,
              metrics.labelMargin,
            );
          }
        }
        if (placedComb !== undefined) {
          labelBoxes.set(carrierId, placedComb.box);
          taken.push(placedComb.box);
        } else {
          unplaced.push({
            id: carrierId,
            route: retryRoutes.get(carrierId)!,
            size,
            centered: false,
            ...(within === undefined ? {} : { within }),
            ...(labelLimit === undefined ? {} : { limit: labelLimit }),
          });
        }
      }
    }
    const detourStep = routeSpacing > 0 ? borderClearance : 2;
    const detourClearance = routeSpacing > 0 ? borderClearance : 0;
    for (const entry of entries) {
      if (combCarrierPlaced.has(String(entry.id))) continue;
      if (cardGrid && !parallelChannel && wrappedLabels.has(entry.id)) {
        if (!labelBoxes.has(entry.id)) unplaced.push(entry);
        continue;
      }
      const edge = drawnEdges.find((candidate) => (candidate.occurrence as string) === entry.id)!;
      let choice = placePackedLabel(entry, fixedShapes, taken, metrics.labelMargin);
      // Folding can put several labelled links between generic@1 groups. If
      // a link has no slot on its initial route, let the existing detour and
      // redock search find one while keeping the other routes reserved.
      const retryAcrossGroups = choice === undefined && document.profileRefs.length === 1 && document.profileRefs[0] === "generic@1"
        && collapsedOccurrences.size > 0 && entry.within === undefined;
      if ((arch && !parallelChannel && !retryAcrossGroups) || flowPlan.ranks.has(entry.id)) {
        if (choice === undefined) unplaced.push(entry);
        else { labelBoxes.set(entry.id, choice.box); taken.push(choice.box); }
        continue;
      }
      // Narrow restack (defect A F1): keep the bounded placement above — an
      // exterior above/below detour would spend width outside the stacked
      // column and widen the narrow viewBox past 430 px. Wide keeps it.
      if (plan?.external.has(entry.id) && sharedContainerOf(edge.source.entity, edge.target.entity) === undefined && !narrowRestackActive) {
        const request = requests.find(candidate => candidate.id === entry.id)!;
        const { limit: _limit, ...unbounded } = entry;
        const route = labelDetour({ request, shapes: shapesOf(entry.id),
          earlier: requests.filter(other => other.id !== request.id && other.pairKey === request.pairKey && !retryObstructed.has(other.id)).map(other => retryRoutes.get(other.id)!),
          allFixed: otherRoutesOf(entry.id),
          passableZones: passableZonesOf(entry.id),
          step: detourStep,
          routeSpacing,
          borderClearance: detourClearance,
          xs: [...new Set([request.start.x, request.end.x, ...outerLanesX])].sort((a, b) => a - b),
          ys: [...new Set([request.start.y, request.end.y, ...outerLanes])].sort((a, b) => a - b),
          accepts: points => {
            const label = placePackedLabel({ ...unbounded, route: points }, fixedShapes, taken, metrics.labelMargin);
            return label !== undefined && (label.box.y >= drawingBottom || label.box.y + label.box.height <= drawingTop);
          },
        });
        if (route !== undefined) {
          retryRoutes.set(entry.id, route);
          retryObstructed.delete(entry.id);
          choice = placePackedLabel({ ...unbounded, route }, fixedShapes, taken, metrics.labelMargin);
        }
      }
      const probeMargin = probeMarginOf(entry.size.height);
      // Prefer the existing bridge in a capped, label-bearing gutter to an
      // exterior detour. Pass 2 will supply its measured transverse margin.
      if (plan === undefined && choice === undefined && !retryObstructed.has(entry.id) && probeMargin >= 0
        && placementParentOf(edge.source.entity) === placementParentOf(edge.target.entity)
        && placePackedLabel(entry, fixedShapes, taken, metrics.labelMargin, probeMargin) !== undefined) {
        unplaced.push(entry);
        continue;
      }
      if (choice === undefined || retryObstructed.has(entry.id)) {
        choice = undefined;
        const request = requests.find((candidate) => candidate.id === entry.id)!;
        const samePair = requests.filter((candidate) => candidate.id !== entry.id && candidate.pairKey === request.pairKey && !retryObstructed.has(candidate.id))
          .map((candidate) => retryRoutes.get(candidate.id)!);
        const allFixed = otherRoutesOf(entry.id);
        const shapes = shapesOf(entry.id);
        const margin = probeMargin;
        const xs = new Set<number>([request.start.x, request.end.x]);
        const ys = new Set<number>(outerLanes);
        for (const rect of shapes) {
          xs.add(rect.x - edgeClearance);
          xs.add(rect.x + rect.width + edgeClearance);
          for (const pad of [metrics.labelMargin, Math.max(0, margin)]) {
            const dy = Math.max(edgeClearance, entry.size.height / 2 + pad);
            ys.add(rect.y - dy);
            ys.add(rect.y + rect.height + dy);
          }
        }
        for (const end of [request.start, request.end]) {
          xs.add(end.x - entry.size.width - 2 * metrics.labelMargin);
          xs.add(end.x + entry.size.width + 2 * metrics.labelMargin);
        }
        // Narrow restack (defect A F1): keep the label-detour grid inside the
        // stacked column plus clearance so span-2 links cannot escape to
        // x≈560 to place their labels. Wide keeps the label-width lanes.
        if (narrowRestackActive && rects.size > 0) {
          const allowedMin = Math.min(...[...rects.values()].map((rect) => rect.x)) - edgeClearance;
          const allowedMax = Math.max(...[...rects.values()].map((rect) => rect.x + rect.width)) + edgeClearance;
          for (const x of [...xs]) {
            if (x < allowedMin - 1e-4 || x > allowedMax + 1e-4) xs.delete(x);
          }
        }
        const sortedXs = [...xs].sort((a, b) => a - b);
        const sortedYs = [...ys].sort((a, b) => a - b);
        const edgePassableZones = passableZonesOf(entry.id);
        let detour = labelDetour({ request, shapes, earlier: samePair, allFixed, passableZones: edgePassableZones, step: detourStep, routeSpacing, borderClearance: detourClearance,
          xs: sortedXs, ys: sortedYs,
          accepts: (points) => {
            return placePackedLabel({ ...entry, route: points }, fixedShapes, taken, metrics.labelMargin) !== undefined;
          },
        });
        let sortedWideXs: number[] | undefined;
        let sortedWideYs: number[] | undefined;
        const ensureWideGrid = (): { readonly xs: readonly number[]; readonly ys: readonly number[] } => {
          if (sortedWideXs !== undefined && sortedWideYs !== undefined) {
            return { xs: sortedWideXs, ys: sortedWideYs };
          }
          const wideXs = new Set<number>([...xs, ...outerLanesX]);
          const wideYs = new Set<number>(ys);
          const xSeeds = composition !== undefined
            ? [request.start.x, request.end.x, ...outerLanesX, ...sortedXs]
            : [request.start.x, request.end.x, ...outerLanesX];
          for (const x of xSeeds) {
            wideXs.add(x - routeSpacing);
            wideXs.add(x + routeSpacing);
          }
          if (composition !== undefined) {
            for (let idx = 0; idx + 1 < sortedXs.length; idx += 1) {
              wideXs.add((sortedXs[idx]! + sortedXs[idx + 1]!) / 2);
            }
          }
          for (const y of [request.start.y, request.end.y, ...outerLanes]) {
            wideYs.add(y - routeSpacing);
            wideYs.add(y + routeSpacing);
          }
          if (composition !== undefined) {
            for (const rect of shapes) {
              wideYs.add(rect.y - edgeClearance);
              wideYs.add(rect.y + rect.height + edgeClearance);
            }
            const seedYs = [...wideYs].sort((a, b) => a - b);
            for (let idx = 0; idx + 1 < seedYs.length; idx += 1) {
              wideYs.add((seedYs[idx]! + seedYs[idx + 1]!) / 2);
            }
            const takenDy = Math.max(edgeClearance, entry.size.height / 2 + metrics.labelMargin);
            for (const box of taken) {
              wideYs.add(box.y - takenDy);
              wideYs.add(box.y + box.height + takenDy);
            }
          }
          // Narrow restack: keep the wide fallback grid inside the column too.
          if (narrowRestackActive && rects.size > 0) {
            const allowedMin = Math.min(...[...rects.values()].map((rect) => rect.x)) - edgeClearance;
            const allowedMax = Math.max(...[...rects.values()].map((rect) => rect.x + rect.width)) + edgeClearance;
            for (const x of [...wideXs]) {
              if (x < allowedMin - 1e-4 || x > allowedMax + 1e-4) wideXs.delete(x);
            }
          }
          sortedWideXs = [...wideXs].sort((a, b) => a - b);
          sortedWideYs = [...wideYs].sort((a, b) => a - b);
          return { xs: sortedWideXs, ys: sortedWideYs };
        };
        if (detour === undefined && routeSpacing > 0) {
          const wide = ensureWideGrid();
          detour = labelDetour({ request, shapes, earlier: samePair, allFixed, passableZones: edgePassableZones, step: detourStep, routeSpacing, borderClearance: detourClearance,
            xs: wide.xs, ys: wide.ys,
            accepts: (points) => {
              return placePackedLabel({ ...entry, route: points }, fixedShapes, taken, metrics.labelMargin) !== undefined;
            },
          });
        }
        if (detour !== undefined) {
          retryRoutes.set(entry.id, detour);
          retryObstructed.delete(entry.id);
          choice = placePackedLabel({ ...entry, route: detour }, fixedShapes, taken, metrics.labelMargin);
        } else if (margin >= 0) {
          const probeRoute = labelDetour({ request, shapes, earlier: samePair, allFixed, passableZones: edgePassableZones, step: detourStep, routeSpacing, borderClearance: detourClearance,
            xs: sortedXs, ys: sortedYs,
            accepts: (points) => placePackedLabel({ ...entry, route: points }, fixedShapes, taken, metrics.labelMargin, margin) !== undefined,
          });
          if (probeRoute !== undefined) retryRoutes.set(entry.id, probeRoute);
        }
        // A saturated dock exit cannot be repaired by moving the remote
        // segment. Try an ordinary pair's other faces, keeping every other
        // edge's docks and route fixed. The full-route checks still bind.
        // P1-4: never for a member of a shared archimate fan — its hub dock is
        // the head every member draws against, and moving it here would leave
        // `finalDocks` holding two different docks for one shared head.
        const sharesPort = drawnEdges.some((other) => other !== edge && [other.source.port, other.target.port]
          .some((port) => port !== undefined && (port === edge.source.port || port === edge.target.port)));
        if (choice === undefined && edge.source.entity !== edge.target.entity && !sharesPort
          && !fanGroupOf.has(String(edge.occurrence))
          && !isAncestor(filteredGraph, edge.source.entity, edge.target.entity)
          && !isAncestor(filteredGraph, edge.target.entity, edge.source.entity)) {
          const sides = ["north", "south", "east", "west"] as const;
          const facePairs = [
            ...sides.map((side) => [side, side] as const),
            ...sides.flatMap((source) => sides.filter((target) => target !== source).map((target) => [source, target] as const)),
          ];
          const docksClear = (candidate: EdgeDocks): boolean => {
            if (!(routeSpacing > 0)) return true;
            for (const [otherId, otherDocks] of finalDocks) {
              if (otherId === entry.id) continue;
              for (const cDock of [candidate.source, candidate.target]) {
                for (const oDock of [otherDocks.source, otherDocks.target]) {
                  if (cDock.entity === oDock.entity && cDock.port !== undefined && cDock.port === oDock.port) continue;
                  if (cDock.entity === oDock.entity && segmentDistance(cDock.point, oDock.point) < routeSpacing - 1e-4) {
                    return false;
                  }
                }
              }
              if (segmentDistance(candidate.target.point, otherDocks.target.point) < routeSpacing - 1e-4) {
                return false;
              }
            }
            return true;
          };
          const dockCandidatesFor = (dock: Dock, role: "source" | "target"): readonly Dock[] => {
            const rect = rects.get(dock.entity);
            if (rect === undefined || dock.port !== undefined || !(routeSpacing > 0)) return [dock];
            const vertical = dock.side === "east" || dock.side === "west";
            const startCoord = (vertical ? rect.y : rect.x) + dockCornerInset;
            const endCoord = (vertical ? rect.y + rect.height : rect.x + rect.width) - dockCornerInset;
            const spacing = Math.max(routeSpacing, metrics.slotSpacing);
            const occupied: number[] = [];
            for (const [otherId, otherDocks] of finalDocks) {
              if (otherId === entry.id) continue;
              for (const oDock of [otherDocks.source, otherDocks.target]) {
                if (oDock.entity === dock.entity && oDock.side === dock.side) {
                  occupied.push(vertical ? oDock.point.y : oDock.point.x);
                }
              }
              if (role === "target" && otherDocks.target.entity === dock.entity && otherDocks.target.side === dock.side) {
                occupied.push(vertical ? otherDocks.target.point.y : otherDocks.target.point.x);
              }
            }
            const base = vertical ? dock.point.y : dock.point.x;
            const isClearCoord = (c: number): boolean =>
              c >= startCoord - 1e-4 && c <= endCoord + 1e-4 && occupied.every((u) => Math.abs(u - c) >= routeSpacing - 1e-4);
            if (isClearCoord(base)) return [dock];
            const rawCoords: number[] = [];
            for (const occ of occupied) {
              for (let step = 1; step <= 4; step += 1) {
                rawCoords.push(occ - step * spacing, occ + step * spacing);
              }
            }
            for (let step = 1; step <= 16; step += 1) {
              rawCoords.push(base - step * spacing, base + step * spacing);
            }
            const unique: number[] = [];
            for (const c of rawCoords.filter(isClearCoord).sort((a, b) => Math.abs(a - base) - Math.abs(b - base) || a - b)) {
              if (unique.every((prev) => Math.abs(prev - c) > 0.5)) unique.push(c);
              if (unique.length >= 4) break;
            }
            if (unique.length === 0) return [dock];
            return unique.map((c) => {
              const point = vertical ? { x: dock.point.x, y: c } : { x: c, y: dock.point.y };
              const anchor = vertical ? (c - rect.y) / rect.height : (c - rect.x) / rect.width;
              return { ...dock, point, anchor };
            });
          };
          for (const [source, target] of facePairs) {
            const overrides = new Map(sideOverrides);
            overrides.set(entry.id, { source, target, turn: source === target });
            const basePair = dockEdges({ graph: filteredGraph, rects, direction: "top-to-bottom", metrics,
              labelSizes: new Map(), fixed: true, cornerInset: dockCornerInset, sideOverrides: overrides }).docks.get(entry.id)!;
            const candidatePairs: EdgeDocks[] = docksClear(basePair)
              ? [basePair]
              : (composition !== undefined || retryAcrossGroups) && routeSpacing > 0
                ? dockCandidatesFor(basePair.source, "source").flatMap((sDock) =>
                    dockCandidatesFor(basePair.target, "target").map((tDock) => ({ source: sDock, target: tDock })),
                  )
                : [];
            let acceptedPair: EdgeDocks | undefined;
            let acceptedRoute: readonly Vec2[] | undefined;
            for (const pair of candidatePairs) {
              if (!docksClear(pair)) continue;
              const alternative = { ...request, start: pair.source.point, startExit: pair.source.exit,
                end: pair.target.point, endExit: pair.target.exit };
              let route = labelDetour({ request: alternative, shapes, earlier: samePair, allFixed, passableZones: edgePassableZones, step: detourStep, routeSpacing, borderClearance: detourClearance,
                xs: sortedXs, ys: sortedYs,
                accepts: (points) => placePackedLabel({ ...entry, route: points }, fixedShapes, taken, metrics.labelMargin) !== undefined,
              });
              if (route === undefined && composition !== undefined && routeSpacing > 0) {
                const wide = ensureWideGrid();
                route = labelDetour({ request: alternative, shapes, earlier: samePair, allFixed, passableZones: edgePassableZones, step: detourStep, routeSpacing, borderClearance: detourClearance,
                  xs: wide.xs, ys: wide.ys, allowLoop: true,
                  accepts: (points) => placePackedLabel({ ...entry, route: points }, fixedShapes, taken, metrics.labelMargin) !== undefined,
                });
              }
              if (route !== undefined) {
                acceptedPair = pair;
                acceptedRoute = route;
                break;
              }
            }
            if (acceptedRoute === undefined || acceptedPair === undefined) continue;
            commitRedock(entry.id, acceptedPair, acceptedRoute);
            choice = placePackedLabel({ ...entry, route: acceptedRoute }, fixedShapes, taken, metrics.labelMargin);
            break;
          }
        }
      }
      if (choice === undefined) {
        // Dense inter-zone channels may exceed the aspect-based allowance.
        // Comb their labels outside the drawing rather than dropping them or
        // painting through a card. The full union below includes this column.
        // Narrow restack (defect A F1) never combs outside: the label stays
        // unplaced and the narrow viewBox governs. Wide keeps the comb.
        const request = requests.find(candidate => candidate.id === entry.id)!;
        if (entry.within === undefined && !narrowRestackActive) {
          const right = Math.max(...[...rects.values()].map(rect => rect.x + rect.width));
          const pitch = Math.max(routeSpacing, ...[...labelSizes.values()].map(size => size.height + 2 * metrics.labelMargin));
          const column = right + Math.max(...[...labelSizes.values()].map(size => size.width)) / 2 + edgeClearance;
          const row = drawingBottom + edgeClearance + (entries.indexOf(entry) + 1) * pitch;
          const upperRow = drawingTop - edgeClearance - (entries.indexOf(entry) + 1) * pitch;
          const { limit: _limit, ...unbounded } = entry;
          const samePair = requests.filter(candidate => candidate.id !== entry.id && candidate.pairKey === request.pairKey && !retryObstructed.has(candidate.id))
            .map(candidate => retryRoutes.get(candidate.id)!);
          const allFixed = otherRoutesOf(entry.id);
          const comb = (earlier: readonly (readonly Vec2[])[]) => labelDetour({ request, shapes: shapesOf(entry.id), earlier, allFixed, passableZones: passableZonesOf(entry.id),
            step: detourStep, routeSpacing, borderClearance: detourClearance,
            xs: [...new Set([request.start.x, request.end.x, column, ...outerLanesX])].sort((a, b) => a - b),
            ys: [...new Set([request.start.y, request.end.y, upperRow, row, ...outerLanes])].sort((a, b) => a - b),
            accepts: points => placePackedLabel({ ...unbounded, route: points }, fixedShapes, taken, metrics.labelMargin) !== undefined,
          });
          // A saturated channel still reserves every parallel route. If no
          // exterior lane is safe, retain the explicit placement diagnostic.
          const route = comb(samePair);
          if (route !== undefined) {
            retryRoutes.set(entry.id, route);
            retryObstructed.delete(entry.id);
            choice = placePackedLabel({ ...unbounded, route }, fixedShapes, taken, metrics.labelMargin);
          }
        }
      }
      if (choice === undefined) {
        unplaced.push({ ...entry, route: retryRoutes.get(entry.id)! });
        continue;
      }
      const route = retryRoutes.get(entry.id)!;
      if (r7Routing && composition !== undefined && !narrowRestackActive && entry.within !== undefined && route.length >= 4
        && route[choice.segment]?.x === route[choice.segment + 1]?.x && entry.size.width > 2 * routeSpacing) {
        // Give a pill on a crowded vertical track another run inside its
        // container, using the same dock and spacing checks as other detours.
        const otherRoutes = otherRoutesOf(entry.id);
        const halfStroke = Math.max(metrics.linkStrokeWidth ?? 0, metrics.linkRelatedStrokeWidth ?? 0,
          metrics.linkEmphasisStrokeWidth ?? DEFAULT_LINK_EMPHASIS_STROKE_WIDTH) / 2;
        const ink = otherRoutes.flatMap(points =>
          points.slice(1).map((b, index) => pad(segmentBounds(points[index]!, b), halfStroke)));
        const centered = { ...entry, centered: true };
        const obstacles = [...fixedShapes, ...[...footerBands.values()].map(band => pad(band, borderClearance)), ...ink];
        const place = (points: readonly Vec2[]) => placePackedLabel({ ...centered, route: points }, obstacles, taken, metrics.labelMargin);
        if (place(route) === undefined) {
          const request = requests.find(candidate => candidate.id === entry.id)!;
          const horizontal = route.slice(1).filter((point, i) => point.y === route[i]!.y);
          const pitch = entry.size.height + 2 * metrics.labelMargin + routeSpacing;
          const detour = labelDetour({ request, shapes: shapesOf(entry.id), passableZones: passableZonesOf(entry.id),
            earlier: requests.filter(other => other.id !== request.id && other.pairKey === request.pairKey && !retryObstructed.has(other.id))
              .map(other => retryRoutes.get(other.id)!),
            allFixed: otherRoutes, step: detourStep, routeSpacing, borderClearance: detourClearance,
            xs: [...new Set(route.map(point => point.x))],
            ys: [...new Set(horizontal.flatMap(({ y }) => [y - 2 * pitch, y - pitch, y, y + pitch, y + 2 * pitch]))],
            accepts: points => place(points) !== undefined,
          });
          if (detour !== undefined) {
            retryRoutes.set(entry.id, detour);
            choice = place(detour)!;
          }
        }
      }
      labelBoxes.set(entry.id, choice.box);
      taken.push(choice.box);
    }
    for (const entry of unplaced) {
      warnings.push({ code: "label-unplaced", refs: [entry.id], message: `no segment holds the label of ${entry.id}` });
    }
    for (const id of [...retryObstructed].sort(byString)) {
      warnings.push({ code: "route-obstructed", refs: [id], message: `no orthogonal route around the obstacles was found for ${id}; an elbow is drawn instead` });
    }
    // P1-3: the relations whose FINAL route leaves the corridor of their own sibling stack.
    // Read back from the geometry that is actually painted, against the constraint the committed
    // docks imply — never from the flag of an earlier stage: a route a later repair brought back
    // inside its envelope is not reported, and a route that leaves it cannot hide. The corridor is
    // a preference, so the route stands; the diagram simply no longer hides the compromise.
    for (const [id, corridor] of [...corridorsOf(finalDocks)].sort(([left], [right]) => byString(left, right))) {
      const route = retryRoutes.get(id);
      if (route === undefined || !leavesBox(route, corridor)) continue;
      warnings.push({ code: "route-corridor-escape", refs: [id], message: `${id} leaves the corridor of its layer stack: no route between the frames of its own stack was admissible` });
    }

    // §3.5 edge-aware gaps (BF-6). Every gutter of every run, read back from
    // the seated boxes: an across gutter is the lane between two shelves, an
    // along gutter the lane between slot `g` and slot `g + 1` of every shelf.
    interface Gutter {
      readonly id: string;
      /** True for a lane running horizontally: its thickness is a height. */
      readonly horizontal: boolean;
      readonly strips: readonly Rect[];
      readonly gap: number;
      readonly base: number;
      readonly authoredBase: boolean;
      readonly max: number;
      readonly zone: boolean;
    }
    const gutters: Gutter[] = [...composedEmittedGutters, ...collectShelfGutters(true)];
    // Count each routed occurrence once in the physical channel, including lifted bundle traffic.
    // REQ-R7-14 (DE-2 ask 3) + H2 §4.1: zone gutters stay fixed at `zoneGutter`
    // and never widen for traffic or labels under `zoneRule` (r7 or composition).
    const channels: LayoutChannel[] = gutters.map(gutter => {
      const edges = [...retryRoutes].filter(([, route]) => gutter.strips.some(strip => route.some((point, i) => {
        const next = route[i + 1];
        if (next === undefined) return false;
        return rectsIntersect(strip, segmentBounds(point, next));
      }))).map(([id]) => String(id)).sort(byString);
      const seenCombs = new Set<string>();
      const n = edges.reduce((sum, id) => {
        const combId = combPlan?.memberCombId.get(id);
        if (combId !== undefined) {
          if (seenCombs.has(combId)) return sum;
          seenCombs.add(combId);
          return sum + 1;
        }
        return sum + (edgeBundles[id]?.members.length ?? 1);
      }, 0);
      const intersecting = [...labelBoxes.values()].filter(box => gutter.strips.some(strip => rectsIntersect(strip, box)));
      const labelled = intersecting.length > 0;
      const axis = gutter.horizontal ? 'vertical' as const : 'horizontal' as const;
      const parameters = channelMetrics(metrics, axis === 'horizontal');
      // V-S8 (REQ-R7-34 / DE3-L6a1): cap pass-2 vertical widening under zoneRule at 144
      // while preserving v1 (!zoneRule) gapMax = 240 and keeping gapMinBlock = 72.
      const effectiveMax =
        zoneRule && gutter.horizontal
          ? Math.min(gutter.max, DIAGRAM_SCENE_SPACING.gapBlockMaxR7)
          : gutter.max;
      const expected = cardGrid ? gutter.gap : (zoneRule && gutter.zone) || (architecture && !composition)
        ? gutter.base
        : (() => {
            const placedFloor = Math.max(0, ...intersecting.map(box => (gutter.horizontal ? box.height : box.width) + 2 * metrics.labelMargin).filter(needed => needed <= effectiveMax));
            return Math.min(effectiveMax, Math.max(placedFloor, channelGap(n, labelled, { ...parameters, gapMax: effectiveMax, gapMin: gutter.authoredBase ? gutter.base : Math.max(parameters.gapMin, gutter.base) })));
          })();
      return {
        id: gutter.id,
        axis,
        edges,
        strips: gutter.strips,
        n,
        labelled,
        gap: gutter.gap,
        expected,
        ...(r7Routing ? { capacity: channelCapacity(gutter.gap, routeSpacing, borderClearance) } : {}),
        ...(zoneRule ? { zone: gutter.zone } : {}),
      };
    });
    // A widened leaf gutter that disappeared is dropped; zone gutters stay fixed under zoneRule (REQ-R7-14).
    // Under a nominal composition plan (S-2 step 5), inner gutters (below "root") stay frozen to the plan.
    // The H2.6 closing aspect reserve is a scene margin, not a channel: routing
    // never widens it and never reports it as unresolved.
    const isFrozenInnerGutter = (gutterId: string): boolean =>
      (nominalPlan !== undefined && !gutterId.startsWith(`${ROOT_LEVEL_KEY}|`)) ||
      gutterId.endsWith("|along|__reserve__");
    const unused: string[] = [];
    const gutterIds = new Set(gutters.map((gutter) => gutter.id));
    for (const id of [...(plan?.widen.keys() ?? [])].sort(byString)) {
      if (isFrozenInnerGutter(id)) continue;
      if (!gutterIds.has(id)) unused.push(id);
    }

    // A label with no room is probed with the free space of a base gap above
    // and under it: where it then fits, leaf-card lanes it sits in are asked
    // to widen to its thickness plus its two margins — never past the axis cap,
    // and never on fixed zone gutters (`zoneRule && gutter.zone`).
    const requested = new Map<string, number>();
    const probed: Rect[] = [...taken];
    for (const entry of unplaced) {
      if (cardGrid) {
        // A blocked pill can use one extra gap. Charge its smallest
        // feasible shortfall to a strip the shaft actually traverses.
        const wraps = wrappedLabels.get(entry.id) ?? [];
        let best: { id: string; gap: number; extra: number } | undefined;
        for (const gutter of gutters) {
          const cap = gutter.horizontal ? MAX_CARD_GAP_Y : MAX_CARD_GAP_X;
          if (gutter.gap >= cap) continue;
          for (let i = 1; i < entry.route.length; i++) {
            const a = entry.route[i - 1]!, b = entry.route[i]!;
            if (!gutter.strips.some(strip => rectsIntersect(strip, segmentBounds(a, b)))) continue;
            const parallel = gutter.horizontal === (a.y === b.y);
            const run = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
            for (const { width, height } of wraps) {
              const depth = gutter.horizontal ? height : width;
              if (parallel && run < (gutter.horizontal ? width : height) + LABEL_RUN) continue;
              const need = Math.ceil(depth + (parallel ? 2 * metrics.labelMargin : LABEL_RUN));
              const extra = need - gutter.gap;
              if (extra > 0 && need <= cap && (!best || extra < best.extra)) best = { id: gutter.id, gap: need, extra };
            }
          }
        }
        if (best) requested.set(best.id, Math.max(requested.get(best.id) ?? 0, best.gap));
        continue;
      }
      const southNeeded = potentialSouthUDemand.get(entry.id);
      if (southNeeded !== undefined) {
        southUDemand.set(
          southNeeded.containerId,
          Math.max(southUDemand.get(southNeeded.containerId) ?? 0, southNeeded.needed),
        );
      }
      const probe = probeMarginOf(entry.size.height);
      if (probe < 0) continue;
      const choice = placePackedLabel(entry, fixedShapes, probed, metrics.labelMargin, probe);
      if (choice === undefined) continue;
      probed.push(choice.box);
      const edge = drawnEdges.find((candidate) => (candidate.occurrence as string) === entry.id)!;
      const shared = sharedContainerOf(edge.source.entity, edge.target.entity);
      const level = shared === undefined ? ROOT_LEVEL_KEY : representativeOf(shared);
      for (const gutter of gutters) {
        if (zoneRule && gutter.zone) continue;
        if (isFrozenInnerGutter(gutter.id)) continue;
        // S-1: an outgoing edge may use a level's base gutter, but cannot
        // change its geometry when a different level is folded.
        if (!gutter.id.startsWith(`${level}|`)) continue;
        if (!gutter.strips.some((strip) => rectsIntersect(strip, choice.box))) continue;
        const effectiveMax =
          zoneRule && gutter.horizontal
            ? Math.min(gutter.max, DIAGRAM_SCENE_SPACING.gapBlockMaxR7)
            : gutter.max;
        const axisCap = automaticArchitecture
          ? Math.min(effectiveMax, gutter.horizontal ? MAX_CARD_GAP_Y : MAX_CARD_GAP_X) : effectiveMax;
        const needed = (gutter.horizontal ? entry.size.height : entry.size.width) + 2 * metrics.labelMargin;
        if (needed > axisCap || needed <= gutter.gap) continue;
        requested.set(gutter.id, Math.max(requested.get(gutter.id) ?? 0, needed));
      }
    }

    for (const channel of channels) {
      if (cardGrid) continue;
      if ((architecture && !automaticArchitecture && !composition) || (zoneRule && channel.zone) || isFrozenInnerGutter(channel.id)) {
        requested.delete(channel.id);
        continue;
      }
      const target = Math.max(requested.get(channel.id) ?? 0, channel.expected);
      if (Math.abs(target - channel.gap) > 0.5) requested.set(channel.id, target);
      else requested.delete(channel.id);
    }

    // Built-in geometric check for minimum route spacing (DE-2 ask 2).
    const checkedRoutes: CheckedRoute[] = [];
    const conventionEdges: ArrowDirectionEdgeInput[] = [];
    for (const edge of drawnEdges) {
      const id = edge.occurrence as unknown as RelationRef;
      let points = retryRoutes.get(id);
      if (points === undefined) continue;
      const occurrence = projected.relationOccurrences[edge.occurrence]!;
      for (const end of occurrence.endpoints) {
        const entity = projected.entityOccurrences[end.occurrence]?.entity;
        const element = entity && archimateEntityOf(document, entity);
        if (!entity || !element || !usesArchimateNotation(element, presentation.entities[end.occurrence]?.fixedComponent) || points.length < 2) continue;
        const chevron = element.type === "value-stream" && kinds.get(entity) === "leaf" && presentation.entities[end.occurrence]?.stageShape === "chevron";
        const index = end.role === "source" ? 0 : points.length - 1;
        const adjusted: Vec2[] = [...points];
        adjusted[index] = archimateDock(element, rects.get(entity)!, points[index]!, points[index === 0 ? 1 : index - 1]!, chevron);
        retryRoutes.set(id, adjusted);
        points = adjusted;
      }
      const sourceRole = occurrence.endpoints.find((endpoint) => endpoint.role === "source")!;
      const targetRole = occurrence.endpoints.find((endpoint) => endpoint.role === "target")!;
      const style = relationPresentationFor(presentation.relations, occurrence.id, occurrence.relation);
      const arrowhead = resolveArrowhead(occurrence.arrowhead ?? style?.arrowhead)?.canonicalKind ?? "arrow";
      const passable = new Set<string>([
        ...lanes,
        ...projectedAncestorsOf(sourceRole.occurrence),
        ...projectedAncestorsOf(targetRole.occurrence),
        ...(relaxedSiblingFrames.get(id) ?? []),
      ]);
      const flowArrows = marks.arrows[edge.occurrence];
      const startPt = points[0];
      const startArrowhead =
        flowArrows !== undefined &&
        startPt !== undefined &&
        flowArrows.some((a) => segmentDistance(a.tip, startPt) <= 1e-4);
      const combGroupId = combPlan?.memberCombId.get(String(edge.occurrence));
      const effectiveAuditArrow = combPlan?.suppressedArrowheads.has(String(edge.occurrence)) ? "none" : arrowhead;
      checkedRoutes.push({
        id: String(edge.occurrence),
        source: String(edge.source.entity),
        target: String(edge.target.entity),
        points,
        ...(edge.source.port === undefined ? {} : { sourcePort: String(edge.source.port) }),
        ...(edge.target.port === undefined ? {} : { targetPort: String(edge.target.port) }),
        arrowhead: effectiveAuditArrow,
        ...(startArrowhead ? { startArrowhead: true } : {}),
        passable,
        ...(combGroupId === undefined ? {} : { combGroupId }),
        ...(fanGroupOf.has(String(edge.occurrence)) ? { fanGroupId: fanGroupOf.get(String(edge.occurrence))! } : {}),
        ...(fanHubEndOfRelation.has(String(edge.occurrence)) ? { fanHubEnd: fanHubEndOfRelation.get(String(edge.occurrence))! } : {}),
      });
      if (options.conventions?.arrowDirection === true) {
        const semanticRelation = document.relations[occurrence.relation];
        const semSource = semanticRelation?.endpoints.find((ep) => ep.role === "source")?.target;
        const semTarget = semanticRelation?.endpoints.find((ep) => ep.role === "target")?.target;
        conventionEdges.push({
          id: String(edge.occurrence),
          relationId: String(occurrence.relation),
          sourceEntity: String(edge.source.entity),
          targetEntity: String(edge.target.entity),
          sourceOccurrence: String(sourceRole.occurrence),
          targetOccurrence: String(targetRole.occurrence),
          ...(semSource === undefined ? {} : { semanticSourceEntity: String(semSource) }),
          ...(semTarget === undefined ? {} : { semanticTargetEntity: String(semTarget) }),
          arrowhead,
        });
      }
    }
    if (options.conventions !== undefined) {
      const conventionZones: ZoneTagLintEntry[] = [];
      if (options.conventions.zoneTagAcronyms === true) {
        for (const id of [...rects.keys()].sort(byString)) {
          const kind = kinds.get(id);
          if (kind !== "container-expanded" && kind !== "container-collapsed") continue;
          const occ = representativeOf(id);
          const entry = presentation.entities[occ];
          conventionZones.push({ id: String(occ), tag: entry?.text?.kicker });
        }
      }
      warnings.push(
        ...lintDiagramConventions({
          options: options.conventions,
          document,
          edges: conventionEdges,
          zones: conventionZones,
        }),
      );
    }
    // Resolve the base route before a branch, even when ids sort in reverse.
    const joins = new Map<RelationRef, Vec2[]>();
    const pending = new Map(attachments.map(a => [a.id, a]));
    while (pending.size) {
      const next = [...pending.values()].find(a => !pending.has(a.shaft)) ?? [...pending.values()][0]!;
      const { id, card, shaft, reverse, passable } = next;
      pending.delete(id);
      const route = retryRoutes.get(shaft);
      const box = rects.get(card);
      // Avoid riding a passable frame wall on the way to the shaft.
      const walls = [...passable].flatMap(key => {
        const frame = rects.get(key);
        if (!frame) return [];
        return [frame.x, frame.x + frame.width].map(x => ({ ...frame, x, width: 0 }));
      });
      const obstacles = [...sortedBarriers, ...walls, ...[...rects].flatMap(([key, rect]) => key === card || passable.has(key) ? [] : [rect])];
      const branch = box && route && attachToShaft(box, route, obstacles.map(r => ({
        x: r.x - borderClearance, y: r.y - borderClearance,
        width: r.width + 2 * borderClearance, height: r.height + 2 * borderClearance,
      })), joins.get(shaft), [...passable].flatMap(key => {
        const tab = tabs.get(key);
        return tab ? [tab] : [];
      }), borderClearance);
      if (!branch) {
        warnings.push({ code: "route-obstructed", refs: [id, shaft], message: `no clear shaft attachment for ${id}` });
        continue;
      }
      joins.set(shaft, [...(joins.get(shaft) ?? []), branch.at(-1)!]);
      const entry = presentation.entities[representativeOf(card)];
      if (usesArchimateNotation(document.entities[card], entry?.fixedComponent)) {
        branch[0] = archimateDock(document.entities[card]!, box!, branch[0]!, branch[1]!, entry?.stageShape === "chevron" && kinds.get(card) === "leaf");
      }
      const points = reverse ? branch.reverse() : branch;
      retryRoutes.set(id, points);
      checkedRoutes.push({ id, source: reverse ? shaft : card, target: reverse ? card : shaft, points, passable, arrowhead: "none" });
    }
    const routeSpacingReport = routeSpacing > 0
      ? checkRouteSpacing({
          rects,
          routes: checkedRoutes,
          routeSpacing,
          borderClearance,
          channels,
          barriers: auditBarriers,
        })
      : undefined;
    if (routeSpacingReport !== undefined) {
      for (const conflict of routeSpacingReport.conflicts) {
        warnings.push({
          severity: "info",
          code: conflict.kind === "channel-capacity-exceeded" ? "channel-capacity-exceeded" : "route-spacing-conflict",
          refs: conflict.routes,
          message: conflict.message,
          details: {
            kind: conflict.kind,
            actual: conflict.actual,
            required: conflict.required,
            ...(conflict.entity === undefined ? {} : { entity: conflict.entity }),
            ...(conflict.channelId === undefined ? {} : { channelId: conflict.channelId }),
          },
        });
      }
    }

    if (detachedLegend !== undefined) {
      const { xmin: x, ymin: y, width, height } = unionOf(rects, retryRoutes, labelBoxes);
      const { x: left, y: top } = cornerLegendRect(
        packedSizes.get(detachedLegend)!, { x, y, width, height },
        [...rects.values()], [...labelBoxes.values()], [...retryRoutes.values()],
        narrowCards ? 9 / 16 : 16 / 9,
      );
      seatBox(detachedLegend, left, top);
    }

    // Emit the view plus measurements.
    const placedView = buildMeasuredView(
      document,
      filteredGraph,
      rects,
      finalDocks,
      retryRoutes,
      options,
      foldMetadata,
      drawnEdges,
      r7Routing && sourceView !== undefined && sourceView.presentation.diagram?.contractPin === undefined
        && isPresentationContractV2Pin(presentation.contractPin),
    );
    const bounds = unionOf(rects, retryRoutes, new Map([
      ...labelBoxes,
      ...Object.entries(marks.badges).map(([id,box]) => [id as RelationRef,box] as const),
      ...Object.entries(marks.arrows).flatMap(([id,arrows]) => arrows.map((arrow,i) => [(id + String(i)) as RelationRef,arrow.box] as const)),
      ...(freeCellLegendRect === undefined ? [] : [[("__free_cell_legend__" as unknown as RelationRef), freeCellLegendRect] as const]),
    ]));
    // H2.6: the aspect reserve is painted as a scene margin on both sides, so
    // the framed width and the fit box count it on each side.
    const width = bounds.width + 2 * rootReserve;
    const zoom = bounds.empty ? 1 : Math.min(1, Math.max(
      narrowCards ? narrowScale : MIN_ZOOM,
      (options.targetWidth - (narrowCards ? 2 * FIT_PAINT_INSET : 0)) / width,
    ));
    const camera = bounds.empty ? { x: 0, y: 0 } : { x: bounds.xmin, y: bounds.ymin };
    const view: ViewDocument = {
      ...placedView,
      presentation: {
        ...placedView.presentation,
        camera: { x: clean(camera.x), y: clean(camera.y), zoom },
      },
    };
    const measurements: LayoutMeasurements = {
      headers: [...headers.values()].sort((left, right) => byString(left.occurrence, right.occurrence)),
      slots: [...slots].sort(
        (left, right) => byString(left.occurrence, right.occurrence) || byString(left.role, right.role),
      ),
      overflows: [...overflows].sort(
        (left, right) => byString(left.occurrence, right.occurrence) || byString(left.slot, right.slot),
      ),
    };
    let linkLegend: SceneLinkLegend | undefined;
    if (hints.composition !== undefined && effectiveLegendAnchor !== "none" && stateMeasuredLegend !== undefined) {
      if ((effectiveLegendAnchor === "free-cell" || effectiveLegendAnchor === "auto") && freeCellLegendRect !== undefined) {
        linkLegend = placeSceneLinkLegend(stateMeasuredLegend, "free-cell", freeCellLegendRect, freeCellLegendRect);
      } else {
        const paddedBoxes = new Map<RelationRef, Rect>();
        for (const [id, box] of labelBoxes) {
          paddedBoxes.set(id, {
            x: box.x - metrics.labelMargin,
            y: box.y - metrics.labelMargin,
            width: box.width + 2 * metrics.labelMargin,
            height: box.height + 2 * metrics.labelMargin,
          });
        }
        for (const [id, box] of Object.entries(marks.badges)) paddedBoxes.set(id as RelationRef, box);
        for (const [id, arrows] of Object.entries(marks.arrows)) {
          arrows.forEach((arrow, i) => paddedBoxes.set((id + String(i)) as RelationRef, arrow.box));
        }
        const legendUnion = unionOf(rects, retryRoutes, paddedBoxes);
        if (!legendUnion.empty) {
          const contentBounds: Rect = {
            x: legendUnion.xmin,
            y: legendUnion.ymin,
            width: legendUnion.width,
            height: legendUnion.height,
          };
          if (effectiveLegendAnchor === "auto") {
            const pocket = findLegendPocket(
              stateMeasuredLegend,
              contentBounds,
              [...rects.values(), ...paddedBoxes.values()],
              [...retryRoutes.values()],
            );
            linkLegend =
              pocket !== undefined
                ? placeSceneLinkLegend(stateMeasuredLegend, "pocket", contentBounds, pocket)
                : placeSceneLinkLegend(stateMeasuredLegend, "right", contentBounds);
          } else {
            linkLegend = placeSceneLinkLegend(
              stateMeasuredLegend,
              effectiveLegendAnchor === "free-cell" ? "right" : effectiveLegendAnchor,
              contentBounds,
            );
          }
        }
      }
    }
    let compositionReport: LayoutCompositionReport | undefined;
    if (composition !== undefined) {
      const sortedGridReports = Object.fromEntries(
        Object.entries(composedGridReports).sort(([left], [right]) => byString(left, right)),
      );
      const packedLevelsForAudit: {
        readonly scope: string;
        readonly rows: boolean;
        readonly shelves: readonly (readonly { readonly entity: EntityRef; readonly rect: Rect }[])[];
      }[] = [];
      for (const [key, packed] of [...packedRuns].sort(([left], [right]) => byString(left, right))) {
        const boxes = seatedBoxes.get(key);
        if (boxes === undefined || boxes.length < 2) continue;
        const shelves = packed.shelves
          .map((shelf) =>
            shelf
              .map((slot) => {
                const item = packed.run.items[slot];
                const rect = boxes[slot];
                if (item === undefined || !("entity" in item) || rect === undefined) return undefined;
                return { entity: item.entity, rect };
              })
              .filter((entry): entry is { entity: EntityRef; rect: Rect } => entry !== undefined),
          )
          .filter((shelf) => shelf.length > 0);
        if (shelves.length > 0) {
          packedLevelsForAudit.push({ scope: key, rows: packed.rows, shelves });
        }
      }
      const paintedGaps = auditSiblingZonePaintedGaps({
        gridReports: sortedGridReports,
        packedLevels: packedLevelsForAudit,
        isContainer: entityIsContainer,
        zoneGutter,
      });
      if (nominalPlan?.aspectUnreached !== undefined && collapsedOccurrences.size === 0) {
        warnings.push({
          severity: "info",
          code: "aspect-unreached",
          refs: [],
          message: `target 16:9 aspect ratio was not reached within the slack cap (achieved ${nominalPlan.aspectUnreached.achieved.toFixed(3)})`,
          details: {
            achieved: nominalPlan.aspectUnreached.achieved,
            target: nominalPlan.aspectUnreached.target,
          },
        });
      }
      if (planCtx?.mode === "nominal-plan" && planCtx.capture !== undefined) {
        const paintedExtras = new Map<RelationRef, Rect>([
          ...labelBoxes,
          ...Object.entries(marks.badges).map(([id, box]) => [id as RelationRef, box] as const),
          ...Object.entries(marks.arrows).flatMap(([id, arrows]) =>
            arrows.map((arrow, i) => [(id + String(i)) as RelationRef, arrow.box] as const),
          ),
          ...(linkLegend === undefined ? [] : [[("__link_legend__" as unknown as RelationRef), linkLegend.rect] as const]),
        ]);
        const painted = unionOf(rects, retryRoutes, paintedExtras);
        // H2.6: the aspect reserve is painted as a scene margin, so the plan's
        // aspect estimate must count it on both sides — otherwise the nominal
        // ratio lags one reserve behind what is actually framed and every plan
        // pass re-adds σ that the scene already pays for.
        planCtx.capture.paintedBounds = {
          width: painted.width + 2 * rootReserve,
          height: painted.height,
        };
      }
      compositionReport = {
        grids: sortedGridReports,
        ...(nominalPlan === undefined ? {} : { planDigest: nominalPlan.planDigest }),
        ...(nominalPlan?.nominalAspect === undefined
          ? {}
          : {
              nominalAspect: nominalPlan.nominalAspect,
              tau: nominalPlan.tau,
              sigmaCols: effectiveNominalSigmaCols ?? nominalPlan.sigmaCols,
              sigmaBands: nominalPlan.sigmaBands,
              ...(nominalPlan.postRouteCorrectionRounds === undefined
                ? {}
                : { postRouteCorrectionRounds: nominalPlan.postRouteCorrectionRounds }),
            }),
        paintedGapsAboveToken: paintedGaps.aboveToken,
        ...(rootReserve > 0 ? { aspectReserveMargin: rootReserve } : {}),
        ...(combPlan !== undefined && combPlan.fallbacks.length > 0 ? { combFallbacks: combPlan.fallbacks } : {}),
      };
    }
    const result: LayoutResult = {
      status: "laid-out",
      ...(fullSizeCards === undefined ? {} : { fullSizeCards }),
      ...(automaticArchitecture ? { componentFootprints: true as const } : {}),
      ...(hasFlows ? { badgeBoxes: marks.badges, arrowBoxes: marks.arrows, flowBundles: flowPlan.bundles, flowTargets: marks.targets, flowRepairPasses: 0 as const } : {}),
      view,
      fit: {
        direction: "top-to-bottom",
        width,
        height: bounds.height,
        zoom,
        pans: width * zoom > options.targetWidth,
        phone: options.targetWidth <= PHONE_MAX_WIDTH,
        ...(archimatePhone ? { archimatePhone: true as const } : {}),
        ...(fitFlags.stackedArchimatePhone === true ? { stackedArchimatePhone: true as const } : {}),
        ...(narrowCards ? { narrowCards: true as const } : {}),
      },
      warnings,
      measurements,
      orientations: Object.fromEntries(
        [...orientationRecord].sort(([left], [right]) => byString(left, right)),
      ) as Readonly<Record<string, LevelOrientation>>,
      channels,
      ...(routeSpacingReport === undefined ? {} : { routeSpacing: routeSpacingReport }),
      labelBoxes: Object.fromEntries(
        [...labelBoxes]
          .sort(([left], [right]) => byString(left, right))
          .map(([id, box]) => [id, { x: clean(box.x), y: clean(box.y), width: box.width, height: box.height }] as const),
      ),
      ...(Object.keys(edgeBundles).length === 0 ? {} : { edgeBundles }),
      ...(composition === undefined ? {} : {
        legendResolved: true,
        ...(linkLegend === undefined ? {} : { linkLegend }),
        ...(compositionReport === undefined ? {} : { composition: compositionReport }),
      }),
      ...(combPlan !== undefined && combPlan.groups.length > 0 ? { combGroups: combPlan.groups } : {}),
    };
    return { result, chosen, requested, unused, unplaced: unplaced.length, southUDemand };
  };

  // Freeze the figure arrangement, then solve channel demand from actual routes and labels.
  const first = runPass(undefined);
  // No shelf, gutter widening or orientation retries can move authored boxes.
  if (fixed) return first.result;
  const frozen = first.chosen;
  if (cardGrid) return first.requested.size === 0 ? first.result
    : runPass({ frozen, widen: first.requested, external: new Set() }).result;
  const widen = new Map<string, number>();
  const external = new Set<string>();
  const southUExtra = new Map<EntityRef, number>(nominalSouthUExtraMap ?? []);
  const hasPendingSouthU = (outcomeToCheck: PassOutcome): boolean => {
    for (const [cid, needed] of outcomeToCheck.southUDemand) {
      if (needed > (southUExtra.get(cid) ?? 0)) return true;
    }
    return false;
  };
  // South-U-only passes run so far (bounded by `continueGutterRounds`).
  let southUOnlyPasses = 0;
  const hasGutterWork = (outcomeToCheck: PassOutcome): boolean =>
    outcomeToCheck.requested.size > 0 || outcomeToCheck.unused.length > 0;
  const seen = new Map<string, PassOutcome>();
  let outcome = first;
  let previous: PassOutcome | undefined;
  for (
    let round = 0;
    continueGutterRounds({
      round,
      gutterWork: hasGutterWork(outcome),
      pendingSouthU: hasPendingSouthU(outcome),
      southUOnlyPasses,
    });
    round += 1
  ) {
    const signature = JSON.stringify(outcome.result.status === "laid-out" ? outcome.result.channels?.map(channel => [channel.id, channel.gap, channel.n, channel.labelled]) : []);
    const repeated = seen.get(signature);
    if (repeated !== undefined && outcome.result.status === "laid-out") {
      // A label switching between two available U channels can otherwise
      // oscillate with their demands. Give that root-level relation an
      // exterior comb slot; cards and headers remain routing obstacles.
      const current = outcome.result.channels ?? [];
      for (const edge of drawnEdges) {
        if (sharedContainerOf(edge.source.entity, edge.target.entity) !== undefined) continue;
        const id = edge.occurrence;
        if (!edgeLayouts.has(id as unknown as RelationRef)) continue;
        const memberships = previous?.result.status === "laid-out"
          ? (previous.result.channels ?? []).filter(channel => channel.edges.includes(id)).map(channel => channel.id) : [];
        const now = current.filter(channel => channel.edges.includes(id)).map(channel => channel.id);
        const oldBox = previous?.result.status === "laid-out" ? previous.result.labelBoxes?.[id] : undefined;
        const newBox = outcome.result.labelBoxes?.[id];
        const oldLabels = previous?.result.status === "laid-out" && oldBox !== undefined
          ? (previous.result.channels ?? []).filter(channel => channel.strips.some(strip => rectsIntersect(strip, oldBox))).map(channel => channel.id) : [];
        const newLabels = newBox === undefined ? []
          : current.filter(channel => channel.strips.some(strip => rectsIntersect(strip, newBox))).map(channel => channel.id);
        if (JSON.stringify(memberships) !== JSON.stringify(now) || JSON.stringify(oldLabels) !== JSON.stringify(newLabels)) external.add(id);
      }
      seen.clear();
    }
    seen.set(signature, outcome);
    const hasGutterChanges = hasGutterWork(outcome);
    if (!hasGutterChanges) southUOnlyPasses += 1;
    for (const id of outcome.unused) widen.delete(id);
    for (const [id, gap] of outcome.requested) widen.set(id, gap);
    // Reserve south U-channel headroom only after gutter widening converges without placing inline.
    if (!hasGutterChanges) {
      for (const [cid, needed] of outcome.southUDemand) {
        if (needed > (southUExtra.get(cid) ?? 0)) southUExtra.set(cid, needed);
      }
    }
    previous = outcome;
    outcome = runPass({ frozen, widen, external, ...(southUExtra.size > 0 ? { southUExtra } : {}) });
  }
  if (planCtx?.mode === "nominal-plan" && planCtx.capture !== undefined) {
    for (const [id, gap] of [...widen].sort(([left], [right]) => byString(left, right))) {
      if (!id.startsWith(`${ROOT_LEVEL_KEY}|`)) {
        planCtx.capture.innerWiden[id] = gap;
      }
    }
    if (southUExtra.size > 0) {
      planCtx.capture.southUExtra = Object.fromEntries(
        [...southUExtra].sort(([left], [right]) => byString(left, right)),
      );
    }
  }
  // When strict route spacing reports channel capacity overflow inside an
  // auto-packed level (e.g. a folded child causes a column/row stack whose
  // single fixed gutter has lower capacity than the edges crossing it), try
  // flipping that level's orientation (`rows` <-> `columns`) and adopt it ONLY
  // when it completely resolves all route-spacing conflicts without introducing
  // obstructions.
  // H2 F-2 / R-9 (PR #327 P2 #5): gate post-pass orientation retry per planned level
  // (`!nominalPlan?.autoPackLevels[key]` and non-composed grid/stack levels) rather than whole-scene.
  if (
    !automaticArchitecture && routeSpacing > 0 &&
    filteredGraph.nodes.size <= 25 &&
    outcome.result.status === "laid-out" &&
    (outcome.result.routeSpacing?.conflictCount ?? 0) > 0
  ) {
    const isLevelPlanned = (levelKey: string): boolean => {
      if (nominalPlan?.autoPackLevels[levelKey] !== undefined) return true;
      if (composition === undefined) return false;
      if (levelKey === ROOT_LEVEL_KEY) return true;
      return (
        Object.entries(composition.grids).some(([k]) => representativeOf(k as EntityRef) === levelKey) ||
        Object.entries(composition.stacks).some(([k]) => representativeOf(k as EntityRef) === levelKey)
      );
    };
    const candidateKeys = new Set<string>();
    for (const conflict of outcome.result.routeSpacing!.conflicts) {
      if (conflict.kind !== "channel-capacity-exceeded" || conflict.channelId === undefined) continue;
      const key = conflict.channelId.split("|")[0];
      if (key !== undefined && !isLevelPlanned(key) && outcome.result.orientations?.[key] !== undefined) {
        candidateKeys.add(key);
      }
    }
    const metricOf = (pass: PassOutcome): readonly [number, number, number] => {
      if (pass.result.status !== "laid-out") return [Infinity, Infinity, Infinity];
      const obs = pass.result.warnings.filter((w) => w.code === "route-obstructed").length;
      const cc = pass.result.routeSpacing?.conflictCount ?? 0;
      return [obs, cc, pass.unplaced];
    };

    let bestMetric = metricOf(outcome);
    const maxFlipCandidates = 2;
    for (const key of [...candidateKeys].sort(byString).slice(0, maxFlipCandidates)) {
      if (bestMetric[0] === 0 && bestMetric[1] === 0) break;
      const currentOrient = outcome.result.status === "laid-out" ? outcome.result.orientations?.[key] : undefined;
      if (currentOrient === undefined) continue;
      const flipped: LevelOrientation = currentOrient === "rows" ? "columns" : "rows";
      const overrides = new Map<string, LevelOrientation>([[key, flipped]]);
      const candidate = runPass(undefined, overrides);
      const candMetric = metricOf(candidate);
      if (candMetric[0] === 0 && candMetric[1] === 0) {
        outcome = candidate;
        bestMetric = candMetric;
      }
    }
  }

  if (outcome.result.status === "laid-out" && outcome.requested.size > 0) return { ...outcome.result,
    warnings: [...outcome.result.warnings, { code: "channel-unresolved", refs: [...outcome.requested.keys()],
      message: "Channel demands did not settle within the bounded routing pass" }] };
  return outcome.result;
}

function unionOf(
  rects: ReadonlyMap<EntityRef, Rect>,
  routes: ReadonlyMap<RelationRef, readonly Vec2[]>,
  labels: ReadonlyMap<RelationRef, Rect>,
): { empty: boolean; xmin: number; ymin: number; width: number; height: number } {
  let empty = true;
  let xmin = Number.POSITIVE_INFINITY;
  let xmax = Number.NEGATIVE_INFINITY;
  let ymin = Number.POSITIVE_INFINITY;
  let ymax = Number.NEGATIVE_INFINITY;
  const extend = (x: number, y: number): void => {
    empty = false;
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
  };
  for (const rect of rects.values()) {
    extend(rect.x, rect.y);
    extend(rect.x + rect.width, rect.y + rect.height);
  }
  for (const route of routes.values()) for (const point of route) extend(point.x, point.y);
  for (const box of labels.values()) {
    extend(box.x, box.y);
    extend(box.x + box.width, box.y + box.height);
  }
  if (empty) return { empty: true, xmin: 0, ymin: 0, width: 0, height: 0 };
  return { empty: false, xmin, ymin, width: xmax - xmin, height: ymax - ymin };
}

type MeasuredFoldMetadata = {
  keyOf: (id: OccurrenceRef) => EntityRef | undefined;
  groups: Record<string, { id: string; occurrence: OccurrenceRef; collapsed?: boolean }>;
  filters: ViewDocument["filters"];
  presentationState: ViewDocument["presentation"];
  summaryLabels: ViewDocument["summaryLabels"];
  projected: ViewDocument;
  representativeOf: (entity: EntityRef) => OccurrenceRef;
};

function buildMeasuredView(
  document: SemanticDocument,
  graph: LayoutGraph,
  rects: ReadonlyMap<EntityRef, Rect>,
  docks: ReadonlyMap<RelationRef, EdgeDocks>,
  routes: ReadonlyMap<RelationRef, readonly Vec2[]>,
  options: LayoutOptions,
  foldMetadata: MeasuredFoldMetadata,
  drawnEdges: readonly DrawnEdge[],
  persistUnpinnedDashes: boolean,
): ViewDocument {
  const projected = foldMetadata.projected;
  const maxContainerDepth = Math.max(
    -1,
    ...[...graph.nodes.values()].filter((node) => node.kind === "container").map((node) => node.depth),
  );
  const entityOccurrences: Record<string, EntityOccurrence> = {};
  for (const occurrence of Object.values(projected.entityOccurrences).sort((left, right) =>
    byString(left.id, right.id),
  )) {
    const key = foldMetadata.keyOf(occurrence.id);
    const rect = key === undefined ? undefined : rects.get(key);
    const node = key === undefined ? undefined : graph.nodes.get(key);
    if (rect !== undefined && node !== undefined) {
      entityOccurrences[occurrence.id] = {
        ...occurrence,
        geometry: { x: clean(rect.x), y: clean(rect.y), width: clean(rect.width), height: clean(rect.height) },
        z: node.kind === "container" ? node.depth - (maxContainerDepth + 1) : 0,
      };
    } else {
      entityOccurrences[occurrence.id] = { ...occurrence };
    }
  }
  const portOccurrences: Record<string, PortOccurrence> = {};
  for (const occurrence of Object.values(projected.portOccurrences)) {
    portOccurrences[occurrence.id] = { ...occurrence };
  }
  // Relation occurrences keep their projected identities; only drawn
  // occurrences take waypoints, looked up by occurrence id.
  const relationOccurrences: Record<string, RelationOccurrence> = {};
  for (const occurrence of Object.values(projected.relationOccurrences).sort((left, right) =>
    byString(left.id, right.id),
  )) {
    const style = relationPresentationFor(options.presentation?.relations, occurrence.id, occurrence.relation);
    // A declared DE-2 stroke has an explicit default arrowhead when saved.
    // Bare dashed occurrences already existed on pinned full-size views.
    const authoredStroke = style?.strokeStyle !== undefined || (persistUnpinnedDashes && occurrence.strokeStyle === "dashed");
    const arrowhead = style?.arrowhead ?? (authoredStroke ? "arrow" : undefined);
    const styledOccurrence: RelationOccurrence = {
      ...occurrence,
      ...(occurrence.strokeStyle === undefined && style?.strokeStyle !== undefined ? { strokeStyle: style.strokeStyle } : {}),
      ...(occurrence.arrowhead === undefined && arrowhead !== undefined ? { arrowhead } : {}),
      ...(occurrence.emphasis === undefined && style?.emphasis !== undefined ? { emphasis: style.emphasis } : {}),
    };
    const occurrenceId = occurrence.id as unknown as RelationRef;
    const pair = docks.get(occurrenceId);
    const route = routes.get(occurrenceId);
    if (route && occurrence.endpoints.some(end => projected.relationOccurrences[end.occurrence])) {
      relationOccurrences[occurrence.id] = { ...styledOccurrence, waypoints: route };
    } else if (pair !== undefined && route !== undefined) {
      const waypoints = route
        .slice(
          pair.source.port === undefined ? 0 : 1,
          pair.target.port === undefined ? route.length : route.length - 1,
        )
        .map((point) => ({ x: clean(point.x), y: clean(point.y) }));
      relationOccurrences[occurrence.id] = { ...styledOccurrence, waypoints };
    } else {
      const { waypoints: _oldRoute, ...retained } = styledOccurrence;
      relationOccurrences[occurrence.id] = document.relations[occurrence.relation]?.type === "flow-step" ? retained : { ...styledOccurrence };
    }
  }
  // Ports keep their projected identities: every drawn end landing on a
  // port occurrence updates that occurrence in place through its actual
  // projected endpoint id. Nothing is generated here, so an authored port
  // occurrence stays one drawing. When several drawn ends share one port
  // occurrence, the smallest (edge, role) wins, deterministically.
  const portClaims = new Map<OccurrenceRef, { readonly edge: OccurrenceRef; readonly role: string; readonly dock: Dock }[]>();
  for (const edge of [...drawnEdges].sort((left, right) => byString(left.occurrence, right.occurrence))) {
    const pair = docks.get(edge.occurrence as unknown as RelationRef);
    if (pair === undefined) continue;
    const occurrence = projected.relationOccurrences[edge.occurrence];
    if (occurrence === undefined) continue;
    for (const [dock, role] of [
      [pair.source, "source"],
      [pair.target, "target"],
    ] as const) {
      if (dock.port === undefined) continue;
      const endpoint = occurrence.endpoints.find((candidate) => candidate.role === role);
      if (endpoint === undefined || projected.portOccurrences[endpoint.occurrence] === undefined) continue;
      const claims = portClaims.get(endpoint.occurrence) ?? [];
      claims.push({ edge: edge.occurrence, role, dock });
      portClaims.set(endpoint.occurrence, claims);
    }
  }
  for (const [id, claims] of [...portClaims].sort(([left], [right]) => byString(left, right))) {
    const winner = [...claims].sort(
      (left, right) => byString(left.edge, right.edge) || byString(left.role, right.role),
    )[0]!;
    const existing = portOccurrences[id]!;
    portOccurrences[id] = {
      ...existing,
      side: winner.dock.side,
      order: winner.dock.order,
      anchor: clean(winner.dock.anchor),
    };
  }
  const summaryLabels =
    foldMetadata.summaryLabels === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(foldMetadata.summaryLabels).filter(
            ([, definition]) =>
              entityOccurrences[definition.sourceOccurrence] !== undefined &&
              entityOccurrences[definition.targetOccurrence] !== undefined,
          ),
        );
  return {
    viewId: options.viewId ?? (authoredLayout && options.authoredGeometry ? projected.viewId : viewRef("layout")),
    semanticDocumentId: document.documentId,
    revision: document.revision,
    entityOccurrences,
    relationOccurrences,
    portOccurrences,
    groups: foldMetadata.groups as ViewDocument["groups"],
    filters: [...foldMetadata.filters],
    presentation: foldMetadata.presentationState,
    ...(summaryLabels === undefined || Object.keys(summaryLabels).length === 0 ? {} : { summaryLabels }),
  };
}

export function layoutFolded(
  document: SemanticDocument,
  sourceView: ViewDocument,
  options: LayoutOptions,
): LayoutResult {
  if (sourceView.semanticDocumentId !== document.documentId) {
    return refusedLayout([{ code: "document-invalid", path: "sourceView", message: "the source view draws another document" }]);
  }
  return layoutMeasured(document, options, sourceView);
}

const ARCHIMATE_RELATIONSHIP_SET: ReadonlySet<string> = new Set(ARCHIMATE_RELATIONSHIP_IDS);

function isMeasuredContainmentRelation(
  document: SemanticDocument,
  owner: NonNullable<ReturnType<ProfileRegistry["get"]>>,
  relation: SemanticDocument["relations"][string],
): boolean {
  const baseType = relationBaseType(document, owner, relation);
  if (relation.profile === ARCHIMATE2_PROFILE_ID) {
    return baseType === "groupingContainment";
  }
  return baseType === "contains";
}

function isMeasuredDrawnRelation(
  document: SemanticDocument,
  owner: NonNullable<ReturnType<ProfileRegistry["get"]>>,
  relation: SemanticDocument["relations"][string],
): boolean {
  const baseType = relationBaseType(document, owner, relation);
  if (relation.profile === ARCHIMATE2_PROFILE_ID) {
    return ARCHIMATE_RELATIONSHIP_SET.has(baseType);
  }
  return baseType === "link";
}

function readMeasuredGraph(
  document: SemanticDocument,
  registry: ProfileRegistry,
): { readonly graph: LayoutGraph } | { readonly refusals: readonly { code: "entity-profile-unsupported" | "entity-type-unsupported" | "relation-type-unsupported"; path: string; message: string; refs: readonly string[] }[] } {
  const refusals: { code: "entity-profile-unsupported" | "entity-type-unsupported" | "relation-type-unsupported"; path: string; message: string; refs: readonly string[] }[] = [];
  const resolver = createTypeResolver(document);
  const kinds = new Map<EntityRef, LayoutNode["kind"]>();
  for (const key of Object.keys(document.entities).sort(byString)) {
    const entity = document.entities[key]!;
    if (entity.type === "flow-scenario") continue;
    const profile = registry.get(entity.profile as never);
    if (profile === undefined) {
      refusals.push({
        code: "entity-profile-unsupported",
        path: `entities.${key}.profile`,
        message: `the layout engine lays out generic@1, generic@2 and archimate@2 entities; ${entity.id} is ${entity.profile}`,
        refs: [entity.id],
      });
      continue;
    }
    if (entity.profile !== "generic@1" && entity.profile !== "generic@2" && entity.profile !== ARCHIMATE2_PROFILE_ID) {
      refusals.push({
        code: "entity-profile-unsupported",
        path: `entities.${key}.profile`,
        message: `the layout engine lays out generic@1, generic@2 and archimate@2 entities; ${entity.id} is ${entity.profile}`,
        refs: [entity.id],
      });
      continue;
    }
    const resolution = resolver.resolve(profile, entity.type);
    if (!resolution.ok) {
      refusals.push({
        code: "entity-type-unsupported",
        path: `entities.${key}.type`,
        message:
          entity.profile === ARCHIMATE2_PROFILE_ID
            ? `the layout engine cannot resolve entity type ${entity.type} on ${entity.id}`
            : `the layout engine lays out node, container, legend and legend-key entities; ${entity.id} is ${entity.type}`,
        refs: [entity.id],
      });
      continue;
    }
    if (entity.profile !== ARCHIMATE2_PROFILE_ID) {
      const family = resolution.resolved.familyType;
      const allowed = entity.profile === "generic@1" ? ["node", "container"] : ["node", "container", "legend", "legend-key"];
      if (!allowed.includes(family)) {
        refusals.push({
          code: "entity-type-unsupported",
          path: `entities.${key}.type`,
          message: `the layout engine lays out node, container, legend and legend-key entities; ${entity.id} is ${entity.type}`,
          refs: [entity.id],
        });
        continue;
      }
      const isContainer =
        entity.profile === "generic@1" ? family === "container" : resolution.resolved.container === true;
      kinds.set(entity.id, isContainer ? "container" : "node");
    } else {
      kinds.set(entity.id, resolution.resolved.container === true ? "container" : "node");
    }
  }
  const parentOf = new Map<EntityRef, EntityRef>();
  const edges: LayoutEdge[] = [];
  const shaftRelations: RelationRef[] = [];
  for (const key of Object.keys(document.relations).sort(byString)) {
    const relation = document.relations[key]!;
    const owner = registry.get(relation.profile);
    const baseType = owner === undefined ? relation.type : relationBaseType(document, owner, relation);
    const isSupportedProfile =
      relation.profile === "generic@1" || relation.profile === "generic@2" || relation.profile === ARCHIMATE2_PROFILE_ID;
    const isContainment = owner !== undefined && isMeasuredContainmentRelation(document, owner, relation);
    const isDrawn = owner !== undefined && isMeasuredDrawnRelation(document, owner, relation);
    if (!isSupportedProfile || (!isContainment && !isDrawn)) {
      if (isContainment || isDrawn) {
        refusals.push({
          code: "entity-profile-unsupported",
          path: `relations.${key}.profile`,
          message: `the layout engine lays out generic@1, generic@2 and archimate@2 relations; ${relation.id} is ${relation.profile} ${relation.type}`,
          refs: [relation.id],
        });
      } else {
        refusals.push({
          code: "relation-type-unsupported",
          path: `relations.${key}.type`,
          message:
            relation.profile === ARCHIMATE2_PROFILE_ID
              ? `unsupported relation ${relation.profile} ${relation.type} on ${relation.id}`
              : `the layout engine lays out link and contains relations; ${relation.id} is ${relation.profile} ${relation.type}`,
          refs: [relation.id],
        });
      }
      continue;
    }
    const role = (name: string) => relation.endpoints.find((endpoint) => endpoint.role === name)?.target;
    if (isContainment) {
      const parent = role("parent") as EntityRef | undefined;
      const child = role("child") as EntityRef | undefined;
      if (parent !== undefined && child !== undefined) {
        parentOf.set(child, parent);
        // archimate@2: an element that nests others by containment (an actor around
        // its actors, an organization...) is the frame of its parts, whatever its type.
        if (relation.profile === ARCHIMATE2_PROFILE_ID && kinds.get(parent) === "node") kinds.set(parent, "container");
      }
      continue;
    }
    if (relation.profile === ARCHIMATE2_PROFILE_ID && relation.endpoints.some(end => end.target.startsWith("relation:"))) {
      shaftRelations.push(relation.id);
      continue;
    }
    const end = (name: string): { entity: EntityRef; port?: import("@sentropic/diagram-core").PortRef } | undefined => {
      const target = role(name);
      if (target === undefined) return undefined;
      if (target.startsWith("port:")) {
        const port = document.ports[target];
        return port === undefined ? undefined : { entity: port.owner, port: port.id };
      }
      return { entity: target as EntityRef };
    };
    const source = end("source");
    const target = end("target");
    if (source === undefined || target === undefined) continue;
    const labelAttr = (relation.attributes as Record<string, { kind?: unknown; value?: unknown }> | undefined)?.["label"];
    const label =
      labelAttr !== undefined && labelAttr.kind === "text" && typeof labelAttr.value === "string" && labelAttr.value !== ""
        ? labelAttr.value
        : undefined;
    edges.push({ id: relation.id, source, target, ...(label === undefined ? {} : { label }) });
  }
  if (refusals.length > 0) return { refusals };
  const children = new Map<EntityRef, EntityRef[]>();
  for (const id of kinds.keys()) children.set(id, []);
  for (const [child, parent] of parentOf) children.get(parent)?.push(child);
  const depthOf = (id: EntityRef): number => {
    let depth = 0;
    for (let cursor = parentOf.get(id); cursor !== undefined; cursor = parentOf.get(cursor)) depth += 1;
    return depth;
  };
  const nodes = new Map<EntityRef, LayoutNode>();
  for (const id of [...kinds.keys()].sort(byString)) {
    const attrs = document.entities[id]?.attributes as Record<string, { kind?: unknown; value?: unknown }> | undefined;
    const labelAttr = attrs?.["name"];
    const opAttr = attrs?.["operator"];
    const label =
      labelAttr !== undefined && labelAttr.kind === "text" && typeof labelAttr.value === "string"
        ? labelAttr.value
        : opAttr !== undefined && opAttr.kind === "enum" && typeof opAttr.value === "string"
          ? opAttr.value.toUpperCase()
          : "";
    nodes.set(id, {
      id,
      kind: kinds.get(id)!,
      label,
      parent: parentOf.get(id),
      children: [...(children.get(id) ?? [])].sort(byString),
      depth: depthOf(id),
    });
  }
  const roots = [...nodes.values()].filter((node) => node.parent === undefined).map((node) => node.id);
  return { graph: { nodes, roots, edges, shaftRelations } };
}

interface LevelPart {
  readonly group?: LayoutGroup;
  readonly members: readonly EntityRef[];
}

/** Partition one sibling level into authored groups (declared order) plus the rest. */
function groupsForLevel(members: readonly EntityRef[], hints: LayoutHints): LevelPart[] | undefined {
  const set = new Set(members);
  if (set.size === 0) return undefined;
  const groups = (hints.grouping ?? []).filter((group) => {
    const leaves = groupLeaves(group);
    return leaves.length > 0 && leaves.every((leaf) => set.has(leaf));
  });
  if (groups.length === 0) return undefined;
  const grouped = new Set<EntityRef>();
  for (const group of groups) for (const leaf of groupLeaves(group)) grouped.add(leaf);
  const rest = members.filter((member) => !grouped.has(member));
  return [...groups.map((group) => ({ group, members: groupLeaves(group) })), ...(rest.length > 0 ? [{ members: rest }] : [])];
}
