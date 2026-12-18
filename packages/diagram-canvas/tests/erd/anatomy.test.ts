import { describe, expect, it } from 'vitest';
import { convertEngramErdScene, type EngramErdScene, type EntityRef, type SemanticDocument } from '@sentropic/diagram-core';
import {
  ERD_CARD_GEOMETRY,
  ERD_GEOMETRY,
  ellipsizeErdText,
  erdCardDetailLevel,
  erdCardHeight,
  erdRowCapacity,
  erdText,
  erdTextWidth,
  measureErdCard,
  renderErdCardSvg,
} from '../../src/presentation/erd.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { ERD_PLAN_GEOMETRY, planErdGeometry } from '../../src/layout/erdPlan.js';
import { ERD_FIXTURE_NAMES, loadErdFixture } from '../../test-support/erdFixtures.js';

/** Assert the measured card and its SVG independently of the layout plan. */
const measure = cardLineMeasurer();
/** Uniform 1 em: every code point spans the token size, so a budget counts characters. */
const uniformEmMeasure: typeof measure = request => ({
  lines: [request.text],
  width: Array.from(request.text).length * ERD_GEOMETRY.fontSize,
  height: ERD_GEOMETRY.lineHeight,
  overflow: false,
});
const hub = convertEngramErdScene(loadErdFixture('erd-hub-12'));
const core = convertEngramErdScene(loadErdFixture('erd-core-4'));

const entityNamed = (document: SemanticDocument, name: string): EntityRef =>
  Object.values(document.entities).find(entity => erdText(entity.attributes, 'name') === name)!.id;

const fieldCount = (document: SemanticDocument, entity: EntityRef): number =>
  Object.values(document.ports).filter(port => port.owner === entity).length;

/** A scene whose single class carries no key at all (erd@1 relaxation is L7). */
const keylessScene = (fields: number): EngramErdScene => ({
  id: 'keyless',
  container: 'schema',
  classes: [{
    name: 'Keyless table',
    fields: Array.from({ length: fields }, (_, index) => ({ name: 'plain field ' + (index + 1), type: 'text', pk: false, fk: null, nullable: index % 2 === 0 })),
  }],
  relations: [],
});

describe('ERD card frame (L2)', () => {
  it('should keep the uniform option an exact 16:9 frame at every grid and phone width', () => {
    for (const width of [...ERD_CARD_GEOMETRY.widths, ...ERD_CARD_GEOMETRY.phoneWidths]) {
      expect(width % 16, String(width)).toBe(0);
      expect(erdCardHeight(width), String(width)).toBe((width * 9) / 16);
      expect(Number.isInteger(erdCardHeight(width)), String(width)).toBe(true);
      expect(erdCardHeight(width)).toBeCloseTo(width * 9 / 16, 12);
    }
  });

  it('should paint every uniform fixture card at its exact 16:9 frame and keep its rows inside it', () => {
    for (const [name, data] of [['erd-hub-12', hub], ['erd-core-4', core]] as const)
      for (const width of ERD_CARD_GEOMETRY.widths) {
        const capacity = erdRowCapacity(width);
        for (const entity of Object.values(data.document.entities)) {
          const card = measureErdCard(data.document, entity.id, false, measure, width, { sizing: 'uniform' });
          expect(card.width, name).toBe(width);
          expect(card.height, name).toBeCloseTo(erdCardHeight(width), 12);
          expect(card.rows.length, `${name} ${entity.id} @${width}`).toBeLessThanOrEqual(capacity);
          expect(card.headerHeight + card.rows.length * ERD_GEOMETRY.rowHeight + ERD_CARD_GEOMETRY.bottomInset,
            `${name} ${entity.id} @${width}`).toBeLessThanOrEqual(card.height);
        }
      }
  });

  it('should keep uniform frames fixed while content height follows the displayed rows', () => {
    const entity = entityNamed(hub.document, 'E01');
    const widths = ERD_CARD_GEOMETRY.widths.map(width => measureErdCard(hub.document, entity, false, measure, width, { sizing: 'uniform' }));
    const full = measureErdCard(hub.document, entity, false, measure, 256);
    expect(full.height).toBe(36 + 17 * 24 + 4);
    expect(full.hiddenFields).toBe(0);
    expect(new Set(widths.map(card => card.detail)).size).toBeGreaterThan(1);
    for (const card of widths) expect(card.height).toBeCloseTo(card.width * 9 / 16, 12);
  });
});

describe('ERD detail levels (L2)', () => {
  it('should hold every field of a card that fits at the full level', () => {
    const entity = entityNamed(hub.document, 'E01');
    const total = fieldCount(hub.document, entity);
    const card = measureErdCard(hub.document, entity, false, measure, 832);
    expect(card.detail).toBe('full');
    expect(card.rows.length).toBe(total);
    expect(card.hiddenFields).toBe(0);
    expect(card.rows.some(row => row.overflow)).toBe(false);
  });

  it('should fill a short uniform frame with fields and exactly one count', () => {
    const entity = entityNamed(hub.document, 'E01');
    const total = fieldCount(hub.document, entity);
    const card = measureErdCard(hub.document, entity, false, measure, 448, { sizing: 'uniform' });
    const rows = card.rows.filter(row => !row.overflow);
    expect(card.detail).toBe('partial');
    expect(rows).toHaveLength(erdRowCapacity(448) - 1);
    expect(total).toBeGreaterThan(erdRowCapacity(448));
    expect(card.hiddenFields).toBe(total - rows.length);
    expect(card.rows.filter(row => row.overflow)).toHaveLength(1);
    const overflow = card.rows.at(-1)!;
    expect(overflow.name[0]).toBe('+' + card.hiddenFields + ' fields');
    expect(overflow.keys).toEqual([]);
    // The overflow row is a count, not a field: it carries no field identity.
    const svg = renderErdCardSvg(card);
    expect(svg).toContain('data-erd-overflow="' + card.hiddenFields + '"');
    expect(svg.match(/data-erd-field=/g)).toHaveLength(rows.length);
    for (const row of rows) expect(svg).toContain('data-erd-field="' + row.field.id + '"');
  });

  it.each([4, 5, 17])('keeps a %i-field composite key intact when the preview overflows', keys => {
    const { document } = convertEngramErdScene({
      id: 'composite', container: 'schema', relations: [],
      classes: [{ name: 'Table', fields: Array.from({ length: keys + 2 }, (_, i) => ({
        name: 'f' + i, type: 'text', pk: i < keys, fk: null, nullable: false,
      })) }],
    });
    const entity = Object.values(document.entities)[0]!.id;
    for (const options of [{ sizing: 'uniform' }, { limited: true }, ...(keys === 17 ? [{}] : [])] as const) {
      const card = measureErdCard(document, entity, false, measure, 256, options);
      expect(card).toMatchObject({ detail: 'header', hiddenFields: keys + 2, rows: [] });
      const svg = renderErdCardSvg(card);
      expect(svg).toContain('data-erd-field-count=""');
      expect(svg).not.toContain('data-erd-key=');
      expect(svg).not.toContain('data-erd-pk-rule');
    }
    expect(erdCardDetailLevel(keys, keys, keys, false)).toBe('full');
    expect(erdCardDetailLevel(keys + 2, keys, keys + 1, false)).toBe('partial');
    expect(erdCardDetailLevel(keys + 2, keys, 1, false)).toBe('header');
  });

  it('selects referenced, then required, then typed plain fields and restores source order', () => {
    const { document } = convertEngramErdScene({
      id: 'priority', container: 'schema',
      classes: [{ name: 'Table', fields: ['optional', 'typed', 'required', 'target', 'primary', 'foreign', 'later', 'another'].map(name => ({
        name, type: name === 'typed' ? 'text' : 'unknown', pk: name === 'primary', nullable: !['required', 'primary'].includes(name),
        fk: name === 'foreign' ? { class: 'Table', field: 'primary' } : null,
      })) }],
      relations: [{ name: 'link', roleLabel: '', from: { class: 'Table', cardinality: '1' }, to: { class: 'Table', cardinality: '0..n' } }],
    });
    const entity = Object.values(document.entities)[0]!.id;
    const target = Object.values(document.ports).find(port => port.name === 'target')!.id;
    const link = Object.values(document.relations)[0]!;
    const data = { ...document, relations: { [link.id]: { ...link, endpoints: link.endpoints.map(end => end.role === 'to' ? { ...end, target } : end) } } };
    const names = (width: number) => measureErdCard(data, entity, false, measure, width, { sizing: 'uniform' })
      .rows.filter(row => !row.overflow).map(row => row.field.name);
    expect(names(256)).toEqual(['primary', 'foreign', 'target']);
    expect(names(320)).toEqual(['primary', 'foreign', 'required', 'target']);
    expect(names(352)).toEqual(['primary', 'foreign', 'typed', 'required', 'target']);
  });

  it('should paint the header level with the name, the identifier and the field count and no row', () => {
    const entity = entityNamed(core.document, 'Party');
    const card = measureErdCard(core.document, entity, true, measure, 448);
    expect(card.detail).toBe('header');
    expect(card.rows).toEqual([]);
    const svg = renderErdCardSvg(card);
    expect(svg).toContain('data-erd-detail="header"');
    expect(svg).toContain('data-erd-field-count=""');
    expect(svg).toContain(card.fieldCount + (card.fieldCount === 1 ? ' field' : ' fields'));
    expect(svg).not.toContain('data-erd-field=');
    expect(svg).toContain('class="st-diagramCard-toggle" data-toggle="true" data-collapsed="true"');
    expect(svg).toContain('<path d="M5 12h14"/><path d="M12 5v14"/>');
  });

  it('should never open a key block on a keyless entity', () => {
    const many = convertEngramErdScene(keylessScene(18)).document;
    const overflow = measureErdCard(many, Object.values(many.entities)[0]!.id);
    expect(overflow.rows).toHaveLength(17);
    expect(overflow.rows.at(-1)).toMatchObject({ overflow: true, name: ['+2 fields'] });
    expect(overflow.rows.at(-1)).not.toHaveProperty('field');
    expect(overflow.rows.filter(row => !row.overflow).map(row => row.field.name)).not.toContain('plain field 17');
    expect(erdCardDetailLevel(3, 0, 4, false)).toBe('full');
    expect(erdCardDetailLevel(9, 0, 4, false)).toBe('partial');
    expect(erdCardDetailLevel(3, 2, 4, true)).toBe('header');
    const keyless = convertEngramErdScene(keylessScene(2));
    const entity = Object.values(keyless.document.entities)[0]!.id;
    const card = measureErdCard(keyless.document, entity, false, measure, 448);
    expect(card.detail).toBe('full');
    expect(card.keyWidth).toBe(0);
    const svg = renderErdCardSvg(card);
    expect(svg).not.toContain('data-erd-key=');
    expect(svg).not.toContain('data-erd-pk-rule');
    // A keyless row reserves no key gutter: the identifier opens at the padding.
    for (const row of card.rows) {
      expect(row.identifierX).toBe(ERD_GEOMETRY.padding);
      expect(row.nameX).toBeGreaterThan(ERD_GEOMETRY.padding);
    }
  });
});

describe('ERD key, name and type columns (L2)', () => {
  it('should read key, identifier, name, type and nullability in one left-to-right order', () => {
    const entity = entityNamed(hub.document, 'E01');
    const card = measureErdCard(hub.document, entity, false, measure, 448);
    for (const row of card.rows.filter(candidate => !candidate.overflow)) {
      expect(row.keys.length > 0).toBe(row === card.rows[0]);
      expect(row.identifierX).toBe(ERD_GEOMETRY.padding + card.keyWidth);
      expect(row.nameX).toBeGreaterThan(row.identifierX);
      expect(row.typeX).toBeGreaterThan(row.nameX);
      expect(row.typeX).toBeLessThanOrEqual(card.width - ERD_GEOMETRY.padding);
      expect(row.identifier).toMatch(/^F\d+$/);
      expect(row.name[0]).toBe(row.field.name);
    }
    // Card-wide columns: every row of a card shares the same three left edges.
    expect(new Set(card.rows.map(row => row.identifierX)).size).toBe(1);
    const fieldRows = card.rows.filter(row => !row.overflow);
    expect(new Set(fieldRows.map(row => row.nameX)).size).toBe(1);
    expect(new Set(card.rows.map(row => row.typeX)).size).toBe(1);
    expect(card.typeColumn).toBe(false);
  });

  it('should collapse the type column when every type is the unsupported placeholder', () => {
    const entity = entityNamed(hub.document, 'E01');
    const card = measureErdCard(hub.document, entity, false, measure, 448);
    // The hub fixture carries `unknown` for every field: the column holds no
    // information, so it collapses instead of painting a column of placeholders.
    expect(card.typeColumn).toBe(false);
    expect(card.rows.every(row => row.type.length === 0)).toBe(true);
    expect(renderErdCardSvg(card)).not.toContain('data-erd-type=');
  });

  it('should close the primary-key block with its own rule after the last PK row', () => {
    const entity = entityNamed(core.document, 'Party');
    const card = measureErdCard(core.document, entity, false, measure, 448);
    const pkRows = card.rows.filter(row => !row.overflow).filter(row => row.keys.includes('PK'));
    expect(pkRows.length).toBeGreaterThan(0);
    // PK rows open the table: the block is the first one of the lattice.
    expect(card.rows.slice(0, pkRows.length).every(row => row.keys.includes('PK'))).toBe(true);
    const svg = renderErdCardSvg(card);
    expect(svg).toContain('data-erd-pk-rule=""');
    const expectedRule = 'M8 ' + (card.headerHeight + pkRows.length * ERD_GEOMETRY.rowHeight) + 'H' + (card.width - ERD_GEOMETRY.strokeWidth);
    expect(svg).toContain(expectedRule);
  });

  it('should preserve every constituent field of a composite primary key', () => {
    const composite: EngramErdScene = {
      id: 'composite',
      container: 'schema',
      classes: [{
        name: 'join table',
        fields: [
          { name: 'left id', type: 'uuid', pk: true, fk: null, nullable: false },
          { name: 'right id', type: 'uuid', pk: true, fk: null, nullable: false },
          { name: 'note', type: 'text', pk: false, fk: null, nullable: true },
        ],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(composite);
    const entity = Object.values(data.document.entities)[0]!.id;
    const card = measureErdCard(data.document, entity, false, measure, 448);
    const pkRows = card.rows.filter(row => !row.overflow).filter(row => row.keys.includes('PK'));
    expect(pkRows.map(row => row.field.name)).toEqual(['left id', 'right id']);
    expect(card.rows.slice(0, 2)).toEqual(pkRows);
    const svg = renderErdCardSvg(card);
    expect(svg.match(/data-erd-key="PK"/g)).toHaveLength(2);
    expect(svg).toContain('data-erd-pk-rule=""');
  });
});

describe('ERD measured ellipsis (L2)', () => {
  it('should cut at a word boundary and mark the cut, never mid-word', () => {
    for (const text of ['external reference identifier', 'description text', 'parent identifier value']) {
      const cut = ellipsizeErdText(text, 90, measure);
      expect(cut.truncated, text).toBe(true);
      expect(cut.line.endsWith('…'), text).toBe(true);
      const kept = cut.line.slice(0, -1);
      expect(text.startsWith(kept), text).toBe(true);
      // The kept prefix ends a whole word and the cut falls on a separator, so
      // no word of the source is ever cut in two.
      expect(kept, text).toBe(kept.trimEnd());
      if (kept !== '') expect(text[kept.length], text).toBe(' ');
    }
    // Text that fits is returned untouched and untruncated.
    expect(ellipsizeErdText('short', 400, measure)).toEqual({ line: 'short', truncated: false });
  });

  it('should keep one row to one line and carry the whole value in the card title', () => {
    const long: EngramErdScene = {
      id: 'long',
      container: 'schema',
      classes: [{
        name: 'Long names',
        fields: [{ name: 'this is a very long field name that cannot fit any card', type: 'text', pk: true, fk: null, nullable: false }],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(long);
    const entity = Object.values(data.document.entities)[0]!.id;
    const card = measureErdCard(data.document, entity, false, measure, 256);
    const row = card.rows[0]!;
    expect(row.name).toHaveLength(1);
    expect(row.truncated).toContain('name');
    expect(row.name[0]!.endsWith('…')).toBe(true);
    expect(erdTextWidth(row.name[0]!, measure)).toBeLessThanOrEqual(erdTextWidth('this is a very long field name', measure));
    const svg = renderErdCardSvg(card);
    expect(svg).toMatch(/data-erd-truncated="name(,type)?"/);
    // Nothing is lost: the full field name travels in the `<title>`.
    expect(svg).toContain('<title>');
    if (row.overflow) throw new Error('missing row');
    expect(svg).toContain(row.field.name);
    expect(row.field.name).toBe('this is a very long field name that cannot fit any card');
  });
});

describe('ERD title fit (never a bare ellipsis)', () => {
  it('should paint Organization whole at the body role instead of a bare ellipsis', () => {
    const entity = entityNamed(core.document, 'Organization');
    for (const width of [192, 224]) {
      const card = measureErdCard(core.document, entity, false, measure, width);
      expect(card.titleLines[0], `@${width}`).not.toBe('…');
      expect(card.titleLines[0]!.replace('…', ''), `@${width}`).not.toBe('');
    }
    // At 224 the title role overflows the width up to the id badge, so the
    // title shrinks to the smallest card text role and paints whole.
    const shrunk = measureErdCard(core.document, entity, false, measure, 224);
    expect(shrunk.titleLines[0]).toBe('Organization');
    expect(shrunk.titleFontSize).toBe(ERD_GEOMETRY.fontSize);
    expect(shrunk.titleTruncated).toBe(false);
    const shrunkSvg = renderErdCardSvg(shrunk);
    expect(shrunkSvg).toContain('font-size="var(--st-component-diagramErd-fontSize, 18px)"');
    // At 256 the title role itself fits the badge budget.
    const wide = measureErdCard(core.document, entity, false, measure, 256);
    expect(wide.titleLines[0]).toBe('Organization');
    expect(wide.titleFontSize).toBe(ERD_GEOMETRY.titleFontSize);
    expect(renderErdCardSvg(wide)).toContain('font-size="var(--st-component-diagramErd-titleFontSize, 24px)"');
    // At 192 even the body role cannot hold the whole word: the title is cut
    // by characters (at least the first six), never to the bare ellipsis, and
    // the full name stays in the card `<title>`.
    const cut = measureErdCard(core.document, entity, false, measure, 192);
    expect(cut.titleLines[0]).toBe('Organizat…');
    expect(cut.titleTruncated).toBe(true);
    expect(renderErdCardSvg(cut)).toContain('<title>Organization (E2)');
  });

  it('should keep a character prefix of every fixture title at every card width', () => {
    for (const name of ERD_FIXTURE_NAMES) {
      const data = name === 'erd-hub-12' ? hub : core;
      for (const width of [...ERD_CARD_GEOMETRY.widths, ...ERD_CARD_GEOMETRY.phoneWidths])
        for (const entity of Object.values(data.document.entities)) {
          const card = measureErdCard(data.document, entity.id, false, measure, width);
          const title = erdText(entity.attributes, 'name');
          const line = card.titleLines[0] ?? '';
          const kept = line.endsWith('…') ? line.slice(0, -1) : line;
          expect(kept.trim(), `${name} "${title}" @${width}`).not.toBe('');
          expect(title.startsWith(kept.trimEnd()), `${name} "${title}" @${width}`).toBe(true);
          expect([ERD_GEOMETRY.titleFontSize, ERD_GEOMETRY.fontSize], `${name} "${title}" @${width}`).toContain(card.titleFontSize);
          if (card.titleTruncated)
            expect(renderErdCardSvg(card), `${name} "${title}" @${width}`).toContain('<title>' + title + ' (' + card.identifier + ')');
        }
    }
  });
});

describe('ERD type and text floors (L2)', () => {
  it('should paint sans-serif type from the card token, in a card and in a standalone scene', () => {
    const entity = entityNamed(core.document, 'Party');
    const svg = renderErdCardSvg(measureErdCard(core.document, entity, false, measure, 448));
    expect(svg).toContain('font-family="var(--st-component-diagramErd-fontFamily, var(--st-font-sans, Inter, system-ui, sans-serif))"');
    expect(svg).not.toContain('--st-font-mono');
    expect(ERD_GEOMETRY.fontSize).toBe(18);
    expect(ERD_GEOMETRY.titleFontSize).toBe(24);
  });

  it('should hold body ≥11, title ≥12 and pill ≥8 CSS px at the grid scale floor', () => {
    const floor = ERD_PLAN_GEOMETRY.minScale;
    expect(floor * ERD_GEOMETRY.fontSize).toBeGreaterThanOrEqual(11);
    expect(floor * ERD_GEOMETRY.titleFontSize).toBeGreaterThanOrEqual(12);
    expect(floor * ERD_PLAN_GEOMETRY.pill.fontSize).toBeGreaterThanOrEqual(8);
    for (const name of ERD_FIXTURE_NAMES) {
      const data = name === 'erd-hub-12' ? hub : core;
      const planned = planErdGeometry(data.document, { targetWidth: 992, measureLines: measure });
      expect(planned.status, name).toBe('planned');
      if (planned.status !== 'planned') continue;
      const { textCss, floors } = planned.plan.audit;
      expect(planned.plan.mode, name).toBe('grid');
      expect(textCss.body, name).toBeGreaterThanOrEqual(11);
      expect(textCss.title, name).toBeGreaterThanOrEqual(12);
      expect(floors.body && floors.title && floors.pill, name).toBe(true);
    }
  });
});

describe('ERD row typography and outline', () => {
  it('centres each header run and keeps the outline inside the unshifted frame', () => {
    for (const width of [224, 448]) {
      const card = measureErdCard(core.document, entityNamed(core.document, 'Organization'), false, measure, width);
      const svg = renderErdCardSvg(card);
      expect(svg).toContain('y="' + (width === 224 ? 24 : 26) + '" font-size="var(--st-component-diagramErd-' + (width === 224 ? 'fontSize, 18' : 'titleFontSize, 24') + 'px)" data-erd-title');
      expect(svg).toMatch(/y="24" [^>]+data-erd-identifier="" text-anchor="end"/);
      expect(svg).toContain('transform="translate(' + (width - 40) + ' 2)"');
      expect(svg).toContain('data-erd-card-body="">');
      expect(svg).toContain('data-erd-card-outline="" x="0.75" y="0.75" width="' + (width - 1.5) + '" height="86.5"');
      expect(svg).toMatch(/data-erd-card-outline[^>]*stroke-width="var\(--st-component-diagramErd-strokeWidth, 1\.5\)"/);
      expect(svg.indexOf('data-erd-card-outline')).toBeGreaterThan(svg.lastIndexOf('data-erd-zebra'));
      expect(svg).toContain('data-erd-zebra="" x="8" y="60" width="' + (width - 9.5) + '"');
      expect(svg).toContain('M8 60H' + (width - 1.5));
    }
  });

  it('should cut with an ellipsis only as last resort, keeping >= 6 characters and a full-name tooltip', () => {
    const scene: EngramErdScene = {
      id: 'last-resort',
      container: 'schema',
      classes: [{
        name: 'Table',
        fields: [
          { name: 'internationalization_reference_identifier', type: 'text', pk: true, fk: null, nullable: false },
          { name: 'averylongsinglewordidentifierwithoutboundaries', type: 'text', pk: false, fk: null, nullable: false },
        ],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(scene);
    const entity = Object.values(data.document.entities)[0]!.id;
    const card = measureErdCard(data.document, entity, false, measure, 256, { phone: true });
    const svg = renderErdCardSvg(card);
    for (const row of card.rows) {
      expect(row.truncated).toContain('name');
      expect(row.nameFontSize).toBeGreaterThanOrEqual(11);
      const line = row.name.at(-1)!;
      expect(line.endsWith('…')).toBe(true);
      expect(Array.from(line.slice(0, -1)).length).toBeGreaterThanOrEqual(6);
      if (!row.overflow) expect(svg).toContain('<title>' + row.field.name + ' · text</title>');
    }
  });

  it('fits measured names and types without overlap across narrow budgets', () => {
    const data = convertEngramErdScene(keylessScene(2)).document;
    for (let width = 192; width <= 320; width++) {
      const card = measureErdCard(data, Object.values(data.entities)[0]!.id, false, uniformEmMeasure, width, { phone: true });
      for (const row of card.rows) {
        const right = row.nameX + erdTextWidth(row.name[0]!, uniformEmMeasure, 14);
        expect(right + 8).toBeLessThanOrEqual(row.typeX - erdTextWidth(row.type[0]!, uniformEmMeasure, 14));
      }
    }
  });

  it('should reallocate column space before enforcing the 6-char prefix minimum on a 256 px PK/FK CHAR card with a long W identifier', () => {
    const scene: EngramErdScene = {
      id: 'pkfk-char-w',
      container: 'schema',
      classes: [{
        name: 'Table',
        fields: [
          { name: 'WWWWWWWWWWWWWWWWWWWW', type: 'CHAR', pk: true, fk: { class: 'Table', field: 'WWWWWWWWWWWWWWWWWWWW' }, nullable: false },
        ],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(scene);
    const entity = Object.values(data.document.entities)[0]!.id;
    // Wide-W measurer: proportional metrics with 1 em `W` reproduces the ~9 px overlap before column reallocation.
    const wideWMeasure: typeof measure = request => {
      const base = measure(request);
      if (!request.text.includes('W')) return base;
      return { ...base, width: Array.from(request.text).reduce((sum, ch) => sum + (ch === 'W' ? ERD_GEOMETRY.fontSize : measure({ ...request, text: ch }).width), 0) };
    };
    for (const activeMeasure of [measure, wideWMeasure]) {
      const card = measureErdCard(data.document, entity, false, activeMeasure, 256, { phone: true });
      const row = card.rows[0]!;
      expect(row.keys).toEqual(['PK', 'FK']);
      expect(row.nameFontSize).toBe(14);
      expect(row.name).toHaveLength(1);
      const nameLine = row.name[0]!;
      expect(nameLine.endsWith('…')).toBe(true);
      expect(Array.from(nameLine.slice(0, -1)).length).toBeGreaterThanOrEqual(6);
      const nameRight = row.nameX + erdTextWidth(nameLine, activeMeasure, row.nameFontSize!);
      const typeLeft = row.typeX - erdTextWidth(row.type[0] ?? '', activeMeasure, 14);
      expect(nameRight).toBeLessThanOrEqual(typeLeft - ERD_GEOMETRY.badgeGap + 1e-6);
    }
    // Uniform 1 em measurer leaves only 68 px even after shrinking type to `…`: prefix clamps instead of overflowing.
    const uniformWide: typeof measure = request => ({
      lines: [request.text],
      width: Array.from(request.text).length * ERD_GEOMETRY.fontSize,
      height: ERD_GEOMETRY.lineHeight,
      overflow: false,
    });
    const clampedCard = measureErdCard(data.document, entity, false, uniformWide, 256, { phone: true });
    const clampedRow = clampedCard.rows[0]!;
    expect(erdTextWidth(clampedRow.name[0]!, uniformWide, clampedRow.nameFontSize!)).toBeLessThanOrEqual(
      clampedRow.typeX - erdTextWidth(clampedRow.type[0] ?? '', uniformWide, 14) - ERD_GEOMETRY.badgeGap - clampedRow.nameX + 1e-6,
    );
  });

  it('keeps a measured prefix and both full values on a grid row', () => {
    const scene: EngramErdScene = {
      id: 'desktop-long-word',
      container: 'schema',
      classes: [{
        name: 'Table',
        fields: [
          { name: 'averylongsinglewordidentifierwithoutboundaries', type: 'text', pk: true, fk: null, nullable: false },
        ],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(scene);
    const entity = Object.values(data.document.entities)[0]!.id;
    const card = measureErdCard(data.document, entity, false, measure, 448);
    const row = card.rows[0]!;
    expect(row.nameFontSize).toBe(ERD_GEOMETRY.fontSize);
    expect(row.name[0]).toMatch(/^averylong.+…$/);
    expect(row.truncated).toContain('name');
    const svg = renderErdCardSvg(card);
    if (!row.overflow) expect(svg).toContain('<title>' + row.field.name + ' · text</title>');
  });
});
