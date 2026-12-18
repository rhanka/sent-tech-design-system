import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertEngramErdScene, type EngramErdScene, type SemanticDocument } from '@sentropic/diagram-core';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { erdText } from '../../src/presentation/erd.js';
import { ERD_PLAN_GEOMETRY, planErdGeometry, type ErdRenderPlan } from '../../src/layout/erdPlan.js';
import { ERD_ROUTE_GEOMETRY, createAlternativeStates, erdMarkerEnvelope, pillClearsOwn, routeErd } from '../../src/layout/erdRoute.js';
import { loadErdFixture } from '../../test-support/erdFixtures.js';

/**
 * L4/L5 exit gates of DESIGN-r2 on the permanent fixtures (§11.2 wide cases,
 * §12 L4/L5): independent orthogonal routes on the 24 pitch, IE markers at
 * both ends, no segment over a card, no collinear overlap, pills centred on a
 * horizontal segment of their own route with zero leaders (plan level: the
 * pill box itself), hub inside its crossing budget, core at zero crossings,
 * and hub@992 on a 2D grid rather than one column.
 */
const measure = cardLineMeasurer();
const scenes = JSON.parse(readFileSync(new URL('../../../diagram-core/tests/fixtures/erd/ERD-SCENES.json', import.meta.url), 'utf8')).ontologies as EngramErdScene[];
const docs = Object.fromEntries((['erd-hub-12', 'erd-core-4'] as const).map(name => [name, convertEngramErdScene(loadErdFixture(name)).document])) as Record<string, SemanticDocument>;
const hub = docs['erd-hub-12']!, core = docs['erd-core-4']!;
const plan = (document: SemanticDocument, width: number): ErdRenderPlan => {
  const result = planErdGeometry(document, { targetWidth: width, measureLines: measure });
  if (result.status !== 'planned') throw new Error(JSON.stringify(result.refusals));
  return result.plan;
};
const EPS = 1e-6;
const segmentsOf = (points: readonly { x: number; y: number }[]) =>
  points.slice(1).map((p, i) => ({ a: points[i]!, b: p, horizontal: points[i]!.y === p.y }));

describe('ERD routing acceptance (L4, DESIGN-r2 §11.2 wide)', () => {
  it('hub@992: 2D grid, every relation routed independently, crossings inside budget', () => {
    const result = plan(hub, 992);
    expect(result.mode).toBe('grid');
    expect(result.skeleton.columns).toBeGreaterThan(1);
    expect(Math.max(...result.cards.map(card => card.column))).toBeGreaterThan(0);
    expect(result.css.width).toBeLessThanOrEqual(992);
    expect(result.audit.routing.relations).toBe(20);
    expect(result.audit.routing.routed).toBe(20);
    expect(result.audit.routing.crossings).toBeLessThanOrEqual(40);
    expect(result.audit.routing.pills).toBe(20);
  });

  it.each([992, 1440])('keeps Address–Party on facing slots within twice Manhattan distance at %i', width => {
    const result = plan(core, width);
    const address = Object.values(core.entities).find(e => erdText(e.attributes, 'name') === 'Address')!.id;
    const party = Object.values(core.entities).find(e => erdText(e.attributes, 'name') === 'Party')!.id;
    const route = result.routes.find(r => r.from.entity === party && r.to.entity === address)!;
    expect(route.from.side).toBe('north');
    expect(route.to.side).toBe('south');
    expect(route.routeClass).toBe('corridor');
    expect(route.bends).toBe(2);
    const distance = (a: typeof route.from.point, b: typeof route.to.point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const length = segmentsOf(route.points).reduce((sum, segment) => sum + distance(segment.a, segment.b), 0);
    expect(length).toBeLessThanOrEqual(2 * distance(route.from.point, route.to.point));
    const pill = route.pill!.box;
    expect(Math.abs(route.to.point.x - route.from.point.x)).toBeGreaterThanOrEqual(pill.width + 16);
    expect(pill.y).toBeGreaterThan(route.to.point.y);
    expect(pill.y + pill.height).toBeLessThan(route.from.point.y);
    expect(result.audit.routing.crossings).toBe(0);
  });

  it('core@992: four cards, three relations, six markers, zero crossings', () => {
    const result = plan(core, 992);
    expect(result.cards).toHaveLength(4);
    expect(result.audit.routing).toMatchObject({ relations: 3, routed: 3, crossings: 0, pills: 3 });
    const party = Object.values(core.entities).find(e => erdText(e.attributes, 'name') === 'Party')!.id;
    const partyCard = result.cards.find(card => card.entity === party)!;
    for (const childName of ['Person', 'Organization']) {
      const child = Object.values(core.entities).find(e => erdText(e.attributes, 'name') === childName)!.id;
      expect(partyCard.frame.y).toBeLessThan(result.cards.find(card => card.entity === child)!.frame.y);
    }
  });

  for (const [name, document] of [['erd-hub-12', hub], ['erd-core-4', core]] as const) {
    it(name + '@992: ports on the 24 pitch, orthogonal, no segment over a card, no collinear overlap', () => {
      const result = plan(document, 992);
      const byId = new Map<string, (typeof result.cards)[number]['frame']>(result.cards.map(card => [card.entity, card.frame]));
      const all: { relation: string; a: { x: number; y: number }; b: { x: number; y: number }; horizontal: boolean }[] = [];
      for (const route of result.routes) {
        const a = byId.get(route.from.entity)!, b = byId.get(route.to.entity)!;
        if (route.points.some(p => p.x < Math.min(a.x, b.x) || p.x > Math.max(a.x + a.width, b.x + b.width)
          || p.y < Math.min(a.y, b.y) || p.y > Math.max(a.y + a.height, b.y + b.height)))
          expect(route.routeClass).toBe('detour');
        // Straight outward stub of at least 24 at both ends (§6.4).
        const first = route.points[1]!, origin = route.points[0]!;
        const last = route.points[route.points.length - 1]!, beforeLast = route.points[route.points.length - 2]!;
        expect(Math.abs(first.x - origin.x) + Math.abs(first.y - origin.y)).toBeGreaterThanOrEqual(ERD_ROUTE_GEOMETRY.stub - EPS);
        expect(Math.abs(last.x - beforeLast.x) + Math.abs(last.y - beforeLast.y)).toBeGreaterThanOrEqual(ERD_ROUTE_GEOMETRY.stub - EPS);
        for (const segment of segmentsOf(route.points)) {
          all.push({ relation: route.relation, ...segment });
          expect(segment.horizontal ? segment.a.y === segment.b.y : segment.a.x === segment.b.x).toBe(true);
          for (const frame of byId.values()) {
            const through = segment.horizontal
              ? segment.a.y > frame.y + EPS && segment.a.y < frame.y + frame.height - EPS
                && Math.min(segment.a.x, segment.b.x) < frame.x + frame.width - EPS && Math.max(segment.a.x, segment.b.x) > frame.x + EPS
              : segment.a.x > frame.x + EPS && segment.a.x < frame.x + frame.width - EPS
                && Math.min(segment.a.y, segment.b.y) < frame.y + frame.height - EPS && Math.max(segment.a.y, segment.b.y) > frame.y + EPS;
            expect(through, route.relation).toBe(false);
          }
        }
        // Endpoints sit on their card perimeter at a 24-lattice slot (§6.3).
        for (const end of [route.from, route.to]) {
          const frame = byId.get(end.entity)!;
          expect((end.coordinate - ERD_ROUTE_GEOMETRY.slotInset) % ERD_ROUTE_GEOMETRY.slotPitch).toBe(0);
          expect(end.point.x).toBeGreaterThanOrEqual(frame.x - EPS);
          expect(end.point.x).toBeLessThanOrEqual(frame.x + frame.width + EPS);
          expect(end.point.y).toBeGreaterThanOrEqual(frame.y - EPS);
          expect(end.point.y).toBeLessThanOrEqual(frame.y + frame.height + EPS);
        }
      }
      for (let i = 0; i < all.length; i += 1)
        for (let j = i + 1; j < all.length; j += 1) {
          const a = all[i]!, b = all[j]!;
          if (a.relation === b.relation || a.horizontal !== b.horizontal) continue;
          if (a.horizontal && a.a.y !== b.a.y) continue;
          if (!a.horizontal && a.a.x !== b.a.x) continue;
          const lo = a.horizontal ? Math.min(a.a.x, a.b.x) : Math.min(a.a.y, a.b.y);
          const hi = a.horizontal ? Math.max(a.a.x, a.b.x) : Math.max(a.a.y, a.b.y);
          const slo = a.horizontal ? Math.min(b.a.x, b.b.x) : Math.min(b.a.y, b.b.y);
          const shi = a.horizontal ? Math.max(b.a.x, b.b.x) : Math.max(b.a.y, b.b.y);
          expect(lo < shi - EPS && hi > slo + EPS, a.relation + ' vs ' + b.relation).toBe(false);
        }
    });

    it(name + '@992: every pill centred on a horizontal segment of its own route, clear of cards, markers and other pills', () => {
      const result = plan(document, 992);
      const cards = result.cards.map(card => card.frame);
      const pills = result.routes.filter(route => route.pill !== undefined);
      for (const route of pills) {
        const box = route.pill!.box;
        const centreX = box.x + box.width / 2, centreY = box.y + box.height / 2;
        const hosted = segmentsOf(route.points).some(segment =>
          segment.horizontal && segment.a.y === centreY
          && centreX >= Math.min(segment.a.x, segment.b.x) + ERD_ROUTE_GEOMETRY.pillEndMargin - EPS
          && centreX <= Math.max(segment.a.x, segment.b.x) - ERD_ROUTE_GEOMETRY.pillEndMargin + EPS);
        expect(hosted, route.relation).toBe(true);
        for (const frame of cards)
          expect(box.x + box.width <= frame.x || frame.x + frame.width <= box.x || box.y + box.height <= frame.y || frame.y + frame.height <= box.y).toBe(true);
        for (const end of [route.from, route.to]) {
          const marker = erdMarkerEnvelope(end.point, end.side);
          const grown = { x: box.x - 4, y: box.y - 4, width: box.width + 8, height: box.height + 8 };
          expect(grown.x + grown.width <= marker.x || marker.x + marker.width <= grown.x || grown.y + grown.height <= marker.y || marker.y + marker.height <= grown.y).toBe(true);
        }
      }
      for (let i = 0; i < pills.length; i += 1)
        for (let j = i + 1; j < pills.length; j += 1) {
          const a = pills[i]!.pill!.box, b = pills[j]!.pill!.box;
          expect(a.x + a.width + 8 <= b.x || b.x + b.width + 8 <= a.x || a.y + a.height + 8 <= b.y || b.y + b.height + 8 <= a.y).toBe(true);
        }
    });
  }

  it('should keep parallel relations on distinct slots with no shared segment', () => {
    const document = convertEngramErdScene({
      id: 'parallel', container: 'schema',
      classes: ['Alpha', 'Beta'].map(name => ({ name, fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] })),
      relations: [0, 1].map(i => ({ name: 'link' + i, roleLabel: 'link ' + i, from: { class: 'Alpha', cardinality: '1' }, to: { class: 'Beta', cardinality: '0..n' } })),
    } as EngramErdScene).document;
    const result = plan(document, 992);
    expect(result.audit.routing.routed).toBe(2);
    const slots = new Set(result.slots.map(slot => slot.entity + '/' + slot.side + '/' + slot.coordinate));
    expect(slots.size).toBe(result.slots.length);
    const [a, b] = result.routes;
    const shared = segmentsOf(a!.points).some(sa => segmentsOf(b!.points).some(sb =>
      sa.horizontal === sb.horizontal
      && (sa.horizontal ? sa.a.y === sb.a.y && Math.min(sa.a.x, sa.b.x) < Math.max(sb.a.x, sb.b.x) && Math.max(sa.a.x, sa.b.x) > Math.min(sb.a.x, sb.b.x)
        : sa.a.x === sb.a.x && Math.min(sa.a.y, sa.b.y) < Math.max(sb.a.y, sb.b.y) && Math.max(sa.a.y, sa.b.y) > Math.min(sb.a.y, sb.b.y))));
    expect(shared).toBe(false);
    expect(a!.pill).toBeDefined();
    expect(b!.pill).toBeDefined();
    expect(a!.pill!.lines).not.toEqual(b!.pill!.lines);
    expect(a!.pill!.box).not.toEqual(b!.pill!.box);
  });

  it('should give a self-loop two distinct slots on one side', () => {
    const document = convertEngramErdScene({
      id: 'self', container: 'schema',
      classes: [{ name: 'Node', fields: [{ name: 'identifier', type: 'text', pk: true, fk: { class: 'Node', field: 'identifier' }, nullable: false }] }],
      relations: [{ name: 'parent', roleLabel: 'parent', from: { class: 'Node', cardinality: '0..n' }, to: { class: 'Node', cardinality: '0..1' } }],
    } as EngramErdScene).document;
    const result = plan(document, 992);
    expect(result.audit.routing.routed).toBe(1);
    const [route] = result.routes;
    expect(route!.from.entity).toBe(route!.to.entity);
    expect(route!.from.side).toBe(route!.to.side);
    expect(route!.from.coordinate).not.toBe(route!.to.coordinate);
    expect(route!.from.index).not.toBe(route!.to.index);
  });

  it('should keep one alternative state per source slot, not one per side', () => {
    // Two chains through one node are different routes when they left by
    // different ports: the plan commits that port and the painted route starts
    // on it, so the identity of a bounded alternative state carries the source
    // slot alongside the source side (§6.7). Conflating them drops an
    // arrangement the arrival dedup cannot recover.
    const states = createAlternativeStates(ERD_ROUTE_GEOMETRY.maxAlternativeStates);
    const pill = { x: 240, y: 96, width: 64, height: 20 };
    expect(states.slotOf(1, 0, 1, pill, true)).toBe(0);
    expect(states.slotOf(1, 0, 2, pill, true)).toBe(1);
    // A known identity returns its own slot instead of claiming a new one.
    expect(states.slotOf(1, 0, 1, pill, false)).toBe(0);
    expect(states.slotOf(1, 0, 2, pill, false)).toBe(1);
    // Unknown identities are not invented by a lookup.
    expect(states.slotOf(1, 2, 7, pill, false)).toBe(-1);
    // The pill position is part of the identity too, and a pill-less chain is
    // its own identity rather than the pill at (-1, -1).
    const roomy = createAlternativeStates(3);
    expect(roomy.slotOf(3, 0, 1, undefined, true)).toBe(0);
    expect(roomy.slotOf(3, 0, 1, pill, true)).toBe(1);
    expect(roomy.slotOf(3, 0, 1, { ...pill, x: pill.x + 24 }, true)).toBe(2);
    expect(roomy.count(3)).toBe(3);
  });

  it('keeps the best cost with the same port and pill when a full bucket is revisited', () => {
    const states = createAlternativeStates(2, 8);
    const pill = { x: 240, y: 96, width: 64, height: 20 };
    const first = states.slotOf(7, 0, 1, pill, true);
    const queued = states.at(7, first)!;
    queued.best = 100;
    const other = states.slotOf(7, 0, 2, pill, true);
    expect(states.slotOf(7, 0, 3, pill, true)).toBe(-1);
    const cheaper = states.slotOf(7, 0, 1, { ...pill }, true);
    states.at(7, cheaper)!.best = 75;
    expect(queued.best).toBe(75);
    expect(states.at(7, other)!.best).toBe(Infinity);
    expect(states.at(6, first)).toBeUndefined();
  });

  it('should cap the alternative states of one bucket and drop the overflow', () => {
    const limit = ERD_ROUTE_GEOMETRY.maxAlternativeStates;
    const states = createAlternativeStates(limit);
    const pill = { x: 240, y: 96, width: 64, height: 20 };
    for (let side = 0; side < limit; side += 1) expect(states.slotOf(2, side, 1, pill, true)).toBe(side);
    expect(states.count(2)).toBe(limit);
    // Full: a new identity is dropped, never grown.
    expect(states.slotOf(2, limit, 1, pill, true)).toBe(-1);
    expect(states.count(2)).toBe(limit);
    // Buckets are independent of one another.
    expect(states.count(3)).toBe(0);
    expect(states.slotOf(3, 0, 1, pill, true)).toBe(0);
  });

  it('should plan the dense 55-relation archi scene inside its budget and its time bound', () => {
    const archi = convertEngramErdScene(scenes.find(scene => scene.id === 'diagram:archi@1')!).document;
    const relations = Object.keys(archi.relations).length;
    expect(relations).toBeGreaterThanOrEqual(55);
    const started = performance.now();
    const result = plan(archi, 1440);
    const elapsed = performance.now() - started;
    expect(result.scale).toBeGreaterThanOrEqual(ERD_PLAN_GEOMETRY.minScale);
    expect(result.css.height).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.heightBudget);
    expect(result.audit.rowsOutsideFrame).toBe(0);
    expect(result.audit.routing.relations).toBe(relations);
    expect(result.audit.routing.routed).toBe(relations);
    expect(result.audit.routing.pills).toBe(relations);
    // Every candidate operation is charged, and the ceiling holds (§6.7 P1.4).
    expect(result.solver.candidateEvaluations).toBeGreaterThan(0);
    expect(result.solver.candidateEvaluations).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxCandidateEvaluations);
    // Dense acceptance schema under a hard time bound: the enumeration is
    // budgeted, not wall-clock cut, so this only catches a runaway.
    expect(elapsed).toBeLessThan(20_000);
  });

  it('should stop the enumeration at once when the routing budget is spent, and charge every operation', () => {
    const cards = new Map([
      ['a', { x: 0, y: 0, width: 240, height: 135 }],
      ['b', { x: 600, y: 0, width: 240, height: 135 }]
    ]);
    const requests = [0, 1, 2].map(index => ({ relation: 'r' + index, from: { entity: 'a' }, to: { entity: 'b' } }));
    const problem = (remaining: number) => ({
      cards, world: { width: 1000, height: 600 }, trackX: [300, 400, 500], trackY: [200, 300, 400], requests, budget: { remaining }
    });
    const generous = problem(1_000_000);
    expect(routeErd(generous).failed).toEqual([]);
    expect(generous.budget.remaining).toBeLessThan(1_000_000);
    // A budget of five evaluations cannot serve three relations: the router
    // stops the pass the moment the budget is spent and reports the rest as
    // failed instead of finishing on money it does not have.
    const tight = problem(5);
    const solution = routeErd(tight);
    expect(tight.budget.remaining).toBeLessThan(0);
    expect(solution.failed.length).toBeGreaterThan(0);
    expect(solution.routes.size + solution.failed.length).toBe(requests.length);
  });

  it('should report every relationship it did not route when the budget runs out, including a deferred one', () => {
    const cards = new Map([
      ['a', { x: 0, y: 0, width: 240, height: 135 }],
      ['b', { x: 600, y: 0, width: 240, height: 135 }]
    ]);
    // The self-loop is deferred to the second pass by the first pass; the two
    // cross-entity requests then spend what is left. Exhaustion used to report
    // only the requests it had not started, dropping the deferred one.
    const requests = [
      { relation: 'self', from: { entity: 'a' }, to: { entity: 'a' } },
      { relation: 'r1', from: { entity: 'a' }, to: { entity: 'b' } },
      { relation: 'r2', from: { entity: 'a' }, to: { entity: 'b' } }
    ];
    const all = requests.map(request => request.relation).sort();
    for (const remaining of [0, 1, 3, 5]) {
      const budget = { remaining };
      const solution = routeErd({ cards, world: { width: 1000, height: 600 }, trackX: [300, 400, 500], trackY: [200, 300, 400], requests, budget });
      // Completeness: every request is either committed or named as failed.
      expect([...solution.routes.keys(), ...solution.failed].sort(), 'remaining ' + remaining).toEqual(all);
      expect(solution.routes.size + solution.failed.length, 'remaining ' + remaining).toBe(requests.length);
    }
  });

  it('should charge one evaluation per lattice step, not one per macro move', () => {
    // Measured on this commit: 57_969_765 evaluations for archi@1 at 1440, i.e.
    // 55 relations over the whole lattice, two arrangements per bounded state
    // base (§6.7). Charging only the macro starts — the r2 counter — read 4.03M
    // for the same plan, so the floor below separates the two: it is a measured
    // lower bound, not a tuned threshold.
    const archi = convertEngramErdScene(scenes.find(scene => scene.id === 'diagram:archi@1')!).document;
    const result = plan(archi, 1440);
    expect(result.audit.routing.routed).toBe(result.audit.routing.relations);
    expect(result.solver.candidateEvaluations).toBeGreaterThan(15_000_000);
    expect(result.solver.candidateEvaluations).toBeLessThanOrEqual(ERD_PLAN_GEOMETRY.maxCandidateEvaluations);
  }, 120_000);

  it('should refuse a pill whose only placements overlap its own route or a marker', () => {
    // A C-shape whose two runs are 30 apart: a 56-tall pill centred on the upper
    // run cannot clear the lower one within the 4-unit clearance.
    const points = [{ x: 240, y: 100 }, { x: 460, y: 100 }, { x: 460, y: 130 }, { x: 240, y: 130 }];
    const ends = [{ point: points[0]!, side: 'east' as const }, { point: points[3]!, side: 'east' as const }];
    expect(pillClearsOwn({ x: 300, y: 72, width: 48, height: 56 }, points, ends)).toBe(false);
    // The same pill on a single run, and a pill that would sit on a marker, both
    // stay refused; only a clear placement is accepted.
    const straight = [{ x: 240, y: 100 }, { x: 660, y: 100 }];
    expect(pillClearsOwn({ x: 300, y: 72, width: 48, height: 56 }, straight, [{ point: straight[0]!, side: 'east' }])).toBe(true);
    expect(pillClearsOwn({ x: 244, y: 72, width: 48, height: 56 }, straight, [{ point: straight[0]!, side: 'east' }])).toBe(false);
    expect(pillClearsOwn(undefined, straight, [])).toBe(true);
  });

  it('should place every committed pill clear of its own route and of both markers', () => {
    for (const [name, document] of [['erd-hub-12', hub], ['erd-core-4', core]] as const)
      for (const width of [992, 380]) {
        const result = plan(document, width);
        for (const route of result.routes) {
          const pill = route.pill === undefined ? undefined : { x: route.pill.box.x, y: route.pill.box.y, width: route.pill.box.width, height: route.pill.box.height };
          expect(pillClearsOwn(pill, route.points, [route.from, route.to]), name + '@' + width + ' ' + route.relation).toBe(true);
        }
      }
  });

  it('should never commit a route that crosses or doubles back over itself', () => {
    const archi = convertEngramErdScene(scenes.find(scene => scene.id === 'diagram:archi@1')!).document;
    for (const document of [hub, core, archi]) {
      const result = plan(document, document === archi ? 1440 : 992);
      for (const route of result.routes) {
        const segments = segmentsOf(route.points);
        for (let i = 0; i < segments.length; i += 1)
          for (let j = i + 2; j < segments.length; j += 1) {
            const p = segments[i]!, q = segments[j]!;
            if (i === 0 && j === segments.length - 1
              && p.a.x === q.b.x && p.a.y === q.b.y) continue;
            let overlap: boolean;
            if (p.horizontal === q.horizontal) {
              if (p.horizontal ? p.a.y !== q.a.y : p.a.x !== q.a.x) overlap = false;
              else {
                const [p0, p1] = p.horizontal ? [Math.min(p.a.x, p.b.x), Math.max(p.a.x, p.b.x)] : [Math.min(p.a.y, p.b.y), Math.max(p.a.y, p.b.y)];
                const [q0, q1] = p.horizontal ? [Math.min(q.a.x, q.b.x), Math.max(q.a.x, q.b.x)] : [Math.min(q.a.y, q.b.y), Math.max(q.a.y, q.b.y)];
                overlap = Math.min(p1, q1) - Math.max(p0, q0) > EPS;
              }
            } else {
              const h = p.horizontal ? p : q, v = p.horizontal ? q : p;
              const x = v.a.x, y = h.a.y;
              overlap = x > Math.min(h.a.x, h.b.x) + EPS && x < Math.max(h.a.x, h.b.x) - EPS
                && y > Math.min(v.a.y, v.b.y) + EPS && y < Math.max(v.a.y, v.b.y) - EPS;
            }
            expect(overlap, route.relation + ' segments ' + i + '/' + j).toBe(false);
          }
      }
    }
  });
}, 180_000);
