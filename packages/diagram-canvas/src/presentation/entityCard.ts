/**
 * The entity card, generalised out of the ERD card painter (design §1.C).
 *
 * One card model serves the lineage cards, the ERD entities and the morph
 * between them: the framework-free half measures the card
 * (`measureEntityCard`) and paints it as SVG (`renderEntityCardSvg`, the
 * static/print path), and each adapter's `EntityCard` is its DOM twin painted
 * from the very same model.
 *
 * The three `erd@1` presentation limits are lifted here, not in the profile:
 *
 * - **No row cap.** 44-row entities measure fully; the *view* decides what is
 *   visible through `maxVisibleRows`, which folds the tail into one `overflow`
 *   row ("+32 attributes") that expands in place (`expandedOverflow`).
 * - **Nested groups and subtypes are rows**, not separate cards: a group is a
 *   collapsible band inside the card, a subtype renders Barker box-in-box in
 *   the `erd-barker` variant and as an indented band elsewhere. Indent is
 *   geometry from the measurer, so the SVG and the DOM agree pixel for pixel.
 * - **Both variants share the measurer**, so a card never changes height
 *   *because* the view changed — only because its variant shows different rows.
 *
 * Text behaviour is the ERD card's: one measured line per row, ellipsized
 * before the name column starves, and the whole value kept in the card's
 * `<title>` so a cut is never silent.
 */
import type { LineMeasurer } from '../layout/measure.js';
import { coverageStyles, type LineageCoverage } from "./lineageCoverage.js";
import { ellipsizeErdText, erdTextWidth, escapeErdXml, fitErdTitle } from './erd.js';
import { ONTOLOGY_CARD_GEOMETRY } from './ontologySpacing.generated.js';

/**
 * Numeric mirror of `component.diagramErd.*` / `component.lineage.*`, generated
 * from the token source by `scripts/sync-diagram-spacing.mjs`.
 */
export const ENTITY_CARD_GEOMETRY = ONTOLOGY_CARD_GEOMETRY;

/** Indent step of a nested row, in world units (one notch per level). */
export const ENTITY_CARD_INDENT_STEP = 12;

/** Key badges a card row may carry, in the order the notation reads them. */
export type EntityCardBadge = 'PK' | 'FK' | 'UK' | 'AK' | 'NN' | '?';

/** The card variants of design §1.C: two ERD notations and the lineage card. */
export type EntityCardVariant = 'lineage' | 'erd-crowsfoot' | 'erd-barker';

export interface EntityCardAttributeRow {
  readonly kind: 'attribute';
  readonly id: string;
  /** Measured single line; the whole text stays in the card `<title>`. */
  readonly name: readonly string[];
  /** The unmutilated name, painted in the card `<title>` (never in the row). */
  readonly fullName: string;
  readonly type?: readonly string[];
  readonly fullType?: string;
  readonly badges: readonly EntityCardBadge[];
  /** Nesting level: 0 for a top-level field, 1+ inside a group or subtype. */
  readonly indent: number;
}

export interface EntityCardGroupRow {
  readonly kind: 'group';
  readonly id: string;
  readonly label: string;
  readonly collapsed: boolean;
  /** Descendant rows the group owns, shown or hidden by `collapsed`. */
  readonly childCount: number;
  readonly indent: number;
}

export interface EntityCardSubtypeRow {
  readonly kind: 'subtype';
  readonly id: string;
  readonly label: string;
  /** Subtype rows nested in this row (Barker box-in-box). */
  readonly rows: readonly EntityCardRow[];
  readonly indent: number;
}

/** The one row the view window folds the tail into ("+32 attributes"). */
export interface EntityCardOverflowRow {
  readonly kind: 'overflow';
  readonly hiddenCount: number;
}

export type EntityCardRow =
  | EntityCardAttributeRow
  | EntityCardGroupRow
  | EntityCardSubtypeRow
  | EntityCardOverflowRow;

/** The measured card: geometry plus the rows the view shows. */
export interface EntityCardModel {
  readonly title: string;
  readonly kindLabel?: string;
  readonly coverage?: readonly LineageCoverage[];
  readonly width: number;
  readonly height: number;
  readonly headerHeight: number;
  /** Fitted display lines. The full labels above remain available to assistive technology. */
  readonly header: {
    readonly title: string;
    readonly titleFontSize: number;
    readonly kind: string;
    readonly kindWidth: number;
  };
  /**
   * Reserved key gutter, measured on the widest badge the visible rows carry.
   * Both paints put a badge at the row's indent and the name after this
   * column, so a keyed row can never have its badge overlap its name.
   */
  readonly keyWidth: number;
  /** Already windowed, in display order. */
  readonly rows: readonly EntityCardRow[];
  /** Rows the window or the fold hides (0 when everything is shown). */
  readonly hiddenRowCount: number;
  readonly collapsed: boolean;
}

export interface EntityCardAttributeInput {
  readonly id: string;
  readonly name: string;
  readonly type?: string;
  readonly badges?: readonly EntityCardBadge[];
  readonly indent?: number;
}

export interface EntityCardGroupInput {
  readonly id: string;
  readonly label: string;
  /** `true` keeps the band but hides its rows, exactly like a fold. */
  readonly collapsed?: boolean;
  readonly rows: readonly EntityCardAttributeInput[];
  readonly indent?: number;
}

export interface EntityCardSubtypeInput {
  readonly kind: 'subtype';
  readonly id: string;
  readonly label: string;
  readonly rows: readonly EntityCardAttributeInput[];
  readonly indent?: number;
}

export type EntityCardInputRow =
  | EntityCardAttributeInput
  | EntityCardGroupInput
  | EntityCardSubtypeInput;

export interface EntityCardInput {
  readonly title: string;
  readonly kindLabel?: string;
  readonly coverage?: readonly LineageCoverage[];
  /** Card frame width in world units; defaults to the ERD nominal frame. */
  readonly width?: number;
  /**
   * The variant the card is painted in. Only the row window default depends on
   * it: a lineage card windows to `component.lineage.cardMaxVisibleRows`, every
   * ERD card measures fully unless the caller passes a cap.
   */
  readonly variant?: EntityCardVariant;
  /** Whole-card fold: header only, like the ERD header detail level. */
  readonly collapsed?: boolean;
  /**
   * View window. `undefined` means the variant's default: the lineage token, or
   * NO cap — every row measures, which is what an ERD card with a precomputed
   * height asks for.
   */
  readonly maxVisibleRows?: number;
  /** The overflow row was expanded in place: the window opens. */
  readonly expandedOverflow?: boolean;
  readonly rows: readonly EntityCardInputRow[];
}

const isSubtype = (row: EntityCardInputRow): row is EntityCardSubtypeInput =>
  (row as EntityCardSubtypeInput).kind === 'subtype';

/** Rows one row occupies in the row lattice: a subtype owns its own rows. */
export function entityCardRowHeight(row: EntityCardRow): number {
  return row.kind === 'subtype'
    ? ENTITY_CARD_GEOMETRY.rowHeight * (1 + row.rows.length)
    : ENTITY_CARD_GEOMETRY.rowHeight;
}

const rowIndent = (row: { readonly indent?: number }): number => Math.max(0, row.indent ?? 0);

/**
 * Flattens the input rows in display order, honouring each group's own fold.
 * A collapsed group keeps its band row and contributes no child row.
 */
function flattenInputRows(
  rows: readonly EntityCardInputRow[],
  level: number
): readonly EntityCardInputRow[] {
  return rows.flatMap((row): readonly EntityCardInputRow[] => {
    if (isSubtype(row)) return [row];
    if ('rows' in row) {
      const band: EntityCardInputRow = { ...row, indent: rowIndent(row) || level };
      return row.collapsed === true ? [band] : [band, ...row.rows.map((child) => ({ ...child, indent: rowIndent(child) || level + 1 }))];
    }
    return [{ ...row, indent: rowIndent(row) || level }];
  });
}

/** Total rows a card shows when nothing is folded: the "no row cap" measure. */
export function entityCardFullRowCount(rows: readonly EntityCardInputRow[]): number {
  return flattenInputRows(rows, 0).length;
}

const badgeText = (badges: readonly EntityCardBadge[]): string => badges.join('/');

/** Reserve the trailing fold control, then fit both labels in the space left. */
function measureHeader(input: EntityCardInput, inner: number, measure?: LineMeasurer): EntityCardModel['header'] {
  const { titleFontSize, badgeGap, fontSize } = ENTITY_CARD_GEOMETRY;
  const available = inner - titleFontSize - badgeGap;
  // Split a crowded header evenly, but let a short title yield its unused space.
  const labelSpace = Math.max(0, available - badgeGap);
  const titleWidth = erdTextWidth(input.title, measure, fontSize);
  const kindBudget = Math.max(labelSpace / 2, labelSpace - titleWidth);
  const kind = kindBudget < fontSize ? '' : ellipsizeErdText(input.kindLabel ?? '', kindBudget, measure).line;
  const kindWidth = kind ? erdTextWidth(kind, measure) : 0;
  const titleBudget = available - (kind ? kindWidth + badgeGap : 0);
  const title = fitErdTitle(input.title, titleBudget, measure);
  // fitErdTitle keeps a minimum prefix for ERD frames. Narrower hosts may
  // have less room than that prefix, even at body size.
  const line = erdTextWidth(title.line, measure, title.fontSize) <= titleBudget
    ? title.line
    : titleBudget >= fontSize ? '…' : '';
  return { title: line, titleFontSize: title.fontSize, kind, kindWidth };
}

/**
 * Measures one card.
 *
 * Deterministic: the same input and measurer always produce the same model, and
 * the model is the ONLY input of the painter — nothing is re-derived at paint
 * time from the source document.
 */
export function measureEntityCard(
  input: EntityCardInput,
  measure?: LineMeasurer
): EntityCardModel {
  const width = input.width ?? ENTITY_CARD_GEOMETRY.width;
  const headerHeight = ENTITY_CARD_GEOMETRY.headerHeight;
  const inner = width - 2 * ENTITY_CARD_GEOMETRY.padding;
  const flat = flattenInputRows(input.rows, 0);
  const cap =
    input.maxVisibleRows ??
    (input.variant === 'lineage' ? ENTITY_CARD_GEOMETRY.lineageMaxVisibleRows : undefined);
  // A folded card is the header alone: folding it must reclaim its body, in the
  // model the figure lays out with as much as in the paint.
  const windowed =
    input.collapsed === true
      ? []
      : cap === undefined || input.expandedOverflow === true || flat.length <= cap
        ? flat
        : flat.slice(0, Math.max(0, cap - 1));
  const hiddenByWindow = input.collapsed === true ? flat.length : flat.length - windowed.length;

  // Group children are already flat. Subtype children stay in their box,
  // but participate in the same two column measurements as outer fields.
  let keyWidth = 0;
  let widestType = 0;
  for (const row of windowed) {
    const fields = isSubtype(row) ? row.rows : 'rows' in row ? [] : [row];
    for (const field of fields) {
      const badge = badgeText(field.badges ?? []);
      if (badge) {
        // The generic 0.6em estimate undercounts uppercase keys (NN) in system fonts.
        // Reserve a full em per letter on unmeasured lineage cards.
        const fallback = input.variant === 'lineage' && !measure
          ? badge.replaceAll('/', '').length * ENTITY_CARD_GEOMETRY.fontSize : 0;
        keyWidth = Math.max(keyWidth, Math.max(fallback, erdTextWidth(badge, measure)) + ENTITY_CARD_GEOMETRY.badgeGap);
      }
      if (field.type) widestType = Math.max(widestType, erdTextWidth(field.type, measure));
    }
  }
  // §1.C: the type column collapses when every visible row has no type, instead
  // of painting a column of placeholders.
  let typeWidth = Math.min(ENTITY_CARD_GEOMETRY.padding * 14, widestType, Math.round(inner * 0.38));
  const nameWidthFor = (indent: number): number =>
    inner - keyWidth - indent * ENTITY_CARD_INDENT_STEP - (typeWidth > 0 ? typeWidth + ENTITY_CARD_GEOMETRY.badgeGap : 0);
  if (typeWidth > 0 && nameWidthFor(0) < 48) typeWidth = Math.max(0, typeWidth - (48 - nameWidthFor(0)));

  const rows: EntityCardRow[] = windowed.map((row): EntityCardRow => {
    const indent = rowIndent(row);
    if (isSubtype(row)) {
      return {
        kind: 'subtype',
        id: row.id,
        label: row.label,
        indent,
        rows: row.rows.map(
          (child): EntityCardRow => ({
            kind: 'attribute',
            id: child.id,
            name: [ellipsizeErdText(child.name, Math.max(16, nameWidthFor(rowIndent(child) || indent + 1) - ENTITY_CARD_GEOMETRY.badgeGap), measure).line],
            fullName: child.name,
            ...(child.type === undefined || typeWidth === 0
              ? {}
              : { type: [ellipsizeErdText(child.type, typeWidth, measure).line], fullType: child.type }),
            badges: child.badges ?? [],
            indent: rowIndent(child) || indent + 1
          })
        )
      };
    }
    if ('rows' in row) {
      return {
        kind: 'group',
        id: row.id,
        label: row.label,
        collapsed: row.collapsed === true,
        childCount: row.rows.length,
        indent
      };
    }
    return {
      kind: 'attribute',
      id: row.id,
      name: [ellipsizeErdText(row.name, Math.max(16, nameWidthFor(indent)), measure).line],
      fullName: row.name,
      ...(row.type === undefined || typeWidth === 0
        ? {}
        : { type: [ellipsizeErdText(row.type, typeWidth, measure).line], fullType: row.type }),
      badges: row.badges ?? [],
      indent
    };
  });

  // One overflow row of the window, never a misleading partial card.
  if (hiddenByWindow > 0 && input.collapsed !== true) {
    rows.push({ kind: 'overflow', hiddenCount: hiddenByWindow });
  }

  const coverage = input.collapsed ? undefined : input.coverage;
  const height =
    headerHeight + (coverage?.length ?? 0) * ENTITY_CARD_GEOMETRY.rowHeight +
    rows.reduce((total, row) => total + entityCardRowHeight(row), 0);

  return {
    title: input.title,
    ...(coverage?.length ? {coverage} : {}),
    ...(input.kindLabel === undefined ? {} : { kindLabel: input.kindLabel }),
    width,
    height,
    headerHeight,
    header: measureHeader(input, inner, measure),
    keyWidth,
    rows,
    hiddenRowCount: hiddenByWindow,
    collapsed: input.collapsed === true
  };
}

interface EntityCardPaint {
  readonly ink: string;
  readonly paper: string;
  readonly subtle: string;
  readonly border: string;
  readonly accent: string;
  readonly fontFamily: string;
  readonly strokeWidth: string;
  readonly radius: string;
}

/**
 * Paints, by variant (design §1.C last bullet). Both ERD variants keep the
 * whole `component.diagramErd.*` family and the r7 lineage card keeps
 * `component.diagramCard.*`; every var() carries its literal fallback, so a
 * card painted outside a host stylesheet (isolated file, `img`, print) looks
 * exactly like a themed one.
 */
const PAINTS: Readonly<Record<EntityCardVariant, EntityCardPaint>> = {
  'erd-crowsfoot': {
    ink: 'var(--st-semantic-text-primary, #172033)',
    paper: 'var(--st-semantic-surface-default, #ffffff)',
    subtle: 'var(--st-semantic-surface-subtle, #f8fafc)',
    border: 'var(--st-semantic-border-strong, #64748b)',
    accent: 'var(--st-semantic-border-strong, #64748b)',
    fontFamily: 'var(--st-component-diagramErd-fontFamily, var(--st-font-sans, Inter, system-ui, sans-serif))',
    strokeWidth: 'var(--st-component-diagramErd-strokeWidth, 1.5)',
    radius: 'var(--st-component-diagramErd-radius, 0px)'
  },
  'erd-barker': {
    ink: 'var(--st-semantic-text-primary, #172033)',
    paper: 'var(--st-semantic-surface-default, #ffffff)',
    subtle: 'var(--st-semantic-surface-subtle, #f8fafc)',
    border: 'var(--st-semantic-border-strong, #64748b)',
    accent: 'var(--st-semantic-border-strong, #64748b)',
    fontFamily: 'var(--st-component-diagramErd-fontFamily, var(--st-font-sans, Inter, system-ui, sans-serif))',
    strokeWidth: 'var(--st-component-diagramErd-strokeWidth, 1.5)',
    radius: 'var(--st-component-diagramErd-radius, 0px)'
  },
  lineage: {
    ink: 'var(--st-semantic-text-primary, #172033)',
    paper: 'var(--st-semantic-surface-raised, #ffffff)',
    subtle: 'var(--st-semantic-surface-subtle, #f8fafc)',
    border: 'var(--st-semantic-border-subtle, #64748b)',
    accent: 'var(--st-semantic-action-primary, #2563eb)',
    fontFamily: 'var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, sans-serif))',
    strokeWidth: 'var(--st-component-diagramCard-borderWidth, 2px)',
    radius: 'var(--st-component-diagramCard-radius, 0px)'
  }
};

export const lineageCardPaint = PAINTS.lineage;

export interface EntityCardPaintOptions {
  /** Omit decorative controls on a read-only export. */
  readonly static?: boolean;
  readonly overflowLabel?: (count: number) => string;
  /** Defaults to `erd-crowsfoot`: the notation the ERD figure opens with. */
  readonly variant?: EntityCardVariant;
}

/**
 * Paints one card as an SVG group.
 *
 * The markup is a plain `<g>` with explicit geometry (never a nested
 * percentage-sized `<svg>`), carries no inline `style` attribute (a strict CSP
 * host would have to hash it), and stamps the frame, the variant and every row
 * kind on `data-*` attributes so a serialized SVG stays readable without a DOM
 * and the DOM twin can be compared to it structurally.
 */
export function renderEntityCardSvg(
  model: EntityCardModel,
  options: EntityCardPaintOptions = {}
): string {
  const variant = options.variant ?? 'erd-crowsfoot';
  const paint = PAINTS[variant];
  const t = ENTITY_CARD_GEOMETRY;
  const inset = t.strokeWidth / 2;
  const width = model.width - inset;
  const text = (value: string, x: number, y: number, attributes = ''): string =>
    `<text x="${x}" y="${y}"${attributes}>${escapeErdXml(value)}</text>`;

  const surface = `<rect data-entity-card-surface="" width="${model.width}" height="${model.height}" rx="${paint.radius}" fill="${paint.paper}" stroke="${paint.border}" stroke-width="${paint.strokeWidth}"/>`;
  const band = `<rect data-entity-card-header-band="" width="${width}" height="${model.headerHeight}" fill="${paint.subtle}"/>`;
  const headerRule = `<path data-entity-card-header-rule="" d="M0 ${model.headerHeight}H${width}" stroke="${paint.border}" stroke-width="${paint.strokeWidth}"/>`;
  const baseline = (size: number) => Math.round(model.headerHeight / 2 + size * 0.4);
  const foldEnd = model.width - inset - t.padding;
  const overflow = (count: number) => options.overflowLabel?.(count) ?? '+' + count + ' more';
  const head =
    headerRule +
    text(
      model.header.title,
      t.padding,
      baseline(model.header.titleFontSize),
      ` data-entity-card-title="" font-size="${model.header.titleFontSize}"`
    ) +
    (model.header.kind === ''
      ? ''
      : text(
          model.header.kind,
          foldEnd - t.titleFontSize - t.badgeGap,
          baseline(t.fontSize),
          ` data-entity-card-kind="" font-size="${t.fontSize}" text-anchor="end"`
        )) +
    (options.static ? '' : text(
      model.collapsed ? '+' : '−',
      foldEnd,
      baseline(t.titleFontSize),
      ` data-entity-card-fold="" font-size="${t.titleFontSize}" text-anchor="end"`
    ));

  let rows = '';
  // One cursor walks the row lattice, so a subtype row (which owns its own rows)
  // pushes the next row down by exactly the height the measurer added.
  let cursor = model.headerHeight;
  model.rows.forEach((row, index) => {
    const y = cursor;
    const height = entityCardRowHeight(row);
    const base = y + Math.round(t.rowHeight * 0.7);
    cursor += height;
    // An overflow row is a count, not a band: it is never indented.
    const indent = row.kind === 'overflow' ? 0 : row.indent;
    const indentX = t.padding + indent * ENTITY_CARD_INDENT_STEP;
    // Zebra on odd rows; the header rule already separates row zero.
    if (index % 2 === 1)
      rows += `<rect data-entity-card-zebra="" y="${y}" width="${width}" height="${height}" fill="${paint.subtle}"/>`;
    if (index > 0)
      rows += `<path d="M0 ${y}H${width}" stroke="${paint.border}" stroke-width="${paint.strokeWidth}"/>`;
    if (row.kind === 'attribute') {
      rows += `<g data-entity-card-row="attribute" data-row-id="${escapeErdXml(row.id)}" data-row-indent="${row.indent}">`;
      const badges = badgeText(row.badges);
      if (badges !== '') rows += text(badges, indentX, base, ` data-entity-card-badges=""`);
      // The badge sits in the measured key column and the name starts after it,
      // badged row or not: names line up in one column and no badge is ever
      // painted under the name it labels.
      rows += text(row.name[0] ?? '', indentX + model.keyWidth, base, ` data-entity-card-name=""`);
      if (row.type !== undefined && row.type[0] !== undefined)
        rows += text(row.type[0], model.width - inset - t.padding, base, ` data-entity-card-type="" text-anchor="end"`);
      rows += '</g>';
      return;
    }
    if (row.kind === 'group') {
      rows += `<g data-entity-card-row="group" data-row-id="${escapeErdXml(row.id)}" data-row-indent="${row.indent}" data-row-collapsed="${row.collapsed}">`;
      rows += text(row.label, indentX + t.badgeGap, base, ` data-entity-card-group-label=""`);
      rows += text(String(row.childCount), model.width - inset - t.padding, base, ` data-entity-card-group-count="" text-anchor="end"`);
      rows += '</g>';
      return;
    }
    if (row.kind === 'subtype') {
      // Barker box-in-box: an inner frame around the subtype's own rows. In the
      // other variants the same band is an indented, ticked group.
      const boxed = variant === 'erd-barker';
      rows += `<g data-entity-card-row="subtype" data-row-id="${escapeErdXml(row.id)}" data-row-indent="${row.indent}" data-row-boxed="${boxed}">`;
      if (boxed)
        rows += `<rect data-entity-card-subtype-box="" x="${indentX}" y="${y + 2}" width="${width - indentX - t.padding}" height="${height - 4}" fill="none" stroke="${paint.border}" stroke-width="${paint.strokeWidth}"/>`;
      rows += text(row.label, indentX + t.badgeGap, base, ` data-entity-card-subtype-label=""`);
      row.rows.forEach((child, childIndex) => {
        if (child.kind !== 'attribute') return;
        // A subtype's own rows keep the lattice: one row each, right under the band.
        const childBase = y + (childIndex + 1) * t.rowHeight + Math.round(t.rowHeight * 0.7);
        const childX = indentX + (child.indent - indent) * ENTITY_CARD_INDENT_STEP + t.badgeGap;
        rows += `<g data-entity-card-row="attribute" data-row-id="${escapeErdXml(child.id)}" data-row-indent="${child.indent}" data-row-nested="true">`;
        const badges = badgeText(child.badges);
        if (badges !== '') rows += text(badges, childX, childBase, ` data-entity-card-badges=""`);
        rows += text(child.name[0] ?? '', childX + model.keyWidth, childBase, ` data-entity-card-name=""`);
        if (child.type !== undefined && child.type[0] !== undefined)
          rows += text(child.type[0], model.width - inset - t.padding, childBase, ` data-entity-card-type="" text-anchor="end"`);
        rows += '</g>';
      });
      rows += '</g>';
      return;
    }
    rows += `<g data-entity-card-row="overflow" data-row-hidden-count="${row.hiddenCount}">`;
    rows += text(overflow(row.hiddenCount), t.padding, base, ` data-entity-card-overflow=""`);
    rows += '</g>';
  });

  const summary = (model.coverage ?? []).map(({status,count},i) => {
    const {glyph,label,ink} = coverageStyles[status];
    const line = `${glyph} ${label} (${count})`;
    rows += text(line, t.padding, cursor + i * t.rowHeight + 17, ` fill="${ink}" font-size="16"`);
    return line;
  });
  const body = `<g data-entity-card-body="" transform="translate(${inset} ${inset})">${band}${head}${rows}</g>`;
  // The left accent closes the card: painted over the body so stripes and rules
  // never interrupt it, exactly like the r7 card's `border-left`.
  const accent = `<rect data-entity-card-accent="" width="${t.accentWidth}" height="${model.height}" fill="${paint.accent}"/>`;
  // Every visible line of the card, so a host without the SVG can still read it
  // and a measured ellipsis is never the only copy of a value.
  const fullText = [
    model.kindLabel === undefined ? model.title : `${model.title} (${model.kindLabel})`,
    ...model.rows.map((row) => {
      if (row.kind === 'attribute')
        return `${row.fullName}${row.fullType === undefined ? '' : ` ${row.fullType}`}`.trim();
      if (row.kind === 'group') return `${row.label} (${row.childCount})`;
      if (row.kind === 'subtype')
        return [
          row.label,
          ...row.rows.map((child) =>
            child.kind === 'attribute' ? child.fullName : child.kind === 'group' ? child.label : ''
          )
        ]
          .filter((part) => part !== '')
          .join(' › ');
      return overflow(row.hiddenCount);
    }),
    ...summary
  ].join(' · ');

  return (
    `<g data-entity-card="" class="st-entityCard" data-entity-card-variant="${variant}" data-entity-card-width="${model.width}" data-entity-card-height="${model.height}" data-entity-card-collapsed="${model.collapsed}" font-family="${paint.fontFamily}" font-size="${t.fontSize}" fill="${paint.ink}">` +
    `<title>${escapeErdXml(fullText)}</title>` +
    surface +
    body +
    accent +
    '</g>'
  );
}
