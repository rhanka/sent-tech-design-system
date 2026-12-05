export { cases, expectedLegendAnchor, expectedLegendStyles } from './scenes.js';
export function fixture(name: string): Record<string, unknown>;
export function expectedRelations(name: string): { occurrence: string; ends: string[] }[] | null;
