// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { BOX_BASE_HEIGHT_PX, BOX_SHAPE_CODE, createGraphRenderer, drawBoxLabels2D } from "../../index.js";
import { CANVAS2D_BACKEND, WEBGL2_BACKEND, createBackendRenderer, isToggleShortcut, paintBoxTextOverlay as paintBoxOverlay, toggleBackend } from "../../scene/index.js";

/** Largest on-screen node diameter (CSS px) allowed at the opening fit. */
export const MAX_FIT_NODE_DIAMETER_PX = 56;
/** Largest on-screen box height (CSS px) allowed at the opening fit. */
export const MAX_FIT_BOX_HEIGHT_PX = 48;

/**
 * Zoom ceiling for the opening fit so glyphs stay bounded on screen
 * whatever the node count: a tiny graph must not fit-zoom its nodes to
 * hundreds of pixels. Non-box diameter is 2 × nodeSize × zoom (CSS px);
 * box height is BOX_BASE_HEIGHT_PX × zoom. The renderer's camera zoom
 * is in physical px (the canvas is scaled by pixelRatio), so the caps
 * scale by pixelRatio to keep the CSS-pixel budgets above.
 */
export function fitZoomCap(style, pixelRatio = 1) {
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  let cap = Infinity;
  const sizes = style?.nodeSizes;
  if (sizes?.length) {
    let maxSize = 0;
    for (const size of sizes) if (size > maxSize) maxSize = size;
    if (maxSize > 0) cap = Math.min(cap, (ratio * MAX_FIT_NODE_DIAMETER_PX) / (2 * maxSize));
  }
  const shapes = style?.nodeShapes;
  if (shapes?.length && [...shapes].includes(BOX_SHAPE_CODE)) {
    cap = Math.min(cap, (ratio * MAX_FIT_BOX_HEIGHT_PX) / BOX_BASE_HEIGHT_PX);
  }
  return cap;
}

/** Zoom bounds enforced by wheel zoom; a saved camera outside them is refit. */
export const CAMERA_MIN_ZOOM = 0.05;
export const CAMERA_MAX_ZOOM = 50;

/**
 * Whether a dataset replacement may keep the current camera instead of
 * fitting the new scene. Keeps only when the previous scene had at least
 * one node, the canvas had a size, the camera is finite with zoom inside
 * the allowed bounds, and at least one new node lies inside the viewport
 * that camera defines (camera x/y is the world centre; positions are the
 * interleaved render-graph positions). Anything else must Fit.
 */
export function shouldKeepCameraOnDatasetChange({
  camera,
  previousNodeCount,
  positions,
  viewportWidth,
  viewportHeight,
  canvasHadSize,
} = {}) {
  if (!Number.isInteger(previousNodeCount) || previousNodeCount < 1) return false;
  if (canvasHadSize === false) return false;
  if (!camera || !Number.isFinite(camera.x) || !Number.isFinite(camera.y)) return false;
  if (!Number.isFinite(camera.zoom) || camera.zoom < CAMERA_MIN_ZOOM || camera.zoom > CAMERA_MAX_ZOOM) return false;
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) return false;
  if (viewportWidth <= 0 || viewportHeight <= 0 || !positions?.length) return false;
  const halfWidth = viewportWidth / (2 * camera.zoom);
  const halfHeight = viewportHeight / (2 * camera.zoom);
  for (let i = 0; i + 1 < positions.length; i += 2) {
    const x = positions[i];
    const y = positions[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(x - camera.x) <= halfWidth && Math.abs(y - camera.y) <= halfHeight) return true;
  }
  return false;
}

export function bindReadPixelRatio(ctx) {
  let backendPending = false;

  function readPixelRatio() {
    if (typeof window === "undefined") return 1;
    return Math.max(Number.EPSILON, window.devicePixelRatio || 1);
  }

  function resizeCanvas() {
    if (!ctx.canvas || !ctx.container) return false;
    const rect = ctx.container.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width * ctx.pixelRatio));
    const nextHeight = Math.max(1, Math.round(rect.height * ctx.pixelRatio));
    const changed = ctx.canvas.width !== nextWidth || ctx.canvas.height !== nextHeight;
    if (changed) {
      ctx.canvas.width = nextWidth;
      ctx.canvas.height = nextHeight;
    }
    if (ctx.overlayCanvas && (ctx.overlayCanvas.width !== nextWidth || ctx.overlayCanvas.height !== nextHeight)) {
      ctx.overlayCanvas.width = nextWidth;
      ctx.overlayCanvas.height = nextHeight;
    }
    return changed;
  }

  function resetPointerInteraction() {
    ctx.isPanning = false;
    ctx.draggingNodeId = null;
    ctx.dragNodeIndex = -1;
    ctx.dragMoved = false;
    if (ctx.canvas) ctx.canvas.style.cursor = "default";
    if (ctx.setLabelsHidden) ctx.setLabelsHidden(false);
    else ctx.labelsHidden = false;
  }

  function reportBackendError(error) {
    ctx.backendError = error;
    ctx.activeBackend = CANVAS2D_BACKEND;
    ctx.renderer = null;
    ctx.paintBoxTextOverlay();
    console.error("Failed to initialize render backend", error);
    ctx.onBackendChange?.();
  }

  function swapToCanvas2D() {
    ctx.renderer?.destroy();
    ctx.renderer = null;
    resetPointerInteraction();
    ctx.backendUnavailable = true;
    ctx.activeBackend = CANVAS2D_BACKEND;
    ctx.backendError = null;
    ctx.replaceCanvas?.();
    if (!ctx.canvas) return false;
    ctx.pixelRatio = ctx.readPixelRatio();
    const fallback = createBackendRenderer(createGraphRenderer, ctx.canvas, CANVAS2D_BACKEND, ctx.pixelRatio);
    ctx.renderer = fallback.renderer;
    ctx.ensureOverlayCtx();
    ctx.paintBoxTextOverlay();
    return Boolean(ctx.renderer);
  }

  function ensureRenderer(force = false) {
    if (!ctx.canvas || backendPending) return false;
    const nextPixelRatio = ctx.readPixelRatio();
    if (ctx.renderer && !force && nextPixelRatio === ctx.pixelRatio) return false;
    ctx.renderer?.destroy();
    ctx.renderer = null;
    ctx.pixelRatio = nextPixelRatio;
    ctx.backendError = null;
    let result;
    try {
      result = createBackendRenderer(createGraphRenderer, ctx.canvas, ctx.activeBackend, ctx.pixelRatio);
    } catch (error) {
      reportBackendError(error);
      return false;
    }
    if (result.fellBack) {
      backendPending = true;
      try {
        return swapToCanvas2D();
      } catch (error) {
        reportBackendError(error);
        return false;
      } finally {
        backendPending = false;
      }
    }
    ctx.renderer = result.renderer;
    if (ctx.activeBackend === WEBGL2_BACKEND) ctx.backendUnavailable = false;
    ctx.ensureOverlayCtx();
    ctx.paintBoxTextOverlay();
    return true;
  }

  function handleContextLost(event) {
    if (!ctx.mounted || backendPending) return false;
    if (!ctx.canvas || event?.currentTarget !== ctx.canvas) return false;
    if (ctx.activeBackend !== WEBGL2_BACKEND) return false;
    event.preventDefault?.();
    backendPending = true;
    let recovered = false;
    try {
      recovered = swapToCanvas2D();
    } catch (error) {
      reportBackendError(error);
      return false;
    } finally {
      backendPending = false;
    }
    if (!ctx.mounted || !recovered) {
      ctx.onBackendChange?.();
      return false;
    }
    ctx.resizeCanvas();
    ctx.applyPayloadNoFit();
    ctx.onBackendChange?.();
    return true;
  }

  function ensureOverlayCtx() {
    if (!ctx.overlayCtx && ctx.overlayCanvas) {
      ctx.overlayCtx = ctx.overlayCanvas.getContext("2d");
    }
    return ctx.overlayCtx;
  }

  function paintBoxTextOverlay() {
    paintBoxOverlay({
      overlayCtx: ctx.ensureOverlayCtx(),
      overlayCanvas: ctx.overlayCanvas,
      renderer: ctx.renderer,
      backend: ctx.activeBackend,
      drawBoxLabels: drawBoxLabels2D,
    });
  }

  function renderNow(options) {
    if (!ctx.renderer) return;
    ctx.renderer.render(options);
    ctx.paintBoxTextOverlay();
  }

  function handleKeydown(event) {
    if (!ctx.mounted || !ctx.container?.contains(event.target) || !isToggleShortcut(event)) return;
    event.preventDefault();
    ctx.toggleRenderBackend();
  }

  function toggleRenderBackend() {
    if (!ctx.mounted || backendPending) return false;
    backendPending = true;
    const nextBackend = toggleBackend(ctx.activeBackend);
    let recreated = false;
    try {
      ctx.renderer?.destroy();
      ctx.renderer = null;
      resetPointerInteraction();
      ctx.activeBackend = nextBackend;
      ctx.backendUnavailable = false;
      ctx.backendError = null;
      ctx.switchActivated = true;
      ctx.replaceCanvas?.();
      if (!ctx.canvas) return false;
      ctx.pixelRatio = ctx.readPixelRatio();
      const result = createBackendRenderer(createGraphRenderer, ctx.canvas, ctx.activeBackend, ctx.pixelRatio);
      if (result.fellBack) {
        recreated = swapToCanvas2D();
      } else {
        ctx.renderer = result.renderer;
        ctx.ensureOverlayCtx();
        ctx.paintBoxTextOverlay();
        recreated = Boolean(ctx.renderer);
      }
    } catch (error) {
      reportBackendError(error);
      return false;
    } finally {
      backendPending = false;
    }
    if (!ctx.mounted || !recreated) {
      ctx.onBackendChange?.();
      return false;
    }
    ctx.resizeCanvas();
    ctx.applyPayloadNoFit();
    ctx.onBackendChange?.();
    return true;
  }

  function computeFitTargetCamera() {
    if (!ctx.renderer || !ctx.canvas) return null;
    const viewportWidth = Math.max(1, ctx.canvas.width);
    const viewportHeight = Math.max(1, ctx.canvas.height);
    const padding = Math.min(ctx.FIT_PADDING * ctx.pixelRatio, Math.floor(Math.min(viewportWidth, viewportHeight) / 3));
    ctx.renderer.fitView({ padding, viewportWidth, viewportHeight });
    let target = ctx.renderer.snapshot().camera;
    const cap = fitZoomCap(ctx.payload?.style, ctx.pixelRatio);
    if (Number.isFinite(cap) && target.zoom > cap) target = { ...target, zoom: cap };
    if (ctx.centerOnIds?.length && ctx.payload) {
      const positions = ctx.payload.renderGraph.positions;
      let sx = 0, sy = 0, n = 0;
      for (const id of ctx.centerOnIds) {
        const i = ctx.payload.nodeIndexById?.get(id);
        if (i != null && i >= 0) {
          sx += positions[i * 2];
          sy += positions[i * 2 + 1];
          n += 1;
        }
      }
      if (n > 0) target = { ...target, x: sx / n, y: sy / n };
    }
    return target;
  }

  function fitAndRender() {
    if (!ctx.renderer || !ctx.canvas) return;
    ctx.cancelCameraTween();
    const target = ctx.computeFitTargetCamera();
    if (!target) return;
    ctx.camera = target;
    ctx.renderer.setCamera(ctx.camera);
    ctx.renderNow();
    ctx.setLabelsHidden(false);
  }

  function cancelCameraTween() {
    if (typeof window !== "undefined" && ctx.cameraTweenFrame !== null) {
      window.cancelAnimationFrame(ctx.cameraTweenFrame);
    }
    ctx.cameraTweenFrame = null;
  }

  function lerpCamera(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      zoom: a.zoom + (b.zoom - a.zoom) * t,
    };
  }

  Object.assign(ctx, { readPixelRatio, resizeCanvas, resetPointerInteraction, ensureRenderer, handleContextLost, ensureOverlayCtx, paintBoxTextOverlay, renderNow, handleKeydown, toggleRenderBackend, computeFitTargetCamera, fitAndRender, cancelCameraTween, lerpCamera });
}
