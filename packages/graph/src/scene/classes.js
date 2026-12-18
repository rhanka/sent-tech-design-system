// MIT · Studio port faea9376c


const CLASS_ID_PREFIX = "class:";
const COMMUNITY_ID_PREFIX = "community-node:";
export const TYPE_ID_PREFIX = "type-node:";
export function communityNodeId(key) {
  return `${COMMUNITY_ID_PREFIX}${key}`;
}

export function mintCommunityNodeIds(liveKeys, existingIds) {
  const idByKey = new Map();
  const taken = new Set(existingIds);
  for (const key of liveKeys) {
    if (typeof key !== "string" || key.length === 0 || idByKey.has(key)) continue;
    let id = communityNodeId(key);
    let salt = 1;
    while (taken.has(id)) {
      id = `${communityNodeId(key)}#${salt}`;
      salt += 1;
    }
    taken.add(id);
    idByKey.set(key, id);
  }
  return idByKey;
}

export function graphNodeList(graph) {
  return graph?.nodes ?? [];
}

export function graphEdgeList(graph) {
  return graph?.edges ?? graph?.links ?? [];
}

function isLeafClass(entry) {
  return Array.isArray(entry?.member_node_types) && entry.member_node_types.length > 0;
}

export function injectOntologyClassNodes(graph, classHierarchies, { levels = "leaf" } = {}) {
  const hierarchies = classHierarchies?.hierarchies;
  if (!hierarchies || typeof hierarchies !== "object") return graph;
  const baseNodes = graphNodeList(graph);
  const baseEdges = graphEdgeList(graph);
  const entityIds = new Set(baseNodes.map((n) => n.id));
  const nodeIds = new Set(entityIds);
  const edgeKeys = new Set(
    baseEdges.map((e) => JSON.stringify([e.source, e.target, e.relation ?? e.relation_type ?? ""])),
  );
  const addedNodes = [];
  const addedEdges = [];
  const all = levels === "all";
  function pushEdge(source, target, relation, ontologyEdgeKind) {
    const key = JSON.stringify([source, target, relation]);
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    addedEdges.push({
      source,
      target,
      relation,
      structural: true,
      ontology_edge_kind: ontologyEdgeKind,
    });
  }
  for (const hierarchy of Object.values(hierarchies)) {
    const classesById = hierarchy?.classes_by_id;
    if (!classesById || typeof classesById !== "object") continue;
    for (const entry of Object.values(classesById)) {
      const id = typeof entry?.id === "string" ? entry.id : null;
      if (!id) continue;
      const leaf = isLeafClass(entry);
      if (!all && !leaf) continue;
      if (!nodeIds.has(id)) {
        nodeIds.add(id);
        const name = id.startsWith(CLASS_ID_PREFIX) ? id.slice(CLASS_ID_PREFIX.length) : id;
        addedNodes.push({
          id,
          label: typeof entry.label === "string" && entry.label ? entry.label : name,
          type: "OntologyClass",
          ontology_node_kind: "class",
          ontology_class_id: name,
          level: typeof entry.level === "number" ? entry.level : 0,
        });
      }
      if (leaf && Array.isArray(entry.member_ids)) {
        for (const memberId of entry.member_ids) {
          if (entityIds.has(memberId)) pushEdge(id, memberId, "has_instance", "membership");
        }
      }
    }
    if (all) {
      for (const entry of Object.values(classesById)) {
        const id = typeof entry?.id === "string" ? entry.id : null;
        if (!id || !Array.isArray(entry.child_ids)) continue;
        for (const childId of entry.child_ids) {
          if (nodeIds.has(childId)) pushEdge(id, childId, "subclass_of", "subclass");
        }
      }
    }
  }
  if (addedNodes.length === 0 && addedEdges.length === 0) return graph;
  return {
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
    nodes: [...baseNodes, ...addedNodes],
    links: [...baseEdges, ...addedEdges],
  };
}
