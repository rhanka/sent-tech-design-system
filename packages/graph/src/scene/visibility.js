// MIT · Studio port faea9376c
import { nodeType } from "./fields.js";
import { nodeCommunity } from "./indexes.js";
import { buildClassParentIndex } from "./parents.js";
import { splitGroupedKeys } from "./keys.js";

function expandClassIds(classIds, descendantClassIds) {
  const out = new Set();
  for (const id of classIds ?? []) {
    if (typeof id !== "string" || !id) continue;
    out.add(id);
    for (const d of descendantClassIds.get(id) ?? []) out.add(d);
  }
  return out;
}

function refKey(ref) {
  return `${ref?.forestKey}\0${ref?.nodeId}`;
}

export function expandHierarchyRefs(refs, sceneHierarchies) {
  const out = new Set();
  const forests = sceneHierarchies?.hierarchies;
  if (!forests || typeof forests !== "object") return out;
  for (const ref of refs ?? []) {
    const nodesById = forests[ref?.forestKey]?.nodes_by_id;
    if (!nodesById || typeof nodesById !== "object") continue;
    if (!Object.prototype.hasOwnProperty.call(nodesById, ref.nodeId)) continue;
    const stack = [ref.nodeId];
    while (stack.length) {
      const raw = stack.pop();
      if (typeof raw !== "string" || out.has(raw)) continue;
      out.add(raw);
      for (const child of nodesById[raw]?.child_ids ?? []) stack.push(child);
    }
  }
  return out;
}

function nodeOwnership(node, classIdByMemberId) {
  if (node?.community_node_kind === "community") {
    return { community: node.community_key ?? null, type: null, classId: null, registryId: null };
  }
  if (node?.type_node_kind === "type") {
    return { community: null, type: node.type_name ?? null, classId: null, registryId: null };
  }
  if (node?.ontology_node_kind === "class") {
    return {
      community: null,
      type: null,
      classId: typeof node.id === "string" ? node.id : null,
      registryId: null,
    };
  }
  const raw = node?.registry_record_id;
  return {
    community: nodeCommunity(node),
    type: nodeType(node),
    classId: classIdByMemberId.get(node?.id) ?? null,
    registryId: typeof raw === "string" && raw ? raw : null,
  };
}

export function computeDisplayHiddenIds({
  nodes = [],
  hiddenKeys = [],
  soloKeys = [],
  classHierarchies = null,
  sceneHierarchies = null,
} = {}) {
  const hiddenSplit = splitGroupedKeys(hiddenKeys);
  const soloSplit = splitGroupedKeys(soloKeys);
  const soloActive = soloKeys.length > 0;
  if (hiddenKeys.length === 0 && soloKeys.length === 0) return new Set();
  const { classIdByMemberId, descendantClassIds } = buildClassParentIndex(classHierarchies);
  const soloCommunities = new Set(soloSplit.communityKeys);
  const soloTypes = new Set(soloSplit.typeNames);
  const soloClasses = expandClassIds(soloSplit.ontologyClassIds, descendantClassIds);
  const soloRegistryIds = expandHierarchyRefs(soloSplit.hierarchyRefs, sceneHierarchies);
  const effHiddenCommunities = new Set(
    hiddenSplit.communityKeys.filter((k) => !soloActive || !soloCommunities.has(k)),
  );
  const effHiddenTypes = new Set(
    hiddenSplit.typeNames.filter((k) => !soloActive || !soloTypes.has(k)),
  );
  const effHiddenClasses = expandClassIds(
    hiddenSplit.ontologyClassIds.filter(
      (k) => !soloActive || !soloSplit.ontologyClassIds.includes(k),
    ),
    descendantClassIds,
  );
  const soloRefKeys = new Set(soloSplit.hierarchyRefs.map(refKey));
  const effHiddenRegistryIds = expandHierarchyRefs(
    hiddenSplit.hierarchyRefs.filter((r) => !soloActive || !soloRefKeys.has(refKey(r))),
    sceneHierarchies,
  );
  const hiddenIds = new Set();
  for (const node of nodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const own = nodeOwnership(node, classIdByMemberId);
    const suppressed =
      (own.community != null && effHiddenCommunities.has(own.community)) ||
      (own.type != null && effHiddenTypes.has(own.type)) ||
      (own.classId != null && effHiddenClasses.has(own.classId)) ||
      (own.registryId != null && effHiddenRegistryIds.has(own.registryId));
    if (soloActive) {
      const soloed =
        (own.community != null && soloCommunities.has(own.community)) ||
        (own.type != null && soloTypes.has(own.type)) ||
        (own.classId != null && soloClasses.has(own.classId)) ||
        (own.registryId != null && soloRegistryIds.has(own.registryId));
      if (!soloed || suppressed) hiddenIds.add(id);
    } else if (suppressed) {
      hiddenIds.add(id);
    }
  }
  return hiddenIds;
}

export function applyVisibilityToScene(scene, hiddenIds) {
  if (!scene) return scene;
  const hidden = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds ?? []);
  if (hidden.size === 0) return scene;
  const nodes = (scene.nodes ?? []).filter((n) => !hidden.has(n.id));
  const keptIds = new Set(nodes.map((n) => n.id));
  const edges = (scene.edges ?? []).filter(
    (e) => keptIds.has(e.source) && keptIds.has(e.target),
  );
  return {
    ...scene,
    nodes,
    edges,
    stats: {
      ...scene.stats,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      weakEdgeCount: edges.filter((e) => e.weak).length,
    },
  };
}
