// Pure helpers for the Svelte review/comment kit (SPEC-r6 §2, §3, §4).
// Safe markdown-lite AST parser (zero raw HTML injection), Ref trailer chips,
// resolution record detection, anchor labels, actor color sanitization, and focus trap.

import {
  FALLBACK_ACTOR_COLOR,
  MAX_SECTION_KEY_LENGTH,
  ReviewAdapterError,
  type AnchorPayload,
  type ReviewAdapterErrorCode,
} from "@sentropic/design-system-review-core";
import {
  defaultFormatAnchorLabel,
  defaultReviewLabels,
  fillLabel,
  type ReviewAnchorLabelFormatter,
  type ReviewLabels,
} from "./review-labels.js";

export type MarkdownInline =
  | { type: "text"; text: string }
  | { type: "bold"; children: MarkdownInline[] }
  | { type: "italic"; children: MarkdownInline[] }
  | { type: "strike"; children: MarkdownInline[] }
  | { type: "code"; text: string }
  | { type: "link"; label: string; href: string; external: boolean }
  | { type: "break" };

export type MarkdownBlock =
  | { type: "paragraph"; inlines: MarkdownInline[] }
  | { type: "codeblock"; lang?: string; code: string }
  | { type: "blockquote"; inlines: MarkdownInline[] }
  | { type: "list"; ordered: boolean; items: MarkdownInline[][] };

export interface CommentRef {
  kind: "decision" | "track";
  id: string;
  raw: string;
}

export interface ResolutionRecord {
  version: string;
}

export interface ParsedCommentBody {
  blocks: MarkdownBlock[];
  refs: CommentRef[];
  resolution: ResolutionRecord | null;
}

const REF_LINE_RE = /^Ref:\s*(decision|track):([^\s]+)\s*$/i;
const RESOLUTION_LINE_RE = /^Resolved\s+in\s+([^\r\n]+?)\s*$/i;
const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SAFE_FUNC_COLOR_RE = /^(?:rgba?|hsla?|oklch|oklab)\([0-9.,%\s/+deg-]+\)$/i;
const SAFE_VAR_COLOR_RE = /^var\(--st-[a-zA-Z0-9-]+\)$/;

/** Sanitize an untrusted `CollaborationActor.color` value before CSS binding. */
export function sanitizeActorColor(color: string | undefined | null): string {
  if (typeof color !== "string") return FALLBACK_ACTOR_COLOR;
  const trimmed = color.trim();
  if (
    SAFE_HEX_COLOR_RE.test(trimmed) ||
    SAFE_FUNC_COLOR_RE.test(trimmed) ||
    SAFE_VAR_COLOR_RE.test(trimmed)
  ) {
    return trimmed;
  }
  return FALLBACK_ACTOR_COLOR;
}

/**
 * Map a sanitized actor color onto the finite vignette palette
 * (`st-review-authorship__vignette--tone-0` … `--tone-7`).
 *
 * The virtual frame path runs under a strict parent CSP (`style-src 'self'`
 * with no `unsafe-inline`), which forbids per-actor inline custom
 * properties — including values set through CSSOM, which materialize as a
 * `style` attribute. A fixed palette keeps every tone in external CSS, so
 * no author-controlled value ever reaches the style layer.
 */
export function actorColorTone(color: string | undefined | null): number {
  const safe = sanitizeActorColor(color);
  let hash = 0x811c9dc5;
  for (let i = 0; i < safe.length; i++) {
    hash ^= safe.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 8;
}

/** Check whether a URL is safe to expose as an anchor href (never javascript:/data:/vbscript:). */
export function isSafeMarkdownHref(rawHref: string): { safe: boolean; external: boolean; href: string } {
  const trimmed = rawHref.trim();
  if (trimmed.length === 0) {
    return { safe: false, external: false, href: "" };
  }
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return { safe: true, external: false, href: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "https:" || protocol === "http:" || protocol === "mailto:") {
      return { safe: true, external: protocol !== "mailto:", href: parsed.href };
    }
  } catch {
    return { safe: false, external: false, href: "" };
  }
  return { safe: false, external: false, href: "" };
}

/** Parse `Ref: decision:<id>` / `Ref: track:<id>` promotion trailers (SPEC-r6 §4). */
export function parseCommentRefs(body: string): CommentRef[] {
  const refs: CommentRef[] = [];
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  for (const line of lines) {
    const match = REF_LINE_RE.exec(line.trim());
    if (match) {
      const kind = match[1]!.toLowerCase() as "decision" | "track";
      const id = match[2]!;
      refs.push({ kind, id, raw: line.trim() });
    }
  }
  return refs;
}

/** Detect the `Resolved in <version|commit>` resolution reply convention (SPEC-r6 §2). */
export function isResolutionReply(body: string): ResolutionRecord | null {
  const firstNonEmpty = body
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstNonEmpty) return null;
  const match = RESOLUTION_LINE_RE.exec(firstNonEmpty);
  if (!match) return null;
  const version = match[1]!.trim();
  return version.length > 0 ? { version } : null;
}

function parseInlineSegment(text: string): MarkdownInline[] {
  const tokens: MarkdownInline[] = [];
  let cursor = 0;

  const pushText = (chunk: string) => {
    if (chunk.length === 0) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === "text") {
      prev.text += chunk;
    } else {
      tokens.push({ type: "text", text: chunk });
    }
  };

  while (cursor < text.length) {
    const ch = text[cursor]!;

    // Inline code: `...`
    if (ch === "`") {
      const end = text.indexOf("`", cursor + 1);
      if (end > cursor + 1) {
        tokens.push({ type: "code", text: text.slice(cursor + 1, end) });
        cursor = end + 1;
        continue;
      }
    }

    // Link: [label](url)
    if (ch === "[") {
      const closeBracket = text.indexOf("]", cursor + 1);
      if (closeBracket > cursor + 1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = text.slice(cursor + 1, closeBracket);
          const rawUrl = text.slice(closeBracket + 2, closeParen);
          const checked = isSafeMarkdownHref(rawUrl);
          if (checked.safe) {
            tokens.push({
              type: "link",
              label,
              href: checked.href,
              external: checked.external,
            });
          } else {
            pushText(label);
          }
          cursor = closeParen + 1;
          continue;
        }
      }
    }

    // Bold: **...**
    if (ch === "*" && text[cursor + 1] === "*") {
      const end = text.indexOf("**", cursor + 2);
      if (end > cursor + 2) {
        tokens.push({
          type: "bold",
          children: parseInlineSegment(text.slice(cursor + 2, end)),
        });
        cursor = end + 2;
        continue;
      }
    }

    // Strikethrough: ~~...~~
    if (ch === "~" && text[cursor + 1] === "~") {
      const end = text.indexOf("~~", cursor + 2);
      if (end > cursor + 2) {
        tokens.push({
          type: "strike",
          children: parseInlineSegment(text.slice(cursor + 2, end)),
        });
        cursor = end + 2;
        continue;
      }
    }

    // Italic: *...* or _..._ (word-boundary guarded for underscores)
    if (ch === "*" || ch === "_") {
      const prevChar = cursor > 0 ? text[cursor - 1]! : "";
      const allowOpen = ch === "*" || prevChar === "" || /\s|[([{]/.test(prevChar);
      if (allowOpen && text[cursor + 1] !== ch && text[cursor + 1] !== " ") {
        const end = text.indexOf(ch, cursor + 1);
        const afterEnd = end >= 0 && end + 1 < text.length ? text[end + 1]! : "";
        const allowClose = ch === "*" || afterEnd === "" || /\s|[)\]}.,!?;:]/.test(afterEnd);
        if (end > cursor + 1 && text[end - 1] !== " " && allowClose) {
          tokens.push({
            type: "italic",
            children: parseInlineSegment(text.slice(cursor + 1, end)),
          });
          cursor = end + 1;
          continue;
        }
      }
    }

    pushText(ch);
    cursor += 1;
  }

  return tokens;
}

function parseLinesWithBreaks(lines: readonly string[]): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  lines.forEach((line, index) => {
    if (index > 0) {
      out.push({ type: "break" });
    }
    out.push(...parseInlineSegment(line));
  });
  return out;
}

/**
 * Parses comment markdown-lite into a safe AST (rendered purely via Svelte text nodes,
 * never `{@html}`), extracting `Ref: decision:<id>` / `Ref: track:<id>` chips and
 * detecting `Resolved in <version|commit>` records.
 */
export function parseCommentBody(body: string): ParsedCommentBody {
  const normalized = body.replace(/\r\n?/g, "\n");
  const rawLines = normalized.split("\n");
  const refs: CommentRef[] = [];
  const contentLines: string[] = [];

  for (const line of rawLines) {
    const refMatch = REF_LINE_RE.exec(line.trim());
    if (refMatch) {
      refs.push({
        kind: refMatch[1]!.toLowerCase() as "decision" | "track",
        id: refMatch[2]!,
        raw: line.trim(),
      });
    } else {
      contentLines.push(line);
    }
  }

  const resolution = isResolutionReply(normalized);
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < contentLines.length) {
    const line = contentLines[i]!;
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < contentLines.length && !contentLines[i]!.trim().startsWith("```")) {
        codeLines.push(contentLines[i]!);
        i += 1;
      }
      if (i < contentLines.length) i += 1; // skip closing fence
      blocks.push({
        type: "codeblock",
        ...(lang.length > 0 ? { lang } : {}),
        code: codeLines.join("\n"),
      });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < contentLines.length && contentLines[i]!.trim().startsWith(">")) {
        quoteLines.push(contentLines[i]!.trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({
        type: "blockquote",
        inlines: parseLinesWithBreaks(quoteLines),
      });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: MarkdownInline[][] = [];
      while (i < contentLines.length && /^[-*]\s+/.test(contentLines[i]!.trim())) {
        items.push(parseInlineSegment(contentLines[i]!.trim().replace(/^[-*]\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "list", ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: MarkdownInline[][] = [];
      while (i < contentLines.length && /^\d+\.\s+/.test(contentLines[i]!.trim())) {
        items.push(parseInlineSegment(contentLines[i]!.trim().replace(/^\d+\.\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "list", ordered: true, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < contentLines.length) {
      const candidate = contentLines[i]!;
      const cTrim = candidate.trim();
      if (
        cTrim.length === 0 ||
        cTrim.startsWith("```") ||
        cTrim.startsWith(">") ||
        /^[-*]\s+/.test(cTrim) ||
        /^\d+\.\s+/.test(cTrim)
      ) {
        break;
      }
      paraLines.push(candidate);
      i += 1;
    }
    blocks.push({
      type: "paragraph",
      inlines: parseLinesWithBreaks(paraLines),
    });
  }

  return { blocks, refs, resolution };
}

function clampString(value: string, maxLength: number): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  const cps = Array.from(collapsed);
  if (cps.length <= maxLength) return collapsed;
  if (maxLength <= 1) return "…";
  return `${cps.slice(0, maxLength - 1).join("")}…`;
}

/**
 * Derives an anchor label from a decoded `AnchorPayload` (SPEC-r6 §3).
 * Two additive call shapes:
 * - `formatAnchorLabel(anchor, maxLength)` keeps the historical signature:
 *   the excerpt is clamped to `maxLength` characters instead of the default 60.
 * - `formatAnchorLabel(anchor, { labels, formatAnchorLabel })` uses the label
 *   pack and/or a host formatter override.
 * Defaults to `defaultFormatAnchorLabel`: a quoted excerpt of the anchored text
 * (clamped to ~60 chars) or the neutral `labels.anchorElement` copy — never a
 * CSS selector, an anchor id or a path.
 */
export function formatAnchorLabel(
  anchor: AnchorPayload | null,
  options?: { labels?: ReviewLabels; formatAnchorLabel?: ReviewAnchorLabelFormatter | null },
): string;
// Historical overload declared last so `Parameters<typeof formatAnchorLabel>`
// keeps exposing the numeric signature to existing type-level consumers.
export function formatAnchorLabel(
  anchor: AnchorPayload | null,
  maxLength?: number,
): string;
export function formatAnchorLabel(
  anchor: AnchorPayload | null,
  maxLengthOrOptions?:
    | number
    | { labels?: ReviewLabels; formatAnchorLabel?: ReviewAnchorLabelFormatter | null },
): string {
  if (typeof maxLengthOrOptions === "number") {
    return defaultFormatAnchorLabel(anchor, defaultReviewLabels, maxLengthOrOptions);
  }
  const { labels = defaultReviewLabels, formatAnchorLabel: formatter } = maxLengthOrOptions ?? {};
  if (formatter) return formatter(anchor);
  return defaultFormatAnchorLabel(anchor, labels);
}

/**
 * Formats a pin's accessible name in plain words matching the drawn pin
 * (comment glyph + message count): `Comment thread, 3 comments, 1 unread, on '…'`.
 * The `index` option is kept for host `pinLabel` templates using `{index}`;
 * the default template does not use it.
 */
export function formatPinAriaLabel(options: {
  index: number;
  count: number;
  unreadCount?: number;
  resolved?: boolean;
  excerpt?: string;
  labels?: ReviewLabels;
}): string {
  const {
    index,
    count,
    unreadCount = 0,
    resolved = false,
    excerpt,
    labels = defaultReviewLabels,
  } = options;
  // Optional segments are decided before interpolation: an absent part is never
  // interpolated into a template, so a localized template cannot keep a dangling
  // separator and no separator-splitting can ever alter an excerpt.
  const segments: string[] = [
    fillLabel(labels.pinLabel, {
      index,
      count: fillLabel(count === 1 ? labels.commentCountOne : labels.commentCountMany, { count }),
    }),
  ];
  if (unreadCount > 0) {
    segments.push(fillLabel(labels.panelUnreadCount, { count: unreadCount }));
  }
  if (resolved) {
    segments.push(labels.pinResolved);
  }
  if (excerpt !== undefined && excerpt.length > 0) {
    const trimmedExcerpt = clampString(excerpt, excerptMaxLength(labels));
    if (trimmedExcerpt.length > 0) {
      segments.push(fillLabel(labels.pinOn, { excerpt: trimmedExcerpt }));
    }
  }
  return segments
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .join(", ");
}

/** Longest excerpt kept inside the ASCII-double-quoted pin template. */
function excerptMaxLength(labels: ReviewLabels): number {
  const quoted = labels.pinOn.match(/["“]([\s\S]*)["”]/);
  if (quoted === null) return 60;
  return Math.max(12, 60 - quoted[1]!.replace("{excerpt}", "").length);
}

/**
 * Localized copy per package-defined adapter error code. The shipped fixture
 * adapter generates English copy for each of them; when the host overrides the
 * mapped key the pack copy wins, otherwise the historical adapter message is
 * preserved. A code missing from this mapping keeps the host-authored message.
 */
/**
 * Keys of `ReviewLabels` that are always present: indexing a pack by one of
 * these always yields a `string`, unlike the optional keys whose value type
 * includes `undefined`.
 */
type RequiredReviewLabelKey = {
  [K in keyof ReviewLabels]: undefined extends ReviewLabels[K] ? never : K;
}[keyof ReviewLabels];

const ADAPTER_ERROR_LABEL_KEYS: Partial<Record<ReviewAdapterErrorCode, RequiredReviewLabelKey>> = {
  NOT_FOUND: "adapterNotFound",
  FORBIDDEN: "adapterForbidden",
  SECTION_KEY_TOO_LONG: "anchorTooLong",
  PROVENANCE_TOOL_CALL_ID_REQUIRED: "adapterProvenanceRequired",
  INVALID_ASSIGNEE: "adapterInvalidAssignee",
  INVALID_BODY: "adapterInvalidBody",
  INVALID_STATE: "adapterInvalidState",
  INVALID_TARGET: "adapterInvalidTarget",
};

/**
 * Normalize adapter/composer errors, mapping the package-defined error codes to
 * pack copy. Host-authored messages (unknown adapter codes, ordinary errors
 * raised by host callbacks) stay external to the pack.
 *
 * A code maps onto the pack only when its key carries a localization override
 * (its value differs from `defaultReviewLabels`); otherwise the adapter's
 * historical message is preserved byte-for-byte, so hosts that pass no
 * `labels` see the exact copy every previous release showed.
 */
export function formatReviewError(
  error: unknown,
  labels: ReviewLabels = defaultReviewLabels,
): string {
  const tooLong = fillLabel(labels.anchorTooLong, { limit: MAX_SECTION_KEY_LENGTH });
  if (error instanceof ReviewAdapterError) {
    const labelKey = ADAPTER_ERROR_LABEL_KEYS[error.code];
    if (labelKey !== undefined) {
      if (labelKey === "anchorTooLong") return tooLong;
      return labels[labelKey] !== defaultReviewLabels[labelKey]
        ? labels[labelKey]
        : error.message;
    }
    return error.message;
  }
  if (error instanceof Error) {
    // Historical `main` matching: the message regex, or a `code` exactly equal
    // to "section_key_too_long". Case-insensitive `code` matching (including
    // "anchor_too_long", e.g. `AnchorTooLongError`) applies only when the
    // host-localized `anchorTooLong` copy is actually overridden, so without an
    // override every host-authored message is preserved byte-for-byte (P2-7).
    const code = (error as { code?: unknown }).code;
    const anchorTooLongOverridden =
      labels.anchorTooLong !== defaultReviewLabels.anchorTooLong;
    if (
      code === "section_key_too_long" ||
      /section_key_too_long|SECTION_KEY_TOO_LONG|ANCHOR_TOO_LONG/i.test(error.message) ||
      (anchorTooLongOverridden &&
        typeof code === "string" &&
        /^(?:section_key_too_long|anchor_too_long)$/i.test(code))
    ) {
      return tooLong;
    }
    return error.message;
  }
  return labels.actionFailed;
}

/**
 * Localized copy for a failed `tryEncodeAnchor()` result. The structured code
 * maps onto the pack (`ANCHOR_TOO_LONG` -> `anchorTooLong` filled with the
 * result's cap, `INVALID_ANCHOR` -> `anchorInvalid`) when the mapped key
 * carries a localization override; otherwise the codec's historical English
 * message is preserved byte-for-byte.
 */
export function formatAnchorEncodeError(
  result: {
    code: "ANCHOR_TOO_LONG" | "INVALID_ANCHOR";
    message: string;
    maxLength: number;
  },
  labels: ReviewLabels = defaultReviewLabels,
): string {
  if (result.code === "ANCHOR_TOO_LONG") {
    return labels.anchorTooLong !== defaultReviewLabels.anchorTooLong
      ? fillLabel(labels.anchorTooLong, { limit: result.maxLength })
      : result.message;
  }
  return labels.anchorInvalid !== defaultReviewLabels.anchorInvalid
    ? labels.anchorInvalid
    : result.message;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

/** Collect visible/focusable elements within a focus-trap container. */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/** Handles Tab / Shift+Tab cycling within `container` for trapped layers. */
export function handleFocusTrapKeydown(event: KeyboardEvent, container: HTMLElement | undefined): void {
  if (event.key !== "Tab" || !container) return;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) return;

  const first = focusables[0]!;
  const last = focusables[focusables.length - 1]!;
  const active = container.ownerDocument.activeElement as HTMLElement | null;

  if (event.shiftKey) {
    if (!active || active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}
