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
 * Column names that no card starts in are blank steps: the author places the
 * cards on a ruler, as in the r11 reference. Steps and rows then keep the
 * distances of that reference, in world units, whatever room they leave empty.
 */
const RULER = { columns: 226, rows: 438, gutter: 226 }

export function onRuler(hints) {
  const grid = hints?.composition?.grids.root
  const starts = new Set(Object.values(grid?.cells ?? {}).map(cell => cell.column))
  return Array.isArray(grid?.stage_columns) && grid.stage_columns.some(column => !starts.has(column))
}

/**
 * Gaps to try, tightest first. Link labels are wide and low, so only the gap
 * between columns grows; the gap between rows never exceeds the card limit.
 */
export function spacings({ archimate, cardHeight, ruler }) {
  if (ruler) return [RULER]
  const inline = archimate ? ARCHIMATE_GAP : DEFAULT_ZONE_GUTTER
  const factors = [1, 1.5, 2, 2.5, 3, 3.5, 4]
  const search = blocks => factors.flatMap(factor => blocks.map(block => ({ columns: inline * factor, ...block })))
  const room = Math.floor(cardHeight * CARD_GAP_LIMIT)
  const usual = search([{ rows: inline }, { rows: room - 1 }])
  // The padding and title of an ArchiMate zone already keep its cards away from the next row.
  return archimate ? [...usual, ...search([{ rows: room - ARCHIMATE_ZONE_PADDING.bottom }, { rows: 48 }, { rows: inline, zones: 24 }])] : usual
}

export function spacingMetrics({ columns, rows, zones = rows, gutter = Math.max(columns, rows) }, archimate) {
  return {
    // Two links side by side leave room for the label of one of them.
    routeSpacing: 36,
    rowGapInline: columns, gapInlineMax: columns, zoneGutterInline: gutter,
    // The tightest generic spacing keeps the row gap the engine gives to its cards.
    ...((archimate || rows > DEFAULT_ZONE_GUTTER) && { rowGapBlock: rows, gapBlockMax: rows, zoneGutter: zones }),
    ...(archimate && { zoneGutterMin: Math.min(zones, ARCHIMATE_GAP) }),
  }
}

/** Zero for a drawing that meets every rule. In order: links and labels hold, the ratio, room around labels, room between rows. */
export function frameCost({ problems, shape }, wide) {
  const { ratio, gap, cards, crowded } = shape
  const [low, high] = WIDE_RATIO
  const outside = !wide || cards < 4 ? 0 : Math.max(0, low / ratio - 1, ratio / high - 1)
  return problems.length * 1e6 + outside * 1e4 + crowded.length * 100 + Math.max(0, gap - CARD_GAP_LIMIT) * 10
}
