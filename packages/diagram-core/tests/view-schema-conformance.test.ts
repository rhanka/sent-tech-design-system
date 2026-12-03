/**
 * DS semantics for the @2 summary shapes (Engram spec `SPEC_V2.md`
 * sections 3.1, 3.2 and 6.2; DS share of Engram lot 3, DS side; item 3).
 *
 * This suite asserts only what the native DS validation reports, with no
 * schema oracle and no third-party import. The shape matrix against the
 * exact vendored @1 / @2 schemas (accepted by @2, refused by @1) lives in
 * the repository guard `scripts/diagram-view-schema-conformance.test.mjs`,
 * which compiles the exact schemas with the root-declared 2020-12 validator
 * against the built `packages/diagram-core/dist/`. Every shape case there
 * has its DS-semantic counterpart below.
 *
 * DS evidence reused (not duplicated): `tests/folded-view.test.ts` (B.4
 * source-valid summary at 1224-1284, B.5 duplicate key at 1286-1382,
 * B.6 summary arms at 1384-1671), `tests/m1c-pass2.test.ts` (C.6 negatives
 * at 765-1180, B.6/B.7 at 1181-1334), `tests/model-shape.test.ts:114-123`
 * (`summaryLabels` as the only optional top-level field),
 * `tests/m1c-pass3-reprojection.test.ts:130-186`,
 * `tests/m1c-pass3-stale-source.test.ts:18-76`,
 * `tests/m1c-pass3-absent-collapsed.test.ts:111-146`,
 * `tests/m1c-pass3-redo-chain.test.ts:12-43`. The builders below follow the
 * B.4 `foldDocument`/`foldSourceView` pattern with a two-relation scene so
 * the sorted/distinct obligations are exercisable.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  DIAGRAM_VIEW_SCHEMA_V1, DIAGRAM_VIEW_SCHEMA_V2, DIAGRAM_VIEW_SCHEMA_V3,
  DIAGRAM_VIEW_SCHEMA_V3_DIGEST, DIAGRAM_VIEW_SCHEMA_V3_PIN,
  DIAGRAM_VIEW_SCHEMA_V4, DIAGRAM_VIEW_SCHEMA_V4_DIGEST, DIAGRAM_VIEW_SCHEMA_V4_PIN,
  DIAGRAM_VIEW_SCHEMA_V5, DIAGRAM_VIEW_SCHEMA_V5_PIN,
  resolveViewSchema,
} from "../src/view-schema-pin.js";
import { canonicalBytes, sha256Hex } from "../src/sha256.js";
import { single, endpoint, change } from "./endpoint-provenance-fixtures.js";
import {
  ARROWHEAD_KINDS,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  createView,
  entityRef,
  generic2Profile,
  occurrenceRef,
  relationRef,
  validateView,
  viewRef,
  type SemanticDocument,
  type ViewDocument,
} from "../src/index.js";
import { baseDocument, ent, rel, scopedOptions } from "./m3-helpers.js";

const options = () => scopedOptions([generic2Profile]);

describe("diagram-view-schema@5 connector presentation and exact pin", () => {
  it("should expose the canonical schema bytes and resolve only the exact pin", () => {
    const json = readFileSync(new URL("../schemas/diagram-view-schema-5.json", import.meta.url), "utf8");
    const digest = readFileSync(new URL("../schemas/diagram-view-schema-5.sha256", import.meta.url), "utf8").trim();
    expect(json).toBe(canonicalBytes(DIAGRAM_VIEW_SCHEMA_V5));
    expect(digest).toBe(sha256Hex(json));
    expect(DIAGRAM_VIEW_SCHEMA_V5_PIN).toEqual({ id: "diagram-view-schema", version: "5", contentDigest: digest });
    expect(resolveViewSchema(DIAGRAM_VIEW_SCHEMA_V5_PIN)).toEqual({
      ok: true, version: "5", pin: DIAGRAM_VIEW_SCHEMA_V5_PIN, schema: DIAGRAM_VIEW_SCHEMA_V5,
    });
    expect(resolveViewSchema({ ...DIAGRAM_VIEW_SCHEMA_V5_PIN, contentDigest: DIAGRAM_VIEW_SCHEMA_V4_DIGEST })).toEqual({
      ok: false, refusal: { code: "schema-digest-mismatch" },
    });
  });

  it.each([
    ["1", "273351021b614523c2066098550f97b20b0aad6e6eb7b563aaad29b5481a6b7c"],
    ["2", "50c97fc87a9546facff86f2deab8fdb99073419f43eef09958b96225367037ef"],
    ["3", "b415c05197692baa5f74ab35e3150ce58079cf9f06201df5e581d222a8d2c0df"],
    ["4", "fca61a87490d5ba7ed0f10c5144d6871e0087a68f2f19b1025c18dacfcdb8916"],
  ])("should keep the @%s schema pinned to its original bytes", (version, contentDigest) => {
    const resolved = resolveViewSchema({ id: "diagram-view-schema", version, contentDigest });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) expect(sha256Hex(canonicalBytes(resolved.schema))).toBe(contentDigest);
  });

  it("should accept existing @4 views and admit only closed marker words at both ends", () => {
    const ajv = new Ajv2020({ strict: true });
    const v4 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V4);
    const v5 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V5);
    const base = conformanceView(conformanceDocument());
    const candidate = (markers: Record<string, unknown>) => ({
      ...base,
      relationOccurrences: {
        ...base.relationOccurrences,
        "occurrence:o1": { ...base.relationOccurrences["occurrence:o1"], ...markers },
      },
    });

    expect(v4(base)).toBe(true);
    expect(v5(base)).toBe(true);
    for (const field of ["startArrowhead", "arrowhead"]) {
      for (const kind of ARROWHEAD_KINDS) {
        const view = candidate({ [field]: kind });
        expect(v5(view)).toBe(true);
        expect(v4(view)).toBe(field === "arrowhead" && (kind === "arrow" || kind === "none"));
      }
      for (const kind of [null, "cardinality", "M0 0L10 5L0 10Z"]) {
        expect(v5(candidate({ [field]: kind }))).toBe(false);
      }
    }
  });

  it.each([
    ["view link defaults", {
      links: {
        default: { strokeWeight: "default", strokeStyle: "solid", arrowhead: "arrow" },
        emphasis: { strokeWeight: "strong", strokeStyle: "double-rail", arrowhead: "hollow" },
      },
    }],
    ["relation presentation overrides", {
      relations: {
        "relation:r1": { label: "Serves", display: "edge" },
        "occurrence:o2": { strokeWeight: "subtle", strokeStyle: "heavy-dashed", arrowhead: "open", emphasis: "default" },
      },
    }],
  ])("should accept %s in @5", (_description, presentation) => {
    const ajv = new Ajv2020({ strict: true });
    const v4 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V4);
    const v5 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V5);
    const base = conformanceView(conformanceDocument());
    const candidate = { ...base, presentation: { ...base.presentation, ...presentation } };
    expect(v5(candidate), ajv.errorsText(v5.errors)).toBe(true);
    expect(v4(candidate)).toBe(false);
  });

  it("should accept link weights and relation labels together in the exported @5 schema", () => {
    const json = readFileSync(new URL("../schemas/diagram-view-schema-5.json", import.meta.url), "utf8");
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    const validate = ajv.compile(JSON.parse(json));
    const base = conformanceView(conformanceDocument());
    const candidate = {
      ...base,
      presentation: {
        ...base.presentation,
        links: { default: { strokeWeight: "strong" } },
        relations: { "relation:r1": { label: "Serves" } },
      },
    };

    expect(validate(candidate), ajv.errorsText(validate.errors)).toBe(true);
  });

  it("should accept @5 occurrence styles through validateView", () => {
    const ajv = new Ajv2020({ strict: true });
    const v5 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V5);
    const document = conformanceDocument();
    const base = conformanceView(document);
    const candidate: ViewDocument = {
      ...base,
      relationOccurrences: {
        ...base.relationOccurrences,
        "occurrence:o1": {
          ...base.relationOccurrences["occurrence:o1"]!,
          startArrowhead: "diamond-filled",
          arrowhead: "diamond",
          strokeWeight: "heavy",
          strokeStyle: "heavy-dashed",
        },
      },
    };
    const withDiagram: ViewDocument = {
      ...candidate,
      presentation: {
        ...candidate.presentation,
        diagram: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
      },
    };
    const invalidStyles = {
      arrowhead: "M0 0L10 5L0 10Z",
      startArrowhead: "diamond",
      strokeStyle: "14 8",
      strokeWeight: 5,
    };
    for (const view of [candidate, withDiagram]) {
      expect(v5(view), ajv.errorsText(v5.errors)).toBe(true);
      expect(validateView(view, document, options())).toEqual([]);

      const invalid = {
        ...view,
        relationOccurrences: {
          ...view.relationOccurrences,
          "occurrence:o1": { ...view.relationOccurrences["occurrence:o1"]!, ...invalidStyles },
        },
      } as unknown as ViewDocument;
      expect(v5(invalid)).toBe(false);
      expect(validateView(invalid, document, options()).map(({ path }) => path).sort()).toEqual(
        Object.keys(invalidStyles).map((field) => `relationOccurrences.occurrence:o1.${field}`),
      );
    }
  });

  it("should refuse raw connector styles and non-text labels in @5", () => {
    const ajv = new Ajv2020({ strict: true });
    const v5 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V5);
    const base = conformanceView(conformanceDocument());
    const invalidPresentations = [
      { links: { default: { strokeWeight: "3.5px" } } },
      { links: { emphasis: { strokeStyle: "14 8" } } },
      { links: { default: { strokeColor: "#172033" } } },
      { links: { hover: { strokeWeight: "heavy" } } },
      { relations: { "relation:r1": { label: 42 } } },
      { relations: { "relation:r1": { strokeWeight: 5 } } },
    ];
    for (const presentation of invalidPresentations) {
      expect(v5({ ...base, presentation: { ...base.presentation, ...presentation } }), JSON.stringify(presentation)).toBe(false);
    }
  });
});

describe("diagram-view-schema@3 endpoint pairing and exact pin", () => {
  const ajv = new Ajv2020({ strict: true });
  const validators = [DIAGRAM_VIEW_SCHEMA_V1, DIAGRAM_VIEW_SCHEMA_V2, DIAGRAM_VIEW_SCHEMA_V3].map((schema) => ajv.compile(schema));
  it("publishes the exact schema text and canonical digest", () => {
    const schemaText = readFileSync(new URL("../schemas/diagram-view-schema-3.json", import.meta.url), "utf8");
    const schema = JSON.parse(schemaText);
    const digest = readFileSync(new URL("../schemas/diagram-view-schema-3.sha256", import.meta.url), "utf8").trim();
    expect(schema).toEqual(DIAGRAM_VIEW_SCHEMA_V3);
    expect(schemaText).toBe(canonicalBytes(schema));
    expect(sha256Hex(schemaText)).toBe(digest);
    expect(sha256Hex(canonicalBytes(schema))).toBe(digest);
    expect(digest).toBe(DIAGRAM_VIEW_SCHEMA_V3_DIGEST);
    expect(resolveViewSchema(DIAGRAM_VIEW_SCHEMA_V3_PIN)).toMatchObject({ ok: true, version: "3", schema });
    expect(resolveViewSchema({ ...DIAGRAM_VIEW_SCHEMA_V3_PIN, contentDigest: "0".repeat(64) })).toEqual({ ok: false, refusal: { code: "schema-digest-mismatch" } });
    expect(resolveViewSchema({ id: "diagram-view-schema", version: "3" })).toEqual({ ok: false, refusal: { code: "partial-reference-refused" } });
  });
  it.each([0, 1, 2, 3, 4, 5, 6, 7])("validates the three presence bits (%i)", (bits) => {
    const f = single();
    const e = endpoint(f);
    change(f, {
      semanticTarget: bits & 4 ? e.semanticTarget : undefined,
      sourceOccurrence: bits & 2 ? occurrenceRef("original") : undefined,
      chainProvenance: bits & 1 ? e.chainProvenance : undefined,
    });
    const value = JSON.parse(JSON.stringify(f.v));
    expect(validators[2]!(value)).toBe([0, 5, 6].includes(bits));
    if (bits & 1) {
      expect(validators[0]!(value)).toBe(false);
      expect(validators[1]!(value)).toBe(false);
    }
  });
  it("keeps chains closed while leaving empty witnesses to semantic validation", () => {
    const f = single();
    const value = JSON.parse(JSON.stringify(f.v));
    const chain = value.relationOccurrences["occurrence:edge"].endpoints[0].chainProvenance;
    chain.hops = [];
    chain.members = [];
    expect(validators[2]!(value)).toBe(true);
    chain.callback = "forbidden";
    expect(validators[2]!(value)).toBe(false);
  });
});

describe("diagram-view-schema@4 connector registries and exact pin", () => {
  const ajv = new Ajv2020({ strict: true });
  const validateV3 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V3);
  const validateV4 = ajv.compile(DIAGRAM_VIEW_SCHEMA_V4);

  it("publishes exact canonical @4 schema text and digest while leaving @3 untouched", () => {
    const schemaText = readFileSync(new URL("../schemas/diagram-view-schema-4.json", import.meta.url), "utf8");
    const schema = JSON.parse(schemaText);
    const digest = readFileSync(new URL("../schemas/diagram-view-schema-4.sha256", import.meta.url), "utf8").trim();
    expect(schema).toEqual(DIAGRAM_VIEW_SCHEMA_V4);
    expect(schemaText).toBe(canonicalBytes(schema));
    expect(sha256Hex(schemaText)).toBe(digest);
    expect(digest).toBe(DIAGRAM_VIEW_SCHEMA_V4_DIGEST);
    expect(resolveViewSchema(DIAGRAM_VIEW_SCHEMA_V4_PIN)).toMatchObject({ ok: true, version: "4", schema });
    expect(resolveViewSchema({ ...DIAGRAM_VIEW_SCHEMA_V4_PIN, contentDigest: "0".repeat(64) })).toEqual({
      ok: false,
      refusal: { code: "schema-digest-mismatch" },
    });
    expect(resolveViewSchema({ id: "diagram-view-schema", version: "4" })).toEqual({
      ok: false,
      refusal: { code: "partial-reference-refused" },
    });
  });

  it("accepts closed dash, arrowhead and emphasis words in @4 while @3 refuses them", () => {
    const doc = conformanceDocument();
    const base = conformanceView(doc);
    for (const strokeStyle of ["solid", "dashed", "dotted"] as const) {
      for (const arrowhead of ["arrow", "none"] as const) {
        for (const emphasis of ["default", "emphasis"] as const) {
          const candidate = JSON.parse(JSON.stringify({
            ...base,
            relationOccurrences: {
              ...base.relationOccurrences,
              "occurrence:o1": {
                ...base.relationOccurrences["occurrence:o1"]!,
                strokeStyle,
                arrowhead,
                emphasis,
              },
            },
          }));
          expect(validateV4(candidate)).toBe(true);
          expect(validateV3(candidate)).toBe(false);
        }
      }
    }
  });

  it("refuses unknown words and raw geometry on relationOccurrences in @4", () => {
    const doc = conformanceDocument();
    const base = conformanceView(doc);
    const invalidCases = [
      { strokeStyle: "8 6" },
      { strokeStyle: "wavy" },
      { arrowhead: "filled-triangle" },
      { arrowhead: "open-triangle" },
      { arrowhead: "M0 0L10 5L0 10Z" },
      { arrowhead: "diamond" },
      { emphasis: "dashed" },
      { emphasis: "#2563eb" },
      { dashArray: [8, 6] },
      { strokeWidth: 3.5 },
    ];
    for (const patch of invalidCases) {
      const candidate = JSON.parse(JSON.stringify({
        ...base,
        relationOccurrences: {
          ...base.relationOccurrences,
          "occurrence:o1": {
            ...base.relationOccurrences["occurrence:o1"]!,
            ...patch,
          },
        },
      }));
      expect(validateV4(candidate), JSON.stringify(patch)).toBe(false);
    }
  });
});

function conformanceDocument(): SemanticDocument {
  const base = baseDocument(["generic@2"]);
  return {
    ...base,
    revision: 1,
    entities: {
      "entity:a": ent("a", "generic@2", "node", { name: { kind: "text", value: "A" } }),
      "entity:b": ent("b", "generic@2", "node", { name: { kind: "text", value: "B" } }),
    },
    relations: {
      "relation:r1": rel("r1", "generic@2", "link", [
        { role: "source", target: "entity:a" },
        { role: "target", target: "entity:b" },
      ]),
      "relation:r2": rel("r2", "generic@2", "link", [
        { role: "source", target: "entity:a" },
        { role: "target", target: "entity:b" },
      ]),
    },
    ports: {},
  };
}

function conformanceView(
  document: SemanticDocument,
  summaryLabels?: ViewDocument["summaryLabels"],
): ViewDocument {
  const view = createView({ viewId: viewRef("conform"), semanticDocumentId: document.documentId });
  return {
    ...view,
    revision: document.revision,
    entityOccurrences: {
      "occurrence:a": {
        id: occurrenceRef("a"),
        entity: entityRef("a"),
        geometry: { x: 0, y: 0, width: 460, height: 200 },
      },
      "occurrence:b": {
        id: occurrenceRef("b"),
        entity: entityRef("b"),
        geometry: { x: 540, y: 0, width: 460, height: 200 },
      },
    },
    relationOccurrences: {
      "occurrence:o1": {
        id: occurrenceRef("o1"),
        relation: relationRef("r1"),
        endpoints: [
          { role: "source", occurrence: occurrenceRef("a") },
          { role: "target", occurrence: occurrenceRef("b") },
        ],
      },
      "occurrence:o2": {
        id: occurrenceRef("o2"),
        relation: relationRef("r2"),
        endpoints: [
          { role: "source", occurrence: occurrenceRef("a") },
          { role: "target", occurrence: occurrenceRef("b") },
        ],
      },
    },
    portOccurrences: {},
    groups: {},
    filters: [],
    ...(summaryLabels === undefined ? {} : { summaryLabels }),
  };
}

function validSummary(): NonNullable<ViewDocument["summaryLabels"]> {
  return {
    "sum:ok": {
      id: "sum:ok",
      sourceOccurrence: occurrenceRef("a"),
      targetOccurrence: occurrenceRef("b"),
      label: "Kept",
      relationIds: [relationRef("r1"), relationRef("r2")],
    },
  };
}

function dsCheckOf(view: ViewDocument, document: SemanticDocument, id: string): string | undefined {
  const diagnostics = validateView(view, document, options());
  const entry = diagnostics.find((item) => item.path === `summaryLabels.${id}`);
  if (entry === undefined) return undefined;
  const details = entry.details as { check?: string } | undefined;
  return details?.check ?? entry.code;
}

describe("view-schema @2 DS semantics (native validation only)", () => {
  it("keeps a DS-valid summary free of diagnostics", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, validSummary());
    expect(validateView(view, document, options())).toEqual([]);
  });

  it("refuses duplicate relationIds with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:dup": {
        id: "sum:dup",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r1")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:dup")).toBe("summary-constituents-mismatch");
  });

  it("refuses unsorted relationIds with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:unsorted": {
        id: "sum:unsorted",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r2"), relationRef("r1")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:unsorted")).toBe("summary-constituents-mismatch");
  });

  it("refuses duplicate relationOccurrences with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:dup-occ": {
        id: "sum:dup-occ",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
        relationOccurrences: [occurrenceRef("o1"), occurrenceRef("o1")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:dup-occ")).toBe("summary-constituents-mismatch");
  });

  it("refuses unsorted relationOccurrences with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:unsorted-occ": {
        id: "sum:unsorted-occ",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
        relationOccurrences: [occurrenceRef("o2"), occurrenceRef("o1")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:unsorted-occ")).toBe("summary-constituents-mismatch");
  });

  it("accepts a valid non-empty relationOccurrences matching relationIds with no diagnostic", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:occ-ok": {
        id: "sum:occ-ok",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
        relationOccurrences: [occurrenceRef("o1"), occurrenceRef("o2")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(validateView(view, document, options())).toEqual([]);
  });

  it("keeps an empty label free of diagnostics", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:empty-label": {
        id: "sum:empty-label",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(validateView(view, document, options())).toEqual([]);
  });

  it("refuses an id-less summary with record-key-mismatch at its storage key", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:noid": {
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    const diagnostics = validateView(view, document, options());
    expect(diagnostics.some((item) => item.code === "record-key-mismatch" && item.path === "summaryLabels.sum:noid")).toBe(
      true,
    );
  });

  it("refuses an empty relationOccurrences list with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:empty-occ": {
        id: "sum:empty-occ",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
        relationOccurrences: [],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:empty-occ")).toBe("summary-constituents-mismatch");
  });

  it("refuses a duplicate source triple with summary-duplicate-key", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:one": {
        id: "sum:one",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "One",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
      "sum:two": {
        id: "sum:two",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Two",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:two")).toBe("summary-duplicate-key");
  });

  it("reports summary-duplicate-key first for a duplicate triple carrying relationOccurrences: []", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:one": {
        id: "sum:one",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "One",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
      "sum:two": {
        id: "sum:two",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Two",
        relationIds: [relationRef("r1"), relationRef("r2")],
        relationOccurrences: [],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:two")).toBe("summary-duplicate-key");
  });

  it("refuses an id/key disagreement with record-key-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:key": {
        id: "sum:other",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [relationRef("r1"), relationRef("r2")],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    const diagnostics = validateView(view, document, options());
    expect(diagnostics.some((item) => item.code === "record-key-mismatch" && item.path === "summaryLabels.sum:key")).toBe(
      true,
    );
  });

  it("refuses empty relationIds with summary-constituents-mismatch", () => {
    const document = conformanceDocument();
    const view = conformanceView(document, {
      "sum:no-rel": {
        id: "sum:no-rel",
        sourceOccurrence: occurrenceRef("a"),
        targetOccurrence: occurrenceRef("b"),
        label: "Kept",
        relationIds: [],
      },
    } as unknown as ViewDocument["summaryLabels"]);
    expect(dsCheckOf(view, document, "sum:no-rel")).toBe("summary-constituents-mismatch");
  });
});
