// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { interpolateGroupFadeStyle, morphPositions } from "../../scene/index.js";

export function bindBboxDiagonal(ctx) {
  function bboxDiagonal(positions) {
    if (!positions || positions.length < 2) return 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < positions.length; i += 2) {
      const x = positions[i];
      const y = positions[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return 0;
    return Math.hypot(maxX - minX, maxY - minY);
  }

  function settleGroupTween(buffer) {
    ctx.pendingGroupSettle = null;
    ctx.morphActive = false;
    ctx.liveMorphBuffer = null;
    ctx.groupSwapPending = false;
    const positions = ctx.payload?.renderGraph?.positions;
    if (positions && buffer && buffer.length === positions.length) positions.set(buffer);
    if (positions) {
      ctx.activeLayoutBuffer = new Float32Array(positions);
      ctx.forceBaseBuffer = new Float32Array(positions);
      const nodeIds = ctx.payload?.renderGraph?.nodeIds ?? [];
      for (let i = 0; i < nodeIds.length; i += 1) {
        ctx.lastKnownPosById.set(nodeIds[i], {
          x: positions[i * 2] ?? 0,
          y: positions[i * 2 + 1] ?? 0,
          epoch: ctx.coordinateEpoch,
        });
      }
    }
    if (ctx.renderer && ctx.payload) {
      ctx.renderer.setPositions(ctx.payload.renderGraph.positions);
      ctx.renderer.setStyle(ctx.payload.style);
    }
    if (ctx.pendingPostSwapRestyle) {
      ctx.pendingPostSwapRestyle = false;
      ctx.updateSelection();
    }
    ctx.setLabelsHidden(false);
    ctx.renderNow();
  }

  function runGroupTween({ bufA, bufB, foldingSet, fadeOut, onDone }) {
    ctx.cancelGroupTweenFrame();
    ctx.cancelLayoutMorphFrame();
    ctx.cancelCameraTween();
    ctx.clearHoveredEdge({ notify: false, render: false });
    ctx.setHoveredNode(null);
    const canAnimate =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function";
    if (
      !ctx.renderer ||
      !bufA ||
      !bufB ||
      bufA.length !== bufB.length ||
      !canAnimate ||
      ctx.prefersReducedMotion()
    ) {
      onDone?.();
      return;
    }
    ctx.morphActive = true;
    ctx.setLabelsHidden(true);
    ctx.liveMorphBuffer = new Float32Array(bufA.length);
    const startTime = window.performance?.now?.() ?? Date.now();
    const abort = () => {
      ctx.cancelGroupTweenFrame();
      try {
        onDone?.();
      } catch {
        ctx.resetLayoutState();
        ctx.applyConnectedDim();
        ctx.fitAndRender();
      }
    };
    const renderFrame = (eased) => {
      morphPositions(bufA, bufB, eased, ctx.liveMorphBuffer);
      ctx.renderer.setPositions(ctx.liveMorphBuffer);
      const alphaScale = fadeOut ? 1 - eased : eased;
      const sizeScale = fadeOut ? 1 - 0.8 * eased : 0.2 + 0.8 * eased;
      ctx.renderer.setStyle(interpolateGroupFadeStyle(ctx.payload, foldingSet, alphaScale, sizeScale));
      ctx.renderNow();
    };
    const step = (now) => {
      try {
        const elapsed = Math.max(0, now - startTime);
        const progress = Math.min(1, elapsed / ctx.LAYOUT_MORPH_DURATION_MS);
        renderFrame(ctx.easeMergeProgress(progress));
        if (progress < 1) {
          ctx.groupTweenFrame = window.requestAnimationFrame(step);
        } else {
          ctx.groupTweenFrame = null;
          onDone?.();
        }
      } catch {
        abort();
      }
    };
    try {
      renderFrame(0);
      ctx.groupTweenFrame = window.requestAnimationFrame(step);
    } catch {
      abort();
    }
  }

  function selectionSignature(ids, focus) {
    const list = Array.isArray(ids) ? [...ids].sort() : [];
    return JSON.stringify([focus,list]);
  }

  Object.assign(ctx, { bboxDiagonal, settleGroupTween, runGroupTween, selectionSignature });
}
