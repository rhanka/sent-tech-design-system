/**
 * Track 01M8HAVN7XBTSNQ24J86Q5YQTV — foldable abstract types and inheritance.
 *
 * Generic fixture with one abstract foldable base type and two concrete
 * subtypes: foldability is declarable on abstract types, inherited through
 * supertypes and document refinements, and validated at profile and view level.
 */
import { describe, expect, it } from "vitest";

import {
  createTypeResolver,
  createView,
  entityRef,
  occurrenceRef,
  projectView,
  relationRef,
  SCOPED_CONSTRAINTS_ADAPTER,
  text,
  validateDocument,
  validateProfile,
  validateView,
  viewRef,
  type Profile,
  type SemanticDocument,
  type ViewDocument,
} from "../src/index.js";
import { baseDocument, ent, rel, scopedOptions } from "./m3-helpers.js";

const genericFoldableAbstractProfile: Profile = {
  id: "foldable-abstract@2",
  name: "foldable-abstract",
  version: 2,
  completeness: "complete",
  entityTypes: [
    {
      id: "foldable-base",
      label: "Foldable Base",
      abstract: true,
      foldable: true,
      attributes: [{ name: "name", kind: "text", maxLength: 60 }],
    },
    {
      id: "concrete-alpha",
      label: "Concrete Alpha",
      supertypes: ["foldable-base"],
      attributes: [],
    },
    {
      id: "concrete-beta",
      label: "Concrete Beta",
      supertypes: ["foldable-base"],
      attributes: [{ name: "tag", kind: "text", maxLength: 40 }],
    },
    {
      id: "leaf",
      label: "Leaf",
      attributes: [{ name: "name", kind: "text", maxLength: 60 }],
    },
  ],
  portTypes: [],
  relationTypes: [
    {
      id: "link",
      label: "Link",
      direction: "directed",
      roles: [
        { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
        { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
      ],
    },
  ],
  constraints: [],
  limits: {},
  notes: [],
};

describe("foldable abstract types and concrete subtype inheritance", () => {
  it("accepts an abstract foldable type and two concrete subtypes in profile validation", () => {
    expect(validateProfile(genericFoldableAbstractProfile, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([]);
  });

  it("refuses a concrete subtype that disables inherited foldability", () => {
    const conflicting: Profile = {
      ...genericFoldableAbstractProfile,
      entityTypes: [
        ...genericFoldableAbstractProfile.entityTypes,
        {
          id: "contradictory",
          label: "Contradictory",
          supertypes: ["foldable-base"],
          foldable: false,
          attributes: [],
        },
      ],
    };
    expect(validateProfile(conflicting, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([
      {
        code: "type-definition-conflict",
        severity: "error",
        path: "profiles.foldable-abstract@2.entityTypes.contradictory.foldable",
        message: "subtype contradictory cannot disable inherited foldability",
        refs: [],
        details: { check: "foldable-conflict", type: "contradictory" },
      },
    ]);
  });

  it("propagates foldable through supertypes and document refinements in the type resolver", () => {
    const document: SemanticDocument = {
      ...baseDocument(["foldable-abstract@2"]),
      typeDefinitions: {
        "refined-alpha": {
          id: "refined-alpha",
          profile: "foldable-abstract@2",
          baseType: "concrete-alpha",
          attributes: [],
        },
      },
    };
    const resolver = createTypeResolver(document);

    const baseRes = resolver.resolve(genericFoldableAbstractProfile, "foldable-base");
    const alphaRes = resolver.resolve(genericFoldableAbstractProfile, "concrete-alpha");
    const betaRes = resolver.resolve(genericFoldableAbstractProfile, "concrete-beta");
    const refinedRes = resolver.resolve(genericFoldableAbstractProfile, "refined-alpha");
    const leafRes = resolver.resolve(genericFoldableAbstractProfile, "leaf");

    expect(baseRes.ok && baseRes.resolved.foldable).toBe(true);
    expect(baseRes.ok && baseRes.resolved.abstract).toBe(true);
    expect(alphaRes.ok && alphaRes.resolved.foldable).toBe(true);
    expect(alphaRes.ok && alphaRes.resolved.abstract).toBe(false);
    expect(betaRes.ok && betaRes.resolved.foldable).toBe(true);
    expect(refinedRes.ok && refinedRes.resolved.foldable).toBe(true);
    expect(leafRes.ok && leafRes.resolved.foldable).toBe(false);
  });

  it("refuses direct instantiation of the abstract foldable type", () => {
    const document: SemanticDocument = {
      ...baseDocument(["foldable-abstract@2"]),
      entities: {
        "entity:bad": ent("bad", "foldable-abstract@2", "foldable-base", { name: text("Bad") }),
      },
    };
    expect(validateDocument(document, scopedOptions([genericFoldableAbstractProfile]))).toEqual([
      {
        code: "abstract-instantiated",
        severity: "error",
        path: "entities.entity:bad.type",
        message: "abstract type foldable-base cannot be instantiated as an entity",
        refs: ["entity:bad"],
        details: { type: "foldable-base" },
      },
    ]);
  });

  it("allows folding and edge projection on both concrete subtypes of the abstract foldable type", () => {
    const document: SemanticDocument = {
      ...baseDocument(["foldable-abstract@2"]),
      revision: 1,
      entities: {
        "entity:alpha": ent("alpha", "foldable-abstract@2", "concrete-alpha", { name: text("Alpha") }),
        "entity:beta": ent("beta", "foldable-abstract@2", "concrete-beta", { name: text("Beta"), tag: text("b") }),
        "entity:child-a": ent("child-a", "foldable-abstract@2", "leaf", { name: text("Child A") }),
        "entity:child-b": ent("child-b", "foldable-abstract@2", "leaf", { name: text("Child B") }),
      },
      relations: {
        "relation:cross": rel("cross", "foldable-abstract@2", "link", [
          { role: "source", target: "entity:child-a" },
          { role: "target", target: "entity:child-b" },
        ]),
      },
    };
    const baseView = createView({ viewId: viewRef("v"), semanticDocumentId: document.documentId });
    const sourceView: ViewDocument = {
      ...baseView,
      revision: 1,
      entityOccurrences: {
        "occurrence:alpha": {
          id: occurrenceRef("alpha"),
          entity: entityRef("alpha"),
          geometry: { x: 0, y: 0, width: 400, height: 240 },
        },
        "occurrence:child-a": {
          id: occurrenceRef("child-a"),
          entity: entityRef("child-a"),
          geometry: { x: 40, y: 60, width: 120, height: 60 },
          group: "grp.1.alpha",
        },
        "occurrence:beta": {
          id: occurrenceRef("beta"),
          entity: entityRef("beta"),
          geometry: { x: 500, y: 0, width: 400, height: 240 },
        },
        "occurrence:child-b": {
          id: occurrenceRef("child-b"),
          entity: entityRef("child-b"),
          geometry: { x: 540, y: 60, width: 120, height: 60 },
          group: "grp.1.beta",
        },
      },
      relationOccurrences: {
        "occurrence:cross": {
          id: occurrenceRef("cross"),
          relation: relationRef("cross"),
          endpoints: [
            { role: "source", occurrence: occurrenceRef("child-a") },
            { role: "target", occurrence: occurrenceRef("child-b") },
          ],
        },
      },
      groups: {
        "grp.1.alpha": { id: "grp.1.alpha", occurrence: occurrenceRef("alpha") },
        "grp.1.beta": { id: "grp.1.beta", occurrence: occurrenceRef("beta") },
      },
    };

    const options = scopedOptions([genericFoldableAbstractProfile]);
    expect(validateDocument(document, options)).toEqual([]);
    expect(validateView(sourceView, document, options)).toEqual([]);

    const projected = projectView(document, sourceView, [occurrenceRef("alpha"), occurrenceRef("beta")]);
    expect(validateView(projected, document, options)).toEqual([]);
    const projectedRel = projected.relationOccurrences[occurrenceRef("cross")];
    expect(projectedRel?.endpoints[0]?.occurrence).toBe(occurrenceRef("alpha"));
    expect(projectedRel?.endpoints[1]?.occurrence).toBe(occurrenceRef("beta"));
  });

  it("refuses folding on a non-foldable leaf entity", () => {
    const document: SemanticDocument = {
      ...baseDocument(["foldable-abstract@2"]),
      revision: 1,
      entities: {
        "entity:leaf1": ent("leaf1", "foldable-abstract@2", "leaf", { name: text("Leaf 1") }),
      },
    };
    const baseView = createView({ viewId: viewRef("v-bad"), semanticDocumentId: document.documentId });
    const view: ViewDocument = {
      ...baseView,
      revision: 1,
      entityOccurrences: {
        "occurrence:leaf1": {
          id: occurrenceRef("leaf1"),
          entity: entityRef("leaf1"),
          geometry: { x: 0, y: 0, width: 200, height: 100 },
        },
      },
      groups: {
        "grp.1.leaf1": { id: "grp.1.leaf1", occurrence: occurrenceRef("leaf1"), collapsed: false },
      },
    };
    const diagnostics = validateView(view, document, scopedOptions([genericFoldableAbstractProfile]));
    expect(diagnostics).toEqual([
      {
        code: "occurrence-endpoint-mismatch",
        severity: "error",
        path: "groups.grp.1.leaf1.occurrence",
        message: "fold group grp.1.leaf1 binds occurrence:leaf1 which draws entity:leaf1 of type leaf outside the container family",
        refs: ["occurrence:leaf1", "entity:leaf1"],
        details: { type: "leaf" },
      },
    ]);
  });
});
