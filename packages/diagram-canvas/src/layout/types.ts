import { DIAGRAM_SCENE_SPACING as spacing } from './spacing.generated.js';
/**
 * The layout engine's contract: what it takes, what it returns, and the few
 * numbers it is tuned by. No diagram model is declared here. The input is a
 * `diagram-core` `SemanticDocument` and the output is a `diagram-core`
 * `ViewDocument`; everything below is either a call option or the outcome of
 * one call (direction chosen, zoom, warnings), never persisted content.
 */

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
import type { AlignPinned, AnatomyPinned, DepthPinned, LegacyFooterCaption } from "../presentation/diagramCardModel.js";

import type { LayoutComposition, LayoutHints } from "./hints.js";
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

/**
 * hf-narrow Fix-2 (P1-1): the single narrow-layout threshold, in CSS px.
 * The hosts forward the frame width as `targetWidth` up to this width, the
 * composed narrow restack applies up to this width, and the nominal-plan
 * cache keys the width up to this width — one threshold in all three
 * places, so a 414 px or 480 px phone restacks like a 390 px one instead
 * of keeping the wide multi-column grid. This is distinct from
 * {@link PHONE_MAX_WIDTH}, which only feeds the `fit.phone` report.
 */
export const NARROW_MAX_WIDTH = 480;

/** Select the portrait layout from a positive figure width through {@link NARROW_MAX_WIDTH} CSS px. */
export function isNarrowLayoutWidth(width: number): boolean {
  return width > 0 && width <= NARROW_MAX_WIDTH;
}

/**
 * hf-narrow Fix-3: below this figure width, in CSS px, the scene figure header
 * stacks the title on its own full-width row above the camera controls. The
 * hosts read it against the measured frame width (`data-header="stacked"`),
 * not against the viewport, so a narrow figure in a wide page stacks too.
 */
export const NARROW_HEADER_MAX_WIDTH = 599;

/** Whether a measured figure width stacks the header (see {@link NARROW_HEADER_MAX_WIDTH}). */
export function isNarrowHeaderWidth(width: number): boolean {
  return width > 0 && width <= NARROW_HEADER_MAX_WIDTH;
}

/**
 * hf-narrow Fix-3 (P1-B), r3 (P1-3): whether the phone column can hold what
 * this composition's author placed side by side. It is false when:
 *
 * - the root grid declares a peripheral column — the single-column restack
 *   keeps it beside the stack with its `from_band` dropped, stretched over
 *   the whole stack (empty bands), and the legend loses its free cell;
 * - a child grid declares several stage columns, or a stack runs as a `row`
 *   — the restack cannot fold them, so their cards would overflow the
 *   column.
 *
 * One predicate for both readers: the hosts gate forwarding on it through
 * {@link forwardsNarrowLayoutWidth}, and the engine gates its own restack on
 * it (`layoutMeasured`), so an explicit `targetWidth` narrows exactly the
 * compositions a forwarded frame width would.
 */
export function supportsNarrowRestack(composition: LayoutComposition): boolean {
  if ((composition.grids.root.peripheral_columns?.length ?? 0) > 0) return false;
  for (const [scope, grid] of Object.entries(composition.grids)) {
    if (scope !== "root" && Array.isArray(grid?.stage_columns) && grid.stage_columns.length > 1) return false;
  }
  return !Object.values(composition.stacks).some((stack) => stack?.axis === "row");
}

/**
 * hf-narrow Fix-3 (P1-B): whether a host forwards a narrow frame width to
 * the engine for these hints. A scene without a composition always does
 * (responsive card packing). A composed scene does only when the phone
 * column can hold it — see {@link supportsNarrowRestack}. Other
 * compositions keep their nominal layout and pan, exactly as before
 * hf-narrow (the same conservative signals as the elements narrow gate).
 */
export function forwardsNarrowLayoutWidth(hints: LayoutHints | undefined): boolean {
  const composition = hints?.composition;
  return composition === undefined ? true : supportsNarrowRestack(composition);
}
/** L-R7: the drawing scales down to this at most, then pans inside the canvas. */
export const MIN_ZOOM = 0.75;

export interface LayoutOptions {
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
    readonly entities: Readonly<Record<string, EntityPresentation & AnatomyPinned & AlignPinned & DepthPinned & LegacyFooterCaption>>;
    /**
     * Word-addressed connector styles keyed by relation occurrence id or
     * semantic relation id (DE-2). Closed registry words only, never raw geometry.
     */
    readonly relations?: Readonly<Record<string, RelationPresentation>>;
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
   */
  readonly phoneKeepsWideCards?: boolean;
  /**
   * Opt-in (default off): an over-wide unlaned `process@1` flow wraps its ranks
   * onto rows and routes every edge from its own endpoints (phone and wide
   * reading column). Off, the historical process geometry is unchanged.
   */
  readonly processRowWrap?: boolean;
  /**
   * Opt-in (default off): the phone restack packs its entities two per row in
   * reading order, row-major, at every level that fits two inside the column
   * the rest of the layout is designed on. Hosts enable it only when
   * `narrowPairEnabled` says the pair clears that column, so a host that
   * cannot pair keeps its one-per-row layout byte-identical.
   */
  readonly narrowTwoUp?: boolean;
  /** Effective host readability floor for automatic portrait packing. */
  readonly minReadableScale?: number;
  /**
   * hf-narrow Fix-3 (P1-A): the display scale a host paints a narrow drawing
   * at when it fits, in (0, 1) — the scene figure camera cap, token
   * `diagramScene.maxDisplayScale` (0.62). The composed narrow restack then
   * lays its phone column out in world px as `targetWidth / maxDisplayScale`,
   * so the painted column fills the frame. Absent (static renders painted at
   * 1:1), the column stays `targetWidth - 10` world px. Read only by the
   * narrow restack.
   */
  readonly maxDisplayScale?: number;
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
  /** Portrait card layout uses fully wrapped, content-sized cards. */
  readonly narrowCards?: true;
  /**
   * hf-narrow r7 L2b (design §2): the cards of this drawing were measured with
   * the phone anatomy — kicker retired, secondary line hidden, box sized to its
   * own lines. Painters project them with `narrowMobile` so the box a level was
   * measured with is the box it draws.
   */
  readonly narrowCardAnatomy?: true;
  /**
   * hf-narrow r7 L6a (design §2, §5): the phone 10 CSS px readability floor is
   * armed for link labels, badges and portrait legends (set on the narrow host
   * path only; desktop and pre-r7 static callers stay byte-identical).
   */
  readonly narrowFloor?: true;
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
  | "row-pack-invalid"
  /** A relation found no valid route (ports, obstacles or routing budget) and carries no waypoints. */
  | "route-obstructed";

export interface LayoutRefusal {
  readonly code: LayoutRefusalCode;
  readonly path: string;
  readonly message: string;
  readonly refs?: readonly string[];
}

export type LayoutResult =
  | {
      readonly status: "laid-out";
      readonly view: ViewDocument;
      readonly fit: LayoutFit;
      readonly warnings: readonly LayoutWarning[];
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
      /**
       * hf-narrow r7 L3 (design §2, §3): the phone typography the drawing was
       * measured at — its design scale and every visible role at
       * `max(authored, 10 / scale)` world px. Present only on a narrow plan the
       * host opted into (`narrowTwoUp`); a wide or one-column drawing carries
       * none, so its painters keep the authored sizes byte for byte.
       */
      readonly narrowTypography?: import("./narrowTypography.js").NarrowTypography;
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
