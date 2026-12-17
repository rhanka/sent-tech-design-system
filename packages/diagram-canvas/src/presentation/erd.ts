import { rectsIntersect } from '../geometry.js';
import { edgeLabelPlacement, placeEdgeLabels } from '../layout/labels.js';
import type { Rect } from '../transform.js';
import { type SemanticDocument, type SemanticPort, type EntityRef, type ErdCardinality } from '@sentropic/diagram-core';
import { escapeXml } from './xmlEscape.js';
import type { LineMeasurer } from '../layout/measure.js';
import type { Vec2 } from '../transform.js';
/** Numeric mirrors of component.diagramErd; verified against the token source. */
export const ERD_GEOMETRY = {
  "width": 448,
  "headerHeight": 36,
  "rowHeight": 24,
  "lineHeight": 24,
  "padding": 12,
  "keyWidth": 56,
  "nameWidth": 170,
  "typeWidth": 170,
  "fontSize": 18,
  "titleFontSize": 24,
  "markerLength": 24,
  "markerHalfWidth": 8,
  "markerRadius": 4,
  "markerGap": 4,
  "strokeWidth": 1.5,
  "markerWidth": 112,
  "badgeGap": 8,
  "markerClearance": 12,
  "accentWidth": 8,
  "radius": 0,
  "gapInline": 64,
  "gapBlock": 64,
  "labelWidth": 240
} as const;
export const escapeErdXml = escapeXml;
export function erdText(attributes: SemanticPort['attributes'], key: string): string {
  const value = attributes[key];
  return value && 'value' in value ? String(value.value) : '';
}
export const erdFlag = (p: SemanticPort, key: string): boolean => p.attributes[key]?.kind === 'boolean' && p.attributes[key].value === true;
export function erdFields(document: SemanticDocument, entity: string): SemanticPort[] {
  return Object.values(document.ports).filter(p => p.owner === entity).sort((a, b) => Number(erdText(a.attributes, 'ordinal')) - Number(erdText(b.attributes, 'ordinal')) || (a.id < b.id ? -1 : 1));
}
/**
 * DESIGN-r2 §4.1: detail capacity uses a 16:9 frame at every width. Grid
 * cards keep that height. Phone cards grow to fit wrapped field names.
 *
 * These numbers are the render contract, not host paint: a host may restyle
 * colours and type through `component.diagramErd`, but the frame ratio, the row
 * lattice and the detail-level capacities belong to the plan.
 */
export const ERD_CARD_GEOMETRY = {
  /** Grid card widths (§4.1). */
  widths: [256, 320, 384, 448, 512, 640, 832],
  /** Phone card widths of the same 16:9 family (§4.1). */
  phoneWidths: [128, 144, 160, 192, 224, 256],
  /** Header band height, from the card token (§4.1). */
  headerHeight: ERD_GEOMETRY.headerHeight,
  /** Field row height, from the card token (§4.1). */
  rowHeight: ERD_GEOMETRY.rowHeight,
  /** Rows stop this far above the bottom border (§4.1). */
  bottomInset: 4,
  /** A full-detail card never shows more than 17 rows (§4.2). */
  fullRows: 17
} as const;
export type ErdDetailLevel = 'full' | 'keys' | 'header';
/** Exact 16:9 frame height of a card width. */
export const erdCardHeight = (width: number): number => (width * 9) / 16;
/** Rows a frame of this width can hold: `floor((height − 36 − 4) / 24)` (§4.2). */
export function erdRowCapacity(width: number): number {
  return Math.max(0, Math.floor((erdCardHeight(width) - ERD_CARD_GEOMETRY.headerHeight - ERD_CARD_GEOMETRY.bottomInset) / ERD_CARD_GEOMETRY.rowHeight));
}
/**
 * Highest detail level the frame holds (§4.2). A keyless entity never opens an
 * empty key block, so it stays at full or drops to header.
 */
export function erdCardDetailLevel(fieldCount: number, keyCount: number, capacity: number, collapsed: boolean): ErdDetailLevel {
  if (collapsed) return 'header';
  if (fieldCount <= ERD_CARD_GEOMETRY.fullRows && fieldCount <= capacity) return 'full';
  // Keys level: every PK/FK/UK row plus one overflow row when fields stay hidden.
  if (keyCount > 0 && keyCount + (keyCount < fieldCount ? 1 : 0) <= capacity) return 'keys';
  return 'header';
}
export interface ErdRow {
  readonly field: SemanticPort;
  readonly y: number;
  readonly height: number;
  readonly name: readonly string[];
  /** Font size used to paint `name` in world units (default `ERD_GEOMETRY.fontSize`). */
  readonly nameFontSize?: number;
  readonly type: readonly string[];
  /** Key badges this row carries (`PK`, `FK`, `UK`); empty on an ordinary field. */
  readonly keys: readonly ("PK" | "FK" | "UK")[];
  /** Deterministic display identifier of the field (`F1`…), never ellipsized (§4.3). */
  readonly identifier: string;
  /** Left edge of the deterministic display identifier. */
  readonly identifierX: number;
  /** Left edge of the field name at this row: no gutter when the row has no key. */
  readonly nameX: number;
  /** Right edge the field type is right-aligned to, flush with the nullable chip. */
  readonly typeX: number;
  /** True when the row renders the `+N fields` overflow of the keys level (§4.2). */
  readonly overflow: boolean;
  /** Visible text that measured ellipsis shortened; the full text stays in `title`. */
  readonly truncated: readonly ("name" | "type")[];
}
export interface ErdCard {
  /** Profile entity the card presents. */
  readonly entity: string;
  /** Entity display identifier (`E1`…), always visible in the header (§4.3). */
  readonly identifier: string;
  /** Detail level painted from the base 16:9 frame (§4.2). */
  readonly detail: ErdDetailLevel;
  readonly title: string;
  /** One line: a card title is ellipsized, never wrapped (§4.3). */
  readonly titleLines: readonly string[];
  readonly titleTruncated: boolean;
  /** Title role actually painted: the title role, or the body role when the title shrank to fit. */
  readonly titleFontSize: number;
  readonly width: number;
  readonly height: number;
  readonly headerHeight: number;
  readonly rows: readonly ErdRow[];
  readonly collapsed: boolean;
  /**
   * Reserved key gutter of the whole card, or `0` when no row of the table
   * carries a key. A table with keys reserves one gutter for all of its rows so
   * the badges line up; a table without keys never leaves an empty column in
   * front of its field names.
   */
  readonly keyWidth: number;
  readonly radius: number;
  /** Total fields of the entity, painted in the header level (§4.2). */
  readonly fieldCount: number;
  /** Right edge (text-anchor end) of the entity identifier in the header band. */
  readonly headerIdentifierX: number;
  /** Fields the current detail level does not show. */
  readonly hiddenFields: number;
  /** True when the frame owns a type column (§4.3 collapses it, never hides it silently). */
  readonly typeColumn: boolean;
  /** Secondary type size in world units on a growing card. */
  readonly typeFontSize?: number;
  /** True when row names may shrink/wrap and grow the card vertically (phone L6). */
  readonly grow?: boolean;
}
/** Key badges of one field, in the order the notation reads them. */
export function erdKeyBadges(field: SemanticPort): ("PK" | "FK" | "UK")[] {
  // `fk` is a `reference` attribute or absent: presence, not truthiness, marks it.
  // Filtering on the truthiness of the value would keep a `false` in the tuple.
  const keys: ("PK" | "FK" | "UK")[] = [];
  if (erdFlag(field, 'pk')) keys.push('PK');
  if (field.attributes.fk !== undefined) keys.push('FK');
  if (erdFlag(field, 'uk')) keys.push('UK');
  return keys;
}
/** Width a badge string occupies at the body size, so the gutter is measured, not guessed. */
const badgeWidth = (text: string, measure?: LineMeasurer): number =>
  measure
    ? measure({ text, role: 'edge-label', availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false }).width
    : Array.from(text).length * ERD_GEOMETRY.fontSize * 0.6;
/** Wraps without truncation, breaking at identifier/punctuation boundaries where possible. */
export function wrapErdText(text: string, width: number, measure?: LineMeasurer, fontSize: number = ERD_GEOMETRY.fontSize): string[] {
  // The shared edge-label measurer uses the body size and may use a proportional font.
  const size = (value: string) => Math.max(Array.from(value).length * fontSize * 0.6,
    measure ? measure({ text: value, role: 'edge-label', availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false }).width * fontSize / ERD_GEOMETRY.fontSize : 0);
  const lines: string[] = [];
  let line = '';
  // RC3: the break class carried a literal `s` where it meant `\s`, so every
  // word offered a break after an `s`, and the per-character fallback then cut
  // a word that did not fit its column. Break opportunities are now whitespace,
  // identifier punctuation and the lower-to-upper camel boundary only, and a
  // word is never split: it opens a new line when it does not fit the current
  // one, and keeps its own line when it is wider than the column so the full
  // text survives the wrap (measured ellipsis is a later lot).
  const words = text.replace(/([a-z0-9])([A-Z])/g, '$1\u200b$2').split(/(?<=[\s_|(),.;:\u200b])/u);
  for (const word of words) {
    const clean = word.replaceAll('\u200b', '');
    if (line !== '' && size((line + clean).trimEnd()) > width) {
      lines.push(line);
      line = '';
    }
    line += clean;
  }
  if (line !== '' || lines.length === 0)
    lines.push(line);
  return lines;
}
/** Width a string occupies at `fontSize` world units, from the injected measurer. */
export function erdTextWidth(text: string, measure?: LineMeasurer, fontSize: number = ERD_GEOMETRY.fontSize): number {
  // The injected measurer reports the edge-label role at the token body size and
  // may use a proportional font; the card asks for other sizes on the same grid.
  const measured = measure
    ? measure({ text, role: 'edge-label', availableWidth: Number.MAX_SAFE_INTEGER, allocatedLines: 1, folded: false }).width * fontSize / ERD_GEOMETRY.fontSize
    : 0;
  return Math.max(Array.from(text).length * fontSize * 0.6, measured);
}
export interface ErdEllipsis {
  readonly line: string;
  readonly truncated: boolean;
}
/**
 * Measured single-line ellipsis (DESIGN-r2 §4.3): one line per row, the type
 * column ellipsized before the name, and never a word cut in half. The cut is
 * taken at a code-point boundary (the truncation unit the engine already uses,
 * so a surrogate pair is never split) and then backed up to the end of the last
 * complete word whenever the text has a word boundary to back up to; a single
 * over-long identifier is cut with the ellipsis that marks it as cut, and its
 * whole text stays in the card's `<title>`.
 */
export function ellipsizeErdText(text: string, width: number, measure?: LineMeasurer, fontSize: number = ERD_GEOMETRY.fontSize): ErdEllipsis {
  if (text === '' || erdTextWidth(text, measure, fontSize) <= width) return { line: text, truncated: false };
  const kept = Array.from(text);
  while (kept.length > 1 && erdTextWidth(kept.join('').trimEnd() + '…', measure, fontSize) > width) kept.pop();
  const prefix = kept.join('').trimEnd();
  // Never end on a partial word: drop the trailing fragment when a boundary exists.
  const whole = /[\s_|(),.;:]/u.test(prefix) ? prefix.replace(/[\s_|(),.;:]+[^\s_|(),.;:]*$/u, '').trimEnd() : '';
  // A first word wider than the budget is never cut in half: the row keeps the
  // bare ellipsis, and the whole value travels in the card title and the annex.
  const cutOnBoundary = prefix === text || /^[\s_|(),.;:]/u.test(text.slice(prefix.length));
  return { line: (whole !== "" ? whole : cutOnBoundary ? prefix : "") + "…", truncated: true };
}
export interface ErdTitleFit {
  readonly line: string;
  readonly truncated: boolean;
  /** Painted title role: title role, or the body role after shrinking to fit. */
  readonly fontSize: number;
}
/**
 * Title-only fit: a title is never reduced to a bare ellipsis. The full title
 * first uses the width up to the id badge at the title role, then shrinks to
 * the body role — the smallest card text role. Only then is it cut: at a word
 * boundary when one yields a prefix, otherwise by characters, keeping at
 * least the first six code points plus the ellipsis. The whole name stays in
 * the card `<title>`.
 */
export function fitErdTitle(text: string, width: number, measure?: LineMeasurer): ErdTitleFit {
  for (const fontSize of [ERD_GEOMETRY.titleFontSize, ERD_GEOMETRY.fontSize] as const)
    if (erdTextWidth(text, measure, fontSize) <= width) return { line: text, truncated: false, fontSize };
  const fontSize = ERD_GEOMETRY.fontSize;
  const cut = ellipsizeErdText(text, width, measure, fontSize);
  if (cut.line.replace('…', '').trim() !== '') return { ...cut, fontSize };
  const chars = Array.from(text);
  let keep = Math.min(chars.length, 6);
  while (keep < chars.length && erdTextWidth(chars.slice(0, keep + 1).join('') + '…', measure, fontSize) <= width) keep++;
  return { line: chars.slice(0, keep).join('') + '…', truncated: true, fontSize };
}
export interface ErdFieldNameFit {
  readonly lines: readonly string[];
  readonly truncated: boolean;
  readonly fontSize: number;
}
/** Minimum painted body size in CSS px (DESIGN-r2 §3.1). */
export const ERD_BODY_FLOOR = 11;
export interface ErdFieldNameFitOptions {
  /** Allow wrapping onto extra lines (growing the card vertically). */
  readonly grow?: boolean;
  /** Minimum world font size when shrinking (default `11` when `grow` is true). */
  readonly minFontSize?: number;
  /** Maximum lines when wrapping (default `3` when `grow` is true, else `1`). */
  readonly maxLines?: number;
}
const erdNameLineStep = (fontSize: number): number => Math.max(12, Math.round(fontSize * 1.4));
const erdNameRowHeight = (lineCount: number, fontSize: number): number => {
  if (lineCount <= 1) return ERD_CARD_GEOMETRY.rowHeight;
  const firstBaseline = Math.round(ERD_CARD_GEOMETRY.rowHeight * 0.5 + fontSize * 0.35);
  return Math.max(ERD_CARD_GEOMETRY.rowHeight, firstBaseline + (lineCount - 1) * erdNameLineStep(fontSize) + 8);
};
/**
 * A cut that never paints wider than `width`: the cut itself when it fits, the
 * bare ellipsis when that fits, nothing at all when even the ellipsis does not.
 * `ellipsizeErdText` reads a word boundary, not the measured width, so the
 * prefix it keeps can still overflow a budget narrower than that prefix.
 */
function clampErdCut(line: string, width: number, measure: LineMeasurer | undefined, fontSize: number): string {
  if (erdTextWidth(line, measure, fontSize) <= width) return line;
  return erdTextWidth('…', measure, fontSize) <= width ? '…' : '';
}
function cutErdWithMinPrefix(text: string, width: number, measure: LineMeasurer | undefined, fontSize: number, minChars: number): string {
  const cut = ellipsizeErdText(text, width, measure, fontSize);
  const kept = Array.from(cut.line.replace('…', '').trim());
  if (kept.length >= minChars) return cut.line;
  const chars = Array.from(text);
  let keep = 0;
  while (keep < chars.length && erdTextWidth(chars.slice(0, keep + 1).join('') + '…', measure, fontSize) <= width) keep += 1;
  if (keep > 0) return chars.slice(0, keep).join('') + '…';
  // No prefix fits: the bare ellipsis when it fits, otherwise nothing (L6).
  return clampErdCut(cut.line, width, measure, fontSize);
}
/**
 * Field-name fit: shrink first (down to `minFontSize`, at least 11 units), then
 * wrap on word, underscore and camelCase boundaries when the card can grow,
 * and cut with an ellipsis only as the last resort, keeping six chars when they fit.
 */
export function fitErdFieldName(
  text: string, width: number, measure?: LineMeasurer, options?: ErdFieldNameFitOptions,
): ErdFieldNameFit {
  return fitFieldNameWithin(text, width, measure, options, ERD_GEOMETRY.fontSize);
}

function fitFieldNameWithin(
  text: string, width: number, measure: LineMeasurer | undefined, options: ErdFieldNameFitOptions | undefined, defaultSize: number,
): ErdFieldNameFit {
  if (text === '') return { lines: [''], truncated: false, fontSize: defaultSize };
  const grow = options?.grow ?? false;
  const minFontSize = Math.max(ERD_BODY_FLOOR, Math.min(defaultSize, options?.minFontSize ?? (grow ? ERD_BODY_FLOOR : defaultSize)));
  const maxLines = grow ? Math.max(1, options?.maxLines ?? 3) : 1;
  for (let fontSize = defaultSize; fontSize >= minFontSize; fontSize -= 1) {
    if (erdTextWidth(text, measure, fontSize) <= width) return { lines: [text], truncated: false, fontSize };
  }
  if (!grow) {
    const cut = ellipsizeErdText(text, width, measure, minFontSize);
    // Same measured clamp as the last-resort cut: a boundary prefix that does
    // not fit the budget never reaches the row.
    return { lines: [clampErdCut(cut.line, width, measure, minFontSize)], truncated: cut.truncated, fontSize: minFontSize };
  }
  if (maxLines > 1) {
    for (let targetLines = 2; targetLines <= maxLines; targetLines += 1) {
      for (let fontSize = defaultSize; fontSize >= minFontSize; fontSize -= 1) {
        const wrapped = wrapErdText(text, width, measure, fontSize);
        if (wrapped.length <= targetLines && wrapped.every(line => erdTextWidth(line.trimEnd(), measure, fontSize) <= width)) {
          return { lines: wrapped, truncated: false, fontSize };
        }
      }
    }
  }
  const fontSize = minFontSize;
  const wrapped = maxLines > 1 ? wrapErdText(text, width, measure, fontSize) : [text];
  const prefixLines: string[] = [];
  let consumed = 0;
  for (let i = 0; i < Math.min(wrapped.length, maxLines - 1); i += 1) {
    const candidate = wrapped[i]!;
    if (erdTextWidth(candidate.trimEnd(), measure, fontSize) > width) break;
    prefixLines.push(candidate);
    consumed += candidate.length;
  }
  const rest = text.slice(consumed);
  return {
    lines: [...prefixLines, cutErdWithMinPrefix(rest, width, measure, fontSize, 6)],
    truncated: true,
    fontSize,
  };
}
/** Deterministic entity display identifiers `E1…En`, from the canonical ID order (§4.3). */
export function erdEntityCodes(document: SemanticDocument): Map<EntityRef, string> {
  const codes = new Map<EntityRef, string>();
  Object.keys(document.entities).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).forEach((id, index) => codes.set(id as EntityRef, 'E' + (index + 1)));
  return codes;
}
/** Deterministic field display identifiers `F1…Fm` per entity, from the canonical ID order (§4.3). */
export function erdFieldCodes(document: SemanticDocument, entity: string): Map<string, string> {
  const codes = new Map<string, string>();
  Object.values(document.ports).filter(p => p.owner === entity).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach((field, index) => codes.set(field.id, 'F' + (index + 1)));
  return codes;
}
/** Row order of the full level: PK rows first, then other keys, then plain fields (§4.3). */
function erdRowOrder(fields: readonly SemanticPort[]): SemanticPort[] {
  const rank = (field: SemanticPort): number => (erdFlag(field, 'pk') ? 0 : erdKeyBadges(field).length > 0 ? 1 : 2);
  return [...fields].sort((a, b) => rank(a) - rank(b));
}
export interface MeasureErdCardOptions {
  /** Allow rows to wrap and grow the card vertically beyond the 16:9 frame. */
  readonly grow?: boolean;
  /** Minimum world font size for field names when shrinking. */
  readonly minFontSize?: number;
  /** Committed phone zoom, used to convert the CSS body floor to world units. */
  readonly scale?: number;
  /** Optional minimum card height (e.g. a folded card keeping its planned box). */
  readonly frameHeight?: number;
}
export function measureErdCard(
  document: SemanticDocument, entity: EntityRef, collapsed = false, measure?: LineMeasurer, width: number = ERD_GEOMETRY.width, options?: MeasureErdCardOptions,
): ErdCard {
  const t = ERD_GEOMETRY, frame = ERD_CARD_GEOMETRY;
  const grow = options?.grow ?? false;
  // Sizes are integral world units. Below 320 px the stack is scaled down,
  // so both body columns must reserve enough units before line breaking.
  const bodyFloor = grow ? Math.ceil(ERD_BODY_FLOOR / (options?.scale ?? 1)) : t.fontSize;
  const minFontSize = grow ? Math.max(bodyFloor, options?.minFontSize ?? 0) : options?.minFontSize ?? t.fontSize;
  const typeBudgetSize = grow ? Math.max(12, bodyFloor) : t.fontSize;
  const baseHeight = erdCardHeight(width), headerHeight = Math.min(frame.headerHeight, baseHeight);
  const title = erdText(document.entities[entity]!.attributes, 'name');
  const identifier = erdEntityCodes(document).get(entity) ?? 'E1';
  const fields = erdFields(document, entity);
  const keyed = fields.filter(field => erdKeyBadges(field).length > 0);
  const detail = erdCardDetailLevel(fields.length, keyed.length, erdRowCapacity(width), collapsed);
  const ordered = detail === 'full' ? erdRowOrder(fields) : detail === 'keys' ? erdRowOrder(keyed) : [];
  const codes = erdFieldCodes(document, entity);
  const inner = width - 2 * t.padding;
  const badgeWidths = ordered.map(field => erdKeyBadges(field).join('/'));
  const widestBadge = badgeWidths.reduce((a, b) => (b.length > a.length ? b : a), '');
  const keyWidth = widestBadge === '' ? 0 : Math.min(t.keyWidth, badgeWidth(widestBadge, measure) + t.badgeGap);
  const identifierWidth = ordered.length === 0 ? 0 : Math.max(...ordered.map(field => erdTextWidth(codes.get(field.id) ?? '', measure))) + t.badgeGap;
  // The nullable chip (`NN`/`?`) hugs the right edge; the type is flush against it.
  const chipWidth = erdTextWidth('NN', measure);
  const types = ordered.map(field => erdText(field.attributes, 'dataType'));
  // §4.3: the type column collapses when every type is empty or the supported
  // unknown value, instead of painting a column of placeholders.
  const typeColumn = types.some(type => type !== '' && type.toLowerCase() !== 'unknown');
  // Scale the type cap as well as its text so a long type cannot reclaim
  // the space reserved for the primary field name on a phone.
  const typeCap = Math.min(t.typeWidth, Math.round(inner * 0.38)) * typeBudgetSize / t.fontSize;
  let typeWidth = typeColumn ? Math.min(typeCap, Math.max(...types.map(type => erdTextWidth(type, measure, typeBudgetSize)))) : 0;
  const nameColumn = (): number => inner - keyWidth - identifierWidth - (typeColumn ? typeWidth + t.badgeGap : 0) - chipWidth - t.badgeGap;
  if (nameColumn() < 48) typeWidth = Math.max(0, typeWidth - (48 - nameColumn()));
  if (grow && typeColumn) {
    const minTypeWidth = Math.min(typeWidth, erdTextWidth('…', measure, typeBudgetSize));
    const maxNameWidth = nameColumn() + typeWidth - minTypeWidth;
    let requiredNameWidth = nameColumn();
    for (const field of ordered) {
      const fit = fitErdFieldName(field.name, requiredNameWidth, measure, { grow, minFontSize });
      if (!fit.truncated) continue;
      // A wider browser font can push a whole identifier segment out of
      // the column. Fund the widest segment before falling back to a cut.
      const segments = wrapErdText(field.name, 0, measure, minFontSize);
      const widest = Math.ceil(Math.max(...segments.map(segment => erdTextWidth(segment.trimEnd(), measure, minFontSize))));
      if (widest <= maxNameWidth && wrapErdText(field.name, widest, measure, minFontSize).length <= 3) {
        requiredNameWidth = Math.max(requiredNameWidth, widest);
        continue;
      }
      const consumed = fit.lines.slice(0, -1).reduce((sum, line) => sum + line.length, 0);
      const rest = Array.from(field.name.slice(consumed));
      const prefix = rest.slice(0, 6).join('') + (rest.length > 6 ? '…' : '');
      requiredNameWidth = Math.max(requiredNameWidth, erdTextWidth(prefix, measure, minFontSize));
    }
    if (requiredNameWidth > nameColumn())
      typeWidth = Math.max(minTypeWidth, typeWidth - (requiredNameWidth - nameColumn()));
  }
  const nameWidth = Math.max(16, nameColumn());
  // Probe at the final column width. Keep the smallest single-line-first
  // fit for the whole table so wrapping never gives a field extra emphasis.
  const names = ordered.map(field => fitErdFieldName(field.name, nameWidth, measure, { grow, minFontSize }));
  const nameFontSize = grow ? Math.min(t.fontSize, ...names.map(name => name.fontSize)) : t.fontSize;
  // Keep the reserved width stable when capping the secondary text.
  const typeFontSize = Math.min(typeBudgetSize, nameFontSize);
  const foldWidth = erdTextWidth(collapsed ? '+' : '−', measure, t.titleFontSize);
  const headerIdentifierWidth = erdTextWidth(identifier, measure);
  // The header keeps the fold glyph and the entity identifier clear of the title.
  const headerRight = foldWidth + t.badgeGap + headerIdentifierWidth + t.badgeGap;
  const titleBudget = Math.max(16, width - 2 * t.padding - headerRight);
  const headerIdentifierX = width - strokeInset - t.padding - foldWidth - t.badgeGap;
  const titleText = fitErdTitle(title, titleBudget, measure);
  let y = headerHeight;
  const rows: ErdRow[] = ordered.map((field, index) => {
    const keys = erdKeyBadges(field);
    const probe = names[index]!;
    const name = grow && probe.fontSize !== nameFontSize
      ? fitFieldNameWithin(field.name, nameWidth, measure, { grow, minFontSize: nameFontSize }, nameFontSize)
      : probe;
    const type = ellipsizeErdText(typeColumn ? erdText(field.attributes, 'dataType') : '', typeWidth, measure, typeFontSize);
    const truncated: ("name" | "type")[] = [];
    if (name.truncated) truncated.push('name');
    if (type.truncated) truncated.push('type');
    const rowHeight = erdNameRowHeight(name.lines.length, name.fontSize);
    const row: ErdRow = {
      field, y, height: rowHeight, name: name.lines, nameFontSize: name.fontSize, type: typeColumn ? [grow ? clampErdCut(type.line, typeWidth, measure, typeFontSize) : type.line] : [],
      keys, identifier: codes.get(field.id) ?? '', identifierX: t.padding + keyWidth,
      nameX: t.padding + keyWidth + identifierWidth,
      typeX: width - t.padding - chipWidth - t.badgeGap,
      overflow: false, truncated
    };
    y += rowHeight;
    return row;
  });
  // One overflow row of the keys level, never a misleading partial composite key.
  const hiddenFields = fields.length - rows.length;
  if (detail === 'keys' && hiddenFields > 0 && rows.length < erdRowCapacity(width)) {
    const overflow: ErdRow = {
      field: rows.at(-1)!.field, y, height: frame.rowHeight,
      name: ['+' + hiddenFields + (hiddenFields === 1 ? ' field' : ' fields')], nameFontSize, type: [],
      keys: [], identifier: '', identifierX: t.padding + keyWidth, nameX: t.padding + keyWidth,
      typeX: width - t.padding - chipWidth - t.badgeGap, overflow: true, truncated: []
    };
    rows.push(overflow);
    y += frame.rowHeight;
  }
  const height = Math.max(baseHeight, options?.frameHeight ?? 0, grow ? y + frame.bottomInset : 0);
  return {
    entity, identifier, detail, title, titleLines: [titleText.line], titleTruncated: titleText.truncated, titleFontSize: titleText.fontSize,
    width, height, headerHeight, rows, collapsed, keyWidth, radius: t.radius,
    fieldCount: fields.length, headerIdentifierX, hiddenFields, typeColumn, ...(grow ? { grow: true, typeFontSize } : {})
  };
}
const ink = 'var(--st-semantic-text-primary, #172033)';
const paper = 'var(--st-semantic-surface-default, #ffffff)';
const subtle = 'var(--st-semantic-surface-subtle, #f8fafc)';
const border = 'var(--st-semantic-border-strong, #64748b)';
const strokeWidth = 'var(--st-component-diagramErd-strokeWidth, 1.5)';
/**
 * RC8: every token-dependent paint carries its own fallback, because a card
 * also paints outside a host stylesheet (isolated file, `img`, print). The
 * fallback is the token value, so a themed host paints exactly what a
 * stylesheet-less surface paints.
 */
const SIZE_FALLBACK: Readonly<Record<string, number>> = { fontSize: ERD_GEOMETRY.fontSize, titleFontSize: ERD_GEOMETRY.titleFontSize, lineHeight: ERD_GEOMETRY.lineHeight };
/**
 * RC8b: the fallback carries its unit. These sizes are presentation attributes,
 * and a bare `18` is not a valid `<length>`, so an inline host — where the
 * document's `svg:root` token block does not match, unlike a standalone file —
 * dropped the declaration and painted 16 px body text while every attribute
 * assertion still read 18.
 */
const tokenSize = (size: string): string => 'var(--st-component-diagramErd-' + size + ', ' + (SIZE_FALLBACK[size] ?? ERD_GEOMETRY.fontSize) + 'px)';
const fontFamily = 'var(--st-component-diagramErd-fontFamily, var(--st-font-sans, Inter, system-ui, sans-serif))';
/** Half of the card stroke in world units: the body sits inside the border, never on it. */
const strokeInset = ERD_GEOMETRY.strokeWidth / 2;
/**
 * Entity card of DESIGN-r2 §4: a plain group with the frame the plan computed.
 * Owner style rule of 04/12 still holds — a SQUARE
 * table (radius 0) whose only heavy edge is the accent on the LEFT, header band
 * over a subtle fill, zebra rows, key badges only on keyed rows.
 *
 * The anatomy adds the key/name/type columns of §4.3 with the deterministic
 * field identifier in its own column, an explicit PK block closed by a rule,
 * wrapped phone names and the detail level the frame can hold: full, keys with its
 * overflow row, or header with the entity name, identifier and field count.
 * Truncated text is marked (`data-erd-truncated`) and its whole value travels in
 * the card's `<title>`, so nothing is silently lost.
 */
export function renderErdCardSvg(card: ErdCard): string {
  const t = ERD_GEOMETRY, frame = ERD_CARD_GEOMETRY;
  const width = card.width - strokeInset;
  const text = (value: string, x: number, y: number, size: string | number = 'fontSize', attributes = '') =>
    '<text x="' + x + '" y="' + y + '" font-size="' + (typeof size === 'number' ? size + 'px' : tokenSize(size)) + '"' + attributes + '>' + escapeErdXml(value) + '</text>';
  const surface = '<rect data-erd-card-surface="" width="' + card.width + '" height="' + card.height + '" rx="' + card.radius + '" fill="' + paper + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
  const band = '<rect data-erd-header-band="" width="' + width + '" height="' + card.headerHeight + '" fill="' + subtle + '"/>';
  const headerRule = '<path data-erd-header-rule="" d="M0 ' + card.headerHeight + 'H' + width + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
  const titleBaseline = Math.round(card.headerHeight / 2 + card.titleFontSize * 0.4);
  const titleToken = card.titleFontSize >= ERD_GEOMETRY.titleFontSize ? tokenSize('titleFontSize') : tokenSize('fontSize');
  const head = headerRule
    + '<text x="' + t.padding + '" y="' + titleBaseline + '" font-size="' + titleToken + '" data-erd-title=""' + (card.titleTruncated ? ' data-erd-truncated="title"' : '') + '>' + escapeErdXml(card.titleLines[0] ?? '') + '</text>'
    + text(card.identifier, card.headerIdentifierX, titleBaseline, 'fontSize', ' data-erd-identifier="" text-anchor="end"')
    + text(card.collapsed ? '+' : '−', card.width - strokeInset - t.padding, titleBaseline, 'titleFontSize', ' data-erd-fold-indicator="" text-anchor="end"');
  // Badges and types align with the first line of a wrapped name.
  const rowBaseline = (row: ErdRow): number => row.y + Math.round(frame.rowHeight * 0.7);
  const pkRows = card.rows.filter(row => row.keys.includes('PK')).length;
  let rows = '';
  card.rows.forEach((row, index) => {
    const truncated = row.truncated.length === 0 ? '' : ' data-erd-truncated="' + row.truncated.join(',') + '"';
    // The overflow row is a count, not a field: it carries no field identity, so
    // `data-erd-field` stays one-to-one with the rows a detail level shows.
    rows += row.overflow
      ? '<g data-erd-overflow="' + card.hiddenFields + '">'
      : '<g data-erd-field="' + escapeErdXml(row.field.id) + '"' + (row.identifier === '' ? '' : ' data-erd-identifier="' + row.identifier + '"') + truncated + '>';
    if (card.grow && !row.overflow && row.truncated.includes('name'))
      rows += '<title>' + escapeErdXml(row.field.name) + '</title>';
    // Zebra stripes on odd rows; the header rule already separates row zero.
    if (index % 2 === 1)
      rows += '<rect data-erd-zebra="" y="' + row.y + '" width="' + width + '" height="' + row.height + '" fill="' + subtle + '"/>';
    if (index > 0)
      rows += '<path d="M0 ' + row.y + 'H' + width + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
    // Badges only where the row carries a key: an ordinary field keeps its column.
    if (row.keys.length > 0)
      rows += text(row.keys.join('/'), t.padding, rowBaseline(row), 'fontSize', ' data-erd-key="' + row.keys.join('/') + '"');
    if (row.identifier !== '')
      rows += text(row.identifier, row.identifierX, rowBaseline(row), 'fontSize', ' data-erd-field-identifier=""');
    const nameSize = row.nameFontSize ?? t.fontSize;
    // Reduced phone sizes are fixed by measured line breaks and the CSS
    // floor. Theme font-size overrides cannot resize these runs independently.
    // Keys, identifiers and nullability retain the body size in their gutters.
    const nameFontAttr = nameSize >= t.fontSize ? tokenSize('fontSize') : nameSize + 'px';
    const firstNameBaseline = nameSize >= t.fontSize && row.name.length <= 1
      ? rowBaseline(row)
      : row.y + Math.round(frame.rowHeight * 0.5 + nameSize * 0.35);
    const nameStep = erdNameLineStep(nameSize);
    row.name.forEach((line, lineIndex) => {
      rows += '<text x="' + row.nameX + '" y="' + (firstNameBaseline + lineIndex * nameStep) + '" font-size="' + nameFontAttr + '" data-erd-name="">' + escapeErdXml(line) + '</text>';
    });
    if (row.type.length > 0)
      rows += text(row.type[0] ?? '', row.typeX, rowBaseline(row), card.typeFontSize ?? 'fontSize', ' data-erd-type="" text-anchor="end"');
    if (!row.overflow)
      rows += text(erdFlag(row.field, 'nullable') ? '?' : 'NN', width - t.padding, rowBaseline(row), 'fontSize', ' data-erd-nullable="" text-anchor="end"');
    rows += '</g>';
  });
  // The PK block closes with its own rule, so the primary key reads as a block
  // instead of an accident of row order (§4.2/§4.3).
  const pkEndRow = pkRows > 0 ? card.rows[pkRows - 1] : undefined;
  const pkRule = card.detail === 'full' && pkEndRow !== undefined && pkRows < card.rows.length
    ? '<path data-erd-pk-rule="" d="M0 ' + (pkEndRow.y + pkEndRow.height) + 'H' + width + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>'
    : '';
  // Header level: the frame keeps the entity name, its identifier and the field
  // count, and paints no row at all (§4.2).
  const count = card.detail === 'header'
    ? text(card.fieldCount + (card.fieldCount === 1 ? ' field' : ' fields'), t.padding, card.headerHeight + Math.round(frame.rowHeight * 0.9), 'fontSize', ' data-erd-field-count=""')
    : '';
  const body = '<g data-erd-card-body="" transform="translate(' + strokeInset + ' ' + strokeInset + ')">' + band + head + rows + pkRule + count + '</g>';
  // The left accent closes the card: painted over the body so the stripes and
  // rules never interrupt it, exactly like the r7 card's `border-left`.
  const accent = '<rect data-erd-card-accent="" width="' + t.accentWidth + '" height="' + card.height + '" fill="' + border + '"/>';
  // Every visible line of the card, so a host without the SVG can still read it.
  // The title carries the WHOLE name and type, which is what makes a measured
  // ellipsis safe: the row shows a marked prefix, the text keeps everything.
  const fullText = [card.title + ' (' + card.identifier + ')', ...card.rows.filter(row => !row.overflow).map(row => row.identifier + ' ' + row.field.name + (row.type.length > 0 ? ' ' + erdText(row.field.attributes, 'dataType') : ''))]
    .join(' · ');
  // RC1: a card is a plain group with explicit geometry, never a nested
  // percentage-sized SVG. `width="100%"` resolved against the host viewport
  // instead of the card frame, so every card painted at a size the layout
  // never computed and then covered the connectors and markers around it. The
  // frame travels on data attributes, so a serialized SVG stays readable
  // without a DOM.
  // CSP: the card carries no inline `style` attribute. A strict host
  // (`style-src-attr 'unsafe-hashes' <hash>`) hashes every style attribute it
  // allows, so a fallback-carrying style string would be blocked and the card
  // would paint with the document defaults. Presentation attributes resolve the
  // same tokens and fallbacks, inherit into the card text and stay outside
  // `style-src-attr`.
  return '<g data-erd-card="" class="st-diagramErdCard" data-erd-card-width="' + card.width + '" data-erd-card-height="' + card.height + '" data-erd-detail="' + card.detail + '" font-family="' + fontFamily + '" fill="' + ink + '">'
    + '<title>' + escapeErdXml(fullText) + '</title>' + surface + body + accent + '</g>';
}
export interface ErdMarker {
  readonly lines: readonly (readonly [
    Vec2,
    Vec2
  ])[];
  readonly circle?: {
    readonly center: Vec2;
    readonly radius: number;
  };
}
/**
 * IE cardinality marker geometry of DESIGN-r2 §7, in local coordinates: `t` is the
 * distance outward from the card and `v` the perpendicular displacement. Bars span
 * v = -7..7 at t = 6 (maximum marker) and t = 16 (minimum marker); the crow's foot
 * joins (11, 0) to (2, -7), (2, 0) and (2, 7); the optional circle has radius 3.5
 * at t = 16. The envelope is 22 x 16 and the endpoint stub 24.
 */
export const ERD_MARKER_GEOMETRY = { near: 6, far: 16, apex: 11, toe: 2, half: 7, radius: 3.5 } as const;
/** The outward direction follows the edge away from the card. */
export function erdMarkerGeometry(cardinality: ErdCardinality, anchor: Vec2, direction: Vec2): ErdMarker {
  const n = Math.hypot(direction.x, direction.y) || 1, dx = direction.x / n, dy = direction.y / n;
  const p = (along: number, across: number): Vec2 => ({ x: anchor.x + dx * along - dy * across, y: anchor.y + dy * along + dx * across });
  const g = ERD_MARKER_GEOMETRY;
  const many = cardinality.endsWith('n'), optional = cardinality.startsWith('0');
  const lines: [
    Vec2,
    Vec2
  ][] = many ? [[p(g.apex, 0), p(g.toe, -g.half)], [p(g.apex, 0), p(g.toe, 0)], [p(g.apex, 0), p(g.toe, g.half)]] : [[p(g.near, -g.half), p(g.near, g.half)]];
  if (!optional)
    lines.push([p(g.far, -g.half), p(g.far, g.half)]);
  return { lines, ...(optional ? { circle: { center: p(g.far, 0), radius: g.radius } } : {}) };
}
export function renderErdMarkerSvg(cardinality: ErdCardinality, anchor: Vec2, direction: Vec2): string {
  const marker = erdMarkerGeometry(cardinality, anchor, direction);
  return '<g data-erd-marker="' + cardinality + '" stroke="' + border + '" stroke-width="' + strokeWidth + '" fill="none">' + marker.lines.map(([a, b]) => '<path d="M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y + '"/>').join('') + (marker.circle ? '<circle cx="' + marker.circle.center.x + '" cy="' + marker.circle.center.y + '" r="' + marker.circle.radius + '" fill="' + paper + '"/>' : '') + '</g>';
}
/** Escaped native HTML shared verbatim by both framework hosts; always includes folded fields. */
export function renderErdTable(document: SemanticDocument): string {
  const e = escapeErdXml;
  const entities = Object.values(document.entities).sort((a, b) => a.id < b.id ? -1 : 1);
  const endpoint = (target: string) => { const p = document.ports[target]; return p ? erdText(document.entities[p.owner]!.attributes, 'name') + '.' + p.name : erdText(document.entities[target]?.attributes ?? {}, 'name'); };
  let html = '<details class="st-diagramErdTable"><summary>Entities, fields and relations</summary><table><caption>Entities and fields</caption><thead><tr><th scope="col">Entity</th><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Key</th><th scope="col">Foreign key</th><th scope="col">Nullable</th></tr></thead><tbody>';
  for (const entity of entities)
    for (const field of erdFields(document, entity.id))
      html += '<tr data-erd-table-field="' + e(field.id) + '"><th scope="row">' + e(erdText(entity.attributes, 'name')) + '</th><td>' + e(field.name) + '</td><td>' + e(erdText(field.attributes, 'dataType')) + '</td><td>' + [erdFlag(field, 'pk') ? 'PK' : '', field.attributes.fk ? 'FK' : ''].filter(Boolean).join(' ') + '</td><td>' + e(endpoint(erdText(field.attributes, 'fk'))) + '</td><td>' + (erdFlag(field, 'nullable') ? 'Yes' : 'No') + '</td></tr>';
  html += '</tbody></table><table><caption>Relations</caption><thead><tr><th scope="col">From</th><th scope="col">Cardinality</th><th scope="col">Role</th><th scope="col">To</th><th scope="col">Cardinality</th><th scope="col">Role</th></tr></thead><tbody>';
  for (const relation of Object.values(document.relations).sort((a, b) => a.id < b.id ? -1 : 1))
    html += '<tr data-erd-table-relation="' + e(relation.id) + '">' + ['from', 'to'].map(role => '<td>' + e(endpoint(relation.endpoints.find(end => end.role === role)?.target ?? '')) + '</td><td>' + e(erdText(relation.attributes, role + 'Cardinality')) + '</td><td>' + e(erdText(relation.attributes, role + 'Role') || (role === 'to' ? erdText(relation.attributes, 'label') || erdText(relation.attributes, 'name') : '')) + '</td>').join('') + '</tr>';
  return html + '</tbody></table></details>';
}
export interface ErdLabelEntry {
  readonly id: string;
  readonly route: readonly Vec2[];
  readonly size: {
    readonly width: number;
    readonly height: number;
  };
}
/** Keep every role readable: crowded labels move to a free box with a leader instead of disappearing. */
export function placeErdRoleLabels(entries: readonly ErdLabelEntry[], blockers: readonly Rect[], margin: number): Map<string, {
  box: Rect;
  leader?: readonly Vec2[];
}> {
  const out = new Map<string, {
    box: Rect;
    leader?: readonly Vec2[];
  }>(), occupied = [...blockers];
  const normal = placeEdgeLabels(entries, blockers, margin);
  for (const entry of entries) {
    const placement = normal.get(entry.id);
    if (placement) {
      out.set(entry.id, { box: placement.box });
      occupied.push(placement.box);
    }
  }
  const free = (box: Rect) => occupied.every(b => !rectsIntersect({ x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin }, b));
  for (const entry of entries) {
    if (out.has(entry.id))
      continue;
    const initial = edgeLabelPlacement(entry.route, entry.size);
    if (!initial)
      continue;
    let box: Rect | undefined;
    for (let ring = 1; ring <= 64 && !box; ring++)
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const candidate = { ...initial.box, x: initial.box.x + dx! * ring * ERD_GEOMETRY.rowHeight, y: initial.box.y + dy! * ring * ERD_GEOMETRY.rowHeight };
        if (free(candidate)) {
          box = candidate;
          break;
        }
      }
    if (!box)
      box = { ...initial.box, x: Math.max(0, ...occupied.map(b => b.x + b.width)) + ERD_GEOMETRY.padding };
    const end = { x: Math.max(box.x, Math.min(initial.centre.x, box.x + box.width)), y: Math.max(box.y, Math.min(initial.centre.y, box.y + box.height)) };
    out.set(entry.id, { box, leader: [initial.centre, end] });
    occupied.push(box);
  }
  return out;
}
