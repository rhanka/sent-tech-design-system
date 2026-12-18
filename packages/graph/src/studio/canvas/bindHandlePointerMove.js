// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { buildConnectedDimStyle, findNearestEdge, findNearestNode, shouldDelayConnectedDim } from "../../scene/index.js";

export function bindHandlePointerMove(ctx) {
  function handlePointerMove(event) {
    if (ctx.morphActive) return;
    if (ctx.draggingNodeId) {
      if (!ctx.dragMoved) {
        const dx = event.clientX - ctx.dragStartX;
        const dy = event.clientY - ctx.dragStartY;
        if (Math.hypot(dx, dy) < ctx.DRAG_MOVE_THRESHOLD) return;
        ctx.dragMoved = true;
        if (ctx.canvas) ctx.canvas.style.cursor = "grabbing";
        ctx.setLabelsHidden(true);
      }
      const world = ctx.eventToWorld(event);
      if (world) ctx.dragNodeTo(world.x, world.y);
      return;
    }
    if (ctx.isPanning) {
      const rect = ctx.canvas?.getBoundingClientRect();
      if (!rect) return;
      const scaleX = ctx.canvas.width / Math.max(1, rect.width);
      const scaleY = ctx.canvas.height / Math.max(1, rect.height);
      const dx = (event.clientX - ctx.panStartX) * scaleX;
      const dy = (event.clientY - ctx.panStartY) * scaleY;
      ctx.camera = {
        zoom: ctx.camera.zoom,
        x: ctx.panStartCameraX - dx / ctx.camera.zoom,
        y: ctx.panStartCameraY - dy / ctx.camera.zoom,
      };
      ctx.setLabelsHidden(true);
      ctx.applyCamera(ctx.skipEdgesOnInteract);
      return;
    }
    if (!ctx.payload) return;
    const world = ctx.eventToWorld(event);
    if (!world) {
      ctx.clearHoveredEdge();
      ctx.setHoveredNode(null);
      return;
    }
    const nodeMaxDistance = ctx.PICK_RADIUS * world.scale;
    const edgeMaxDistance = ctx.EDGE_PICK_RADIUS * world.scale;
    const nodeHit = findNearestNode(ctx.payload, world.x, world.y, nodeMaxDistance);
    const edgeHit = findNearestEdge(
      ctx.payload,
      world.x,
      world.y,
      edgeMaxDistance,
      ctx.payload.renderGraph.positions,
    );
    const tightNodeRadius = (nodeHit?.radius ?? 0) + ctx.NODE_TIGHT_SLOP * world.scale;
    const onNodeGlyph = nodeHit !== null && nodeHit.distance <= tightNodeRadius;
    const preferEdge = edgeHit !== null && !onNodeGlyph;
    const preferNode = nodeHit !== null && !preferEdge;
    if (preferNode) {
      ctx.clearHoveredEdge({ render: false });
      if (ctx.canvas) ctx.canvas.style.cursor = "pointer";
      ctx.setHoveredNode(nodeHit.id, world.localX, world.localY);
      return;
    }
    ctx.setHoveredNode(null);
    if (ctx.canvas) ctx.canvas.style.cursor = edgeHit ? "crosshair" : "default";
    ctx.setHoveredEdge(edgeHit, world.localX, world.localY);
  }

  function setHoveredNode(nodeId, localX = 0, localY = 0) {
    const prevId = ctx.hoveredNodeId;
    if (nodeId === prevId) {
      if (ctx.hoveredNode && nodeId) {
        ctx.hoveredNode = { ...ctx.hoveredNode, localX, localY };
      }
      return;
    }
    ctx.hoveredNodeId = nodeId;
    if (nodeId && ctx.payload) {
      const node = ctx.payload.nodeById?.get(nodeId);
      const degree = ctx.degreeForNodeId(nodeId);
      ctx.hoveredNode = node ? { ...node, degree, localX, localY } : null;
    } else {
      ctx.hoveredNode = null;
    }
    ctx.requestConnectedDim();
    ctx.updateLabels();
  }

  function applyConnectedDim() {
    if (!(ctx.mounted && ctx.payload)) return;
    const style = buildConnectedDimStyle(ctx.payload, {
      selectedIds: ctx.selectedIds ?? [],
      focusId: ctx.focusId,
      hoveredNodeId: ctx.hoveredNodeId,
    });
    if (ctx.renderer && style) {
      ctx.payload = { ...ctx.payload, style };
      ctx.renderer.setStyle(style);
      if (ctx.hoveredEdge) ctx.renderHoverStyle(ctx.hoveredEdge);
      else ctx.renderNow();
    }
  }

  function requestConnectedDim() {
    const immediate = !shouldDelayConnectedDim({ selectedIds: ctx.selectedIds, focusId: ctx.focusId });
    ctx.hoverIntent.request({ immediate });
  }

  function handlePointerLeave() {
    ctx.clearHoveredEdge();
    ctx.setHoveredNode(null);
    ctx.isPanning = false;
    if (ctx.draggingNodeId) {
      if (ctx.dragMoved && ctx.skipEdgesOnInteract && ctx.renderer) ctx.renderNow();
      ctx.draggingNodeId = null;
      ctx.dragNodeIndex = -1;
      ctx.dragMoved = false;
      ctx.setLabelsHidden(false);
    }
  }

  function easeMergeProgress(progress) {
    const t = Math.min(1, Math.max(0, progress));
    return 1 - (1 - t) ** 3;
  }

  function cancelLayoutMorphFrame() {
    if (typeof window !== "undefined" && ctx.layoutMorphFrame !== null) {
      window.cancelAnimationFrame(ctx.layoutMorphFrame);
    }
    ctx.layoutMorphFrame = null;
  }

  Object.assign(ctx, { handlePointerMove, setHoveredNode, applyConnectedDim, requestConnectedDim, handlePointerLeave, easeMergeProgress, cancelLayoutMorphFrame });
}
