/**
 * CE-48 - `diagram-core` kernel K1-K3 (SPEC_EVOL_GD_BPMN_MODDLE_COVERAGE.md:283-338).
 */
import { describe, expect, it } from "vitest";

import {
  GENERIC_PROFILE_ID,
  createProfileRegistry,
  createTypeResolver,
  defaultProfileRegistry,
  entityRef,
  externalReference,
  isExportableLocalId,
  isSynthesizedLocalId,
  portRef,
  structValue,
  text,
  validateAttributeValue,
  validateDocument,
  validateGlobalIdSpace,
  validateProfile,
  validateState,
  SCOPED_CONSTRAINTS_ADAPTER,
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
