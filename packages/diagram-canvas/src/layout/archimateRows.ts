import type { EntityRef, OccurrenceRef, PortRef, RelationRef, SemanticDocument } from "@sentropic/diagram-core";
import type { Rect } from "../transform.js";
import { archimateInset } from "./archimateAttachment.js";

interface End { readonly entity: EntityRef; readonly port?: PortRef }
interface RowEdge {
  readonly occurrence: OccurrenceRef;
  readonly relation: RelationRef;
  readonly source: End;
  readonly target: End;
}

/**
 * Order independent, equal-sized cards in a lower row by the mean position
 * of the cards they realise. Reuse the grid slots (including empty tracks).
 * A port, another incident relationship or a different parent pins a card.
 * Allocate the two faces together: straightening a link after distributing
 * the docks independently can reverse the order of neighbouring branches.
 */
export function realizationRows(
  document: SemanticDocument, rects: Map<EntityRef, Rect>, edges: readonly RowEdge[],
  isLeaf: (id: EntityRef) => boolean, parent: (id: EntityRef) => EntityRef | undefined, spacing: number,
) {
  const result = new Map<OccurrenceRef, { start: number; end: number }>();
  const center = (id: EntityRef) => rects.get(id)!.x + rects.get(id)!.width / 2;
  const rows = new Map<string, RowEdge[]>();
  const degree = new Map<EntityRef, number>();
  for (const edge of edges) {
    const { source, target } = edge;
    for (const { entity } of [source, target]) degree.set(entity, (degree.get(entity) ?? 0) + 1);
    if (source.port || target.port || document.relations[edge.relation]?.type !== "realization" ||
        !isLeaf(source.entity) || !isLeaf(target.entity) || parent(source.entity) !== parent(target.entity)) continue;
    const a = rects.get(source.entity)!, b = rects.get(target.entity)!;
    if (a.y <= b.y + b.height) continue;
    const key = [parent(source.entity), a.y, b.y, a.width, a.height].join("|");
    const row = rows.get(key) ?? [];
    row.push(edge);
    rows.set(key, row);
  }
  for (const row of rows.values()) {
    const groups = new Map<EntityRef, RowEdge[]>();
    for (const edge of row) for (const { entity } of [edge.source, edge.target]) {
      const incident = groups.get(entity) ?? [];
      incident.push(edge);
      groups.set(entity, incident);
    }
    if ([...groups].some(([id, links]) => links.length !== degree.get(id))) continue;
    const sources = [...new Set(row.map(e => e.source.entity))].sort((a, b) => center(a) - center(b));
    if (sources.length < 2) continue;
    const barycentre = (id: EntityRef) => {
      const links = groups.get(id)!;
      return links.reduce((sum, link) => sum + center(link.target.entity), 0) / links.length;
    };
    const slots = sources.map(id => rects.get(id)!);
    sources.sort((a, b) => barycentre(a) - barycentre(b)).forEach((id, i) => rects.set(id, slots[i]!));

    const span = (id: EntityRef) => {
      const box = rects.get(id)!;
      const inset = archimateInset(document.entities[id]!, false);
      return { lo: box.x + inset, hi: box.x + box.width - inset };
    };
    const straight = new Map<RowEdge, number>();
    for (const link of row) {
      const a = span(link.source.entity), b = span(link.target.entity);
      const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
      if (lo <= hi) straight.set(link, (lo + hi) / 2);
    }
    const docks = new Map<RowEdge, number>();
    const entries = new Map<RowEdge, number>();
    for (const [id, links] of groups) {
      const source = links[0]!.source.entity === id;
      const peer = (link: RowEdge) => center((source ? link.target : link.source).entity);
      links.sort((a, b) => peer(a) - peer(b));
      const { lo, hi } = span(id);
      // Keep a full slot before the next fixed straight and after the previous one.
      let lower = lo;
      links.forEach((link, i) => {
        let upper = hi - (links.length - 1 - i) * spacing;
        for (let j = i + 1; j < links.length; j++) {
          const fixed = straight.get(links[j]!);
          if (fixed !== undefined) upper = Math.min(upper, fixed - (j - i) * spacing);
        }
        const ideal = lo + (hi - lo) * (i + 1) / (links.length + 1);
        const x = straight.get(link) ?? Math.max(lower, Math.min(upper, ideal));
        if (x >= lower && x <= upper) (source ? docks : entries).set(link, x);
        lower = x + spacing;
      });
    }
    if (docks.size === row.length && entries.size === row.length) {
      for (const link of row) result.set(link.occurrence, { start: docks.get(link)!, end: entries.get(link)! });
    }
  }
  return result;
}
