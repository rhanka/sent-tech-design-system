import { DIAGRAM_SCENE_SPACING as spacing } from './spacing.generated.js';
/**
 * The layout engine's contract: what it takes, what it returns, and the few
 * numbers it is tuned by. No diagram model is declared here. The input is a
 * `diagram-core` `SemanticDocument` and the output is a `diagram-core`
 * `ViewDocument`; everything below is either a call option or the outcome of
 * one call (direction chosen, zoom, warnings), never persisted content.
 */

import type { CardFit } from "../presentation/diagramCardModel.js";
import {
  diagnostic,
  type Diagnostic,
  type DiagramPresentation,
  type EntityPresentation,
  type ExecutorProfileBindings,
  type OccurrenceRef,
  type ProfileRegistry,
  type RelationPresentation,
  type ViewDocument,
  type ViewRef,
} from "@sentropic/diagram-core";
import type { AlignPinned, AnatomyPinned, DepthPinned, LegacyFooterCaption, TitlePriorityPinned } from "../presentation/diagramCardModel.js";

import type { LayoutHints } from "./hints.js";
import type { LineMeasurer } from "./measure.js";

/** L-R5: the only two flows the engine draws. */
export type FlowDirection = "left-to-right" | "top-to-bottom";

/**
 * What a piece of text is for the shared measurement API (M3 §4.6.2): the
 * eight exact roles. The compatibility path keeps its own role names through
 * {@link LegacyTextRole}; `TextMeasurer` accepts both so views without
 * `presentation.diagram` keep their pinned byte-identical behaviour (§4.8).
 */
export type TextRole =
  | "kicker"
  | "title"
  | "body"
  | "detail"
  | "footer"
  | "subtitle"
  | "legend-label"
  | "edge-label"
  | "flow-badge";

/** Role names of the pre-M1-d compatibility measurer, kept verbatim. */
export type LegacyTextRole = "node" | "container-title" | "edge-label";

export interface TextSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Text measurement is INJECTED. The engine has no font metric source and no DOM
 * (`tsconfig.json` makes both unresolvable), so the host hands one in; tests use
 * a fixed-width measurer. The same measurer must be used to draw the labels, or
 * the space the engine reserved will not match the text that is drawn.
 *
 * Kept only as the compatibility path for views with no
 * `presentation.diagram` (§4.8). Measured diagram views use `LineMeasurer`.
 */
export type TextMeasurer = ((text: string, role: TextRole | LegacyTextRole) => TextSize) & { readonly version?: string };

/** World units (CSS px at zoom 1). Every field has a default; see {@link DEFAULT_LAYOUT_METRICS}. */
export interface LayoutMetrics {
  /** Single fixed gutter token between sibling zones on both axes (DE-2 ask 3, default 96). */
  readonly zoneGutter?: number;
  /** Floor of `zoneGutter` (default 96). The archimate@2 notation lowers it to its 72 grid gap. */
  readonly zoneGutterMin?: number;
  /** Gutter between the columns of sibling zones. A grid uses it as given; a packed level never goes below `zoneGutter`. Default: `zoneGutter`. */
  readonly zoneGutterInline?: number;
  readonly gapMin?: number;
  readonly gapMinBlock?: number;
  readonly gapBase?: number;
  readonly gapBaseBlock?: number;
  readonly trackSpacing?: number;
  readonly trackSpacingBlock?: number;
  readonly labelBand?: number;
  readonly gapMax?: number;
  readonly bundleLabelMaxWidth?: number;
  /** Minimum spacing between parallel segments, neighbouring elbows, ports and arrowheads (DE-2, default 24). */
  readonly routeSpacing?: number;
  /** Minimum clearance from a routed link segment to non-endpoint borders (DE-2, default 15). */
  readonly routeBorderClearance?: number;
  /** World-unit corner radius for rounded-elbow connectors (DE-2, default 12). */
  readonly edgeCornerRadius?: number;
  /** Dedicated resting connector stroke width, CSS px (token `diagramScene.linkStrokeWidth`, DE-2 / DE3-L2a, default 3.5). */
  readonly linkStrokeWidth?: number;
  /** Stroke width for undirected related links on the r7 path (default 3.5). */
  readonly linkRelatedStrokeWidth?: number;
  /** Emphasized connector stroke width, CSS px (token `diagramScene.linkEmphasisStrokeWidth`, DE-2, default 3.5). */
  readonly linkEmphasisStrokeWidth?: number;
  /** Edge label font size, world px (token `diagramScene.edgeLabelSize`, DE-2, default 18). */
  readonly edgeLabelSize?: number;
  readonly nodePaddingX: number;
  readonly nodePaddingY: number;
  readonly nodeMinWidth: number;
  readonly nodeMinHeight: number;
  /** Space between a container's border and its content, on all four sides. */
  readonly containerPadding: number;
  /** Space above and below a container title, inside the title band. */
  readonly titlePaddingY: number;
  /** Base distance between two consecutive ranks, along the flow. L-R10 may lengthen one. */
  readonly rankGap: number;
  /** Distance between two neighbours of one rank, across the flow. */
  readonly nodeGap: number;
  /** Distance between two docking slots on one side (L-R2), when the side is long enough. */
  readonly slotSpacing: number;
  /** How far a route keeps from any shape it does not belong to. */
  readonly clearance: number;
  /** Free space kept around an edge label (L-R10). */
  readonly labelMargin: number;
  /**
   * DC-2a row-pack base sibling gaps (tokens `diagramZone.childGapInline` /
   * `childGapBlock`, root aliases `diagramCard.rootGapInline` / `rootGapBlock`)
   * and their hard caps (`diagramZone.gapInlineMax` / `gapBlockMax`). Read by
   * the row-pack path only; token values arrive here as numbers.
   */
  readonly rowGapInline?: number;
  readonly rowGapBlock?: number;
  readonly gapInlineMax?: number;
  readonly gapBlockMax?: number;
}

/**
 * DC-2a row-pack objective (SPEC_EVOL_DC2A §6.1). Every field is optional;
 * {@link DEFAULT_ROW_PACK} mirrors the DS tokens and retained defaults.
 */
export interface RowPackOptions {
  /** Target outer aspect of every packed level, chrome included (token `diagramZone.rowPackTargetAspect`). */
  readonly targetAspect?: number;
  readonly tallBias?: number;
  readonly emptyPenaltyWeight?: number;
  /** O-4 band, in total-score units. */
  readonly orientationHysteresis?: number;
}

export type ResolvedRowPack = Required<RowPackOptions>;

export const DEFAULT_ROW_PACK: ResolvedRowPack = {
  targetAspect: 1.78,
  tallBias: 1.6,
  emptyPenaltyWeight: 0.4,
  orientationHysteresis: 0.08,
};

/** Row-pack spacing defaults, mirroring the DS tokens (asserted by tests/layout/dc2a/tokens.test.ts). */
export const DEFAULT_ROW_GAP = spacing.gapMin;
export const DEFAULT_ROW_GAP_MAX = spacing.gapMax;
/** Fixed gutter between sibling zones on both axes (DE-2 ask 3, ≥ 96 world units). */
export const DEFAULT_ZONE_GUTTER = spacing.zoneGutter;

/** Orientation of one packed level (§4.1): shelves run as rows or as columns. */
export type LevelOrientation = "rows" | "columns";

/** Level key of the root level in orientation records (§4.1). */
export const ROOT_LEVEL_KEY = "root";

/** One place where row-pack defaults resolve (§6.1), so cache keys see numbers only. */
export function resolveRowPack(options: RowPackOptions | undefined): ResolvedRowPack {
  return {
    targetAspect: options?.targetAspect ?? DEFAULT_ROW_PACK.targetAspect,
    tallBias: options?.tallBias ?? DEFAULT_ROW_PACK.tallBias,
    emptyPenaltyWeight: options?.emptyPenaltyWeight ?? DEFAULT_ROW_PACK.emptyPenaltyWeight,
    orientationHysteresis: options?.orientationHysteresis ?? DEFAULT_ROW_PACK.orientationHysteresis,
  };
}

/** `row-pack-invalid` when an objective number is non-finite, non-positive (aspect) or negative. */
export function validateRowPack(resolved: ResolvedRowPack): LayoutRefusal[] {
  const refusals: LayoutRefusal[] = [];
  const refuse = (field: keyof ResolvedRowPack, rule: string): void => {
    refusals.push({
      code: "row-pack-invalid",
      path: "rowPack",
      message: `rowPack.${field} ${rule}, got ${String(resolved[field])}`,
    });
  };
  if (!Number.isFinite(resolved.targetAspect) || resolved.targetAspect <= 0) refuse("targetAspect", "is a positive finite number");
  for (const field of ["tallBias", "emptyPenaltyWeight", "orientationHysteresis"] as const) {
    if (!Number.isFinite(resolved[field]) || resolved[field] < 0) refuse(field, "is a non-negative finite number");
  }
  return refusals;
}

export const DEFAULT_LAYOUT_METRICS: LayoutMetrics = {
  nodePaddingX: 12,
  nodePaddingY: 8,
  nodeMinWidth: 64,
  nodeMinHeight: 32,
  containerPadding: spacing.containerPadding,
  titlePaddingY: 6,
  rankGap: 56,
  nodeGap: 24,
  slotSpacing: 12,
  clearance: 8,
  labelMargin: 4,
};

/** L-R7: the phone range, in CSS px. It no longer forces a direction — L-R5 chooses at every width — but `fit.phone` still reports it. */
export const PHONE_MIN_WIDTH = 320;
export const PHONE_MAX_WIDTH = 390;

/** Section 9 uses content width after the host padding, in both hosts and the planner. */
export const ERD_VIEWPORT = { hostPadding: 16, phoneBreakpoint: 600 } as const;

/** Responsive layouts use the measured frame through 480 px, or below 632 px for an ERD. */
export function isNarrowLayoutWidth(width: number, profileRefs?: readonly string[]): boolean {
  if (profileRefs?.length === 1 && profileRefs[0] === "erd@1")
    return width > 0 && width - 2 * ERD_VIEWPORT.hostPadding < ERD_VIEWPORT.phoneBreakpoint;
  return width > 0 && width <= 480;
}
/** L-R7: the drawing scales down to this at most, then pans inside the canvas. */
export const MIN_ZOOM = 0.75;

export interface LayoutOptions {
  /** Retain view rectangles or apply locks. ArchiMate retains uncomposed views by default. Set false to repack. */
  readonly authoredGeometry?: boolean | import("@sentropic/diagram-core").DiagramPlacement;
  /** The registry `validateDocument` reads. The engine itself only lays out `generic@1`. */
  readonly registry: ProfileRegistry;
  readonly measureText: TextMeasurer;
  /**
   * Typed synthesis presentation (M3 §3.2/§5.6). Absent means the
   * compatibility path: the pinned existing behaviour, byte-identical (§4.8).
   * Present selects the card/container/legend/legend-key synthesis forms and
   * the fixed-footprint measurement rules of §4.6. Entities may carry the
   * additive DE-1 pins (`AnatomyPinned`, `AlignPinned`, `DepthPinned`);
   * absent pins keep the frozen behaviour.
   */
  readonly presentation?: DiagramPresentation & {
    /** Keep the label wrapping of a previously approved drawing. */
    readonly edgeLabelWrap?: "legacy";
    readonly entities: Readonly<Record<string, EntityPresentation & {
      readonly stageShape?: "chevron";
      readonly foldSide?: "left" | "right";
      readonly groupingEdge?: "left" | "right";
      readonly joinNext?: boolean;
      readonly bandLayer?: "application" | "motivation" | "strategy" | "business";
      readonly columnCount?: number;
      readonly layerLegend?: boolean;
      readonly concept?: string;
      readonly surfaceTint?: boolean;
      readonly completeTitle?: boolean;
    } & AnatomyPinned & AlignPinned & DepthPinned & TitlePriorityPinned & LegacyFooterCaption>>;
    /**
     * Word-addressed connector styles keyed by relation occurrence id or
     * semantic relation id (DE-2). Closed registry words only, never raw geometry.
     */
    readonly relations?: Readonly<Record<string, RelationPresentation & {
      readonly label?: string;
      readonly labelPlacement?: "on-link" | "beside" | "offset";
    }>>;
  };
  /** Injected shared line measurer for measured views (M3 §4.6.2/§5.6). */
  readonly measureLines?: LineMeasurer;
  /** Verified executor bindings for @2 profiles (M3 §5.3.1); required for generic@2. */
  readonly bindings?: ExecutorProfileBindings;
  /** Collapsed occurrence ids (fold state) for measured views (M3 §5.6). */
  readonly collapsed?: readonly OccurrenceRef[];
  /** Authored recursive layout hints for measured views (M3 §4.7). */
  readonly hints?: LayoutHints;
  /**
   * L-R7: the effective viewport inner width, in CSS px — the content-box
   * width of the viewport box the drawing is rendered into, measured by the
   * renderer (or the host acting for it) at layout time, never a wider
   * nominal host width. The renderer sets that box's content width to
   * exactly this value and re-lays out when it changes.
   */
  readonly targetWidth: number;
  /**
   * Phone restack: when a leaf card is painted wider than the phone frame
   * (v1 cards are 460 px), let the frame grow around it instead of capping the
   * layout slot below the painted card. Opt-in; the drawing is then scaled to
   * the column by the renderer. Default off (slot capped at the phone frame).
   * With compactPortrait, keep two sibling cards per row and size frames
   * from both cards before fitting the completed drawing to the column.
   */
  readonly phoneKeepsWideCards?: boolean;
  /** The shared architecture reader requests r7 for full and compact cards alike.
   * Low-level geometry consumers retain the pinned DC-2a layout by default. */
  readonly architectureLinks?: boolean;
  /**
   * Opt-in (default off): an over-wide unlaned `process@1` flow wraps its ranks
   * onto rows and routes every edge from its own endpoints (phone and wide
   * reading column). Off, the historical process geometry is unchanged.
   */
  readonly processRowWrap?: boolean;
  /**
   * Opt-in (default off): DS-1 Portrait 9:16 zoom-out mode.
   * Re-arranges top-level zones into a vertical stack while keeping every card
   * box and aspect ratio identical to the wide layout (no anatomy switch, no
   * text-driven height growth, no card shrinking). The phone camera zooms out
   * to fit the width with zero horizontal overflow.
   */
  readonly compactPortrait?: boolean;
  /**
   * Opt-in (default off): leaf cards carry a fold toggle control and collapse
   * to a header-only box when listed in `collapsed`, reflowing the layout.
   */
  readonly foldableCards?: boolean;
  /**
   * One box and one set of type sizes for the cards of a generic drawing,
   * folded containers and leaf cards alike. `"drawing"` chooses them for every
   * card a reader can reveal, so no fold changes them; `"visible"` only for the
   * cards on screen. Text that fits no shared box refuses the layout.
   */
  readonly equalCards?: "drawing" | "visible";
  /** Opt-in: pack every automatic level this way instead of by shape alone. `"rows"` keeps the source order readable line by line. */
  readonly packOrientation?: LevelOrientation;
  /** Opt-in (default off): a card beside an open zone starts level with the cards inside that zone. */
  readonly levelCards?: boolean;
  /** Show subtitles in open ArchiMate tabs and draw empty groupings as dashed cards. */
  readonly dossierArchimate?: boolean;
  /** Opt-in (default off): a link whose two ends face each other with a small offset is drawn straight. */
  readonly straightLinks?: boolean;
  /**
   * @internal What one layout of a drawing leaves for the next one when only the
   * fold state changes. The host owns the object and keeps the document, the
   * presentation and every other option the same.
   */
  readonly reuse?: LayoutReuse;
  /** Text of each container once folded, generated summary included. `equalCards: "drawing"` measures it while the container is open. */
  readonly foldedText?: Readonly<Record<string, DiagramPresentation["entities"][string]["text"]>>;
  /** Effective host readability floor for automatic portrait packing. */
  readonly minReadableScale?: number;
  /** The view reference of the produced view. Defaults to `view:layout`. */
  readonly viewId?: ViewRef;
  readonly metrics?: Partial<LayoutMetrics>;
  /**
   * DC-2a row-pack objective for measured views (SPEC_EVOL_DC2A §3–§4, §6.1).
   * Every measured view is row-packed (AC-1): every level — the root and each
   * expanded zone — is shelf-packed toward the target aspect, with a per-level
   * orientation derived from the fold state and token gaps capped on both
   * axes. Absent or empty selects the DS defaults (16:9). Ignored by the
   * compatibility path.
   */
  readonly flows?: { readonly fanOutMax?: number; readonly countTemplate?: string };
  readonly flowTokens?: Partial<import("./flows.js").FlowTokens>;
  readonly rowPack?: RowPackOptions;
  /**
   * Orientation last emitted per level key (`"root"` or the placement-parent
   * representative occurrence id, §4.1). Host-held; inside the hysteresis band
   * the previous orientation of a level is kept (O-4).
   */
  readonly previousOrientation?: Readonly<Record<string, LevelOrientation>>;
  /**
   * Opt-in informational diagnostic (owner addendum 1): when true, report
   * `zone-surface-same` for untinted leaf cards sitting directly on a
   * `surface1` expanded zone.
   */
  readonly reportSurfaceSame?: boolean;
  /**
   * Opt-in non-blocking convention lints (DE-2 asks 5 & 6): arrow direction
   * (`source` = initiator, when initiator metadata is declared) and opaque
   * acronym zone tags (with `DLR-315` product kicker allowlist). Off by default.
   */
  readonly conventions?: import("./conventions.js").DiagramConventionLintOptions;
  /**
   * Automatic link-style legend inputs forwarded under `hints.composition`
   * (H2.2). Ignored when `hints.composition` is absent so `@1` views stay
   * byte-identical.
   */
  readonly legend?: import("../presentation/linkLegend.js").LinkLegendAnchor;
  readonly legendTitle?: string;
  readonly legendLabels?: Readonly<Record<string, string>>;
  readonly legendHostLocale?: import("../presentation/linkLegend.js").LegendLocale;
  readonly legendLocale?: import("../presentation/linkLegend.js").LegendLocale;
  readonly legendMarks?: Readonly<Partial<Record<import("../presentation/linkLegend.js").LegendEntityMarkKind, string>>>;
}

/** The outcome of the L-R5 / L-R7 decision for one call. Derived, never persisted. */
export interface LayoutFit {
  readonly direction: FlowDirection;
  /** Finalized width `B` at scale 1, world units: the union width, not the placement width. */
  readonly width: number;
  readonly height: number;
  /** `presentation.camera.zoom` of the produced view, bounded by the target’s readability floor. */
  readonly zoom: number;
  /** True when the drawing exceeds the target width at its readability floor. */
  readonly pans: boolean;
  /** True when the target width is at most {@link PHONE_MAX_WIDTH}. */
  readonly phone: boolean;
  /**
   * True when the archimate@2 phone restack is active (`archimatePhone` in
   * `measured.ts`: narrow target width, no `keepStageColumns`, no retained
   * geometry). renderSceneSvg passes it to the painter as the `phoneInset`
   * option so the phone-only tab inset applies; wide views stay byte-identical
   * to origin/main.
   */
  readonly archimatePhone?: boolean;
  /**
   * True when the archimate@2 phone restack is additionally stacked (>= 2
   * top-level expanded zones with pairwise overlapping X spans). Inter-zone
   * routes then legitimately leave the layer-stack corridor via outer side
   * lanes, so `route-corridor-escape` warnings are expected there; hosts and
   * tests key that exclusion on this flag, not on a raw width threshold.
   */
  readonly stackedArchimatePhone?: boolean;
  /** Portrait card layout uses fully wrapped, content-sized cards. */
  readonly narrowCards?: true;
  /**
   * Scale the ERD grid plan committed (DESIGN-r2 §6.1). When present it is both
   * the display cap and the readable floor of the camera, so the applied zoom
   * is exactly the planned one instead of a second, independent fit of the same
   * drawing.
   */
  readonly erdScale?: number;
  /** True when the ERD render plan chose the §9 one-column phone panel stack and portrait frame (target < 632 px). */
  readonly erdPhone?: true;
}

/** A rule the engine could not fully satisfy on this input, reported instead of dropped. */
export type LayoutWarningCode =
  | "channel-unresolved"
  | "card-icon-missing"
  | "flow-bundled"
  | "badge-unplaced"
  | "flow-layout-unsupported"
  | "label-unplaced"
  | "label-budget-exhausted"
  | "route-obstructed"
  | "route-corridor-escape"
  | "route-spacing-conflict"
  | "channel-capacity-exceeded"
  | "row-fill-partial"
  | "card-overflow"
  | "card-grown"
  | "zone-overflow"
  | "zone-surface-same"
  | "arrow-direction-convention"
  | "zone-tag-opaque-acronym"
  | "docking-overflow"
  | "composition-unplaced"
  | "aspect-unreached"
  | "comb-fallback";

export interface LayoutWarning {
  readonly severity?: "info";
  readonly code: LayoutWarningCode;
  readonly refs: readonly string[];
  readonly message: string;
  /** Structured overflow detail (needed/allocated sizes, side, required/fitted slots, comb members). */
  readonly details?: Readonly<Record<string, string | number | readonly string[]>>;
}

/** Why a document was not laid out. `document-invalid` carries `diagram-core`'s own diagnostics. */
export type LayoutRefusalCode =
  | "document-invalid"
  | "target-width-invalid"
  | "entity-profile-unsupported"
  | "entity-type-unsupported"
  | "relation-type-unsupported"
  | "layout-hint-invalid"
  | "measure-lines-missing"
  | "stretch-unstable"
  /** The text of a card does not fit the box shared by the cards of the drawing. */
  | "card-text-overflow"
  | "row-pack-invalid"
  /**
   * No ERD grid skeleton could be committed (DESIGN-r2 §6.7): exhausted
   * channel, slot, width, height or scale capacity, or an exhausted search
   * budget. The plan refuses rather than publishing partial geometry, and the
   * relational annex still lists every entity and relationship.
   */
  | "erd-layout-infeasible"
  /** A relation found no valid route (ports, obstacles or routing budget) and carries no waypoints. */
  | "route-obstructed";

export interface LayoutRefusal {
  readonly code: LayoutRefusalCode;
  readonly path: string;
  readonly message: string;
  readonly refs?: readonly string[];
}

export interface LayoutReuse {
  /** The host already refused an invalid document: do not check it again. */
  readonly validated: boolean;
  graph?: import("./graph.js").LayoutGraph;
  /** The box shared by every card of the drawing. Only `equalCards: "drawing"` chooses it for all fold states. */
  cardFit?: CardFit;
  /** The composition plan, which no fold changes, with the width and the spacing it was made for. */
  plan?: { readonly key: string; readonly plan: import("./plan.js").NominalCompositionPlan };
  /** The built-in text measurer, with the texts it already wrapped. */
  measure?: import("../presentation/diagramCardModel.js").CardLineMeasure;
}

export type LayoutResult =
  | {
      readonly status: "laid-out";
      readonly view: ViewDocument;
      readonly fit: LayoutFit;
      readonly warnings: readonly LayoutWarning[];
      /** Implicit compact cards promoted to the scene's full footprint. */
      readonly fullSizeCards?: Readonly<Record<string, true>>;
      /** Box and type sizes shared by the cards and folded containers of the drawing (`equalCards`). */
      readonly cardFits?: Readonly<Record<string, CardFit>>;
      /**
       * Shared line-layout output (M3 §4.6.3/§5.6). Present on measured
       * views only; the compatibility path carries no `measurements` key.
       */
      readonly badgeBoxes?: Readonly<Record<string, import("../transform.js").Rect>>;
      readonly arrowBoxes?: Readonly<Record<string, readonly import("./flows.js").FlowArrow[]>>;
      readonly flowBundles?: readonly import("./flows.js").FlowBundle[];
      readonly flowTargets?: Readonly<Record<string, import("./flows.js").FlowVisibleTarget>>;
      readonly flowRepairPasses?: 0 | 1;
      readonly measurements?: import("./measure.js").LayoutMeasurements;
      /**
       * Orientation chosen per packed level (§4.1, §6.1). Present on measured
       * views only; the host feeds it back as `previousOrientation`.
       */
      readonly orientations?: Readonly<Record<string, LevelOrientation>>;
      /**
       * Box of every placed edge label, keyed by relation occurrence id, in
       * world units. Present on measured views only. A label the capped
       * gutters cannot hold has no box and one `label-unplaced` warning. A
       * host draws labels from these boxes and unions them into its fit
       * bounds (DEC-5, BF-7).
       */
      readonly channels?: readonly import("./channels.js").LayoutChannel[];
      /** Built-in geometric route-spacing audit report (DE-2 ask 2). */
      readonly routeSpacing?: import("./routeSpacing.js").RouteSpacingReport;
      readonly labelBoxes?: Readonly<Record<string, { readonly x: number; readonly y: number; readonly width: number; readonly height: number }>>;
      /** Repeated phone cards address the primary occurrence for folding. */
      readonly erdFoldTargets?: Readonly<Record<string, OccurrenceRef>>;
      /** ERD pill lines (primary text, then endpoint identifiers), keyed by relation occurrence id (DESIGN-r2 §8.1). */
      readonly erdLabels?: Readonly<Record<string, readonly string[]>>;
      /** Lifted parallel relations share a route; semantic occurrences remain intact. */
      readonly edgeBundles?: Readonly<Record<string, { readonly members: readonly string[]; readonly label: string; readonly title: string; readonly relations?: readonly string[]; chip?: ReturnType<typeof import("./bundleLabel.js").measureBundleLabel> }>>;
      /** Link-style legend measured in layout for composed scenes (H2.2/H2.8). */
      readonly linkLegend?: import("../presentation/linkLegend.js").SceneLinkLegend;
      /** True when layout resolved the legend (including suppression) for a composed scene. */
      readonly legendResolved?: boolean;
      /** Composition track lines, cell rects, plan digest and painted-gap report (H2.3+). */
      readonly composition?: import("./compose.js").LayoutCompositionReport;
      /** Formed fan-in and fan-out comb groups (H2.7). */
      readonly combGroups?: readonly import("./comb.js").LayoutCombGroup[];
    }
  | {
      readonly status: "refused";
      readonly refusals: readonly LayoutRefusal[];
      /** `validateDocument`'s diagnostics, verbatim, when the refusal is `document-invalid`. */
      readonly diagnostics: readonly Diagnostic[];
    };

/**
 * Construct a refused `LayoutResult` that is guaranteed to carry at least one
 * `LayoutRefusal` and at least one `Diagnostic`, so callers reading either field
 * always see the explicit code and message.
 */
export function refusedLayout(
  refusals: readonly LayoutRefusal[],
  diagnostics: readonly Diagnostic[] = [],
): Extract<LayoutResult, { readonly status: "refused" }> {
  const safeRefusals: readonly LayoutRefusal[] =
    refusals.length > 0
      ? refusals
      : diagnostics.length > 0
        ? diagnostics.map((d) => ({
            code: "document-invalid" as const,
            path: d.path,
            message: d.message,
            ...(d.refs === undefined ? {} : { refs: d.refs }),
          }))
        : [{ code: "document-invalid" as const, path: "layout", message: "layout refused" }];
  const safeDiagnostics: readonly Diagnostic[] =
    diagnostics.length > 0
      ? diagnostics
      : safeRefusals.map((r) =>
          diagnostic({
            code: r.code,
            path: r.path,
            message: r.message,
            ...(r.refs === undefined ? {} : { refs: r.refs }),
          }),
        );
  return { status: "refused", refusals: safeRefusals, diagnostics: safeDiagnostics };
}
