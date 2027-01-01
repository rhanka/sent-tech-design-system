// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { CAMERA_MAX_ZOOM, CAMERA_MIN_ZOOM } from "./bindReadPixelRatio.js";

export function bindAnimateFitAndRender(ctx) {
  function animateFitAndRender() {
    if (!ctx.renderer || !ctx.canvas) return;
    const startCamera = ctx.camera;
    const target = ctx.computeFitTargetCamera();
    if (!target) return;
    const canAnimate =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function";
    if (!canAnimate || ctx.prefersReducedMotion()) {
      ctx.camera = target;
      ctx.renderer.setCamera(ctx.camera);
      ctx.renderNow();
      ctx.setLabelsHidden(false);
      return;
    }
    ctx.cancelCameraTween();
    ctx.setLabelsHidden(true);
    const startTime = window.performance?.now?.() ?? Date.now();
    const abortTween = () => {
      ctx.cancelCameraTween();
      ctx.camera = target;
      ctx.renderer.setCamera(ctx.camera);
      ctx.renderNow();
      ctx.setLabelsHidden(false);
    };
    const step = (now) => {
      try {
        const elapsed = Math.max(0, now - startTime);
        const progress = Math.min(1, elapsed / ctx.LAYOUT_MORPH_DURATION_MS);
        ctx.camera = ctx.lerpCamera(startCamera, target, ctx.easeMergeProgress(progress));
        ctx.renderer.setCamera(ctx.camera);
        ctx.renderNow();
        if (progress < 1) {
          ctx.cameraTweenFrame = window.requestAnimationFrame(step);
        } else {
          ctx.cameraTweenFrame = null;
          ctx.setLabelsHidden(false);
        }
      } catch {
        abortTween();
      }
    };
    try {
      ctx.camera = startCamera;
      ctx.renderer.setCamera(ctx.camera);
      ctx.renderNow();
      ctx.cameraTweenFrame = window.requestAnimationFrame(step);
    } catch {
      abortTween();
    }
  }

  function applyCamera(skipEdges = false) {
    if (!ctx.renderer) return;
    ctx.renderer.setCamera(ctx.camera);
    ctx.renderNow(skipEdges ? { skipEdges: true } : undefined);
    ctx.updateLabels();
  }

  function handleWheel(event) {
    if (ctx.morphActive) {
      event.preventDefault();
      return;
    }
    if (!ctx.renderer || !ctx.canvas) return;
    event.preventDefault();
    ctx.cancelCameraTween();
    const rect = ctx.canvas.getBoundingClientRect();
    const scaleX = ctx.canvas.width / Math.max(1, rect.width);
    const scaleY = ctx.canvas.height / Math.max(1, rect.height);
    const localX = event.clientX - rect.left;
    const localY = event.clientY - rect.top;
    const screenX = (localX - rect.width / 2) * scaleX;
    const screenY = (localY - rect.height / 2) * scaleY;
    const worldX = ctx.camera.x + screenX / ctx.camera.zoom;
    const worldY = ctx.camera.y + screenY / ctx.camera.zoom;
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(CAMERA_MIN_ZOOM, Math.min(CAMERA_MAX_ZOOM, ctx.camera.zoom * factor));
    ctx.camera = {
      zoom: nextZoom,
      x: worldX - screenX / nextZoom,
      y: worldY - screenY / nextZoom,
    };
    ctx.setLabelsHidden(true);
    ctx.applyCamera(ctx.skipEdgesOnInteract);
    if (typeof window !== "undefined") {
      if (ctx.zoomSettleTimer !== null) window.clearTimeout(ctx.zoomSettleTimer);
      ctx.zoomSettleTimer = window.setTimeout(() => {
        ctx.zoomSettleTimer = null;
        if (ctx.renderer && ctx.labelZoomBucket(ctx.camera.zoom) !== ctx.lastLabelZoomBucket) {
          ctx.rebuildPayload();
          ctx.applyPayloadNoFit();
        } else if (ctx.renderer && ctx.skipEdgesOnInteract) {
          ctx.renderNow();
        }
        ctx.setLabelsHidden(false);
      }, ctx.ZOOM_SETTLE_MS);
    }
  }

  function handlePointerDown(event) {
    if (ctx.morphActive) return;
    ctx.cancelCameraTween();
    const id = ctx.pickNode(event);
    if (id) {
      ctx.draggingNodeId = id;
      ctx.dragNodeIndex = ctx.payload?.nodeIndexById?.get(id) ?? -1;
      ctx.dragMoved = false;
      ctx.dragStartX = event.clientX;
      ctx.dragStartY = event.clientY;
      if (ctx.canvas) ctx.canvas.setPointerCapture(event.pointerId);
      return;
    }
    ctx.isPanning = true;
    ctx.panStartX = event.clientX;
    ctx.panStartY = event.clientY;
    ctx.panStartCameraX = ctx.camera.x;
    ctx.panStartCameraY = ctx.camera.y;
    if (ctx.canvas) {
      ctx.canvas.setPointerCapture(event.pointerId);
      ctx.canvas.style.cursor = "grabbing";
    }
  }

  Object.assign(ctx, { animateFitAndRender, applyCamera, handleWheel, handlePointerDown });
}
