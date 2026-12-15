/**
 * PR #441 L6c (design §2, §5): text quality on the phone narrow path.
 *
 * The 10 CSS px floor (L6a) fixed how small a glyph may paint. It said nothing
 * about how a line breaks, so the narrow painter kept the wide one's habits —
 * a measurer that splits a token character by character when it does not fit,
 * a fixed line budget that ends a header in `…`, a label box centred on a
 * segment that no longer holds it. On a 294 px phone column that reads as
 * « Composan | ts », « Coordina… », « assemble / les / composan / ts ».
 *
 * This module is the arithmetic of the three rules the lot asks for, on whole
 * words only:
 *
 * - a word is never split, whatever the box;
 * - a line budget is a budget of whole words, and what does not fit is cut
 *   with a trailing `…` (the caller keeps the full text for a tooltip);
 * - a word wider than the box is the box's problem, not the word's: it is
 *   reported (`overflowing`), and the engine widens the box or refuses the
 *   plan. The painter never invents a hyphen and never splits a glyph run.
 *
 * A break is allowed where the painters already allow one: between words, and
 * after the separators `· / _ . -` — the same token set the card measurer, the
 * ArchiMate `fitText` and the browser witness use. « Mémoires/ontologies » is
 * two tokens and wraps as such; « Composants » is one and never does. Lines
 * are rebuilt from the source tokens, so a wrap never invents a space the
 * author did not write.
 *
 * Everything is pure: the caller owns the measurer.
 */

/** Width of one text run, world px, at the role it is painted in. */
export type NarrowWidthOf = (text: string) => number;

/**
 * One break unit of a text: a run up to the next space, with the separator that
 * follows it attached (`Mémoires/`), or a lone separator. This is the painters'
 * own token set (see the card model's `HEADER_WORD_TOKENS`).
 */
const NARROW_TOKEN = /[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu;

/** The ellipsis every truncation ends with (U+2026). */
export const NARROW_ELLIPSIS = "\u2026";

/** One break unit and where it sits in the source. */
interface NarrowToken {
  readonly text: string;
  /** True when the source kept whitespace between the previous token and this one. */
  readonly spaceBefore: boolean;
}

/** One wrapped text: its lines and what had to be cut to get them. */
export interface NarrowTextWrap {
  /** The lines the painter draws, in order, never empty. */
  readonly lines: readonly string[];
  /** True when a line was cut with `…` because the budget or the box ran out. */
  readonly truncated: boolean;
  /** True when a single word is wider than the box on its own (the box must grow). */
  readonly overflowing: boolean;
}

/** The break units of a text, in order. */
function narrowTokens(text: string): readonly NarrowToken[] {
  const tokens: NarrowToken[] = [];
  let previousEnd = 0;
  for (const match of text.matchAll(NARROW_TOKEN)) {
    const start = match.index ?? 0;
    const gap = text.slice(previousEnd, start);
    tokens.push({ text: match[0], spaceBefore: tokens.length > 0 && /\s/u.test(gap) });
    previousEnd = start + match[0].length;
  }
  return tokens;
}

/** The line a run of tokens paints: a space only where the source had one. */
function narrowLineText(tokens: readonly NarrowToken[]): string {
  return tokens.map((token, index) => `${index === 0 || !token.spaceBefore ? "" : " "}${token.text}`).join("");
}

/** Words of a text, in order — the units a wrap may pay one by one. */
export function narrowWords(text: string): readonly string[] {
  return narrowTokens(text).map((token) => token.text);
}

/** Widest word of a text at the caller's measure, world px (0 for an empty text). */
export function narrowWidestWord(text: string, widthOf: NarrowWidthOf): number {
  let widest = 0;
  for (const word of narrowWords(text)) widest = Math.max(widest, widthOf(word));
  return widest;
}

/**
 * Shorten one line to `width`, at a word boundary: whole words are kept while
 * the ellipsis fits, then characters (a single word wider than the box has no
 * boundary left to cut at). The result always ends with {@link NARROW_ELLIPSIS}
 * unless even one character plus the ellipsis does not fit.
 */
export function narrowShorten(line: string, width: number, widthOf: NarrowWidthOf): string {
  if (widthOf(line) <= width) return line;
  const tokens = narrowTokens(line);
  let kept: NarrowToken[] = [];
  for (const token of tokens) {
    const candidate = narrowLineText([...kept, token]);
    if (widthOf(`${candidate}${NARROW_ELLIPSIS}`) > width) break;
    kept = [...kept, token];
  }
  const head = narrowLineText(kept);
  if (head !== "" && head !== line) return `${head}${NARROW_ELLIPSIS}`;
  const chars = [...(kept.length === 0 ? (tokens[0]?.text ?? "") : head)];
  while (chars.length > 0 && widthOf(`${chars.join("")}${NARROW_ELLIPSIS}`) > width) chars.pop();
  return chars.length === 0 ? "" : `${chars.join("")}${NARROW_ELLIPSIS}`;
}

/**
 * The narrowest box at which `text` still wraps at its break opportunities into
 * at most `lines` lines, world px — the width the engine must pay so a header or
 * a title never needs a third line (and, with every word kept whole, never a
 * split word). `lines` ≤ 1 (or a single token) reduces to the widest word.
 */
export function narrowMinWidthForLines(text: string, lines: number, widthOf: NarrowWidthOf): number {
  const tokens = narrowTokens(text);
  const widest = narrowWidestWord(text, widthOf);
  if (tokens.length <= 1 || lines < 2) return widest;
  let best = Number.POSITIVE_INFINITY;
  for (let split = 1; split < tokens.length; split += 1) {
    const head = widthOf(narrowLineText(tokens.slice(0, split)));
    const tail = widthOf(narrowLineText(tokens.slice(split)));
    best = Math.min(best, Math.max(head, tail));
  }
  return Number.isFinite(best) ? Math.max(best, widest) : widest;
}

/**
 * Wrap `text` at its break opportunities into at most `budget` lines of `width`,
 * never inside a word. What does not fit the budget is appended to the last line
 * while it still fits and the rest is cut with `…` — so the last line of a
 * truncated text is the only line that may end in an ellipsis. A word wider than
 * `width` takes its own line whole and sets `overflowing`: the caller widens the
 * box (or refuses the plan), it never splits the word.
 */
export function narrowWrapWords(
  text: string,
  width: number,
  budget: number,
  widthOf: NarrowWidthOf,
): NarrowTextWrap {
  const tokens = narrowTokens(text);
  if (tokens.length === 0) return { lines: [], truncated: false, overflowing: false };
  const limit = Math.max(0, budget);
  const rows: NarrowToken[][] = [];
  let index = 0;
  let overflowing = false;
  while (index < tokens.length && rows.length < limit) {
    let row: NarrowToken[] = [];
    while (index < tokens.length) {
      const candidate = [...row, tokens[index]!];
      if (row.length > 0 && widthOf(narrowLineText(candidate)) > width) break;
      if (row.length === 0 && widthOf(tokens[index]!.text) > width) overflowing = true;
      row = candidate;
      index += 1;
    }
    rows.push(row);
  }
  const lines = rows.map((row) => narrowLineText(row));
  if (index >= tokens.length) return { lines, truncated: false, overflowing };
  if (rows.length === 0) {
    return { lines: [narrowShorten(narrowLineText(tokens), width, widthOf)], truncated: true, overflowing };
  }
  // The budget ran out: the last line keeps what fits and the rest becomes `…`.
  const room = width - widthOf(NARROW_ELLIPSIS);
  const last = rows[rows.length - 1]!;
  let extended = last;
  while (index < tokens.length) {
    const candidate = [...extended, tokens[index]!];
    if (widthOf(narrowLineText(candidate)) > room) break;
    extended = candidate;
    index += 1;
  }
  const tail = narrowLineText(extended);
  lines[lines.length - 1] = widthOf(`${tail}${NARROW_ELLIPSIS}`) > width
    ? narrowShorten(tail, width, widthOf)
    : `${tail}${NARROW_ELLIPSIS}`;
  return { lines, truncated: true, overflowing };
}
