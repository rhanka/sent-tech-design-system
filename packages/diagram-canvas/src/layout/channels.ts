import { DIAGRAM_SCENE_SPACING as spacing } from './spacing.generated.js';
/** Flow-sized channels. All dimensions are world px, independent of the viewport. */
import type { LayoutMetrics } from './types.js';
export interface ChannelMetrics {
  readonly gapMin: number;
  readonly gapBase: number;
  readonly trackSpacing: number;
  readonly labelBand: number;
  readonly gapMax: number;
}
export function channelMetrics(metrics: Partial<LayoutMetrics>, horizontal: boolean): ChannelMetrics {
  return {
    gapMin: (horizontal ? metrics.gapMin : metrics.gapMinBlock) ?? (horizontal ? spacing.gapMin : spacing.gapMinBlock),
    gapBase: (horizontal ? metrics.gapBase : metrics.gapBaseBlock) ?? (horizontal ? spacing.gapBase : spacing.gapBaseBlock),
    trackSpacing: (horizontal ? metrics.trackSpacing : metrics.trackSpacingBlock) ?? (horizontal ? spacing.trackSpacing : spacing.trackSpacingBlock),
    labelBand: metrics.labelBand ?? spacing.labelBand,
    gapMax: (horizontal ? metrics.gapInlineMax : metrics.gapBlockMax) ?? metrics.gapMax ?? spacing.gapMax,
  };
}
/**
 * Flow-sized gap for leaf-card channels (`!zone`). Sibling-zone gutters
 * (`zone === true`, REQ-R7-14) bypass this helper and stay fixed at `zoneGutter`.
 */
export function channelGap(n: number, labelled: boolean, metrics: ChannelMetrics): number {
  return n === 0 ? metrics.gapMin : Math.min(metrics.gapMax,
    Math.max(metrics.gapMin, metrics.gapBase + n * metrics.trackSpacing + (labelled ? metrics.labelBand : 0)));
}
/** Maximum number of parallel longitudinal tracks a gutter of width `gap` holds at `routeSpacing` with `borderClearance` on both sides. */
export function channelCapacity(
  gap: number,
  routeSpacing: number = spacing.routeSpacing,
  borderClearance: number = spacing.routeBorderClearance,
): number {
  const usable = gap - 2 * borderClearance;
  if (usable < 0) return 0;
  if (!(routeSpacing > 0)) return 1;
  return Math.floor(usable / routeSpacing) + 1;
}
/**
 * hf-narrow r7 (design §1): tracks a *narrow corridor* of `width` holds.
 *
 * A phone level reserves its own corridors beside and between its columns
 * (`narrowCorridors.ts`) and asks this helper how many parallel lanes a fixed
 * gutter of that width can serve. It is the nominal `channelCapacity` reading
 * with the router's own tokens, so a narrow corridor is never wider than the
 * spacing it holds; the R7 zone gutter and the desktop channels are untouched.
 */
export function narrowChannelCapacity(
  width: number,
  routeSpacing: number = spacing.routeSpacing,
  borderClearance: number = spacing.routeBorderClearance,
): number {
  return channelCapacity(width, routeSpacing, borderClearance);
}
export interface LayoutChannel {
  readonly id: string;
  /** Axis of the gap (horizontal gap separates columns). */
  readonly axis: 'horizontal' | 'vertical';
  readonly edges: readonly string[];
  readonly strips: readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[];
  readonly n: number;
  readonly labelled: boolean;
  readonly gap: number;
  readonly expected: number;
  /** Parallel longitudinal track capacity of this gutter at current spacing tokens (DE-2). */
  readonly capacity?: number;
  /** True when this gutter separates sibling zones (governed by `zoneGutter`, DE-2 ask 3). */
  readonly zone?: boolean;
}
