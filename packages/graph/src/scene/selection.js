// MIT · Studio port faea9376c
import { graphNodes, nodeType } from "./fields.js";
import { graphIndex, nodeCommunity } from "./indexes.js";

export function entitiesByType(graph, type) {
  return graphIndex(graph).byType.get(type) ?? [];
}

export function entitiesByCommunity(graph, community) {
  return graphIndex(graph).byCommunity.get(community) ?? [];
}

export function resolveSelectedIds(graph, selection) {
  const ids = new Set(selection?.entities ?? []);
  const types = new Set(selection?.types ?? []);
  const comms = new Set(selection?.communities ?? []);
  if (types.size > 0 || comms.size > 0) {
    for (const n of graphNodes(graph)) {
      if (types.has(nodeType(n)) || comms.has(nodeCommunity(n))) ids.add(n.id);
    }
  }
  return [...ids];
}
