import { describe, expect, it } from 'vitest';
import * as canvas from '@sentropic/diagram-canvas';
import type { LayoutHints } from '@sentropic/diagram-canvas';
import { forwardsNarrowLayoutWidth, isNarrowHeaderWidth, NARROW_HEADER_MAX_WIDTH } from './diagramNarrowGate.js';

// The host mirrors must answer like the workspace canvas helpers they stand in
// for until this package pins a canvas release that exports them.
const z = (id: string) => `occ:${id}`;
const root = { stage_columns: ['a', 'b'], transverse_bands: [{ id: 'b0', items: [z('z1'), z('z2')] }] };
const composed = (composition: Record<string, unknown>) =>
    ({ composition: { stacks: {}, aspect: 'free', fanIn: 'separate', fanOut: 'separate', legend: 'host', ...composition } }) as unknown as LayoutHints;
const HINTS: readonly (LayoutHints | undefined)[] = [
    undefined,
    {} as LayoutHints,
    composed({ grids: { root } }),
    composed({ grids: { root: { ...root, peripheral_columns: [{ id: 'p', side: 'start', items: [z('z3')] }] } } }),
    composed({ grids: { root: { ...root, peripheral_columns: [] } } }),
    composed({ grids: { root, [z('z1')]: { stage_columns: ['x', 'y'], transverse_bands: [] } } }),
    composed({ grids: { root, [z('z1')]: { stage_columns: ['x'], transverse_bands: [] } } }),
    composed({ grids: { root, [z('z1')]: { stage_columns: 'inherit', transverse_bands: [] } } }),
    composed({ grids: { root }, stacks: { [z('z1')]: { axis: 'row' } } }),
    composed({ grids: { root }, stacks: { [z('z1')]: { axis: 'column' } } }),
];

describe('diagramNarrowGate (hf-narrow Fix-3 host mirrors)', () => {
    it('forwards the narrow width exactly where the canvas gate does', () => {
        const engine = (canvas as unknown as { forwardsNarrowLayoutWidth: (hints: LayoutHints | undefined) => boolean }).forwardsNarrowLayoutWidth;
        expect(typeof engine).toBe('function');
        expect(HINTS.map(forwardsNarrowLayoutWidth)).toEqual(HINTS.map(engine));
        expect(HINTS.map(forwardsNarrowLayoutWidth)).toEqual([true, true, true, false, true, false, true, true, false, true]);
    });

    it('stacks the header below the same figure width as the canvas', () => {
        const engine = canvas as unknown as { NARROW_HEADER_MAX_WIDTH: number; isNarrowHeaderWidth: (width: number) => boolean };
        expect(NARROW_HEADER_MAX_WIDTH).toBe(engine.NARROW_HEADER_MAX_WIDTH);
        for (const width of [0, 1, 320, 390, 599, 600, 1440]) expect(isNarrowHeaderWidth(width)).toBe(engine.isNarrowHeaderWidth(width));
    });
});
