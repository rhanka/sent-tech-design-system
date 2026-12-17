import type { ExplorerGap } from "@sentropic/diagram-core";

export const coverageStyles = {
  "not-covered": { glyph:"─┤ ├─", label:"Not covered", ink:"var(--st-semantic-feedback-error,#b91c1c)" },
  partial: { glyph:"····", label:"Partial", ink:"var(--st-semantic-text-secondary,#475569)" },
  "source-gap": { glyph:"/// ?", label:"Missing source", ink:"var(--coverage-unknown,#854d0e)" },
  "n-a": { glyph:"—", label:"Not applicable", ink:"var(--st-semantic-text-secondary,#475569)" },
};

export interface LineageCoverage { status: ExplorerGap["status"]; count: number; spansLevels: boolean }
export function lineageCoverage(gaps: readonly ExplorerGap[]): LineageCoverage[] {
  const totals = new Map<ExplorerGap["status"],LineageCoverage>();
  for (const { status, fromLevel, toLevel } of gaps) {
    const item = totals.get(status) ?? { status,count:0,spansLevels:false };
    item.count++;
    item.spansLevels ||= fromLevel !== toLevel;
    totals.set(status,item);
  }
  return [...totals.values()];
}
