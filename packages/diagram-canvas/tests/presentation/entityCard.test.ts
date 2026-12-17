import { describe, expect, it } from 'vitest';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { erdTextWidth } from '../../src/presentation/erd.js';
import {
  ENTITY_CARD_GEOMETRY,
  ENTITY_CARD_INDENT_STEP,
  entityCardFullRowCount,
  entityCardRowHeight,
  measureEntityCard,
  renderEntityCardSvg,
  type EntityCardAttributeInput,
  type EntityCardInput,
  type EntityCardInputRow
} from '../../src/presentation/entityCard.js';

/**
 * The entity card of design §1.C: a generalisation of the ERD card. These tests
 * pin the three limits it lifts — no row cap, nested groups/subtypes as rows,
 * one overflow row for the view window — plus the rule that the painter is a
 * pure function of the measured model (so the DOM twin cannot disagree with it).
 */
const measure = cardLineMeasurer();

const field = (index: number, overrides: Partial<EntityCardAttributeInput> = {}): EntityCardAttributeInput => ({
  id: `field-${index}`,
  name: `attribute ${index}`,
  type: index % 2 === 0 ? 'text' : 'reference',
  badges: index % 4 === 0 ? ['PK'] : index % 4 === 1 ? ['FK', 'NN'] : [],
  ...overrides
});

const rows = (count: number): readonly EntityCardInputRow[] =>
  Array.from({ length: count }, (_, index) => field(index + 1));

const card = (input: Partial<EntityCardInput> & { rows: readonly EntityCardInputRow[] }): EntityCardInput => ({
  title: 'Order history',
  ...input
});

describe('entity card measure (design §1.C)', () => {
  it('escapes the static overflow label in both title and visible row', () => {
    const model = measureEntityCard(card({ rows: rows(44), variant: 'lineage' }), measure);
    const svg = renderEntityCardSvg(model, {
      variant: 'lineage', static: true, overflowLabel: count => '<more & ' + count + '>'
    });
    expect(svg).toMatch(/<title>[^<]*&lt;more &amp; 33&gt;<\/title>/);
    expect(svg).toContain('data-entity-card-overflow="">&lt;more &amp; 33&gt;</text>');
    expect(svg).not.toContain('data-entity-card-fold');
  });

  it('should measure a header-only card when it has no row at all', () => {
    const model = measureEntityCard(card({ rows: [] }), measure);
    expect(model.rows).toEqual([]);
    expect(model.hiddenRowCount).toBe(0);
    expect(model.height).toBe(ENTITY_CARD_GEOMETRY.headerHeight);
    expect(model.collapsed).toBe(false);
    // The painter of an empty card is still a complete, well-formed group.
    expect(renderEntityCardSvg(model)).toContain('data-entity-card=""');
  });

  it('should measure one row at the row pitch, with its measured column text', () => {
    const model = measureEntityCard(card({ rows: [field(1, { name: 'Order reference', type: 'text', badges: ['PK', 'NN'] })] }), measure);
    expect(model.height).toBe(ENTITY_CARD_GEOMETRY.headerHeight + ENTITY_CARD_GEOMETRY.rowHeight);
    expect(model.rows).toHaveLength(1);
    const [row] = model.rows;
    expect(row?.kind).toBe('attribute');
    if (row?.kind !== 'attribute') throw new Error('unreachable');
    expect(row.name[0]).toBe('Order reference');
    expect(row.type?.[0]).toBe('text');
    expect(row.badges).toEqual(['PK', 'NN']);
    expect(row.indent).toBe(0);
  });

  it('should measure a 44-row entity FULLY — the painter has no row cap', () => {
    const model = measureEntityCard(card({ rows: rows(44) }), measure);
    expect(entityCardFullRowCount(rows(44))).toBe(44);
    expect(model.rows).toHaveLength(44);
    expect(model.rows.every((row) => row.kind === 'attribute')).toBe(true);
    expect(model.hiddenRowCount).toBe(0);
    expect(model.height).toBe(
      ENTITY_CARD_GEOMETRY.headerHeight + 44 * ENTITY_CARD_GEOMETRY.rowHeight
    );
    // The whole shape is pinned: a column width or an indent step that drifts
    // changes the painted card, so it must change this snapshot too.
    expect(model).toMatchSnapshot();
  });

  it('should fold the row tail into ONE overflow row that expands in place', () => {
    const input = card({ rows: rows(44), maxVisibleRows: 12 });
    const folded = measureEntityCard(input, measure);
    expect(folded.rows).toHaveLength(12);
    expect(folded.rows.at(-1)).toEqual({ kind: 'overflow', hiddenCount: 33 });
    expect(folded.hiddenRowCount).toBe(33);
    expect(folded.height).toBe(
      ENTITY_CARD_GEOMETRY.headerHeight + 12 * ENTITY_CARD_GEOMETRY.rowHeight
    );

    const expanded = measureEntityCard({ ...input, expandedOverflow: true }, measure);
    expect(expanded.rows).toHaveLength(44);
    expect(expanded.rows.some((row) => row.kind === 'overflow')).toBe(false);
    expect(expanded.hiddenRowCount).toBe(0);
  });

  it('should window a lineage card to its token by default, and leave the ERD card uncapped', () => {
    const lineage = measureEntityCard(card({ rows: rows(44), variant: 'lineage' }), measure);
    expect(lineage.rows).toHaveLength(ENTITY_CARD_GEOMETRY.lineageMaxVisibleRows);
    expect(lineage.rows.at(-1)).toEqual({
      kind: 'overflow',
      hiddenCount: 44 - (ENTITY_CARD_GEOMETRY.lineageMaxVisibleRows - 1)
    });

    // An ERD card has no default cap: the view supplies the height.
    const erd = measureEntityCard(card({ rows: rows(44), variant: 'erd-crowsfoot' }), measure);
    expect(erd.rows).toHaveLength(44);
    expect(erd.hiddenRowCount).toBe(0);

    // An explicit window always beats the variant default.
    const pinned = measureEntityCard(
      card({ rows: rows(44), variant: 'lineage', maxVisibleRows: 5 }),
      measure
    );
    expect(pinned.rows).toHaveLength(5);
  });

  it('should keep a collapsed group band and drop its rows, then restore them on expand', () => {
    const grouped: readonly EntityCardInputRow[] = [
      field(1),
      {
        id: 'group-keys',
        label: 'Keys',
        collapsed: true,
        rows: [field(2, { badges: ['PK'] }), field(3, { badges: ['FK'] })]
      }
    ];
    const folded = measureEntityCard(card({ rows: grouped }), measure);
    expect(folded.rows.map((row) => row.kind)).toEqual(['attribute', 'group']);
    const band = folded.rows[1];
    expect(band).toEqual({
      kind: 'group',
      id: 'group-keys',
      label: 'Keys',
      collapsed: true,
      childCount: 2,
      indent: 0
    });

    const opened = measureEntityCard(
      card({ rows: [{ ...grouped[1], collapsed: false } as EntityCardInputRow] }),
      measure
    );
    expect(opened.rows.map((row) => row.kind)).toEqual(['group', 'attribute', 'attribute']);
    expect(opened.rows.map((row) => (row.kind === 'overflow' ? 0 : row.indent))).toEqual([0, 1, 1]);
    expect(opened.rows[1]?.kind === 'attribute' ? opened.rows[1].badges : []).toEqual(['PK']);
  });

  it('should render a subtype as one band owning its own rows (Barker box-in-box)', () => {
    const model = measureEntityCard(
      card({
        rows: [
          field(1),
          {
            kind: 'subtype',
            id: 'subtype-retail',
            label: 'Retail order',
            rows: [field(2), field(3), field(4)]
          }
        ]
      }),
      measure
    );
    expect(model.rows.map((row) => row.kind)).toEqual(['attribute', 'subtype']);
    const subtype = model.rows[1];
    if (subtype?.kind !== 'subtype') throw new Error('unreachable');
    expect(subtype.rows).toHaveLength(3);
    expect(subtype.rows.map((row) => row.kind)).toEqual(['attribute', 'attribute', 'attribute']);
    expect(entityCardRowHeight(subtype)).toBe(4 * ENTITY_CARD_GEOMETRY.rowHeight);
    expect(model.height).toBe(
      ENTITY_CARD_GEOMETRY.headerHeight + (1 + 4) * ENTITY_CARD_GEOMETRY.rowHeight
    );
    // Barker draws the inner frame; the crow's-foot variant keeps the indented band.
    expect(renderEntityCardSvg(model, { variant: 'erd-barker' })).toContain('data-entity-card-subtype-box');
    expect(renderEntityCardSvg(model, { variant: 'erd-crowsfoot' })).not.toContain('data-entity-card-subtype-box');
  });

  it('should indent a nested row by exactly one geometry step per level', () => {
    const model = measureEntityCard(
      card({ rows: [{ id: 'group-a', label: 'Group A', collapsed: false, rows: [field(1)] }] }),
      measure
    );
    const child = model.rows[1];
    expect(child?.kind).toBe('attribute');
    if (child?.kind !== 'attribute') throw new Error('unreachable');
    expect(child.indent).toBe(1);
    const svg = renderEntityCardSvg(model);
    expect(ENTITY_CARD_INDENT_STEP).toBeGreaterThan(0);
    expect(svg).toContain(`data-row-indent="1"`);
  });

  it('should measure AND paint a collapsed card at its header height, with no row at all', () => {
    const model = measureEntityCard(card({ rows: rows(2), collapsed: true }), measure);
    expect(model.collapsed).toBe(true);
    // Folding a card reclaims its body: the model the figure lays out with the
    // header height alone must not still carry the rows it claims to hide.
    expect(model.rows).toEqual([]);
    expect(model.height).toBe(ENTITY_CARD_GEOMETRY.headerHeight);
    expect(model.hiddenRowCount).toBe(2);
    // The painter is a function of the model: no model row, no painted row.
    const svg = renderEntityCardSvg(model);
    expect([...svg.matchAll(/data-entity-card-row=/gu)]).toHaveLength(0);
    expect(svg).not.toContain('data-entity-card-name=""');
    expect(model).toMatchSnapshot();
  });

  it('should be deterministic: same input, same model, same bytes', () => {
    const input = card({ rows: rows(44), maxVisibleRows: 12, kindLabel: 'Data model' });
    const first = measureEntityCard(input, measure);
    const second = measureEntityCard(input, measure);
    expect(second).toEqual(first);
    expect(renderEntityCardSvg(second)).toBe(renderEntityCardSvg(first));
  });
});

/** The `x` of the first `<text>` whose attributes contain `marker`. */
const textX = (svg: string, marker: string): number | undefined => {
  const match = new RegExp(`<text x="([\\d.-]+)" y="[\\d.-]+"[^>]*${marker}`, 'u').exec(svg);
  return match?.[1] === undefined ? undefined : Number(match[1]);
};

describe('entity card painter (design §1.C)', () => {
  it('should reserve the measured key column, so a badge never sits under its name', () => {
    const model = measureEntityCard(
      card({ rows: [field(1, { name: 'order_id', type: 'uuid', badges: ['PK'] })] }),
      measure
    );
    // The measurer reserved a gutter for the widest badge…
    expect(model.keyWidth).toBeGreaterThan(0);
    const svg = renderEntityCardSvg(model);
    // …and the painter puts the badge in it and the name after it.
    const badgesX = textX(svg, 'data-entity-card-badges=""');
    const nameX = textX(svg, 'data-entity-card-name=""');
    expect(badgesX).toBe(ENTITY_CARD_GEOMETRY.padding);
    expect(nameX).toBe(ENTITY_CARD_GEOMETRY.padding + model.keyWidth);
    expect(nameX!).toBeGreaterThan(badgesX!);
    // The measured column is wide enough to hold the badge itself.
    expect(model.keyWidth).toBeGreaterThanOrEqual(erdTextWidth('PK', measure));
  });

  it('should start an unbadged name after the same key column, so names stay in one column', () => {
    const model = measureEntityCard(
      card({
        rows: [
          field(1, { name: 'order_id', badges: ['PK'] }),
          field(2, { name: 'customer_note', badges: [] })
        ]
      }),
      measure
    );
    const svg = renderEntityCardSvg(model);
    const names = [...svg.matchAll(/<text x="([\d.-]+)" y="[\d.-]+" data-entity-card-name=""/gu)].map(
      (match) => Number(match[1])
    );
    expect(names).toHaveLength(2);
    expect(names[1]).toBe(names[0]);
    expect(names[0]).toBe(ENTITY_CARD_GEOMETRY.padding + model.keyWidth);
    // A whole-card snapshot of the painted bytes: a coordinate that drifts is a
    // painter regression, which asserting text content alone can never catch.
    expect(svg).toMatchSnapshot();
  });

  it('should keep a nested subtype row in the same key column', () => {
    const model = measureEntityCard(
      card({
        rows: [
          {
            kind: 'subtype',
            id: 'subtype-retail',
            label: 'Retail order',
            rows: [field(1, { name: 'order_id', badges: ['PK'] }), field(2, { name: 'note' })]
          }
        ]
      }),
      measure
    );
    const svg = renderEntityCardSvg(model);
    const badgesX = textX(svg, 'data-entity-card-badges=""');
    const nameX = textX(svg, 'data-entity-card-name=""');
    expect(nameX).toBe((badgesX ?? 0) + model.keyWidth);
    expect(nameX!).toBeGreaterThanOrEqual(badgesX! + erdTextWidth('PK', measure) + ENTITY_CARD_GEOMETRY.badgeGap);
    expect(svg).toContain('data-entity-card-type=""');
  });

  it('reserves the widest badge plus the gap across outer and subtype rows', () => {
    const wide = field(2, { badges: ['FK', 'UK', 'NN'] });
    for (const row of [wide, { kind: 'subtype' as const, id: 'sub', label: 'Retail', rows: [wide] }]) {
      const model = measureEntityCard(card({ rows: [field(1, { badges: ['PK'] }), row] }), measure);
      expect(model.keyWidth).toBeGreaterThanOrEqual(erdTextWidth('FK/UK/NN', measure) + ENTITY_CARD_GEOMETRY.badgeGap);
    }
  });

  it('fits title, kind and fold in separate header columns and keeps the full title', () => {
    for (const [title, kindLabel, width] of [
      ['Historique de commande', 'Modèle de données', 448],
      ['Historique de commande', 'Modèle de données', 330],
      ['Order', 'Conceptual data model', 448]
    ] as const) {
      const model = measureEntityCard({ title, kindLabel, width, rows: [] }, measure);
      const svg = renderEntityCardSvg(model);
      const line = (role: string) => svg.split('data-entity-card-' + role + '=""')[1]!.split('>')[1]!.split('<')[0]!;
      const { badgeGap, titleFontSize } = ENTITY_CARD_GEOMETRY;
      const kindEnd = textX(svg, 'data-entity-card-kind')!;
      const foldEnd = textX(svg, 'data-entity-card-fold')!;
      const titleEnd = textX(svg, 'data-entity-card-title')! + erdTextWidth(line('title'), measure, model.header.titleFontSize);
      expect(titleEnd + badgeGap).toBeLessThanOrEqual(kindEnd - erdTextWidth(line('kind'), measure));
      expect(kindEnd + badgeGap).toBeLessThanOrEqual(foldEnd - erdTextWidth('−', measure, titleFontSize));
      expect(svg).toContain('<title>' + title + ' (' + kindLabel + ')');
    }
  });

  it('gives unused title space to a long kind label', () => {
    const kindLabel = 'Conceptual data model';
    const { header } = measureEntityCard({ title: 'Order', kindLabel, width: 448, rows: [] }, measure);
    expect(header.title).toBe('Order');
    expect(header.titleFontSize).toBe(ENTITY_CARD_GEOMETRY.titleFontSize);
    expect(header.kind).toBe(kindLabel);
  });

  it('should stamp the frame, the variant and one data row per model row', () => {
    const model = measureEntityCard(
      card({
        kindLabel: 'Data model',
        rows: [
          field(1, { badges: ['PK'] }),
          { id: 'group-a', label: 'Group A', collapsed: false, rows: [field(2)] }
        ],
        maxVisibleRows: 2
      }),
      measure
    );
    const svg = renderEntityCardSvg(model, { variant: 'lineage' });
    expect(svg).toContain(`data-entity-card-width="${model.width}"`);
    expect(svg).toContain(`data-entity-card-height="${model.height}"`);
    expect(svg).toContain('data-entity-card-variant="lineage"');
    // The kind stamp is a marker, not a value: the label is its text content.
    expect(svg).toContain('data-entity-card-kind=""');
    expect(svg).toContain('>Data model</text>');
    expect(svg).toContain('class="st-entityCard"');
    // A card carries no inline style: a strict CSP host hashes every one.
    expect(svg).not.toContain('style=');
    // The row kinds of the markup are the row kinds of the model, in order.
    const painted = [...svg.matchAll(/data-entity-card-row="(attribute|group|subtype|overflow)"/g)].map((match) => match[1]);
    expect(painted).toEqual(model.rows.map((row) => row.kind));
  });

  it('should carry the whole text in the title, so a measured cut is never silent', () => {
    const longName = 'A reference whose display name is much longer than any narrow column allows';
    const model = measureEntityCard(card({ rows: [field(1, { name: longName, type: 'text' })] }), measure);
    const row = model.rows[0];
    if (row?.kind !== 'attribute') throw new Error('unreachable');
    // The row is ellipsized at the row pitch…
    expect(row.name[0]).toContain('…');
    expect(row.name[0]).not.toBe(longName);
    const svg = renderEntityCardSvg(model);
    // …the painted row shows the cut prefix…
    expect(svg).toMatch(/data-entity-card-name[^>]*>[^<]*…/);
    // …and the card title keeps every code point of the value.
    expect(svg).toContain(`<title>Order history · ${longName} text</title>`);
  });

  it('should escape XML in every painted string', () => {
    const model = measureEntityCard(
      card({ title: 'Ampersand & <angle>', rows: [field(1, { name: '"quoted" & <tagged>', type: 'a&b' })] }),
      measure
    );
    const svg = renderEntityCardSvg(model);
    expect(svg).toContain('Ampersand &amp; &lt;angle&gt;');
    expect(svg).not.toContain('<tagged>');
  });
});
