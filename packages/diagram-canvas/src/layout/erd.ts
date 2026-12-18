import { validateDocument, createView, occurrenceRef, viewRef, erdEntityOccurrence, erdPortOccurrence, type SemanticDocument, type ViewDocument, type EntityOccurrence, type OccurrenceRef, type PortOccurrence, type RelationOccurrence, type RelationOccurrenceEndpoint, type VisualGroup, type EntityRef } from '@sentropic/diagram-core';
import { measureErdCard, erdFields } from '../presentation/erd.js';
import { planErdGeometry } from './erdPlan.js';
import { PHONE_MAX_WIDTH, refusedLayout, resolveRowPack, validateRowPack, type LayoutOptions, type LayoutResult, type LayoutWarning } from './types.js';
import { portAnchorPoint } from '../scene.js';
import type { Rect, Vec2 } from '../transform.js';
/**
 * ERD placement is the shared render plan of DESIGN-r2 §6.1: frames, bands,
 * channels, slots, label reservations and scale are committed there, and this
 * module only turns them into occurrences. The router still paints the routes
 * until the routing lot replaces it; it is not the geometry contract.
 */
export function layoutErd(document: SemanticDocument, options: LayoutOptions, source?: ViewDocument): LayoutResult {
  const diagnostics = validateDocument(document, { registry: options.registry, ...(options.bindings ? { bindings: options.bindings } : {}) });
  if (diagnostics.some(d => d.severity === 'error'))
    return refusedLayout([{ code: 'document-invalid', path: 'document', message: 'Invalid ERD document' }], diagnostics);
  if (!Number.isFinite(options.targetWidth) || options.targetWidth <= 0)
    return refusedLayout([{ code: 'target-width-invalid', path: 'targetWidth', message: 'Positive finite width required' }]);
  const rowPackRefusals = validateRowPack(resolveRowPack(options.rowPack));
  if (rowPackRefusals.length)
    return refusedLayout(rowPackRefusals);
  const planned = planErdGeometry(document, { targetWidth: options.targetWidth, erdCardSizing: options.erdCardSizing ?? 'content', ...(options.measureLines === undefined ? {} : { measureLines: options.measureLines }) });
  if (planned.status === 'infeasible')
    return refusedLayout([...planned.refusals]);
  const plan = planned.plan, cardWidth = plan.skeleton.cardWidth;
  const collapsed = new Set(options.collapsed ?? Object.values(source?.groups ?? {}).filter(g => g.collapsed).map(g => g.occurrence!));
  const entities = Object.values(document.entities).sort((a, b) => a.id < b.id ? -1 : 1);
  // The primary occurrence of an entity is the one a view carries from one
  // layout to the next. A reference card is a SECOND occurrence of the same
  // entity — the phone stack repeats the remote entity of a strip, and the owner
  // of a multi-strip panel (§9.4) — so its id must never be adopted as the
  // primary one: the deterministic reference id of the new plan would then name
  // two planned cards, and one of the two records would silently shadow the
  // other. The two namespaces are therefore read apart, not by occurrence order.
  const referenceOccurrence = (entity: EntityRef, card: number): OccurrenceRef => occurrenceRef('e.' + entity.slice(7) + '.ref.' + card);
  const referenceId = /\.ref\.\d+$/;
  const carriedPrimary = new Map<EntityRef, OccurrenceRef>();
  for (const occurrence of Object.values(source?.entityOccurrences ?? {}))
    if (!referenceId.test(occurrence.id) && !carriedPrimary.has(occurrence.entity))
      carriedPrimary.set(occurrence.entity, occurrence.id);
  const ids = new Map(entities.map(e => [e.id, carriedPrimary.get(e.id) ?? erdEntityOccurrence(e.id)]));
  const isPhone = plan.mode === 'phone';
  const entityOccurrences: Record<string, EntityOccurrence> = {}, portOccurrences: Record<string, PortOccurrence> = {}, relationOccurrences: Record<string, RelationOccurrence> = {}, groups: Record<string, VisualGroup> = {};
  // One occurrence per planned card, never per entity: the phone stack repeats
  // the remote entity of a strip as a reference card (§9.4), so an entity can own
  // two cards and an endpoint must draw on the card the plan routed it to.
  // `primaryCard` remembers the first card of each entity, the only one that can
  // carry the fold group and the row ports of its west and east sides.
  const erdFoldTargets: Record<string, OccurrenceRef> = {};
  const cardOccurrence: OccurrenceRef[] = [], primaryCard = new Map<EntityRef, number>();
  for (const card of plan.cards) {
    const entity = card.entity, primary = card.reference === undefined;
    const occurrence = primary ? ids.get(entity)! : referenceOccurrence(entity, card.card);
    if (primary && !primaryCard.has(entity)) primaryCard.set(entity, card.card);
    if (!primary) erdFoldTargets[occurrence] = ids.get(entity)!;
    cardOccurrence[card.card] = occurrence;
    const measuredCard = measureErdCard(document, entity, collapsed.has(ids.get(entity)!), options.measureLines, cardWidth, {
      phone: isPhone, reference: !primary, limited: plan.skeleton.limited, sizing: options.erdCardSizing ?? 'content', frameHeight: card.frame.height
    });
    entityOccurrences[occurrence] = { id: occurrence, entity, geometry: { x: card.frame.x, y: card.frame.y, width: card.frame.width, height: card.frame.height } };
    if (primary) groups['fold.' + occurrence.slice(11)] = { id: 'fold.' + occurrence.slice(11), occurrence, collapsed: collapsed.has(occurrence) };
    for (const field of erdFields(document, entity))
      for (const side of ['west', 'east'] as const) {
        const row = measuredCard.rows.find(r => !r.overflow && r.field.id === field.id);
        const idp = primary ? erdPortOccurrence(field.id, side) : occurrenceRef('p.' + side + '.' + field.id.slice(5) + '.ref.' + card.card);
        portOccurrences[idp] = { id: idp, port: field.id, ownerOccurrence: occurrence, side, order: row ? measuredCard.rows.indexOf(row) : 0, anchor: row ? (row.y + row.height / 2) / measuredCard.height : 0.5 };
      }
  }
  /** The occurrence a planned end draws, and its card. */
  const cardAt = (end: { readonly entity: string; readonly card?: number }) => {
    const index = end.card ?? primaryCard.get(end.entity as EntityRef)!;
    return { card: plan.cards[index]!, occurrence: cardOccurrence[index]! };
  };
  const relations = Object.values(document.relations).sort((a, b) => a.id < b.id ? -1 : 1);
  const routeOf = new Map(plan.routes.map(route => [route.relation, route]));
  const labelBoxes: Record<string, { x: number; y: number; width: number; height: number }> = {}, erdLabels: Record<string, readonly string[]> = {};
  for (const relation of relations) {
    const occurrence = Object.values(source?.relationOccurrences ?? {}).find(o => o.relation === relation.id)?.id ?? occurrenceRef(relation.id.slice(9));
    const route = routeOf.get(relation.id)!;
    const eps: RelationOccurrenceEndpoint[] = [];
    // The route is complete, port to port (§6.1). A field end on an unfolded card
    // draws on a port occurrence anchored at its planned slot — the row occurrence
    // when the slot is the field's exact row, else an occurrence minted for this
    // endpoint, because distinct slots of one field cannot share one anchor
    // (§6.3). A field end on a collapsed card draws on the entity occurrence with
    // the field as semantic target and its port occurrence as provenance, which
    // is the fold projection validateView admits. Entity ends draw on the entity.
    const points = route.points.map(p => ({ x: p.x, y: p.y }));
    const exact: boolean[] = [];
    for (const role of ['from', 'to'] as const) {
      const end = relation.endpoints.find(e => e.role === role)!, planned = route[role];
      const { card, occurrence: owner } = cardAt(planned);
      const port = document.ports[end.target], rect = card.frame;
      if (port === undefined) {
        exact.push(false);
        eps.push({ role, occurrence: owner });
        continue;
      }
      const sideLength = planned.side === 'north' || planned.side === 'south' ? rect.width : rect.height;
      const rowOccurrence = planned.side === 'east' || planned.side === 'west'
        ? (card.reference === undefined ? erdPortOccurrence(port.id, planned.side) : occurrenceRef('p.' + planned.side + '.' + port.id.slice(5) + '.ref.' + card.card))
        : undefined;
      const existing = rowOccurrence === undefined ? undefined : portOccurrences[rowOccurrence];
      const atRow = existing !== undefined && Math.abs(rect.y + existing.anchor * rect.height - planned.point.y) < 1e-6;
      let sourceId: ReturnType<typeof occurrenceRef>;
      if (atRow) {
        sourceId = rowOccurrence!;
      } else {
        sourceId = occurrenceRef('p.' + planned.side + '.' + port.id.slice(5) + '.' + relation.id.slice(9) + '.' + role);
        if (portOccurrences[sourceId] === undefined)
          portOccurrences[sourceId] = { id: sourceId, port: port.id, ownerOccurrence: owner, side: planned.side, order: planned.coordinate / sideLength, anchor: planned.coordinate / sideLength };
      }
      if (card.reference === undefined && collapsed.has(owner)) {
        exact.push(false);
        eps.push({ role, occurrence: owner, semanticTarget: port.id, sourceOccurrence: sourceId });
        continue;
      }
      // Snap the neighbouring bend onto the anchor's axis so the painted route
      // stays exactly orthogonal after the anchor fraction round-trips (§6.4).
      const anchorPoint = portAnchorPoint(rect, planned.side, (atRow ? existing! : portOccurrences[sourceId]!).anchor);
      const neighbour = role === 'from' ? points[1] : points[points.length - 2];
      if (neighbour !== undefined) {
        if (planned.side === 'east' || planned.side === 'west') neighbour.y = anchorPoint.y;
        else neighbour.x = anchorPoint.x;
      }
      exact.push(true);
      eps.push({ role, occurrence: sourceId });
    }
    relationOccurrences[occurrence] = { id: occurrence, relation: relation.id, endpoints: eps, waypoints: points.slice(exact[0] ? 1 : 0, exact[1] ? points.length - 1 : points.length) };
    if (route.pill !== undefined) {
      labelBoxes[occurrence] = { x: route.pill.box.x, y: route.pill.box.y, width: route.pill.box.width, height: route.pill.box.height };
      erdLabels[occurrence] = route.pill.lines;
    }
  }
  const warnings: LayoutWarning[] = [];
  if (plan.skeleton.limited) {
    const refs = plan.cards.filter(card => card.hiddenFields > 0).map(card => card.entity);
    if (refs.length) warnings.push({
      code: 'card-overflow', refs,
      message: 'The ERD height limit shortened field previews. The accessible table lists every field.'
    });
  }
  const view = { ...createView({ viewId: options.viewId ?? source?.viewId ?? viewRef('erd'), semanticDocumentId: document.documentId, revision: document.revision }), entityOccurrences, portOccurrences, relationOccurrences, groups };
  // In every ERD mode the plan owns the scale, so the camera must not fit the
  // drawing again: `erdScale` pins the readable floor and the display cap to the
  // same value, and `pans` then only reports a width budget the plan already
  // guaranteed. The phone panel stack of §9 (below 600) commits a one-column
  // plan at that same pinned scale, so it neither scrolls sideways nor unzooms
  // its text under the 8 px pill floor; `grid-relaxed` is a grid the plan itself
  // reports as below that floor, never a plain one.
  return { status: 'laid-out', view, fit: { direction: 'top-to-bottom', width: plan.world.width, height: plan.world.height, zoom: plan.scale, pans: plan.world.width * plan.scale > options.targetWidth + 1e-6, phone: options.targetWidth <= PHONE_MAX_WIDTH, erdScale: plan.scale, erdLimited: plan.skeleton.limited, erdCardSizing: options.erdCardSizing ?? 'content', ...(isPhone ? { erdPhone: true as const } : {}) }, warnings, orientations: { root: 'rows' }, labelBoxes, erdLabels, ...(isPhone ? { erdFoldTargets } : {}) };
}
