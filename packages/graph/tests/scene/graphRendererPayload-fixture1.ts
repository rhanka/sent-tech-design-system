export function labelSetFromPayload(payload, ratio = 0.15) {
  const graph = payload.renderGraph;
  const nodeCount = graph.nodeIds.length;
  const degrees = new Array(nodeCount).fill(0);
  const edgeCount = graph.edges.length / 2;
  for (let e = 0; e < edgeCount; e += 1) {
    degrees[graph.edges[e * 2]] += 1;
    degrees[graph.edges[e * 2 + 1]] += 1;
  }
  const max = Math.max(1, ...degrees);
  const threshold = ratio * max;
  const ids = [];
  for (let i = 0; i < nodeCount; i += 1) {
    if (degrees[i] >= threshold && degrees[i] > 0) ids.push(graph.nodeIds[i]);
  }
  return ids;
}

export function makeTriangleScene() {
  return {
    nodes: [
      { id: "a", label: "Alpha", x: 0, y: 0, weight: 1, group: "G1" },
      { id: "b", label: "Beta", x: 100, y: 0, weight: 1, group: "G1" },
      { id: "c", label: "Gamma", x: 50, y: 80, weight: 1, group: "G2" },
      { id: "d", label: "Delta", x: -50, y: 80, weight: 1, group: "G2" },
    ],
    edges: [
      { source: "a", target: "b", relation: "links" },
      { source: "a", target: "c", relation: "links" },
      { source: "b", target: "d", relation: "links" },
    ],
    stats: { nodeCount: 4, edgeCount: 3, communityCount: 2 },
  };
}
