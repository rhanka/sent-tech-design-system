import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { convertEngramErdScene, m3ProfileRegistry, shippedExecutorBindings, validateView, type EngramErdScene, type SemanticDocument } from '@sentropic/diagram-core';
import { ERD_PHONE_GEOMETRY, planErdGeometry, type ErdRenderPlan } from '../../src/layout/erdPlan.js';
import { isNarrowLayoutWidth } from '../../src/layout/types.js';
import { layoutMeasured } from '../../src/layout/measured.js';
import { portAnchorPoint } from '../../src/scene.js';
import { cardLineMeasurer } from '../../src/presentation/index.js';
import * as erd from '../../src/presentation/erd.js';
import { renderSceneSvg } from '../../src/presentation/renderSceneSvg.js';
import { auditErdScene } from '../../test-support/erdAudit.js';
import { loadErdFixture } from '../../test-support/erdFixtures.js';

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

/**
 * Three relationships of one panel: `Hub` owns every strip of its stack.
 *
 * The phone construction cannot lean on a panel owning a single relationship:
 * with three strips, the second and third start below the first strip's
 * reference card, so their focus end has to land on a card of `Hub` that really
 * sits there. A facade that keeps one focus card per panel paints strips 2 and
 * 3 from a point that is not on any `Hub` edge — the defect the r3 review
 * measured — and the panel's own card is never repainted for them.
 */
const HUB_SCENE: EngramErdScene = {
  id: 'phone-hub-three',
  container: 'schema',
  classes: [
    { name: 'Hub', fields: [
      { name: 'identifier', type: 'text', pk: true, fk: null, nullable: false },
      { name: 'leaf one id', type: 'text', pk: false, fk: { class: 'Leaf one', field: 'identifier' }, nullable: false },
      { name: 'leaf two id', type: 'text', pk: false, fk: { class: 'Leaf two', field: 'identifier' }, nullable: false },
      { name: 'leaf three id', type: 'text', pk: false, fk: { class: 'Leaf three', field: 'identifier' }, nullable: false },
    ] },
    { name: 'Leaf one', fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] },
    { name: 'Leaf two', fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] },
    { name: 'Leaf three', fields: [{ name: 'identifier', type: 'text', pk: true, fk: null, nullable: false }] },
  ],
  relations: [
    { name: 'first', roleLabel: '', from: { class: 'Hub', cardinality: '1' }, to: { class: 'Leaf one', cardinality: '0..n' } },
    { name: 'second', roleLabel: '', from: { class: 'Hub', cardinality: '1' }, to: { class: 'Leaf two', cardinality: '0..n' } },
    { name: 'third', roleLabel: '', from: { class: 'Hub', cardinality: '1' }, to: { class: 'Leaf three', cardinality: '0..n' } },
  ],
};

const hubDocument = (): SemanticDocument => convertEngramErdScene(HUB_SCENE).document;
const entityNamed = (data: SemanticDocument, name: string): string =>
  Object.values(data.entities).find(entity => erd.erdText(entity.attributes, 'name') === name)!.id;
/** The entity a relationship end belongs to: its port's owner, else the entity itself. */
const ownerOf = (data: SemanticDocument, target: string): string => data.ports[target]?.owner ?? target;

const planOf = (data: SemanticDocument, width = 380): ErdRenderPlan => {
  const result = planErdGeometry(data, { targetWidth: width, measureLines: measure });
  if (result.status !== 'planned') throw new Error(JSON.stringify(result.refusals));
  return result.plan;
};

/**
 * §9.1 owner of one strip, restated from the contract rather than imported: a
 * self-relationship belongs to its entity, otherwise the end whose entity has
 * the greater incident degree, the `to` end on a tie.
 */
const stripOwner = (data: SemanticDocument, relationId: string): string => {
  const relation = data.relations[relationId]!;
  const first = relation.endpoints.find(end => end.role === 'from') ?? relation.endpoints[0]!;
  const second = relation.endpoints.find(end => end !== first) ?? first;
  const ownerA = ownerOf(data, first.target), ownerB = ownerOf(data, second.target);
  if (ownerA === ownerB) return ownerA;
  const degree = (owner: string): number => Object.values(data.relations)
    .reduce((sum, candidate) => sum + candidate.endpoints.filter(end => ownerOf(data, end.target) === owner).length, 0);
  return degree(ownerA) > degree(ownerB) ? ownerA : ownerB;
};

/**
 * Cards a phone plan paints, derived from the document alone: one focus card
 * per strip — a panel that owns three relationships repeats its own card three
 * times — one reference card per cross-entity strip, and one card for every
 * entity that owns no strip at all.
 */
const phoneCards = (data: SemanticDocument): number => {
  const strips = Object.keys(data.relations);
  const owners = new Set(strips.map(id => stripOwner(data, id)));
  const cross = strips.filter(id => {
    const [first, second] = data.relations[id]!.endpoints;
    return ownerOf(data, first!.target) !== ownerOf(data, second!.target);
  }).length;
  const isolated = Object.keys(data.entities).filter(entity => !owners.has(entity)).length;
  return strips.length + cross + isolated;
};

/** Frames ordered top to bottom, left to right, as an exact comparable list. */
const byFrame = (a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }): number => a.y - b.y || a.x - b.x;

/** Does the axis-aligned segment `a`-`b` pass through the interior of `rect`? */
const crossesInterior = (a: { x: number; y: number }, b: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }): boolean => {
  const eps = 1e-6;
  if (Math.abs(a.y - b.y) < eps) {
    const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
    return a.y > rect.y + eps && a.y < rect.y + rect.height - eps && lo < rect.x + rect.width - eps && hi > rect.x + eps;
  }
  const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
  return a.x > rect.x + eps && a.x < rect.x + rect.width - eps && lo < rect.y + rect.height - eps && hi > rect.y + eps;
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
    for (const data of [document(), hubDocument()]) {
      const plan = planOf(data);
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
    }
  });

  it('should give every strip of a multi-relationship panel its own focus card', () => {
    const data = hubDocument(), plan = planOf(data);
    const hub = entityNamed(data, 'Hub');
    const strips = plan.routes.filter(route => route.from.entity === hub || route.to.entity === hub);
    expect(strips).toHaveLength(3);
    // The strip that owns the panel keeps its focus end on a card of the panel's
    // own entity, and the three strips never share one: a panel card that is
    // reused below its own reference cards cannot hold the second and third
    // focus ends, which is how strips 2 and 3 lost their endpoint before.
    const focusCards = strips.map(route => route.from.entity === hub ? route.from.card! : route.to.card!);
    expect(new Set(focusCards).size).toBe(3);
    for (const [index, card] of focusCards.entries()) {
      const planned = plan.cards[card]!;
      expect(planned.entity, 'focus ' + index).toBe(hub);
      // Exactly one card of the panel is the entity's primary occurrence (the
      // one that can carry the fold group); the other strips repeat it.
      expect(planned.reference === undefined).toBe(index === 0);
    }
    for (const route of strips) {
      const end = route.from.entity === hub ? route.from : route.to;
      const frame = plan.cards[end.card!]!.frame;
      expect(end.side, route.relation).toBe('south');
      expect(end.point.y, route.relation).toBeCloseTo(frame.y + frame.height, 6);
    }
  });

  it('should paint every strip outside every card but its own two ends', () => {
    for (const data of [document(), hubDocument()]) {
      const result = layoutMeasured(data, options);
      expect(result.status, JSON.stringify(result)).toBe('laid-out');
      if (result.status !== 'laid-out') return;
      const view = result.view;
      const cards = Object.values(view.entityOccurrences).map(occurrence => occurrence.geometry);
      // A port end is painted at its anchored edge point; an entity end is drawn
      // by the plan's own first/last waypoint, which `waypoints` already carries.
      const endPoint = (end: { occurrence: string }): { point: { x: number; y: number }; port: boolean } => {
        const port = view.portOccurrences[end.occurrence as keyof typeof view.portOccurrences];
        if (port !== undefined) return { point: portAnchorPoint(view.entityOccurrences[port.ownerOccurrence]!.geometry, port.side, port.anchor), port: true };
        return { point: { x: 0, y: 0 }, port: false };
      };
      for (const relation of Object.values(view.relationOccurrences)) {
        const ends = relation.endpoints.map(endPoint);
        const points = [
          ...(ends[0]!.port ? [ends[0]!.point] : []),
          ...(relation.waypoints ?? []),
          ...(ends[1]!.port ? [ends[1]!.point] : []),
        ];
        for (let index = 1; index < points.length; index += 1) {
          const a = points[index - 1]!, b = points[index]!;
          for (const [card, rect] of cards.entries()) {
            // A route that starts on one card and drops through the cards below
            // it is the painted symptom of a focus end that is not on its card.
            expect(crossesInterior(a, b, rect), relation.id + ' segment ' + index + ' crosses card ' + card).toBe(false);
          }
        }
      }
    }
  });

  it('should keep one occurrence per planned card when a phone view is laid out again', () => {
    const data = hubDocument(), phoneOptions = { ...options, targetWidth: 380 };
    const first = layoutMeasured(data, phoneOptions);
    expect(first.status, JSON.stringify(first)).toBe('laid-out');
    if (first.status !== 'laid-out') return;
    // The view being relaid out is a phone view: a remote entity's reference
    // card comes before its own panel, so `find` by entity alone would adopt a
    // reference id as the primary one and the two cards would share one key.
    const second = layoutMeasured(data, phoneOptions, first.view);
    expect(second.status, JSON.stringify(second)).toBe('laid-out');
    if (second.status !== 'laid-out') return;
    const plan = planOf(data);
    expect(Object.keys(second.view.entityOccurrences)).toHaveLength(plan.cards.length);
    const frames = plan.cards.map(card => card.frame).sort(byFrame);
    const drawn = Object.values(second.view.entityOccurrences).map(occurrence => occurrence.geometry).sort(byFrame);
    expect(drawn).toEqual(frames);
    // Occurrence ids stay stable: a second relayout from the relaid view keeps
    // every record, geometry and identity.
    const third = layoutMeasured(data, phoneOptions, second.view);
    expect(third.status, JSON.stringify(third)).toBe('laid-out');
    if (third.status !== 'laid-out') return;
    expect(third.view.entityOccurrences).toEqual(second.view.entityOccurrences);
    expect(third.view.relationOccurrences).toEqual(second.view.relationOccurrences);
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
    expect(plan.cards.length).toBe(phoneCards(data));
    // §9.3: the reference card sits exactly one strip gap under its focus card.
    for (const route of plan.routes) {
      const from = plan.cards[route.from.card!]!, to = plan.cards[route.to.card!]!;
      if (to.reference === undefined) continue;
      const gap = to.frame.y - (from.frame.y + from.frame.height);
      const pill = route.pill;
      expect(gap).toBeCloseTo(pill === undefined ? ERD_PHONE_GEOMETRY.plainGap : ERD_PHONE_GEOMETRY.labelledGap + pill.box.height, 6);
    }
  });

  const ontologies = JSON.parse(readFileSync(new URL('../../../diagram-core/tests/fixtures/erd/ERD-SCENES.json', import.meta.url), 'utf8')).ontologies as EngramErdScene[];
  const spec = ontologies.find(scene => scene.id === 'engram:engram-spec@1')!;

  it('should distinguish the phone width flag from the ERD panel and portrait breakpoint', () => {
    for (const targetWidth of [390, 391, 412, 430, 480, 560, 631, 632]) {
      const result = layoutMeasured(document(), { ...options, targetWidth });
      if (result.status !== 'laid-out') throw new Error(JSON.stringify(result));
      expect(result.fit.phone, '@' + targetWidth).toBe(targetWidth <= 390);
      expect(result.fit.erdPhone, '@' + targetWidth).toBe(targetWidth < 632 ? true : undefined);
      expect(isNarrowLayoutWidth(targetWidth, ['erd@1'])).toBe(targetWidth < 632);
      expect(isNarrowLayoutWidth(targetWidth, ['generic@1'])).toBe(targetWidth <= 480);
    }
  });

  it('should fail the body audit for an undersized name even with 18-unit body text', () => {
    const original = erd.measureErdCard;
    const spy = vi.spyOn(erd, 'measureErdCard').mockImplementation((...args) => {
      const card = original(...args);
      return { ...card, rows: card.rows.map(row => ({ ...row, nameFontSize: 10 })) };
    });
    try {
      const { audit } = planOf(document());
      expect(audit.textCss.body).toBe(18);
      expect(audit.textCss.fieldName).toBe(10);
      expect(audit.floors.body).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('should paint one name size per phone card, including wrapped lines and the overflow count', () => {
    const { document } = convertEngramErdScene(spec);
    const dossier = Object.values(document.entities).find(entity => erd.erdText(entity.attributes, 'name') === 'decisionDossier')!;
    const card = erd.measureErdCard(document, dossier.id, false, measure, 256, { grow: true });
    const svg = erd.renderErdCardSvg(card);
    const sizes = Array.from(svg.matchAll(/font-size="([^"]+)" data-erd-name=/g), match => match[1]);
    expect(sizes).toEqual(Array(6).fill('14px'));
    expect(card.rows.map(row => row.name)).toEqual([
      ['dossierId'], ['decisionId'], ['primary', 'Evidence', 'FactId'], ['+7 fields'],
    ]);
  });

  it('should give names the width saved by capping the secondary type at 12 px across the five ontologies', () => {
    const rows = ontologies.flatMap(scene => {
      const { document } = convertEngramErdScene(scene);
      return Object.values(document.entities).flatMap(entity => {
        const card = erd.measureErdCard(document, entity.id, false, measure, 256, { grow: true });
        for (const row of card.rows) {
          expect(row.nameFontSize, card.title).toBe(card.rows[0]!.nameFontSize);
          expect(card.typeFontSize, card.title).toBe(Math.min(12, row.nameFontSize!));
        }
        return card.rows.filter(row => !row.overflow);
      });
    });
    expect(rows).toHaveLength(67);
    expect(rows.filter(row => row.name.length > 1).length).toBeLessThanOrEqual(11);
    expect(rows.filter(row => row.truncated.includes('name')).map(row => row.field.name)).toEqual([]);
    expect(Math.min(...rows.map(row => row.nameFontSize!))).toBeGreaterThanOrEqual(11);
  });

  it('should preserve the longest role field when a wider font needs extra room for a whole segment', () => {
    const scene = ontologies.find(item => item.id === 'h2a:h2a-mandate-roles@1')!;
    const { document } = convertEngramErdScene(scene);
    const role = Object.values(document.entities).find(entity => erd.erdText(entity.attributes, 'name') === 'role')!;
    const wide: typeof measure = request => ({ ...measure(request), width: request.text.length * 18 * 0.65 });
    const card = erd.measureErdCard(document, role.id, false, wide, 256, { grow: true });
    const row = card.rows.find(row => row.field.name === 'escalationTargetRoleId')!;
    expect(row.name.join('')).toBe(row.field.name);
    expect(row.truncated).not.toContain('name');
    expect(row.nameFontSize).toBe(11);
    expect(card.typeFontSize).toBe(row.nameFontSize);
    expect(row.type[0]).toBe('string');
  });

  it.each([300, 320, 360, 390, 412, 430, 480, 560, 631])('should keep phone names at ≥11 CSS px and in their planned frames at %i px', width => {
    const data = convertEngramErdScene(spec);
    const rendered = renderSceneSvg({ ...data, collapsed: [], registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: measure, targetWidth: width });
    const plan = planOf(data.document, width);
    expect(rendered.result.fit.erdPhone).toBe(true);
    expect(rendered.result.fit.zoom).toBe(Math.min(1, (width - 32) / 288));
    expect(new Set(rendered.scene.nodes.map(node => node.rect.x)).size).toBe(1);
    expect(rendered.scene.bounds!.width).toBeLessThanOrEqual(width);
    expect(rendered.svg).not.toContain('>…<');
    const sizes: number[] = [];
    for (const node of rendered.scene.nodes) {
      expect(node.erd!.height).toBe(node.rect.height);
      for (const row of node.erd!.rows) {
        if (row.overflow) continue;
        expect(row.truncated).not.toContain('name');
        sizes.push(row.nameFontSize!);
      }
    }
    expect(Math.min(...sizes) * rendered.result.fit.zoom).toBeGreaterThanOrEqual(11);
    expect(plan.audit.textWorld.body).toBe(18);
    expect(plan.audit.textWorld.fieldName).toBe(Math.min(...sizes));
    expect(plan.audit.textWorld.fieldName).toBeLessThan(18);
    expect(plan.audit.textCss.fieldName).toBeCloseTo(Math.min(...sizes) * plan.scale, 5);
    expect(plan.audit.floors.body).toBe(true);
    expect(plan.skeleton.cardHeight).toBe(Math.max(...plan.cards.map(card => card.frame.height)));
    const audit = auditErdScene(spec, width);
    expect(audit.text.bodyWorld).toBe(18);
    expect(audit.text.minFieldNameWorld).toBe(Math.min(...sizes));
    expect(audit.text.minFieldNameCss).toBeGreaterThanOrEqual(11);
  });

  it('should match the 1440 ERD SVG pins and #445 geometry', () => {
    // Permanent fixtures at 1440 match the desktop digests with themed link pills, grid mode, and exact 16:9 card frames.
    const desktopBaseline = JSON.parse(readFileSync(new URL('../fixtures/erd/desktop-baseline-445.json', import.meta.url), 'utf8')) as {
      readonly digests: Readonly<Record<string, string>>;
    };
    const sha = (svg: string): string => createHash('sha256').update(svg).digest('hex');
    for (const name of ['erd-core-4', 'erd-hub-12'] as const) {
      const data = convertEngramErdScene(loadErdFixture(name));
      const rendered = renderSceneSvg({ ...data, collapsed: [], registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: measure, targetWidth: 1440 });
      expect(sha(rendered.svg), name).toBe(desktopBaseline.digests[name]);
      expect(rendered.result.fit.phone).toBe(false);
      expect(rendered.result.fit.erdPhone).toBeUndefined();
      for (const node of rendered.scene.nodes) {
        expect(node.erd?.height).toBeCloseTo(node.erd!.width * 9 / 16, 9);
      }
    }
    const specDesktop = renderSceneSvg({ ...convertEngramErdScene(spec), collapsed: [], registry: m3ProfileRegistry, bindings: shippedExecutorBindings, measureLines: measure, targetWidth: 1440 });
    expect(sha(specDesktop.svg), 'engram:engram-spec@1').toBe(desktopBaseline.digests['engram:engram-spec@1']);
  });
});
