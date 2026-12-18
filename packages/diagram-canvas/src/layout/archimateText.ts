export interface FitResult {
  readonly lines: readonly string[];
  readonly wanted: number;
  readonly truncated: boolean;
  /**
   * Characters of the source text the painted lines do not show: the tail after the last shown
   * character plus the hidden remainder of every clipped line that a later line follows. A
   * whitespace run before a shown token is shown (as one space), so it is never counted here.
   */
  readonly hiddenLength: number;
}

const TOKENS = /\s+|[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu;
const ELLIPSIS = "…";

/**
 * Wrap `text` inside `maxWidth` and `maxLines`, deterministically. Lines break at spaces and at the
 * separators of an identifier. When the text needs more lines than allowed, the last allowed line
 * keeps whole words and ends with an ellipsis; only a single unbreakable token wider than the
 * line is itself shortened (with an ellipsis), since it has no word boundary to cut at. When even
 * one character plus the ellipsis is wider than the line, the shown line is empty: punctuation
 * that does not fit is never painted outside the box.
 */
export function fitText(widthOf: (text: string) => number, text: string, maxWidth: number, maxLines: number): FitResult {
  // One token of a wrapped line, with where it sits in the source text. `space` marks the single
  // normalised space the painter shows for the whitespace run before it: the run is shown when
  // the token is, however long it is in the source.
  interface Tok { readonly start: number; readonly end: number; readonly space: boolean }
  interface SourcedLine { readonly text: string; readonly start: number; readonly end: number; readonly tokens: readonly Tok[] }
  const all: SourcedLine[] = [];
  let line = "";
  let lineTokens: Tok[] = [];
  let lineStart = 0;
  let lineEnd = 0;
  let hasLine = false;
  let spaced = false;
  for (const match of text.matchAll(TOKENS)) {
    const token = match[0];
    if (/^\s+$/.test(token)) { spaced = true; continue; }
    const start = match.index, end = start + token.length;
    const space = spaced && line !== "";
    const candidate = line + (space ? " " : "") + token;
    spaced = false;
    if (hasLine && widthOf(candidate) > maxWidth) {
      all.push({ text: line, start: lineStart, end: lineEnd, tokens: lineTokens });
      line = token; lineStart = start; lineTokens = [{ start, end, space: false }];
    } else {
      if (!hasLine) lineStart = start;
      line = candidate;
      lineTokens.push({ start, end, space });
    }
    lineEnd = end;
    hasLine = true;
  }
  if (hasLine) all.push({ text: line, start: lineStart, end: lineEnd, tokens: lineTokens });
  if (all.length === 0) return { lines: [], wanted: 0, truncated: false, hiddenLength: 0 };
  /** Shorten `value` to fit: whole words first, then single characters, ending with an ellipsis. */
  const clip = (value: string): { readonly shown: string; readonly prefix: number } => {
    if (widthOf(value) <= maxWidth) return { shown: value, prefix: value.length };
    const words = value.split(" ");
    while (words.length > 1) {
      words.pop();
      const head = words.join(" ");
      if (widthOf(head + ELLIPSIS) <= maxWidth) return { shown: head + ELLIPSIS, prefix: head.length };
    }
    let chars = [...words[0]!];
    while (chars.length > 1 && widthOf(chars.join("") + ELLIPSIS) > maxWidth) chars = chars.slice(0, -1);
    const shortened = chars.join("") + ELLIPSIS;
    const prefix = chars.join("").length;
    return widthOf(shortened) <= maxWidth ? { shown: shortened, prefix } : { shown: "", prefix: 0 };
  };
  /** Source index just after the first `prefix` normalised characters of `tokens` (`empty` at prefix 0). */
  const mappedEnd = (tokens: readonly Tok[], prefix: number, empty: number): number => {
    if (prefix <= 0) return empty;
    let seen = 0;
    for (const token of tokens) {
      if (token.space) {
        if (prefix === seen + 1) return token.start;
        seen += 1;
      }
      if (prefix <= seen + (token.end - token.start)) return token.start + (prefix - seen);
      seen += token.end - token.start;
    }
    const last = tokens[tokens.length - 1];
    return last === undefined ? empty : last.end;
  };
  const cap = Math.max(0, Math.floor(maxLines));
  if (cap === 0) return { lines: [], wanted: all.length, truncated: true, hiddenLength: text.length };
  const shownCount = Math.min(cap, all.length);
  let truncated = false;
  // `frontier` is the source index up to which every character is already classified (shown or
  // counted hidden). A line painted empty shows nothing at all — not even the whitespace run
  // before its first token — so from the frontier to that line's end is entirely hidden, and the
  // frontier then settles at the line's end: no character is counted twice or left as shown.
  let hiddenLength = 0;
  let frontier = 0;
  const kept = all.slice(0, cap).map((entry, index) => {
    const last = index === cap - 1 && all.length > cap;
    const isLastShown = index === shownCount - 1;
    let shown: string;
    let shownEnd: number;
    let spanEnd: number;
    if (last) {
      const entries = all.slice(index);
      const joined = entries.flatMap((item, itemIndex) => item.tokens.map((token, tokenIndex) => (itemIndex > 0 && tokenIndex === 0 ? { ...token, space: true } : token)));
      const clipped = clip(entries.map((item) => item.text).join(" "));
      shown = clipped.shown;
      truncated = true;
      shownEnd = clipped.prefix > 0 ? mappedEnd(joined, clipped.prefix, entries[0]!.start) : frontier;
      spanEnd = entries.at(-1)!.end;
    } else if (widthOf(entry.text) <= maxWidth) {
      shown = entry.text;
      shownEnd = entry.end;
      spanEnd = entry.end;
    } else {
      const clipped = clip(entry.text);
      shown = clipped.shown;
      truncated = true;
      shownEnd = clipped.prefix > 0 ? mappedEnd(entry.tokens, clipped.prefix, entry.start) : frontier;
      spanEnd = entry.end;
      // A clipped line a later shown line follows hides its own remainder too: account for every
      // clipped line, not only the first. A line shown non-empty advances the frontier past its
      // remainder below; an empty one is settled at its end (whitespace before it included).
    }
    if (shown === "") {
      hiddenLength += Math.max(0, spanEnd - frontier);
      frontier = spanEnd;
      if (isLastShown) hiddenLength += Math.max(0, text.length - frontier);
    } else if (isLastShown) {
      hiddenLength += Math.max(0, text.length - shownEnd);
      frontier = shownEnd;
    } else {
      hiddenLength += Math.max(0, spanEnd - shownEnd);
      frontier = spanEnd;
    }
    return shown;
  });
  return { lines: kept, wanted: all.length, truncated, hiddenLength };
}
