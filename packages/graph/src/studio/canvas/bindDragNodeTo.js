// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { findNearestNodeId } from "../../scene/index.js";

export function bindDragNodeTo(ctx) {
  function dragNodeTo(worldX, worldY) {
    if (!ctx.renderer || !ctx.payload?.renderGraph || ctx.dragNodeIndex < 0) return;
    const positions = ctx.payload.renderGraph.positions;
    positions[ctx.dragNodeIndex * 2] = worldX;
    positions[ctx.dragNodeIndex * 2 + 1] = worldY;
    if (ctx.draggingNodeId) ctx.draggedPositions.set(ctx.draggingNodeId, { x: worldX, y: worldY });
    ctx.renderer.setPositions(positions);
    ctx.renderNow(ctx.skipEdgesOnInteract ? { skipEdges: true } : undefined);
    ctx.updateLabels();
  }

  function pickNode(event) {
    if (!ctx.payload) return null;
    const world = ctx.eventToWorld(event);
    if (!world) return null;
    const maxDistance = ctx.PICK_RADIUS * world.scale;
    return findNearestNodeId(ctx.payload, world.x, world.y, maxDistance);
  }

  function handleClick(event) {
    if (ctx.morphActive) return;
    if (ctx.suppressNextClick) {
      ctx.suppressNextClick = false;
      return;
    }
    const id = ctx.pickNode(event);
    if (id) ctx.onSelect?.(id);
  }

  function handleDoubleClick(event) {
    if (ctx.morphActive) return;
    const id = ctx.pickNode(event);
    if (id) ctx.onOpenEntity?.(id);
  }

  function edgeKey(hit) {
    if (!hit?.edge) return null;
    return `${hit.index}:${hit.edge.source}:${hit.edge.target}:${hit.edge.relation ?? ""}`;
  }

  function styleForHoveredEdge(hit) {
    if (!ctx.payload?.style || !hit) return ctx.payload?.style ?? null;
    const style = {
      ...ctx.payload.style,
      edgeWidths: new Float32Array(ctx.payload.style.edgeWidths),
      edgeColors: new Uint8Array(ctx.payload.style.edgeColors),
    };
    const width = style.edgeWidths[hit.index] ?? 1;
    style.edgeWidths[hit.index] = Math.max(width * 1.6, width + 1.5, 3);
    const colorOffset = hit.index * 4;
    style.edgeColors[colorOffset] = ctx.theme.focusColor[0];
    style.edgeColors[colorOffset + 1] = ctx.theme.focusColor[1];
    style.edgeColors[colorOffset + 2] = ctx.theme.focusColor[2];
    style.edgeColors[colorOffset + 3] = ctx.theme.focusColor[3];
    return style;
  }

  function renderHoverStyle(hit) {
    if (!ctx.renderer || !ctx.payload) return;
    const style = ctx.styleForHoveredEdge(hit);
    if (style) ctx.renderer.setStyle(style);
    ctx.renderNow();
  }

  function setHoveredEdge(hit, localX, localY) {
    const previousKey = ctx.edgeKey(ctx.hoveredEdge);
    const nextKey = ctx.edgeKey(hit);
    ctx.hoveredEdge = hit ? { ...hit, localX, localY } : null;
    if (previousKey === nextKey) return;
    ctx.onEdgeHover?.(hit?.edge ?? null);
    ctx.renderHoverStyle(hit);
  }

  function clearHoveredEdge({ notify = true, render = true } = {}) {
    const hadHover = ctx.hoveredEdge !== null;
    ctx.hoveredEdge = null;
    if (ctx.canvas) ctx.canvas.style.cursor = "default";
    if (hadHover && notify) ctx.onEdgeHover?.(null);
    if (render) ctx.renderHoverStyle(null);
  }

  Object.assign(ctx, { dragNodeTo, pickNode, handleClick, handleDoubleClick, edgeKey, styleForHoveredEdge, renderHoverStyle, setHoveredEdge, clearHoveredEdge });
}
