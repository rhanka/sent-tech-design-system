// MIT · Studio port faea9376c
import { mintCommunityNodeIds, graphNodeList, graphEdgeList } from "./classes.js";

export function buildCommunityParentIndex(graph, { communityOf, liveKeys, idByKey } = {}) {
  const baseNodes = graphNodeList(graph);
  const live = new Set([...(liveKeys ?? [])].filter((k) => typeof k === "string" && k.length > 0));
  const ids =
    idByKey instanceof Map
      ? idByKey
      : mintCommunityNodeIds(live, new Set(baseNodes.map((n) => n.id)));
  const parentById = new Map();
  for (const node of baseNodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const key = communityOf?.(node);
    if (typeof key !== "string" || !live.has(key)) continue;
    const targetId = ids.get(key);
    if (typeof targetId === "string") parentById.set(id, targetId);
  }
  const descendantsByTarget = new Map();
  for (const targetId of ids.values()) descendantsByTarget.set(targetId, new Set());
  return {
    parentById,
    descendantsByTarget,
    idByKey: ids,
    collapseTargetByKey: (key) => ids.get(key),
  };
}

export function injectCommunityNodes(
  graph,
  { communityOf, liveKeys, idByKey, toneKeyOf, labelOf } = {},
) {
  const baseNodes = graphNodeList(graph);
  const baseEdges = graphEdgeList(graph);
  const live = new Set([...(liveKeys ?? [])].filter((k) => typeof k === "string" && k.length > 0));
  const ids =
    idByKey instanceof Map
      ? idByKey
      : mintCommunityNodeIds(live, new Set(baseNodes.map((n) => n.id)));
  if (live.size === 0) return {
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
    nodes: baseNodes, links: baseEdges, idByKey: ids,
  };
  const addedNodes = [];
  for (const key of live) {
    const nodeId = ids.get(key);
    if (typeof nodeId !== "string") continue;
    const node = {
      id: nodeId,
      label: (labelOf && labelOf(key)) || key,
      type: "OntologyCommunity",
      community_node_kind: "community",
      community_key: key,
    };
    const tone = toneKeyOf ? toneKeyOf(key) : key;
    if (tone != null) node.group = tone;
    addedNodes.push(node);
  }
  const addedEdges = [];
  for (const node of baseNodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const key = communityOf?.(node);
    if (typeof key !== "string" || !live.has(key)) continue;
    const nodeId = ids.get(key);
    if (typeof nodeId !== "string") continue;
    addedEdges.push({
      source: nodeId,
      target: id,
      relation: "has_member",
      structural: true,
      community_edge_kind: "membership",
    });
  }
  return {
    nodes: [...baseNodes, ...addedNodes],
    links: [...baseEdges, ...addedEdges],
    idByKey: ids,
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
  };
}
