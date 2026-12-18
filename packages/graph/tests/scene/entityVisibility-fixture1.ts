export function sampleNodes() {
  return [
    { id: "holmes", type: "Character", community_name: "Hound" },
    { id: "watson", type: "Character", community_name: "Hound" },
    { id: "moriarty", type: "Character", community_name: "Web" },
    { id: "yard", type: "Organization", community_name: "Hound" },
    { id: "baker", type: "Location", community_name: "Hound" },
  ];
}

export const classHierarchies = {
  hierarchies: {
    h: {
      root_class_ids: ["class:People", "class:Place"],
      classes_by_id: {
        "class:People": { id: "class:People", level: 0, child_ids: ["class:Detective", "class:Villain"] },
        "class:Detective": { id: "class:Detective", level: 1, member_ids: ["holmes", "watson"] },
        "class:Villain": { id: "class:Villain", level: 1, member_ids: ["moriarty"] },
        "class:Place": { id: "class:Place", level: 0, child_ids: ["class:Location"] },
        "class:Location": { id: "class:Location", level: 1, member_ids: ["baker"] },
      },
    },
  },
};

export const hidden = (ids) => new Set([...ids].sort());

export const asSet = (s) => new Set([...s].sort());
