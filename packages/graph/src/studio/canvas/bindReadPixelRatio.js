// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { createGraphRenderer, drawBoxLabels2D } from "../../index.js";
import { CANVAS2D_BACKEND, createBackendRenderer, isToggleShortcut, paintBoxTextOverlay as paintBoxOverlay, toggleBackend } from "../../scene/index.js";

export function bindReadPixelRatio(ctx) {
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

  function ensureRenderer(force = false) {
    if (!ctx.canvas) return false;
    const nextPixelRatio = ctx.readPixelRatio();
    if (ctx.renderer && !force && nextPixelRatio === ctx.pixelRatio) return false;
    ctx.renderer?.destroy();
    ctx.pixelRatio = nextPixelRatio;
    const result = createBackendRenderer(createGraphRenderer, ctx.canvas, ctx.activeBackend, ctx.pixelRatio);
    ctx.renderer = result.renderer;
    if (result.fellBack) {
      ctx.activeBackend = CANVAS2D_BACKEND;
      ctx.backendUnavailable = true;
    } else {
      ctx.backendUnavailable = false;
    }
    ctx.ensureOverlayCtx();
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
    if (!ctx.container.contains(event.target) || !isToggleShortcut(event)) return;
    event.preventDefault();
    ctx.toggleRenderBackend();
  }

  function toggleRenderBackend() {
    ctx.activeBackend = toggleBackend(ctx.activeBackend);
    ctx.replaceCanvas();
    ctx.ensureRenderer(true);
    ctx.resizeCanvas();
    ctx.applyPayloadNoFit();
  }

  function computeFitTargetCamera() {
    if (!ctx.renderer || !ctx.canvas) return null;
    const viewportWidth = Math.max(1, ctx.canvas.width);
    const viewportHeight = Math.max(1, ctx.canvas.height);
    const padding = Math.min(ctx.FIT_PADDING * ctx.pixelRatio, Math.floor(Math.min(viewportWidth, viewportHeight) / 3));
    ctx.renderer.fitView({ padding, viewportWidth, viewportHeight });
    let target = ctx.renderer.snapshot().camera;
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

  Object.assign(ctx, { readPixelRatio, resizeCanvas, ensureRenderer, ensureOverlayCtx, paintBoxTextOverlay, renderNow, handleKeydown, toggleRenderBackend, computeFitTargetCamera, fitAndRender, cancelCameraTween, lerpCamera });
}
