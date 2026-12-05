/**
 * Data contract of the cited-source viewer: DESIGN cited-viewer §2.1 to §2.5 and
 * the evidence record of §2.6, frozen after two Engram-side review passes. That
 * section holds the meaning and the source of every field. Engram produces
 * these shapes; nothing here is imported from it. Types only.
 */
/** 64 lowercase hex characters, no prefix. */
export type Sha256Hex = string;
export type SourceBodyKind = "pdf" | "markdown" | "text" | "html" | "docx";
export type ProvenanceCarrier = "prep-json" | "ocr-json" | "frontmatter" | "origin-json";

/** One rung of the chain: a stored file, or the address a file was acquired from. */
export interface SourceArtifact {
  artifactId: string;
  role: "original" | "conversion";
  /** "url" is a terminal link-out rung, never rendered. */
  linkKind: "file" | "url";
  /** `kind` and `mediaType` are null only when linkKind is "url". */
  kind: SourceBodyKind | null;
  mediaType: string | null;
  /** null = digest not checked by Engram; the frame shows "unverified". */
  sha256: Sha256Hex | null;
  byteLength: number | null;
  displayLabel: string;
  /** false = breadcrumb only; the resolver is never called for this artifact. */
  available: boolean;
  /** Bundle-relative, never an absolute path; null for an out-of-root or "url" rung. */
  locator: string | null;
  carrier?: ProvenanceCarrier;
  /** "Open" target, or null to hide the link. Always null for html or when unavailable. */
  openHref: string | null;
  /** Display only. The DS never fetches it. */
  sourceUrl?: string;
  capturedAt?: string;
}
/** Original → conversion chain for one source, ordered from the original. */
export interface SourceProvenance {
  sourceId: string;
  chain: SourceArtifact[];
  citedArtifactId: string;
  /** Always names an artifact with `available` true. */
  displayArtifactId: string;
  originalAvailable: boolean;
}

export type ResolveSource = (artifact: SourceArtifact, signal: AbortSignal) => Promise<SourcePayload>;
export interface PdfPayload { kind: "pdf"; bytes: Uint8Array }
export interface MarkdownPayload { kind: "markdown" | "text"; text: string }
export interface DocxPayload { kind: "docx"; bytes: Uint8Array }
export interface HtmlPayload {
  kind: "html";
  /** The captured file, or with `projection` the UTF-8 bytes of that projection. */
  bytes: Uint8Array;
  projection?: { name: "engram.html.sanitized"; version: "1" };
  charset?: string;
  /** Engram's prose projection; HtmlAnchor.span indexes this string. */
  plainText?: string;
  /** Verbatim JSON-LD script bodies in source order; HtmlAnchor.jsonLd indexes this array. */
  jsonLdBlocks?: readonly string[];
  truncated?: boolean;
  /** Captured sub-resources keyed by the URL as written in the page. Raster types only. */
  assets?: Record<string, { mediaType: "image/png" | "image/jpeg" | "image/gif" | "image/webp"; bytes: Uint8Array }>;
}
export type SourcePayload = PdfPayload | MarkdownPayload | HtmlPayload | DocxPayload;
/** Failure the resolver may throw. A size or archive refusal is "unsupported". */
export interface SourceUnavailable {
  code: "missing" | "corrupt" | "digest-mismatch" | "unsupported" | "aborted";
  message: string;
}

/** The parts Engram's citationKey() joins. */
export interface CitationLocator {
  source_file: string;
  page?: number | string;
  section?: string;
  paragraph_id?: string;
  bbox?: [number, number, number, number];
}
export interface ResolvedCitation {
  /** Unique within the bundle and opaque: the DS never derives or parses it. */
  citationId: string;
  /** Compared by equality only. NOT unique: never a list key or a selection id. */
  locatorKey: string;
  locator: CitationLocator;
  /** null for a claim Engram could not ground. */
  sourceId: string | null;
  /** null when sourceId is null, and for a citation that carries a locator only. */
  citedAnchor: CitationAnchor | null;
  /** Anchor in the displayed original, when Engram resolved the hop itself. */
  displayAnchor?: CitationAnchor;
  evidence: CitationEvidence;
  groupId?: string;
}

/** The quote with its context is the authority; a numeric span is only a hint. */
export interface TextQuoteSelector { exact: string; prefix?: string; suffix?: string; segments?: string[] }
/** Half-open UTF-16 interval in a named text projection of one artifact. */
export interface TextSpan {
  projection: { name: string; version: string; artifactSha256: Sha256Hex };
  start: number;
  end: number;
}
export interface PdfAnchor {
  kind: "pdf";
  /** 1-based. */
  page?: number;
  /** Normalized top-left page fractions [x0, y0, x1, y1]. */
  bbox?: [number, number, number, number];
  quote?: TextQuoteSelector;
  span?: TextSpan;
}
export interface MarkdownAnchor {
  kind: "markdown" | "text";
  quote?: TextQuoteSelector;
  span?: TextSpan;
  section?: string;
  paragraphId?: string;
}
export interface HtmlAnchor {
  kind: "html";
  quote?: TextQuoteSelector;
  /** Offsets in HtmlPayload.plainText. */
  span?: TextSpan;
  /** UTF-16 offsets in HtmlPayload.jsonLdBlocks[blockIndex]. */
  jsonLd?: { blockIndex: number; start: number; end: number };
  section?: string;
  paragraphId?: string;
}
export interface DocxAnchor {
  kind: "docx";
  quote?: TextQuoteSelector;
  part?: string;
  /** w14:paraId read from the OOXML, never Engram's "p<N>" unit index. */
  paragraphId?: string;
  /** 0-based within the part. */
  paragraphOrdinal?: number;
}
export type CitationAnchor = PdfAnchor | MarkdownAnchor | HtmlAnchor | DocxAnchor;

export type LocationStatus = "located" | "partial" | "ambiguous" | "unlocated" | "not-displayed";
/** Where the DS put the mark. Display information: it never changes Engram's grounding. */
export interface HighlightReport {
  citationId: string;
  artifactId: string;
  status: LocationStatus;
  method: "bbox" | "span" | "quote-context" | null;
  rects?: { page: number; box: [number, number, number, number] }[];
  range?: { start: number; end: number };
  segmentsLocated?: number;
  segmentsTotal?: number;
  undisplayedRuns?: number;
  omittedImages?: number;
}

export type CitationMatcher =
  | "label" | "alias" | "surname" | "reference-marker" | "acronym" | "content-word" | "image-context";
export interface CitationEvidence {
  /** Engram's result. The DS shows it and never recomputes it. */
  grounding: "verbatim" | "matched-terms" | "metadata-only" | "unverified";
  /** When present, the DS shows it in place of `grounding`. */
  groundingStatus?: "exact" | "normalized" | "jsonld" | "elided" | "unverified" | "missing-snapshot";
  confidence?: "EXTRACTED" | "INFERRED";
  matches?: { matchedTerm: string; matcher: CitationMatcher }[];
}
