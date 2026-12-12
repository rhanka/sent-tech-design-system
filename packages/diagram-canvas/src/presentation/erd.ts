import { rectsIntersect } from '../geometry.js';
import { edgeLabelPlacement, placeEdgeLabels } from '../layout/labels.js';
import type { Rect } from '../transform.js';
import { type SemanticDocument, type SemanticPort, type EntityRef, type ErdCardinality } from '@sentropic/diagram-core';
import type { LineMeasurer } from '../layout/measure.js';
import type { Vec2 } from '../transform.js';
/** Numeric mirrors of component.diagramErd; verified against the token source. */
export const ERD_GEOMETRY = {
  "width": 460,
  "headerHeight": 64,
  "rowHeight": 32,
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
  "gapInline": 160,
  "gapBlock": 120,
  "labelWidth": 240
} as const;
export const escapeErdXml = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
export function erdText(attributes: SemanticPort['attributes'], key: string): string {
  const value = attributes[key];
  return value && 'value' in value ? String(value.value) : '';
}
export const erdFlag = (p: SemanticPort, key: string): boolean => p.attributes[key]?.kind === 'boolean' && p.attributes[key].value === true;
export function erdFields(document: SemanticDocument, entity: string): SemanticPort[] {
  return Object.values(document.ports).filter(p => p.owner === entity).sort((a, b) => Number(erdText(a.attributes, 'ordinal')) - Number(erdText(b.attributes, 'ordinal')) || (a.id < b.id ? -1 : 1));
}
export interface ErdRow {
  readonly field: SemanticPort;
  readonly y: number;
  readonly height: number;
  readonly name: readonly string[];
  readonly type: readonly string[];
  readonly fk: readonly string[];
  /** Key badges this row carries (`PK`, `FK`, `UK`); empty on an ordinary field. */
  readonly keys: readonly ("PK" | "FK" | "UK")[];
  /** Left edge of the field name at this row: no gutter when the row has no key. */
  readonly nameX: number;
  /** Right edge the field type is right-aligned to, flush with the nullable chip. */
  readonly typeX: number;
}
export interface ErdCard {
  readonly title: string;
  readonly titleLines: readonly string[];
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
export function measureErdCard(document: SemanticDocument, entity: EntityRef, collapsed = false, measure?: LineMeasurer): ErdCard {
  const t = ERD_GEOMETRY, title = erdText(document.entities[entity]!.attributes, 'name');
  const titleLines = wrapErdText(title, t.width - 2 * t.padding - t.titleFontSize, measure, t.titleFontSize);
  const headerHeight = Math.max(t.headerHeight, titleLines.length * t.lineHeight + 2 * t.padding);
  let y = headerHeight;
  const fields = collapsed ? [] : erdFields(document, entity);
  const badges = fields.map(field => erdKeyBadges(field));
  // The gutter exists for the badges the table actually shows: the widest
  // combined badge plus one badge gap, capped by the token, and nothing at all
  // on a table whose every row is an ordinary field.
  const widest = badges.map(keys => keys.join('/')).reduce((a, b) => (b.length > a.length ? b : a), '');
  const keyWidth = widest === '' ? 0 : Math.min(t.keyWidth, badgeWidth(widest, measure) + t.badgeGap);
  const nameWidth = t.nameWidth, typeWidth = t.typeWidth;
  // The nullable chip (`NN`/`?`) hugs the right edge; the type is flush against it.
  const typeX = t.width - strokeInset - t.padding - badgeWidth('NN', measure) - t.badgeGap;
  const rows = fields.map((field, index) => {
    const keys = badges[index]!;
    const name = wrapErdText(field.name, nameWidth, measure), type = wrapErdText(erdText(field.attributes, 'dataType'), typeWidth, measure);
    const target = document.ports[erdText(field.attributes, 'fk')];
    const fk = target ? wrapErdText('→ ' + erdText(document.entities[target.owner]!.attributes, 'name') + '.' + target.name, t.width - 2 * t.padding, measure) : [];
    const height = Math.max(t.rowHeight, (Math.max(name.length, type.length) + fk.length) * t.lineHeight + t.padding);
    const row = { field, y, height, name, type, fk, keys, typeX, nameX: keys.length === 0 ? t.padding : t.padding + keyWidth };
    y += height;
    return row;
  });
  return { title, titleLines, width: t.width, height: y, headerHeight, rows, collapsed, keyWidth, radius: t.radius };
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
const fontFamily = 'var(--st-component-diagramErd-fontFamily, var(--st-font-mono, ui-monospace, monospace))';
/** Half of the card stroke in world units: the body sits inside the border, never on it. */
const strokeInset = ERD_GEOMETRY.strokeWidth / 2;
/**
 * Entity card, owner style rule of 04/12: a SQUARE table (radius 0) whose only
 * heavy edge is the thick accent on the LEFT — never a rounded box, never a
 * bar on top — so the tables read as siblings of the r7 diagram cards. The
 * header band carries the title over a subtle band, key badges sit only on
 * the rows that carry a key, odd rows are zebra-striped and the field type is
 * right-aligned flush with the nullable chip.
 */
export function renderErdCardSvg(card: ErdCard): string {
  const t = ERD_GEOMETRY;
  const text = (lines: readonly string[], x: number, y: number, size = 'fontSize', attributes = '') => lines.map((line, i) => '<text x="' + x + '" y="' + (y + i * t.lineHeight) + '" font-size="' + tokenSize(size) + '"' + attributes + '>' + escapeErdXml(line) + '</text>').join('');
  const surface = '<rect data-erd-card-surface="" width="' + card.width + '" height="' + card.height + '" rx="' + card.radius + '" fill="' + paper + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
  const body = '<g data-erd-card-body="" transform="translate(' + strokeInset + ' ' + strokeInset + ')">';
  const band = '<rect data-erd-header-band="" width="' + (card.width - strokeInset) + '" height="' + card.headerHeight + '" fill="' + subtle + '"/>';
  const header = '<path data-erd-header-rule="" d="M0 ' + card.headerHeight + 'H' + (card.width - strokeInset) + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>' + text(card.titleLines, t.padding, t.padding + t.lineHeight, 'titleFontSize');
  const fold = text([card.collapsed ? '+' : '−'], card.width - strokeInset - t.padding, t.padding + t.lineHeight, 'titleFontSize', ' data-erd-fold-indicator="" text-anchor="end"');
  let rows = '';
  card.rows.forEach((row, index) => {
    rows += '<g data-erd-field="' + escapeErdXml(row.field.id) + '">';
    // Zebra stripes on odd rows; the header rule already separates row zero.
    if (index % 2 === 1)
      rows += '<rect data-erd-zebra="" y="' + row.y + '" width="' + (card.width - strokeInset) + '" height="' + row.height + '" fill="' + subtle + '"/>';
    if (index > 0)
      rows += '<path d="M0 ' + row.y + 'H' + (card.width - strokeInset) + '" stroke="' + border + '" stroke-width="' + strokeWidth + '"/>';
    // Badges only where the row carries a key: an ordinary field starts at the
    // card padding, exactly like an unkeyed table.
    if (row.keys.length > 0) rows += text([row.keys.join('/')], t.padding, row.y + t.lineHeight, 'fontSize', ' data-erd-key="' + row.keys.join('/') + '"');
    rows += text(row.name, row.nameX, row.y + t.lineHeight) + text(row.type, row.typeX, row.y + t.lineHeight, 'fontSize', ' text-anchor="end"');
    rows += text([erdFlag(row.field, 'nullable') ? '?' : 'NN'], card.width - strokeInset - t.padding, row.y + t.lineHeight, 'fontSize', ' text-anchor="end"');
    rows += text(row.fk, t.padding, row.y + (Math.max(row.name.length, row.type.length) + 1) * t.lineHeight) + '</g>';
  });
  // The left accent closes the card: painted over the body so the stripes and
  // rules never interrupt it, exactly like the r7 card's `border-left`.
  const accent = '<rect data-erd-card-accent="" width="' + t.accentWidth + '" height="' + card.height + '" fill="' + border + '"/>';
  // RC1: a card is a plain group with explicit geometry, never a nested
  // percentage-sized SVG. `width="100%"` resolved against the host viewport
  // instead of the card frame, so every card painted at a size the layout
  // never computed and then covered the connectors and markers around it. The
  // frame travels on data attributes, so a serialized SVG stays readable
  // without a DOM.
  return '<g data-erd-card="" class="st-diagramErdCard" data-erd-card-width="' + card.width + '" data-erd-card-height="' + card.height + '" style="color:' + ink + ';font-family:' + fontFamily + ';fill:currentColor">' + surface + body + band + header + fold + rows + '</g>' + accent + '</g>';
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
/** The outward direction follows the edge away from the card; geometry is token driven. */
export function erdMarkerGeometry(cardinality: ErdCardinality, anchor: Vec2, direction: Vec2, tokens: {
  readonly [K in keyof typeof ERD_GEOMETRY]: number;
} = ERD_GEOMETRY): ErdMarker {
  const n = Math.hypot(direction.x, direction.y) || 1, dx = direction.x / n, dy = direction.y / n;
  const p = (along: number, across: number): Vec2 => ({ x: anchor.x + dx * along - dy * across, y: anchor.y + dy * along + dx * across });
  const l = tokens.markerLength, h = tokens.markerHalfWidth, g = tokens.markerGap;
  const many = cardinality.endsWith('n'), optional = cardinality.startsWith('0');
  const lines: [
    Vec2,
    Vec2
  ][] = many ? [[p(l / 2, 0), p(g, -h)], [p(l / 2, 0), p(g, 0)], [p(l / 2, 0), p(g, h)]] : [[p(g, -h), p(g, h)]];
  if (!optional)
    lines.push([p(l - g, -h), p(l - g, h)]);
  return { lines, ...(optional ? { circle: { center: p(l - tokens.markerRadius, 0), radius: tokens.markerRadius } } : {}) };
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
