// owner 11/12: archimate@2 widened to nestable parents, additive
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { archimate2Profile, text, validateDocument, type SemanticDocument } from "../src/index.js";
import { baseDocument, ent, rel, scopedOptions } from "./m3-helpers.js";

const P = "archimate@2" as const;
const options = scopedOptions([archimate2Profile]);
const here = dirname(fileURLToPath(import.meta.url));

function nesting(parentType: string, childType = "business-actor"): SemanticDocument {
  const base = baseDocument([P]);
  return {
    ...base,
    entities: {
      "entity:p": ent("p", P, parentType, { name: text("P") }),
      "entity:c": ent("c", P, childType, { name: text("C") }),
    },
    relations: {
      "relation:in": rel("in", P, "groupingContainment", [{ role: "parent", target: "entity:p" }, { role: "child", target: "entity:c" }]),
    },
  };
}
const refusedAsParent = (doc: SemanticDocument) => validateDocument(doc, options).some((d) => /role parent accepts entity types/.test(d.message));

describe("archimate@2 groupingContainment parents", () => {
  it("accepts a SWOT assessment decomposed into assessments", () => {
    expect(refusedAsParent(nesting("assessment", "assessment"))).toBe(false);
  });
  it.each(["grouping", "business-actor", "business-role", "node", "capability"])("accepts a %s as parent", (type) => {
    expect(refusedAsParent(nesting(type))).toBe(false);
  });
  it.each(["junction", "business-object", "goal", "business-service"])("still refuses a %s as parent", (type) => {
    expect(refusedAsParent(nesting(type))).toBe(true);
  });
  it("keeps every archimate-m1 fixture document free of the parent-role refusal (additive)", () => {
    for (const name of ["valid.json", "refused.json"]) {
      const { document } = JSON.parse(readFileSync(join(here, "..", "fixtures", "archimate-m1", name), "utf8")) as { document: SemanticDocument };
      expect(refusedAsParent(document), name).toBe(false);
    }
    const valid = JSON.parse(readFileSync(join(here, "..", "fixtures", "archimate-m1", "valid.json"), "utf8")) as { document: SemanticDocument };
    // the fixture pins schema major 2 (unrelated to this change): that is its only diagnostic
    expect(validateDocument(valid.document, options).filter((d) => d.code !== "unknown-schema-major")).toEqual([]);
  });
});
