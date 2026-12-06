export const cases: readonly string[];
export const viewportCases: readonly { readonly viewport: { readonly width: number; readonly height: number }; readonly scenes: readonly string[] }[];
export function expectedLegendStyles(name: string): string[] | null;
export function expectedLegendAnchor(name: string, viewportWidth: number): string | null;
export function foldTargets(name: string): string[];
export function expectedVisibleCounts(name: string): { minNodes: number; expectEdges: boolean; expectLabels: boolean };
