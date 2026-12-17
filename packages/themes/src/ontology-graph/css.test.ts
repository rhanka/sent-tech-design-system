import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ontologyGraphCss } from "./css.js";

it("keeps the opt-in ontology stylesheet in sync with the compiler and VOWL slots", () => {
  const css = readFileSync(new URL("../../css/ontology-graph.css", import.meta.url), "utf8");
  expect(css).toBe(ontologyGraphCss());
  for (const [fill, slot] of Object.entries({ classFill: 1, objectPlate: 1, dataPlate: 5, datatypeFill: 6 })) {
    const declarations = css.split("\n").filter(line => line.includes("ontologyGraph-" + fill + ":"));
    expect(declarations).toHaveLength(2);
    for (const line of declarations) expect(line).toContain("var(--st-semantic-data-category" + slot + ")");
  }
});
