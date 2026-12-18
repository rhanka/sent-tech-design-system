// MIT · Studio port faea9376c
import { TYPE_ID_PREFIX, graphNodeList, graphEdgeList } from "./classes.js";

export function typeNodeId(typeName) {
  return `${TYPE_ID_PREFIX}${typeName}`;
}

export function mintTypeNodeIds(typeNames, existingIds) {
  const idByKey = new Map();
  const taken = new Set(existingIds);
  for (const name of typeNames) {
    if (typeof name !== "string" || name.length === 0 || idByKey.has(name)) continue;
    let id = typeNodeId(name);
    let salt = 1;
    while (taken.has(id)) {
      id = `${typeNodeId(name)}#${salt}`;
      salt += 1;
    }
    taken.add(id);
    idByKey.set(name, id);
  }
  return idByKey;
}

export function buildTypeParentIndex(graph, { typeOf, typeNames, idByKey } = {}) {
  const baseNodes = graphNodeList(graph);
  const live = new Set(
    [...(typeNames ?? [])].filter((k) => typeof k === "string" && k.length > 0),
  );
  const ids =
    idByKey instanceof Map ? idByKey : mintTypeNodeIds(live, new Set(baseNodes.map((n) => n.id)));
  const parentById = new Map();
  for (const node of baseNodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const name = typeOf?.(node);
    if (typeof name !== "string" || !live.has(name)) continue;
    const targetId = ids.get(name);
    if (typeof targetId === "string") parentById.set(id, targetId);
  }
  const descendantsByTarget = new Map();
  for (const targetId of ids.values()) descendantsByTarget.set(targetId, new Set());
  return {
    parentById,
    descendantsByTarget,
    idByKey: ids,
    collapseTargetByKey: (name) => ids.get(name),
  };
}

export function injectTypeNodes(graph, { typeOf, typeNames, idByKey } = {}) {
  const baseNodes = graphNodeList(graph);
  const baseEdges = graphEdgeList(graph);
  const live = new Set(
    [...(typeNames ?? [])].filter((k) => typeof k === "string" && k.length > 0),
  );
  const ids =
    idByKey instanceof Map ? idByKey : mintTypeNodeIds(live, new Set(baseNodes.map((n) => n.id)));
  if (live.size === 0) return {
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
    nodes: baseNodes, links: baseEdges, idByKey: ids,
  };
  const addedNodes = [];
  for (const name of live) {
    const nodeId = ids.get(name);
    if (typeof nodeId !== "string") continue;
    addedNodes.push({
      id: nodeId,
      label: name,
      type: "OntologyTypeGroup",
      type_node_kind: "type",
      type_name: name,
      group: name,
    });
  }
  const addedEdges = [];
  for (const node of baseNodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const name = typeOf?.(node);
    if (typeof name !== "string" || !live.has(name)) continue;
    const nodeId = ids.get(name);
    if (typeof nodeId !== "string") continue;
    addedEdges.push({
      source: nodeId,
      target: id,
      relation: "has_member",
      structural: true,
      type_edge_kind: "membership",
    });
  }
  return {
    nodes: [...baseNodes, ...addedNodes],
    links: [...baseEdges, ...addedEdges],
    idByKey: ids,
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
  };
}
