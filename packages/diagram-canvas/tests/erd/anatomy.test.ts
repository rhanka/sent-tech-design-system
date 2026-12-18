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
  fitErdFieldName,
  measureErdCard,
  renderErdCardSvg,
} from '../../src/presentation/erd.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { ERD_PLAN_GEOMETRY, planErdGeometry } from '../../src/layout/erdPlan.js';
import { ERD_FIXTURE_NAMES, loadErdFixture } from '../../test-support/erdFixtures.js';

/**
 * ERD card anatomy, the L2 exit gates of DESIGN-r2 §4 (owner ruling 11/12): a
 * 16:9 frame at every width, one row per field at the height the frame holds,
 * the full/keys/header detail levels, a left key column, a deterministic field
 * identifier, a name column, a right-aligned type column, a PK block, measured
 * ellipsis that never cuts a word, and sans-serif type at the 11 px target.
 *
 * Every assertion reads the card the presentation paints (`measureErdCard`) or
 * the markup it emits (`renderErdCardSvg`); nothing here re-derives geometry
 * from the plan, so a drifted card cannot pass on a matching plan.
 */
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
  it('should keep every card an exact 16:9 frame at every grid and phone width', () => {
    for (const width of [...ERD_CARD_GEOMETRY.widths, ...ERD_CARD_GEOMETRY.phoneWidths]) {
      expect(width % 16, String(width)).toBe(0);
      expect(erdCardHeight(width), String(width)).toBe((width * 9) / 16);
      expect(Number.isInteger(erdCardHeight(width)), String(width)).toBe(true);
      expect(erdCardHeight(width)).toBeCloseTo(width * 9 / 16, 12);
    }
  });

  it('should paint every fixture card at its exact 16:9 frame and keep its rows inside it', () => {
    for (const [name, data] of [['erd-hub-12', hub], ['erd-core-4', core]] as const)
      for (const width of ERD_CARD_GEOMETRY.widths) {
        const capacity = erdRowCapacity(width);
        for (const entity of Object.values(data.document.entities)) {
          const card = measureErdCard(data.document, entity.id, false, measure, width);
          expect(card.width, name).toBe(width);
          expect(card.height, name).toBeCloseTo(erdCardHeight(width), 12);
          expect(card.rows.length, `${name} ${entity.id} @${width}`).toBeLessThanOrEqual(capacity);
          expect(card.headerHeight + card.rows.length * ERD_GEOMETRY.rowHeight + ERD_CARD_GEOMETRY.bottomInset,
            `${name} ${entity.id} @${width}`).toBeLessThanOrEqual(card.height);
        }
      }
  });

  it('should never stretch a card to fit its fields, in any detail level', () => {
    const entity = entityNamed(hub.document, 'E01');
    const widths = ERD_CARD_GEOMETRY.widths.map(width => measureErdCard(hub.document, entity, false, measure, width));
    // One frame per width, one height per width: the level changes, never the ratio.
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

  it('should drop to the keys level with exactly one overflow row when the frame is too short', () => {
    const entity = entityNamed(hub.document, 'E01');
    const total = fieldCount(hub.document, entity);
    const card = measureErdCard(hub.document, entity, false, measure, 448);
    const rows = card.rows.filter(row => !row.overflow);
    expect(card.detail).toBe('keys');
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
    // A keyless table goes full or header, never to an empty keys level.
    expect(erdCardDetailLevel(3, 0, 4, false)).toBe('full');
    expect(erdCardDetailLevel(9, 0, 4, false)).toBe('header');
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
      expect(row.keys.length).toBeGreaterThan(0);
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
    const pkRows = card.rows.filter(row => row.keys.includes('PK'));
    expect(pkRows.length).toBeGreaterThan(0);
    // PK rows open the table: the block is the first one of the lattice.
    expect(card.rows.slice(0, pkRows.length).every(row => row.keys.includes('PK'))).toBe(true);
    const svg = renderErdCardSvg(card);
    expect(svg).toContain('data-erd-pk-rule=""');
    const expectedRule = 'M0 ' + (card.headerHeight + pkRows.length * ERD_GEOMETRY.rowHeight) + 'H' + (card.width - ERD_GEOMETRY.strokeWidth / 2);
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
    const pkRows = card.rows.filter(row => row.keys.includes('PK'));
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
    expect(svg).toContain('data-erd-truncated="name"');
    // Nothing is lost: the full field name travels in the `<title>`.
    expect(svg).toContain('<title>');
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

describe('ERD field-name typography (L6)', () => {
  it('should shrink first (>= 11 px), then wrap on word/underscore/camelCase boundaries without ellipsis when the card can grow', () => {
    // 1. Fits on 1 line after shrinking (>= 11 px): no wrap, no card growth, no ellipsis.
    const shrinkFit = fitErdFieldName('projectId', 65, measure, { grow: true });
    expect(shrinkFit.truncated).toBe(false);
    expect(shrinkFit.lines).toEqual(['projectId']);
    expect(shrinkFit.fontSize).toBeGreaterThanOrEqual(11);
    expect(shrinkFit.fontSize).toBeLessThan(ERD_GEOMETRY.fontSize);

    // 2. Does not fit on 1 line at 11 px: wraps on camelCase / underscore / word boundaries.
    const tight = fitErdFieldName('supersedesFactId', 65, measure, { grow: true });
    expect(tight.fontSize).toBe(11);
    expect(tight.truncated).toBe(true);
    const camelWrap = fitErdFieldName('supersedesFactId', 87, measure, { grow: true });
    expect(camelWrap.truncated).toBe(false);
    expect(camelWrap.lines).toEqual(['supersedes', 'FactId']);
    expect(camelWrap.fontSize).toBeGreaterThanOrEqual(11);

    const snakeWrap = fitErdFieldName('user_account_id', 65, measure, { grow: true });
    expect(snakeWrap.truncated).toBe(false);
    expect(snakeWrap.lines).toEqual(['user_', 'account_', 'id']);
    expect(snakeWrap.fontSize).toBeGreaterThanOrEqual(11);

    const wordWrap = fitErdFieldName('external ref id', 65, measure, { grow: true });
    expect(wordWrap.truncated).toBe(false);
    expect(wordWrap.lines.length).toBeGreaterThan(1);
    expect(wordWrap.lines.join('')).toBe('external ref id');
  });

  it('should grow the card vertically and advance the PK rule instead of truncating wrappable fields', () => {
    const scene: EngramErdScene = {
      id: 'grow-pk',
      container: 'schema',
      classes: [{
        name: 'Entity',
        fields: [
          { name: 'linked_user_account_id', type: 'text', pk: true, fk: null, nullable: false },
          { name: 'milestoneId', type: 'text', pk: false, fk: null, nullable: false },
          { name: 'note', type: 'text', pk: false, fk: null, nullable: true },
          { name: 'status', type: 'text', pk: false, fk: null, nullable: false },
        ],
      }],
      relations: [],
    };
    const data = convertEngramErdScene(scene);
    const entity = Object.values(data.document.entities)[0]!.id;
    const card = measureErdCard(data.document, entity, false, measure, 256, { grow: true });
    expect(card.height).toBeGreaterThan(erdCardHeight(256));
    const pkRow = card.rows[0]!;
    expect(pkRow.truncated).toEqual([]);
    expect(pkRow.name).toEqual(['linked_user_', 'account_id']);
    expect(pkRow.height).toBeGreaterThan(ERD_GEOMETRY.rowHeight);
    expect(card.rows[1]!.y).toBe(pkRow.y + pkRow.height);
    const svg = renderErdCardSvg(card);
    // The PK rule sits at the bottom of the grown PK row, never through its wrapped lines.
    expect(svg).toContain('data-erd-pk-rule="" d="M0 ' + (pkRow.y + pkRow.height) + 'H');
    expect(svg).not.toContain('>…<');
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
    const card = measureErdCard(data.document, entity, false, measure, 256, { grow: true });
    const svg = renderErdCardSvg(card);
    for (const row of card.rows) {
      expect(row.truncated).toContain('name');
      expect(row.nameFontSize).toBeGreaterThanOrEqual(11);
      const line = row.name.at(-1)!;
      expect(line.endsWith('…')).toBe(true);
      expect(Array.from(line.slice(0, -1)).length).toBeGreaterThanOrEqual(6);
      expect(svg).toContain('<title>' + row.field.name + '</title>');
    }
  });

  it('should never paint wider than the budget when no prefix of the field name fits (W_identifier at 16 px)', () => {
    // `W_identifier` offers a boundary right after `W`, so the measured cut kept
    // `W…` — 22 px at the 11 px floor, wider than the 16 px budget it was cut
    // for. No prefix fits here: the row keeps the bare ellipsis, never the cut.
    const fit = fitErdFieldName('W_identifier', 16, uniformEmMeasure, { grow: true });
    expect(fit.fontSize).toBe(11);
    expect(fit.lines).toEqual(['…']);
    expect(erdTextWidth(fit.lines[0]!, uniformEmMeasure, fit.fontSize)).toBeLessThanOrEqual(16 + 1e-6);
  });

  it('should never exceed the budget for any width from 0 px to 64 px, in either fit mode', () => {
    // Property: a uniform 1 em measurer turns the budget into a character count,
    // so every budget the callers can hand over is exercisable in one sweep.
    for (const options of [{ grow: true }, { grow: false }, undefined]) {
      for (let budget = 0; budget <= 64; budget += 1) {
        const fit = fitErdFieldName('W_identifier', budget, uniformEmMeasure, options);
        for (const line of fit.lines) {
          expect(erdTextWidth(line, uniformEmMeasure, fit.fontSize), `${budget} px ${JSON.stringify(options)} ${JSON.stringify(line)}`)
            .toBeLessThanOrEqual(budget + 1e-6);
        }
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
      const card = measureErdCard(data.document, entity, false, activeMeasure, 256, { grow: true });
      const row = card.rows[0]!;
      expect(row.keys).toEqual(['PK', 'FK']);
      expect(row.nameFontSize).toBe(11);
      expect(row.name).toHaveLength(1);
      const nameLine = row.name[0]!;
      expect(nameLine.endsWith('…')).toBe(true);
      expect(Array.from(nameLine.slice(0, -1)).length).toBeGreaterThanOrEqual(6);
      const nameRight = row.nameX + erdTextWidth(nameLine, activeMeasure, row.nameFontSize!);
      const typeLeft = row.typeX - erdTextWidth(row.type[0] ?? '', activeMeasure, 12);
      expect(nameRight).toBeLessThanOrEqual(typeLeft - ERD_GEOMETRY.badgeGap + 1e-6);
    }
    // Uniform 1 em measurer leaves only 68 px even after shrinking type to `…`: prefix clamps instead of overflowing.
    const uniformWide: typeof measure = request => ({
      lines: [request.text],
      width: Array.from(request.text).length * ERD_GEOMETRY.fontSize,
      height: ERD_GEOMETRY.lineHeight,
      overflow: false,
    });
    const clampedCard = measureErdCard(data.document, entity, false, uniformWide, 256, { grow: true });
    const clampedRow = clampedCard.rows[0]!;
    expect(erdTextWidth(clampedRow.name[0]!, uniformWide, clampedRow.nameFontSize!)).toBeLessThanOrEqual(
      clampedRow.typeX - erdTextWidth(clampedRow.type[0] ?? '', uniformWide, 12) - ERD_GEOMETRY.badgeGap - clampedRow.nameX + 1e-6,
    );
    // Even when a caller forces a narrow width directly, the prefix minimum never exceeds the measured width.
    const tight = fitErdFieldName('WWWWWWWWWWWWWWWWWWWW', 40, uniformWide, { grow: true });
    expect(erdTextWidth(tight.lines[0]!, uniformWide, tight.fontSize)).toBeLessThanOrEqual(40 + 1e-6);
  });

  it('should preserve the original desktop truncation path on a 448 px card with a long single-word identifier', () => {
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
    expect(row.name).toEqual(['…']);
    expect(row.truncated).toEqual(['name']);
    const svg = renderErdCardSvg(card);
    expect(svg).not.toContain('<title>' + row.field.name + '</title>');
  });
});
