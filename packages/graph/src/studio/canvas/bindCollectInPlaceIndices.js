// MIT · Adapted from GraphCanvas.svelte at faea9376c

export function bindCollectInPlaceIndices(ctx) {
  function collectInPlaceIndices(ids) {
    const set = new Set();
    const idx = ctx.payload?.nodeIndexById;
    if (!(ids instanceof Set) || !idx) return set;
    for (const id of ids) {
      const i = idx.get(id);
      if (Number.isInteger(i)) set.add(i);
    }
    return set;
  }

  function tryStartGroupTransition(transition) {
    if (!transition || !ctx.mounted || !ctx.renderer || !ctx.payload) return false;
    const folded = transition.folded instanceof Map ? transition.folded : new Map();
    const unfolded = transition.unfolded instanceof Map ? transition.unfolded : new Map();
    const hiddenIds = transition.hiddenIds instanceof Set ? transition.hiddenIds : new Set();
    const revealedIds = transition.revealedIds instanceof Set ? transition.revealedIds : new Set();
    if (transition.kind === "out") return ctx.startCollapseTween(folded, hiddenIds);
    if (transition.kind === "in") return ctx.startExpandTween(unfolded, revealedIds);
    if (transition.kind === "mixed")
      return ctx.applyMixedCarriedSwap({ folded, unfolded, hiddenIds, revealedIds });
    return false;
  }

  function startCollapseTween(anchors, hiddenIds = new Set()) {
    const oldPos = ctx.currentPositionMap() ?? new Map();
    const info = ctx.collectGroupFolds(anchors);
    const inPlaceIdx = ctx.collectInPlaceIndices(hiddenIds);
    if (!info) {
      if (inPlaceIdx.size === 0) {
        ctx.groupSwapPending = true;
        ctx.finishCollapseSwap(oldPos, new Map(), anchors);
        return true;
      }
    }
    const positions = info?.positions ?? ctx.currentLayoutBuffer() ?? new Float32Array(0);
    const foldingSet = new Set(info?.foldingSet ?? []);
    for (const i of inPlaceIdx) foldingSet.add(i);
    const bufA = new Float32Array(positions);
    const bufB = new Float32Array(positions);
    const placedPosById = new Map();
    if (info) {
      for (const [groupId, members] of info.groupMembers) {
        const a = info.anchorPosByGroup.get(groupId);
        placedPosById.set(groupId, { x: a.x, y: a.y });
        for (const i of members) {
          bufB[i * 2] = a.x;
          bufB[i * 2 + 1] = a.y;
        }
      }
    }
    ctx.groupSwapPending = true;
    ctx.pendingGroupSettle = () => ctx.finishCollapseSwap(oldPos, placedPosById, anchors, hiddenIds);
    ctx.runGroupTween({
      bufA,
      bufB,
      foldingSet,
      fadeOut: true,
      onDone: () => ctx.pendingGroupSettle?.(),
    });
    return true;
  }

  function finishCollapseSwap(oldPos, placedPosById, anchors, hiddenIds = new Set()) {
    ctx.pendingGroupSettle = null;
    ctx.resetTransientLayoutState();
    ctx.applyCarriedScene({ carriedPosById: oldPos ?? new Map(), placedPosById: placedPosById ?? new Map() });
    if (anchors instanceof Map && oldPos instanceof Map) {
      for (const childId of anchors.keys()) {
        const p = oldPos.get(childId);
        if (p) ctx.lastKnownPosById.set(childId, { x: p.x, y: p.y, epoch: ctx.coordinateEpoch });
      }
    }
    if (hiddenIds instanceof Set && oldPos instanceof Map) {
      for (const id of hiddenIds) {
        const p = oldPos.get(id);
        if (p) ctx.lastKnownPosById.set(id, { x: p.x, y: p.y, epoch: ctx.coordinateEpoch });
      }
    }
    ctx.morphActive = false;
    ctx.liveMorphBuffer = null;
    ctx.groupSwapPending = false;
    if (ctx.pendingPostSwapRestyle) {
      ctx.pendingPostSwapRestyle = false;
      ctx.updateSelection();
    }
    ctx.setLabelsHidden(false);
    ctx.renderNow();
  }

  Object.assign(ctx, { collectInPlaceIndices, tryStartGroupTransition, startCollapseTween, finishCollapseSwap });
}
