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
  // Legacy documents number levels in author order. Explicit IDs travel
  // with the lane, even when an optional level changes the display order.
  const byLevel = new Map<number,number>();
  lineage?.lanes.forEach((lane,i) => {
    const id = lane.levelId ?? i+1;
    byLevel.set(id, byLevel.has(id) ? 0 : i+1);
  });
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
      // An entity can own either end. Keep the producer's order in the
      // record. Both ends of a link declaration must lie within its span.
      const low = to ? Math.min(from,to) : from;
      const high = to ? Math.max(from,to) : from;
      const start = byLevel.get(gap.fromLevel), end = byLevel.get(gap.toLevel);
      if (!start || (link && (start < low || start > high))) {
        report("bad-gap",here+"/fromLevel","Gap omitted. Check the starting level against the available levels.");
        continue;
      }
      if (!end || (link && (end < low || end > high))) {
        report("bad-gap",here+"/toLevel","Gap omitted. Check the ending level against the available levels.");
        continue;
      }
      if (!link && start !== from && end !== from) {
        report("bad-gap",here+"/fromLevel","Gap omitted. One endpoint must match the entity's level.");
        continue;
      }
    }
    const index = link ? result.links : result.entities;
    (index[gap.ref] ??= []).push(gap);
  }
  if (value.gaps.length && !Object.keys(result.entities).length && !Object.keys(result.links).length) return result;
  result.manifest = { documentSha256:source.documentSha256, contract:value.contract };
  return result;
}
