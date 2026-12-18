// MIT · Studio port faea9376c
import { shapeForType } from "./shape.js";
import { finite } from "./density.js";

export function positionForNode(node, index, total) {
  if (finite(node.x) && finite(node.y)) return { x: node.x, y: node.y, fixed: node.fixed === true };
  if (finite(node.fx) && finite(node.fy)) return { x: node.fx, y: node.fy, fixed: true };
  const count = Math.max(1, total);
  const angle = (Math.PI * 2 * index) / count;
  const radius = 90 + Math.sqrt(count) * 18;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    fixed: false,
  };
}

export function nodeSize(node, baseRadius, selected, focused) {
  const weight = finite(node.weight) && node.weight > 0 ? node.weight : 1;
  const base = baseRadius * Math.sqrt(weight);
  if (focused) return base * 1.85;
  if (selected) return base * 1.45;
  return base;
}

export function edgeWidth(edge) {
  if (finite(edge.width) && edge.width > 0) return edge.width;
  if (edge.emphasis) return 2.5;
  if (edge.weak) return 0.75;
  return 1;
}

export function isBoxShape(shape) {
  const value = String(shape ?? "").toLowerCase();
  return value === "box" || value === "roundedbox";
}
const SYNTHETIC_GROUP_FIELDS = [
  "community_node_kind",
  "type_node_kind",
  "ontology_node_kind",
];
function isSyntheticGroupNode(node) {
  return SYNTHETIC_GROUP_FIELDS.some((field) => node?.[field] != null);
}

export function rendererShapeForNode(node, profile) {
  const bakedShape = node?.shape ?? "dot";
  if (isSyntheticGroupNode(node) || isBoxShape(bakedShape)) return bakedShape;
  const type = node?.type ?? node?.type_name;
  if (typeof type !== "string" || type.trim() === "") return bakedShape;
  if (!profile && node.shape) return bakedShape;
  return shapeForType({ type }, profile) || bakedShape;
}
export const DEFAULT_LABEL_MAX_CHARS = 22;
export function truncateLabel(label, maxChars = DEFAULT_LABEL_MAX_CHARS) {
  const text = String(label ?? "");
  if (!Number.isFinite(maxChars) || maxChars <= 0) return text;
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars).replace(/\s+$/u, "") + "…";
}
export const MAX_PRINCIPAL_HUB_LABELS = 5;
export const LABEL_ZOOM_THRESHOLD = 1;
export function selectPrincipalHubLabels(
  hubs,
  zoom,
  { k = MAX_PRINCIPAL_HUB_LABELS, zoomThreshold = LABEL_ZOOM_THRESHOLD } = {},
) {
  const keep = new Set();
  if (!Array.isArray(hubs) || hubs.length === 0) return keep;
  if (Number.isFinite(zoom) && zoom > zoomThreshold) {
    for (const hub of hubs) keep.add(hub.index);
    return keep;
  }
  const ranked = [...hubs].sort((a, b) => b.degree - a.degree || a.index - b.index);
  const limit = Math.min(Number.isFinite(k) && k > 0 ? k : 0, ranked.length);
  for (let i = 0; i < limit; i += 1) keep.add(ranked[i].index);
  return keep;
}

export function computeDegreesByIndex(graph, multigraph = false) {
  const count = graph?.nodeIds?.length ?? 0;
  const neighbors = Array.from({ length: count }, () => new Set());
  const edges = graph?.edges ?? [];
  for (let i = 0; i + 1 < edges.length; i += 2) {
    const source = edges[i], target = edges[i + 1];
    if (!Number.isInteger(source) || !Number.isInteger(target) || source < 0 || target < 0 || source >= count || target >= count) continue;
    neighbors[source].add(target);
    neighbors[target].add(source);
  }
  return Uint32Array.from(neighbors, adjacent => adjacent.size);
}
