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

/** Bundle-level, display only. One value per bundle, not per citation. */
export interface CitationPolicyInfo {
  corpusType?: "code" | "long-document" | "entity-corpus" | "mixed";
  describeCap: number | "all";
  inlineTopK: number;
}

export type VerdictAction =
  | "confirm" | "correct" | "reject" | "enter-value" | "uncertain" | "ask";

/** `digest` is optional: offline hosts select `{ revision }` only. */
export interface ValueRef { revision: number; digest?: Sha256Hex }

export interface StreamRef { scopeRef: string; subjectRef: string; slot: string }

export interface ValidatorField {
  /** Equals stream.slot. */
  fieldKey: string;
  fieldPath: string;
  label: string;
  stream: StreamRef;
  /** "presence" marks a record card's whole-group slot; "member" is a regular sub-field. */
  groupRole?: "presence" | "member";
  subjectVersion: string;
  expectedRevision: number;
  /** "not-shown" in blind mode. */
  proposed:
    | {
        value: string | null;
        valueRef: ValueRef;
        ambiguous?: boolean;
        agreement?: {
          label: string;
          nExtracting: number;
          totalRuns: number;
          crossFamily: boolean;
          conflictingValues?: readonly string[];
        };
      }
    | "not-shown"
    | null;
  effective: { value: string | null; valueRef: ValueRef; by: "ai" | "human" } | null;
  /** Latest human decision revision, or null when none; not effective.valueRef.revision. */
  humanDecisionRevision: number | null;
  /** Value selected by the latest human decision, or null (none or veto). */
  humanSelectedValueRef: ValueRef | null;
  /** Computed by Engram. The DS renders exactly these and nothing else. */
  allowedActions: VerdictAction[];
  readOnly: boolean;
  enumValues?: string[];
  rejectReasons: { code: string; label: string; description?: string }[];
  citationIds: string[];
  status: "undecided" | "decided" | "open-inquiry" | "stale";
}

export interface ValidatorGroup {
  groupId: string;
  label: string;
  occurrence: number;
  fields: ValidatorField[];
}

export interface ValidatorEntity {
  entityId: string;
  label: string;
  groups: ValidatorGroup[];
  /** Sources a reviewer may open even when the card has no citation. May be empty. */
  sourceIds: string[];
  sourceStatus?: string;
  /** Present only when a missing record may be added. */
  addGroup?: { schemaKey: string; remaining: number };
}

export interface QueueItem {
  entityId: string;
  label: string;
  position: number;
  total: number;
  fieldsDecided: number;
  fieldsTotal: number;
  status: "todo" | "in-progress" | "reviewed" | "open-inquiry";
}

/** What the DS emits. Engram turns it into its ledger event, seals and replays. */
export interface VerdictIntent {
  action: VerdictAction;
  entityId: string;
  fieldKey: string;
  fieldPath: string;
  stream: StreamRef;
  subjectVersion: string;
  /** Frozen when editing starts. */
  expectedRevision: number;
  replacesHuman: number | null;
  /** null only for "enter-value" (an assertion). */
  judgedValueRef: ValueRef | null;
  /** For "correct" and "enter-value". */
  value?: string | null;
  /** Required for "reject": one `code` of the field's rejectReasons. */
  reason?: string;
  /** Optional on "correct" and "enter-value" only. */
  classReasonCode?: string;
  /** Required for "ask": non-empty after trimming. */
  question?: string;
  /** Omitted when blank; never an empty string. */
  rationale?: string;
  /** Never the id of a citation whose sourceId is null (§2.3). */
  citationIds: string[];
}

export type VerdictResult =
  | { status: "accepted"; revision: number }
  | { status: "conflict"; currentRevision: number }
  | { status: "failed"; message: string };

export interface ValidatorHost {
  entity: ValidatorEntity;
  queue: QueueItem[];
  sources: SourceProvenance[];
  citations: ResolvedCitation[];
  policy?: CitationPolicyInfo;
  resolveSource: ResolveSource;
  submitVerdict(intent: VerdictIntent, signal: AbortSignal): Promise<VerdictResult>;
  navigate(target: "previous" | "next" | "next-unreviewed" | { entityId: string }): void;
  addGroup?(schemaKey: string): void;
}
