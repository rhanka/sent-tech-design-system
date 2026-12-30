import assert from "node:assert/strict";
import { test } from "vitest";
import { fromDataset } from "../../../src/studio/navigator/index.js";
import type { StudioDataset } from "../../../src/studio/types.js";
import { studioSourceConformance } from "./conformance.js";

const dataset: StudioDataset = {
  id: "garden", label: "Garden", revision: "one",
  graph: {
    nodes: [
      { id: "north", label: "North valve", type: "valve", references: [{ id: "note", file: "valves.txt", quote: "North bed." }] },
      { id: "south", label: "South valve", type: "valve", description: "At the entrance." },
    ],
    links: [{ source: "north", target: "south", relation: "paired" }],
  },
};

for (const check of studioSourceConformance({
  source: () => fromDataset(dataset), nextVersion: () => fromDataset({ ...dataset, revision: "two" }),
  hub: "north", hubName: "North valve", hubQuery: "North valve", hubType: "valve", unknownObject: "absent",
  objectCount: 2, typeCount: 2, linkCount: 1, groupCount: 1, hiddenCount: 0,
  included: "dataset-1", withheld: "", missingPlace: "", precision: "document",
}).filter(check => !check.name.startsWith("keeps evidence order"))) test(`dataset: ${check.name}`, check.run);

test("legacy values and references do not acquire assertion or grounding claims", async () => {
  const source = fromDataset(dataset);
  const north = await source.read("north");
  assert.equal(north.head.state, "unknown");
  assert.equal(north.groups[0]?.first[0]?.state, "unknown");
  assert.equal(north.groups[0]?.first[0]?.value?.id, "south");
  assert.equal((await source.evidence(north.evidence!))[0]?.citation?.evidence.grounding, "unverified");
  assert.equal((await source.read("south")).fields.description?.assertion?.state, "unknown");
});
