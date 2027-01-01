/**
 * Conformance of round r6 — the ChatGPT review of `cd3112aaf`
 * (`scratchpad/rev/focus-f1-r2-chatgpt.md`), against the FROZEN spec
 * `scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.
 *
 * One block per finding, each quoting the clause it enforces. Every block holds a
 * NEGATIVE CONTROL: an assertion that the defect the review describes would
 * break. All of them were run against `cd3112aaf` and failed there, so none can
 * decay into a test that only proves the fix was typed.
 *
 * The symbols the fix INTRODUCED are loaded with `await import(...)` rather than
 * a static import, on purpose: a static import of a missing export makes the
 * whole file fail to load, which hides eleven failing behaviours behind one
 * module error. Loaded this way, the file runs on both sides of the fix and each
 * finding fails — or passes — on its own evidence.
 */

import { describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import { buildStandalone, clientContracts } from "../src/artifact/standalone.js";
import type { BuildResult } from "../src/artifact/standalone.js";
import { DECODER_LIMITS, parseStrictJson } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { REFUSAL_CODES, RefusalError } from "../src/codes.js";
import { emitYaml, yamlScalar } from "../src/comments.js";
import { adapterClosure, adapterDigestOf, runtimeClosure, verifyImplementationClosure } from "../src/implementation.js";
import { admitSnapshot, createSnapshotHandle } from "../src/snapshot.js";
import type { SnapshotAdmission, SnapshotHandle } from "../src/snapshot.js";
import { validateDossier } from "../src/validate/index.js";
import type { ValidationResult } from "../src/validate/index.js";
import { clone, contract, fixture, inventory, paths, snapshot } from "./helpers.js";

function roots(): { packageDir: string; repoRoot: string } {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

// ---------------------------------------------------------------------------
// P1-2 / P1-A
// ---------------------------------------------------------------------------

describe("P1-2 / P1-A — the implementation digest describes the BUILD (§2.2)", () => {
  it("walks into every bare package instead of stopping at its entry", () => {
    const closure = runtimeClosure(roots());
    const modules = closure.modules.map((module) => module.path);
    // `@preact/signals/dist/signals.module.js` imports `preact/hooks` and
    // `@preact/signals-core`; a walk that terminated at each package entry never
    // reached either, so the digest described a first hop, not the runtime.
    expect(modules).toContain("node_modules/preact/dist/preact.module.js");
    expect(modules).toContain("node_modules/preact/hooks/dist/hooks.module.js");
    expect(modules).toContain("node_modules/@preact/signals/dist/signals.module.js");
    expect(modules).toContain("node_modules/@preact/signals-core/dist/signals-core.module.js");
    expect(closure.packages.map((entry) => entry.specifier)).toContain("preact/hooks");
    expect(closure.packages.map((entry) => entry.specifier)).toContain("@preact/signals-core");
  });

  it("records the JSX runtime the bundler injects, which no source text imports", async () => {
    const implementation = await import("../src/implementation.js");
    const closure = runtimeClosure(roots());
    expect(closure.packages.map((entry) => entry.specifier)).toContain(implementation.JSX_RUNTIME_SPECIFIER);
    expect(closure.modules.map((module) => module.path)).toContain("node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
  });

  it("binds the adapter digest to the DECLARED DS module, not only to the bytes", async () => {
    const implementation = await import("../src/implementation.js");
    const closure = adapterClosure(roots(), "Card", dsModuleOf("Card"));
    const declared = adapterDigestOf("Card", implementation.declarationOf("Card", dsModuleOf("Card")), closure);
    const swapped = adapterDigestOf("Card", implementation.declarationOf("Card", dsModuleOf("Tabs")), closure);
    expect(declared).not.toBe(swapped);

    // The same disagreement, seen from the verifier: a snapshot that declares the
    // wrong module for Card is refused, and the refusal names the contract.
    const verified = verifyImplementationClosure(snapshot().value, {
      ...roots(),
      dsModule: (id: string) => (id === "Card" ? dsModuleOf("Tabs") : dsModuleOf(id)),
    });
    expect(verified.ok).toBe(false);
    expect(verified.refusals.map((refusal) => refusal.path)).toContain("/Card/adapterDigest");
  });

  it("resolves every recorded path back to the file it names", async () => {
    const { existsSync } = await import("node:fs");
    const implementation = await import("../src/implementation.js");
    const both = [...runtimeClosure(roots()).modules, ...adapterClosure(roots(), "Card", dsModuleOf("Card")).modules];
    // A recorded DS module reads `packages/components-preact/src/...` while a
    // dependency reads `node_modules/...`: the inverse must know both roots.
    expect(both.some((module) => module.path.startsWith("packages/components-preact/src/"))).toBe(true);
    expect(both.some((module) => module.path.startsWith("node_modules/"))).toBe(true);
    for (const module of both) expect(existsSync(implementation.absoluteOfRecorded(module.path, roots()))).toBe(true);
  });

  it("refuses a bundler input no closure recorded, and accepts the injected runtime", async () => {
    const implementation = await import("../src/implementation.js");
    const closures = new Map([[implementation.RUNTIME_CLOSURE_KEY, runtimeClosure(roots())]]);
    expect(implementation.verifyBundlerCoverage(["node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js"], closures, roots())).toEqual([]);
    const refused = implementation.verifyBundlerCoverage(["node_modules/preact/dist/preact.umd.js"], closures, roots());
    expect(refused.map((refusal) => refusal.code)).toEqual(["IMPLEMENTATION_CLOSURE_INCOMPLETE"]);
    // esbuild reports inputs relative to the working directory; the mapping is total.
    expect(implementation.normaliseBundlerInput("src/runtime/islands.ts", roots())).toBe("src/runtime/islands.ts");
  });
});

// ---------------------------------------------------------------------------
// P1-B / P2-5
// ---------------------------------------------------------------------------

describe("P1-B / P2-5 — a handle exists only after admission (§2.5)", () => {
  it("refuses to build a handle from a snapshot admission refuses", async () => {
    const { admitSnapshotHandle } = await import("../src/snapshot.js");
    const broken = clone(snapshot().value) as unknown as { contracts: { contractDigest: string }[] };
    broken.contracts[0]!.contractDigest = `sha256:${"b".repeat(64)}`;
    expect(() => createSnapshotHandle(broken as never)).toThrow(RefusalError);
    expect(admitSnapshotHandle(broken as unknown as JsonValue).ok).toBe(false);
    expect(admitSnapshotHandle(broken as unknown as JsonValue).handle).toBeUndefined();
  });

  it("freezes the admitted handle: the snapshot and both maps refuse mutation", async () => {
    const { isSnapshotHandle } = await import("../src/snapshot.js");
    const handle = snapshot().handle;
    expect(isSnapshotHandle(handle)).toBe(true);
    expect(Object.isFrozen(handle)).toBe(true);
    expect(Object.isFrozen(handle.snapshot)).toBe(true);
    expect(() => (handle.contracts as unknown as Map<string, unknown>).set("Card", {})).toThrow(TypeError);
    expect(() => (handle.contracts as unknown as Map<string, unknown>).clear()).toThrow(TypeError);
    expect(() => (handle.digests.contracts as unknown as Map<string, string>).delete("Card")).toThrow(TypeError);
  });

  it("refuses a structural lookalike at the exporter boundary", async () => {
    const { isSnapshotHandle } = await import("../src/snapshot.js");
    const lookalike = {
      contracts: new Map<string, unknown>(),
      resolve: () => null,
      resolveId: () => null,
      snapshot: {},
      ref: {},
      digests: { snapshot: "", contracts: new Map<string, string>() },
    };
    expect(isSnapshotHandle(lookalike)).toBe(false);
    await expect(
      buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
        paths: paths(),
        snapshot: lookalike as unknown as SnapshotHandle,
      }),
    ).rejects.toThrow(/not admissible/);
  });
});

// ---------------------------------------------------------------------------
// P1-C / P1-4
// ---------------------------------------------------------------------------

type MutableSnapshot = { contracts: Record<string, unknown>[] };

describe("P1-C / P1-4 — a malformed declaration is REFUSED, never thrown (§2.4)", () => {
  const cases: { label: string; mutate: (raw: MutableSnapshot) => void }[] = [
    { label: "a contract member that is null", mutate: (raw) => void (raw.contracts = [null as unknown as Record<string, unknown>]) },
    { label: "a slot declaration that is null", mutate: (raw) => void (raw.contracts[0]!.slots = [null]) },
    { label: "a signal declaration that is null", mutate: (raw) => void (raw.contracts[1]!.signals = [null]) },
    { label: "an event declaration that is null", mutate: (raw) => void (raw.contracts[1]!.events = [null]) },
    { label: "an assetProp declaration that is null", mutate: (raw) => void (raw.contracts[4]!.assetProps = [null]) },
  ];

  for (const item of cases) {
    it(`returns refusals for ${item.label}`, () => {
      const raw = clone(snapshot().value) as unknown as MutableSnapshot;
      item.mutate(raw);
      let admission: SnapshotAdmission | undefined;
      expect(() => {
        admission = admitSnapshot(raw as unknown as JsonValue);
      }).not.toThrow();
      expect(admission?.ok).toBe(false);
      expect(admission?.refusals.length ?? 0).toBeGreaterThan(0);
      for (const refusal of admission?.refusals ?? []) expect(REFUSAL_CODES).toContain(refusal.code);
    });
  }

  it("returns refusals for a dossier whose sections are not an array", () => {
    for (const sections of [null, {}, 123, "nope"]) {
      const dossier = clone(fixture("dossier.demo.json")) as unknown as Record<string, unknown>;
      dossier.sections = sections;
      let result: ValidationResult | undefined;
      expect(() => {
        result = validateDossier(dossier, { snapshot: snapshot().handle });
      }).not.toThrow();
      expect(result?.valid).toBe(false);
      expect(result?.refusals.map((refusal) => refusal.code)).toContain("SECTION_KIND_INVALID");
    }
  });
});

// ---------------------------------------------------------------------------
// P2-A / P2-1
// ---------------------------------------------------------------------------

describe("P2-A / P2-1 — the projection carries the checks the dispatcher evaluates (§7.2)", () => {
  it("embeds every admitted check of every bundled contract", async () => {
    const built: BuildResult = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
      paths: paths(),
      assets: inventory(),
    });
    const projection = JSON.parse(clientContracts(snapshot().handle, ["Tabs", "DataTable"])) as { id: string; checks: JsonValue[] }[];
    expect(projection.map((entry) => entry.id)).toEqual(["DataTable", "Tabs"]);
    for (const entry of projection) {
      expect(entry.checks).toEqual((contract(entry.id).checks ?? []) as unknown as JsonValue[]);
      expect(entry.checks.length).toBeGreaterThan(0);
    }

    // What the browser parses: the same projection, minified in place.
    const embedded = /contracts:new Map\(JSON\.parse\('(\[[^']*\])'\)/.exec(built.html);
    expect(embedded).not.toBeNull();
    const shipped = JSON.parse(embedded![1] as string) as { id: string; checks?: unknown[] }[];
    expect(shipped.map((entry) => entry.id)).toEqual(["Card", "DataTable", "Tabs"]);
    for (const entry of shipped) expect(entry.checks).toEqual((contract(entry.id).checks ?? []) as unknown as JsonValue[]);
    expect(shipped.filter((entry) => (entry.checks?.length ?? 0) > 0).map((entry) => entry.id)).toEqual(["DataTable", "Tabs"]);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P2-B / P2-4
// ---------------------------------------------------------------------------

describe("P2-B / P2-4 — a budget is a ceiling, refused before the work (§3)", () => {
  it("clamps a decoder override instead of trusting it", () => {
    const deep = `${"[".repeat(200)}0${"]".repeat(200)}`;
    expect(() => parseStrictJson(deep, { maxDepth: 1_000_000 })).toThrow(RefusalError);
    const long = `"${"a".repeat(DECODER_LIMITS.stringScalars + 1)}"`;
    expect(() => parseStrictJson(long, { maxStringScalars: Number.MAX_SAFE_INTEGER })).toThrow(RefusalError);
  });

  it("counts nodes and depth without recursing, so a deep value is refused and not crashed", () => {
    let deep: JsonValue = 0;
    for (let level = 0; level < 50_000; level += 1) deep = [deep] as unknown as JsonValue;
    const dossier = clone(fixture("dossier.demo.json")) as unknown as Record<string, unknown>;
    dossier.sections = [
      {
        kind: "component",
        id: "deep-card",
        component: "Card",
        contractDigest: contract("Card").contractDigest,
        props: { values: { title: "x", deep } },
      },
    ];
    let result: ValidationResult | undefined;
    expect(() => {
      result = validateDossier(dossier, { snapshot: snapshot().handle });
    }).not.toThrow();
    expect(result?.refusals.map((refusal) => refusal.code)).toContain("LIMIT_DATA_DEPTH");
  });

  it("refuses an over-budget dossier before a single check is instantiated", () => {
    // 700 instances x 100 checks = 70,000 > 65,536, inside the instance budget.
    const checks = Array.from({ length: 100 }, (_, index) => ({ name: `c${index}` }));
    const bulk = { id: "Bulk", checks } as unknown as never;
    const handle = { contracts: new Map([["Bulk", bulk]]) } as unknown as SnapshotHandle;
    const sections = Array.from({ length: 700 }, (_, index) => ({
      kind: "component",
      // Two sections share an anchor: a walk that ran would also report it.
      id: index < 2 ? "duplicate-anchor" : `bulk-${index}`,
      component: "Bulk",
      contractDigest: contract("Card").contractDigest,
      props: { values: {} },
    }));
    const dossier = {
      title: "Over budget",
      contractSnapshot: fixture("dossier.demo.json").contractSnapshot,
      sections,
    };
    const result = validateDossier(dossier, { snapshot: handle });
    expect(result.valid).toBe(false);
    expect(result.refusals.map((refusal) => refusal.code)).toEqual(["LIMIT_INSTANTIATED_CHECKS"]);
  });
});

// ---------------------------------------------------------------------------
// P2-C / P2-9
// ---------------------------------------------------------------------------

describe("P2-C / P2-9 — the YAML export escapes every character YAML excludes (§6.4)", () => {
  it("escapes the noncharacters YAML's c-printable production stops before", () => {
    expect(yamlScalar("\uFFFE")).toBe('"\\ufffe"');
    expect(yamlScalar("\uFFFF")).toBe('"\\uffff"');
    expect(yamlScalar("\uFDD0")).toBe('"\\ufdd0"');
    expect(yamlScalar("\u{1FFFE}")).toBe('"\\U0001fffe"');
    expect(yamlScalar("\u{10FFFF}")).toBe('"\\U0010ffff"');
  });

  it("keeps them out of an emitted document and leaves ordinary text alone", () => {
    const body = "frontière \uFFFE\uFFFF ok";
    const yaml = emitYaml({ body });
    expect(yaml).not.toContain("\uFFFE");
    expect(yaml).not.toContain("\uFFFF");
    expect(yaml).toContain("\\ufffe");
    expect(yaml).toContain("frontière");
    expect(yamlScalar("Conformité")).toBe('"Conformité"');
  });
});
