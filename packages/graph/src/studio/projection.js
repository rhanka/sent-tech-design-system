// Studio App.svelte, faea9376c. One memo per mounted dataset.
import * as scene from "../scene/index.js";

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
          base = scene.attachForceLayout(base);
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
