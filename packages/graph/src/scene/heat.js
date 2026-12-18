// MIT · Studio port faea9376c
import { clampUnit } from "./density.js";

function hex2(value) {
  return value.toString(16).padStart(2, "0");
}

export function colorForChurn(value, low = [0, 0, 0], high = [255, 255, 255]) {
  const t = clampUnit(value);
  const rgb = low.map((lo, index) => Math.round(lo + (high[index] - lo) * t));
  return `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;
}

export function explicitChurnValue(node) {
  const candidates = [node.churn, node.git_churn, node.activity, node.activity_score, node.change_count];
  for (const value of candidates) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric >= 0) return numeric;
  }
  return null;
}

export function nodeDegreeFallback(sceneNodes, sceneEdges, multigraph = false) {
  const neighbors = new Map(sceneNodes.map((node) => [node.id, new Set()]));
  for (const edge of sceneEdges) {
    neighbors.get(edge.source)?.add(edge.target);
    neighbors.get(edge.target)?.add(edge.source);
  }
  return new Map([...neighbors].map(([id, adjacent]) => [id, adjacent.size]));
}
