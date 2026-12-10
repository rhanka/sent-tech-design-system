/**
 * hf-narrow Fix-3: the host-side phone gates of `DiagramSceneFigure`.
 *
 * Mirrors of the `@sentropic/diagram-canvas` helpers of the same names. This
 * package pins a published canvas release that predates them, so the host
 * keeps its own copy; `diagramNarrowGate.test.ts` holds both to the same
 * answers until the pin moves to a canvas release that exports them.
 */
import type { LayoutHints } from '@sentropic/diagram-canvas';

/**
 * Below this figure width, in CSS px, the scene figure header stacks the
 * title on its own full-width row above the camera controls. Read against
 * the measured frame width (`data-header="stacked"`), not the viewport.
 */
export const NARROW_HEADER_MAX_WIDTH = 599;

/** Whether a measured figure width stacks the header. */
export function isNarrowHeaderWidth(width: number): boolean {
    return width > 0 && width <= NARROW_HEADER_MAX_WIDTH;
}

/**
 * Whether the host forwards a narrow frame width to the engine for these
 * hints. A scene without a composition always does. A composed scene does
 * only without a peripheral column on the root grid, without a child grid of
 * several stage columns and without a `row` stack; other compositions keep
 * their nominal layout and pan.
 */
export function forwardsNarrowLayoutWidth(hints: LayoutHints | undefined): boolean {
    const composition = hints?.composition;
    if (composition === undefined) return true;
    if ((composition.grids.root.peripheral_columns?.length ?? 0) > 0) return false;
    for (const [scope, grid] of Object.entries(composition.grids)) {
        if (scope !== 'root' && Array.isArray(grid?.stage_columns) && grid.stage_columns.length > 1) return false;
    }
    return !Object.values(composition.stacks).some((stack) => stack?.axis === 'row');
}
