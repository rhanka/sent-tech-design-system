/**
 * Conformance of round r7 — the ChatGPT review of `d3477ff1b`
 * (`scratchpad/rev/focus-f1-r3-chatgpt.md`), against the FROZEN spec
 * `scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.
 *
 * One block per finding, each quoting the clause it enforces. Every block holds
 * a NEGATIVE CONTROL: an assertion that the defect the review describes breaks.
 * All of them were run against `d3477ff1b` and failed there, so none can decay
 * into a test that only proves the fix was typed.
 *
 * Symbols the fix INTRODUCED are reached through a narrow typed view of the
 * module, never a static import of a missing export: that would make the whole
 * file fail to load and hide six findings behind one module error.
 */

import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import { buildStandalone } from "../src/artifact/standalone.js";
import type { BuildResult } from "../src/artifact/standalone.js";
import { countNodes, depthOf } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { REFUSAL_CODES } from "../src/codes.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots, ClosureVerification } from "../src/implementation.js";
import { dsBuildKey, loadDs } from "../src/render/ds.js";
import type { DsLoadResult } from "../src/render/ds.js";
import type { FocusPaths } from "../src/root.js";
import { admitSnapshot, admitSnapshotHandle, isSnapshotHandle } from "../src/snapshot.js";
import type { SnapshotAdmission, SnapshotHandle } from "../src/snapshot.js";
import type { ContractDossier } from "../src/types.js";
import { PROTOCOL_LIMITS } from "../src/types.js";
import * as gate from "../src/validate/index.js";
import { validateDossier } from "../src/validate/index.js";
import type { ValidationResult } from "../src/validate/index.js";
import { clone, contract, fixture, inventory, nodeEntries, paths, snapshot } from "./helpers.js";

export interface BundlerInput {
  readonly input: string;
  readonly absolute: string;
  readonly recorded: string | null;
}

/** What the fix must expose. On `d3477ff1b` two of these are simply absent. */
interface CoverageApi {
  normaliseBundlerInput(input: string, roots: ClosureRoots): string | null;
  resolveBundlerInput(input: string, roots: ClosureRoots): BundlerInput | null;
  verifiedClosureDigest(verification: ClosureVerification): string;
}

interface GateApi {
  countPlannedInstances(
    value: unknown,
    snapshot: SnapshotHandle,
    ceiling?: number,
    nodeBudget?: number,
  ): { instances: number; checks: number; exhausted: boolean };
}

const coverage = implementation as unknown as CoverageApi;
const gateApi = gate as unknown as GateApi;

function roots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

// ---------------------------------------------------------------------------
// P1-A — the coverage proof binds inputs to their EXACT identity and bytes (§2.2)
// ---------------------------------------------------------------------------

interface SyntheticTree {
  readonly root: string;
  cleanup(): void;
}

/**
 * Two INSTANCES of one package name, as a package manager produces them: one
 * hoisted at the root, one nested under `local/`. The review's P1-A defect is
 * exactly that the coverage mapping collapsed the nested instance onto the
 * hoisted record — same name, different bytes.
 */
function syntheticTree(): SyntheticTree {
  const root = mkdtempSync(join(tmpdir(), "focus-r7-closure-"));
  const packageDir = join(root, "pkg");
  mkdirSync(join(packageDir, "src"), { recursive: true });
  mkdirSync(join(root, "local", "deep"), { recursive: true });

  const instances: { directory: string; flavour: string }[] = [
    { directory: join(root, "node_modules", "dep"), flavour: "hoisted" },
    { directory: join(root, "local", "node_modules", "dep"), flavour: "nested" },
  ];
  for (const instance of instances) {
    mkdirSync(instance.directory, { recursive: true });
    writeFileSync(
      join(instance.directory, "package.json"),
      `${JSON.stringify({ name: "dep", version: "1.0.0", module: "index.js" }, null, 2)}\n`,
      "utf8",
    );
    writeFileSync(join(instance.directory, "index.js"), `export const flavour = "${instance.flavour}";\n`, "utf8");
  }

  // The closure walk always resolves the JSX runtime the bundler injects, so the
  // synthetic tree carries the package that provides it.
  const preact = join(root, "node_modules", "preact");
  mkdirSync(join(preact, "jsx-runtime"), { recursive: true });
  writeFileSync(
    join(preact, "package.json"),
    `${JSON.stringify({
      name: "preact",
      version: "10.0.0",
      exports: { ".": "./index.js", "./jsx-runtime": "./jsx-runtime/index.js" },
    })}\n`,
    "utf8",
  );
  writeFileSync(join(preact, "index.js"), "export const h = () => null;\n", "utf8");
  writeFileSync(join(preact, "jsx-runtime", "index.js"), "export const jsx = () => null;\n", "utf8");

  writeFileSync(join(packageDir, "src", "entry.ts"), 'import "dep";\nimport "../../local/deep/x.js";\n', "utf8");
  writeFileSync(join(root, "local", "deep", "x.ts"), 'import "dep";\n', "utf8");

  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const tree = syntheticTree();
afterAll(() => tree.cleanup());

function treeRoots(): ClosureRoots {
  return { packageDir: join(tree.root, "pkg"), repoRoot: tree.root };
}

function treeClosure(): Closure {
  return implementation.collectClosure(treeRoots(), [{ root: "package", path: "src/entry.ts" }]);
}

describe("P1-A — coverage proves the EXACT input identity and its bytes (§2.2)", () => {
  it("keeps two instances of one package apart instead of collapsing them", () => {
    const closure = treeClosure();
    const digests = new Map(closure.modules.map((module) => [module.path, module.digest]));
    // Both instances are recorded, each with the bytes of its own copy.
    expect(digests.get("node_modules/dep/index.js")).toMatch(/^sha256:/);
    expect(digests.get("local/node_modules/dep/index.js")).toMatch(/^sha256:/);
    expect(digests.get("node_modules/dep/index.js")).not.toBe(digests.get("local/node_modules/dep/index.js"));

    // The mapping an esbuild metafile input goes through is injective: the nested
    // instance stays the nested instance. A rule that cuts at the LAST
    // `node_modules/` segment collapses it onto the hoisted record.
    const nestedInput = "../local/node_modules/dep/index.js";
    expect(coverage.normaliseBundlerInput(nestedInput, treeRoots())).toBe("local/node_modules/dep/index.js");
    expect(coverage.resolveBundlerInput(nestedInput, treeRoots())?.recorded).toBe("local/node_modules/dep/index.js");
    expect(coverage.resolveBundlerInput(nestedInput, treeRoots())?.absolute).toBe(
      join(tree.root, "local", "node_modules", "dep", "index.js"),
    );
  });

  it("hashes the bytes esbuild consumed, not a path reconstructed from the record", () => {
    // The closure is computed ONCE, before the bytes move: a verifier that
    // re-reads a reconstructed path never notices the second file.
    const closures = new Map<string, Closure>([["\u0000r7", treeClosure()]]);
    const input = "../local/node_modules/dep/index.js";
    expect(implementation.verifyBundlerCoverage([input], closures, treeRoots())).toEqual([]);

    writeFileSync(
      join(tree.root, "local", "node_modules", "dep", "index.js"),
      'export const flavour = "tampered";\n',
      "utf8",
    );
    const after = implementation.verifyBundlerCoverage([input], closures, treeRoots());
    expect(after.map((refusal) => refusal.code)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH"]);
    expect(after.map((refusal) => refusal.path)).toEqual(["/local/node_modules/dep/index.js"]);
  });

  it("refuses an input that resolves in no recorded instance", () => {
    const refusals = implementation.verifyBundlerCoverage(
      ["../local/node_modules/dep/dist/absent.js"],
      new Map<string, Closure>([["\u0000r7", treeClosure()]]),
      treeRoots(),
    );
    expect(refusals.map((refusal) => refusal.code)).toEqual(["IMPLEMENTATION_CLOSURE_INCOMPLETE"]);
  });
});

// ---------------------------------------------------------------------------
// P1-B — an admitted handle is unforgeable, encapsulated and detached (§2.5)
// ---------------------------------------------------------------------------

type MutableContract = { id: string; propsSchema: { properties: Record<string, { maxLength?: number }> } };

function mutableSnapshot(): { contracts: MutableContract[] } & JsonValue {
  return clone(snapshot().value) as unknown as { contracts: MutableContract[] } & JsonValue;
}

function cardIndexOf(value: { contracts: MutableContract[] }): number {
  return value.contracts.findIndex((entry) => entry.id === "Card");
}

describe("P1-B — the handle is unforgeable, encapsulated and detached (§2.5)", () => {
  it("cannot be forged by copying the brand off an admitted handle", () => {
    const handle = snapshot().handle;
    // Nothing on the handle is a copyable identity: the brand lives in module
    // private state, not in a property.
    expect(Object.getOwnPropertySymbols(handle)).toEqual([]);
    const forged = Object.assign(Object.create(Object.getPrototypeOf(handle)) as object, handle, {
      contracts: new Map<string, never>(),
    });
    expect(isSnapshotHandle(forged)).toBe(false);
    expect(isSnapshotHandle({ contracts: new Map(), resolve: () => null })).toBe(false);
  });

  it("does not hand its mutable backing map to a forEach callback", () => {
    const handle = snapshot().handle;
    const received: unknown[] = [];
    (handle.contracts as unknown as Map<string, unknown>).forEach((_value, _key, map) => {
      received.push(map);
    });
    expect(received.length).toBeGreaterThan(0);
    // Every callback argument IS the read-only view, never the store behind it.
    for (const map of received) expect(map).toBe(handle.contracts);
    for (const map of received) {
      expect(() => (map as Map<string, unknown>).set("Injected", {})).toThrow(TypeError);
      expect(() => (map as Map<string, unknown>).clear()).toThrow(TypeError);
    }
  });

  it("holds a detached snapshot, so the caller cannot reach in through its own object", () => {
    const value = mutableSnapshot();
    const index = cardIndexOf(value);
    const declared = value.contracts[index]?.propsSchema.properties.title?.maxLength;
    expect(declared).toBe(160);
    const admission = admitSnapshotHandle(value as unknown as JsonValue);
    expect(admission.ok).toBe(true);
    const handle = admission.handle as SnapshotHandle;
    const held = handle.snapshot.contracts[index] as unknown as MutableContract;
    expect(held.propsSchema).not.toBe(value.contracts[index]?.propsSchema);

    value.contracts[index]!.propsSchema.properties.title!.maxLength = 1;
    expect(held.propsSchema.properties.title?.maxLength).toBe(declared);
  });

  it("freezes every descendant, including under a subtree the caller froze at the top", () => {
    const value = mutableSnapshot();
    const index = cardIndexOf(value);
    // A frozen ROOT with a still-mutable child: a walk that returns as soon as
    // it meets a frozen object leaves the child writable.
    Object.freeze(value.contracts[index]?.propsSchema);
    const admission = admitSnapshotHandle(value as unknown as JsonValue);
    expect(admission.ok).toBe(true);
    const handle = admission.handle as SnapshotHandle;
    const title = (handle.snapshot.contracts[index] as unknown as MutableContract).propsSchema.properties.title;
    expect(Object.isFrozen(title)).toBe(true);
    expect(() => {
      (title as { maxLength?: number }).maxLength = 1;
    }).toThrow(TypeError);
    expect(title?.maxLength).toBe(160);
  });
});

// ---------------------------------------------------------------------------
// P1-C — a malformed nested schema is REFUSED, never thrown (§4)
// ---------------------------------------------------------------------------

type Loose = { contracts: Record<string, unknown>[] };

function looseSnapshot(): Loose {
  return clone(snapshot().value) as unknown as Loose;
}

function contractAt(raw: Loose, id: string): Record<string, unknown> {
  const found = raw.contracts.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
}

describe("P1-C — structural schema admission completes before relational proof (§4, §7.2)", () => {
  const cases: { label: string; mutate: (raw: Loose) => void }[] = [
    {
      label: "an object schema whose properties is null",
      mutate: (raw) => {
        (contractAt(raw, "DataTable").propsSchema as Record<string, unknown>).properties = null;
      },
    },
    {
      label: "a union whose branch is not a schema",
      mutate: (raw) => {
        contractAt(raw, "DataTable").propsSchema = {
          oneOf: [
            { type: "object", additionalProperties: false, properties: { a: { type: "string", maxLength: 4 } }, required: [] },
            null,
          ],
        };
      },
    },
    {
      label: "a declared signal with no schema at all",
      mutate: (raw) => {
        const signals = contractAt(raw, "DataTable").signals as Record<string, unknown>[];
        delete signals[0]?.schema;
        const checks = contractAt(raw, "DataTable").checks as Record<string, unknown>[];
        checks[2] = { kind: "unique", path: "/props/state/query/column" };
      },
    },
  ];

  for (const item of cases) {
    it(`returns refusals for ${item.label}`, () => {
      const raw = looseSnapshot();
      item.mutate(raw);
      let admission: SnapshotAdmission | undefined;
      expect(() => {
        admission = admitSnapshot(raw as unknown as JsonValue);
      }).not.toThrow();
      expect(admission?.ok).toBe(false);
      const codes = (admission?.refusals ?? []).map((refusal) => refusal.code);
      expect(codes.length).toBeGreaterThan(0);
      expect(codes).toContain("SCHEMA_INVALID");
      for (const code of codes) expect(REFUSAL_CODES).toContain(code);
    });
  }
});

// ---------------------------------------------------------------------------
// P1-D — SSR provenance is checked, not assumed (§2.2, §10)
// ---------------------------------------------------------------------------

type BuildKeyFn = (paths: FocusPaths, options?: { verifiedDigest?: string }) => string;
type LoadDsFn = (
  paths: FocusPaths,
  options?: { verifiedDigest?: string; closures?: ReadonlyMap<string, Closure> },
) => Promise<DsLoadResult>;

describe("P1-D — the SSR bundle is bound to the verified closure (§2.2, §10)", () => {
  it("keys the SSR build on the verified implementation closure", () => {
    const keyOf = dsBuildKey as unknown as BuildKeyFn;
    const first = `sha256:${"a".repeat(64)}`;
    const second = `sha256:${"b".repeat(64)}`;
    // An identity that ignores the closure it claims to build from cannot tell
    // two closures apart.
    expect(keyOf(paths(), { verifiedDigest: first })).not.toBe(keyOf(paths(), { verifiedDigest: second }));
    expect(keyOf(paths(), { verifiedDigest: first })).toBe(keyOf(paths(), { verifiedDigest: first }));

    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...roots(),
      dsModule: dsModuleOf,
      nodeEntries: nodeEntries(),
    });
    expect(verification.ok).toBe(true);
    const verified = coverage.verifiedClosureDigest(verification);
    expect(verified).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(keyOf(paths(), { verifiedDigest: verified })).not.toBe(keyOf(paths(), { verifiedDigest: first }));
    // Two different verified closures are two different builds.
    const altered = { ...verification, runtimeDigest: second } as ClosureVerification;
    expect(coverage.verifiedClosureDigest(altered)).not.toBe(verified);
  });

  it("keeps no bundle on disk for a cache to be tampered with", async () => {
    const cacheDir = mkdtempSync(join(tmpdir(), "focus-r7-ssr-nodisk-"));
    try {
      const isolated: FocusPaths = { ...paths(), cacheDir };
      const verification = implementation.verifyImplementationClosure(snapshot().value, {
        ...roots(),
        dsModule: dsModuleOf,
        nodeEntries: nodeEntries(),
      });
      expect(verification.ok).toBe(true);
      const loaded = await (loadDs as unknown as LoadDsFn)(isolated, { closures: verification.closures });
      expect(loaded.built).toBe(true);
      expect(loaded.bundleBytes).toBeGreaterThan(0);
      // The r6/r7 loader answered with a `bundlePath` under `.focus-cache`; the
      // verified bytes are now imported from memory, so no such file exists.
      expect("bundlePath" in loaded).toBe(false);
      expect(readdirSync(cacheDir)).toEqual([]);
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
    }
  }, 180_000);

  it("threads the verified closure into the build's SSR load", async () => {
    const built: BuildResult = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
      paths: paths(),
      assets: inventory(),
    });
    expect(built.html.length).toBeGreaterThan(0);
    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...roots(),
      dsModule: dsModuleOf,
      nodeEntries: nodeEntries(),
    });
    const verified = coverage.verifiedClosureDigest(verification);
    const keyOf = dsBuildKey as unknown as BuildKeyFn;
    const loaded = await (loadDs as unknown as LoadDsFn)(paths(), {
      verifiedDigest: verified,
      closures: verification.closures,
    });
    expect(loaded.key).toBe(keyOf(paths(), { verifiedDigest: verified }));
    expect(loaded.key).not.toBe(keyOf(paths(), { verifiedDigest: `sha256:${"c".repeat(64)}` }));
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P2-B — every preflight ceiling is enforced before subsequent processing (§3)
// ---------------------------------------------------------------------------

describe("P2-B — a ceiling refuses before the work it bounds (§3)", () => {
  it("refuses an over-ceiling instance count before the walk begins", () => {
    const sections = Array.from({ length: PROTOCOL_LIMITS.componentInstances + 1 }, (_unused, index) => ({
      kind: "component",
      id: `bulk-${index}`,
      component: "Card",
      contractDigest: contract("Card").contractDigest,
      props: { values: { title: "x" } },
    }));
    // Only a walk reaches this one; the preflight never reads it.
    (sections[0] as { component: string }).component = "Ghost";
    const dossier = {
      title: "Over budget",
      contractSnapshot: fixture("dossier.demo.json").contractSnapshot,
      sections,
    };
    let result: ValidationResult | undefined;
    expect(() => {
      result = validateDossier(dossier, { snapshot: snapshot().handle });
    }).not.toThrow();
    expect(result?.valid).toBe(false);
    expect(result?.refusals.map((refusal) => refusal.code)).toEqual(["LIMIT_COMPONENT_INSTANCES"]);
  });

  it("refuses a snapshot whose raw JSON nesting exceeds the depth ceiling", () => {
    const raw = looseSnapshot();
    let schema: Record<string, unknown> = { type: "string", maxLength: 8 };
    for (let level = 0; level < 80; level += 1) {
      const key = `p${level}`;
      schema = { type: "object", additionalProperties: false, properties: { [key]: schema }, required: [key] };
    }
    contractAt(raw, "Card").propsSchema = schema;
    expect(depthOf(raw as unknown as JsonValue, 100_000)).toBeGreaterThan(PROTOCOL_LIMITS.jsonDepth);
    const admission = admitSnapshot(raw as unknown as JsonValue);
    expect(admission.ok).toBe(false);
    expect(admission.refusals.map((refusal) => refusal.code)).toEqual(["LIMIT_DATA_DEPTH"]);
  });

  it("stops after a value budget fails, instead of counting schema branches", () => {
    const raw = looseSnapshot();
    contractAt(raw, "Card").reason = "x".repeat(PROTOCOL_LIMITS.stringScalars + 1);
    const properties: Record<string, unknown> = {};
    for (let index = 0; index < PROTOCOL_LIMITS.propertiesPerObject + 1; index += 1) {
      properties[`p${String(index).padStart(3, "0")}`] = { type: "boolean" };
    }
    contractAt(raw, "Tag").propsSchema = { type: "object", additionalProperties: false, properties, required: [] };
    const admission = admitSnapshot(raw as unknown as JsonValue);
    expect(admission.ok).toBe(false);
    expect(admission.refusals.map((refusal) => refusal.code)).toEqual(["LIMIT_STRING"]);
  });
});

// ---------------------------------------------------------------------------
// P2-D — the preflight spends its budget before allocating for it (§3)
// ---------------------------------------------------------------------------

function countingArray(length: number): { proxy: number[]; indexReads(): number } {
  let reads = 0;
  const target: number[] = new Array(length).fill(0);
  const proxy = new Proxy(target, {
    get(object, property, receiver) {
      if (typeof property === "string" && /^[0-9]+$/.test(property)) reads += 1;
      return Reflect.get(object, property, receiver);
    },
  });
  return { proxy, indexReads: () => reads };
}

describe("P2-D — an over-budget walk allocates nothing it refuses (§3)", () => {
  it("counts nodes without enqueuing an over-budget array", () => {
    const array = countingArray(10_000);
    const total = countNodes(array.proxy as unknown as JsonValue, 8);
    expect(total).toBeGreaterThan(8);
    // The ceiling is crossed by `length` alone: no element is read, so no stack
    // slot is allocated for one.
    expect(array.indexReads()).toBe(0);
  });

  // CORRECTION (r9): the slot below used to be counted as 4,097 component
  // instances, which is the defect P2-F describes — slot strings are not
  // instances. What survives is the allocation property: a slot list too large
  // for the node budget is answered on its `length`, never enqueued or read.
  it("counts instances without enqueuing a slot list that cannot fit the node budget", () => {
    expect(gateApi.countPlannedInstances).toBeTypeOf("function");
    const children = countingArray(PROTOCOL_LIMITS.componentInstances + 1);
    const dossier = {
      sections: [
        {
          kind: "component",
          id: "root",
          component: "Card",
          contractDigest: contract("Card").contractDigest,
          props: { values: { title: "x" } },
          slots: { body: children.proxy },
        },
      ],
    };
    const planned = gateApi.countPlannedInstances(
      dossier as unknown as ContractDossier,
      snapshot().handle,
      PROTOCOL_LIMITS.componentInstances,
      8,
    );
    expect(planned.exhausted).toBe(true);
    expect(planned.instances).toBe(1);
    expect(children.indexReads()).toBe(0);
  });
});
