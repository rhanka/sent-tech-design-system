// MIT · Adapted from GraphCanvas.svelte at faea9376c

export function bindSceneChanged(ctx) {
  function sceneChanged() {
    if (ctx.scene === ctx.lastScene) return;
    ctx.lastScene = ctx.scene;
    const raw = ctx.groupTransition;
    const fresh = raw && raw !== ctx.lastConsumedGroupTransition ? raw : null;
    if (fresh) ctx.lastConsumedGroupTransition = raw;
    if (ctx.groupTweenFrame !== null && !fresh) ctx.cancelGroupTweenFrame();
    if (ctx.groupTweenFrame !== null && fresh && ctx.pendingGroupSettle) {
      ctx.cancelGroupTweenFrame();
      ctx.pendingGroupSettle();
    }
    ctx.draggedPositions.clear();
    if (ctx.tryStartGroupTransition(fresh)) return;
    ctx.coordinateEpoch += 1;
    ctx.resetLayoutState();
    ctx.updateGraph();
  }

  function selectionChanged() {
    const key = ctx.selectionSignature(ctx.selectedIds, ctx.focusId);
    if (key === ctx.lastSelectionKey) return;
    ctx.lastSelectionKey = key;
    ctx.hoverIntent.cancel();
    ctx.updateSelection();
  }

  function mount() {
    ctx.mounted = true;
    ctx.sceneChanged();
    if (typeof ResizeObserver !== "undefined" && ctx.container) {
      ctx.resizeObserver = new ResizeObserver(ctx.scheduleResize);
      ctx.resizeObserver.observe(ctx.container);
    }
    window.addEventListener("resize", ctx.scheduleResize);
    window.addEventListener("keydown", ctx.handleKeydown);
    return () => {
      ctx.mounted = false;
      if (ctx.zoomSettleTimer !== null) window.clearTimeout(ctx.zoomSettleTimer);
      ctx.resizeObserver?.disconnect();
      window.removeEventListener("resize", ctx.scheduleResize);
      window.removeEventListener("keydown", ctx.handleKeydown);
      if (ctx.resizeFrame !== null) window.cancelAnimationFrame(ctx.resizeFrame);
      ctx.hoverIntent.cancel();

      ctx.cancelGroupTweenFrame();
      ctx.cancelLayoutMorphFrame();
      ctx.cancelCameraTween();
      ctx.renderer?.destroy();
      ctx.renderer = null;
    };
  }

  Object.assign(ctx, { sceneChanged, selectionChanged, mount });
}
