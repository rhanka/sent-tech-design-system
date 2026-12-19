import { computeGroupedGraph, mintCommunityNodeIds, mintTypeNodeIds, nodeCommunity, nodeType } from "../../src/scene";
import { communityStats } from "../scene/profile";
import { splitGroupedKeys } from "../../src/studio";

export function sampleGraph() {
  return {
    nodes: [
      { id: "holmes", label: "Sherlock Holmes", type: "Character", community: 8, community_name: "Hound" },
      { id: "watson", label: "John Watson", type: "Character", community: 8, community_name: "Hound" },
      { id: "moriarty", label: "Moriarty", type: "Character", community: 14, community_name: "Web" },
      { id: "yard", label: "Scotland Yard", type: "Organization", community: 8, community_name: "Hound" },
      { id: "baker", label: "Baker Street", type: "Location", community: 8, community_name: "Hound" },
      { id: "moor", label: "Dartmoor", type: "Location", community: 14, community_name: "Web" },
    ],
    links: [
      { source: "holmes", target: "watson", relation: "assists", evidence_refs: ["e1"] },
      { source: "holmes", target: "moriarty", relation: "rival", evidence_refs: ["e2"] },
      { source: "holmes", target: "yard", relation: "consults", evidence_refs: ["e3"] },
      { source: "holmes", target: "baker", relation: "lives_in", evidence_refs: ["e4"] },
      { source: "moriarty", target: "moor", relation: "hides_in", evidence_refs: ["e5"] },
      { source: "watson", target: "moor", relation: "visits", evidence_refs: ["e6"] },
    ],
  };
}

export function sampleHierarchies() {
  return {
    schema: "graphify_ontology_class_hierarchies_v1",
    hierarchies: {
      sample_class_taxonomy_v1: {
        root_class_ids: ["class:People", "class:Place"],
        classes_by_id: {
          "class:People": {
            id: "class:People",
            label: "People",
            level: 0,
            parent_id: null,
            child_ids: ["class:Person", "class:Organization"],
            member_node_types: [],
            member_ids: [],
          },
          "class:Person": {
            id: "class:Person",
            label: "Person",
            level: 1,
            parent_id: "class:People",
            child_ids: [],
            member_node_types: ["Character"],
            member_ids: ["holmes", "watson", "moriarty"],
          },
          "class:Organization": {
            id: "class:Organization",
            label: "Organization",
            level: 1,
            parent_id: "class:People",
            child_ids: [],
            member_node_types: ["Organization"],
            member_ids: ["yard"],
          },
          "class:Place": {
            id: "class:Place",
            label: "Place",
            level: 0,
            parent_id: null,
            child_ids: ["class:Location"],
            member_node_types: [],
            member_ids: [],
          },
          "class:Location": {
            id: "class:Location",
            label: "Location",
            level: 1,
            parent_id: "class:Place",
            child_ids: [],
            member_node_types: ["Location"],
            member_ids: ["baker", "moor"],
          },
        },
      },
    },
  };
}

export function communityCtxFor(graph, communityKeys) {
  if (!communityKeys.length) return null;
  const groupedSet = new Set(communityKeys);
  const live = communityStats(graph).live.filter((c) => groupedSet.has(c.key));
  if (live.length === 0) return null;
  const liveKeys = live.map((c) => c.key);
  const idByKey = mintCommunityNodeIds(liveKeys, new Set(graph.nodes.map((n) => n.id)));
  const toneKeyByKey = new Map(live.map((c) => [c.key, c.groupKey ?? c.key]));
  return {
    liveKeys,
    idByKey,
    communityOf: nodeCommunity,
    toneKeyOf: (k) => toneKeyByKey.get(k),
    labelOf: (k) => k,
  };
}

export function typeCtxFor(graph, typeNames) {
  if (!typeNames.length) return null;
  const idByKey = mintTypeNodeIds(typeNames, new Set(graph.nodes.map((n) => n.id)));
  return { typeNames, idByKey, typeOf: nodeType };
}

export function groupedGraphFor(graph, classHierarchies, grouped) {
  const { communityKeys, typeNames } = splitGroupedKeys(grouped);
  return computeGroupedGraph({
    graph,
    classHierarchies,
    communityCtx: communityCtxFor(graph, communityKeys),
    typeCtx: typeCtxFor(graph, typeNames),
    grouped,
  });
}
