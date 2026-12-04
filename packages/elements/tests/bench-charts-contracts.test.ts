import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { formatPrecisionRecallChartMarkdown, precisionRecallEffortSegments, precisionRecallRows } from "../src/bench-charts/precision-recall.js";
import type { PrecisionRecallEffortPreset } from "../src/contracts/precision-recall-chart.js";

import catalog from "../catalog.json";
import envelopeSchema from "../envelope.json";
import { a2uiCommonTypes } from "../src/generated/a2ui-common-types.js";
import { createInterpreterStructure } from "../src/structure/interpreter.js";
import { createEnvelopeValidator } from "../src/validate/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "..", "fixtures");
const schemasDir = join(here, "..", "schemas");

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

const options = { catalog, envelopeSchema, commonTypes: a2uiCommonTypes };

const BENCH_COMPONENTS = [
  "PrecisionRecallChart",
  "ScoreCostChart",
  "RankCurveChart",
  "AcceptanceRateChart",
] as const;

const FIXTURE_SETS = {
  PrecisionRecallChart: [
    "precision-recall-minimal.json",
    "precision-recall-typical.json",
    "precision-recall-maximal.json",
    "precision-recall-worst-case.json",
  ],
  ScoreCostChart: [
    "score-cost-minimal.json",
    "score-cost-typical.json",
    "score-cost-maximal.json",
    "score-cost-worst-case.json",
  ],
  RankCurveChart: [
    "rank-curve-minimal.json",
    "rank-curve-typical.json",
    "rank-curve-maximal.json",
    "rank-curve-worst-case.json",
  ],
  AcceptanceRateChart: [
    "acceptance-rate-minimal.json",
    "acceptance-rate-typical.json",
    "acceptance-rate-maximal.json",
    "acceptance-rate-worst-case.json",
  ],
} as const;

function componentLocalProps(component: string): Record<string, Record<string, unknown>> {
  const schema = readJson(join(schemasDir, `${component}.v1.json`));
  const defs = schema.$defs as Record<string, unknown>;
  const comp = defs.component as { allOf: Record<string, unknown>[] };
  const local = comp.allOf[2] as { properties: Record<string, Record<string, unknown>> };
  return local.properties;
}

describe("Bench charts schemas and bounds (including P2-3)", () => {
  it("generates standalone schemas and catalogue entries for all four charts", () => {
    for (const name of BENCH_COMPONENTS) {
      expect(catalog.components).toHaveProperty(name);
      const standalone = readJson(join(schemasDir, `${name}.v1.json`));
      expect(standalone.title).toBe(`${name} standalone envelope schema`);
    }
  });

  it("PrecisionRecallChart schema carries typed item bounds, @minItems on isoF1 & groups, and closed objects", () => {
    const props = componentLocalProps("PrecisionRecallChart");
    expect(props.label).toMatchObject({ type: "string", minLength: 1, maxLength: 80 });
    expect(props.points).toMatchObject({ type: "array", maxItems: 200 });
    expect(props.groups).toMatchObject({ type: "array", minItems: 0, maxItems: 8 });
    expect(props.isoF1).toMatchObject({
      type: "array",
      minItems: 0,
      maxItems: 9,
      items: { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 1 },
    });
    const pt = props.points!.items as { properties: Record<string, unknown>; additionalProperties: boolean };
    expect(pt.additionalProperties).toBe(false);
    expect(pt.properties.precision).toMatchObject({ type: "number", minimum: 0, maximum: 1 });
    expect(pt.properties.recall).toMatchObject({ type: "number", minimum: 0, maximum: 1 });
    expect(pt.properties.id).toMatchObject({ type: "string", minLength: 1, maxLength: 64, pattern: "^[A-Za-z0-9._:-]+$" });
  });

  it("ScoreCostChart schema carries @minLength 1 on scoreLabel, @minItems on groups, and cost bounds", () => {
    const props = componentLocalProps("ScoreCostChart");
    expect(props.points).toMatchObject({ type: "array", minItems: 1, maxItems: 200 });
    expect(props.groups).toMatchObject({ type: "array", minItems: 0, maxItems: 8 });
    expect(props.scoreLabel).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    expect(props.costUnit).toMatchObject({ type: "string", minLength: 1, maxLength: 32 });
    const pt = props.points!.items as { properties: Record<string, unknown>; additionalProperties: boolean };
    expect(pt.additionalProperties).toBe(false);
    expect(pt.properties.cost).toMatchObject({ type: "number", exclusiveMinimum: 0, maximum: 1e12 });
    expect(pt.properties.score).toMatchObject({ type: "number", minimum: 0, maximum: 1 });
  });

  it("RankCurveChart schema carries @minLength 1 on valueLabel & itemLabel and UnitInterval item bounds on values", () => {
    const props = componentLocalProps("RankCurveChart");
    expect(props.series).toMatchObject({ type: "array", minItems: 1, maxItems: 4 });
    expect(props.valueLabel).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    expect(props.itemLabel).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    const seriesItem = props.series!.items as { properties: Record<string, unknown>; additionalProperties: boolean };
    expect(seriesItem.additionalProperties).toBe(false);
    expect(seriesItem.properties.values).toMatchObject({
      type: "array",
      minItems: 1,
      maxItems: 2000,
      items: { type: "number", minimum: 0, maximum: 1 },
    });
  });

  it("AcceptanceRateChart schema carries @minLength 1 on acceptedLabel and integer count bounds", () => {
    const props = componentLocalProps("AcceptanceRateChart");
    expect(props.items).toMatchObject({ type: "array", minItems: 1, maxItems: 24 });
    expect(props.acceptedLabel).toMatchObject({ type: "string", minLength: 1, maxLength: 24 });
    expect(props.target).toMatchObject({ type: "number", minimum: 0, maximum: 1 });
    const item = props.items!.items as { properties: Record<string, unknown>; additionalProperties: boolean };
    expect(item.additionalProperties).toBe(false);
    expect(item.properties.accepted).toMatchObject({ type: "integer", minimum: 0, maximum: 1_000_000_000 });
    expect(item.properties.total).toMatchObject({ type: "integer", minimum: 1, maximum: 1_000_000_000 });
  });
});

const effortOrder = ["low", "medium", "high", "maximum"];
const baseline = {
  id: "base", benchmark: "benchmark", protocol: "protocol", reference: "reference",
  split: "tuning", unit: "record", policy: "policy", positiveDefinition: "positive",
  corpusRevision: "corpus-a", oracleRevision: "oracle-a", refusalRule: "refusal-a", expectedUnits: 100,
} satisfies PrecisionRecallEffortPreset["slices"][number];
const zero = { value: 0, numerator: 0, denominator: 2 };
const trials = effortOrder.map((effort) => ({
  id: effort, label: effort, sliceId: "base", runId: "run", evidenceId: "evidence",
  precision: zero, recall: zero, trial: { modelVersion: "system-a", effort, role: "single" as const },
}));
const missing = { ...trials[1]!, precision: { value: null, numerator: 0, denominator: 0, missingReason: "No predictions" } };
const zeroDenominator = { ...missing, precision: { value: 0, numerator: 0, denominator: 0 } };
const preset = { effortOrder, slices: [baseline], observations: [...trials].reverse() };
const points = trials.map(({ id, label }) => ({ id, label, precision: 0, recall: 0 }));
const root = { id: "root", component: "PrecisionRecallChart", label: "Benchmark", points, effortPreset: preset };

it("orders complete segments and cuts on any isolated scope change", () => {
  expect(precisionRecallEffortSegments(preset)).toEqual([["low", "medium", "high", "maximum"]]);
  for (const change of [
    { refusalRule: "refusal-b" }, { oracleRevision: "oracle-b" }, { corpusRevision: "corpus-b" },
  ]) {
    const variant = { ...baseline, ...change, id: "variant" };
    const observations = preset.observations.map((row) =>
      ["high", "maximum"].includes(row.id) ? { ...row, sliceId: variant.id } : row);
    expect(precisionRecallEffortSegments({ ...preset, slices: [baseline, variant], observations }))
      .toEqual([["low", "medium"], ["high", "maximum"]]);
  }
});

it("keeps gaps, missing metadata, ambiguous replicates, missing rates and cascades out of segments", () => {
  const [low, medium, high, maximum] = trials;
  const cascade = { ...medium!, id: "cascade", trial: { ...medium!.trial, role: "cascade" as const } };
  const replicate = { ...medium!, id: "replicate" };
  for (const middle of [[], [missing], [zeroDenominator], [cascade], [medium!, replicate]]) {
    expect(precisionRecallEffortSegments({ ...preset, observations: [low!, ...middle, high!, maximum!] }))
      .toEqual([["high", "maximum"]]);
  }
  expect(precisionRecallEffortSegments({ ...preset, slices: [{ id: "base" }] })).toEqual([]);
  expect(precisionRecallEffortSegments({ ...preset, observations: [...trials, cascade] }))
    .toEqual([["low", "medium", "high", "maximum"]]);

  const table = { ...root, points: points.map((point) =>
    point.id === "medium" ? { ...point, id: cascade.id } : point),
    effortPreset: { ...preset, observations: [low!, missing, cascade, high!, maximum!] } };
  expect(precisionRecallRows(table).map(({ id, precision }) => [id, precision]))
    .toEqual([["low", 0], ["medium", null], ["cascade", 0], ["high", 0], ["maximum", 0]]);
  expect(formatPrecisionRecallChartMarkdown(table)).toContain("No predictions");
});

describe.each([
  ["Node", () => createEnvelopeValidator(options)],
  ["browser", () => createEnvelopeValidator({ ...options, structure: createInterpreterStructure(options) })],
] as const)("%s bench chart validation", (_name, makeValidator) => {
  it("rejects a numeric precision with no predictions and accepts a gap between efforts", () => {
    const validator = makeValidator();
    const validate = (observations: PrecisionRecallEffortPreset["observations"], plotted = points) =>
      validator.validate({ contract: "1.1", root: { ...root, points: plotted, effortPreset: { ...preset, observations } } });
    const [low, , high, maximum] = trials;
    expect(validate([low!, zeroDenominator, high!, maximum!]).map(({ path }) => path))
      .toContain("/root/effortPreset/observations/1/precision/value");
    const observations = [low!, missing, high!, maximum!];
    expect(validate(observations, points.filter(({ id }) => id !== missing.id))).toEqual([]);
    expect(precisionRecallEffortSegments({ ...preset, observations })).toEqual([["high", "maximum"]]);
    expect(validate(trials)).toEqual([]);
    expect(precisionRecallEffortSegments({ ...preset, observations: trials })).toEqual([effortOrder]);
  });

  it.each(["runId", "evidenceId"] as const)("rejects empty and whitespace-only %s values", (field) => {
    const validator = makeValidator();
    for (const value of ["", " \t\n"]) {
      const observations = [{ ...trials[0], [field]: value }, ...trials.slice(1)];
      const diagnostics = validator.validate({
        contract: "1.1", root: { ...root, effortPreset: { ...preset, observations } },
      });
      expect(diagnostics.map(({ path }) => path)).toContain(`/root/effortPreset/observations/0/${field}`);
    }
  });

  it("validates trial linkage, required versions and closed rows", () => {
    const validator = makeValidator();
    const validate = (overrides: object, contract = "1.1") =>
      validator.validate({ contract, root: { ...root, ...overrides } }).map(({ path }) => path);
    expect(validate({})).toEqual([]);
    expect(validate({}, "1.0")).toContain("/root/effortPreset");
    expect(validate({ points: [], effortPreset: { ...preset, observations: [missing] } })).toEqual([]);
    expect(validate({ points: [{ ...points[0], precision: 0.5 }, ...points.slice(1)] })).toContain("/root/points/0");
    expect(validate({ points: points.slice(1) })).toContain("/root/effortPreset/observations/3");
    expect(validate({ effortPreset: { ...preset, observations: [{ ...trials[0], sliceId: "absent", extra: 1 }] } }))
      .toContain("/root/effortPreset/observations/0/extra");
    expect(validate({ effortPreset: { ...preset, observations: [{ ...trials[0], sliceId: "absent" }] } }))
      .toContain("/root/effortPreset/observations/0/sliceId");
    expect(validate({ effortPreset: { ...preset, effortOrder: [...effortOrder, "low"], slices: [baseline, baseline],
      observations: [...trials, trials[0]] } })).toEqual(expect.arrayContaining([
      "/root/effortPreset/effortOrder/4", "/root/effortPreset/slices/1/id", "/root/effortPreset/observations/4/id",
    ]));
  });

  it("accepts all minimal, typical, maximal, and worst-case fixtures", () => {
    const validator = makeValidator();
    for (const files of Object.values(FIXTURE_SETS)) {
      for (const file of files) {
        const fixture = readJson(join(fixturesDir, file));
        const diags = validator.validate(fixture);
        expect(diags.filter((d) => d.severity === "error"), `${file}: ${JSON.stringify(diags)}`).toEqual([]);
      }
    }
  });

  it("refuses schema-violation cases at the offending path", () => {
    const validator = makeValidator();
    const pr = readJson(join(fixturesDir, "precision-recall-minimal.json"));
    const sc = readJson(join(fixturesDir, "score-cost-minimal.json"));
    const rc = readJson(join(fixturesDir, "rank-curve-minimal.json"));
    const ar = readJson(join(fixturesDir, "acceptance-rate-minimal.json"));

    const prRoot = pr.root as Record<string, unknown>;
    const scRoot = sc.root as Record<string, unknown>;
    const rcRoot = rc.root as Record<string, unknown>;
    const arRoot = ar.root as Record<string, unknown>;

    const refusals: Array<[string, Record<string, unknown>, string]> = [
      ["PR extra root prop", { ...pr, root: { ...prRoot, extra: 1 } }, "/root/extra"],
      ["PR empty label", { ...pr, root: { ...prRoot, label: "" } }, "/root/label"],
      ["PR label > 80", { ...pr, root: { ...prRoot, label: "a".repeat(81) } }, "/root/label"],
      ["PR empty points", { ...pr, root: { ...prRoot, points: [] } }, "/root/points"],
      ["PR isoF1 = 0", { ...pr, root: { ...prRoot, isoF1: [0] } }, "/root/isoF1/0"],
      ["PR isoF1 = 1", { ...pr, root: { ...prRoot, isoF1: [1] } }, "/root/isoF1/0"],
      ["PR bad id pattern", { ...pr, root: { ...prRoot, points: [{ ...(prRoot.points as Record<string, unknown>[])[0], id: "bad id" }] } }, "/root/points/0/id"],
      ["SC cost = 0", { ...sc, root: { ...scRoot, points: [{ ...(scRoot.points as Record<string, unknown>[])[0], cost: 0 }] } }, "/root/points/0/cost"],
      ["SC empty scoreLabel", { ...sc, root: { ...scRoot, scoreLabel: "" } }, "/root/scoreLabel"],
      ["SC costUnit > 32", { ...sc, root: { ...scRoot, costUnit: "x".repeat(33) } }, "/root/costUnit"],
      ["RC value = 1.2", { ...rc, root: { ...rcRoot, series: [{ ...(rcRoot.series as Record<string, unknown>[])[0], values: [1.2] }] } }, "/root/series/0/values/0"],
      ["RC empty valueLabel", { ...rc, root: { ...rcRoot, valueLabel: "" } }, "/root/valueLabel"],
      ["RC empty itemLabel", { ...rc, root: { ...rcRoot, itemLabel: "" } }, "/root/itemLabel"],
      ["AR empty acceptedLabel", { ...ar, root: { ...arRoot, acceptedLabel: "" } }, "/root/acceptedLabel"],
      ["AR total = 0", { ...ar, root: { ...arRoot, items: [{ ...(arRoot.items as Record<string, unknown>[])[0], total: 0 }] } }, "/root/items/0/total"],
      ["AR non-integer accepted", { ...ar, root: { ...arRoot, items: [{ ...(arRoot.items as Record<string, unknown>[])[0], accepted: 1.5 }] } }, "/root/items/0/accepted"],
    ];

    for (const [label, env, path] of refusals) {
      const diags = validator.validate(env);
      expect(diags.some((d) => d.code === "schema-violation" && d.path === path), `${label}: ${JSON.stringify(diags)}`).toBe(true);
    }
  });

  it("refuses semantic violations and emits rank-axis warning when unequal series use rank", () => {
    const validator = makeValidator();
    const pr = readJson(join(fixturesDir, "precision-recall-minimal.json"));
    const sc = readJson(join(fixturesDir, "score-cost-minimal.json"));
    const rc = readJson(join(fixturesDir, "rank-curve-minimal.json"));
    const ar = readJson(join(fixturesDir, "acceptance-rate-minimal.json"));

    const prPt = (pr.root as { points: Record<string, unknown>[] }).points[0]!;
    expect(
      validator.validate({ ...pr, root: { ...(pr.root as object), points: [prPt, prPt] } }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", path: "/root/points/1/id", severity: "error" })]));

    expect(
      validator.validate({ ...pr, root: { ...(pr.root as object), points: [{ ...prPt, groupId: "missing" }] } }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", path: "/root/points/0/groupId", severity: "error" })]));

    expect(
      validator.validate({ ...pr, root: { ...(pr.root as object), isoF1: [0.6, 0.4] } }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", path: "/root/isoF1/1", severity: "error" })]));

    // (0, 0) precision/recall is explicitly valid.
    expect(
      validator.validate({ ...pr, root: { ...(pr.root as object), points: [{ ...prPt, precision: 0, recall: 0 }] } }),
    ).toEqual([]);

    const scPt = (sc.root as { points: Record<string, unknown>[] }).points[0]!;
    expect(
      validator.validate({ ...sc, root: { ...(sc.root as object), points: [{ ...scPt, groupId: "nope" }] } }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", path: "/root/points/0/groupId", severity: "error" })]));

    const arItem = (ar.root as { items: Record<string, unknown>[] }).items[0]!;
    expect(
      validator.validate({ ...ar, root: { ...(ar.root as object), items: [{ ...arItem, accepted: 5, total: 4 }] } }),
    ).toEqual(expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", path: "/root/items/0/accepted", severity: "error" })]));

    // Unequal series lengths with rankAxis "rank" produces a warning, no error.
    const rcSeries = (rc.root as { series: Record<string, unknown>[] }).series[0]!;
    const warnDiags = validator.validate({
      ...rc,
      root: {
        ...(rc.root as object),
        rankAxis: "rank",
        series: [
          { ...rcSeries, id: "s1", values: [0.9, 0.5] },
          { ...rcSeries, id: "s2", values: [0.8, 0.6, 0.4] },
        ],
      },
    });
    expect(warnDiags.filter((d) => d.severity === "error")).toEqual([]);
    expect(warnDiags).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "semantic-invalid", severity: "warning" })]),
    );
  });
});
