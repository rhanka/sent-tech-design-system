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
 *   identifier-shaped property value, so a generator bug cannot turn a hover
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
 */
export function trimHoverPayload(input: HoverPayloadInput): HoverPayload {
  let title = input.title;
  let excerpt = input.excerpt;
  let properties: readonly HoverProperty[] = [...(input.properties ?? [])];
  const provenance = input.provenance;
  let truncated = false;

  const fits = (): boolean =>
    hoverPayloadBytes({
      title,
      ...(excerpt === undefined ? {} : { excerpt }),
      properties,
      ...(provenance === undefined ? {} : { provenance })
    }) <= HOVER_PAYLOAD_MAX_UTF8_BYTES;

  // 1. Trailing property rows, one whole row at a time.
  while (!fits() && properties.length > 0) {
    properties = properties.slice(0, -1);
    truncated = true;
  }

  // 2. The excerpt, by whole code points. An empty excerpt is still a member;
  //    dropping the key entirely is only reached when even that does not fit.
  if (!fits() && excerpt !== undefined) {
    const codePoints = Array.from(excerpt);
    let keep = codePoints.length;
    while (keep > 0) {
      excerpt = codePoints.slice(0, keep).join('');
      truncated = true;
      if (fits()) break;
      keep -= 1;
    }
    if (!fits()) {
      excerpt = undefined;
      truncated = true;
    }
  }

  // 3. The title, by whole code points. One code point always survives: a card
  //    with no title has nothing to be a card about.
  const titleCodePoints = Array.from(title);
  if (!fits() && titleCodePoints.length > 1) {
    let keep = titleCodePoints.length - 1;
    title = titleCodePoints.slice(0, keep).join('');
    truncated = true;
    while (keep > 1 && !fits()) {
      keep -= 1;
      title = titleCodePoints.slice(0, keep).join('');
    }
  }

  return {
    described: true,
    title,
    ...(excerpt === undefined ? {} : { excerpt }),
    properties,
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
  if (properties.some((property) => looksLikeExplorerId(property.value))) return false;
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
}

const isPayload = (value: HoverPayloadInput | HoverPayload): value is HoverPayload =>
  (value as HoverPayload).described === true;

/**
 * The `HoverForFn` stub of design §1.E: reads a plain map, no fetch, no DOM.
 *
 * A host that precomputes every payload into the contract document gets its
 * figures wired for free. Lookup is cached per key, so a figure's repeated
 * hover/focus returns the very object the first call produced.
 */
export function hoverForFromDocument(document: HoverSourceDocument): HoverForFn {
  const cache = new Map<string, HoverResult>();
  return (view, occurrence) => {
    const key = `${view}:${occurrence}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const entry = document.hover?.[key] ?? document.hover?.[occurrence];
    const result: HoverResult =
      entry === undefined
        ? { described: false }
        : isPayload(entry)
          ? entry
          : trimHoverPayload(entry);
    cache.set(key, result);
    return result;
  };
}
