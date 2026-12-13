import { validateDocument, createView, occurrenceRef, viewRef, erdEntityOccurrence, erdPortOccurrence, type SemanticDocument, type ViewDocument, type EntityOccurrence, type PortOccurrence, type RelationOccurrence, type RelationOccurrenceEndpoint, type VisualGroup, type EntityRef } from '@sentropic/diagram-core';
import { measureErdCard, erdFields } from '../presentation/erd.js';
import { planErdGeometry } from './erdPlan.js';
import { refusedLayout, resolveRowPack, validateRowPack, type LayoutOptions, type LayoutResult, type LayoutWarning } from './types.js';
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
      const owner = ids.get(planned.entity as EntityRef)!, port = document.ports[end.target], rect = rects.get(planned.entity as EntityRef)!;
      if (port === undefined) {
        exact.push(false);
        eps.push({ role, occurrence: owner });
        continue;
      }
      const sideLength = planned.side === 'north' || planned.side === 'south' ? rect.width : rect.height;
      const rowOccurrence = planned.side === 'east' || planned.side === 'west' ? erdPortOccurrence(port.id, planned.side) : undefined;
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
      if (collapsed.has(owner)) {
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
  const view = { ...createView({ viewId: options.viewId ?? source?.viewId ?? viewRef('erd'), semanticDocumentId: document.documentId, revision: document.revision }), entityOccurrences, portOccurrences, relationOccurrences, groups };
  // In every ERD mode the plan owns the scale, so the camera must not fit the
  // drawing again: `erdScale` pins the readable floor and the display cap to the
  // same value, and `pans` then only reports a width budget the plan already
  // guaranteed. The phone panel stack of §9 (below 600) commits a one-column
  // plan at that same pinned scale, so it neither scrolls sideways nor unzooms
  // its text under the 8 px pill floor; `grid-relaxed` is a grid the plan itself
  // reports as below that floor, never a plain one.
  return { status: 'laid-out', view, fit: { direction: 'top-to-bottom', width: plan.world.width, height: plan.world.height, zoom: plan.scale, pans: plan.world.width * plan.scale > options.targetWidth + 1e-6, phone: options.targetWidth <= 390, erdScale: plan.scale }, warnings, orientations: { root: 'rows' }, labelBoxes, erdLabels };
}
