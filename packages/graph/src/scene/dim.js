// MIT · Studio port faea9376c
import { DIM_ALPHA, EDGE_DIM_ALPHA, EDGE_HALO_ALPHA, EDGE_HALO_WIDTH_SCALE, EDGE_HALO_TINT } from "./density.js";

export function cloneStyle(style) {
  return {
    nodeSizes: new Float32Array(style.nodeSizes),
    nodeColors: new Uint8Array(style.nodeColors),
    nodeShapes: new Uint8Array(style.nodeShapes),
    haloMask: style.haloMask ? new Uint8Array(style.haloMask) : undefined,
    haloColor: style.haloColor ? new Uint8Array(style.haloColor) : undefined,
    nodeLabels: style.nodeLabels ? [...style.nodeLabels] : undefined,
    nodeFills: style.nodeFills ? new Uint8Array(style.nodeFills) : undefined,
    nodeBorders: style.nodeBorders ? new Uint8Array(style.nodeBorders) : undefined,
    edgeWidths: new Float32Array(style.edgeWidths),
    edgeColors: new Uint8Array(style.edgeColors),
    edgeDash: new Uint8Array(style.edgeDash),
    edgeCurvatures: new Float32Array(style.edgeCurvatures),
    edgeHaloMask: style.edgeHaloMask ? new Uint8Array(style.edgeHaloMask) : undefined,
    edgeAlphaShape: style.edgeAlphaShape ? new Uint8Array(style.edgeAlphaShape) : undefined,
  };
}

export function buildConnectedDimStyle(payload, options = {}) {
  const graph = payload?.renderGraph;
  const sourceStyle = payload?.baseStyle ?? payload?.style;
  if (!graph || !sourceStyle) return payload?.style ?? null;
  const style = cloneStyle(sourceStyle);
  const selectedIds = new Set(options.selectedIds ?? []);
  const focusId = options.focusId ?? null;
  const hoveredNodeId = options.hoveredNodeId ?? null;
  const activeFocusIds = new Set([...selectedIds, focusId, hoveredNodeId].filter(Boolean));
  if (activeFocusIds.size === 0) return style;
  const neighbourSet = new Set(activeFocusIds);
  const edgeCount = graph.edges.length / 2;
  for (let e = 0; e < edgeCount; e++) {
    const srcIdx = graph.edges[e * 2];
    const tgtIdx = graph.edges[e * 2 + 1];
    const srcId = graph.nodeIds[srcIdx];
    const tgtId = graph.nodeIds[tgtIdx];
    if (activeFocusIds.has(srcId)) neighbourSet.add(tgtId);
    if (activeFocusIds.has(tgtId)) neighbourSet.add(srcId);
  }
  for (let i = 0; i < graph.nodeIds.length; i++) {
    const id = graph.nodeIds[i];
    if (!neighbourSet.has(id)) {
      style.nodeColors[i * 4 + 3] = DIM_ALPHA;
    }
  }
  const haloColor = options.focusColor ?? payload.focusColor ?? style.nodeColors.slice(0, 4);
  style.haloMask = new Uint8Array(graph.nodeIds.length);
  style.haloColor = new Uint8Array(haloColor);
  for (let i = 0; i < graph.nodeIds.length; i++) {
    if (neighbourSet.has(graph.nodeIds[i])) style.haloMask[i] = 1;
  }
  style.edgeHaloMask = new Uint8Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const srcIdx = graph.edges[e * 2];
    const tgtIdx = graph.edges[e * 2 + 1];
    const srcId = graph.nodeIds[srcIdx];
    const tgtId = graph.nodeIds[tgtIdx];
    const isIncident = activeFocusIds.has(srcId) || activeFocusIds.has(tgtId);
    if (isIncident) {
      style.edgeHaloMask[e] = 1;
      const offset = e * 4;
      style.edgeWidths[e] = (style.edgeWidths[e] ?? 1) * EDGE_HALO_WIDTH_SCALE;
      for (let channel = 0; channel < 3; channel += 1) {
        const existing = style.edgeColors[offset + channel] ?? 0;
        style.edgeColors[offset + channel] = Math.round(
          existing * (1 - EDGE_HALO_TINT) + haloColor[channel] * EDGE_HALO_TINT,
        );
      }
      style.edgeColors[offset + 3] = Math.max(style.edgeColors[offset + 3] ?? 0, EDGE_HALO_ALPHA);
    } else {
      style.edgeColors[e * 4 + 3] = EDGE_DIM_ALPHA;
    }
  }
  return style;
}
