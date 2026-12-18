// MIT · Studio port faea9376c
import { EDGE_BASE_OPACITY, EDGE_MIN_OPACITY, EDGE_BASE_ALPHA, EDGE_DENSITY_START_DEGREE, EDGE_DENSITY_FULL_DEGREE, EDGE_ALPHA_INVERSE, EDGE_ALPHA_MID, EDGE_ALPHA_FLAT, EDGE_ALPHA_FLOOR, clampUnit } from "./density.js";
import { explicitChurnValue, nodeDegreeFallback } from "./heat.js";

export function edgeBaseAlphaForDegree(degree) {
  const endpointDegree = Number.isFinite(degree) ? Math.max(0, degree) : 0;
  if (endpointDegree <= EDGE_DENSITY_START_DEGREE) return EDGE_BASE_ALPHA;
  const range = Math.log2(EDGE_DENSITY_FULL_DEGREE / EDGE_DENSITY_START_DEGREE);
  const density = clampUnit(
    Math.log2(endpointDegree / EDGE_DENSITY_START_DEGREE) / range,
  );
  const opacity = EDGE_BASE_OPACITY - density * (EDGE_BASE_OPACITY - EDGE_MIN_OPACITY);
  return Math.round(255 * opacity);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function edgeDensityForDegree(degree) {
  const d = Number.isFinite(degree) ? Math.max(0, degree) : 0;
  const range = Math.log2(EDGE_DENSITY_FULL_DEGREE / EDGE_DENSITY_START_DEGREE);
  return clampUnit(
    Math.log2(Math.max(d, EDGE_DENSITY_START_DEGREE) / EDGE_DENSITY_START_DEGREE) / range,
  );
}

export function edgeAlphaShapeFor(mode, d0, d1) {
  const F = EDGE_ALPHA_FLOOR;
  if (mode === EDGE_ALPHA_FLAT) return [255, 255, 255];
  if (mode === EDGE_ALPHA_MID) {
    return [255, Math.round(255 * F), 255];
  }
  let m0;
  let m1;
  if (mode === EDGE_ALPHA_INVERSE) {
    m0 = Math.round(255 * lerp(F, 1, d0));
    m1 = Math.round(255 * lerp(F, 1, d1));
  } else {
    m0 = Math.round(255 * lerp(1, F, d0));
    m1 = Math.round(255 * lerp(1, F, d1));
  }
  return [m0, Math.round((m0 + m1) / 2), m1];
}

export function buildEdgeAlphaShape(renderGraph, edgeCountById, mode) {
  const edgeCount = (renderGraph?.edges?.length ?? 0) / 2;
  const shape = new Uint8Array(edgeCount * 3);
  for (let e = 0; e < edgeCount; e += 1) {
    const srcIdx = renderGraph.edges[e * 2];
    const tgtIdx = renderGraph.edges[e * 2 + 1];
    const srcId = renderGraph.nodeIds[srcIdx];
    const tgtId = renderGraph.nodeIds[tgtIdx];
    const d0 = edgeDensityForDegree(edgeCountById.get(srcId) ?? 0);
    const d1 = edgeDensityForDegree(edgeCountById.get(tgtId) ?? 0);
    const [m0, mMid, m1] = edgeAlphaShapeFor(mode, d0, d1);
    shape[e * 3] = m0;
    shape[e * 3 + 1] = mMid;
    shape[e * 3 + 2] = m1;
  }
  return shape;
}

export function normalizedChurnById(
  sceneNodes,
  sceneEdges,
  degree = nodeDegreeFallback(sceneNodes, sceneEdges),
) {
  const raw = new Map();
  for (const node of sceneNodes) {
    raw.set(node.id, explicitChurnValue(node) ?? degree.get(node.id) ?? 0);
  }
  let max = 0;
  for (const v of raw.values()) if (v > max) max = v;
  const normalized = new Map();
  for (const [id, value] of raw) normalized.set(id, max > 0 ? value / max : 0);
  return normalized;
}
