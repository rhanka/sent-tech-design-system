export function baseGraph() {
  return {
    nodes: [
      { id: "char_holmes", label: "Sherlock Holmes", type: "Character" },
      { id: "char_watson", label: "John Watson", type: "Character" },
      { id: "place_baker", label: "Baker Street", type: "Location" },
    ],
    links: [
      { source: "char_holmes", target: "char_watson", relation: "assists" },
      { source: "char_holmes", target: "place_baker", relation: "located_in" },
      { source: "char_watson", target: "place_baker", relation: "located_in" },
    ],
  };
}

export function classHierarchies() {
  return {
    schema: "graphify_ontology_class_hierarchies_v1",
    generated_at: "2026-06-19T00:00:00.000Z",
    hierarchies: {
      sample: {
        relation_type: "subclass_of",
        membership_relation_type: "has_instance",
        root_class_ids: ["class:Agent"],
        max_depth: 1,
        classes_by_id: {
          "class:Agent": {
            id: "class:Agent",
            label: "Agent",
            parent_id: null,
            child_ids: ["class:Character"],
            level: 0,
            member_node_types: [],
            member_ids: [],
            source: "profile",
            status: "reference",
          },
          "class:Character": {
            id: "class:Character",
            label: "Character",
            parent_id: "class:Agent",
            child_ids: [],
            level: 1,
            member_node_types: ["Character"],
            member_ids: ["char_holmes", "char_watson", "char_ghost"],
            source: "profile",
            status: "reference",
          },
          "class:Location": {
            id: "class:Location",
            label: "Location",
            parent_id: null,
            child_ids: [],
            level: 0,
            member_node_types: ["Location"],
            member_ids: ["place_baker"],
            source: "profile",
            status: "reference",
          },
        },
      },
    },
  };
}

export function taxonomyGraph() {
  return {
    nodes: [
      { id: "holmes", label: "Holmes", type: "Character" },
      { id: "watson", label: "Watson", type: "Character" },
      { id: "moriarty", label: "Moriarty", type: "Villain" },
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
