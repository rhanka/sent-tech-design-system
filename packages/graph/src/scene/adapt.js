// MIT · Studio port faea9376c
import { closedTemporalBounds, closedTemporalProjectionMetadata } from "./temporal-interval.js";
import { graphEdges, graphNodes, displayValue, finiteNumber, copyOwnFields, NODE_PROFILE_FIELDS, EDGE_PROFILE_FIELDS, nodeLabel, nodeType, nodeGroup } from "./fields.js";
import { dashForRelation, shapeForType, variantForType } from "./shape.js";
import { isStrongEdge, computeDegrees, LABEL_DEGREE_FRACTION, computeGodClass, weightForDegree, isBoxSceneShape } from "./degree.js";
import { communityStats } from "./communities.js";
import { attachForceLayout } from "./placement.js";

export function buildScene(graph, options = {}) {
  const { showWeakLinks = true } = options;
  const rawNodes = graphNodes(graph);
  const rawEdges = graphEdges(graph);
  const nodeIds = new Set(rawNodes.map((n) => n.id));
  let edges = rawEdges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));
  if (!showWeakLinks) edges = edges.filter(isStrongEdge);
  const degree = computeDegrees(rawNodes, edges, graph?.multigraph === true);
  const maxDegree = degree.size > 0 ? Math.max(...degree.values()) : 1;
  const godClass = computeGodClass(rawNodes, degree, maxDegree, options.profile?.hubTypes);
  const hubDegreeThreshold = LABEL_DEGREE_FRACTION * maxDegree;
  const finalShapes = rawNodes.map((node) => {
    const isGodClassHub =
      godClass !== null &&
      nodeType(node) === godClass &&
      (degree.get(node.id) ?? 0) >= hubDegreeThreshold;
    return isGodClassHub ? "roundedbox" : shapeForType(node, options.profile);
  });
  let sizedMaxDegree = 0;
  rawNodes.forEach((node, index) => {
    if (isBoxSceneShape(finalShapes[index])) return;
    const deg = degree.get(node.id) ?? 0;
    if (deg > sizedMaxDegree) sizedMaxDegree = deg;
  });
  const nodes = rawNodes.map((node, index) => {
    const group = nodeGroup(node);
    const type = nodeType(node);
    const x = finiteNumber(node?.x) ? node.x : finiteNumber(node?.fx) ? node.fx : undefined;
    const y = finiteNumber(node?.y) ? node.y : finiteNumber(node?.fy) ? node.fy : undefined;
    const variant = variantForType(node, options.profile);
    const out = {
      id: node.id,
      label: nodeLabel(node),
      weight: weightForDegree(degree.get(node.id) ?? 0, maxDegree, sizedMaxDegree),
      shape: finalShapes[index],
    };
    if (variant.fill && variant.fill !== "solid") out.fill = variant.fill;
    if (variant.border && variant.border !== "normal") out.border = variant.border;
    if (group !== undefined) out.group = group;
    if (type) out.type = type;
    copyOwnFields(node, out, NODE_PROFILE_FIELDS);
    if (x !== undefined) out.x = x;
    if (y !== undefined) out.y = y;
    if (finiteNumber(node?.fx)) out.fx = node.fx;
    if (finiteNumber(node?.fy)) out.fy = node.fy;
    if (typeof node?.fixed === "boolean") out.fixed = node.fixed;
    return out;
  });
  const sceneEdges = edges.map((edge) => {
    const out = { source: edge.source, target: edge.target };
    const relation = displayValue(edge.relation) ?? displayValue(edge.relation_type);
    if (relation) {
      out.relation = relation;
      const dash = dashForRelation(relation, options.profile);
      if (dash) out.dash = dash;
    }
    const relationType = displayValue(edge.relation_type);
    if (relationType) out.relation_type = relationType;
    copyOwnFields(edge, out, EDGE_PROFILE_FIELDS);
    if (!isStrongEdge(edge)) out.weak = true;
    return out;
  });
  const cstats = communityStats(graph, options.palette);
  const scene = {
    ...(graph?.multigraph === true ? { multigraph: true } : {}),
    nodes,
    edges: sceneEdges,
    communityColors: communityColorMap(cstats),
    stats: {
      nodeCount: nodes.length,
      edgeCount: sceneEdges.length,
      weakEdgeCount: sceneEdges.filter((e) => e.weak).length,
      communityCount: cstats.liveCount,
    },
  };
  if ([...nodes, ...sceneEdges].some((element) => closedTemporalBounds(element) !== undefined)) {
    scene.temporal = closedTemporalProjectionMetadata();
  }
  return scene;
}

export function communityColorMap(cstats) {
  const map = Object.create(null);
  for (const c of cstats?.live ?? []) map[c.key] = c.color;
  return map;
}

export function buildWindowScene(windowDoc, options = {}) {
  const scene = buildScene(
    {
      ...(windowDoc?.multigraph === true ? { multigraph: true } : {}),
      nodes: windowDoc?.nodes ?? [],
      links: windowDoc?.edges ?? [],
    },
    options,
  );
  const positioned =
    scene.nodes.length > 0 &&
    scene.nodes.every((n) => finiteNumber(n.x) && finiteNumber(n.y));
  const out = positioned ? scene : attachForceLayout(scene);
  const limit = finiteNumber(windowDoc?.limit) ? windowDoc.limit : out.nodes.length;
  out.paint_window = {
    strategy: windowDoc?.strategy ?? "degree-top-n",
    ...(windowDoc?.layout != null ? { layout: windowDoc.layout } : {}),
    limit,
  };
  out.stats = { ...out.stats, windowed: true, windowLimit: limit };
  return out;
}
