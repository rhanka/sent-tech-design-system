// MIT · Studio port faea9376c
import { clampUnit } from "./density.js";
import { cloneStyle } from "./dim.js";

export function interpolateMergeStyle(payload, mergePair, progress) {
  const graph = payload?.renderGraph;
  if (!graph || !payload?.style || !mergePair?.from) return payload?.style ?? null;
  const nodeIndexById =
    payload.nodeIndexById ?? new Map((graph.nodeIds ?? []).map((id, index) => [id, index]));
  const fromIndex = nodeIndexById.get(mergePair.from);
  if (!Number.isInteger(fromIndex)) return payload.style;
  const style = cloneStyle(payload.style);
  const alphaScale = 1 - clampUnit(progress);
  const nodeAlphaOffset = fromIndex * 4 + 3;
  style.nodeColors[nodeAlphaOffset] = Math.round((style.nodeColors[nodeAlphaOffset] ?? 255) * alphaScale);
  const edgeCount = graph.edges.length / 2;
  for (let edgeIndex = 0; edgeIndex < edgeCount; edgeIndex += 1) {
    const sourceIndex = graph.edges[edgeIndex * 2];
    const targetIndex = graph.edges[edgeIndex * 2 + 1];
    if (sourceIndex !== fromIndex && targetIndex !== fromIndex) continue;
    const alphaOffset = edgeIndex * 4 + 3;
    style.edgeColors[alphaOffset] = Math.round((style.edgeColors[alphaOffset] ?? 255) * alphaScale);
  }
  return style;
}

export function interpolateGroupFadeStyle(payload, foldingIndices, alphaScale, sizeScale = 1) {
  const graph = payload?.renderGraph;
  if (!graph || !payload?.style) return payload?.style ?? null;
  const set = foldingIndices instanceof Set ? foldingIndices : new Set(foldingIndices ?? []);
  if (set.size === 0) return payload.style;
  const style = cloneStyle(payload.style);
  const a = clampUnit(alphaScale);
  const s = clampUnit(sizeScale);
  for (const index of set) {
    if (!Number.isInteger(index) || index < 0) continue;
    const alphaOffset = index * 4 + 3;
    style.nodeColors[alphaOffset] = Math.round((style.nodeColors[alphaOffset] ?? 255) * a);
    style.nodeSizes[index] = (style.nodeSizes[index] ?? 4) * s;
  }
  const edgeCount = graph.edges.length / 2;
  for (let edgeIndex = 0; edgeIndex < edgeCount; edgeIndex += 1) {
    const sourceIndex = graph.edges[edgeIndex * 2];
    const targetIndex = graph.edges[edgeIndex * 2 + 1];
    if (!set.has(sourceIndex) && !set.has(targetIndex)) continue;
    const alphaOffset = edgeIndex * 4 + 3;
    style.edgeColors[alphaOffset] = Math.round((style.edgeColors[alphaOffset] ?? 255) * a);
  }
  return style;
}
