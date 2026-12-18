// MIT · Studio port faea9376c
import { injectOntologyClassNodes } from "./classes.js";
import { buildClassParentIndex } from "./parents.js";
import { applyGroupCollapse } from "./fold.js";
import { buildCommunityParentIndex, injectCommunityNodes } from "./communityNodes.js";
import { buildTypeParentIndex, injectTypeNodes } from "./typeNodes.js";
import { splitGroupedKeys } from "./keys.js";

export function buildHierarchyCollapseIndex(graph, sceneHierarchies, refs = []) {
  const parentById = new Map();
  const descendantsByTarget = new Map();
  const collapseTargets = [];
  const forests = sceneHierarchies?.hierarchies;
  if (!forests || typeof forests !== "object" || refs.length === 0) {
    return { parentById, descendantsByTarget, collapseTargets };
  }
  const sceneIdByRaw = new Map();
  for (const node of graph?.nodes ?? []) {
    const raw = node?.registry_record_id;
    if (typeof raw === "string" && raw && !sceneIdByRaw.has(raw)) sceneIdByRaw.set(raw, node.id);
  }
  for (const ref of refs) {
    const nodesById = forests[ref?.forestKey]?.nodes_by_id;
    if (!nodesById || typeof nodesById !== "object") continue;
    if (!Object.prototype.hasOwnProperty.call(nodesById, ref.nodeId)) continue;
    const targetId = sceneIdByRaw.get(ref.nodeId);
    if (typeof targetId !== "string") continue;
    const descendants = descendantsByTarget.get(targetId) ?? new Set();
    const stack = [ref.nodeId];
    const seen = new Set();
    while (stack.length) {
      const raw = stack.pop();
      if (typeof raw !== "string" || seen.has(raw)) continue;
      seen.add(raw);
      const parentSceneId = sceneIdByRaw.get(raw);
      for (const child of nodesById[raw]?.child_ids ?? []) {
        const childSceneId = sceneIdByRaw.get(child);
        if (typeof childSceneId === "string" && typeof parentSceneId === "string") {
          if (!parentById.has(childSceneId)) parentById.set(childSceneId, parentSceneId);
          descendants.add(childSceneId);
        }
        stack.push(child);
      }
    }
    descendants.delete(targetId);
    descendantsByTarget.set(targetId, descendants);
    collapseTargets.push(targetId);
  }
  return { parentById, descendantsByTarget, collapseTargets };
}

export function computeGroupedGraph({
  graph,
  classHierarchies = null,
  sceneHierarchies = null,
  communityCtx = null,
  typeCtx = null,
  grouped = [],
} = {}) {
  const { ontologyClassIds, communityKeys, typeNames, hierarchyRefs } = splitGroupedKeys(grouped);
  const hasOntologyGroup = ontologyClassIds.length > 0;
  const hasCommunityGroup = communityKeys.length > 0;
  const hasTypeGroup = typeNames.length > 0;
  const hasHierarchyGroup = hierarchyRefs.length > 0;
  if (!hasOntologyGroup && !hasCommunityGroup && !hasTypeGroup && !hasHierarchyGroup) return graph;
  let injected = graph;
  const parentById = new Map();
  const descendantsByTarget = new Map();
  const collapseTargets = [];
  if (hasHierarchyGroup && sceneHierarchies?.hierarchies) {
    const hier = buildHierarchyCollapseIndex(injected, sceneHierarchies, hierarchyRefs);
    for (const [k, v] of hier.parentById) parentById.set(k, v);
    for (const [k, v] of hier.descendantsByTarget) descendantsByTarget.set(k, v);
    for (const id of hier.collapseTargets) collapseTargets.push(id);
  }
  if (hasOntologyGroup && classHierarchies?.hierarchies) {
    injected = injectOntologyClassNodes(injected, classHierarchies, { levels: "all" });
    const { parentById: classParents, descendantClassIds } =
      buildClassParentIndex(classHierarchies);
    for (const [k, v] of classParents) if (!parentById.has(k)) parentById.set(k, v);
    for (const [k, v] of descendantClassIds) descendantsByTarget.set(k, v);
    for (const id of ontologyClassIds) collapseTargets.push(id);
  }
  if (hasCommunityGroup && communityCtx) {
    injected = injectCommunityNodes(injected, communityCtx);
    const {
      parentById: commParents,
      descendantsByTarget: commDesc,
      collapseTargetByKey,
    } = buildCommunityParentIndex(injected, communityCtx);
    for (const [k, v] of commParents) {
      if (!parentById.has(k)) parentById.set(k, v);
    }
    for (const [k, v] of commDesc) descendantsByTarget.set(k, v);
    for (const key of communityKeys) {
      const id = collapseTargetByKey(key);
      if (typeof id === "string") collapseTargets.push(id);
    }
  }
  if (hasTypeGroup && typeCtx) {
    injected = injectTypeNodes(injected, typeCtx);
    const {
      parentById: typeParents,
      descendantsByTarget: typeDesc,
      collapseTargetByKey,
    } = buildTypeParentIndex(injected, typeCtx);
    for (const [k, v] of typeParents) {
      if (!parentById.has(k)) parentById.set(k, v);
    }
    for (const [k, v] of typeDesc) descendantsByTarget.set(k, v);
    for (const name of typeNames) {
      const id = collapseTargetByKey(name);
      if (typeof id === "string") collapseTargets.push(id);
    }
  }
  if (collapseTargets.length === 0) return injected;
  return applyGroupCollapse(injected, { parentById, collapseTargets, descendantsByTarget });
}
