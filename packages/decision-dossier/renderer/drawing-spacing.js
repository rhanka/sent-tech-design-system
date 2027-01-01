import { ARCHIMATE_GAP, ARCHIMATE_ZONE_PADDING } from "../../diagram-canvas/src/layout/archimateGeometry.ts"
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
  const factors = [1, 1.5, 2, 2.5, 3, 3.5, 4]
  const search = blocks => factors.flatMap(factor => blocks.map(block => ({ columns: inline * factor, ...block })))
  const room = Math.floor(cardHeight * CARD_GAP_LIMIT)
  const usual = search([{ rows: Math.floor(room * (archimate ? 0.65 : 0.75)) }, { rows: room - 3 }])
  // The padding and title of an ArchiMate zone already keep its cards away from the next row.
  return archimate ? [...usual, ...search([{ rows: room - ARCHIMATE_ZONE_PADDING.bottom, zones: 24 }])] : usual
}

export function spacingMetrics({ columns, rows, zones = rows }) {
  return {
    // Two links side by side leave room for the label of one of them.
    routeSpacing: 36,
    rowGapInline: columns, gapInlineMax: columns, zoneGutterInline: columns,
    rowGapBlock: rows, gapBlockMax: rows, zoneGutter: zones, zoneGutterMin: zones,
  }
}

/** Prefer a valid drawing with readable labels, compact rows and a wide aspect. */
export function frameCost({ problems, shape, smallLabels }, wide) {
  const { ratio, gap, cards, crowded } = shape
  const [low, high] = WIDE_RATIO
  const outside = !wide || cards < 4 ? 0 : Math.max(0, low / ratio - 1, ratio / high - 1)
  return problems.length * 1e6 + (smallLabels ?? 0) * 1e5 + Math.max(0, gap - CARD_GAP_LIMIT) * 1e4 + outside * 1e3 + crowded.length
}
