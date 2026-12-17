import { canonicalBytes } from "../sha256.js";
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
  const { value, diagnostics, origins, gapsSha256 } = readCompanion(input,true);
  const report = reporter(diagnostics,"gaps");
  const result: ExplorerGapJoin = { diagnostics, entities:Object.create(null), links:Object.create(null) };
  if (!value) return result;
  const expected = { documentSha256:source.documentSha256, contract:value.contract };
  let matches = false;
  try {
    matches = canonicalBytes(manifest) === canonicalBytes(expected);
  } catch { /* An absent or non-data binding cannot authorize a join. */ }
  if (!source.document || !source.documentSha256 || !matches || value.contract.gapsSha256 !== gapsSha256) {
    report("gap-revision","/contract","Supply the companion and header for this exact source revision.");
    return result;
  }
  const { lineage } = source.document;
  const ambiguous = new Set(source.ambiguousGapRefs);
  const ranks = new Map(lineage?.lanes.map((lane,i) => [lane.id,i+1]));
  const entities = new Map(source.inspector.map(({entity,laneId}) => [entity.id,laneId ? ranks.get(laneId) : undefined]));
  const links = new Map(lineage?.links.map(link => [link.id,link]));
  const ids = new Set<string>();
  for (const gap of value.gaps) {
    const here = origins.get(gap)!;
    if (ids.has(gap.id)) {
      report("duplicate-id",here+"/id","Gap omitted. Supply a unique gap identifier.");
      continue;
    }
    ids.add(gap.id);
    if (ambiguous.has(gap.ref) || entities.has(gap.ref) === links.has(gap.ref)) {
      report("bad-gap",here+"/ref","Gap omitted. Choose one unambiguous element or link.");
      continue;
    }
    const link = links.get(gap.ref);
    if (lineage) {
      const from = entities.get(link?.fromId ?? gap.ref);
      const to = link ? entities.get(link.toId) : undefined;
      if (!from || (link && (!to || ambiguous.has(link.fromId) || ambiguous.has(link.toId)))) {
        report("bad-gap",here+"/ref","Gap omitted. Choose a target with unambiguous levels.");
        continue;
      }
      // A node owns its starting level. A link can carry a declaration
      // anywhere within its span, including one level in either direction.
      const low = to ? Math.min(from,to) : from;
      const high = to ? Math.max(from,to) : from;
      if (gap.fromLevel < low || gap.fromLevel > high) {
        report("bad-gap",here+"/fromLevel","Gap omitted. Check the starting level against its owner.");
        continue;
      }
      if (gap.toLevel > lineage.lanes.length || (link && (gap.toLevel < low || gap.toLevel > high))) {
        report("bad-gap",here+"/toLevel","Gap omitted. Check the ending level against the available levels.");
        continue;
      }
    }
    const index = link ? result.links : result.entities;
    (index[gap.ref] ??= []).push(gap);
  }
  result.manifest = { documentSha256:source.documentSha256, contract:value.contract };
  return result;
}
