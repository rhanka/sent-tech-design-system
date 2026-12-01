// Pinned manifest for preact-htm.v1 (L1a contract, L1b export lists).
// Enumerates exact specifiers and exported names admitted for preact-htm.v1.
// The DS names resolve to the real @sentropic/design-system-preact build and
// the dataviz names to the real @sentropic/dataviz-preact build staged in the
// private pack. Engine lots complete the export lists of the unshipped profiles.

export interface ManifestEntry {
  specifier: string;
  exports: readonly string[];
}

export const PREACT_HTM_MANIFEST: readonly ManifestEntry[] = [
  { specifier: "@preact/signals", exports: ["signal"] },
  // The dataviz names exist in @sentropic/dataviz-preact and the DS names in
  // @sentropic/design-system-preact; the pack stages the real built modules.
  { specifier: "@sentropic/dataviz-preact", exports: ["ScoreCard", "createDashboardStore"] },
  { specifier: "@sentropic/design-system-preact", exports: ["Badge", "Button", "DataTable", "KpiCard"] },
  { specifier: "htm", exports: ["default"] },
  { specifier: "preact", exports: ["h"] },
];

const BY_SPECIFIER = new Map(PREACT_HTM_MANIFEST.map((entry) => [entry.specifier, entry] as const));

export function manifestExports(specifier: string): readonly string[] | undefined {
  return BY_SPECIFIER.get(specifier)?.exports;
}

export function manifestSpecifiers(): readonly string[] {
  return PREACT_HTM_MANIFEST.map((entry) => entry.specifier);
}
