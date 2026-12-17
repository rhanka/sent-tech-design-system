import { canonicalBytes, digestOfPreimage } from "../sha256.js";
import type { ExplorerConversion } from "./convert.js";
import { reporter, type ExplorerDiagnostic } from "./diagnostics.js";
import { readCompanion } from "./shape.js";
import type { ExplorerGapHeader, ExplorerGap } from "./types.generated.js";

/** Persist alongside the source at generation time. Never derive this from
 * the incoming companion at read time. The v1 document itself stays closed. */
export interface ExplorerGapManifest {
  documentSha256: string;
  contract: ExplorerGapHeader;
}
export interface ExplorerGapJoin {
  diagnostics: ExplorerDiagnostic[];
  entities: Record<string,ExplorerGap[]>;
  links: Record<string,ExplorerGap[]>;
  manifest?: ExplorerGapManifest;
}

export function joinExplorerGaps(source: ExplorerConversion, input: unknown, manifest: unknown): ExplorerGapJoin {
  const { value, diagnostics, origins } = readCompanion(input);
  const report = reporter(diagnostics,"gaps");
  const result: ExplorerGapJoin = { diagnostics, entities:Object.create(null), links:Object.create(null) };
  if (!value) return result;
  const expected = { documentSha256:source.documentSha256, contract:value.contract };
  let matches = false;
  try {
    matches = canonicalBytes(manifest) === canonicalBytes(expected);
  } catch { /* An absent or non-data binding cannot authorize a join. */ }
  const lineage = source.document?.lineage;
  if (!lineage || !source.documentSha256 || !matches ||
      value.contract.gapsSha256 !== digestOfPreimage(value.gaps) ||
      source.diagnostics.some(d => d.source === "schema" || d.code === "duplicate-id")) {
    report("gap-revision","/contract","Supply the companion and header for this exact source revision.");
    return result;
  }
  const entities = new Set(source.document!.entities.map(e => e.id));
  const links = new Set(lineage.links.map(l => l.id));
  const ids = new Set<string>();
  for (const gap of value.gaps) {
    const here = origins.get(gap)!;
    if (ids.has(gap.id)) {
      report("duplicate-id",here+"/id","Gap omitted. Supply a unique gap identifier.");
      continue;
    }
    ids.add(gap.id);
    if (entities.has(gap.ref) === links.has(gap.ref)) {
      report("bad-gap",here+"/ref","Gap omitted. Choose one unambiguous element or link.");
      continue;
    }
    const index = entities.has(gap.ref) ? result.entities : result.links;
    (index[gap.ref] ??= []).push(gap);
  }
  result.manifest = { documentSha256:source.documentSha256, contract:value.contract };
  return result;
}
