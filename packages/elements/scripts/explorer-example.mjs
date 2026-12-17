// Synthetic operator input. Only the rendered file is distributed.
export const document = {
  $contract: "ontology-explorer@1", id: "demo", title: "Item lineage",
  entities: [
    { id: "n1", label: "Item A", kindLabel: "Source", bandId: "b1",
      detail: "A reading collected at the start of the process.",
      attributes: [{ id: "group", name: "Observation", kind: "group", attributes: [
        { id: "a1", name: "Sample", dataType: "Integer", pk: true },
        { id: "a2", name: "Value", dataType: "Decimal", nullable: false },
      ] }],
      properties: [{ label: "Unit", value: "Metres" }],
      provenance: [{ label: "Sample register", detail: "Table 1", href: "https://example.org/" }],
      slideRefs: [{ label: "Field notes", locator: "Slide 2", href: "file:///blocked" }] },
    { id: "n2", label: "Item B", kindLabel: "Check", laneId: "l2",
      detail: "A quality check of the sampled value." },
    { id: "n3", label: "Item C", kindLabel: "Report", laneId: "l3",
      detail: "An aggregate with 44 readings.",
      attributes: Array.from({ length: 44 }, (_, i) =>
        ({ id: "f" + i, name: "Reading " + (i + 1), dataType: "Decimal" })),
      workbookRefs: [{ label: "Readings", locator: "Sheet 1, B2–B45" }] },
  ],
  lineage: {
    lanes: [1,2,3].map(i => ({ id: "l" + i, label: "Level " + i })),
    bands: [{ id: "b1", label: "Collection", laneId: "l1" }],
    links: [
      { id: "r1", fromId: "n1", toId: "n2", family: "flow", match: "partial" },
      { id: "r2", fromId: "n1", toId: "n3", match: "exact" },
      { id: "r3", fromId: "n2", toId: "n3", family: "flow", match: "exact" },
      { id: "r4", fromId: "n1", toId: "n3", family: "attribute", match: "partial", toRemove: true,
        provenance: [{ label: "Coverage review", detail: "Section 3" }] },
    ],
  },
  hover: {
    "lineage:entity:n1": { described: true, title: "Sample reading", excerpt: "Measured before validation.",
      properties: [{ label: "Unit", value: "Metres" }], provenance: "Sample register · Table 1", truncated: false },
    "lineage:entity:n2": { described: false },
    "lineage:entity:n3": { described: true, title: "Summary", excerpt: "Includes readings from",
      properties: [], truncated: true },
  },
};
export const gaps = { version: "1.0", items: [{ linkId: "r4", laneIds: ["l2"], label: "Missing coverage" }] };
