// MIT · Studio port faea9376c


export const CANVAS2D_BACKEND = "canvas2d";
export const WEBGL2_BACKEND = "webgl";
export function rendererOptionsFor(backend, pixelRatio) {
  if (backend === WEBGL2_BACKEND) {
    return {
      backend: WEBGL2_BACKEND,
      instancedShapes: true,
      antialias: true,
      scaleBordersWithZoom: true,
      pixelRatio,
    };
  }
  return { backend: CANVAS2D_BACKEND, scaleBordersWithZoom: true, pixelRatio };
}

export function toggleBackend(backend) {
  return backend === WEBGL2_BACKEND ? CANVAS2D_BACKEND : WEBGL2_BACKEND;
}

export function backendIndicatorLabel(backend) {
  return backend === WEBGL2_BACKEND ? "Render: WebGL2 (beta)" : "Render: Canvas2D";
}

export function isWebglActive(renderer) {
  return renderer?.snapshot?.().backend === WEBGL2_BACKEND;
}

export function isToggleShortcut(event) {
  if (!event || !event.ctrlKey || !event.shiftKey) return false;
  if (event.code === "KeyX") return true;
  return typeof event.key === "string" && event.key.toLowerCase() === "x";
}

export function createBackendRenderer(create, canvas, requestedBackend, pixelRatio) {
  let renderer;
  try {
    renderer = create(canvas, rendererOptionsFor(requestedBackend, pixelRatio));
  } catch (error) {
    if (requestedBackend !== WEBGL2_BACKEND) throw error;
    return { renderer: null, backend: CANVAS2D_BACKEND, fellBack: true };
  }
  if (requestedBackend === WEBGL2_BACKEND && !isWebglActive(renderer)) {
    renderer?.destroy?.();
    return { renderer: null, backend: CANVAS2D_BACKEND, fellBack: true };
  }
  return {
    renderer,
    backend: requestedBackend === WEBGL2_BACKEND ? WEBGL2_BACKEND : CANVAS2D_BACKEND,
    fellBack: false,
  };
}

export function paintBoxTextOverlay({ overlayCtx, overlayCanvas, renderer, backend, drawBoxLabels }) {
  if (!overlayCtx || !overlayCanvas) return [];
  overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  if (backend !== WEBGL2_BACKEND || !renderer) return [];
  const draws = renderer.boxTextDraws?.() ?? [];
  drawBoxLabels(overlayCtx, draws);
  return draws;
}
