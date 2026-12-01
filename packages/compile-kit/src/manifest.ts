// Synthetic pinned manifest for contract-only L1a tests.
// Enumerates exact specifiers and exported names admitted for preact-htm.v1.
// Engine lots complete the export lists of the unshipped profiles.

export interface ManifestEntry {
  specifier: string;
  exports: readonly string[];
}

export const PREACT_HTM_MANIFEST: readonly ManifestEntry[] = [
  { specifier: "@preact/signals", exports: ["signal"] },
  { specifier: "@sentropic/dataviz-preact", exports: ["DataTable", "KpiCard"] },
  { specifier: "@sentropic/design-system-preact", exports: ["Badge", "Button"] },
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
