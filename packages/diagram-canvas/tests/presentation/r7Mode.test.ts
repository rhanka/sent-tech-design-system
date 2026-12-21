import { describe, expect, it } from "vitest";
import { DIAGRAM_PRESENTATION_CONTRACT_PIN } from "@sentropic/diagram-core";
import {
  architectureLinks,
  hasCompleteR7Entities,
  missingR7EntityFields,
  type R7DocumentLike,
  type R7PresentationLike,
} from "../../src/r7Mode.js";
import type { LayoutHints } from "../../src/layout/hints.js";

const doc = (profile: `${string}@${number}`): R7DocumentLike => ({
  profileRefs: [profile],
  relations: {
    "relation:r1": {
      id: "relation:r1" as never,
      profile,
      type: "link",
      endpoints: [
        { role: "source", target: "entity:a" as never },
        { role: "target", target: "entity:b" as never },
      ],
      attributes: {},
    },
  },
});

const composedHints: LayoutHints = {
  composition: {
    grids: {
      root: {
        stage_columns: ["c0"],
        transverse_bands: [{ id: "b0", items: ["entity:z"] }],
        cells: { "entity:z": { column: "c0" } },
      },
    },
  } as unknown as NonNullable<LayoutHints["composition"]>,
};

const completeEntities = {
  "occurrence:e.z": { form: "container" as const, text: { kicker: "Zone", title: "Alpha", subtitle: "Scope" } },
  "occurrence:e.a": { form: "card" as const, text: { kicker: "Svc", title: "One", body: "Desc" } },
  "occurrence:e.b": { form: "card" as const, text: { kicker: "Svc", title: "Two", body: "Desc" } },
};

const pres = (entities: R7PresentationLike["entities"], relations?: R7PresentationLike["relations"]): R7PresentationLike => ({
  contractPin: { ...DIAGRAM_PRESENTATION_CONTRACT_PIN },
  entities,
  ...(relations ? { relations } : {}),
});

describe("missingR7EntityFields and hasCompleteR7Entities", () => {
  it("accepts complete trimmed card and container text with at least one container", () => {
    expect(hasCompleteR7Entities(completeEntities)).toBe(true);
    expect(missingR7EntityFields("container", completeEntities["occurrence:e.z"].text)).toEqual([]);
    expect(missingR7EntityFields("card", completeEntities["occurrence:e.a"].text)).toEqual([]);
  });

  it("reports missing or whitespace-only fields consistently", () => {
    expect(missingR7EntityFields("container", { kicker: " ", title: "Alpha", subtitle: "Scope" })).toEqual(["kicker"]);
    expect(missingR7EntityFields("container", { kicker: "Zone", title: "", subtitle: "Scope" })).toEqual(["title"]);
    expect(missingR7EntityFields("container", { kicker: "Zone", title: "Alpha", subtitle: "   " })).toEqual(["subtitle"]);
    expect(missingR7EntityFields("card", { kicker: "Svc", title: "One", body: "  " })).toEqual(["body"]);
    expect(missingR7EntityFields("card", { title: "One" }, true)).toEqual([]);
    expect(missingR7EntityFields("card", { kicker: "Svc", title: "One" }, false, true)).toEqual([]);
  });

  it("rejects empty presentations and presentations without containers", () => {
    expect(hasCompleteR7Entities({})).toBe(false);
    expect(hasCompleteR7Entities(undefined)).toBe(false);
    expect(hasCompleteR7Entities({ "occurrence:e.a": completeEntities["occurrence:e.a"] })).toBe(false);
  });
});

describe("architectureLinks classification", () => {
  it("flips complete composed generic@2 scenes with at least one container", () => {
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(completeEntities))).toBe(true);
  });

  it("keeps incomplete container compositions off r7", () => {
    const entities = {
      ...completeEntities,
      "occurrence:e.z": { form: "container" as const, text: { title: "Alpha", subtitle: "Scope" } },
    };
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(entities))).toBe(false);
  });

  it("keeps incomplete card compositions off r7 (same predicate as prepareDossierDiagram)", () => {
    const entities = {
      ...completeEntities,
      "occurrence:e.a": { form: "card" as const, text: { title: "One", body: "Desc" } },
    };
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(entities))).toBe(false);
  });

  it("keeps whitespace-only text compositions off r7", () => {
    const entities = {
      ...completeEntities,
      "occurrence:e.a": { form: "card" as const, text: { kicker: "Svc", title: "One", body: "   " } },
    };
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(entities))).toBe(false);
  });

  it("keeps composed scenes with no container off r7", () => {
    const entities = {
      "occurrence:e.a": completeEntities["occurrence:e.a"],
      "occurrence:e.b": completeEntities["occurrence:e.b"],
    };
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(entities))).toBe(false);
  });

  it("keeps composed scenes with empty presentation entities off r7", () => {
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres({}))).toBe(false);
  });

  it("keeps generic@1 composed scenes off r7", () => {
    expect(architectureLinks(doc("generic@1"), undefined, composedHints, pres(completeEntities))).toBe(false);
  });

  it("respects legacyConnectors even for complete compositions", () => {
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(completeEntities), true)).toBe(false);
  });

  it("keeps explicit R7 connector presentations on r7 regardless of text completeness or composition", () => {
    const incompleteV2 = {
      "occurrence:e.z": { form: "container" as const, anatomy: "v2" as const, text: { title: "Alpha" } },
    };
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, pres(incompleteV2))).toBe(true);
    const withRelationStyle = pres({}, { "relation:r1": { strokeStyle: "dashed" } });
    expect(architectureLinks(doc("generic@2"), undefined, composedHints, withRelationStyle)).toBe(true);
  });

  it("keeps non-generic profiles off r7 architectureLinks", () => {
    expect(architectureLinks(doc("archimate@2"), undefined, undefined, pres(completeEntities))).toBe(false);
    expect(architectureLinks(doc("process@1"), undefined, undefined, pres(completeEntities))).toBe(false);
  });
});
