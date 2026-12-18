import { injectCommunityNodes, buildCommunityParentIndex, injectOntologyClassNodes, buildClassParentIndex, applyGroupCollapse, mintCommunityNodeIds, nodeCommunity } from "../../src/scene";
import { communityStats } from "../scene/profile";
import { splitGroupedKeys } from "../../src/studio";

export function sampleGraph() {
  return {
    nodes: [
      { id: "raffles", label: "A.J. Raffles", type: "Character", community: 12, community_name: "Raffles" },
      { id: "bunny", label: "Bunny Manders", type: "Character", community: 12, community_name: "Raffles" },
      { id: "crawshay", label: "Crawshay", type: "Character", community: 12, community_name: "Raffles" },
      { id: "alias_amateur", label: "Amateur Cracksman", type: "Alias", community: 12, community_name: "Raffles" },
      { id: "holmes", label: "Sherlock Holmes", type: "Character", community: 51, community_name: "Hound" },
      { id: "watson", label: "John Watson", type: "Character", community: 51, community_name: "Hound" },
      { id: "baskerville", label: "Henry Baskerville", type: "Character", community: 51, community_name: "Hound" },
      { id: "baker", label: "Baker Street", type: "Location" },
    ],
    links: [
      { source: "raffles", target: "bunny", relation: "assists", evidence_refs: ["e1"] },
      { source: "raffles", target: "crawshay", relation: "opposes", evidence_refs: ["e2"] },
      { source: "alias_amateur", target: "raffles", relation: "alias_of", evidence_refs: ["e3"] },
      { source: "holmes", target: "watson", relation: "assists", evidence_refs: ["e4"] },
      { source: "holmes", target: "baskerville", relation: "assists", evidence_refs: ["e5"] },
      { source: "raffles", target: "holmes", relation: "mentions", evidence_refs: ["e6"] },
      { source: "holmes", target: "baker", relation: "located_in", evidence_refs: ["e7"] },
      { source: "raffles", target: "baker", relation: "located_in", evidence_refs: ["e8"] },
    ],
  };
}

export function buildCommunityCtx(graph, communityKeys) {
  const groupedSet = new Set(communityKeys);
  const live = communityStats(graph).live.filter((c) => groupedSet.has(c.key));
  if (live.length === 0) return null;
  const liveKeys = live.map((c) => c.key);
  const idByKey = mintCommunityNodeIds(liveKeys, new Set((graph?.nodes ?? []).map((n) => n.id)));
  const toneKeyByKey = new Map(live.map((c) => [c.key, c.groupKey ?? c.key]));
  return {
    liveKeys,
    idByKey,
    communityOf: nodeCommunity,
    toneKeyOf: (k) => toneKeyByKey.get(k),
    labelOf: (k) => k,
  };
}

export function groupedGraphFor(graph, classHierarchies, groupedKeys) {
  const { ontologyClassIds, communityKeys } = splitGroupedKeys(groupedKeys);
  const hasOntologyGroup = ontologyClassIds.length > 0;
  const hasCommunityGroup = communityKeys.length > 0;
  if (!hasOntologyGroup && !hasCommunityGroup) return graph;
  let injected = graph;
  const parentById = new Map();
  const descendantsByTarget = new Map();
  const collapseTargets = [];
  if (hasOntologyGroup && classHierarchies?.hierarchies) {
    injected = injectOntologyClassNodes(injected, classHierarchies, { levels: "all" });
    const { parentById: classParents, descendantClassIds } = buildClassParentIndex(classHierarchies);
    for (const [k, v] of classParents) parentById.set(k, v);
    for (const [k, v] of descendantClassIds) descendantsByTarget.set(k, v);
    for (const id of ontologyClassIds) collapseTargets.push(id);
  }
  const communityCtx = hasCommunityGroup ? buildCommunityCtx(graph, communityKeys) : null;
  if (hasCommunityGroup && communityCtx) {
    injected = injectCommunityNodes(injected, communityCtx);
    const {
      parentById: commParents,
      descendantsByTarget: commDesc,
      collapseTargetByKey,
    } = buildCommunityParentIndex(injected, communityCtx);
    for (const [k, v] of commParents) {
      if (!parentById.has(k)) parentById.set(k, v);
    }
    for (const [k, v] of commDesc) descendantsByTarget.set(k, v);
    for (const key of communityKeys) {
      const id = collapseTargetByKey(key);
      if (typeof id === "string") collapseTargets.push(id);
    }
  }
  if (collapseTargets.length === 0) return injected;
  return applyGroupCollapse(injected, { parentById, collapseTargets, descendantsByTarget });
}
