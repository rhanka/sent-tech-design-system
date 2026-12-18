// MIT · Adapted from GraphCanvas.svelte at faea9376c
import { goldenAngleFan } from "../../scene/index.js";

export function bindStartExpandTween(ctx) {
  function startExpandTween(anchors, revealedIds = new Set()) {
    const oldPos = ctx.currentPositionMap() ?? new Map();
    const anchorPosByGroup = new Map();
    for (const groupId of new Set(anchors.values())) {
      const p = oldPos.get(groupId);
      if (p) anchorPosByGroup.set(groupId, { x: p.x, y: p.y });
    }
    const placedPosById = new Map();
    for (const [childId, groupId] of anchors) {
      const a = anchorPosByGroup.get(groupId);
      if (a) placedPosById.set(childId, { x: a.x, y: a.y });
    }
    for (const id of revealedIds) {
      const cached = ctx.lastKnownPosById.get(id);
      if (cached && cached.epoch === ctx.coordinateEpoch) placedPosById.set(id, { x: cached.x, y: cached.y });
    }
    ctx.resetTransientLayoutState();
    ctx.applyCarriedScene({ carriedPosById: oldPos, placedPosById });
    const info = ctx.collectGroupFolds(anchors);
    const revealedIdx = ctx.collectInPlaceIndices(revealedIds);
    if (!info && revealedIdx.size === 0) {
      ctx.settleGroupTween(ctx.payload?.renderGraph?.positions);
      return true;
    }
    const positions = info?.positions ?? ctx.currentLayoutBuffer() ?? new Float32Array(0);
    const groupMembers = info?.groupMembers ?? new Map();
    const postAnchor = info?.anchorPosByGroup ?? new Map();
    const foldingSet = new Set(info?.foldingSet ?? []);
    for (const i of revealedIdx) foldingSet.add(i);
    const bufA = new Float32Array(positions);
    const bufB = new Float32Array(positions);
    const targets = ctx.computeExpandTargets(groupMembers, postAnchor, positions);
    for (const [i, p] of targets) {
      bufB[i * 2] = p.x;
      bufB[i * 2 + 1] = p.y;
    }
    ctx.pendingGroupSettle = () => ctx.settleGroupTween(bufB);
    ctx.runGroupTween({
      bufA,
      bufB,
      foldingSet,
      fadeOut: false,
      onDone: () => ctx.pendingGroupSettle?.(),
    });
    return true;
  }

  function applyMixedCarriedSwap({ folded, unfolded, hiddenIds, revealedIds } = {}) {
    const oldPos = ctx.currentPositionMap() ?? new Map();
    const placedPosById = new Map();
    const info = folded instanceof Map && folded.size > 0 ? ctx.collectGroupFolds(folded) : null;
    if (info) {
      for (const [groupId, a] of info.anchorPosByGroup) placedPosById.set(groupId, { x: a.x, y: a.y });
    }
    if (unfolded instanceof Map) {
      const anchorByGroup = new Map();
      for (const groupId of new Set(unfolded.values())) {
        const p = oldPos.get(groupId);
        if (p) anchorByGroup.set(groupId, { x: p.x, y: p.y });
      }
      for (const [childId, groupId] of unfolded) {
        const a = anchorByGroup.get(groupId);
        if (a) placedPosById.set(childId, { x: a.x, y: a.y });
      }
    }
    if (revealedIds instanceof Set) {
      for (const id of revealedIds) {
        const cached = ctx.lastKnownPosById.get(id);
        if (cached && cached.epoch === ctx.coordinateEpoch) placedPosById.set(id, { x: cached.x, y: cached.y });
      }
    }
    ctx.resetTransientLayoutState();
    ctx.applyCarriedScene({ carriedPosById: oldPos, placedPosById });
    if (folded instanceof Map) {
      for (const childId of folded.keys()) {
        const p = oldPos.get(childId);
        if (p) ctx.lastKnownPosById.set(childId, { x: p.x, y: p.y, epoch: ctx.coordinateEpoch });
      }
    }
    if (hiddenIds instanceof Set) {
      for (const id of hiddenIds) {
        const p = oldPos.get(id);
        if (p) ctx.lastKnownPosById.set(id, { x: p.x, y: p.y, epoch: ctx.coordinateEpoch });
      }
    }
    ctx.settleGroupTween(ctx.payload?.renderGraph?.positions);
    return true;
  }

  function computeExpandTargets(groupMembers, anchorPosByGroup, positions) {
    const nodeIds = ctx.payload?.renderGraph?.nodeIds ?? [];
    const targetByIndex = new Map();
    const diag = ctx.bboxDiagonal(positions);
    const spacing = Math.max(4 * ctx.NODE_RADIUS, 0.02 * diag);
    const cap = 0.15 * diag;
    for (const [groupId, members] of groupMembers) {
      const anchor = anchorPosByGroup.get(groupId) ?? { x: 0, y: 0 };
      const fanIndices = [];
      for (const i of members) {
        const cached = ctx.lastKnownPosById.get(nodeIds[i]);
        if (cached && cached.epoch === ctx.coordinateEpoch) {
          targetByIndex.set(i, { x: cached.x, y: cached.y });
        } else {
          fanIndices.push(i);
        }
      }
      if (fanIndices.length > 0) {
        const fan = goldenAngleFan({
          anchor,
          childIds: fanIndices.map((i) => nodeIds[i]),
          spacing,
          cap,
        });
        for (const i of fanIndices) {
          const p = fan.get(nodeIds[i]);
          if (p) targetByIndex.set(i, p);
        }
      }
    }
    return targetByIndex;
  }

  Object.assign(ctx, { startExpandTween, applyMixedCarriedSwap, computeExpandTargets });
}
