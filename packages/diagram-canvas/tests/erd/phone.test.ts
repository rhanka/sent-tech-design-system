import { describe, expect, it } from 'vitest';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, validateView, type EngramErdScene, type SemanticDocument } from '@sentropic/diagram-core';
import { ERD_PHONE_GEOMETRY, planErdGeometry, type ErdRenderPlan } from '../../src/layout/erdPlan.js';
import { layoutMeasured } from '../../src/layout/measured.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import { erdText } from '../../src/presentation/erd.js';

/**
 * §9.4 phone strips keep the semantic endpoints of a relationship.
 *
 * A strip draws the panel's own card plus a reference card of the remote entity,
 * so each end of the relationship lands on a card of the entity its semantic
 * target belongs to. The alternative — both ends on the owner's card — would
 * paint `A → B` as a self-loop, mint a port of `B` owned by `A` (a
 * `port-owner-mismatch`), and leave every strip after the first starting below
 * its own card with no matching endpoint occurrence.
 *
 * The fixture is a real field-level document: `Alpha.owns` carries a foreign key
 * to `Beta.identifier`, so both ends of `owns` target field ports, not entities.
 */
const measure = cardLineMeasurer();
const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureText: () => ({ width: 1, height: 1 }), measureLines: measure, targetWidth: 380, rowPack: {} };

const PHONE_SCENE: EngramErdScene = {
  id: 'phone-ownership',
  container: 'schema',
  classes: [
    { name: 'Alpha', fields: [
      { name: 'identifier', type: 'text', pk: true, fk: null, nullable: false },
      { name: 'beta id', type: 'text', pk: false, fk: { class: 'Beta', field: 'identifier' }, nullable: false },
    ] },
    { name: 'Beta', fields: [
      { name: 'identifier', type: 'text', pk: true, fk: null, nullable: false },
    ] },
    { name: 'Gamma', fields: [
      { name: 'identifier', type: 'text', pk: true, fk: null, nullable: false },
      { name: 'parent', type: 'text', pk: false, fk: { class: 'Gamma', field: 'identifier' }, nullable: true },
    ] },
  ],
  relations: [
    { name: 'owns', roleLabel: '', from: { class: 'Alpha', cardinality: '1' }, to: { class: 'Beta', cardinality: '0..n' } },
    { name: 'reviews', roleLabel: '', from: { class: 'Beta', cardinality: '1' }, to: { class: 'Alpha', cardinality: '0..n' } },
    { name: 'refers to', roleLabel: '', from: { class: 'Gamma', cardinality: '1' }, to: { class: 'Gamma', cardinality: '0..n' } },
  ],
};

const document = (): SemanticDocument => convertEngramErdScene(PHONE_SCENE).document;
const entityNamed = (data: SemanticDocument, name: string): string =>
  Object.values(data.entities).find(entity => erdText(entity.attributes, 'name') === name)!.id;
/** The entity a relationship end belongs to: its port's owner, else the entity itself. */
const ownerOf = (data: SemanticDocument, target: string): string => data.ports[target]?.owner ?? target;

const planOf = (data: SemanticDocument, width = 380): ErdRenderPlan => {
  const result = planErdGeometry(data, { targetWidth: width, measureLines: measure });
  if (result.status !== 'planned') throw new Error(JSON.stringify(result.refusals));
  return result.plan;
};

describe('ERD phone strips keep endpoint identity (§9.4)', () => {
  it('should route every end onto a card of the entity its semantic target belongs to', () => {
    const data = document(), plan = planOf(data);
    expect(plan.mode).toBe('phone');
    for (const route of plan.routes) {
      const relation = data.relations[route.relation]!;
      for (const role of ['from', 'to'] as const) {
        const end = relation.endpoints.find(candidate => candidate.role === role)!;
        const owner = ownerOf(data, end.target);
        // The drawn occurrence is the card the route landed on: before the fix
        // both ends named the panel's owner, which turned `Alpha → Beta` into a
        // self-loop drawn on Alpha.
        expect(route[role].entity, route.relation + '/' + role).toBe(owner);
        expect(route[role].card, route.relation + '/' + role).toBeTypeOf('number');
        expect(plan.cards[route[role].card!]!.entity, route.relation + '/' + role).toBe(owner);
      }
    }
  });

  it('should keep the two ends of a cross-entity relationship on two distinct cards', () => {
    const data = document(), plan = planOf(data);
    const alpha = entityNamed(data, 'Alpha'), beta = entityNamed(data, 'Beta'), gamma = entityNamed(data, 'Gamma');
    const owns = plan.routes.find(route => route.from.entity === alpha || route.to.entity === beta)!;
    const cards = [plan.cards[owns.from.card!]!.entity, plan.cards[owns.to.card!]!.entity].sort();
    expect(cards).toEqual([alpha, beta].sort());
    // A reference card is a second occurrence of the remote entity, not a copy
    // of the owner's card, and the owner never sees the remote end on its own card.
    const references = plan.cards.filter(card => card.reference !== undefined);
    expect(references.length).toBeGreaterThan(0);
    for (const reference of references) expect(reference.reference).toBe(reference.entity);
    expect(references.filter(card => card.entity === gamma)).toHaveLength(0);
  });

  it('should start and end every strip on the edge of its own card', () => {
    const data = document(), plan = planOf(data);
    for (const route of plan.routes) {
      for (const role of ['from', 'to'] as const) {
        const end = route[role], card = plan.cards[end.card!]!, frame = card.frame;
        const label = route.relation + '/' + role + ' ' + card.entity;
        if (end.side === 'south') expect(end.point.y, label).toBeCloseTo(frame.y + frame.height, 6);
        else if (end.side === 'north') expect(end.point.y, label).toBeCloseTo(frame.y, 6);
        else expect(end.point.x, label).toBeCloseTo(end.side === 'west' ? frame.x : frame.x + frame.width, 6);
        expect(end.point.x, label).toBeGreaterThanOrEqual(frame.x - 1e-6);
        expect(end.point.x, label).toBeLessThanOrEqual(frame.x + frame.width + 1e-6);
        expect(end.point.y, label).toBeGreaterThanOrEqual(frame.y - 1e-6);
        expect(end.point.y, label).toBeLessThanOrEqual(frame.y + frame.height + 1e-6);
      }
    }
  });

  it('should keep a self relationship on a single card with both ends on it', () => {
    const data = document(), plan = planOf(data);
    const gamma = entityNamed(data, 'Gamma');
    const self = plan.routes.find(route => data.relations[route.relation]!.endpoints.every(end => ownerOf(data, end.target) === gamma))!;
    expect(self).toBeDefined();
    expect(plan.cards[self.from.card!]!.entity).toBe(gamma);
    expect(plan.cards[self.to.card!]!.entity).toBe(gamma);
    expect(plan.cards[self.from.card!]!.reference).toBeUndefined();
  });

  it('should lay out a view validateView accepts, with no port owned by the wrong entity', () => {
    const data = document();
    const result = layoutMeasured(data, options);
    expect(result.status, JSON.stringify(result)).toBe('laid-out');
    if (result.status !== 'laid-out') return;
    expect(validateView(result.view, data, options)).toEqual([]);
    for (const port of Object.values(result.view.portOccurrences)) {
      const owner = result.view.entityOccurrences[port.ownerOccurrence]!;
      expect(data.ports[port.port]!.owner, port.id).toBe(owner.entity);
    }
    const beta = entityNamed(data, 'Beta');
    const occurrences = Object.values(result.view.entityOccurrences).filter(occurrence => occurrence.entity === beta);
    // The remote entity of a strip is a second, really drawn card of its own.
    expect(occurrences.length).toBeGreaterThan(1);
    for (const occurrence of occurrences) expect(occurrence.geometry.width).toBeGreaterThan(0);
    for (const relation of Object.values(result.view.relationOccurrences)) {
      const relationDocument = data.relations[relation.relation]!;
      for (const end of relation.endpoints) {
        const semantic = relationDocument.endpoints.find(candidate => candidate.role === end.role)!;
        const drawn = result.view.portOccurrences[end.occurrence] ?? result.view.entityOccurrences[end.occurrence]!;
        const drawnEntity = 'entity' in drawn ? drawn.entity : result.view.entityOccurrences[drawn.ownerOccurrence]!.entity;
        expect(drawnEntity, relation.id + '/' + end.role).toBe(ownerOf(data, semantic.target));
      }
    }
  });

  it('should keep the phone stack deterministic and inside the width budget', () => {
    const data = document();
    expect(JSON.stringify(planOf(data))).toBe(JSON.stringify(planOf(data)));
    const plan = planOf(data);
    expect(plan.audit.phone).toBe(true);
    expect(plan.css.width).toBeLessThanOrEqual(380);
    expect(plan.cards.length).toBe(Object.keys(data.entities).length
      + Object.values(data.relations).filter(relation => {
        const [first, second] = relation.endpoints;
        return ownerOf(data, first!.target) !== ownerOf(data, second!.target);
      }).length);
    // §9.3: the reference card sits exactly one strip gap under its focus card.
    for (const route of plan.routes) {
      const from = plan.cards[route.from.card!]!, to = plan.cards[route.to.card!]!;
      if (to.reference === undefined) continue;
      const gap = to.frame.y - (from.frame.y + from.frame.height);
      const pill = route.pill;
      expect(gap).toBeCloseTo(pill === undefined ? ERD_PHONE_GEOMETRY.plainGap : ERD_PHONE_GEOMETRY.labelledGap + pill.box.height, 6);
    }
  });
});
