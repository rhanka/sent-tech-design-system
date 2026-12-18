// MIT · Studio port faea9376c
import { graphEdges, graphNodes, displayValue, nodeLabel, nodeType, compareCodeUnits } from "./fields.js";
import { communityStats } from "./communities.js";

export function indexNodes(graph) {
  const map = new Map();
  for (const node of graphNodes(graph)) map.set(node.id, node);
  return map;
}
const INDEX_CACHE = new WeakMap();
function buildGraphIndex(graph) {
  const byType = new Map();
  const byCommunity = new Map();
  for (const n of graphNodes(graph)) {
    const t = nodeType(n);
    let tb = byType.get(t);
    if (!tb) byType.set(t, (tb = []));
    tb.push({ id: n.id, label: nodeLabel(n) });
    const c = nodeCommunity(n);
    let cb = byCommunity.get(c);
    if (!cb) byCommunity.set(c, (cb = []));
    cb.push({ id: n.id, label: nodeLabel(n) });
  }
  const byLabel = (a, b) => compareCodeUnits(a.label, b.label);
  for (const bucket of byType.values()) bucket.sort(byLabel);
  for (const bucket of byCommunity.values()) bucket.sort(byLabel);
  return { byType, byCommunity, communityStats: null };
}

export function graphIndex(graph) {
  if (!graph) return { byType: new Map(), byCommunity: new Map(), communityStats: null };
  let idx = INDEX_CACHE.get(graph);
  if (!idx) INDEX_CACHE.set(graph, (idx = buildGraphIndex(graph)));
  return idx;
}

export function relationRowsFor(nodeId, graph) {
  const byId = indexNodes(graph);
  const rows = [];
  for (const edge of graphEdges(graph)) {
    if (edge.source === nodeId) {
      rows.push({
        direction: "out",
        relation: displayValue(edge.relation) ?? "related_to",
        otherId: edge.target,
        otherLabel: nodeLabel(byId.get(edge.target)) || edge.target,
      });
    } else if (edge.target === nodeId) {
      rows.push({
        direction: "in",
        relation: displayValue(edge.relation) ?? "related_to",
        otherId: edge.source,
        otherLabel: nodeLabel(byId.get(edge.source)) || edge.source,
      });
    }
  }
  return rows;
}

export function nodeCommunity(node) {
  return (
    displayValue(node?.community_name) ??
    (typeof node?.community === "number" ? `Community ${node.community}` : null)
  );
}

export function nodeSourcePath(node) {
  const file = displayValue(node?.source_file);
  const loc = displayValue(node?.source_location);
  if (!file) return null;
  return loc ? `${file}:${loc}` : file;
}
