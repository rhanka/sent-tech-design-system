import { convertOntologyExplorer, joinExplorerGaps, ONTOLOGY_EXPLORER_SHA256 } from "@sentropic/diagram-core";

export {
  digestOfPreimage,
  type ExplorerConversion,
  type ExplorerGapJoin,
  type ExplorerCode,
  type ExplorerDiagnostic,
  type ExplorerGap,
  type ExplorerGapManifest,
  type NormalizedExplorerAttribute,
  type NormalizedExplorerEntity,
  type NormalizedExplorerLineage,
} from "@sentropic/diagram-core";

/** Bind stored gaps to the same source revision used for the drawing and inspector. */
export function readExplorerSource(input: unknown, gaps?: unknown, gapManifest?: unknown) {
  const source = convertOntologyExplorer(input, { recover: true });
  const joined = gaps === undefined ? undefined : joinExplorerGaps(source, gaps, gapManifest);
  const { document, diagnostics, inspector, sourcePaths, documentSha256 } = source;
  const revision = {
    schemaSha256: ONTOLOGY_EXPLORER_SHA256,
    documentSha256,
    ...(joined?.manifest ? { contract: joined.manifest.contract } : {}),
  };
  return { source, document, diagnostics, inspector, sourcePaths, joined, revision };
}
