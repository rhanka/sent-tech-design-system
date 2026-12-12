import { validateDocument, createView, occurrenceRef, viewRef, erdEntityOccurrence, erdPortOccurrence, type SemanticDocument, type ViewDocument, type EntityOccurrence, type PortOccurrence, type RelationOccurrence, type RelationOccurrenceEndpoint, type VisualGroup, type EntityRef } from '@sentropic/diagram-core';
import { ERD_GEOMETRY as T, measureErdCard, erdFields } from '../presentation/erd.js';
import { planErdGeometry } from './erdPlan.js';
import { routeEdges, type RouteRequest } from './route.js';
import { refusedLayout, resolveRowPack, validateRowPack, type LayoutOptions, type LayoutResult, type LayoutWarning } from './types.js';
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
  const planned = planErdGeometry(document, { targetWidth: options.targetWidth, ...(options.measureLines === undefined ? {} : { measureLines: options.measureLines }) });
  if (planned.status === 'infeasible')
    return refusedLayout([...planned.refusals]);
  const plan = planned.plan, cardWidth = plan.skeleton.cardWidth;
  const collapsed = new Set(options.collapsed ?? Object.values(source?.groups ?? {}).filter(g => g.collapsed).map(g => g.occurrence!));
  const entities = Object.values(document.entities).sort((a, b) => a.id < b.id ? -1 : 1);
  const ids = new Map(entities.map(e => [e.id, Object.values(source?.entityOccurrences ?? {}).find(o => o.entity === e.id)?.id ?? erdEntityOccurrence(e.id)]));
  const cards = new Map(entities.map(e => [e.id, measureErdCard(document, e.id, collapsed.has(ids.get(e.id)!), options.measureLines, cardWidth)]));
  const frames = new Map(plan.cards.map(card => [card.entity, card.frame]));
  const entityOccurrences: Record<string, EntityOccurrence> = {}, portOccurrences: Record<string, PortOccurrence> = {}, relationOccurrences: Record<string, RelationOccurrence> = {}, groups: Record<string, VisualGroup> = {};
  const rects = new Map<EntityRef, Rect>(), cardOf = new Map<EntityRef, ReturnType<typeof measureErdCard>>();
  entities.forEach(entity => {
    const id = ids.get(entity.id)!, card = cards.get(entity.id)!, frame = frames.get(entity.id)!;
    const geometry: Rect = { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
    entityOccurrences[id] = { id, entity: entity.id, geometry };
    rects.set(entity.id, geometry);
    cardOf.set(entity.id, card);
    groups['fold.' + id.slice(11)] = { id: 'fold.' + id.slice(11), occurrence: id, collapsed: collapsed.has(id) };
    for (const field of erdFields(document, entity.id))
      for (const side of ['west', 'east'] as const) {
        const row = card.rows.find(r => r.field.id === field.id), idp = erdPortOccurrence(field.id, side);
        portOccurrences[idp] = { id: idp, port: field.id, ownerOccurrence: id, side, order: row ? card.rows.indexOf(row) : 0, anchor: row ? (row.y + row.height / 2) / card.height : 0.5 };
      }
  });
  const relations = Object.values(document.relations).sort((a, b) => a.id < b.id ? -1 : 1);
  type End = {
    entity: EntityRef;
    side: 'east' | 'west';
    target: string;
    role: string;
    relation: string;
  };
  /**
   * The card edge an end is drawn on. Two entities take the side facing the
   * peer. A relation from an entity to itself has no peer to face: it leaves
   * and re-enters on the edge the card's key gutter leaves free, so both of
   * its ends anchor on that edge and the loop is drawn outside it.
   */
  const sideOf = (entity: EntityRef, peer: EntityRef): 'east' | 'west' => {
    if (entity === peer)
      return cardOf.get(entity)?.keyWidth ? 'west' : 'east';
    const rect = rects.get(entity)!, rectOther = rects.get(peer)!;
    return rectOther.x + rectOther.width / 2 < rect.x + rect.width / 2 ? 'west' : 'east';
  };
  const ends: End[] = relations.flatMap(r => ['from', 'to'].map(role => {
    const end = r.endpoints.find(e => e.role === role)!, other = r.endpoints.find(e => e.role !== role)!;
    const entity = (document.ports[end.target]?.owner ?? end.target) as EntityRef, peer = (document.ports[other.target]?.owner ?? other.target) as EntityRef;
    return { entity, side: sideOf(entity, peer), target: end.target, role, relation: r.id };
  }));
  const requests: RouteRequest[] = [], selfRoutes = new Map<string, readonly Vec2[]>();
  const selfCountByEntity = new Map<EntityRef, number>();
  for (const relation of relations) {
    const occurrence = Object.values(source?.relationOccurrences ?? {}).find(o => o.relation === relation.id)?.id ?? occurrenceRef(relation.id.slice(9));
    const points: Vec2[] = [], exits: Vec2[] = [], eps: RelationOccurrenceEndpoint[] = [];
    for (const end of ends.filter(e => e.relation === relation.id)) {
      const owner = ids.get(end.entity)!, rect = rects.get(end.entity)!, port = document.ports[end.target];
      const folded = collapsed.has(owner), po = port ? erdPortOccurrence(port.id, end.side) : undefined;
      const slots = ends.filter(e => e.entity === end.entity && e.side === end.side && (collapsed.has(owner) || !document.ports[e.target]));
      const slot = slots.indexOf(end), header = cardOf.get(end.entity)!.headerHeight;
      const y = port && !folded ? rect.y + portOccurrences[po!]!.anchor * rect.height : rect.y + T.markerHalfWidth + (slot + 1) * (header - 2 * T.markerHalfWidth) / (slots.length + 1);
      points.push({ x: rect.x + (end.side === 'east' ? rect.width : 0), y });
      exits.push({ x: end.side === 'east' ? 1 : -1, y: 0 });
      eps.push({ role: end.role, occurrence: port && !folded ? po! : owner, ...(port && folded ? { semanticTarget: port.id, sourceOccurrence: po! } : {}) });
    }
    relationOccurrences[occurrence] = { id: occurrence, relation: relation.id, endpoints: eps };
    const pair = ends.filter(e => e.relation === relation.id).map(e => e.entity);
    if (pair[0] === pair[1]) {
      // One loop per self relation, each on its own lane, so a second relation
      // from an entity to itself never lands on the first one's route.
      const entity = pair[0]!, selfIndex = (selfCountByEntity.get(entity) ?? 0) + 1;
      selfCountByEntity.set(entity, selfIndex);
      const rect = rects.get(entity)!, outward = points[0]!.x === rect.x ? -1 : 1;
      const lane = points[0]!.x + outward * (T.markerLength + T.markerGap * (2 * selfIndex - 1));
      const start = points[0]!, end = points[1]!;
      // Both ends on one row would collapse the loop on the card edge: the
      // return leg drops one row height so the loop stays readable, then jogs
      // back to the shared row before the anchor so the route stays orthogonal.
      const returnY = start.y === end.y ? start.y + T.rowHeight : end.y;
      selfRoutes.set(relation.id, start.y === end.y
        ? [start, { x: lane, y: start.y }, { x: lane, y: returnY }, { x: lane + outward * T.markerGap, y: returnY }, { x: lane + outward * T.markerGap, y: end.y }, end]
        : [start, { x: lane, y: start.y }, { x: lane, y: end.y }, end]);
    }
    else
      // FK edges may converge on one PK row or have opposite row order. Reserve each
      // independently: overlap stays penalized, while the entity-pair crossing ban
      // (which assumes freely ordered header docks) does not apply to fixed rows.
      requests.push({ id: relation.id, pairKey: relation.id, start: points[0]!, end: points[1]!, startExit: exits[0]!, endExit: exits[1]!, passable: new Set() });
  }
  const routed = routeEdges({ rects, requests, clearance: T.markerLength + T.markerGap });
  const warnings: LayoutWarning[] = routed.obstructed.map(id => ({ code: 'route-obstructed', refs: [id], message: 'Dense ERD routing uses an elbow fallback' }));
  for (const o of Object.values(relationOccurrences)) {
    const route = selfRoutes.get(o.relation) ?? routed.routes.get(o.relation) ?? [];
    const fromPort = portOccurrences[o.endpoints[0]!.occurrence], toPort = portOccurrences[o.endpoints[1]!.occurrence];
    relationOccurrences[o.id] = { ...o, waypoints: route.slice(fromPort ? 1 : 0, toPort ? route.length - 1 : route.length) };
  }
  const view = { ...createView({ viewId: options.viewId ?? source?.viewId ?? viewRef('erd'), semanticDocumentId: document.documentId, revision: document.revision }), entityOccurrences, portOccurrences, relationOccurrences, groups };
  const grid = plan.mode === 'grid';
  // In grid mode the plan owns the scale, so the camera must not fit the grid
  // again: `erdScale` pins the readable floor and the display cap to the same
  // value, and `pans` stays false because the plan already guaranteed the
  // width budget at that scale. Below 600 the phone panels of §9 own the
  // drawing and are not implemented yet: the L1 contract (1:1 painting with
  // horizontal scroll) is kept untouched, and `mode` says so in the plan.
  return { status: 'laid-out', view, fit: { direction: 'top-to-bottom', width: plan.world.width, height: plan.world.height, zoom: grid ? plan.scale : 1, pans: grid ? false : plan.world.width > options.targetWidth, phone: options.targetWidth <= 390, ...(grid ? { erdScale: plan.scale } : {}) }, warnings, orientations: { root: 'rows' } };
}
