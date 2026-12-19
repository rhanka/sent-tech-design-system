import type { ExplorerGap } from "@sentropic/diagram-core";

export const coverageStyles = {
  "not-covered": { glyph:"─┤ ├─", label:"Not covered", ink:"var(--st-semantic-feedback-error,#b91c1c)" },
  partial: { glyph:"····", label:"Partial", ink:"var(--st-semantic-text-secondary,#475569)" },
  "source-gap": { glyph:"/// ?", label:"Missing source", ink:"var(--coverage-unknown,#854d0e)" },
  "n-a": { glyph:"—", label:"Not applicable", ink:"var(--st-semantic-text-secondary,#475569)" },
};

export function coverageLabel(status: ExplorerGap["status"], locale = "en") {
  return locale === "fr" ? {
    "not-covered":"Non couvert", partial:"Partiel", "source-gap":"Source manquante", "n-a":"Sans objet",
  }[status] : coverageStyles[status].label;
}

export interface LineageCoverage { status: ExplorerGap["status"]; count: number; spansLevels: boolean }
export function lineageCoverage(gaps: readonly ExplorerGap[], owner: "link" | "entity" = "link"): LineageCoverage[] {
  const totals = new Map<string,LineageCoverage>();
  for (const { status, fromLevel, toLevel } of gaps) {
    // Keep the within-level witness even if the same link also needs a break.
    const key = owner === "link" && status === "not-covered" && fromLevel === toLevel ? "within" : status;
    const item = totals.get(key) ?? { status,count:0,spansLevels:false };
    item.count++;
    item.spansLevels ||= fromLevel !== toLevel;
    totals.set(key,item);
  }
  return [...totals.values()];
}
