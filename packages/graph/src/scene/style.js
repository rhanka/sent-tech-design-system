// MIT · Studio port faea9376c
import { relationEdgeLanes } from "./studio-edge-lanes.js";
import { buildRenderGraphBuffers, buildStyleBuffers } from "../index.js";
import { DEFAULT_EDGE_CURVATURE, COLOR_BY_FOLDER, COLOR_BY_LAYER, COLOR_BY_CHURN, EDGE_ALPHA_DENSE, EDGE_ALPHA_MODES, densityScale, defaultEdgeOpacityFor, clampUnit } from "./density.js";
import { colorForGroup } from "./color.js";
import { colorForChurn, nodeDegreeFallback } from "./heat.js";
import { buildEdgeAlphaShape, normalizedChurnById } from "./opacity.js";
import { positionForNode, nodeSize, edgeWidth, isBoxShape, rendererShapeForNode, DEFAULT_LABEL_MAX_CHARS, truncateLabel, selectPrincipalHubLabels, computeDegreesByIndex } from "./labels.js";
import { buildConnectedDimStyle } from "./dim.js";

export function buildGraphRendererPayload(scene, options = {}) {
  const selectedIds = new Set(options.selectedIds ?? []);
  const focusId = options.focusId ?? null;
  const hoveredNodeId = options.hoveredNodeId ?? null;
  const requestedRadius = options.nodeRadius ?? 3;
  const labelMaxChars = Number.isFinite(options.labelMaxChars)
    ? options.labelMaxChars
    : DEFAULT_LABEL_MAX_CHARS;
  const labelZoom = Number.isFinite(options.zoom) ? options.zoom : 0;
  const colorBy =
    options.colorBy === COLOR_BY_LAYER
      ? COLOR_BY_LAYER
      : options.colorBy === COLOR_BY_CHURN
        ? COLOR_BY_CHURN
        : COLOR_BY_FOLDER;
  const edgeCurvature = options.curvedLinks === false ? 0 : DEFAULT_EDGE_CURVATURE;
  const edgeAlphaMode = EDGE_ALPHA_MODES.includes(options.edgeAlphaMode)
    ? options.edgeAlphaMode
    : EDGE_ALPHA_DENSE;
  const sceneNodes = scene?.nodes ?? [];
  const sceneEdges = scene?.edges ?? [];
  const edgeOpacity = Number.isFinite(options.edgeOpacity)
    ? clampUnit(options.edgeOpacity)
    : defaultEdgeOpacityFor(sceneEdges.length);
  const edgeBaseAlpha = Math.round(255 * edgeOpacity);
  const degreeById = nodeDegreeFallback(sceneNodes, sceneEdges, scene?.multigraph === true);
  const edgeCountById = new Map(sceneNodes.map(node => [node.id, 0]));
  for (const edge of sceneEdges) {
    if (edgeCountById.has(edge.source)) edgeCountById.set(edge.source, edgeCountById.get(edge.source) + 1);
    if ((edge.target !== edge.source) && edgeCountById.has(edge.target)) edgeCountById.set(edge.target, edgeCountById.get(edge.target) + 1);
  }
  const churnById =
    colorBy === COLOR_BY_CHURN ? normalizedChurnById(sceneNodes, sceneEdges, degreeById) : null;
  const nodeRadius = requestedRadius * densityScale(sceneNodes.length);
  const nodes = sceneNodes.map((node, index) => {
    const position = positionForNode(node, index, sceneNodes.length);
    const focused = node.id === focusId;
    const selected = focused || selectedIds.has(node.id);
    const nodeType = node.node_type ?? node.type ?? null;
    const colorKey = colorBy === COLOR_BY_LAYER ? nodeType : node.group;
    const baseColor =
      colorBy === COLOR_BY_CHURN ? colorForChurn(churnById?.get(node.id) ?? 0, options.low, options.high) : colorForGroup(colorKey, options.palette);
    return {
      id: node.id,
      label: node.label ?? node.id,
      node_type: nodeType,
      x: position.x,
      y: position.y,
      fixed: position.fixed,
      shape: rendererShapeForNode(node, options.profile),
      fill: node.fill,
      border: node.border,
      forceBoxLabel: node.forceBoxLabel === true,
      size: nodeSize(node, nodeRadius, selected, focused),
      color: baseColor,
    };
  });
  const lanes = relationEdgeLanes(sceneEdges, edgeCurvature);
  const edges = sceneEdges.map((edge, index) => {
    return {
      source: edge.source,
      target: edge.target,
      relation: edge.relation,
      label: edge.relation,
      weak: edge.weak === true,
      emphasis: edge.emphasis === true,
      width: edgeWidth(edge),
      color: [...(options.edgeColor ?? [0, 0, 0]).slice(0, 3), edgeBaseAlpha],
      dash: edge.dash ?? (edge.weak ? "dotted" : "solid"),
      curvature: lanes[index],
    };
  });
  const input = { nodes, edges };
  const renderGraph = buildRenderGraphBuffers(input);
  const baseStyle = buildStyleBuffers(input, renderGraph, {
    node: { size: nodeRadius },
    edge: { width: 1, color: [...(options.edgeColor ?? [0, 0, 0]).slice(0, 3), edgeBaseAlpha], dash: "solid", curvature: edgeCurvature },
  });
  baseStyle.edgeAlphaShape = buildEdgeAlphaShape(renderGraph, edgeCountById, edgeAlphaMode);
  const nodeIndexById = new Map(nodes.map((node, index) => [node.id, index]));
  if (baseStyle.nodeLabels) {
    for (const node of nodes) {
      if (!isBoxShape(node.shape)) continue;
      const index = nodeIndexById.get(node.id);
      if (!Number.isInteger(index)) continue;
      const forced = node.forceBoxLabel === true;
      const existing = baseStyle.nodeLabels[index];
      const hasExisting = typeof existing === "string" && existing.length > 0;
      if (!forced && !hasExisting) continue;
      const source = forced ? (node.label || String(node.id)) : existing;
      baseStyle.nodeLabels[index] = truncateLabel(source, labelMaxChars);
    }
  }
  if (baseStyle.nodeLabels) {
    const degreesByIndex = computeDegreesByIndex(renderGraph, scene?.multigraph === true);
    const hubs = [];
    for (const node of nodes) {
      if (node.forceBoxLabel === true) continue;
      const index = nodeIndexById.get(node.id);
      if (!Number.isInteger(index)) continue;
      const label = baseStyle.nodeLabels[index];
      if (typeof label === "string" && label.length > 0) {
        hubs.push({ index, degree: degreesByIndex[index] ?? 0 });
      }
    }
    if (hubs.length > 0) {
      const keep = selectPrincipalHubLabels(hubs, labelZoom);
      for (const hub of hubs) {
        if (!keep.has(hub.index)) baseStyle.nodeLabels[hub.index] = "";
      }
    }
  }
  const renderedEdges = Array.from(renderGraph.edgeInputIndices ?? [], (inputIndex) => edges[inputIndex]);
  const payload = {
    focusColor: options.focusColor,
    renderGraph,
    baseStyle,
    style: baseStyle,
    edges: renderedEdges,
    nodeById: new Map(nodes.map((node) => [node.id, node])),
    nodeIndexById,
    stats: {
      nodeCount: renderGraph.nodeIds.length,
      edgeCount: renderGraph.edges.length / 2,
      droppedEdgeCount: renderGraph.droppedEdges,
    },
  };
  payload.style = buildConnectedDimStyle(payload, { selectedIds, focusId, hoveredNodeId });
  return payload;
}
