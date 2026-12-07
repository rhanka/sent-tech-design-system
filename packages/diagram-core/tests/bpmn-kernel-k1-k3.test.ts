/**
 * CE-48 - `diagram-core` kernel K1-K3 (SPEC_EVOL_GD_BPMN_MODDLE_COVERAGE.md:283-338).
 */
import { describe, expect, it } from "vitest";

import {
  GENERIC_PROFILE_ID,
  createProfileRegistry,
  entityRef,
  isExportableLocalId,
  isSynthesizedLocalId,
  validateGlobalIdSpace,
  validateState,
  type Entity,
  type Profile,
  type SemanticDocument,
} from "../src/index.js";
import { distinctErrorCodes, readFixture, stateOf } from "./fixtures.js";
import { baseDocument, ent, scopedOptions } from "./m3-helpers.js";

const base = stateOf(readFixture("valid/generic-state.json"));
const registry = createProfileRegistry([
  ...Array.from(
    ["generic@1", "bpmn@1", "archimate@1", "uml@1"] as const,
    (id) =>
      // Use defaultProfileRegistry entries via validateState below where needed.
      ({ id, name: id, version: 1, completeness: "skeleton", entityTypes: [], portTypes: [], relationTypes: [], constraints: [], limits: {}, notes: [] }) as unknown as Profile,
  ),
]);
void registry;

import { defaultProfileRegistry } from "../src/index.js";

const defaultRegistry = defaultProfileRegistry;
const codesOf = (document: SemanticDocument): readonly string[] =>
  distinctErrorCodes(validateState({ document, views: base.views }, { registry: defaultRegistry }));

const rawEntity = (id: string, type = "node"): Entity =>
  ({
    id,
    profile: GENERIC_PROFILE_ID,
    type,
    attributes: { name: { kind: "text", value: id } },
  }) as Entity;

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
    const doc = {
      ...baseDocument(["global-id@2"]),
      entities: { "entity:dup": ent("dup", "global-id@2", "item") },
      ports: {
        "port:dup": {
          id: "port:dup" as const,
          profile: "global-id@2" as const,
          type: "p",
          owner: "entity:dup" as const,
          name: "dup",
          direction: "out" as const,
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
});
