import { ARCHIMATE_GAP } from "../../diagram-canvas/src/layout/archimateGeometry.ts"
import { DEFAULT_ZONE_GUTTER } from "../../diagram-canvas/src/layout/types.ts"
import { CARD_GAP_LIMIT, WIDE_RATIO } from "./drawing-geometry.js"

const rowsOnly = grid => !grid.stage_columns && !grid.cells && !grid.peripheral_columns?.length

/**
 * A grid that only lists rows gives the reading order of a drawing, not its
 * shape. On a wide screen the layout engine then chooses the columns itself.
 * A grid with authored columns keeps its arrangement.
 */
export function wideHints(hints) {
  const grids = hints?.composition?.grids
  if (!grids || Object.keys(hints.composition.stacks ?? {}).length || !Object.values(grids).every(rowsOnly)) return hints
  const { composition: _grid, ...rest } = hints
  const orders = Object.entries(grids).map(([scope, grid]) => [scope, grid.transverse_bands.flatMap(band => band.items)])
  const { root = [], ...ordering } = Object.fromEntries(orders)
  return { ...rest, rootOrder: root, ordering: { ...ordering, ...rest.ordering } }
}

/**
 * Gaps to try, tightest first. Link labels are wide and low, so only the gap
 * between columns grows; the gap between rows never exceeds the card limit.
 */
export function spacings({ archimate, cardHeight }) {
  const inline = archimate ? ARCHIMATE_GAP : DEFAULT_ZONE_GUTTER
  const block = archimate ? [inline, Math.floor(cardHeight * CARD_GAP_LIMIT)] : [inline]
  return [1, 1.5, 2, 2.5, 3, 3.5].flatMap(factor => block.map(rows => ({ columns: inline * factor, rows })))
}

export function spacingMetrics({ columns, rows }, archimate) {
  return {
    rowGapInline: columns, gapInlineMax: columns, zoneGutterInline: columns,
    ...(archimate && { rowGapBlock: rows, gapBlockMax: rows, zoneGutter: rows, zoneGutterMin: Math.min(rows, ARCHIMATE_GAP) }),
  }
}

/** Zero for a drawing that meets every rule. Broken drawings always rank last. */
export function frameCost({ problems, shape }, wide) {
  const { ratio, gap, cards, crowded } = shape
  const [low, high] = WIDE_RATIO
  const outside = !wide || cards < 4 ? 0 : Math.max(0, low / ratio - 1, ratio / high - 1)
  return problems.length * 1000 + Math.max(0, gap - CARD_GAP_LIMIT) * 100 + outside * 100 + crowded.length
}
