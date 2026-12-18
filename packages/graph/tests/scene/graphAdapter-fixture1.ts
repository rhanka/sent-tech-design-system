export const FIXTURE = {
  nodes: [
    {
      id: "character_sherlock_holmes",
      label: "Sherlock Holmes",
      type: "Character",
      community: 0,
      community_name: "Sherlock Holmes anthology",
      source_file: "corpus/a-study-in-scarlet/text.txt",
      source_location: "part1",
      status: "validated",
      confidence: "EXTRACTED",
    },
    {
      id: "work_study_in_scarlet",
      label: "A Study in Scarlet",
      type: "Work",
      community: 0,
      community_name: "Sherlock Holmes anthology",
    },
    {
      id: "place_baker_street",
      type: "Place",
    },
  ],
  links: [
    {
      source: "character_sherlock_holmes",
      target: "work_study_in_scarlet",
      relation: "appears_in",
      confidence: "EXTRACTED",
    },
    {
      source: "character_sherlock_holmes",
      target: "place_baker_street",
      relation: "lives_at",
      confidence: "INFERRED",
    },
    {
      source: "character_sherlock_holmes",
      target: "ghost_node",
      relation: "haunts",
    },
  ],
};
