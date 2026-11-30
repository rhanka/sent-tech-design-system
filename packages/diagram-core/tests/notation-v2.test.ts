/**
 * AN-L1: `diagram-notation@2` pin, `archimate2Notation` (61 concepts + 12 relations),
 * `validateNotation` / `validateViewNotation` / `resolveNotation`, `withFlowTypes` for
 * `archimate@2`, and `notationAllowsHolds` fold bindings in `validateView`.
 */
import { createHash } from "node:crypto";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

import {
  ARCHIMATE_CATALOGUE,
  ARCHIMATE_RELATIONSHIP_IDS,
  ARCHIMATE2_PROFILE_ID,
  archimate2Notation,
  archimate2Profile,
  boolean as booleanAttr,
  canonicalBytes,
  contentDiagramDigest,
  createView,
  DIAGRAM_NOTATION_DIGEST,
  DIAGRAM_NOTATION_PIN,
  DIAGRAM_NOTATION_V2_DIGEST,
  DIAGRAM_NOTATION_V2_ENCODINGS,
  DIAGRAM_NOTATION_V2_ENDS,
  DIAGRAM_NOTATION_V2_LAYER_TOKENS,
  DIAGRAM_NOTATION_V2_NATURES,
  DIAGRAM_NOTATION_V2_PIN,
  DIAGRAM_NOTATION_V2_ROLES,
  DIAGRAM_NOTATION_V2_RULES,
  DIAGRAM_NOTATION_V2_SCHEMA,
  DIAGRAM_NOTATION_V2_SHAPES,
  DIAGRAM_NOTATION_V2_STROKE_STYLES,
  DIAGRAM_NOTATION_V2_VARIANTS,
  DIAGRAM_NOTATION_V2_VOCABULARY,
  entityRef,
  enumeration,
  flowIndex,
  m3ProfileRegistry,
  notationForProfile,
  occurrenceRef,
  PROCESS_PROFILE_ID,
  processNotation,
  processProfile,
  projectView,
  quantity,
  reference,
  relationRef,
  resolveNotation,
  sha256Hex,
  shippedExecutorBindings,
  text,
  validateDocument,
  validateFlows,
  validateNotation,
  validateView,
  validateViewNotation,
  viewRef,
  withFlowTypes,
  type NotationBlockV2,
  type SemanticDocument,
  type ViewDocument,
} from "../src/index.js";
import { baseDocument, ent, rel } from "./m3-helpers.js";

const V1_PIN_LITERAL = "b4bfa7174a7a53ec23b8a8d7580d6bdfc3bab7f29deb1204aa2e4ce12424909f";
const V2_PIN_LITERAL = "d8ea985f358cbbc74f8017af478a8c55310f3b9b3a737ecdcfde638b268b1483";
const ARCHIMATE2_DIGEST = "1ffa38c1169b43d932b7c6d69cea24b52dd753f0f4e14eb43f6e83746cce1189";

function expectDeepFrozen(value: unknown): void {
  if (value === null || typeof value !== "object") return;
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) expectDeepFrozen(child);
}

const m3Options = { registry: m3ProfileRegistry, bindings: shippedExecutorBindings };

function makeArchimateDoc(overrides: Partial<SemanticDocument> = {}): SemanticDocument {
  return {
    ...baseDocument([ARCHIMATE2_PROFILE_ID]),
    revision: 1,
    entities: {
      "entity:grp-runtime": ent("grp-runtime", ARCHIMATE2_PROFILE_ID, "grouping", {
        name: text("Cloud Runtime Zone"),
      }),
      "entity:tn-cluster": ent("tn-cluster", ARCHIMATE2_PROFILE_ID, "node", {
        name: text("App Cluster Node"),
        layer: enumeration("technology"),
      }),
      "entity:ts-linux": ent("ts-linux", ARCHIMATE2_PROFILE_ID, "system-software", {
        name: text("Container Runtime"),
        layer: enumeration("technology"),
      }),
      "entity:ac-orders": ent("ac-orders", ARCHIMATE2_PROFILE_ID, "application-component", {
        name: text("Order Service"),
        layer: enumeration("application"),
      }),
      "entity:do-order": ent("do-order", ARCHIMATE2_PROFILE_ID, "data-object", {
        name: text("Order Record"),
        layer: enumeration("application"),
      }),
      "entity:mot-latency": ent("mot-latency", ARCHIMATE2_PROFILE_ID, "driver", {
        name: text("Peak Load Resilience"),
        layer: enumeration("motivation"),
      }),
      "entity:mot-sla": ent("mot-sla", ARCHIMATE2_PROFILE_ID, "goal", {
        name: text("99.95% Checkout Availability"),
        layer: enumeration("motivation"),
      }),
      "entity:junc-and": ent("junc-and", ARCHIMATE2_PROFILE_ID, "junction", {
        operator: enumeration("and"),
      }),
      "entity:junc-or": ent("junc-or", ARCHIMATE2_PROFILE_ID, "junction", {
        operator: enumeration("or"),
      }),
    },
    relations: {
      "relation:g-run.cluster": rel("g-run.cluster", ARCHIMATE2_PROFILE_ID, "groupingContainment", [
        { role: "parent", target: "entity:grp-runtime" },
        { role: "child", target: "entity:tn-cluster" },
      ]),
      "relation:comp-nest": rel("comp-nest", ARCHIMATE2_PROFILE_ID, "composition", [
        { role: "source", target: "entity:tn-cluster" },
        { role: "target", target: "entity:ts-linux" },
      ]),
      "relation:agg-node": rel("agg-node", ARCHIMATE2_PROFILE_ID, "aggregation", [
        { role: "source", target: "entity:tn-cluster" },
        { role: "target", target: "entity:ts-linux" },
      ]),
      "relation:asgn-sw": rel("asgn-sw", ARCHIMATE2_PROFILE_ID, "assignment", [
        { role: "source", target: "entity:tn-cluster" },
        { role: "target", target: "entity:ts-linux" },
      ]),
      "relation:real-svc": rel("real-svc", ARCHIMATE2_PROFILE_ID, "realization", [
        { role: "source", target: "entity:ts-linux" },
        { role: "target", target: "entity:ac-orders" },
      ]),
      "relation:srv-svc": rel("srv-svc", ARCHIMATE2_PROFILE_ID, "serving", [
        { role: "source", target: "entity:ts-linux" },
        { role: "target", target: "entity:ac-orders" },
      ]),
      "relation:trig-svc": rel("trig-svc", ARCHIMATE2_PROFILE_ID, "triggering", [
        { role: "source", target: "entity:ts-linux" },
        { role: "target", target: "entity:ac-orders" },
      ]),
      "relation:flow-svc": rel("flow-svc", ARCHIMATE2_PROFILE_ID, "flow", [
        { role: "source", target: "entity:ts-linux" },
        { role: "target", target: "entity:ac-orders" },
      ]),
      "relation:spec-node": rel("spec-node", ARCHIMATE2_PROFILE_ID, "specialization", [
        { role: "source", target: "entity:tn-cluster" },
        { role: "target", target: "entity:tn-cluster" },
      ]),
      "relation:acc-w": rel(
        "acc-w",
        ARCHIMATE2_PROFILE_ID,
        "access",
        [
          { role: "source", target: "entity:ac-orders" },
          { role: "target", target: "entity:do-order" },
        ],
        { accessMode: enumeration("write") },
      ),
      "relation:acc-r": rel(
        "acc-r",
        ARCHIMATE2_PROFILE_ID,
        "access",
        [
          { role: "source", target: "entity:ac-orders" },
          { role: "target", target: "entity:do-order" },
        ],
        { accessMode: enumeration("read") },
      ),
      "relation:acc-rw": rel(
        "acc-rw",
        ARCHIMATE2_PROFILE_ID,
        "access",
        [
          { role: "source", target: "entity:ac-orders" },
          { role: "target", target: "entity:do-order" },
        ],
        { accessMode: enumeration("read-write") },
      ),
      "relation:acc-unspec": rel("acc-unspec", ARCHIMATE2_PROFILE_ID, "access", [
        { role: "source", target: "entity:ac-orders" },
        { role: "target", target: "entity:do-order" },
      ]),
      "relation:inf-sla": rel(
        "inf-sla",
        ARCHIMATE2_PROFILE_ID,
        "influence",
        [
          { role: "source", target: "entity:mot-latency" },
          { role: "target", target: "entity:mot-sla" },
        ],
        { strength: text("++") },
      ),
      "relation:assoc-dir": rel(
        "assoc-dir",
        ARCHIMATE2_PROFILE_ID,
        "association",
        [
          { role: "source", target: "entity:ac-orders" },
          { role: "target", target: "entity:do-order" },
        ],
        { directed: booleanAttr(true) },
      ),
      "relation:assoc-undir": rel("assoc-undir", ARCHIMATE2_PROFILE_ID, "association", [
        { role: "source", target: "entity:ac-orders" },
        { role: "target", target: "entity:do-order" },
      ]),
    },
    ...overrides,
  };
}

describe("diagram-notation@2 pin and frozen schema", () => {
  it("keeps diagram-notation@1 and archimate@2 pins byte-identical", () => {
    expect(DIAGRAM_NOTATION_DIGEST).toBe(V1_PIN_LITERAL);
    expect(DIAGRAM_NOTATION_PIN).toEqual({
      id: "diagram-notation",
      version: "1",
      contentDigest: V1_PIN_LITERAL,
    });
    expect(contentDiagramDigest(archimate2Profile)).toBe(ARCHIMATE2_DIGEST);
  });

  it("recomputes DIAGRAM_NOTATION_V2_DIGEST from canonical bytes of schema and rules", () => {
    const bytes = canonicalBytes({ schema: DIAGRAM_NOTATION_V2_SCHEMA, rules: DIAGRAM_NOTATION_V2_RULES });
    const recomputed = sha256Hex(bytes);
    expect(recomputed).toBe(DIAGRAM_NOTATION_V2_DIGEST);
    expect(recomputed).toBe(DIAGRAM_NOTATION_V2_PIN.contentDigest);
    expect(createHash("sha256").update(bytes, "utf8").digest("hex")).toBe(DIAGRAM_NOTATION_V2_DIGEST);
    expect(DIAGRAM_NOTATION_V2_PIN).toEqual({
      id: "diagram-notation",
      version: "2",
      contentDigest: V2_PIN_LITERAL,
    });
    expect(recomputed).toBe(V2_PIN_LITERAL);
    expect(DIAGRAM_NOTATION_V2_VOCABULARY).toBe("diagram-notation@2");
    expect(DIAGRAM_NOTATION_V2_SCHEMA["$id"]).toBe("engram:diagram-notation-schema/2");
    expect(DIAGRAM_NOTATION_V2_PIN.contentDigest).not.toBe(DIAGRAM_NOTATION_PIN.contentDigest);
  });

  it("deeply freezes schema, rules and pin", () => {
    expectDeepFrozen(DIAGRAM_NOTATION_V2_SCHEMA);
    expectDeepFrozen(DIAGRAM_NOTATION_V2_RULES);
    expectDeepFrozen(DIAGRAM_NOTATION_V2_PIN);
    expect(() => Object.assign(DIAGRAM_NOTATION_V2_PIN, { version: "3" })).toThrow();
  });

  it("accepts archimate2Notation structurally via Ajv2020 and rejects malformed @2 blocks", () => {
    const ajv = new Ajv2020({ strict: true });
    const accepts = ajv.compile(DIAGRAM_NOTATION_V2_SCHEMA as Record<string, unknown>);
    expect(accepts(archimate2Notation)).toBe(true);

    expect(Object.keys(DIAGRAM_NOTATION_V2_RULES.roles).sort()).toEqual([...DIAGRAM_NOTATION_V2_ROLES].sort());
    expect(Object.keys(DIAGRAM_NOTATION_V2_RULES.variants).sort()).toEqual([...DIAGRAM_NOTATION_V2_NATURES].sort());
    expect(Object.keys(DIAGRAM_NOTATION_V2_RULES.encodings).sort()).toEqual([...DIAGRAM_NOTATION_V2_ENCODINGS].sort());
    expect(Object.values(DIAGRAM_NOTATION_V2_RULES.variants).flat().sort()).toEqual([...DIAGRAM_NOTATION_V2_VARIANTS].sort());
    expect(DIAGRAM_NOTATION_V2_SHAPES).toHaveLength(11);
    expect(DIAGRAM_NOTATION_V2_LAYER_TOKENS).toHaveLength(10);
    expect(DIAGRAM_NOTATION_V2_STROKE_STYLES).toEqual(["solid", "dashed", "dotted"]);
    expect(DIAGRAM_NOTATION_V2_ENDS).toContain("diamond-filled");
    expect(DIAGRAM_NOTATION_V2_ENDS).toContain("triangle-hollow");

    const invalidCases: Array<[string, unknown]> = [
      ["wrong vocabulary", { ...archimate2Notation, vocabulary: "diagram-notation@1" }],
      ["unknown shape", { ...archimate2Notation, entityTypes: { node: { ...archimate2Notation.entityTypes["node"]!, shape: "hexagon" } } }],
      ["unknown strokeStyle", { ...archimate2Notation, relationTypes: { flow: { encoding: "arrow", strokeStyle: "wavy" } } }],
      ["unknown startEnd", { ...archimate2Notation, relationTypes: { flow: { encoding: "arrow", startEnd: "star" } } }],
    ];
    for (const [, candidate] of invalidCases) {
      expect(accepts(candidate)).toBe(false);
    }
  });
});

describe("archimate2Notation validation and resolution", () => {
  it("binds archimate@2 via notationForProfile while preserving process@1", () => {
    expect(notationForProfile(ARCHIMATE2_PROFILE_ID)).toBe(archimate2Notation);
    expect(notationForProfile(PROCESS_PROFILE_ID)).toBe(processNotation);
  });

  it("validates all 61 concepts and 12 relations against archimate2Profile strictly", () => {
    expect(validateNotation(archimate2Notation, archimate2Profile)).toEqual([]);
    expect(validateNotation(processNotation, processProfile)).toEqual([]);
    expect(Object.keys(archimate2Notation.entityTypes)).toHaveLength(ARCHIMATE_CATALOGUE.length);
    for (const concept of ARCHIMATE_CATALOGUE) {
      expect(archimate2Notation.entityTypes[concept.id]).toBeDefined();
    }
    expect(Object.keys(archimate2Notation.relationTypes)).toHaveLength(ARCHIMATE_RELATIONSHIP_IDS.length + 1);
    for (const relId of ARCHIMATE_RELATIONSHIP_IDS) {
      expect(archimate2Notation.relationTypes[relId]).toBeDefined();
    }
    expect(archimate2Notation.relationTypes["groupingContainment"]).toEqual({ encoding: "containment" });
  });

  it("rejects @2 notation rule violations (missing shape/layerToken, bad endLabelAttribute, missing strict type)", () => {
    const missingShape: NotationBlockV2 = {
      ...archimate2Notation,
      entityTypes: {
        ...archimate2Notation.entityTypes,
        node: { role: "notation-node", nature: "active", layerToken: "technology", icon: "node" },
      },
    };
    expect(validateNotation(missingShape, archimate2Profile).length).toBeGreaterThan(0);

    const badLayer: NotationBlockV2 = {
      ...archimate2Notation,
      entityTypes: {
        ...archimate2Notation.entityTypes,
        node: { role: "notation-node", nature: "active", shape: "box-3d", layerToken: "neon" as never, icon: "node" },
      },
    };
    expect(validateNotation(badLayer, archimate2Profile).length).toBeGreaterThan(0);

    const badEndLabel: NotationBlockV2 = {
      ...archimate2Notation,
      relationTypes: {
        ...archimate2Notation.relationTypes,
        serving: { encoding: "arrow", strokeStyle: "solid", endEnd: "arrow-open", endLabelAttribute: "nonexistent" },
      },
    };
    expect(validateNotation(badEndLabel, archimate2Profile).length).toBeGreaterThan(0);

    const { grouping: _dropped, ...withoutGrouping } = archimate2Notation.entityTypes;
    const missingStrict: NotationBlockV2 = { ...archimate2Notation, entityTypes: withoutGrouping };
    expect(validateNotation(missingStrict, archimate2Profile).length).toBeGreaterThan(0);
  });

  it("resolves ArchiMate entity shapes, layerTokens, junction variants, and relation dual-ends + attributes", () => {
    const doc = makeArchimateDoc();
    expect(validateDocument(doc, m3Options)).toEqual([]);

    const resolved = resolveNotation(archimate2Notation, archimate2Profile, doc);
    expect(resolved.entities["entity:grp-runtime"]).toMatchObject({
      role: "notation-group",
      nature: "composite",
      shape: "frame-dashed-tab",
      layerToken: "grouping",
    });
    expect(resolved.entities["entity:tn-cluster"]).toMatchObject({
      role: "notation-node",
      nature: "active",
      shape: "box-3d",
      layerToken: "technology",
      icon: "node",
    });
    expect(resolved.entities["entity:do-order"]).toMatchObject({
      role: "notation-node",
      nature: "passive",
      shape: "rect-top-band",
      layerToken: "application",
    });
    expect(resolved.entities["entity:mot-latency"]).toMatchObject({
      role: "notation-node",
      nature: "motivation",
      shape: "rect-chamfered",
      layerToken: "motivation",
    });
    expect(resolved.entities["entity:junc-and"]).toMatchObject({
      role: "notation-junction",
      nature: "other",
      shape: "circle-junction",
      layerToken: "junction",
      variant: "and",
      icon: "junction-and",
    });
    expect(resolved.entities["entity:junc-or"]).toMatchObject({
      role: "notation-junction",
      nature: "other",
      shape: "circle-junction",
      layerToken: "junction",
      variant: "or",
      icon: "junction-or",
    });

    expect(resolved.relations["relation:g-run.cluster"]).toMatchObject({ encoding: "containment" });
    expect(resolved.relations["relation:comp-nest"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "diamond-filled",
      endEnd: "none",
      nestable: true,
    });
    expect(resolved.relations["relation:agg-node"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "diamond-hollow",
      endEnd: "none",
      nestable: true,
    });
    expect(resolved.relations["relation:asgn-sw"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "dot-filled",
      endEnd: "arrow",
      nestable: true,
    });
    expect(resolved.relations["relation:real-svc"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "triangle-hollow",
    });
    expect(resolved.relations["relation:srv-svc"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "arrow-open",
    });
    expect(resolved.relations["relation:trig-svc"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "arrow",
    });
    expect(resolved.relations["relation:flow-svc"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "arrow",
    });
    expect(resolved.relations["relation:spec-node"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "triangle-hollow",
    });
    expect(resolved.relations["relation:acc-w"]).toMatchObject({
      strokeStyle: "dotted",
      startEnd: "none",
      endEnd: "arrow-open-sm",
    });
    expect(resolved.relations["relation:acc-r"]).toMatchObject({
      strokeStyle: "dotted",
      startEnd: "arrow-open-sm",
      endEnd: "none",
    });
    expect(resolved.relations["relation:acc-rw"]).toMatchObject({
      strokeStyle: "dotted",
      startEnd: "arrow-open-sm",
      endEnd: "arrow-open-sm",
    });
    expect(resolved.relations["relation:acc-unspec"]).toMatchObject({
      strokeStyle: "dotted",
      startEnd: "none",
      endEnd: "none",
    });
    expect(resolved.relations["relation:inf-sla"]).toMatchObject({
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "arrow-open",
      endLabelAttribute: "strength",
      endLabel: "++",
    });
    expect(resolved.relations["relation:assoc-dir"]).toMatchObject({
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "arrow-half-open",
    });
    expect(resolved.relations["relation:assoc-undir"]).toMatchObject({
      strokeStyle: "solid",
      startEnd: "none",
      endEnd: "none",
    });
  });
});

describe("withFlowTypes for archimate@2 and flow refinement resolution", () => {
  it("adds archimate@2 flow-step (baseType flow, with label) and flow-scenario (baseType grouping)", () => {
    const base = makeArchimateDoc({
      entities: {
        ...makeArchimateDoc().entities,
        "entity:sc-checkout": ent("sc-checkout", ARCHIMATE2_PROFILE_ID, "flow-scenario", {
          name: text("Checkout Happy Path"),
          order: quantity(1, "unit"),
        }),
      },
      relations: {
        ...makeArchimateDoc().relations,
        "relation:fs-1": rel(
          "fs-1",
          ARCHIMATE2_PROFILE_ID,
          "flow-step",
          [
            { role: "source", target: "entity:ts-linux" },
            { role: "target", target: "entity:ac-orders" },
          ],
          {
            step: quantity(1, "unit"),
            scenario: reference("entity:sc-checkout"),
            label: text("Dispatch order"),
          },
        ),
      },
    });
    const flowed = withFlowTypes(base);
    expect(flowed.diagnostics).toEqual([]);
    expect(flowed.document.typeDefinitions["flow-step"]).toMatchObject({
      id: "flow-step",
      profile: ARCHIMATE2_PROFILE_ID,
      baseType: "flow",
    });
    expect(flowed.document.typeDefinitions["flow-step"]!.attributes.map((a) => a.name)).toContain("label");
    expect(flowed.document.typeDefinitions["flow-scenario"]).toMatchObject({
      id: "flow-scenario",
      profile: ARCHIMATE2_PROFILE_ID,
      baseType: "grouping",
    });

    expect(validateDocument(flowed.document, m3Options)).toEqual([]);
    expect(validateFlows(flowed.document)).toEqual([]);
    const idx = flowIndex(flowed.document);
    expect(idx.byRelation["relation:fs-1"]).toMatchObject({
      badge: "1",
      label: "Dispatch order",
      scenario: "entity:sc-checkout",
    });

    const resolved = resolveNotation(archimate2Notation, archimate2Profile, flowed.document);
    expect(resolved.entities["entity:sc-checkout"]).toMatchObject({
      role: "notation-group",
      shape: "frame-dashed-tab",
    });
    expect(resolved.relations["relation:fs-1"]).toMatchObject({
      encoding: "arrow",
      strokeStyle: "dashed",
      startEnd: "none",
      endEnd: "arrow",
    });
  });

  it("keeps generic@2 target when archimate@2 and generic@2 coexist", () => {
    const mixed = baseDocument([ARCHIMATE2_PROFILE_ID, "generic@2"]);
    const out = withFlowTypes(mixed);
    expect(out.diagnostics).toEqual([]);
    expect(out.document.typeDefinitions["flow-step"]?.profile).toBe("generic@2");
  });
});

describe("notationAllowsHolds fold bindings and validateViewNotation", () => {
  it("admits VisualGroup fold bindings and projected endpoints on non-grouping ArchiMate parents with holds", () => {
    const doc = makeArchimateDoc();
    const baseView = createView({ viewId: viewRef("arch-fold"), semanticDocumentId: doc.documentId });
    const sourceView: ViewDocument = {
      ...baseView,
      revision: 1,
      entityOccurrences: {
        "occurrence:tn-cluster": {
          id: occurrenceRef("tn-cluster"),
          entity: entityRef("tn-cluster"),
          geometry: { x: 0, y: 0, width: 320, height: 200 },
        },
        "occurrence:ts-linux": {
          id: occurrenceRef("ts-linux"),
          entity: entityRef("ts-linux"),
          geometry: { x: 20, y: 50, width: 260, height: 96 },
          group: "grp.node.tn-cluster",
        },
        "occurrence:ac-orders": {
          id: occurrenceRef("ac-orders"),
          entity: entityRef("ac-orders"),
          geometry: { x: 420, y: 50, width: 260, height: 96 },
        },
      },
      relationOccurrences: {
        "occurrence:real-svc": {
          id: occurrenceRef("real-svc"),
          relation: relationRef("real-svc"),
          endpoints: [
            { role: "source", occurrence: occurrenceRef("ts-linux") },
            { role: "target", occurrence: occurrenceRef("ac-orders") },
          ],
        },
      },
      groups: {
        "grp.node.tn-cluster": {
          id: "grp.node.tn-cluster",
          occurrence: occurrenceRef("tn-cluster"),
        },
      },
    };

    expect(validateView(sourceView, doc, m3Options)).toEqual([]);
    expect(validateViewNotation(archimate2Notation, archimate2Profile, doc, sourceView)).toEqual([]);

    const projected = projectView(doc, sourceView, [occurrenceRef("tn-cluster")]);
    expect(validateView(projected, doc, m3Options)).toEqual([]);
    expect(validateViewNotation(archimate2Notation, archimate2Profile, doc, projected)).toEqual([]);
    const projectedEdge = projected.relationOccurrences[occurrenceRef("real-svc")];
    expect(projectedEdge?.endpoints[0]?.occurrence).toBe(occurrenceRef("tn-cluster"));
  });

  it("still rejects fold groups bound to junction (empty holds) and refuses containment drawn as edge in validateViewNotation", () => {
    const doc = makeArchimateDoc();
    const baseView = createView({ viewId: viewRef("arch-bad"), semanticDocumentId: doc.documentId });
    const badFoldView: ViewDocument = {
      ...baseView,
      revision: 1,
      entityOccurrences: {
        "occurrence:junc-and": {
          id: occurrenceRef("junc-and"),
          entity: entityRef("junc-and"),
          geometry: { x: 0, y: 0, width: 20, height: 20 },
        },
        "occurrence:grp-runtime": {
          id: occurrenceRef("grp-runtime"),
          entity: entityRef("grp-runtime"),
          geometry: { x: 100, y: 0, width: 320, height: 200 },
        },
        "occurrence:tn-cluster": {
          id: occurrenceRef("tn-cluster"),
          entity: entityRef("tn-cluster"),
          geometry: { x: 120, y: 50, width: 260, height: 96 },
          group: "grp.bad.junc",
        },
      },
      relationOccurrences: {
        "occurrence:g-run.cluster": {
          id: occurrenceRef("g-run.cluster"),
          relation: relationRef("g-run.cluster"),
          endpoints: [
            { role: "parent", occurrence: occurrenceRef("grp-runtime") },
            { role: "child", occurrence: occurrenceRef("tn-cluster") },
          ],
        },
      },
      groups: {
        "grp.bad.junc": {
          id: "grp.bad.junc",
          occurrence: occurrenceRef("junc-and"),
          collapsed: false,
        },
      },
    };

    const viewDiags = validateView(badFoldView, doc, m3Options);
    expect(viewDiags.some((d) => d.code === "occurrence-endpoint-mismatch")).toBe(true);

    const notationDiags = validateViewNotation(archimate2Notation, archimate2Profile, doc, badFoldView);
    expect(notationDiags.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps process@1 lane non-foldable in validateView (REQ-R7-28) and validates process@1 view notation", () => {
    const procDoc: SemanticDocument = {
      ...baseDocument([PROCESS_PROFILE_ID]),
      revision: 1,
      entities: {
        "entity:lane1": ent("lane1", PROCESS_PROFILE_ID, "lane", { name: text("Ops") }),
        "entity:step1": ent("step1", PROCESS_PROFILE_ID, "step", { name: text("Start"), kind: enumeration("start") }),
      },
      relations: {
        "relation:lane1.step1": rel("lane1.step1", PROCESS_PROFILE_ID, "inLane", [
          { role: "lane", target: "entity:lane1" },
          { role: "step", target: "entity:step1" },
        ]),
      },
    };
    const validProcView: ViewDocument = {
      ...createView({ viewId: viewRef("proc-v-ok"), semanticDocumentId: procDoc.documentId }),
      revision: 1,
      entityOccurrences: {
        "occurrence:lane1": {
          id: occurrenceRef("lane1"),
          entity: entityRef("lane1"),
          geometry: { x: 0, y: 0, width: 400, height: 200 },
        },
        "occurrence:step1": {
          id: occurrenceRef("step1"),
          entity: entityRef("step1"),
          geometry: { x: 40, y: 40, width: 160, height: 80 },
        },
      },
    };
    const badProcFoldView: ViewDocument = {
      ...validProcView,
      entityOccurrences: {
        ...validProcView.entityOccurrences,
        "occurrence:step1": {
          ...validProcView.entityOccurrences["occurrence:step1"]!,
          group: "grp.lane1",
        },
      },
      groups: {
        "grp.lane1": { id: "grp.lane1", occurrence: occurrenceRef("lane1") },
      },
    };

    expect(validateViewNotation(processNotation, processProfile, procDoc, validProcView)).toEqual([]);
    const diags = validateView(badProcFoldView, procDoc, m3Options);
    expect(diags.some((d) => d.code === "occurrence-endpoint-mismatch")).toBe(true);
    expect(validateViewNotation(processNotation, processProfile, procDoc, badProcFoldView).length).toBeGreaterThan(0);
  });
});
