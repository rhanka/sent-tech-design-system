// MIT · Studio port faea9376c
import { buildClassParentIndex } from "./parents.js";
import { applyGroupCollapse } from "./fold.js";

export const FOLD_ANCHORS_KEY = Symbol.for("sentropic.foldAnchors");
export function readFoldAnchors(graph) {
  const map = graph?.[FOLD_ANCHORS_KEY];
  return map instanceof Map ? map : new Map();
}

export function applyOntologyCollapse(graph, classHierarchies, { collapsedClassIds = [] } = {}) {
  const collapseTargets = (collapsedClassIds ?? []).filter(
    (id) => typeof id === "string" && id.length > 0,
  );
  if (collapseTargets.length === 0) return graph;
  const { parentById, descendantClassIds } = buildClassParentIndex(classHierarchies);
  return applyGroupCollapse(graph, {
    parentById,
    collapseTargets,
    descendantsByTarget: descendantClassIds,
  });
}
