/**
 * M3 §5.1 — the shared resolver.
 *
 * One resolver accepts (document, owning profile context, type id): full base
 * chain with a visited set, typed refusals (unknown base, cross-owner base
 * without a join, cycle, inherited attribute redeclaration), the abstract base
 * rule, and a cache scoped to the revision and the exact profile context.
 */
import { describe, expect, it } from "vitest";

import {
  createProfileRegistry,
  createTypeResolver,
  createView,
  entityRef,
  occurrenceRef,
  relationRef,
  SCOPED_CONSTRAINTS_ADAPTER,
  text,
  validateDocument,
  validateView,
  viewRef,
  type Entity,
  type EntityTypeDeclaration,
  type Profile,
  type Relation,
  type SemanticDocument,
  type ViewDocument,
} from "../src/index.js";
import { baseDocument, ent, explicitLegacyOptions, rel, scopedOptions } from "./m3-helpers.js";

const resolverProfile: Profile = {
  id: "resolver@2",
  name: "resolver",
  version: 2,
  completeness: "complete",
  entityTypes: [
    { id: "base", label: "Base", attributes: [{ name: "title", kind: "text", maxLength: 50 }] },
    {
      id: "mid",
      label: "Mid",
      supertypes: ["base"],
      attributes: [{ name: "extra", kind: "boolean" }],
    },
    { id: "abs", label: "Abs", abstract: true, attributes: [] },
  ],
  portTypes: [],
  relationTypes: [],
  constraints: [],
  limits: {},
  notes: [],
};

const otherProfile: Profile = {
  id: "other@2",
  name: "other",
  version: 2,
  completeness: "complete",
  entityTypes: [{ id: "beta", label: "Beta", attributes: [] }],
  portTypes: [],
  relationTypes: [],
  constraints: [],
  limits: {},
  notes: [],
};

function documentWithDefinitions(definitions: SemanticDocument["typeDefinitions"]): SemanticDocument {
  return { ...baseDocument(["resolver@2"]), typeDefinitions: definitions };
}

describe("the shared resolver", () => {
  it("resolves a direct profile type with its own schema", () => {
    const resolver = createTypeResolver(baseDocument(["resolver@2"]));
    const resolution = resolver.resolve(resolverProfile, "base");
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) throw new Error("unreachable");
    expect(resolution.resolved.ancestry).toEqual(["base"]);
    expect(resolution.resolved.familyType).toBe("base");
    expect(resolution.resolved.schemas).toEqual([{ name: "title", kind: "text", maxLength: 50 }]);
    expect(resolution.resolved.container).toBe(false);
    expect(resolution.resolved.abstract).toBe(false);
  });

  it("follows a document refinement chain, base first", () => {
    const document = documentWithDefinitions({
      d1: { id: "d1", profile: "resolver@2", baseType: "base", attributes: [{ name: "dattr", kind: "text" }] },
      d2: {
        id: "d2",
        profile: "resolver@2",
        baseType: "d1",
        attributes: [{ name: "d2attr", kind: "boolean" }],
      },
    });
    const resolution = createTypeResolver(document).resolve(resolverProfile, "d2");
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) throw new Error("unreachable");
    expect(resolution.resolved.ancestry).toEqual(["d2", "d1", "base"]);
    expect(resolution.resolved.familyType).toBe("base");
    expect(resolution.resolved.schemas.map((schema) => schema.name)).toEqual(["title", "dattr", "d2attr"]);
  });

  it("follows profile supertypes depth-first", () => {
    const resolution = createTypeResolver(baseDocument(["resolver@2"])).resolve(resolverProfile, "mid");
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) throw new Error("unreachable");
    expect(resolution.resolved.ancestry).toEqual(["mid", "base"]);
    expect(resolution.resolved.familyType).toBe("mid");
    expect(resolution.resolved.schemas.map((schema) => schema.name)).toEqual(["title", "extra"]);
  });

  it("refuses an unknown start type with the native literal", () => {
    const resolution = createTypeResolver(baseDocument(["resolver@2"])).resolve(resolverProfile, "nope");
    expect(resolution.ok).toBe(false);
    if (resolution.ok) throw new Error("unreachable");
    expect(resolution.diagnostic).toEqual({
      code: "unknown-entity-type",
      severity: "error",
      path: "profiles.resolver@2.entityTypes.nope",
      message: "neither profile resolver@2 nor the document declares entity type nope",
      details: { type: "nope", profile: "resolver@2" },
    });
  });

  it("refuses an unknown refinement base at the definition", () => {
    const document = documentWithDefinitions({
      dx: { id: "dx", profile: "resolver@2", baseType: "nope", attributes: [] },
    });
    expect(validateDocument(document, scopedOptions([resolverProfile]))).toEqual([
      {
        code: "unknown-entity-type",
        severity: "error",
        path: "typeDefinitions.dx.baseType",
        message: "profile resolver@2 does not declare base type nope",
      },
    ]);
  });

  it("refuses a cross-owner base without an admitted join", () => {
    const document = {
      ...baseDocument(["resolver@2", "other@2"]),
      typeDefinitions: {
        x: { id: "x", profile: "resolver@2" as const, baseType: "beta", attributes: [] },
      },
    };
    // `beta` exists, but in another profile with no admitted join: the owning
    // context still refuses it.
    expect(validateDocument(document, scopedOptions([resolverProfile, otherProfile]))).toEqual([
      {
        code: "unknown-entity-type",
        severity: "error",
        path: "typeDefinitions.x.baseType",
        message: "profile resolver@2 does not declare base type beta",
      },
    ]);
  });

  it("refuses a refinement cycle with the visited chain", () => {
    const document = documentWithDefinitions({
      a: { id: "a", profile: "resolver@2", baseType: "b", attributes: [] },
      b: { id: "b", profile: "resolver@2", baseType: "a", attributes: [] },
    });
    const resolution = createTypeResolver(document).resolve(resolverProfile, "a");
    expect(resolution.ok).toBe(false);
    if (resolution.ok) throw new Error("unreachable");
    expect(resolution.diagnostic).toEqual({
      code: "type-definition-conflict",
      severity: "error",
      path: "typeDefinitions.a.baseType",
      message: "type definition a closes base cycle a>b>a",
      refs: [],
      details: { check: "resolution-cycle", cycle: "a>b>a" },
    });
    // Each definition that closes a cycle is reported once, in key order.
    expect(validateDocument(document, scopedOptions([resolverProfile])).map((entry) => entry.path)).toEqual([
      "typeDefinitions.a.baseType",
      "typeDefinitions.b.baseType",
    ]);
  });

  it("refuses an inherited attribute redeclaration with the native literal and no refs", () => {
    const document = documentWithDefinitions({
      r: {
        id: "r",
        profile: "resolver@2",
        baseType: "base",
        attributes: [{ name: "title", kind: "boolean" }],
      },
    });
    const diagnostics = validateDocument(document, scopedOptions([resolverProfile]));
    expect(diagnostics).toEqual([
      {
        code: "type-definition-conflict",
        severity: "error",
        path: "typeDefinitions.r.attributes.title",
        message:
          "type definition r redeclares title, which base type base already declares; refinements are additive only",
        details: { attribute: "title", baseType: "base" },
      },
    ]);
    expect("refs" in (diagnostics[0] as object)).toBe(false);
  });

  it("keeps a refinement of an abstract base instantiable, and refuses the base itself", () => {
    const document: SemanticDocument = {
      ...documentWithDefinitions({
        conc: { id: "conc", profile: "resolver@2", baseType: "abs", attributes: [] },
      }),
      entities: {
        "entity:ok": ent("ok", "resolver@2", "conc"),
        "entity:bad": ent("bad", "resolver@2", "abs"),
      },
    };
    expect(validateDocument(document, scopedOptions([resolverProfile]))).toEqual([
      {
        code: "abstract-instantiated",
        severity: "error",
        path: "entities.entity:bad.type",
        message: "abstract type abs cannot be instantiated as an entity",
        refs: ["entity:bad"],
        details: { type: "abs" },
      },
    ]);
  });

  it("caches per revision and profile context, and never crosses them", () => {
    const document = baseDocument(["resolver@2"]);
    const resolver = createTypeResolver(document);
    expect(resolver.revision).toBe(0);
    const first = resolver.resolve(resolverProfile, "base");
    expect(resolver.resolve(resolverProfile, "base")).toBe(first);
    // Another profile context never shares the entry.
    expect(resolver.resolve(otherProfile, "base")).not.toBe(first);
    // A revision change rescopes the cache: the same query recomputes.
    (document as { revision: number }).revision = 1;
    expect(resolver.resolve(resolverProfile, "base")).not.toBe(first);
  });

  it("refuses an explicit legacy row for a non-retained @1 profile", () => {
    // §5.3.1 reserves legacy rows for the four retained @1 identities: the
    // binding gate refuses before any native abstract-shape check runs.
    const legacyProfile: Profile = { ...resolverProfile, id: "resolver@1", version: 1 };
    const document: SemanticDocument = {
      ...baseDocument(["resolver@1"]),
      entities: { "entity:bad": ent("bad", "resolver@1", "abs") },
    };
    const diagnostics = validateDocument(document, explicitLegacyOptions([legacyProfile]));
    expect(diagnostics).toEqual([
      {
        code: "type-definition-conflict",
        severity: "error",
        path: "bindings.rows[0]",
        message: "executor binding for resolver@1 must use scoped-constraints@1, not legacy-constraints@1",
        refs: [],
        details: { profile: "resolver@1" },
      },
    ]);
  });

  it("validates an entity through the refinement chain, including text bounds", () => {
    const document: SemanticDocument = {
      ...documentWithDefinitions({
        d1: { id: "d1", profile: "resolver@2", baseType: "base", attributes: [] },
      }),
      entities: {
        "entity:e": ent("e", "resolver@2", "d1", { title: text("way too long ".repeat(10)) }),
      },
    };
    expect(validateDocument(document, scopedOptions([resolverProfile]))).toEqual([
      {
        code: "text-too-long",
        severity: "error",
        path: "entities.entity:e.attributes.title",
        message: "text is 130 characters, the schema allows 50",
        details: { length: 130, maxLength: 50 },
      },
    ]);
  });
});

function buildLargeProfileAnd73NodeFixture(): {
  readonly profile: Profile;
  readonly document: SemanticDocument;
  readonly view: ViewDocument;
} {
  const paddingText = "descriptor-payload-".repeat(20);
  const entityTypes: EntityTypeDeclaration[] = [];
  for (let index = 0; index < 73; index += 1) {
    entityTypes.push({
      id: `node-type-${index}`,
      label: `Node Type ${index}`,
      ...(index % 5 === 0 ? { container: true } : {}),
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 120 },
        { name: "summary", kind: "text", maxLength: 500, pattern: "^[a-z0-9-]+$", patternName: "slug" },
        {
          name: `spec-${index}`,
          kind: "enum",
          values: [`alpha-${paddingText.slice(0, 120)}`, `beta-${paddingText.slice(0, 120)}`, `gamma-${paddingText.slice(0, 120)}`],
        },
        {
          name: `meta-${index}`,
          kind: "enum",
          values: [`delta-${paddingText.slice(0, 120)}`, `epsilon-${paddingText.slice(0, 120)}`],
        },
      ],
    });
  }
  const profile: Profile = {
    id: "large-perf@2",
    name: "large-perf",
    version: 2,
    completeness: "complete",
    entityTypes,
    portTypes: [],
    relationTypes: [
      {
        id: "flow",
        label: "Flow",
        direction: "directed",
        roles: [
          { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
          { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
        ],
      },
    ],
    constraints: [],
    limits: {},
    notes: Array.from({ length: 80 }, (_, idx) => `note-${idx}:${paddingText}`),
  };

  const entities: Record<string, Entity> = {};
  const relations: Record<string, Relation> = {};
  const entityOccurrences: Record<string, ViewDocument["entityOccurrences"][string]> = {};
  const relationOccurrences: Record<string, ViewDocument["relationOccurrences"][string]> = {};

  for (let index = 0; index < 73; index += 1) {
    const id = `n${index}`;
    entities[entityRef(id)] = ent(id, "large-perf@2", `node-type-${index}`, {
      name: text(`Node ${index}`),
      summary: text(`node-${index}`),
    });
    entityOccurrences[occurrenceRef(id)] = {
      id: occurrenceRef(id),
      entity: entityRef(id),
      geometry: { x: (index % 10) * 200, y: Math.floor(index / 10) * 140, width: 160, height: 80 },
    };
    if (index > 0) {
      const relId = `e${index}`;
      relations[relationRef(relId)] = rel(relId, "large-perf@2", "flow", [
        { role: "source", target: entityRef(`n${index - 1}`) },
        { role: "target", target: entityRef(id) },
      ]);
      relationOccurrences[occurrenceRef(relId)] = {
        id: occurrenceRef(relId),
        relation: relationRef(relId),
        endpoints: [
          { role: "source", occurrence: occurrenceRef(`n${index - 1}`) },
          { role: "target", occurrence: occurrenceRef(id) },
        ],
      };
    }
  }

  const document: SemanticDocument = {
    ...baseDocument(["large-perf@2"]),
    revision: 1,
    entities,
    relations,
  };
  const view: ViewDocument = {
    ...createView({ viewId: viewRef("perf-73"), semanticDocumentId: document.documentId }),
    revision: 1,
    entityOccurrences,
    relationOccurrences,
  };
  return { profile, document, view };
}

describe("profile digest memoisation and invalidation", () => {
  it("re-hashes when a profile changes with the same id or shallow/array mutation", () => {
    const base: Profile = {
      id: "mutable-check@2",
      name: "mutable-check",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "item", label: "Item", container: false, attributes: [{ name: "title", kind: "text", maxLength: 10 }] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const document = baseDocument(["mutable-check@2"]);
    const resolver = createTypeResolver(document);

    const first = resolver.resolve(base, "item");
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("unreachable");
    expect(first.resolved.container).toBe(false);
    expect(first.resolved.schemas).toEqual([{ name: "title", kind: "text", maxLength: 10 }]);

    // New profile object with the same id and version, changed content.
    const replaced: Profile = {
      ...base,
      entityTypes: [
        {
          id: "item",
          label: "Item",
          container: true,
          foldable: true,
          attributes: [{ name: "title", kind: "text", maxLength: 5 }],
        },
      ],
    };
    const second = resolver.resolve(replaced, "item");
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error("unreachable");
    expect(second).not.toBe(first);
    expect(second.resolved.container).toBe(true);
    expect(second.resolved.foldable).toBe(true);
    expect(second.resolved.schemas).toEqual([{ name: "title", kind: "text", maxLength: 5 }]);

    // In-place array push and shallow property update on the same object reference.
    const mutable = {
      ...base,
      entityTypes: [...base.entityTypes],
    };
    const beforePush = resolver.resolve(mutable, "extra");
    expect(beforePush.ok).toBe(false);
    (mutable.entityTypes as EntityTypeDeclaration[]).push({
      id: "extra",
      label: "Extra",
      foldable: true,
      attributes: [],
    });
    const afterPush = resolver.resolve(mutable, "extra");
    expect(afterPush.ok).toBe(true);
    if (!afterPush.ok) throw new Error("unreachable");
    expect(afterPush.resolved.foldable).toBe(true);

    (mutable as { entityTypes: EntityTypeDeclaration[] }).entityTypes = [
      { id: "item", label: "Item", container: true, attributes: [] },
    ];
    const afterReplaceArray = resolver.resolve(mutable, "item");
    expect(afterReplaceArray.ok).toBe(true);
    if (!afterReplaceArray.ok) throw new Error("unreachable");
    expect(afterReplaceArray.resolved.container).toBe(true);

    // Revision bump clears memoised profile digests so even deep in-place mutations re-hash.
    (mutable.entityTypes[0] as { foldable?: boolean }).foldable = true;
    (document as { revision: number }).revision = 1;
    const afterRevisionBump = resolver.resolve(mutable, "item");
    expect(afterRevisionBump.ok).toBe(true);
    if (!afterRevisionBump.ok) throw new Error("unreachable");
    expect(afterRevisionBump.resolved.foldable).toBe(true);
  });

  it("validates a generated 73-node fixture against an ~80 KB profile within budget", () => {
    const { profile, document, view } = buildLargeProfileAnd73NodeFixture();
    expect(JSON.stringify(profile).length).toBeGreaterThanOrEqual(80_000);
    expect(Object.keys(document.entities)).toHaveLength(73);

    const options = scopedOptions([profile]);
    // Warm JIT once on a separate tiny resolver, then measure deterministic 73-node run.
    createProfileRegistry([profile]);

    const startMs = performance.now();
    const docDiagnostics = validateDocument(document, options);
    const viewDiagnostics = validateView(view, document, options);
    const elapsedMs = performance.now() - startMs;

    expect(docDiagnostics).toEqual([]);
    expect(viewDiagnostics).toEqual([]);
    expect(elapsedMs).toBeLessThan(250);
  });
});
