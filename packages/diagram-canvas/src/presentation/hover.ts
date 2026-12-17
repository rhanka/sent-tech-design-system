/**
 * Hover payloads — the frozen contract DS-1…DS-3 (design §1.E).
 *
 * The existing `Tooltip` takes a plain string and cannot satisfy DS-1 (a
 * structured payload, a provenance line, a truncation mark), so the hover card
 * gets its own framework-free half here: the payload type, the deterministic
 * 2048-byte trimmer, the validator, and the document-backed `HoverForFn` stub.
 * The DOM half (`HoverCard`) only positions and shows what this module computed.
 *
 * Three rules are load-bearing and each one is a test:
 *
 * - **DS-1 — payload only.** The sole channel is display text. No id ever
 *   reaches a hover surface: `validateHoverPayload` refuses an
 *   identifier-shaped display field, so a generator bug cannot turn a hover
 *   card into an id dump.
 * - **DS-1 — 2048 UTF-8 bytes.** `trimHoverPayload` shortens in a strict
 *   priority order (trailing property rows, then the excerpt, then the title),
 *   never splits a row, and iterates **code points** — a surrogate pair or an
 *   astral grapheme base is never cut in half.
 * - **DS-1 — determinism.** The byte count is the repo's canonical
 *   serialisation (`canonicalise()` from `diagram-core`, sorted keys, no
 *   whitespace), so the same input produces the same bytes on every runtime and
 *   a golden-bytes test can pin it.
 *
 * `provenance` is never trimmed: DS-3 requires it rendered. If provenance alone
 * busts the cap, the payload is invalid at generation time and
 * `validateHoverPayload` says so instead of the trimmer hiding it.
 */
import { canonicalise } from '@sentropic/diagram-core';

/** The DS-1 cap: 2048 UTF-8 bytes of canonical serialisation. */
export const HOVER_PAYLOAD_MAX_UTF8_BYTES = 2048;

export interface HoverProperty {
  /** Display label, e.g. a localised field name. */
  readonly label: string;
  /** Display value. Never an id (DS-1). */
  readonly value: string;
}

/** A card that has something to say. The only content model a hover card takes. */
export interface HoverPayload {
  readonly described: true;
  readonly title: string;
  /** Description excerpt, plain text. Rendered escaped, never as HTML. */
  readonly excerpt?: string;
  readonly properties: readonly HoverProperty[];
  /** Single display line, e.g. `Registry X · §4.2`. Never trimmed. */
  readonly provenance?: string;
  /** True when the trimmer had to remove something to stay under the cap. */
  readonly truncated: boolean;
}

/** Nothing to describe: the card is HIDDEN, not rendered empty (DS-2). */
export interface HoverNotDescribed {
  readonly described: false;
}

export type HoverResult = HoverPayload | HoverNotDescribed;

/**
 * The figure's hover lookup: synchronous, pure, no fetch (DS-1).
 *
 * Figures call it lazily on first hover/focus of an occurrence and cache per
 * occurrence, so there is no loading state to design.
 */
export type HoverForFn = (view: string, occurrence: string) => HoverResult;

/** The untrimmed input a generator (or a contract) hands the trimmer. */
export interface HoverPayloadInput {
  readonly title: string;
  readonly excerpt?: string;
  readonly properties?: readonly HoverProperty[];
  readonly provenance?: string;
}

/**
 * UTF-8 byte length of a string, counted by code point.
 *
 * A lone surrogate counts as 3 bytes — the length of the U+FFFD a real UTF-8
 * encoder emits for it — so the count never under-reports an ill-formed string
 * a generator should not have produced.
 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * The canonical content of a payload: title, excerpt, properties, provenance.
 *
 * `described` and `truncated` are flags of the *presentation*, not content, so
 * they are excluded — that is the serialisation the cap is measured on, which
 * is also the one the design names.
 */
const canonicalContent = (payload: HoverPayloadInput): string =>
  canonicalise({
    title: payload.title,
    ...(payload.excerpt === undefined ? {} : { excerpt: payload.excerpt }),
    properties: payload.properties ?? [],
    ...(payload.provenance === undefined ? {} : { provenance: payload.provenance })
  });

/** UTF-8 bytes a payload occupies on the wire. Deterministic and runtime-free. */
export const hoverPayloadBytes = (payload: HoverPayloadInput): number =>
  utf8ByteLength(canonicalContent(payload));

/**
 * UTF-8 bytes one JSON string contributes, quotes excluded.
 *
 * `canonicalise()` is the authority on how a string is escaped (a quote, a
 * backslash, a control character and a lone surrogate all cost more than one
 * byte), so the cost of a code point is asked of it once and cached: the trimmer
 * then walks a byte budget instead of re-serialising the whole payload after
 * every cut.
 */
const jsonTextBytes = (value: string, cache: Map<string, number>): number => {
  const cached = cache.get(value);
  if (cached !== undefined) return cached;
  const bytes = utf8ByteLength(canonicalise(value)) - 2;
  cache.set(value, bytes);
  return bytes;
};

/**
 * Trims a payload to the DS-1 cap, deterministically and code-point-safely.
 *
 * Priority order (normative):
 *   1. drop trailing property rows — a row is atomic, never split;
 *   2. shorten `excerpt` by whole Unicode code points;
 *   3. shorten `title` by whole code points, never below one code point.
 *
 * `truncated` is `true` as soon as anything was removed, and `provenance` is
 * never touched. When the mandatory remainder (provenance included) alone busts
 * the cap, the returned payload is the shortest reachable one and
 * `validateHoverPayload` reports it instead of the trimmer failing silently.
 *
 * The cost of every removable part is measured ONCE up front (a property row,
 * one code point of the excerpt, one of the title) and the walk subtracts from a
 * running total, so trimming is linear in the size of the payload it shortens —
 * the quadratic "re-serialise, compare, cut one code point" loop this replaces
 * needed one full canonicalisation per removed character.
 */
export function trimHoverPayload(input: HoverPayloadInput): HoverPayload {
  const provenance = input.provenance;
  const cache = new Map<string, number>();
  const titleCodePoints = Array.from(input.title);
  const titleCodePointBytes = titleCodePoints.map((point) => jsonTextBytes(point, cache));
  let excerpt = input.excerpt;
  const excerptCodePoints = excerpt === undefined ? [] : Array.from(excerpt);
  const excerptCodePointBytes = excerptCodePoints.map((point) => jsonTextBytes(point, cache));
  const properties = [...(input.properties ?? [])];
  // A row costs its own serialisation plus the comma that separates it from the
  // next one: `["a","b"]` is exactly `sum(rows) - 1` bytes over `[]`.
  const rowBytes = properties.map((row) => utf8ByteLength(canonicalise(row)) + 1);
  const rowBytesTotal = rowBytes.reduce((sum, value) => sum + value, 0);

  /** Bytes of `{title, excerpt, properties, provenance}` with nothing to say. */
  const baseBytes = utf8ByteLength(
    canonicalise({
      title: '',
      properties: [],
      ...(excerpt === undefined ? {} : { excerpt: '' }),
      ...(provenance === undefined ? {} : { provenance })
    })
  );
  /** What the `,"excerpt":"…"` member itself costs, quotes included. */
  const excerptMemberBytes =
    excerpt === undefined ? 0 : baseBytes - utf8ByteLength(canonicalise({ title: '', properties: [], ...(provenance === undefined ? {} : { provenance }) }));

  let titleCount = titleCodePoints.length;
  let excerptCount = excerptCodePoints.length;
  let propertyCount = properties.length;
  let truncated = false;
  let bytes =
    baseBytes +
    titleCodePointBytes.reduce((sum, value) => sum + value, 0) +
    excerptCodePointBytes.reduce((sum, value) => sum + value, 0) +
    (propertyCount === 0 ? 0 : rowBytesTotal - 1);

  // 1. Trailing property rows, one whole row at a time.
  while (bytes > HOVER_PAYLOAD_MAX_UTF8_BYTES && propertyCount > 0) {
    // `[a]` → `[]` drops the row but keeps the brackets; `[a,b]` → `[a]` also
    // drops one comma.
    bytes -= propertyCount === 1 ? rowBytes[0]! - 1 : rowBytes[propertyCount - 1]!;
    propertyCount -= 1;
    truncated = true;
  }

  // 2. The excerpt, by whole code points. An empty excerpt is still a member;
  //    dropping the key entirely is only reached when even that does not fit.
  while (bytes > HOVER_PAYLOAD_MAX_UTF8_BYTES && excerptCount > 0) {
    excerptCount -= 1;
    bytes -= excerptCodePointBytes[excerptCount]!;
    truncated = true;
  }
  if (bytes > HOVER_PAYLOAD_MAX_UTF8_BYTES && excerpt !== undefined) {
    excerpt = undefined;
    bytes -= excerptMemberBytes;
    excerptCount = 0;
    truncated = true;
  }

  // 3. The title, by whole code points. One code point always survives: a card
  //    with no title has nothing to be a card about.
  while (bytes > HOVER_PAYLOAD_MAX_UTF8_BYTES && titleCount > 1) {
    titleCount -= 1;
    bytes -= titleCodePointBytes[titleCount]!;
    truncated = true;
  }

  return {
    described: true,
    title: titleCodePoints.slice(0, titleCount).join(''),
    ...(excerpt === undefined ? {} : { excerpt: excerptCodePoints.slice(0, excerptCount).join('') }),
    properties: properties.slice(0, propertyCount),
    ...(provenance === undefined ? {} : { provenance }),
    truncated
  };
}

/** Contract refs (`entity:`/`occurrence:`), ULIDs and UUIDs are id shapes. */
const ID_SHAPE_PATTERNS: readonly RegExp[] = [
  /^(?:entity|occurrence):[A-Za-z0-9._:/-]+$/u,
  /^[0-9A-HJKMNP-TV-Z]{26}$/iu,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
];

/**
 * True when a value is identifier-shaped and so may never be displayed (DS-1).
 *
 * A display label may contain digits, dots and dashes; it does not reduce to a
 * UUID, a ULID or a `entity:`/`occurrence:` ref.
 */
export const looksLikeExplorerId = (value: string): boolean =>
  ID_SHAPE_PATTERNS.some((pattern) => pattern.test(value.trim()));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isHoverProperty = (value: unknown): value is HoverProperty =>
  isRecord(value) && typeof value['label'] === 'string' && typeof value['value'] === 'string';

/**
 * Schema + byte cap + DS-1 id rule.
 *
 * This is the only gate between a generator and a rendered hover surface: a
 * payload that fails here is a generator bug the host must surface as a
 * diagnostic, never a value the card renders anyway.
 */
export function validateHoverPayload(value: unknown): value is HoverPayload {
  if (!isRecord(value)) return false;
  if (value['described'] !== true) return false;
  if (typeof value['truncated'] !== 'boolean') return false;
  const { title, excerpt, provenance } = value;
  if (typeof title !== 'string' || title === '') return false;
  if (excerpt !== undefined && typeof excerpt !== 'string') return false;
  if (provenance !== undefined && typeof provenance !== 'string') return false;
  const properties = value['properties'];
  if (!Array.isArray(properties) || !properties.every(isHoverProperty)) return false;
  // DS-1: no identifier-shaped value is ever displayed.
  if (looksLikeExplorerId(title)) return false;
  if (excerpt !== undefined && looksLikeExplorerId(excerpt)) return false;
  if (provenance !== undefined && looksLikeExplorerId(provenance)) return false;
  if (properties.some(({ label, value }) => looksLikeExplorerId(label) || looksLikeExplorerId(value))) return false;
  return hoverPayloadBytes({
    title,
    ...(excerpt === undefined ? {} : { excerpt }),
    properties,
    ...(provenance === undefined ? {} : { provenance })
  }) <= HOVER_PAYLOAD_MAX_UTF8_BYTES;
}

/** The document slice `hoverForFromDocument` reads: a plain, precomputed map. */
export interface HoverSourceDocument {
  /**
   * `occurrence` id → payload, or `view:occurrence` → payload. The view-scoped
   * key wins, so one occurrence can describe itself differently per figure.
   */
  readonly hover?: Readonly<Record<string, HoverPayloadInput | HoverPayload>>;
  /**
   * Called once per entry the validator refused, with the cache key it was
   * looked up under. A refused entry renders nothing (DS-1) and this is the
   * diagnostic the host must surface — the alternative is a generator bug the
   * user only sees as a missing card.
   */
  readonly onInvalid?: (key: string, entry: unknown) => void;
}

const isPayload = (value: HoverPayloadInput | HoverPayload): value is HoverPayload =>
  (value as HoverPayload).described === true;

/**
 * The `HoverForFn` stub of design §1.E: reads a plain map, no fetch, no DOM.
 *
 * A host that precomputes every payload into the contract document gets its
 * figures wired for free. Lookup is cached per key, so a figure's repeated
 * hover/focus returns the very object the first call produced.
 *
 * Every entry passes `validateHoverPayload` — including one that arrives
 * pre-shaped, which is exactly where a generator bug would otherwise reach a
 * rendered surface unchallenged. An over-cap payload is repaired by the trimmer;
 * one the trimmer cannot repair (an identifier-shaped title, a malformed row)
 * renders nothing and is reported through `onInvalid`.
 */
export function hoverForFromDocument(document: HoverSourceDocument): HoverForFn {
  const cache = new Map<string, HoverResult>();
  const describe = (key: string, entry: HoverPayloadInput | HoverPayload): HoverResult => {
    if (isPayload(entry) && validateHoverPayload(entry)) return entry;
    const repaired = trimHoverPayload(entry);
    if (validateHoverPayload(repaired)) return repaired;
    document.onInvalid?.(key, entry);
    return { described: false };
  };
  return (view, occurrence) => {
    const key = `${view}:${occurrence}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const entry = document.hover?.[key] ?? document.hover?.[occurrence];
    const result: HoverResult = entry === undefined ? { described: false } : describe(key, entry);
    cache.set(key, result);
    return result;
  };
}
