// Studio App.svelte, faea9376c. One memo per mounted dataset.
import * as scene from "../scene/index.js";

// Place nodes lacking finite x/y at the centroid of their positioned
// neighbours (iterated for chains), preserving positioned nodes.
// A collapsed community node instead takes its (folded-away) members'
// centroid from the source graph, so it stays where its members were.
function placeMissingPositions(base, sourceGraph) {
  const sourceByCommunity = new Map();
  for (const n of sourceGraph?.nodes ?? []) {
    const key = n.community_name ?? n.community_key;
    if (typeof key !== "string" || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
    if (!sourceByCommunity.has(key)) sourceByCommunity.set(key, []);
    sourceByCommunity.get(key).push({ x: n.x, y: n.y });
  }
  const finite = n => Number.isFinite(n.x) && Number.isFinite(n.y);
  if (!base.nodes.some(finite)) return null;
  const neighbours = new Map();
  const add = (a, b) => {
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    neighbours.get(a).add(b);
  };
  for (const e of base.edges ?? []) { add(e.source, e.target); add(e.target, e.source); }
  const placed = new Map(base.nodes.filter(finite).map(n => [n.id, { x: n.x, y: n.y }]));
  for (const n of base.nodes) {
    if (placed.has(n.id)) continue;
    const pts = sourceByCommunity.get(n.community_key);
    if (pts?.length) placed.set(n.id, {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    });
  }
  let progress = true;
  while (progress) {
    progress = false;
    for (const n of base.nodes) {
      if (placed.has(n.id)) continue;
      const pts = [...(neighbours.get(n.id) ?? [])].map(id => placed.get(id)).filter(Boolean);
      if (!pts.length) continue;
      placed.set(n.id, {
        x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
        y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      });
      progress = true;
    }
  }
  if (base.nodes.some(n => !placed.has(n.id))) return null;
  return { ...base, nodes: base.nodes.map(n => {
    const p = placed.get(n.id);
    return p && !finite(n) ? { ...n, x: p.x, y: p.y } : n;
  }) };
}

export function graphProjection(dataset, graph) {
  const { taxonomy: classHierarchies, forests: sceneHierarchies, profile } = dataset;
  const existing = new Set(graph.nodes.map(n => n.id));
  const communityInfo = scene.communityStats(graph);
  let prev, cache, filterKey, foldedKey, groupedGraph, base, visible, transition;

  function fold(grouped) {
    const { communityKeys, typeNames } = scene.splitGroupedKeys(grouped);
    const live = communityInfo.live.filter(c => communityKeys.includes(c.key));
    const liveKeys = live.map(c => c.key);
    const tones = new Map(live.map(c => [c.key, c.groupKey ?? c.key]));
    return scene.computeGroupedGraph({
      graph, grouped, classHierarchies, sceneHierarchies,
      communityCtx: {
        liveKeys, communityOf: scene.nodeCommunity, toneKeyOf: k => tones.get(k), labelOf: k => k,
        idByKey: scene.mintCommunityNodeIds(liveKeys, existing),
      },
      typeCtx: { typeNames, typeOf: scene.nodeType, idByKey: scene.mintTypeNodeIds(typeNames, existing) },
    });
  }

  return function project({ options, selection, focusId }) {
    const { groupBy, visibility, showWeakLinks, timeCursor } = options;
    const key = JSON.stringify([groupBy.grouped, showWeakLinks]);
    const mask = JSON.stringify([key, visibility]);
    if (foldedKey !== key) {
      foldedKey = key;
      groupedGraph = fold(groupBy.grouped);
      if (groupedGraph === graph && dataset.scene) {
        base = scene.applyWeakFilter(dataset.scene, showWeakLinks, { profile });
      } else {
        base = scene.buildScene(groupedGraph, { showWeakLinks, profile });
        if (base.nodes.some(n => !Number.isFinite(n.x) || !Number.isFinite(n.y))) {
          // Lot13 B: injected group nodes carry no x/y. Re-solving the
          // whole scene (attachForceLayout) moved every positioned
          // node out of the kept camera viewport, forcing a refit on
          // window -> full swaps. Place only the missing nodes (at
          // their positioned neighbours' centroid) and keep the rest
          // exactly; fall back to a full solve only when nothing is
          // positioned (or a missing node stays isolated).
          base = placeMissingPositions(base, graph) ?? scene.attachForceLayout(base);
        }
      }
    }
    if (filterKey !== mask) {
      filterKey = mask;
      const nextHiddenIds = scene.computeDisplayHiddenIds({
        nodes: base.nodes, hiddenKeys: visibility.hidden, soloKeys: visibility.solo,
        classHierarchies, sceneHierarchies,
      });
      visible = scene.applyVisibilityToScene(base, nextHiddenIds);
      const nextFoldAnchors = scene.readFoldAnchors(groupedGraph);
      const nextSceneIds = new Set(visible.nodes.map(n => n.id));
      transition = prev && scene.computeSceneTransition({ ...prev, nextFoldAnchors, nextHiddenIds, nextSceneIds });
      prev = { prevFoldAnchors: nextFoldAnchors, prevHiddenIds: nextHiddenIds, prevSceneIds: nextSceneIds };
      cache = null;
    }
    if (!cache || cache.timeCursor !== timeCursor) {
      cache = { timeCursor, scene: scene.applyTimeFilter(visible, timeCursor), range: scene.sceneTimeRange(base) };
    }
    return { ...cache, groupTransition: transition, focusId, anchors: prev.prevFoldAnchors,
      selectedIds: scene.resolveSelectedIds(graph, selection) };
  };
}
