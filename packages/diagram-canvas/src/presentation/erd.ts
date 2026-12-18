import { foldToggleBox } from './diagramCardModel.js';
import { toggleGlyph } from './foldToggle.js';
import { ERD_ROUTE_GEOMETRY } from '../layout/erdRoute.js';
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
 * One grid width. Only uniform cards derive height from the width.
 * Band sizing needs the plan's frameHeight. A single card measures its content first.
 */
export type ErdCardSizing = 'content' | 'uniform' | 'band';
export const ERD_PHONE_FONT_SIZE = 14;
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
export type ErdDetailLevel = 'full' | 'partial' | 'header';
/** Exact 16:9 frame height of a card width. */
export const erdCardHeight = (width: number): number => (width * 9) / 16;
/** Rows a frame of this width can hold: `floor((height − 36 − 4) / 24)` (§4.2). */
export function erdRowCapacity(width: number): number {
  return Math.max(0, Math.floor((erdCardHeight(width) - ERD_CARD_GEOMETRY.headerHeight - ERD_CARD_GEOMETRY.bottomInset) / ERD_CARD_GEOMETRY.rowHeight));
}
/** An overflowing preview must fit every key and the final count together. */
export function erdCardDetailLevel(fieldCount: number, keyCount: number, capacity: number, collapsed: boolean): ErdDetailLevel {
  if (collapsed || capacity < 1) return 'header';
  if (fieldCount <= capacity) return 'full';
  return keyCount < capacity ? 'partial' : 'header';
}
export type ErdRow = ErdRowContent & (
  | { readonly overflow: false; readonly field: SemanticPort }
  | { readonly overflow: true }
);
interface ErdRowContent {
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
  /** Visible text that measured ellipsis shortened; the full text stays in `title`. */
  readonly truncated: readonly ("name" | "type")[];
}
export interface ErdCard {
  /** Profile entity the card presents. */
  readonly entity: string;
  /** Entity display identifier (`E1`…), always visible in the header (§4.3). */
  readonly identifier: string;
  /** Detail level after selection and folding. */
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
  readonly typeFontSize: number;
  /** Accessible names and types, including fields omitted from the preview. */
  readonly description: string;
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
/** Wraps without truncation, breaking at identifier/punctuation boundaries where possible. */
export function wrapErdText(text: string, width: number, measure?: LineMeasurer, fontSize: number = ERD_GEOMETRY.fontSize): string[] {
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
    if (line !== '' && erdTextWidth((line + clean).trimEnd(), measure, fontSize) > width) {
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
/** Minimum painted body size in CSS px (DESIGN-r2 §3.1). */
export const ERD_BODY_FLOOR = 11;

// Card columns can cut identifiers. Keep pill fitting independent of this rule.
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const clusters = (text: string): string[] => Array.from(graphemes.segment(text), part => part.segment);
function fitColumn(text: string, width: number, sizeOf: (text: string) => number): ErdEllipsis {
  if (sizeOf(text) <= width) return { line: text, truncated: false };
  const chars = clusters(text);
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (sizeOf(chars.slice(0, mid).join('').trimEnd() + '…') <= width) lo = mid;
    else hi = mid - 1;
  }
  const prefix = chars.slice(0, lo).join('').trimEnd();
  const whole = prefix.replace(/[\s_|(),.;:]+[^\s_|(),.;:]*$/u, '').trimEnd();
  const kept = clusters(whole).length >= 6 ? whole : prefix;
  return { line: sizeOf('…') <= width ? kept + '…' : '', truncated: true };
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
/** Compatibility options. The former growing mode selects the phone role. */
export interface ErdFieldNameFitOptions {
  readonly grow?: boolean;
  readonly minFontSize?: number;
  readonly maxLines?: number;
}
export interface ErdFieldNameFit {
  readonly lines: readonly string[];
  readonly truncated: boolean;
  readonly fontSize: number;
}
export function fitErdFieldName(text: string, width: number, measure?: LineMeasurer, options?: ErdFieldNameFitOptions): ErdFieldNameFit {
  const fontSize = options?.grow ? ERD_PHONE_FONT_SIZE : ERD_GEOMETRY.fontSize;
  const fit = fitColumn(text, width, value => erdTextWidth(value, measure, fontSize));
  return { lines: [fit.line], truncated: fit.truncated, fontSize };
}

export interface MeasureErdCardOptions {
  /** @deprecated Use phone for compact typography. */
  readonly grow?: boolean;
  /** @deprecated Each mode now has a fixed size. */
  readonly minFontSize?: number;
  readonly scale?: number;
  /** For band sizing pass the planned frameHeight to match the tallest card in the row. */
  readonly sizing?: ErdCardSizing;
  readonly phone?: boolean;
  /** Grid solver fallback when full content exceeds the readable height. */
  readonly limited?: boolean;
  /** Repeated phone occurrences show keys and the remaining count. */
  readonly reference?: boolean;
  /** A band or a folded card keeps its planned box. */
  readonly frameHeight?: number;
}

function selectedFields(document: SemanticDocument, fields: SemanticPort[], capacity: number): SemanticPort[] {
  const ordered = erdRowOrder(fields);
  if (fields.length <= capacity) return ordered;
  const referenced = new Set(Object.values(document.relations).flatMap(relation => relation.endpoints.map(end => end.target)));
  // Higher bits take precedence. Only plain fields use endpoint,
  // nullability and type information to break a tie.
  const priority = (field: SemanticPort): number => {
    if (erdFlag(field, 'pk')) return 16;
    if (erdKeyBadges(field).length) return 8;
    const type = erdText(field.attributes, 'dataType');
    return (referenced.has(field.id) ? 4 : 0) + (erdFlag(field, 'nullable') ? 0 : 2)
      + (type && type.toLowerCase() !== 'unknown' ? 1 : 0);
  };
  // Stable selection breaks ties by ordinal/id. Restore source order within
  // the three display groups so a priority change never renumbers a field.
  const chosen = new Set([...ordered].sort((a, b) => priority(b) - priority(a)).slice(0, capacity - 1));
  return ordered.filter(field => chosen.has(field));
}

export function measureErdCard(
  document: SemanticDocument, entity: EntityRef, collapsed = false, measure?: LineMeasurer, width: number = ERD_GEOMETRY.width, options: MeasureErdCardOptions = {},
): ErdCard {
  const t = ERD_GEOMETRY, frame = ERD_CARD_GEOMETRY;
  const uniform = options.sizing === 'uniform';
  const phone = options.phone ?? options.grow ?? false;
  const fontSize = phone ? ERD_PHONE_FONT_SIZE : t.fontSize;
  const title = erdText(document.entities[entity]!.attributes, 'name');
  const identifier = erdEntityCodes(document).get(entity) ?? 'E1';
  const fields = erdFields(document, entity);
  const keyCount = fields.filter(field => erdKeyBadges(field).length > 0).length;
  const limit = uniform || options.limited ? erdRowCapacity(width) : frame.fullRows;
  const capacity = options.reference ? Math.min(limit, keyCount + 1) : limit;
  const detail = erdCardDetailLevel(fields.length, keyCount, capacity, collapsed);
  const ordered = detail === 'header' ? [] : selectedFields(document, fields, capacity);
  const codes = erdFieldCodes(document, entity);
  const description = fields.map(field => [codes.get(field.id), field.name, erdText(field.attributes, 'dataType')].join(' ').trimEnd()).join(' · ');
  const sizeOf = (text: string): number => text === '' ? 0 : erdTextWidth(text, measure, fontSize);
  const widest = (values: string[]): number => Math.max(0, ...values.map(sizeOf));
  const badges = widest(ordered.map(field => erdKeyBadges(field).join('/')));
  const keyWidth = badges > 0 ? badges + t.badgeGap : 0;
  const identifierWidth = widest(ordered.map(field => codes.get(field.id)!)) + t.badgeGap;
  const chipWidth = widest(['NN', '?']);
  const types = ordered.map(field => erdText(field.attributes, 'dataType'));
  const typeColumn = types.some(type => type !== '' && type.toLowerCase() !== 'unknown');
  const inner = width - t.strokeWidth - 2 * t.padding;
  const budget = inner - keyWidth - identifierWidth - chipWidth - t.badgeGap * (typeColumn ? 2 : 1);
  const names = ordered.map(field => field.name);
  let typeWidth = 0;
  if (typeColumn) {
    // Fund a useful name prefix before the secondary type. Spend any spare
    // width on complete names first, then let the type reclaim the remainder.
    const prefix = (values: string[], count: number) => Math.max(0, ...values.map(value =>
      Math.min(sizeOf(value), sizeOf(clusters(value).slice(0, count).join('') + '…'))));
    const cap = Math.min(t.typeWidth, Math.round(inner * 0.38), widest(types));
    const minimum = Math.max(sizeOf('…'), Math.min(prefix(types, 3), budget - prefix(names, 6)));
    typeWidth = Math.min(cap, Math.max(minimum, budget - widest(names)));
  }
  const nameWidth = budget - typeWidth;
  const headerIdentifierX = foldToggleBox(width, frame.headerHeight).x;
  const titleBudget = headerIdentifierX - erdTextWidth(identifier, measure) - t.badgeGap - t.padding;
  const titleText = fitErdTitle(title, titleBudget, measure);
  const identifierX = t.padding + keyWidth, typeX = width - t.strokeWidth - t.padding - chipWidth - t.badgeGap;
  const rows: ErdRow[] = ordered.map((field, index) => {
    const name = fitColumn(field.name, nameWidth, sizeOf);
    const type = fitColumn(typeColumn ? types[index]! : '', typeWidth, sizeOf);
    const truncated: ("name" | "type")[] = [];
    if (name.truncated) truncated.push('name');
    if (type.truncated) truncated.push('type');
    return {
      field, y: frame.headerHeight + index * frame.rowHeight, height: frame.rowHeight,
      name: [name.line], nameFontSize: fontSize, type: typeColumn ? [type.line] : [],
      keys: erdKeyBadges(field), identifier: codes.get(field.id)!, identifierX,
      nameX: identifierX + identifierWidth, typeX, overflow: false, truncated
    };
  });
  const hiddenFields = fields.length - rows.length;
  if (detail === 'partial') rows.push({
    y: frame.headerHeight + rows.length * frame.rowHeight, height: frame.rowHeight,
    name: ['+' + hiddenFields + (hiddenFields === 1 ? ' field' : ' fields')], nameFontSize: fontSize, type: [],
    keys: [], identifier: '', identifierX, nameX: identifierX, typeX, overflow: true, truncated: []
  });
  // Height stays independent of fold state. A phone strip uses south/north
  // ports only. On the grid, split incident ends across both combs.
  const degree = phone ? 0 : Object.values(document.relations).reduce((sum, relation) =>
    sum + relation.endpoints.filter(end => (document.ports[end.target]?.owner ?? end.target) === entity).length, 0);
  const portHeight = 2 * ERD_ROUTE_GEOMETRY.slotInset + (Math.ceil(degree / 2) - 1) * ERD_ROUTE_GEOMETRY.slotPitch;
  const contentHeight = frame.headerHeight + Math.min(capacity, fields.length) * frame.rowHeight + frame.bottomInset;
  const height = options.frameHeight ?? (uniform ? erdCardHeight(width) : Math.max(portHeight, contentHeight));
  return {
    entity, identifier, detail, title, titleLines: [titleText.line], titleTruncated: titleText.truncated, titleFontSize: titleText.fontSize,
    width, height, headerHeight: frame.headerHeight, rows, collapsed, keyWidth, radius: t.radius,
    fieldCount: fields.length, headerIdentifierX, hiddenFields, typeColumn, typeFontSize: fontSize, description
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
/** The outer edge meets the frame at the default 1.5-unit stroke. Theme overrides leave the inset fixed. */
const strokeInset = ERD_GEOMETRY.strokeWidth / 2;
/**
 * Entity card of DESIGN-r2 §4: a plain group with the frame the plan computed.
 * Owner style rule of 04/12 still holds — a SQUARE
 * table (radius 0) whose only heavy edge is the accent on the LEFT, header band
 * over a subtle fill, zebra rows, key badges only on keyed rows.
 *
 * The anatomy adds the key/name/type columns of §4.3 with the deterministic
 * field identifier in its own column, an explicit PK block closed by a rule,
 * a single body size and the detail level the frame can hold: full, partial with its
 * overflow row, or header with the entity name, identifier and field count.
 * Truncated text is marked (`data-erd-truncated`) and its whole value travels in
 * the card's `<title>`, so nothing is silently lost.
 */
export function renderErdCardSvg(card: ErdCard, options: { live?: boolean } = {}): string {
  const t = ERD_GEOMETRY, frame = ERD_CARD_GEOMETRY;
  const right = card.width - t.strokeWidth, width = right - t.accentWidth;
  const text = (value: string, x: number, y: number, size: string | number = 'fontSize', attributes = '') =>
    '<text x="' + x + '" y="' + y + '" font-size="' + (typeof size === 'number' ? size + 'px' : tokenSize(size)) + '"' + attributes + '>' + escapeErdXml(value) + '</text>';
  const surface = '<rect data-erd-card-surface="" width="' + card.width + '" height="' + card.height + '" rx="' + card.radius + '" fill="' + paper + '"/>';
  const outline = '<rect data-erd-card-outline="" x="' + strokeInset + '" y="' + strokeInset + '" width="' + right + '" height="' + (card.height - t.strokeWidth) + '" fill="none" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
  const band = '<rect data-erd-header-band="" x="' + t.accentWidth + '" y="' + t.strokeWidth + '" width="' + width + '" height="' + (card.headerHeight - t.strokeWidth) + '" fill="' + subtle + '"/>';
  const rule = (y: number, attributes = '') =>
    '<path' + attributes + ' d="M' + t.accentWidth + ' ' + y + 'H' + right + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
  const baseline = (centre: number, size: number) => Math.round(centre + size * 0.35);
  const cy = card.headerHeight / 2;
  const head = rule(card.headerHeight, ' data-erd-header-rule=""')
    + text(card.titleLines[0] ?? '', t.padding, baseline(cy, card.titleFontSize), card.titleFontSize >= t.titleFontSize ? 'titleFontSize' : 'fontSize',
      ' data-erd-title=""' + (card.titleTruncated ? ' data-erd-truncated="title"' : ''))
    + text(card.identifier, card.headerIdentifierX, baseline(cy, t.fontSize), 'fontSize', ' data-erd-identifier="" text-anchor="end"');
  // Anchor to the outer frame like the native button, outside the inset body.
  const toggle = options.live ? '' : toggleGlyph({ collapsed: card.collapsed, label: card.title }, foldToggleBox(card.width, card.headerHeight), ink);
  const pkRows = card.rows.filter(row => row.keys.includes('PK')).length;
  let rows = '';
  card.rows.forEach((row, index) => {
    const truncated = row.truncated.length === 0 ? '' : ' data-erd-truncated="' + row.truncated.join(',') + '"';
    // The overflow row is a count, not a field: it carries no field identity, so
    // `data-erd-field` stays one-to-one with the rows a detail level shows.
    rows += row.overflow
      ? '<g data-erd-overflow="' + card.hiddenFields + '">'
      : '<g data-erd-field="' + escapeErdXml(row.field.id) + '"' + (row.identifier === '' ? '' : ' data-erd-identifier="' + row.identifier + '"') + truncated + '>';
    if (!row.overflow && row.truncated.length)
      rows += '<title>' + escapeErdXml(row.field.name + ' · ' + erdText(row.field.attributes, 'dataType')) + '</title>';
    if (index % 2 === 1)
      rows += '<rect data-erd-zebra="" x="' + t.accentWidth + '" y="' + row.y + '" width="' + width + '" height="' + row.height + '" fill="' + subtle + '"/>';
    if (index > 0) rows += rule(row.y, index === pkRows ? ' data-erd-pk-rule=""' : '');
    const size = row.nameFontSize ?? t.fontSize;
    const font = size === t.fontSize ? 'fontSize' : size;
    const y = baseline(row.y + row.height / 2, size);
    if (row.keys.length > 0)
      rows += text(row.keys.join('/'), t.padding, y, font, ' data-erd-key="' + row.keys.join('/') + '"');
    if (row.identifier !== '')
      rows += text(row.identifier, row.identifierX, y, font, ' data-erd-field-identifier=""');
    rows += text(row.name[0] ?? '', row.nameX, y, font, ' data-erd-name=""');
    if (row.type.length > 0)
      rows += text(row.type[0] ?? '', row.typeX, y, font, ' data-erd-type="" text-anchor="end"');
    if (!row.overflow)
      rows += text(erdFlag(row.field, 'nullable') ? '?' : 'NN', right - t.padding, y, font, ' data-erd-nullable="" text-anchor="end"');
    rows += '</g>';
  });
  const count = card.detail === 'header' && card.height >= card.headerHeight + frame.rowHeight
    ? text(card.fieldCount + (card.fieldCount === 1 ? ' field' : ' fields'), t.padding,
      baseline(card.headerHeight + frame.rowHeight / 2, card.typeFontSize), card.typeFontSize, ' data-erd-field-count=""')
    : '';
  const body = '<g data-erd-card-body="">' + band + head + rows + count + '</g>';
  // The left accent closes the card: painted over the body so the stripes and
  // rules never interrupt it, exactly like the r7 card's `border-left`.
  const accent = '<rect data-erd-card-accent="" width="' + t.accentWidth + '" height="' + card.height + '" fill="' + border + '"/>';
  const fullText = [card.title + ' (' + card.identifier + ')', card.description].filter(Boolean).join(' · ');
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
    + '<title>' + escapeErdXml(fullText) + '</title>' + surface + body + outline + accent + toggle + '</g>';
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
  const tableHead = (caption: string, columns: string[]) =>
    '<table><caption>' + caption + '</caption><thead><tr>' + columns.map(label => '<th scope="col">' + label + '</th>').join('') + '</tr></thead><tbody>';
  let html = '<details class="st-diagramErdTable"><summary>Entities, fields and relations</summary>'
    + tableHead('Entities and fields', ['Entity', 'Field', 'Type', 'Key', 'Foreign key', 'Nullable']);
  for (const entity of entities)
    for (const field of erdFields(document, entity.id))
      html += '<tr data-erd-table-field="' + e(field.id) + '"><th scope="row">' + e(erdText(entity.attributes, 'name')) + '</th><td>' + e(field.name) + '</td><td>' + e(erdText(field.attributes, 'dataType')) + '</td><td>' + [erdFlag(field, 'pk') ? 'PK' : '', field.attributes.fk ? 'FK' : ''].filter(Boolean).join(' ') + '</td><td>' + e(endpoint(erdText(field.attributes, 'fk'))) + '</td><td>' + (erdFlag(field, 'nullable') ? 'Yes' : 'No') + '</td></tr>';
  html += '</tbody></table>'
    + tableHead('Relations', ['From', 'Cardinality', 'Role', 'To', 'Cardinality', 'Role']);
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
