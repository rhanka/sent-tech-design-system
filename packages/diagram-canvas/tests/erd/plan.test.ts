import { describe, expect, it } from 'vitest';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, type EngramErdScene, type SemanticDocument } from '@sentropic/diagram-core';
import { layoutErd } from '../../src/layout/erd.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { erdText } from '../../src/presentation/erd.js';
import { ERD_PLAN_GEOMETRY, erdBands, erdRanking, erdRankingParent, erdSlotCapacity, planErdGeometry, type ErdRenderPlan } from '../../src/layout/erdPlan.js';
import { ERD_FIXTURE_NAMES, loadErdFixture } from '../../test-support/erdFixtures.js';

/**
 * ERD render plan, the L3 exit gates of DESIGN-r2 §§3, 5, 6.1-6.3, 6.7: the
 * 16-pair orientation matrix, deterministic ranks and hub bands, bounded
 * skeleton enumeration, the width budget at the target unzoom, zero overlap,
 * and a byte-identical plan across two runs. Routing is not claimed here.
 */
const measure = cardLineMeasurer();
const docs = Object.fromEntries(ERD_FIXTURE_NAMES.map(name => [name, convertEngramErdScene(loadErdFixture(name)).document])) as Record<string, SemanticDocument>;
const hub = docs['erd-hub-12']!, core = docs['erd-core-4']!;
const plan = (document: SemanticDocument, width: number): ErdRenderPlan => {
  const result = planErdGeometry(document, { targetWidth: width, measureLines: measure });
  if (result.status !== 'planned') throw new Error(JSON.stringify(result.refusals));
  return result.plan;
};
const idOf = (document: SemanticDocument, name: string): string =>
  Object.values(document.entities).find(entity => erdText(entity.attributes, 'name') === name)!.id;

// Ten ranks force ten bands regardless of the column count.
const chain = (fieldCount: number) => convertEngramErdScene({
  id: 'chain', container: 'schema',
  classes: Array.from({ length: 10 }, (_, i) => ({
    name: 'E' + i, fields: Array.from({ length: fieldCount }, (_, j) => ({
      name: 'f' + j, type: 'text', pk: j === 0, fk: null, nullable: false,
    })),
  })),
  relations: Array.from({ length: 9 }, (_, i) => ({
    name: 'rel' + i, roleLabel: 'owns',
    from: { class: 'E' + i, cardinality: '1' }, to: { class: 'E' + (i + 1), cardinality: '0..n' },
  })),
} as EngramErdScene).document;

const CARDINALITIES = ['1', '0..1', '1..n', '0..n'] as const;
type Cardinality = (typeof CARDINALITIES)[number];
// §5.1, row = `from` cardinality, column = `to` cardinality, with the conductor
// decision (decide-and-trace) overriding two cells: in a specialization or
// generalization the supertype sits ABOVE its subtypes, and the supertype end
// is the optional-one end, so between required-one and optional-one the
// OPTIONAL-one endpoint is the ranking parent (`1`->`0..1` is `to`, and
// `0..1`->`1` is `from`). DESIGN-r2 11.2 core acceptance agrees.
const MATRIX: Record<Cardinality, Record<Cardinality, 'to' | 'from' | 'lower'>> = {
  '1': { '1': 'to', '0..1': 'to', '1..n': 'from', '0..n': 'from' },
  '0..1': { '1': 'from', '0..1': 'to', '1..n': 'from', '0..n': 'from' },
  '1..n': { '1': 'to', '0..1': 'to', '1..n': 'lower', '0..n': 'lower' },
  '0..n': { '1': 'to', '0..1': 'to', '1..n': 'lower', '0..n': 'lower' },
};
const pair = (from: Cardinality, to: Cardinality): SemanticDocument => convertEngramErdScene({
  id: 'pair', container: 'schema',
  classes: ['Alpha', 'Beta'].map(name => ({ name, fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] })),
  relations: [{ name: 'link', roleLabel: '', from: { class: 'Alpha', cardinality: from }, to: { class: 'Beta', cardinality: to } }],
} as EngramErdScene).document;

describe('ERD ranking orientation (L3, §5.1)', () => {
  for (const from of CARDINALITIES)
    for (const to of CARDINALITIES)
      it('should orient ' + from + ' -> ' + to + ' as ' + MATRIX[from][to], () => {
        const document = pair(from, to);
        const relation = Object.values(document.relations)[0]!;
        expect(erdRankingParent(document, relation)).toBe(MATRIX[from][to]);
        const ranking = erdRanking(document), alpha = idOf(document, 'Alpha'), beta = idOf(document, 'Beta');
        const expected = MATRIX[from][to] === 'from' ? alpha : MATRIX[from][to] === 'to' ? beta : [alpha, beta].sort()[0]!;
        expect(ranking.rankOf[expected]).toBe(0);
        expect(ranking.rankOf[expected === alpha ? beta : alpha]).toBe(1);
      });
});

describe('ERD deterministic ranks and hub bands (L3, §§5.2, 5.3)', () => {
  it('should rank the hub by canonical order with the degree-11 hub alone in its band', () => {
    const ranking = erdRanking(hub);
    expect(ranking.order).toHaveLength(12);
    expect(ranking.hubs).toHaveLength(1);
    expect(ranking.degree[ranking.hubs[0]!]).toBe(11);
    for (const columns of ERD_PLAN_GEOMETRY.bandSizes) {
      const bands = erdBands(ranking, columns);
      expect(bands.flatMap(band => band.entities).sort()).toEqual([...ranking.order].sort());
      expect(bands.every(band => band.entities.length <= columns)).toBe(true);
      expect(bands.find(band => band.entities.includes(ranking.hubs[0]!))!.entities).toHaveLength(1);
    }
  });

  it('should keep the ranking graph acyclic and the semantics untouched on a cycle', () => {
    const cyclic = convertEngramErdScene({
      id: 'cycle', container: 'schema',
      classes: ['A', 'B', 'C'].map(name => ({ name, fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] })),
      relations: ([['A', 'B'], ['B', 'C'], ['C', 'A']] as const).map(([from, to]) => ({ name: from + to, roleLabel: '', from: { class: from, cardinality: '1' }, to: { class: to, cardinality: '0..n' } })),
    } as EngramErdScene).document;
    const before = JSON.stringify(cyclic);
    const ranking = erdRanking(cyclic);
    expect(ranking.edges).toHaveLength(3);
    expect(ranking.edges.filter(edge => edge.reversed)).toHaveLength(1);
    for (const edge of ranking.edges) expect(ranking.rankOf[edge.from]!).toBeLessThan(ranking.rankOf[edge.to]!);
    expect(JSON.stringify(cyclic)).toBe(before);
  });

  it('should leave self-relationships out of the ranking', () => {
    const selfLoop = convertEngramErdScene({
      id: 'self', container: 'schema',
      classes: [{ name: 'Node', fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] }],
      relations: [{ name: 'parent', roleLabel: '', from: { class: 'Node', cardinality: '0..n' }, to: { class: 'Node', cardinality: '0..1' } }],
    } as EngramErdScene).document;
    const ranking = erdRanking(selfLoop);
    expect(ranking.edges).toHaveLength(0);
    expect(Object.values(ranking.degree)).toEqual([2]);
  });
});

describe('ERD render plan (L3, §§3, 6.1-6.3, 6.7)', () => {
  for (const name of ERD_FIXTURE_NAMES)
    for (const width of [1024, 992]) {
      const document = docs[name]!;
      it(name + '@' + width + ': grid mode, content-fit cards, zero overlap, width within the target', () => {
        const result = plan(document, width);
        expect(result.mode).toBe('grid');
        expect(result.cards).toHaveLength(Object.keys(document.entities).length);
        expect(result.audit.aspectErrors).toBe(0);
        expect(result.audit.overlaps).toBe(0);
        expect(result.audit.outsideWorld).toBe(0);
        expect(result.audit.rowsOutsideFrame).toBe(0);
        expect(result.css.width).toBeLessThanOrEqual(width);
        expect(result.css.width).toBeLessThanOrEqual(width - 2 * ERD_PLAN_GEOMETRY.hostPadding + 1e-6);
        expect(result.css.height).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.heightBudget);
        expect(result.scale).toBeGreaterThanOrEqual(ERD_PLAN_GEOMETRY.minScale);
        expect(result.scale).toBeLessThanOrEqual(1);
        expect(result.audit.floors).toEqual({ body: true, title: true, pill: true });
      });
    }

  it.each(['content', 'band', 'uniform'] as const)('sizes %s frames and aligns band tops', erdCardSizing => {
    const result = planErdGeometry(hub, { targetWidth: 1440, measureLines: measure, erdCardSizing });
    if (result.status !== 'planned') throw new Error(JSON.stringify(result.refusals));
    const { cards, skeleton, audit } = result.plan;
    expect(audit.aspectErrors).toBe(0);
    expect(audit.routing.crossings).toBeLessThanOrEqual(40);
    if (erdCardSizing === 'uniform') expect(skeleton.cardWidth).toBe(512);
    for (const card of cards) {
      const band = cards.filter(other => other.band === card.band);
      expect(band.every(other => other.frame.y === card.frame.y)).toBe(true);
      expect(card.frame.width).toBe(skeleton.cardWidth);
      const natural = (c: typeof card) => Math.max(40 + (c.visibleFields + Number(c.hiddenFields > 0)) * 24,
        (1 + Math.ceil(result.plan.ranking.degree[c.entity]! / 2)) * 24);
      expect(card.frame.height).toBe(erdCardSizing === 'uniform' ? card.frame.width * 9 / 16
        : erdCardSizing === 'band' ? Math.max(...band.map(natural)) : natural(card));
    }
  });

  it('retries a tall grid at the camera floor within the original work budget', () => {
    const result = plan(chain(17), 1440);
    expect(result.mode).toBe('grid-relaxed');
    expect(result.solver.relaxedFloor).toBe(true);
    expect(result.scale).toBeGreaterThanOrEqual(0.3);
    expect(result.scale).toBeLessThan(ERD_PLAN_GEOMETRY.minScale);
    expect(result.audit.floors.pill).toBe(false);
    expect(result.audit.withinHeightBudget).toBe(true);
    expect(result.routes).toHaveLength(9);
    expect(result.solver.skeletonsEvaluated).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxSkeletons);
    expect(result.solver.candidateEvaluations).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxCandidateEvaluations);
  });

  it('warns when the readable grid needs shorter previews after channel compaction', () => {
    const document = chain(14);
    const result = layoutErd(document, {
      registry: m3ProfileRegistry, bindings: shippedExecutorBindings, targetWidth: 1440,
      measureText: () => ({ width: 1, height: 1 }), measureLines: measure,
    });
    if (result.status !== 'laid-out') throw new Error(JSON.stringify(result.refusals));
    expect(result.fit.erdLimited).toBe(true);
    expect(result.fit.erdScale).toBeGreaterThanOrEqual(ERD_PLAN_GEOMETRY.minScale);
    expect(result.warnings).toMatchObject([{ code: 'card-overflow', refs: expect.arrayContaining(Object.keys(document.entities)) }]);
  });

  it('reserves enough side slots for a sparse hub with eleven incident ends', () => {
    const source = loadErdFixture('erd-hub-12');
    const sparse = convertEngramErdScene({ ...source, classes: source.classes.map(entity =>
      entity.name === 'E01' ? { ...entity, fields: entity.fields.slice(0, 1) } : entity) }).document;
    const result = plan(sparse, 1440);
    const hubCard = result.cards.find(card => card.entity === result.ranking.hubs[0])!;
    expect(hubCard.frame.height).toBe(48 + 5 * 24);
    expect(erdSlotCapacity(hubCard.frame.height)).toBe(6);
    expect(result.slots.filter(slot => slot.entity === hubCard.entity)).toHaveLength(11);
  });

  it('compacts each empty channel to two stubs and centres one used track with its pill', () => {
    const result = plan(hub, 1440);
    expect(result.audit.routing.crossings).toBeLessThanOrEqual(40);
    const { detour, bendDetours, excursionOnly } = result.audit.routing;
    expect(bendDetours).toBe(result.routes.filter(route => route.bends > 2).length);
    expect(excursionOnly).toBeGreaterThan(0);
    expect(detour).toBe(bendDetours + excursionOnly);
    expect(result.channels.block[1]).toBe(24 + 24 + 24);
    for (const [i, gap] of result.channels.block.entries()) {
      const start = Math.max(...result.cards.filter(c => c.band === i).map(c => c.frame.y + c.frame.height));
      const end = result.cards.find(c => c.band === i + 1)!.frame.y;
      expect(end - start).toBe(gap);
      const tracks = result.routes.flatMap(route => route.points.filter((p, j) =>
        p.y > start && p.y < end && p.y === route.points[j + 1]?.y));
      if (!tracks.length) expect(gap).toBe(48);
      for (const p of tracks) expect(Math.min(p.y - start, end - p.y)).toBeGreaterThanOrEqual(24);
    }
  });

  it('should place the core parents in strictly lower ranks and every channel inside its cap', () => {
    const result = plan(core, 992);
    const ranks = result.ranking.rankOf;
    for (const edge of result.ranking.edges) expect(ranks[edge.from]!).toBeLessThan(ranks[edge.to]!);
    // Conductor decision / DESIGN 11.2: Party is the supertype and sits ABOVE
    // Person and Organization in rank and on the page.
    const party = idOf(core, 'Party');
    for (const child of ['Person', 'Organization']) {
      expect(ranks[party]!).toBeLessThan(ranks[idOf(core, child)]!);
      expect(result.cards.find(card => card.entity === party)!.frame.y)
        .toBeLessThan(result.cards.find(card => card.entity === idOf(core, child))!.frame.y);
    }
    for (const size of [...result.channels.inline, ...result.channels.block]) {
      expect(size).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.channelCap);
      expect(size).toBeGreaterThanOrEqual(48);
    }
  });

  it('should enumerate a bounded number of skeletons and stay inside the work budget', () => {
    for (const document of [hub, core]) {
      const { solver } = plan(document, 992);
      expect(solver.skeletonsEvaluated).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxSkeletons);
      expect(solver.candidateEvaluations).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxCandidateEvaluations);
      expect(solver.channelCommits).toBeLessThanOrEqual(58 * Math.max(1, solver.channelCount));
      expect(solver.channelPotential).toBeGreaterThanOrEqual(0);
    }
  });

  it('should give every endpoint of every relationship its own slot on a lattice of 24', () => {
    const { slots } = plan(hub, 992);
    expect(slots).toHaveLength(2 * Object.keys(hub.relations).length);
    expect(new Set(slots.map(slot => slot.entity + '/' + slot.side + '/' + slot.coordinate)).size).toBe(slots.length);
    for (const slot of slots) {
      expect((slot.coordinate - ERD_PLAN_GEOMETRY.slotInset) % ERD_PLAN_GEOMETRY.slotPitch).toBe(0);
      expect(slot.index).toBeLessThan(slot.capacity);
    }
    expect(erdSlotCapacity(144)).toBe(5);
    expect(erdSlotCapacity(47)).toBe(0);
  });

  it('should reserve a pill of its own for every labelled relationship', () => {
    const { reservations } = plan(hub, 992);
    expect(reservations.length).toBeGreaterThan(0);
    for (const reservation of reservations) {
      expect(reservation.pill.width).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.pill.maxWidth);
      expect(reservation.pill.height).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.pill.maxHeight);
    }
  });

  it('should produce a byte-identical plan across two runs, and across input permutations', () => {
    for (const document of [hub, core]) {
      expect(JSON.stringify(plan(document, 992))).toBe(JSON.stringify(plan(document, 992)));
      const permuted: SemanticDocument = {
        ...document,
        entities: Object.fromEntries(Object.entries(document.entities).reverse()),
        relations: Object.fromEntries(Object.entries(document.relations).reverse()),
        ports: Object.fromEntries(Object.entries(document.ports).reverse()),
      };
      expect(JSON.stringify(plan(permuted, 992))).toBe(JSON.stringify(plan(document, 992)));
    }
  });

  it('should refuse rather than publish a partial grid when no skeleton fits', () => {
    const result = planErdGeometry(hub, { targetWidth: 700, measureLines: measure });
    if (result.status === 'infeasible') {
      expect(result.refusals[0]!.code).toBe('erd-layout-infeasible');
    } else {
      expect(result.plan.audit.overlaps).toBe(0);
      expect(result.plan.css.width).toBeLessThanOrEqual(700);
    }
  });
});
