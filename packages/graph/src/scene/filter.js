// MIT · Studio port faea9376c
import { nodeType } from "./fields.js";
import { shapeForType } from "./shape.js";
import { computeDegrees, LABEL_DEGREE_FRACTION, computeGodClass, weightForDegree, isBoxSceneShape } from "./degree.js";

export function applyWeakFilter(scene, showWeak, options = {}) {
  if (!scene) return scene;
  if (showWeak) return scene;
  const rawNodes = scene.nodes ?? [];
  const edges = (scene.edges ?? []).filter((e) => !e.weak);
  const degree = computeDegrees(rawNodes, edges, scene.multigraph === true);
  const maxDegree = degree.size > 0 ? Math.max(...degree.values()) : 1;
  const godClass = computeGodClass(rawNodes, degree, maxDegree, options.profile?.hubTypes);
  const hubDegreeThreshold = LABEL_DEGREE_FRACTION * maxDegree;
  const finalShapes = rawNodes.map((node) => {
    const isGodClassHub =
      godClass !== null &&
      nodeType(node) === godClass &&
      (degree.get(node.id) ?? 0) >= hubDegreeThreshold;
    if (isGodClassHub) return "roundedbox";
    if (
      (node.shape === "roundedbox" || node.shape === "box") &&
      nodeType(node) &&
      shapeForType(node, options.profile) !== node.shape
    ) {
      return shapeForType(node, options.profile);
    }
    return node.shape;
  });
  let sizedMaxDegree = 0;
  rawNodes.forEach((node, index) => {
    if (isBoxSceneShape(finalShapes[index])) return;
    const deg = degree.get(node.id) ?? 0;
    if (deg > sizedMaxDegree) sizedMaxDegree = deg;
  });
  const nodes = rawNodes.map((node, index) => ({
    ...node,
    weight: weightForDegree(degree.get(node.id) ?? 0, maxDegree, sizedMaxDegree),
    shape: finalShapes[index],
  }));
  return {
    ...scene,
    nodes,
    edges,
    stats: {
      ...scene.stats,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      weakEdgeCount: 0,
    },
  };
}
