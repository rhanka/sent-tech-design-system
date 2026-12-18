// MIT · Studio port faea9376c


export function computeGroupTransition({ prevFoldAnchors, nextFoldAnchors } = {}) {
  const prev = prevFoldAnchors instanceof Map ? prevFoldAnchors : new Map();
  const next = nextFoldAnchors instanceof Map ? nextFoldAnchors : new Map();
  const folded = new Map();
  const revealed = new Map();
  for (const [childId, groupId] of next) if (!prev.has(childId)) folded.set(childId, groupId);
  for (const [childId, groupId] of prev) if (!next.has(childId)) revealed.set(childId, groupId);
  if (folded.size > 0 && revealed.size === 0) {
    return { direction: "collapse", anchorByNodeId: folded };
  }
  if (revealed.size > 0 && folded.size === 0) {
    return { direction: "expand", anchorByNodeId: revealed };
  }
  return null;
}

export function computeSceneTransition({
  prevFoldAnchors,
  nextFoldAnchors,
  prevHiddenIds,
  nextHiddenIds,
  prevSceneIds,
  nextSceneIds,
  generationChanged = false,
} = {}) {
  if (generationChanged) return null;
  const prevFold = prevFoldAnchors instanceof Map ? prevFoldAnchors : new Map();
  const nextFold = nextFoldAnchors instanceof Map ? nextFoldAnchors : new Map();
  const prevHidden = prevHiddenIds instanceof Set ? prevHiddenIds : new Set(prevHiddenIds ?? []);
  const nextHidden = nextHiddenIds instanceof Set ? nextHiddenIds : new Set(nextHiddenIds ?? []);
  const prevScene = prevSceneIds instanceof Set ? prevSceneIds : new Set(prevSceneIds ?? []);
  const nextScene = nextSceneIds instanceof Set ? nextSceneIds : new Set(nextSceneIds ?? []);
  const folded = new Map();
  const unfolded = new Map();
  for (const [childId, groupId] of nextFold) if (!prevFold.has(childId)) folded.set(childId, groupId);
  for (const [childId, groupId] of prevFold) if (!nextFold.has(childId)) unfolded.set(childId, groupId);
  const anchorIds = new Set();
  for (const groupId of folded.values()) anchorIds.add(groupId);
  for (const groupId of unfolded.values()) anchorIds.add(groupId);
  const foldedChildren = new Set(folded.keys());
  const unfoldedChildren = new Set(unfolded.keys());
  const hiddenIds = new Set();
  for (const id of nextHidden) {
    if (prevHidden.has(id)) continue;
    if (!prevScene.has(id)) continue;
    if (foldedChildren.has(id) || anchorIds.has(id)) continue;
    hiddenIds.add(id);
  }
  const revealedIds = new Set();
  for (const id of prevHidden) {
    if (nextHidden.has(id)) continue;
    if (!nextScene.has(id)) continue;
    if (unfoldedChildren.has(id) || anchorIds.has(id)) continue;
    revealedIds.add(id);
  }
  const outSide = folded.size > 0 || hiddenIds.size > 0;
  const inSide = unfolded.size > 0 || revealedIds.size > 0;
  if (!outSide && !inSide) return null;
  const kind = outSide && inSide ? "mixed" : outSide ? "out" : "in";
  return { folded, unfolded, hiddenIds, revealedIds, kind };
}
