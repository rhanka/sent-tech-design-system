import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertEngramErdScene } from '@sentropic/diagram-core';
import { auditErdScene, defectCounts, midWordBreaks, unresolvedTokens, type ErdAuditReport } from '../../test-support/erdAudit.js';
import { ERD_AUDIT_WIDTHS, ERD_FIXTURE_EXPECTATIONS, ERD_FIXTURE_NAMES, erdDegrees, loadErdFixture, type ErdFixtureName } from '../../test-support/erdFixtures.js';
import { ERD_GEOMETRY, erdText, measureErdCard, renderErdCardSvg, wrapErdText } from '../../src/presentation/erd.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';

/**
 * ERD L0 audit baselines and L1 paint exit gates (DESIGN-r2 §11, DESIGN-r1 L0
 * and L1 lots).
 *
 * L0 pinned the defects this file now forbids. Measured on `origin/main`
 * (61d24ae9e) with the audit below, and frozen in
 * `tests/fixtures/erd/paint-baseline-l0.json`:
 *
 * | scene | %-sized cards | painted overlaps | cards outside viewBox | markers under a card | mid-word cuts | unresolved tokens | pill labels | body | label |
 * | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
 * | hub-12 @992 | 12 | 62 | 12 | 28 | 7 | 5 | 0/20 | 6.03 | 6.03 |
 * | hub-12 @380 | 12 | 61 | 12 | 28 | 7 | 5 | 0/20 | 5.40 | 5.40 |
 * | core-4 @992 | 4 | 6 | 4 | 4 | 0 | 5 | 0/3 | 11.16 | 11.16 |
 * | core-4 @380 | 4 | 6 | 4 | 6 | 0 | 5 | 0/3 | 6.246 | 6.246 |
 *
 * Every one of those counts is now zero, and the text sizes are read, not
 * enforced: the ERD text floor is a later lot, so this suite only refuses a
 * regression below the frozen L0 reading.
 */
const baseline = JSON.parse(readFileSync(new URL('../fixtures/erd/paint-baseline-l0.json', import.meta.url), 'utf8')) as {
  readonly baseline: Readonly<Record<string, { readonly defects: Readonly<Record<string, number>>; readonly viewBox: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }; readonly displayScale: number }>>;
};

/**
 * Cards the plan must paint at one audit width. Above the phone breakpoint the
 * grid draws one card per entity. Below it, every relationship is one §9.4
 * strip, and a strip paints a card of the panel's own entity plus — when its two
 * ends belong to different entities — a reference card of the remote entity. A
 * panel therefore repeats its own card once per relationship, and an entity that
 * owns no relationship still gets one card of its own. Derived from the fixture,
 * not from the plan: the count stays an independent expectation.
 */
const expectedCards = (name: ErdFixtureName, width: number): number => {
  const scene = loadErdFixture(name);
  if (width >= 600) return ERD_FIXTURE_EXPECTATIONS[name].entities;
  // §9.1 owner of a strip: the greater incident degree, the `to` end on a tie.
  const incident = new Map<string, number>();
  for (const relation of scene.relations)
    for (const end of [relation.from, relation.to]) incident.set(end.class, (incident.get(end.class) ?? 0) + 1);
  const owner = (relation: { readonly from: { readonly class: string }; readonly to: { readonly class: string } }): string => {
    if (relation.from.class === relation.to.class) return relation.from.class;
    return incident.get(relation.from.class)! > incident.get(relation.to.class)! ? relation.from.class : relation.to.class;
  };
  const owners = new Set(scene.relations.map(owner));
  const references = scene.relations.filter(relation => relation.from.class !== relation.to.class).length;
  const isolated = scene.classes.filter(entity => !owners.has(entity.name)).length;
  return scene.relations.length + references + isolated;
};

const reports = new Map<string, ErdAuditReport>();
for (const name of ERD_FIXTURE_NAMES)
  for (const width of ERD_AUDIT_WIDTHS)
    reports.set(`${name}@${width}`, auditErdScene(loadErdFixture(name), width));

describe('permanent ERD fixtures', () => {
  it('should keep the anonymised scene structure of the supplied models', () => {
    for (const name of ERD_FIXTURE_NAMES) {
      const scene = loadErdFixture(name);
      const expectation = ERD_FIXTURE_EXPECTATIONS[name];
      expect(scene.classes, name).toHaveLength(expectation.entities);
      expect(scene.classes.flatMap(entity => entity.fields), name).toHaveLength(expectation.fields);
      expect(scene.relations, name).toHaveLength(expectation.relations);
      expect(scene.relations.filter(relation => relation.roleLabel === expectation.repeatedLabel), name).toHaveLength(expectation.repeatedCount);
      // No field-level foreign key: the supplied hub model carries relations between tables only.
      expect(scene.classes.flatMap(entity => entity.fields).filter(field => field.fk !== null), name).toHaveLength(expectation.fieldForeignKeys);
      expect(erdDegrees(scene).get(expectation.hub), name).toBe(expectation.hubDegree);
    }
  });

  it('should carry no client vocabulary in the anonymised fixture', () => {
    // The deterministic rename is the anonymisation contract: entities are
    // `E01`..`E12` (or the permanent core names), fields are lower-case generic
    // words and the datatype is the placeholder, so no client term can be
    // reintroduced by editing the fixture.
    for (const entity of loadErdFixture('erd-hub-12').classes) {
      expect(entity.name).toMatch(/^E\d{2}$/);
      for (const field of entity.fields) {
        expect(field.name).toMatch(/^[a-z][a-z ]*$/);
        expect(field.type).toBe('unknown');
      }
    }
    for (const entity of loadErdFixture('erd-core-4').classes) {
      expect(['Party', 'Person', 'Organization', 'Address']).toContain(entity.name);
      for (const field of entity.fields) expect(field.name).toMatch(/^[a-z][a-z ]*$/);
    }
  });
});

describe('ERD paint audit (L1 exit gates)', () => {
  for (const name of ERD_FIXTURE_NAMES) {
    for (const width of ERD_AUDIT_WIDTHS) {
      const key = `${name}@${width}`;
      const report = reports.get(key)!;
      const frozen = baseline.baseline[key]!;

      describe(key, () => {
        it('should paint every card at its layout frame, through no percentage-sized SVG', () => {
          expect(report.cards).toHaveLength(expectedCards(name, width));
          for (const card of report.cards) {
            expect(card.percentageSized, card.occurrence).toBe(false);
            expect(card.painted.x, card.occurrence).toBeCloseTo(card.layout.x, 6);
            expect(card.painted.y, card.occurrence).toBeCloseTo(card.layout.y, 6);
            expect(card.painted.width, card.occurrence).toBeCloseTo(card.layout.width, 6);
            expect(card.painted.height, card.occurrence).toBeCloseTo(card.layout.height, 6);
          }
          expect(defectCounts(report).percentageSizedCards).toBeLessThanOrEqual(frozen.defects.percentageSizedCards!);
        });

        it('should keep every card frame inside the viewBox and clear of every other card', () => {
          expect(report.cardOverlaps.computed).toBe(0);
          expect(report.cardOverlaps.painted).toBe(0);
          expect(report.cardsOutsideViewBox).toBe(0);
        });

        it('should paint two cardinality markers per relationship above the cards', () => {
          expect(report.markers.total).toBe(2 * ERD_FIXTURE_EXPECTATIONS[name].relations);
          expect(Object.values(report.markers.perRelationship)).toHaveLength(ERD_FIXTURE_EXPECTATIONS[name].relations);
          for (const [occurrence, count] of Object.entries(report.markers.perRelationship)) expect(count, occurrence).toBe(2);
          expect(report.paintOrder.cardsBeforeConnectors, 'cards paint under the connectors that carry the markers').toBe(true);
          expect(report.markers.paintedUnderCard).toBe(0);
          expect(report.markers.overlappingCard).toBe(0);
          expect(report.markers.outsideViewBox).toBe(0);
        });

        it('should never break a word across lines', () => {
          expect(report.midWordBreaks).toEqual([]);
        });

        it('should resolve every token an isolated SVG needs', () => {
          expect(report.unresolvedTokens).toEqual([]);
        });

        it('should paint every relationship label as a pill', () => {
          expect(report.labels).toBe(ERD_FIXTURE_EXPECTATIONS[name].relations);
          expect(report.labelsPill).toBe(report.labels);
        });

        it('should read text size at the drawing scale without regressing below the L0 baseline', () => {
          const defects = defectCounts(report);
          // Measured, not enforced: the ERD text floor belongs to a later lot.
          expect(defects.bodyCss).toBeGreaterThanOrEqual(frozen.defects.bodyCss!);
          expect(defects.labelCss).toBeGreaterThanOrEqual(frozen.defects.labelCss!);
          expect(defects.titleCss).toBeGreaterThanOrEqual(frozen.defects.titleCss!);
          expect(report.displayScale).toBeGreaterThanOrEqual(frozen.displayScale - 1e-9);
          // A narrower painting is the improvement the L3 grid exists for, so the
          // frozen width is an upper bound, never a target.
          expect(report.viewBox.width).toBeLessThanOrEqual(frozen.viewBox.width + 1e-6);
        });

        it('should be byte-identical on a second run', () => {
          expect(auditErdScene(loadErdFixture(name), width)).toEqual(report);
        });
      });
    }
  }
});

describe('ERD word wrap', () => {
  it('should break at whitespace and punctuation only, never after a literal s', () => {
    for (const text of ['description text', 'reference number', 'external reference', 'parent identifier', 'Address settings'])
      for (const width of [60, 120, 170, 240]) {
        const lines = wrapErdText(text, width);
        expect(lines.join(''), `${text} @${width}`).toBe(text);
        expect(midWordBreaks(lines, text), `${text} @${width} → ${JSON.stringify(lines)}`).toEqual([]);
      }
  });

  it('should keep a word wider than its column whole instead of cutting it', () => {
    const lines = wrapErdText('organizationidentifier', 40);
    expect(lines).toEqual(['organizationidentifier']);
  });

  it('should offer the camel boundary as an invisible soft break only', () => {
    const lines = wrapErdText('longCamelCaseIdentifier', 150);
    expect(lines.join('')).toBe('longCamelCaseIdentifier');
    expect(midWordBreaks(lines, 'longCamelCaseIdentifier')).toEqual([]);
    expect(lines.length).toBeGreaterThan(1);
  });

  it('should keep the full text of a wrapped ERD card row available to the annex', () => {
    const data = convertEngramErdScene(loadErdFixture('erd-hub-12'));
    const card = measureErdCard(data.document, Object.values(data.document.entities).find(entity => erdText(entity.attributes, 'name') === 'E01')!.id, false, cardLineMeasurer());
    // The overflow row of the keys level is a count, not a field row.
    for (const row of card.rows.filter(row => !row.overflow)) {
      expect(row.name.join(''), row.field.id).toBe(row.field.name);
      expect(midWordBreaks(row.name, row.field.name), row.field.id).toEqual([]);
    }
  });
});

describe('ERD card and marker markup', () => {
  it('should paint a card as a plain group with explicit geometry and standalone fallbacks', () => {
    const data = convertEngramErdScene(loadErdFixture('erd-core-4'));
    const entity = Object.values(data.document.entities).find(candidate => erdText(candidate.attributes, 'name') === 'Party')!.id;
    const card = measureErdCard(data.document, entity);
    const svg = renderErdCardSvg(card);
    expect(svg.startsWith('<g data-erd-card=""')).toBe(true);
    expect(svg).not.toContain('<svg');
    expect(svg).not.toContain('width="100%"');
    expect(svg).toContain('data-erd-card-width="' + card.width + '"');
    // Every colour literal is a fallback of a token, never a bare hex paint.
    for (const match of svg.matchAll(/#[0-9a-fA-F]{3,8}\b/g))
      expect(svg).toMatch(new RegExp('var\\(--[a-z0-9-]+, ?' + match[0] + '\\)'));
    // The fallback carries its unit: a bare number is not a valid `<length>` in
    // a presentation attribute, so an inline host painted 16 px body text.
    expect(svg).toContain(`font-size="var(--st-component-diagramErd-fontSize, ${ERD_GEOMETRY.fontSize}px)"`);
    expect(svg).toContain(`font-size="var(--st-component-diagramErd-titleFontSize, ${ERD_GEOMETRY.titleFontSize}px)"`);
  });

  it('should name every unresolved token of a bare card surface', () => {
    const data = convertEngramErdScene(loadErdFixture('erd-core-4'));
    const entity = Object.values(data.document.entities).find(candidate => erdText(candidate.attributes, 'name') === 'Party')!.id;
    // A card carries its own fallbacks: outside any host stylesheet it still
    // declares no unresolved token.
    expect(unresolvedTokens(renderErdCardSvg(measureErdCard(data.document, entity)))).toEqual([]);
  });
});

describe('ERD audit primitives', () => {
  it('should count a break inside a word and ignore a break next to whitespace or punctuation', () => {
    expect(midWordBreaks(['des', 'cription text'], 'description text')).toEqual([3]);
    expect(midWordBreaks(['description', ' text'], 'description text')).toEqual([]);
    expect(midWordBreaks(['reference numbe', 'r'], 'reference number')).toEqual([15]);
    expect(midWordBreaks(['enum(a|b', '|c)'], 'enum(a|b|c)')).toEqual([]);
    expect(midWordBreaks(['longCamel', 'Case'], 'longCamelCase')).toEqual([]);
  });
});
