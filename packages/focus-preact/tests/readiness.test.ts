/**
 * Readiness of all 222 DS contracts (P1-6 / OD1) and freshness of the five
 * committed artifacts (`generated/`).
 *
 * The readiness report replaces an exclusion list: every contract is either
 * admissible as-is, admissible once its code props receive a typed action
 * descriptor, or still needs work — with the exact props named.
 */

import { describe, expect, it } from "vitest";
import { PACKAGE_DIR, generated, readText, snapshot } from "./helpers.js";
import { join } from "node:path";
import { computeGeneratedFiles, generationSummary } from "../src/generate/index.js";
import type { GenerateContext } from "../src/generate/index.js";
import type { ReadinessReport, ReadinessRow } from "../src/generate/readiness.js";
import { READINESS_FORMAT } from "../src/generate/readiness.js";

const F1 = ["Card", "DataTable", "Tabs", "Tag", "Tile"];

function context(): GenerateContext {
  return { packageDir: PACKAGE_DIR, repoRoot: join(PACKAGE_DIR, "..", "..") };
}

function report(): ReadinessReport {
  return generated("readiness.v1.json") as unknown as ReadinessReport;
}

function row(id: string): ReadinessRow {
  const entry = report().rows.find((candidate) => candidate.componentId === id);
  if (entry === undefined) throw new Error(`no readiness row for ${id}`);
  return entry;
}

describe("readiness of the whole DS (P1-6 / OD1)", () => {
  it("covers all 222 contracts, sorted, with a three-way verdict", () => {
    const value = report();
    expect(value.format).toBe(READINESS_FORMAT);
    expect(value.rows).toHaveLength(222);
    expect(new Set(value.rows.map((entry) => entry.componentId)).size).toBe(222);
    const ids = value.rows.map((entry) => entry.componentId);
    expect(ids).toEqual([...ids].sort());
    expect(value.counts.total).toBe(222);
  });

  it("partitions the verdicts and names its basis", () => {
    const value = report();
    const verdict = value.counts.verdict;
    expect(verdict.admissible + verdict["admissible-with-actions"] + verdict["needs-work"]).toBe(222);
    expect(value.counts.eligible).toBe(verdict.admissible + verdict["admissible-with-actions"]);
    // Approved F1 contracts supersede four derived cells (Tag, Tile, DataTable, Tabs).
    expect(value.counts.generatedVerdict).toEqual({ admissible: 92, "admissible-with-actions": 18, "needs-work": 112 });
    expect(value.counts.verdict).toEqual({ admissible: 94, "admissible-with-actions": 20, "needs-work": 108 });
    expect(value.counts.eligible).toBe(114);
    expect(value.basis.frameworkCell).toBe("react");
    expect(value.basis.index).toBe("component-contract-index.json");
    expect(value.basis.revision).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(value.basis.mapping).toContain("emitted from the Preact source of truth");
  });

  it("gives every row a digest, a reason and bounded slots", () => {
    for (const entry of report().rows) {
      expect(entry.contractDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(entry.reason.length).toBeGreaterThan(0);
      expect(entry.slots.bound).toBe(64);
      expect(["admissible", "admissible-with-actions", "needs-work"]).toContain(entry.verdict);
      // actionProps describe the DERIVED cell; an approved Focus contract may
      // be admissible even when the derived cell still carries a callback.
      if (entry.generated.verdict === "admissible") expect(entry.generated.actionProps).toEqual([]);
      if (entry.generated.verdict === "needs-work" && entry.generated.completeness === "none") {
        expect(entry.generated.actionProps).toEqual([]);
      }
      if (entry.focusSnapshot === null && entry.verdict === "needs-work") {
        expect(entry.generated.blockingProps.length + entry.generated.reasons.length).toBeGreaterThan(0);
      }
    }
  });

  it("counts every needs-work reason and sums them to the derived verdicts", () => {
    const value = report();
    const total = Object.values(value.counts.needsWorkReasons).reduce((sum, count) => sum + count, 0);
    expect(total).toBe(value.counts.generatedVerdict["needs-work"]);
    expect(Object.keys(value.counts.needsWorkReasons)).toEqual([...Object.keys(value.counts.needsWorkReasons)].sort());
  });

  it("classifies the five F1 components and matches the approved snapshot", () => {
    expect(F1.map((id) => row(id).verdict)).toEqual([
      "admissible",
      "admissible-with-actions",
      "admissible-with-actions",
      "admissible",
      "admissible",
    ]);
    expect(row("DataTable").generated.actionProps).toEqual(["onPageChange", "onRowClick", "onSelectionChange", "onSortChange"]);
    expect(row("Tabs").generated.actionProps).toEqual(["onChange"]);
    for (const id of F1) {
      const entry = row(id);
      expect(entry.focusSnapshot?.contractDigest).toBe(snapshot().handle.contracts.get(id)!.contractDigest);
      expect(entry.focusSnapshot?.status).toBe(entry.verdict);
    }
  });
});

describe("committed artifacts are fresh", () => {
  it("recomputes the five generated files byte-for-byte", () => {
    const files = computeGeneratedFiles(context());
    expect(Object.keys(files)).toEqual([
      "generated/snapshot.v1.json",
      "generated/ssr-node-entries.v1.json",
      "generated/closed-schemas.v1.json",
      "generated/component-section.v2.1.json",
      "generated/readiness.v1.json",
    ]);
    for (const [relative, text] of Object.entries(files)) {
      expect(readText(join(PACKAGE_DIR, relative))).toBe(text);
    }
  });

  it("is deterministic across two runs", () => {
    const first = computeGeneratedFiles(context());
    const second = computeGeneratedFiles(context());
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it("summarises the snapshot and its five pins on one line", () => {
    const summary = generationSummary(context());
    expect(summary).toContain("sentropic.focus.preact@1.0.0");
    expect(summary).toContain(`snapshotDigest=${snapshot().value.snapshotDigest}`);
    for (const id of F1) expect(summary).toContain(`${id}=${snapshot().handle.contracts.get(id)!.contractDigest}`);
  });

  it("publishes one closed ComponentSection v2.1 branch per (component, contractDigest) pair", () => {
    const artifact = generated("component-section.v2.1.json") as unknown as {
      format: string;
      experimental: boolean;
      contractSnapshot: { digest: string };
      schema: { oneOf: { properties: { component: { enum: string[] }; contractDigest: { const: string } } }[] };
    };
    expect(artifact.format).toBe("focus-component-section-schema/v1");
    expect(artifact.experimental).toBe(true);
    expect(artifact.contractSnapshot.digest).toBe(snapshot().value.snapshotDigest);
    // P1-5: the published branch accepts the canonical id and its `ui://` form.
    expect(artifact.schema.oneOf.map((branch) => branch.properties.component.enum[0])).toEqual(F1);
    for (const branch of artifact.schema.oneOf) {
      expect(branch.properties.component.enum).toEqual([branch.properties.component.enum[0], `ui://sentropic/components/${branch.properties.component.enum[0]}`]);
      const id = branch.properties.component.enum[0]!;
      expect(branch.properties.contractDigest.const).toBe(snapshot().handle.contracts.get(id)!.contractDigest);
    }
  });
});
