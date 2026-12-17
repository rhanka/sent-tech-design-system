import type { ExplorerGap } from "@sentropic/diagram-core";

export const coverageStyles = {
  "not-covered": { glyph:"─┤ ├─", label:"Not covered", ink:"var(--st-semantic-feedback-error,#b91c1c)" },
  partial: { glyph:"····", label:"Partial", ink:"var(--st-semantic-text-secondary,#475569)" },
  "source-gap": { glyph:"/// ?", label:"Missing source", ink:"var(--coverage-unknown,#854d0e)" },
  "n-a": { glyph:"—", label:"Not applicable", ink:"var(--st-semantic-text-secondary,#475569)" },
};

export interface LineageCoverage { status: ExplorerGap["status"]; count: number }
export function lineageCoverage(gaps: readonly ExplorerGap[]): LineageCoverage[] {
  const counts = new Map<ExplorerGap["status"],number>();
  for (const { status } of gaps) counts.set(status,(counts.get(status) ?? 0)+1);
  return Array.from(counts,([status,count]) => ({status,count}));
}
