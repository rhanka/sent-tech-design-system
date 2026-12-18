import { injectOntologyClassNodes } from "../../src/scene";
import { taxonomyGraph } from "./classNodes-fixture1";

export function taxonomyHierarchies() {
  return {
    schema: "graphify_ontology_class_hierarchies_v1",
    hierarchies: {
      sample: {
        relation_type: "subclass_of",
        membership_relation_type: "has_instance",
        root_class_ids: ["class:Agent", "class:Place"],
        max_depth: 2,
        classes_by_id: {
          "class:Agent": {
            id: "class:Agent",
            label: "Agent",
            parent_id: null,
            child_ids: ["class:Person"],
            level: 0,
            member_node_types: [],
            member_ids: [],
          },
          "class:Person": {
            id: "class:Person",
            label: "Person",
            parent_id: "class:Agent",
            child_ids: ["class:Character", "class:Villain"],
            level: 1,
            member_node_types: [],
            member_ids: [],
          },
          "class:Character": {
            id: "class:Character",
            label: "Character",
            parent_id: "class:Person",
            child_ids: [],
            level: 2,
            member_node_types: ["Character"],
            member_ids: ["holmes", "watson"],
          },
          "class:Villain": {
            id: "class:Villain",
            label: "Villain",
            parent_id: "class:Person",
            child_ids: [],
            level: 2,
            member_node_types: ["Villain"],
            member_ids: ["moriarty"],
          },
          "class:Place": {
            id: "class:Place",
            label: "Place",
            parent_id: null,
            child_ids: [],
            level: 0,
            member_node_types: ["Location"],
            member_ids: ["baker"],
          },
        },
      },
    },
  };
}

export function injectedTaxonomyGraph() {
  return injectOntologyClassNodes(taxonomyGraph(), taxonomyHierarchies(), { levels: "all" });
}

export function communityGraph() {
  return {
    nodes: [
      { id: "holmes", label: "Holmes", type: "Character", community_name: "People" },
      { id: "watson", label: "Watson", type: "Character", community_name: "People" },
      { id: "moriarty", label: "Moriarty", type: "Villain", community_name: "Villains" },
      { id: "baker", label: "Baker Street", type: "Location" },
    ],
    links: [
      { source: "holmes", target: "watson", relation: "assists", evidence_refs: ["e1"] },
      { source: "holmes", target: "moriarty", relation: "pursues", evidence_refs: ["e2"] },
      { source: "watson", target: "moriarty", relation: "pursues", evidence_refs: ["e3"] },
      { source: "holmes", target: "baker", relation: "located_in", evidence_refs: ["e4"] },
      { source: "moriarty", target: "baker", relation: "located_in", evidence_refs: ["e5"] },
    ],
  };
}

export const communityOf = (n) => n.community_name ?? null;
