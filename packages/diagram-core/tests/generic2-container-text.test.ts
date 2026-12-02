/**
 * Owner 02/12 — complete wrapper boxes.
 *
 * A `generic@2` container is a box like any other: it carries a kicker, a
 * full title and a one-line description, and both states (folded card,
 * unfolded frame) paint them. This suite pins the semantic half: the two
 * ADDITIVE container attributes `kicker` (text, max 60) and `description`
 * (text, max 300), their optionality, their closed maxima, and the fact
 * that a scene authored before them keeps validating unchanged.
 *
 * The view half lives in `diagram-canvas` (header measurement, host parity,
 * folded/unfolded content); this suite is the semantic contract only.
 */
import { describe, expect, it } from "vitest";

import { generic2Profile, genericProfile, text, validateDocument } from "../src/index.js";
import { baseDocument, ent, rel, scopedOptions, validGeneric2Document } from "./m3-helpers.js";

const options = scopedOptions([generic2Profile]);

const containerAttributes = () =>
  generic2Profile.entityTypes.find((type) => type.id === "container")?.attributes ?? [];

describe("generic@2 container complete cards", () => {
  it("declares kicker and description as optional container attributes", () => {
    const attributes = containerAttributes();
    expect(attributes.map((schema) => schema.name)).toEqual([
      "name",
      "kicker",
      "description",
      "category",
    ]);
    for (const name of ["kicker", "description"]) {
      const schema = attributes.find((candidate) => candidate.name === name);
      expect(schema?.kind, name).toBe("text");
      // Optional: every container authored before this lot keeps validating.
      expect(schema?.required, name).toBeUndefined();
    }
    expect(attributes.find((schema) => schema.name === "kicker")?.maxLength).toBe(60);
    expect(attributes.find((schema) => schema.name === "description")?.maxLength).toBe(300);
  });

  it("leaves the generic@1 profile untouched", () => {
    const legacy = genericProfile.entityTypes
      .find((type) => type.id === "container")
      ?.attributes.map((schema) => schema.name);
    expect(legacy).not.toContain("kicker");
    expect(legacy).not.toContain("description");
  });

  it("accepts a container carrying kicker and description at the length limits", () => {
    const document = validGeneric2Document();
    const entities = { ...document.entities };
    entities["entity:c"] = ent("c", "generic@2", "container", {
      name: text("Sentropic"),
      kicker: text("k".repeat(60)),
      description: text("d".repeat(300)),
    });
    expect(validateDocument({ ...document, entities }, options)).toEqual([]);
  });

  it("refuses an over-long kicker and an over-long description", () => {
    const document = validGeneric2Document();
    const longKicker = validateDocument(
      {
        ...document,
        entities: {
          ...document.entities,
          "entity:c": ent("c", "generic@2", "container", {
            name: text("C"),
            kicker: text("k".repeat(61)),
          }),
        },
      },
      options,
    );
    expect(longKicker.map((diagnostic) => diagnostic.code)).toContain("text-too-long");
    const longDescription = validateDocument(
      {
        ...document,
        entities: {
          ...document.entities,
          "entity:c": ent("c", "generic@2", "container", {
            name: text("C"),
            description: text("d".repeat(301)),
          }),
        },
      },
      options,
    );
    expect(longDescription.map((diagnostic) => diagnostic.code)).toContain("text-too-long");
  });

  it("keeps a container authored without the new attributes valid", () => {
    const document = validGeneric2Document();
    expect(validateDocument(document, options)).toEqual([]);
    const bare: ReturnType<typeof baseDocument> = {
      ...baseDocument(["generic@2"]),
      entities: {
        "entity:outer": ent("outer", "generic@2", "container", { name: text("Outer") }),
        "entity:inner": ent("inner", "generic@2", "container", { name: text("Inner") }),
      },
      relations: {
        "relation:c1": rel("c1", "generic@2", "contains", [
          { role: "parent", target: "entity:outer" },
          { role: "child", target: "entity:inner" },
        ]),
      },
    };
    expect(validateDocument(bare, options)).toEqual([]);
  });
});
