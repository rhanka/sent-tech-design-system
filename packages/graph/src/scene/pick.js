// MIT · Studio port faea9376c
import { EDGE_CURVE_FACTOR } from "./density.js";

export function findNearestNode(payload, worldX, worldY, maxDistance = 14) {
  const graph = payload?.renderGraph;
  if (!graph) return null;
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestRadius = 0;
  for (let index = 0; index < graph.nodeIds.length; index += 1) {
    const offset = index * 2;
    const dx = (graph.positions[offset] ?? 0) - worldX;
    const dy = (graph.positions[offset + 1] ?? 0) - worldY;
    const distance = Math.hypot(dx, dy);
    const radius = payload.style.nodeSizes[index] ?? 4;
    const threshold = Math.max(maxDistance, radius);
    if (distance <= threshold && distance < bestDistance) {
      best = graph.nodeIds[index];
      bestDistance = distance;
      bestRadius = radius;
    }
  }
  return best === null ? null : { id: best, distance: bestDistance, radius: bestRadius };
}

export function findNearestNodeId(payload, worldX, worldY, maxDistance = 14) {
  return findNearestNode(payload, worldX, worldY, maxDistance)?.id ?? null;
}

function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= Number.EPSILON) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  const x = x1 + dx * t;
  const y = y1 + dy * t;
  return Math.hypot(px - x, py - y);
}

function quadraticPoint(source, control, target, t) {
  const inv = 1 - t;
  return {
    x: inv * inv * source.x + 2 * inv * t * control.x + t * t * target.x,
    y: inv * inv * source.y + 2 * inv * t * control.y + t * t * target.y,
  };
}

function curveControlPoint(source, target, curvature) {
  const midX = (source.x + target.x) / 2;
  const midY = (source.y + target.y) / 2;
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  return {
    x: midX + (-dy / distance) * distance * curvature * EDGE_CURVE_FACTOR,
    y: midY + (dx / distance) * distance * curvature * EDGE_CURVE_FACTOR,
  };
}

function pointToQuadraticDistance(px, py, source, control, target) {
  let best = Number.POSITIVE_INFINITY;
  let previous = source;
  for (let step = 1; step <= 16; step += 1) {
    const current = quadraticPoint(source, control, target, step / 16);
    best = Math.min(best, pointToSegmentDistance(px, py, previous.x, previous.y, current.x, current.y));
    previous = current;
  }
  return best;
}

export function findNearestEdge(payload, worldX, worldY, maxDistance = 10, positions = null) {
  const graph = payload?.renderGraph;
  if (!graph || !payload?.style) return null;
  const currentPositions = positions ?? graph.positions;
  const edgeCount = graph.edges.length / 2;
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let edgeIndex = 0; edgeIndex < edgeCount; edgeIndex += 1) {
    const sourceIndex = graph.edges[edgeIndex * 2];
    const targetIndex = graph.edges[edgeIndex * 2 + 1];
    const source = {
      x: currentPositions[sourceIndex * 2] ?? 0,
      y: currentPositions[sourceIndex * 2 + 1] ?? 0,
    };
    const target = {
      x: currentPositions[targetIndex * 2] ?? 0,
      y: currentPositions[targetIndex * 2 + 1] ?? 0,
    };
    const curvature = payload.style.edgeCurvatures[edgeIndex] ?? 0;
    const distance =
      curvature === 0
        ? pointToSegmentDistance(worldX, worldY, source.x, source.y, target.x, target.y)
        : pointToQuadraticDistance(worldX, worldY, source, curveControlPoint(source, target, curvature), target);
    const threshold = Math.max(maxDistance, (payload.style.edgeWidths[edgeIndex] ?? 1) * 1.5);
    if (distance <= threshold && distance < bestDistance) {
      const edge = payload.edges?.[edgeIndex] ?? null;
      bestDistance = distance;
      best = {
        index: edgeIndex,
        edge,
        distance,
        sourceLabel: payload.nodeById?.get(edge?.source)?.label ?? edge?.source ?? "",
        targetLabel: payload.nodeById?.get(edge?.target)?.label ?? edge?.target ?? "",
      };
    }
  }
  return best;
}
