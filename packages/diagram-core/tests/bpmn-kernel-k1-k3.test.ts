/**
 * CE-48 - `diagram-core` kernel K1-K3 (SPEC_EVOL_GD_BPMN_MODDLE_COVERAGE.md:283-338).
 */
import { describe, expect, it } from "vitest";

import {
  GENERIC_PROFILE_ID,
  bpmn2Profile, m3ProfileRegistry, allProfilesRegistry, createBpmnModdleRegistry, shippedExecutorBindings,
  SCOPED_CONSTRAINTS_ADAPTER,
  applyInverse,
  applyTransaction,
  createProfileRegistry,
  createTypeResolver,
  createView,
  defaultProfileRegistry,
  entityRef,
  externalReference,
  formatDiagnostics,
  isExportableLocalId,
  isSynthesizedLocalId,
  occurrenceRef,
  portRef,
  serialiseContent,
  structValue,
  text,
  validateAttributeValue,
  validateDocument,
  validateGlobalIdSpace,
  validateProfile,
  validateState,
  validateView,
  viewRef,
  type Entity,
  type Profile,
  type SemanticDocument,
} from "../src/index.js";
import { distinctErrorCodes, readFixture, stateOf } from "./fixtures.js";
import { baseDocument, ent, scopedOptions } from "./m3-helpers.js";

const base = stateOf(readFixture("valid/generic-state.json"));
const codesOf = (document: SemanticDocument): readonly string[] =>
  distinctErrorCodes(validateState({ document, views: base.views }, { registry: defaultProfileRegistry }));

const rawEntity = (id: string, type = "node"): Entity =>
  ({
    id,
    profile: GENERIC_PROFILE_ID,
    type,
    attributes: { name: { kind: "text", value: id } },
  }) as unknown as Entity;

const withEntity = (id: string, type = "node"): SemanticDocument => ({
  ...base.document,
  entities: { ...base.document.entities, [`entity:${id}`]: rawEntity(`entity:${id}`, type) },
});

describe("K3 - LOCAL_ID accepts XML NCNames and ~<base32> synthesized keys", () => {
  it("accepts leading underscore (_BPMNShape_StartEvent_2) and non-ASCII NCNames (Événement_1, a·b)", () => {
    expect(isExportableLocalId("_BPMNShape_StartEvent_2")).toBe(true);
    expect(isExportableLocalId("Événement_1")).toBe(true);
    expect(isExportableLocalId("a·b")).toBe(true);
    expect(isExportableLocalId("gateway.")).toBe(true);
    expect(isExportableLocalId("task-")).toBe(true);
    expect(entityRef("_BPMNShape_StartEvent_2")).toBe("entity:_BPMNShape_StartEvent_2");
    expect(entityRef("Événement_1")).toBe("entity:Événement_1");
    expect(codesOf(withEntity("_BPMNShape_StartEvent_2"))).not.toContain("malformed-ref");
    expect(codesOf(withEntity("Événement_1"))).not.toContain("malformed-ref");
  });

  it("refuses malformed ids (colon, space, empty, leading dash)", () => {
    for (const bad of ["a:b", "a b", "", "-task"]) {
      expect(isExportableLocalId(bad)).toBe(false);
      expect(codesOf(withEntity(bad))).toContain("malformed-ref");
    }
  });

  it("accepts synthesized `~<base32>` keys in LOCAL_ID while flagging them non-exportable", () => {
    expect(isSynthesizedLocalId("~chz3nq")).toBe(true);
    expect(isExportableLocalId("~chz3nq")).toBe(false);
    expect(isSynthesizedLocalId("chz3nq")).toBe(false);
    expect(entityRef("~chz3nq")).toBe("entity:~chz3nq");
    expect(codesOf(withEntity("~chz3nq"))).not.toContain("malformed-ref");
    expect(isExportableLocalId("2start")).toBe(false);
  });
});

describe("K3 - global xsd:ID uniqueness across namespaces", () => {
  const globalProfile: Profile = {
    id: "global-id@2",
    name: "global-id",
    version: 2,
    completeness: "complete",
    entityTypes: [
      { id: "item", label: "Item", attributes: [{ name: "name", kind: "text", maxLength: 100 }] },
    ],
    portTypes: [],
    relationTypes: [],
    constraints: [{ kind: "global-id-space" }],
    limits: {},
    notes: [],
  };

  it("refuses cross-namespace local id collision when global-id-space is active", () => {
    const doc: SemanticDocument = {
      ...baseDocument(["global-id@2"]),
      entities: { "entity:dup": ent("dup", "global-id@2", "item") },
      ports: {
        "port:dup": {
          id: portRef("dup"),
          profile: "global-id@2",
          type: "p",
          owner: entityRef("dup"),
          name: "dup",
          direction: "out",
          attributes: {},
        },
      },
    };
    const codes = distinctErrorCodes(
      validateState({ document: doc, views: {} }, scopedOptions([globalProfile])),
    );
    expect(codes).toContain("duplicate-id");
  });

  it("skips synthesized `~` keys from xsd:ID collision and validates clean states", () => {
    const doc = {
      ...baseDocument(["global-id@2"]),
      entities: { "entity:~chz3nq": ent("~chz3nq", "global-id@2", "item") },
      ports: {},
    };
    expect(validateGlobalIdSpace({ document: doc, views: {} })).toEqual([]);
  });
});

describe("K2 - typed reference.targetTypes with subsumption", () => {
  const k2Profile: Profile = {
    id: "k2-test@2",
    name: "k2-test",
    version: 2,
    completeness: "complete",
    entityTypes: [
      { id: "base-target", label: "Base", abstract: true, attributes: [] },
      { id: "sub-target", label: "Sub", supertypes: ["base-target"], attributes: [] },
      { id: "other", label: "Other", attributes: [] },
      {
        id: "holder",
        label: "Holder",
        attributes: [{ name: "targetRef", kind: "reference", refKind: "entity", targetTypes: ["base-target"] }],
      },
    ],
    portTypes: [],
    relationTypes: [],
    constraints: [],
    limits: {},
    notes: [],
  };

  const docWithTarget = (target: string): SemanticDocument => ({
    ...baseDocument(["k2-test@2"]),
    entities: {
      "entity:sub": ent("sub", "k2-test@2", "sub-target"),
      "entity:other": ent("other", "k2-test@2", "other"),
      "entity:holder": ent("holder", "k2-test@2", "holder", {
        targetRef: { kind: "reference", value: target },
      }),
    },
  });

  it("accepts a reference whose target is a subtype of targetTypes", () => {
    expect(
      distinctErrorCodes(validateState({ document: docWithTarget("entity:sub"), views: {} }, scopedOptions([k2Profile]))),
    ).toEqual([]);
  });

  it("refuses a reference outside targetTypes with reference-target-type", () => {
    expect(
      distinctErrorCodes(validateState({ document: docWithTarget("entity:other"), views: {} }, scopedOptions([k2Profile]))),
    ).toEqual(["reference-target-type"]);
  });

  it("checks reference.targetTypes on each item of a collection attribute", () => {
    const listProfile: Profile = {
      ...k2Profile,
      id: "k2-list@2",
      entityTypes: [
        ...k2Profile.entityTypes,
        {
          id: "list-holder",
          label: "List holder",
          attributes: [
            {
              name: "refs",
              kind: "collection",
              item: { kind: "reference", refKind: "entity", targetTypes: ["base-target"] },
              maxItems: 10,
            },
          ],
        },
      ],
    };
    const doc: SemanticDocument = {
      ...baseDocument(["k2-list@2"]),
      entities: {
        "entity:sub": ent("sub", "k2-list@2", "sub-target"),
        "entity:other": ent("other", "k2-list@2", "other"),
        "entity:holder": ent("holder", "k2-list@2", "list-holder", {
          refs: {
            kind: "collection",
            items: [
              { kind: "reference", value: "entity:sub" },
              { kind: "reference", value: "entity:other" },
            ],
          },
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(doc, scopedOptions([listProfile])))).toEqual(["reference-target-type"]);
  });
});

describe("K1 - TypeRef, supplants and struct subsumption", () => {
  const diProfile: Profile = {
    id: "di@2",
    name: "di",
    version: 2,
    completeness: "complete",
    entityTypes: [
      {
        id: "Diagram",
        label: "Diagram",
        abstract: true,
        attributes: [{ name: "rootElement", kind: "text", maxLength: 50 }],
      },
      {
        id: "Shape",
        label: "Shape",
        abstract: true,
        attributes: [{ name: "bounds", kind: "text", maxLength: 20 }],
      },
    ],
    portTypes: [],
    relationTypes: [],
    constraints: [],
    limits: {},
    notes: [],
  };

  const bpmndiProfile: Profile = {
    id: "bpmndi@2",
    name: "bpmndi",
    version: 2,
    completeness: "complete",
    entityTypes: [
      {
        id: "BPMNDiagram",
        label: "BPMN Diagram",
        supertypes: ["di@2#Diagram"],
        attributes: [{ name: "plane", kind: "text", maxLength: 80, supplants: "Diagram#rootElement" }],
      },
      {
        id: "BPMNShape",
        label: "BPMN Shape",
        supertypes: ["bpmndi@2#ShapeBase", "di@2#Shape"],
        attributes: [{ name: "bounds", kind: "text", maxLength: 100, supplants: "Shape#bounds" }],
      },
      {
        id: "ShapeBase",
        label: "Shape Base",
        abstract: true,
        attributes: [{ name: "label", kind: "text", maxLength: 60 }],
      },
      {
        id: "Expression",
        label: "Expression",
        abstract: true,
        attributes: [{ name: "body", kind: "text" }],
      },
      {
        id: "FormalExpression",
        label: "Formal Expression",
        supertypes: ["Expression"],
        attributes: [{ name: "language", kind: "text" }],
      },
      {
        id: "SequenceFlow",
        label: "Sequence Flow",
        attributes: [{ name: "condition", kind: "struct", targetTypes: ["Expression"] }],
      },
    ],
    portTypes: [],
    relationTypes: [],
    constraints: [],
    limits: {},
    notes: [],
  };

  it("resolves cross-profile and same-profile TypeRef supertypes depth-first", () => {
    const reg = createProfileRegistry([diProfile, bpmndiProfile]);
    expect(validateProfile(bpmndiProfile, SCOPED_CONSTRAINTS_ADAPTER, reg)).toEqual([]);
    const resolver = createTypeResolver(baseDocument(["di@2", "bpmndi@2"]), reg);
    const shapeRes = resolver.resolve(bpmndiProfile, "BPMNShape");
    expect(shapeRes.ok).toBe(true);
    if (!shapeRes.ok) return;
    expect(shapeRes.resolved.ancestry).toEqual(["BPMNShape", "ShapeBase", "di@2#Shape"]);
    expect(shapeRes.resolved.schemas).toEqual([
      { name: "label", kind: "text", maxLength: 60 },
      { name: "bounds", kind: "text", maxLength: 100, supplants: "Shape#bounds" },
    ]);
  });

  it("replaces an inherited attribute of a different name when supplants is declared", () => {
    const reg = createProfileRegistry([diProfile, bpmndiProfile]);
    const resolver = createTypeResolver(baseDocument(["di@2", "bpmndi@2"]), reg);
    const diagRes = resolver.resolve(bpmndiProfile, "BPMNDiagram");
    expect(diagRes.ok).toBe(true);
    if (!diagRes.ok) return;
    expect(diagRes.resolved.schemas.map((s) => s.name)).toEqual(["plane"]);

    const withPlane: SemanticDocument = {
      ...baseDocument(["di@2", "bpmndi@2"]),
      entities: { "entity:d1": ent("d1", "bpmndi@2", "BPMNDiagram", { plane: text("P1") }) },
    };
    expect(validateDocument(withPlane, scopedOptions([diProfile, bpmndiProfile]))).toEqual([]);

    const withSupplanted: SemanticDocument = {
      ...baseDocument(["di@2", "bpmndi@2"]),
      entities: { "entity:d1": ent("d1", "bpmndi@2", "BPMNDiagram", { rootElement: text("R1") }) },
    };
    expect(distinctErrorCodes(validateDocument(withSupplanted, scopedOptions([diProfile, bpmndiProfile])))).toEqual([
      "attribute-not-in-schema",
    ]);
  });

  it("still refuses conflicting inherited schemas without supplants", () => {
    const conflicting: Profile = {
      id: "conflict@2",
      name: "conflict",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "A", label: "A", abstract: true, attributes: [{ name: "x", kind: "text" }] },
        { id: "B", label: "B", supertypes: ["A"], attributes: [{ name: "x", kind: "boolean" }] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    expect(distinctErrorCodes(validateProfile(conflicting, SCOPED_CONSTRAINTS_ADAPTER))).toEqual(["attribute-conflict"]);
  });

  it("accepts a subtype of StructSchema.targetTypes by subsumption", () => {
    const doc: SemanticDocument = {
      ...baseDocument(["di@2", "bpmndi@2"]),
      entities: {
        "entity:sf1": ent("sf1", "bpmndi@2", "SequenceFlow", {
          condition: structValue("FormalExpression", { body: text("x > 0"), language: text("FEEL") }),
        }),
      },
    };
    expect(validateDocument(doc, scopedOptions([diProfile, bpmndiProfile]))).toEqual([]);
  });
});

describe("K3 - external-reference scalar kind and import validation", () => {
  const importProfile: Profile = {
    id: "ext-test@2",
    name: "ext-test",
    version: 2,
    completeness: "complete",
    entityTypes: [
      {
        id: "Import",
        label: "Import",
        attributes: [{ name: "namespace", kind: "text", required: true }],
      },
      {
        id: "SubImport",
        label: "SubImport",
        supertypes: ["Import"],
        attributes: [],
      },
      {
        id: "Call",
        label: "Call",
        attributes: [
          { name: "external", kind: "external-reference" },
          { name: "flexRef", kind: "reference", refKind: "entity", allowExternal: true },
          { name: "calledElement", kind: "text" },
        ],
      },
    ],
    portTypes: [],
    relationTypes: [],
    constraints: [{ kind: "external-import-namespace", importType: "Import", namespaceAttribute: "namespace" }],
    limits: {},
    notes: [],
  };

  it("builds and validates external-reference shape (non-empty namespace and NCName local)", () => {
    const val = externalReference("http://example.com/bpmn", "OrderProcess");
    expect(val).toEqual({ kind: "external-reference", namespace: "http://example.com/bpmn", local: "OrderProcess" });
    expect(validateAttributeValue({ name: "ext", kind: "external-reference" }, val, "at")).toEqual([]);
    expect(
      distinctErrorCodes(
        validateAttributeValue(
          { name: "ext", kind: "external-reference" },
          externalReference("", "OrderProcess"),
          "at",
        ),
      ),
    ).toEqual(["malformed-ref"]);
    expect(
      distinctErrorCodes(
        validateAttributeValue(
          { name: "ext", kind: "external-reference" },
          externalReference("http://example.com/bpmn", "~chz3nq"),
          "at",
        ),
      ),
    ).toEqual(["malformed-ref"]);
  });

  it("accepts external-reference when a matching Import exists and refuses without one", () => {
    const validDoc: SemanticDocument = {
      ...baseDocument(["ext-test@2"]),
      entities: {
        "entity:imp1": ent("imp1", "ext-test@2", "SubImport", {
          namespace: text("http://example.com/imported"),
        }),
        "entity:c1": ent("c1", "ext-test@2", "Call", {
          external: externalReference("http://example.com/imported", "_Process_1"),
          flexRef: externalReference("http://example.com/imported", "Événement_Ext"),
          calledElement: text("SomeExternalProcessId"),
        }),
      },
    };
    expect(validateDocument(validDoc, scopedOptions([importProfile]))).toEqual([]);

    const missingImportDoc: SemanticDocument = {
      ...baseDocument(["ext-test@2"]),
      entities: {
        "entity:c1": ent("c1", "ext-test@2", "Call", {
          external: externalReference("http://example.com/missing", "OrderProcess"),
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(missingImportDoc, scopedOptions([importProfile])))).toEqual([
      "external-reference-import-missing",
    ]);
  });
});

describe("PR 426 regressions — P1 & P2 findings", () => {
  it("P1.1: resolves cross-profile & qualified targetTypes, rejects foreign same-named types, and rebinds struct owner", () => {
    const bpmn = bpmn2Profile;
    const dc: Profile = {
      id: "dc@2",
      name: "dc",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "Point", label: "Point", attributes: [{ name: "x", kind: "text" }] },
        {
          id: "Bounds",
          label: "Bounds",
          abstract: true,
          attributes: [{ name: "origin", kind: "struct", targetTypes: ["Point"] }],
        },
        { id: "SubBounds", label: "SubBounds", supertypes: ["Bounds"], attributes: [] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const other: Profile = {
      id: "other@2",
      name: "other",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "Task", label: "ForeignTask", attributes: [] },
        { id: "Bounds", label: "ForeignBounds", attributes: [] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const bpmndi: Profile = {
      id: "bpmndi@2",
      name: "bpmndi",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "Task", label: "LocalTask", attributes: [] },
        { id: "Bounds", label: "LocalBounds", attributes: [] },
        {
          id: "Shape",
          label: "Shape",
          attributes: [
            { name: "bpmnElement", kind: "reference", refKind: "entity", targetTypes: ["bpmn@2#BaseElement"] },
            { name: "qualifiedSelf", kind: "reference", refKind: "entity", targetTypes: ["bpmndi@2#Task"] },
            { name: "localOnly", kind: "reference", refKind: "entity", targetTypes: ["Task"] },
            { name: "bounds", kind: "struct", targetTypes: ["dc@2#Bounds"] },
            { name: "localBounds", kind: "struct", targetTypes: ["Bounds"] },
          ],
        },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const profiles = [bpmn, dc, other, bpmndi];
    const reg = createProfileRegistry(profiles);
    const resolver = createTypeResolver(baseDocument(["bpmn@2", "dc@2", "other@2", "bpmndi@2"]), reg);

    // resolver.ts:345 — cross-profile TypeRef preserves abstract flag
    const absRes = resolver.resolve(bpmndi, "dc@2#Bounds");
    expect(absRes.ok && absRes.resolved.abstract).toBe(true);

    // Valid cross-profile reference, qualified self reference, and cross-profile nested struct
    const validDoc: SemanticDocument = {
      ...baseDocument(["bpmn@2", "dc@2", "other@2", "bpmndi@2"]),
      entities: {
        "entity:b1": ent("b1", "bpmn@2", "Task"),
        "entity:l1": ent("l1", "bpmndi@2", "Task"),
        "entity:s1": ent("s1", "bpmndi@2", "Shape", {
          bpmnElement: { kind: "reference", value: "entity:b1" },
          qualifiedSelf: { kind: "reference", value: "entity:l1" },
          localOnly: { kind: "reference", value: "entity:l1" },
          bounds: structValue("dc@2#SubBounds", { origin: structValue("Point", { x: text("0") }) }),
          localBounds: structValue("Bounds", {}),
        }),
      },
    };
    expect(validateDocument(validDoc, scopedOptions(profiles))).toEqual([]);

    // Local targetTypes: ["Task"] MUST reject foreign other@2#Task
    const foreignRefDoc: SemanticDocument = {
      ...baseDocument(["bpmn@2", "dc@2", "other@2", "bpmndi@2"]),
      entities: {
        "entity:f1": ent("f1", "other@2", "Task"),
        "entity:s1": ent("s1", "bpmndi@2", "Shape", {
          localOnly: { kind: "reference", value: "entity:f1" },
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(foreignRefDoc, scopedOptions(profiles)))).toEqual([
      "reference-target-type",
    ]);

    // Local struct targetTypes: ["Bounds"] MUST reject foreign other@2#Bounds
    const foreignStructDoc: SemanticDocument = {
      ...baseDocument(["bpmn@2", "dc@2", "other@2", "bpmndi@2"]),
      entities: {
        "entity:s1": ent("s1", "bpmndi@2", "Shape", {
          localBounds: structValue("other@2#Bounds", {}),
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(foreignStructDoc, scopedOptions(profiles)))).toEqual([
      "struct-type-not-allowed",
    ]);
  });

  it("P1.2: refuses non-string localId values coerced by RegExp.test", () => {
    for (const bad of [undefined, null, true, 42] as unknown as string[]) {
      expect(isExportableLocalId(bad)).toBe(false);
      expect(isSynthesizedLocalId(bad)).toBe(false);
      expect(
        distinctErrorCodes(
          validateAttributeValue(
            { name: "ext", kind: "external-reference" },
            { kind: "external-reference", namespace: "http://example.com", local: bad } as never,
            "at",
          ),
        ),
      ).toEqual(["malformed-ref"]);
    }
  });

  it("P1.3: handles diamond supplants cleanly and rejects unqualified/disjoint supplants conflicts", () => {
    const diamondProfile: Profile = {
      id: "diamond@2",
      name: "diamond",
      version: 2,
      completeness: "complete",
      entityTypes: [
        {
          id: "A",
          label: "A",
          abstract: true,
          attributes: [
            { name: "rootElement", kind: "text", maxLength: 10 },
            { name: "x", kind: "text", maxLength: 10 },
          ],
        },
        {
          id: "B",
          label: "B",
          supertypes: ["A"],
          attributes: [
            { name: "plane", kind: "text", maxLength: 80, supplants: "A#rootElement" },
            { name: "x", kind: "text", maxLength: 50, supplants: "A#x" },
          ],
        },
        { id: "C", label: "C", supertypes: ["A"], attributes: [] },
        { id: "D", label: "D", supertypes: ["B", "C"], attributes: [] },
        { id: "DRev", label: "DRev", supertypes: ["C", "B"], attributes: [] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    expect(validateProfile(diamondProfile, SCOPED_CONSTRAINTS_ADAPTER)).toEqual([]);
    const resolver = createTypeResolver(baseDocument(["diamond@2"]));
    for (const id of ["D", "DRev"]) {
      const res = resolver.resolve(diamondProfile, id);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.resolved.schemas.map((s) => s.name)).toEqual(["plane", "x"]);
      expect(res.resolved.schemas.find((s) => s.name === "x")).toEqual({
        name: "x",
        kind: "text",
        maxLength: 50,
        supplants: "A#x",
      });
    }

    // supplants: "Inexistant#x" must NOT mask conflict with A#x
    const badPrefixProfile: Profile = {
      id: "bad-supplants@2",
      name: "bad-supplants",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "A", label: "A", abstract: true, attributes: [{ name: "x", kind: "text" }] },
        {
          id: "B",
          label: "B",
          supertypes: ["A"],
          attributes: [{ name: "x", kind: "boolean", supplants: "Inexistant#x" }],
        },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    expect(distinctErrorCodes(validateProfile(badPrefixProfile, SCOPED_CONSTRAINTS_ADAPTER))).toEqual([
      "attribute-conflict",
    ]);
    expect(resolver.resolve(badPrefixProfile, "B").ok).toBe(false);

    // Disjoint branch C#x vs B#x (which only supplanted A#x) must conflict in both orders
    const disjointProfile: Profile = {
      id: "disjoint-supplants@2",
      name: "disjoint-supplants",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "A", label: "A", abstract: true, attributes: [{ name: "x", kind: "text", maxLength: 10 }] },
        {
          id: "B",
          label: "B",
          supertypes: ["A"],
          attributes: [{ name: "x", kind: "text", maxLength: 50, supplants: "A#x" }],
        },
        { id: "C", label: "C", abstract: true, attributes: [{ name: "x", kind: "boolean" }] },
        { id: "D", label: "D", supertypes: ["C", "B"], attributes: [] },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    expect(distinctErrorCodes(validateProfile(disjointProfile, SCOPED_CONSTRAINTS_ADAPTER))).toEqual([
      "attribute-conflict",
    ]);
    expect(resolver.resolve(disjointProfile, "D").ok).toBe(false);
  });

  it("P2.1: validates K6 Import structs, qualifies external-import-namespace, checks global-id-space in validateDocument, and passes registry in validateView", () => {
    const structImportProfile: Profile = {
      id: "struct-imp@2",
      name: "struct-imp",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "Import", label: "Import", attributes: [{ name: "namespace", kind: "text", required: true }] },
        {
          id: "Definitions",
          label: "Definitions",
          attributes: [{ name: "importDecl", kind: "struct", targetTypes: ["Import"] }],
        },
        {
          id: "Call",
          label: "Call",
          attributes: [{ name: "ext", kind: "external-reference" }],
        },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [
        { kind: "external-import-namespace", importType: "Import", namespaceAttribute: "namespace" },
        { kind: "global-id-space" },
      ],
      limits: {},
      notes: [],
    };

    const docWithStructImport: SemanticDocument = {
      ...baseDocument(["struct-imp@2"]),
      entities: {
        "entity:defs": ent("defs", "struct-imp@2", "Definitions", {
          importDecl: structValue("Import", { namespace: text("http://example.com/struct-ns") }),
        }),
        "entity:call": ent("call", "struct-imp@2", "Call", {
          ext: externalReference("http://example.com/struct-ns", "Target_1"),
        }),
      },
    };
    expect(validateDocument(docWithStructImport, scopedOptions([structImportProfile]))).toEqual([]);

    // validateProfile qualifies external-import-namespace
    const badImportType: Profile = {
      ...structImportProfile,
      constraints: [{ kind: "external-import-namespace", importType: "MissingImport", namespaceAttribute: "namespace" }],
    };
    expect(distinctErrorCodes(validateProfile(badImportType, SCOPED_CONSTRAINTS_ADAPTER))).toContain(
      "unknown-entity-type",
    );
    const badImportAttr: Profile = {
      ...structImportProfile,
      constraints: [{ kind: "external-import-namespace", importType: "Import", namespaceAttribute: "missingAttr" }],
    };
    expect(distinctErrorCodes(validateProfile(badImportAttr, SCOPED_CONSTRAINTS_ADAPTER))).toContain(
      "type-definition-conflict",
    );

    // validateDocument enforces global-id-space without validateState
    const dupDoc: SemanticDocument = {
      ...baseDocument(["struct-imp@2"]),
      entities: { "entity:dup": ent("dup", "struct-imp@2", "Call") },
      ports: {
        "port:dup": {
          id: portRef("dup"),
          profile: "struct-imp@2",
          type: "p",
          owner: entityRef("dup"),
          name: "dup",
          direction: "out",
          attributes: {},
        },
      },
    };
    expect(distinctErrorCodes(validateDocument(dupDoc, scopedOptions([structImportProfile])))).toContain("duplicate-id");

    // validateView passes options.registry to createTypeResolver (cross-profile foldable supertype)
    const foldBase: Profile = {
      id: "fold-base@2",
      name: "fold-base",
      version: 2,
      completeness: "complete",
      entityTypes: [{ id: "FoldableBase", label: "FoldableBase", abstract: true, foldable: true, attributes: [] }],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const foldSub: Profile = {
      id: "fold-sub@2",
      name: "fold-sub",
      version: 2,
      completeness: "complete",
      entityTypes: [{ id: "SubNode", label: "SubNode", supertypes: ["fold-base@2#FoldableBase"], attributes: [] }],
      portTypes: [],
      relationTypes: [],
      constraints: [],
      limits: {},
      notes: [],
    };
    const foldDoc: SemanticDocument = {
      ...baseDocument(["fold-base@2", "fold-sub@2"]),
      entities: { "entity:sub1": ent("sub1", "fold-sub@2", "SubNode") },
    };
    const foldView = {
      ...createView({ viewId: viewRef("v1"), semanticDocumentId: foldDoc.documentId }),
      entityOccurrences: {
        [occurrenceRef("occ1")]: {
          id: occurrenceRef("occ1"),
          entity: entityRef("sub1"),
          geometry: { x: 0, y: 0, width: 100, height: 60 },
        },
      },
      groups: {
        g1: { id: "g1", occurrence: occurrenceRef("occ1"), collapsed: true },
      },
    };
    expect(validateView(foldView, foldDoc, scopedOptions([foldBase, foldSub]))).toEqual([]);
  });

  it("P2.2: ignores non-external schemas and malformed refs in externalReferencesOf, and round-trips transactions", () => {
    const p: Profile = {
      id: "p2-2@2",
      name: "p2-2",
      version: 2,
      completeness: "complete",
      entityTypes: [
        { id: "Import", label: "Import", attributes: [{ name: "namespace", kind: "text", required: true }] },
        {
          id: "Item",
          label: "Item",
          attributes: [
            { name: "label", kind: "text" },
            { name: "refNoExt", kind: "reference", refKind: "entity" },
            { name: "ext", kind: "external-reference" },
          ],
        },
      ],
      portTypes: [],
      relationTypes: [],
      constraints: [{ kind: "external-import-namespace", importType: "Import", namespaceAttribute: "namespace" }],
      limits: {},
      notes: [],
    };
    const docWrongSchema: SemanticDocument = {
      ...baseDocument(["p2-2@2"]),
      entities: {
        "entity:i1": ent("i1", "p2-2@2", "Item", {
          label: externalReference("http://missing", "A"),
          refNoExt: externalReference("http://missing", "B"),
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(docWrongSchema, scopedOptions([p])))).toEqual([
      "attribute-type-mismatch",
    ]);

    const docMalformed: SemanticDocument = {
      ...baseDocument(["p2-2@2"]),
      entities: {
        "entity:i1": ent("i1", "p2-2@2", "Item", {
          ext: externalReference("", "bad:id"),
        }),
      },
    };
    expect(distinctErrorCodes(validateDocument(docMalformed, scopedOptions([p])))).toEqual(["malformed-ref"]);

    // applyTransaction + applyInverse round-trip on NCName, ~<base32>, and external-reference
    const initialDoc: SemanticDocument = {
      ...baseDocument(["p2-2@2"]),
      entities: {
        "entity:imp": ent("imp", "p2-2@2", "Import", { namespace: text("http://example.com/bpmn") }),
      },
    };
    const initialState = { document: initialDoc, views: {} };
    const before = serialiseContent(initialState);
    const tx = applyTransaction(
      initialState,
      {
        commandId: "tx-k3-roundtrip",
        baseRevision: 0,
        author: "test",
        commands: [
          {
            kind: "create-entity",
            entity: ent("_BPMNShape_StartEvent_2", "p2-2@2", "Item", {
              label: text("Start"),
              ext: externalReference("http://example.com/bpmn", "Événement_1"),
            }),
          },
          {
            kind: "create-entity",
            entity: ent("~chz3nq", "p2-2@2", "Item", { label: text("Synth") }),
          },
        ],
      },
      scopedOptions([p]),
    );
    if (tx.status !== "applied") throw new Error(formatDiagnostics(tx.diagnostics));
    expect(tx.inverse.kind).toBe("invertible");
    if (tx.inverse.kind !== "invertible") throw new Error("expected invertible");
    const undone = applyInverse(tx.state, tx.inverse, { commandId: "undo-k3" }, scopedOptions([p]));
    if (undone.status !== "applied") throw new Error(formatDiagnostics(undone.diagnostics));
    expect(serialiseContent(undone.state)).toBe(before);
    expect(undone.state.document.revision).toBe(initialDoc.revision + 2);
  });
});

it("ships the scoped BPMN reader catalogue without migrating retained documents", () => {
  for (const registry of [m3ProfileRegistry, allProfilesRegistry, createBpmnModdleRegistry()]) {
    expect(registry.get("bpmn@2")).toBe(bpmn2Profile);
    expect(validateProfile(bpmn2Profile, SCOPED_CONSTRAINTS_ADAPTER, registry)).toEqual([]);
  }
  expect(defaultProfileRegistry.has("bpmn@2")).toBe(false);
  const doc = baseDocument(["bpmn@2"]);
  const options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings };
  expect(validateDocument({ ...doc, entities: {
    "entity:task": ent("task", "bpmn@2", "UserTask", { name: text("Check") }),
  } }, options)).toEqual([]);
  expect(validateDocument({ ...doc, entities: {
    "entity:task": ent("task", "bpmn@2", "BaseElement"),
  } }, options)).not.toEqual([]);
});
