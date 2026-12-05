import type { CitationAnchor, CitationLocator, ResolvedCitation, SourceBodyKind } from "./contract.js";
import type { CitedSourceRef } from "./types.js";

/** 0.2.0 modality, else the locator's file suffix, to the §2 body kind. Anything else has no anchor. */
const BODY_KINDS: Record<string, SourceBodyKind> = {
  ...{ pdf: "pdf", markdown: "markdown", md: "markdown", "plain-text": "text", txt: "text" },
  ...{ docx: "docx", web: "html", html: "html", htm: "html" },
};
const defined = <T>(members: object): T =>
  Object.fromEntries(Object.entries(members).filter(([, value]) => value !== undefined)) as T;

/**
 * Maps a 0.2.0 `CitedSourceRef` to a §2.3 `ResolvedCitation`. Pure and
 * deterministic. The caller supplies `citationId`: the DS never derives it.
 * `sourceId` is the ref's document locator (rawRef, else sourceUrl, else docSha),
 * or null when it has none. A ref carries no grounding result, so the evidence
 * is "unverified".
 */
export function citedSourceRefToResolvedCitation(ref: CitedSourceRef, citationId: string): ResolvedCitation {
  const sourceId = ref.rawRef ?? ref.sourceUrl ?? ref.docSha ?? null;
  const { page, section, paragraph_id, bbox } = ref;
  const kind = sourceId === null ? undefined : BODY_KINDS[ref.modality ?? /\.(\w+)$/.exec(sourceId)?.[1]?.toLowerCase() ?? ""];
  const exact = ref.excerpt ?? ref.citation;
  const quote = exact === undefined ? undefined : { exact };
  const anchor =
    kind === "pdf" ? { kind, page, bbox: ref.region ?? bbox, quote }
    : kind === "docx" ? { kind, quote } // paragraph_id is Engram's "p<N>", never a w14:paraId (§2.4)
    : { kind, quote, section, paragraphId: paragraph_id };
  return {
    citationId,
    locatorKey: [sourceId ?? "", page ?? "", section ?? "", paragraph_id ?? ""].join("|"),
    locator: defined<CitationLocator>({ source_file: sourceId ?? "", page, section, paragraph_id, bbox }),
    sourceId,
    citedAnchor: kind === undefined ? null : defined<CitationAnchor>(anchor),
    evidence: { grounding: "unverified" },
  };
}
