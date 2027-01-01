// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { buildGraphRendererPayload } from "../../scene/index.js";
import { shouldKeepCameraOnDatasetChange } from "./bindReadPixelRatio.js";

export function bindHandlePointerUp(ctx) {
  function handlePointerUp(event) {
    if (ctx.draggingNodeId) {
      const wasDrag = ctx.dragMoved;
      ctx.draggingNodeId = null;
      ctx.dragNodeIndex = -1;
      ctx.dragMoved = false;
      if (ctx.canvas) ctx.canvas.style.cursor = "default";
      if (wasDrag) {
        if (ctx.skipEdgesOnInteract && ctx.renderer) ctx.renderNow();
        ctx.setLabelsHidden(false);
        ctx.suppressNextClick = true;
      }
      return;
    }
    if (!ctx.isPanning) return;
    ctx.isPanning = false;
    if (ctx.canvas) ctx.canvas.style.cursor = "default";
    if (ctx.skipEdgesOnInteract && ctx.renderer) ctx.renderNow();
    ctx.setLabelsHidden(false);
  }

  function applyPayload() {
    if (!ctx.renderer || !ctx.payload) return;
    ctx.renderer.setGraph(ctx.payload.renderGraph);
    ctx.renderer.setStyle(ctx.payload.style);
    ctx.fitAndRender();
  }

  function applyPayloadNoFit() {
    if (!ctx.renderer || !ctx.payload) return;
    ctx.renderer.setGraph(ctx.payload.renderGraph);
    ctx.renderer.setStyle(ctx.payload.style);
    ctx.applyCamera();
  }

  function rebuildPayload() {
    ctx.payload = buildGraphRendererPayload(ctx.scene ?? ctx.EMPTY_SCENE, {
      ...ctx.theme,
      selectedIds: ctx.selectedIds ?? [],
      focusId: ctx.focusId,
      hoveredNodeId: ctx.hoveredNodeId,
      nodeRadius: ctx.NODE_RADIUS,
      zoom: ctx.camera.zoom,
      colorBy: ctx.colorMode,
      curvedLinks: ctx.curvedLinks,
      edgeAlphaMode: ctx.edgeAlphaMode,
      edgeOpacity: ctx.edgeOpacity,
      ...(Number.isFinite(ctx.labelMaxChars) ? { labelMaxChars: ctx.labelMaxChars } : {}),
    });
    ctx.lastLabelZoomBucket = ctx.labelZoomBucket(ctx.camera.zoom);
    ctx.clearHoveredEdge({ notify: false, render: false });
    ctx.computeNodeDegrees();
    ctx.reapplyLayoutPositions();
    ctx.reapplyDraggedPositions();
  }

  function reapplyLayoutPositions() {
    const source = ctx.morphActive ? ctx.liveMorphBuffer : ctx.activeLayoutBuffer;
    if (!source || !ctx.payload?.renderGraph) return;
    const positions = ctx.payload.renderGraph.positions;
    if (source.length === positions.length) positions.set(source);
  }

  function reapplyDraggedPositions() {
    if (ctx.draggedPositions.size === 0 || !ctx.payload?.renderGraph) return;
    const positions = ctx.payload.renderGraph.positions;
    for (const [id, pos] of ctx.draggedPositions) {
      const idx = ctx.payload.nodeIndexById?.get(id);
      if (!Number.isInteger(idx)) continue;
      positions[idx * 2] = pos.x;
      positions[idx * 2 + 1] = pos.y;
    }
  }

  function updateGraph() {
    if (!ctx.mounted) return;
    ctx.rebuildPayload();
    ctx.captureForceBaseBuffer();
    ctx.ensureRenderer();
    ctx.resizeCanvas();
    // Dataset replacement on a live canvas (window -> full) keeps the
    // user's camera only when mount's candidate passes the shared rule
    // (previous scene non-empty, a new node inside the kept viewport,
    // finite in-bounds camera, canvas had a size); otherwise Fit.
    const candidate = ctx.keepCameraCandidate;
    if (candidate && shouldKeepCameraOnDatasetChange({
      ...candidate,
      positions: ctx.payload?.renderGraph?.positions,
      viewportWidth: ctx.canvas?.width,
      viewportHeight: ctx.canvas?.height,
    })) {
      ctx.camera = { ...candidate.camera };
      ctx.applyPayloadNoFit();
    } else ctx.applyPayload();
  }

  function captureForceBaseBuffer() {
    const positions = ctx.payload?.renderGraph?.positions;
    ctx.forceBaseBuffer = positions ? new Float32Array(positions) : null;
    ctx.bakedPositionBuffer = positions ? new Float32Array(positions) : null;
  }

  function updateSelection() {
    if (!ctx.mounted) return;
    if (ctx.groupSwapPending) {
      ctx.pendingPostSwapRestyle = true;
      return;
    }
    ctx.rebuildPayload();
    ctx.ensureRenderer();
    ctx.resizeCanvas();
    ctx.applyPayloadNoFit();
  }

  function updateDisplayStyle() {
    if (!ctx.mounted) return;
    if (ctx.groupSwapPending) {
      ctx.pendingPostSwapRestyle = true;
      return;
    }
    ctx.rebuildPayload();
    ctx.ensureRenderer();
    ctx.resizeCanvas();
    ctx.applyPayloadNoFit();
  }

  function handleResize() {
    if (!ctx.mounted) return;
    const recreated = ctx.ensureRenderer();
    const resized = ctx.resizeCanvas();
    if (!recreated && !resized) return;
    if (!ctx.renderer || !ctx.payload) return;
    if (recreated) {
      ctx.renderer.setGraph(ctx.payload.renderGraph);
      ctx.renderer.setStyle(ctx.payload.style);
    }
    ctx.applyCamera();
  }

  Object.assign(ctx, { handlePointerUp, applyPayload, applyPayloadNoFit, rebuildPayload, reapplyLayoutPositions, reapplyDraggedPositions, updateGraph, captureForceBaseBuffer, updateSelection, updateDisplayStyle, handleResize });
}
