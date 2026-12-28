import type { Card, Graph } from "./model.js";

/** Budgets for the synchronous work performed during one read or layout. */
export const viewLimits = {
  bytes: 2 * 1024 * 1024, elements: 12000, attributesPerElement: 64,
  xmlDepth: 64, waypoints: 4096, coordinate: 100000,
  cards: 512, links: 1024, containment: 32, labelLength: 2048,
} as const;

export class ViewLimitError extends Error {
  override readonly name = "ViewLimitError";
  constructor(readonly limit: keyof typeof viewLimits) {
    super(`Diagram limit exceeded: ${limit} (${viewLimits[limit]})`);
  }
}

export function checkLimit(limit: keyof typeof viewLimits, value: number) {
  if (value > viewLimits[limit]) throw new ViewLimitError(limit);
}

export function validate(graph: Graph) {
  checkLimit("cards", graph.cards.length);
  checkLimit("links", graph.links.length);
  const byId = new Map(graph.cards.map(card => [card.id, card]));
  if (byId.size !== graph.cards.length || new Set(graph.links.map(link => link.id)).size !== graph.links.length)
    throw new Error("Duplicate diagram id");
  for (const link of graph.links) checkLimit("labelLength", link.label?.length ?? 0);
  // Cache completed paths. Both parent and attachment walks must be bounded
  // before any layout prepares the graph or folds it.
  const depths = new Map<string, number>();
  for (const card of graph.cards) {
    checkLimit("labelLength", card.title.length);
    const path = new Set<string>();
    let at: string | undefined = card.id;
    while (at !== undefined && byId.has(at) && !depths.has(at)) {
      if (path.has(at)) throw new Error("Cyclic diagram containment");
      path.add(at);
      checkLimit("containment", path.size);
      const node: Card = byId.get(at)!;
      if (node.attach !== undefined && node.parent !== undefined) throw new Error("Ambiguous diagram containment");
      at = node.attach ?? node.parent;
    }
    let depth = at === undefined ? 0 : depths.get(at) ?? 0;
    checkLimit("containment", depth + path.size);
    for (const id of [...path].reverse()) depths.set(id, ++depth);
  }
}
