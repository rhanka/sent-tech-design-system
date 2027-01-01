// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { carryScenePositions, computeLayoutBuffer, LAYOUT_MODE_FORCE, morphPositions, resolveGroupFolds } from "../../scene/index.js";
import { shouldKeepCameraOnDatasetChange } from "./bindReadPixelRatio.js";

export function bindCommitForceLinks(ctx) {
  function commitForceLinks(event) {
    ctx.forceLinks = Number(event?.currentTarget?.value ?? ctx.forceLinks);
    ctx.resolveForceLayout({ warmStart: true });
  }

  function selectLayoutMode(mode) {
    if (ctx.groupTweenFrame !== null) return;
    if (mode === ctx.layoutMode) return;
    ctx.startLayoutMorph(mode);
  }

  function settleLayout(mode, buffer) {
    ctx.activeLayoutBuffer = buffer ? new Float32Array(buffer) : null;
    if (mode !== LAYOUT_MODE_FORCE) ctx.coordinateEpoch += 1;
    const positions = ctx.payload?.renderGraph?.positions;
    if (positions && buffer && buffer.length === positions.length) {
      positions.set(buffer);
    }
    ctx.liveMorphBuffer = null;
    ctx.morphActive = false;
    ctx.animateFitAndRender();
  }

  function startLayoutMorph(mode) {
    const bufB = computeLayoutBuffer(ctx.payload, mode, { forceBuffer: ctx.forceBaseBuffer });
    ctx.startLayoutMorphToBuffer(mode, bufB);
  }

  function startLayoutMorphToBuffer(mode, bufB) {
    if (!ctx.renderer || !ctx.payload?.renderGraph) {
      ctx.layoutMode = mode;
      return;
    }
    const current = ctx.payload.renderGraph.positions;
    const bufA = ctx.currentLayoutBuffer() ?? new Float32Array(current);
    ctx.cancelLayoutMorphFrame();
    ctx.cancelCameraTween();
    ctx.clearHoveredEdge();
    ctx.setHoveredNode(null);
    ctx.layoutMode = mode;
    ctx.draggedPositions.clear();
    const canAnimate =
      typeof window !== "undefined" &&
      typeof window.requestAnimationFrame === "function";
    if (!bufB || bufB.length !== bufA.length || !canAnimate || ctx.prefersReducedMotion()) {
      ctx.settleLayout(mode, bufB && bufB.length === current.length ? bufB : null);
      return;
    }
    ctx.morphActive = true;
    ctx.setLabelsHidden(true);
    ctx.liveMorphBuffer = new Float32Array(bufA.length);
    const startTime = window.performance?.now?.() ?? Date.now();
    const abortMorph = () => {
      ctx.cancelLayoutMorphFrame();
      ctx.resetLayoutState();
      ctx.applyConnectedDim();
      ctx.fitAndRender();
    };
    const step = (now) => {
      try {
        const elapsed = Math.max(0, now - startTime);
        const progress = Math.min(1, elapsed / ctx.LAYOUT_MORPH_DURATION_MS);
        morphPositions(bufA, bufB, ctx.easeMergeProgress(progress), ctx.liveMorphBuffer);
        ctx.renderer.setPositions(ctx.liveMorphBuffer);
        ctx.renderNow();
        if (progress < 1) {
          ctx.layoutMorphFrame = window.requestAnimationFrame(step);
        } else {
          ctx.layoutMorphFrame = null;
          ctx.settleLayout(mode, bufB);
        }
      } catch {
        abortMorph();
      }
    };
    try {
      morphPositions(bufA, bufB, 0, ctx.liveMorphBuffer);
      ctx.renderer.setPositions(ctx.liveMorphBuffer);
      ctx.renderNow();
      ctx.layoutMorphFrame = window.requestAnimationFrame(step);
    } catch {
      abortMorph();
    }
  }

  function cancelGroupTweenFrame() {
    if (typeof window !== "undefined" && ctx.groupTweenFrame !== null) {
      window.cancelAnimationFrame(ctx.groupTweenFrame);
    }
    ctx.groupTweenFrame = null;
  }

  function applyCarriedScene({ carriedPosById, placedPosById } = {}) {
    ctx.activeLayoutBuffer = null;
    ctx.liveMorphBuffer = null;
    ctx.rebuildPayload();
    const graph = ctx.payload?.renderGraph;
    if (graph?.positions) {
      const carried = carryScenePositions({
        nodeIds: graph.nodeIds,
        positions: graph.positions,
        edges: graph.edges,
        carriedPosById: carriedPosById ?? new Map(),
        placedPosById: placedPosById ?? new Map(),
      });
      if (carried && carried.length === graph.positions.length) graph.positions.set(carried);
      ctx.activeLayoutBuffer = new Float32Array(graph.positions);
      ctx.forceBaseBuffer = new Float32Array(graph.positions);
      ctx.layoutMode = LAYOUT_MODE_FORCE;
    }
    ctx.ensureRenderer();
    ctx.resizeCanvas();
    // Same shared keep-camera rule as updateGraph for a carried scene.
    const candidate = ctx.keepCameraCandidate;
    if (candidate && !shouldKeepCameraOnDatasetChange({
      ...candidate,
      positions: graph?.positions,
      viewportWidth: ctx.canvas?.width,
      viewportHeight: ctx.canvas?.height,
    })) {
      ctx.applyPayload();
    } else {
      if (candidate) ctx.camera = { ...candidate.camera };
      ctx.applyPayloadNoFit();
    }
  }

  function collectGroupFolds(anchors) {
    const graph = ctx.payload?.renderGraph;
    const idx = ctx.payload?.nodeIndexById;
    const positions = ctx.currentLayoutBuffer();
    if (!graph || !idx || !positions) return null;
    const info = resolveGroupFolds({
      nodeIds: graph.nodeIds,
      nodeIndexById: idx,
      positions,
      anchors,
    });
    if (!info) return null;
    return { ...info, positions };
  }

  Object.assign(ctx, { commitForceLinks, selectLayoutMode, settleLayout, startLayoutMorph, startLayoutMorphToBuffer, cancelGroupTweenFrame, applyCarriedScene, collectGroupFolds });
}
