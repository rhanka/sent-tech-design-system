// Rail facet derivations shared by the controller and the rail projection:
// synthetic fold-node mapping, ontology level tri-state, community bulk
// state and entities grouped by type. Pure over the scene helpers.
import * as g from "../scene/index.js";

export function isSyntheticNode(node) {
  return !!node && (
    node.ontology_node_kind === "class" ||
    node.community_node_kind === "community" ||
    node.type_node_kind === "type"
  );
}

/** Grouped key a synthetic displayed node toggles, or null when it carries none. */
export function syntheticGroupKey(node) {
  if (!node) return null;
  if (node.ontology_node_kind === "class" && typeof node.id === "string" && node.id) {
    return g.groupKeyForOntology(node.id);
  }
  if (node.community_node_kind === "community" && node.community_key != null && String(node.community_key)) {
    return g.groupKeyForCommunity(String(node.community_key));
  }
  if (node.type_node_kind === "type" && node.type_name != null && String(node.type_name)) {
    return g.groupKeyForType(String(node.type_name));
  }
  return null;
}

export function levelStateFor(state, taxonomy, level) {
  const split = g.splitGroupedKeys(state?.options?.groupBy?.grouped ?? []);
  return g.ontologyLevelState({
    classHierarchies: taxonomy,
    level,
    checkedOntologyIds: new Set(split.ontologyClassIds),
    checkedTypeNames: new Set(split.typeNames),
  });
}

export function allCommunitiesGrouped(state, liveKeys = []) {
  if (!liveKeys.length) return false;
  const grouped = new Set(g.splitGroupedKeys(state?.options?.groupBy?.grouped ?? []).communityKeys);
  return liveKeys.every((key) => grouped.has(key));
}

/** Filtered entities grouped by type: count descending, then type; labels in order. */
export function entitiesByType(nodes = [], query = "") {
  const q = String(query ?? "").trim().toLowerCase();
  const filtered = q
    ? nodes.filter((n) => g.nodeLabel(n).toLowerCase().includes(q) || String(n.id).toLowerCase().includes(q))
    : [...nodes];
  const byType = new Map();
  for (const node of filtered) {
    const type = g.nodeType(node) ?? "—";
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push({ id: node.id, label: g.nodeLabel(node), node });
  }
  return [...byType.entries()]
    .map(([type, items]) => ({
      type,
      count: items.length,
      items: items.sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}
