// MIT · Studio port faea9376c
import { closedTemporalBounds, isActiveAtClosedTemporalCursor } from "./temporal-interval.js";

function finiteTime(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function sceneTimeRange(scene) {
  if (!scene) return null;
  let min = Infinity;
  let max = -Infinity;
  const scan = (items) => {
    for (const it of items ?? []) {
      const bounds = closedTemporalBounds(it);
      if (!bounds) continue;
      if (bounds.t < min) min = bounds.t;
      const end = bounds.tEnd ?? bounds.t;
      if (end > max) max = end;
    }
  };
  scan(scene.nodes);
  scan(scene.edges);
  return Number.isFinite(min) ? { min, max } : null;
}

export function applyTimeFilter(scene, cursor) {
  if (!scene) return scene;
  const c = finiteTime(cursor);
  if (c === null) return scene;
  const visibleByTime = (element) => isActiveAtClosedTemporalCursor(element, c);
  const nodes = (scene.nodes ?? []).filter((node) => visibleByTime(node));
  const keptIds = new Set(nodes.map((n) => n.id));
  const edges = (scene.edges ?? []).filter(
    (edge) => keptIds.has(edge.source) && keptIds.has(edge.target) && visibleByTime(edge),
  );
  return {
    ...scene,
    nodes,
    edges,
    stats: {
      ...scene.stats,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      weakEdgeCount: edges.filter((e) => e.weak).length,
    },
  };
}
