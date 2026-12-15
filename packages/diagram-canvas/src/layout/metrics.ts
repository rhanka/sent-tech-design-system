/**
 * The layout engine's metric defaults, in a leaf module of their own (hf-narrow
 * L6e).
 *
 * L6d made `layout/measured.ts` import the painter's `resolveSceneAtPaintZoom`
 * so the readability gate and the frame fit price the same ink, and
 * `presentation/diagramSceneModel.ts` keeps importing the layout engine to lay
 * a scene out. The two modules now form a cycle, which the ESM graph tolerates
 * at build time but not always at module-eval time — and `DEFAULT_LAYOUT_METRICS`
 * was one of the bindings that could be read before it was initialised
 * (`Cannot read properties of undefined (reading 'labelMargin')` at
 * `resolveSceneAtZoom`, L6d §6).
 *
 * Keeping the default here — one `const`, no import beyond the generated
 * spacing literals — puts it outside any cycle: both sides import this module
 * directly, and it is always evaluated first. `layout/types.ts` still re-exports
 * it, so the public API is unchanged.
 */
import { DIAGRAM_SCENE_SPACING as spacing } from "./spacing.generated.js";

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
