import type { Card, Graph } from "./model.js";
import { archimateMarkerNames, archimateMarkerPath } from "./archimate-types.js";

/** Only the external XML reader applies these budgets. */
const elements = 12000, bytes = 8 * 1024 * 1024;
export const viewLimits = {
  bytes, elements, attributesPerElement: 64,
  xmlDepth: 64, waypoints: elements, coordinate: 100000,
  cards: elements, links: elements, containment: 64, labelLength: 2 * 1024 * 1024,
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

export function validate(graph: Graph, external = false) {
  const byId = new Map(graph.cards.map(card => [card.id, card]));
  if (byId.size !== graph.cards.length || new Set(graph.links.map(link => link.id)).size !== graph.links.length)
    throw new Error("Duplicate diagram id");
  if (external) for (const link of graph.links) checkLimit("labelLength", link.label?.length ?? 0);
  // Cache completed paths. Both parent and attachment walks must be bounded
  // before any layout prepares the graph or folds it.
  const depths = new Map<string, number>();
  for (const card of graph.cards) {
    if (card.marker?.kind === "archimate" && !archimateMarkerPath(card.marker.name))
      throw new Error(`Unknown ArchiMate marker "${card.marker.name}" on card "${card.id}". Accepted names: ${archimateMarkerNames.join(", ")}`);
    if (external) checkLimit("labelLength", card.title.length);
    const path = new Set<string>();
    let at: string | undefined = card.id;
    while (at !== undefined && byId.has(at) && !depths.has(at)) {
      if (path.has(at)) throw new Error("Cyclic diagram containment");
      path.add(at);
      if (external) checkLimit("containment", path.size);
      const node: Card = byId.get(at)!;
      if (node.attach !== undefined && node.parent !== undefined) throw new Error("Ambiguous diagram containment");
      at = node.attach ?? node.parent;
    }
    let depth = at === undefined ? 0 : depths.get(at) ?? 0;
    if (external) checkLimit("containment", depth + path.size);
    for (const id of [...path].reverse()) depths.set(id, ++depth);
  }
}
