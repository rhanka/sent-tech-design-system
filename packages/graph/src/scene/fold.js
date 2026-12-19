// MIT · Studio port faea9376c
import { graphNodeList, graphEdgeList } from "./classes.js";
import { nearestVisibleAncestor, edgeIsWeak, edgeRelation, asArray } from "./parents.js";
import { FOLD_ANCHORS_KEY } from "./anchors.js";

export function applyGroupCollapse(
  graph,
  { parentById = new Map(), collapseTargets = [], descendantsByTarget = new Map() } = {},
) {
  const collapsed = new Set(
    [...(collapseTargets ?? [])].filter((id) => typeof id === "string" && id.length > 0),
  );
  if (collapsed.size === 0) return graph;
  const baseNodes = graphNodeList(graph);
  const baseEdges = graphEdgeList(graph);
  const hidden = new Set();
  for (const targetId of collapsed) {
    for (const descId of descendantsByTarget.get(targetId) ?? []) hidden.add(descId);
  }
  for (const node of baseNodes) {
    const id = node?.id;
    if (typeof id !== "string") continue;
    const leafGroupId = parentById.get(id);
    if (typeof leafGroupId !== "string") continue;
    if (collapsed.has(leafGroupId) || hidden.has(leafGroupId)) hidden.add(id);
  }
  for (const targetId of collapsed) hidden.delete(targetId);
  const visibleIds = new Set();
  for (const node of baseNodes) {
    if (typeof node?.id === "string" && !hidden.has(node.id)) visibleIds.add(node.id);
  }
  const aggregated = new Map();
  const internalCountByTarget = new Map();
  const orderedEdges = [...baseEdges]
    .map((edge, index) => ({ edge, index }))
    .sort((a, b) => {
      const ka = JSON.stringify([a.edge.source, a.edge.target, edgeRelation(a.edge)]);
      const kb = JSON.stringify([b.edge.source, b.edge.target, edgeRelation(b.edge)]);
      return ka < kb ? -1 : ka > kb ? 1 : a.index - b.index;
    });
  for (const { edge } of orderedEdges) {
    const source = nearestVisibleAncestor(edge.source, visibleIds, parentById);
    const target = nearestVisibleAncestor(edge.target, visibleIds, parentById);
    if (source == null || target == null) continue;
    if (source === target) {
      if (collapsed.has(source)) {
        internalCountByTarget.set(source, (internalCountByTarget.get(source) ?? 0) + 1);
      }
      continue;
    }
    const weak = edgeIsWeak(edge);
    const relation = edgeRelation(edge);
    const key = JSON.stringify([source, target, relation, weak ? 1 : 0]);
    const existing = aggregated.get(key);
    if (existing) {
      existing.aggregate_count += 1;
      for (const ref of asArray(edge.evidence_refs)) existing._evidence.add(ref);
      if (!edge.structural) existing._structural = false;
    } else {
      const evidence = new Set(asArray(edge.evidence_refs));
      aggregated.set(key, {
        ...edge,
        source,
        target,
        aggregate_count: 1,
        _evidence: evidence,
        _structural: edge.structural === true,
      });
    }
  }
  const links = [...aggregated.values()].map((agg) => {
    const { _evidence, _structural, ...rest } = agg;
    const out = { ...rest };
    if (_evidence.size > 0) out.evidence_refs = [..._evidence].sort();
    else delete out.evidence_refs;
    if (_structural) out.structural = true;
    else delete out.structural;
    return out;
  });
  links.sort((a, b) => {
    const ka = JSON.stringify([a.source, a.target, edgeRelation(a), edgeIsWeak(a) ? 1 : 0]);
    const kb = JSON.stringify([b.source, b.target, edgeRelation(b), edgeIsWeak(b) ? 1 : 0]);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const hiddenCountByTarget = new Map();
  const foldAnchorById = new Map();
  for (const hiddenId of hidden) {
    let current = parentById.get(hiddenId) ?? null;
    const guard = new Set();
    while (current != null && !guard.has(current)) {
      if (collapsed.has(current)) {
        hiddenCountByTarget.set(current, (hiddenCountByTarget.get(current) ?? 0) + 1);
        foldAnchorById.set(hiddenId, current);
        break;
      }
      guard.add(current);
      current = parentById.get(current) ?? null;
    }
  }
  const nodes = baseNodes
    .filter((node) => typeof node?.id === "string" && visibleIds.has(node.id))
    .map((node) => {
      if (!collapsed.has(node.id)) return node;
      const hiddenCount = hiddenCountByTarget.get(node.id) ?? 0;
      const baseLabel = typeof node.label === "string" && node.label ? node.label : node.id;
      return {
        ...node,
        collapsed: true,
        hidden_node_count: hiddenCount,
        internal_edge_count: internalCountByTarget.get(node.id) ?? 0,
        label: hiddenCount > 0 ? `${baseLabel} (+${hiddenCount})` : baseLabel,
      };
    });
  const result = { ...(graph?.multigraph === true ? { multigraph: true } : {}), nodes, links };
  Object.defineProperty(result, FOLD_ANCHORS_KEY, {
    value: foldAnchorById,
    enumerable: false,
    writable: false,
    configurable: true,
  });
  return result;
}
