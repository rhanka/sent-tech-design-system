// MIT · Studio port faea9376c
import { DEFAULT_LAYOUT_ID, GRID_LAYOUT_ID, METRO_LAYOUT_ID, RADIAL_LAYOUT_ID, resolveLayout, TYPED_LAYER_LAYOUT_ID } from "../index.js";
import { clampUnit } from "./density.js";

export function interpolateMergePositions(payload, mergePair, progress) {
  const graph = payload?.renderGraph;
  if (!graph || !mergePair?.from || !mergePair?.into) return null;
  const nodeIndexById =
    payload.nodeIndexById ?? new Map((graph.nodeIds ?? []).map((id, index) => [id, index]));
  const fromIndex = nodeIndexById.get(mergePair.from);
  const intoIndex = nodeIndexById.get(mergePair.into);
  if (!Number.isInteger(fromIndex) || !Number.isInteger(intoIndex)) return null;
  const positions = new Float32Array(graph.positions);
  const fromOffset = fromIndex * 2;
  const intoOffset = intoIndex * 2;
  const t = clampUnit(progress);
  const fromX = graph.positions[fromOffset] ?? 0;
  const fromY = graph.positions[fromOffset + 1] ?? 0;
  const intoX = graph.positions[intoOffset] ?? 0;
  const intoY = graph.positions[intoOffset + 1] ?? 0;
  positions[fromOffset] = fromX + (intoX - fromX) * t;
  positions[fromOffset + 1] = fromY + (intoY - fromY) * t;
  return positions;
}
export const LAYOUT_MODE_FORCE = "force";
export const LAYOUT_MODE_LAYERS = "layers";
export const LAYOUT_MODE_RADIAL = "radial";
export const LAYOUT_MODE_GRID = "grid";
export const LAYOUT_MODE_METRO = "metro";
export const LAYOUT_MODES = [
  { id: LAYOUT_MODE_FORCE, label: "Force", registryId: DEFAULT_LAYOUT_ID },
  { id: LAYOUT_MODE_RADIAL, label: "Radial", registryId: RADIAL_LAYOUT_ID },
  { id: LAYOUT_MODE_LAYERS, label: "Layers", registryId: TYPED_LAYER_LAYOUT_ID },
  { id: LAYOUT_MODE_GRID, label: "Grid", registryId: GRID_LAYOUT_ID },
  { id: LAYOUT_MODE_METRO, label: "Metro", registryId: METRO_LAYOUT_ID },
];
export function nodeTypesForPayload(payload) {
  const graph = payload?.renderGraph;
  const ids = graph?.nodeIds ?? [];
  const types = new Array(ids.length);
  for (let i = 0; i < ids.length; i += 1) {
    const node = payload?.nodeById?.get(ids[i]);
    types[i] = node?.node_type ?? null;
  }
  return types;
}

export function computeLayoutBuffer(payload, mode, { forceBuffer = null } = {}) {
  const graph = payload?.renderGraph;
  if (!graph) return null;
  const floatCount = (graph.nodeIds?.length ?? 0) * 2;
  if (mode === LAYOUT_MODE_LAYERS) {
    const nodeTypes = nodeTypesForPayload(payload);
    return resolveLayout(TYPED_LAYER_LAYOUT_ID)(graph, { nodeTypes });
  }
  if (mode === LAYOUT_MODE_RADIAL) {
    return resolveLayout(RADIAL_LAYOUT_ID)(graph, { nodeTypes: nodeTypesForPayload(payload) });
  }
  if (mode === LAYOUT_MODE_GRID) {
    return resolveLayout(GRID_LAYOUT_ID)(graph, { nodeTypes: nodeTypesForPayload(payload) });
  }
  if (mode === LAYOUT_MODE_METRO) {
    return resolveLayout(METRO_LAYOUT_ID)(graph, { nodeTypes: nodeTypesForPayload(payload) });
  }
  if (forceBuffer && forceBuffer.length === floatCount) {
    return new Float32Array(forceBuffer);
  }
  return resolveLayout(DEFAULT_LAYOUT_ID)(graph);
}

export function morphPositions(bufA, bufB, t, out = null) {
  if (!bufA || !bufB) return null;
  const len = Math.min(bufA.length, bufB.length);
  const result = out && out.length >= len ? out : new Float32Array(len);
  const progress = clampUnit(t);
  for (let i = 0; i < len; i += 1) {
    const a = bufA[i] ?? 0;
    const b = bufB[i] ?? 0;
    result[i] = a + (b - a) * progress;
  }
  return result;
}
