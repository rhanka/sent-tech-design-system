/**
 * Conformance of round r9 — the ChatGPT review of `69f19fd4f`
 * (`scratchpad/rev/focus-f1-r5-chatgpt.md`), against the FROZEN spec
 * `scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.
 *
 * One block per finding: P1-F and P1-G (the SSR cache is gone and the verified
 * bytes are what runs), P1-H (the SSR dependency instance is verified), P2-E
 * (the build identity is explicit), P2-F (the component budget counts component
 * instances), P2-G (no eager object materialisation) and P2-H (schema
 * exhaustion is reported).
 *
 * Every block was proven red on `69f19fd4f` before the fix landed; the r8 file
 * keeps the earlier rounds. New exports are reached through narrow typed views,
 * so this file loads against `69f19fd4f` instead of failing at import time.
 */

import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import type { DsModule } from "../src/adapters/types.js";
import { digestOf, digestOfBytes } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots, ReadBytes } from "../src/implementation.js";
import * as dsRender from "../src/render/ds.js";
import type { FocusPaths } from "../src/root.js";
import * as snapshotMod from "../src/snapshot.js";
import type { ContractDossier } from "../src/types.js";
import { PROTOCOL_LIMITS } from "../src/types.js";
import { countPlannedInstances } from "../src/validate/index.js";
import { contract, nodeEntries, paths, snapshot } from "./helpers.js";

// ---------------------------------------------------------------------------
// Narrow views of the r9 surface
// ---------------------------------------------------------------------------

interface DsBuildRecipe {
  readonly format: "esm" | "cjs" | "iife";
  readonly platform: "neutral" | "node" | "browser";
  readonly target: string;
  readonly jsx: "automatic" | "transform" | "preserve";
  readonly jsxImportSource: string;
  readonly external: readonly string[];
  readonly legalComments: "none" | "inline" | "eof" | "linked" | "external";
  readonly entryModules: readonly string[];
  readonly mainFields: readonly string[];
  readonly conditions: readonly string[];
  readonly tsconfigRaw: string;
}

interface DsToolchain {
  readonly esbuild: string;
}

interface DsProvenanceInput {
  readonly path: string;
  readonly digest: string;
}

interface DsPreactFile {
  readonly specifier: string;
  readonly path: string;
  readonly url: string;
  readonly digest: string;
}

interface DsPreactInstance {
  readonly format: string;
  readonly version: string;
  readonly packagePath: string;
  readonly entry: readonly DsPreactFile[];
  readonly files: readonly DsProvenanceInput[];
  readonly digest: string;
}

interface DsLoadResultR9 {
  readonly module: DsModule;
  readonly moduleSpecifier?: string;
  readonly bundleDigest?: string;
  readonly bundleImports?: readonly string[];
  readonly bundleBytes?: number;
  readonly built?: boolean;
  readonly inputs?: readonly DsProvenanceInput[];
  readonly inputsDigest?: string;
  readonly preact?: DsPreactInstance;
  readonly toolchain?: DsToolchain;
  readonly key?: string;
  readonly provenance?: { readonly digest?: string; readonly format?: string };
}

interface DsRenderR9 {
  dsRecipeOf(overrides?: Partial<DsBuildRecipe>): DsBuildRecipe;
  dsEntrySource(paths: FocusPaths, recipe?: DsBuildRecipe): string;
  dsRecipeDigest(recipe: DsBuildRecipe, entrySourceText: string, toolchain?: DsToolchain): string;
  dsToolchain(esbuildVersion?: string): DsToolchain;
  dsPreactInstance(
    paths: FocusPaths,
    options?: { readonly read?: ReadBytes; readonly pinnedVersion?: string },
  ): DsPreactInstance;
  packageClosure?: (
    roots: ClosureRoots,
    specifiers: readonly string[],
    read?: ReadBytes,
    options?: { readonly conditions?: readonly string[] },
  ) => Closure;
  NODE_EXECUTION_CONDITIONS?: readonly string[];
  BROWSER_RESOLVE_CONDITIONS?: readonly string[];
  loadDs(
    paths: FocusPaths,
    options?: {
      readonly verifiedDigest?: string;
      readonly closures?: ReadonlyMap<string, Closure>;
      readonly recipe?: Partial<DsBuildRecipe>;
      readonly entrySource?: string;
      readonly read?: ReadBytes;
    },
  ): Promise<DsLoadResultR9>;
}

interface SnapshotR9 {
  preflightSnapshotValue?(value: JsonValue, nodes?: number): { code: string; path: string; detail: string }[];
}

const dsApi = dsRender as unknown as DsRenderR9;
const implApi = implementation as unknown as DsRenderR9;
const snapshotApi = snapshotMod as unknown as SnapshotR9;

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function realRoots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

function verifiedClosure(): { verifiedDigest: string; closures: ReadonlyMap<string, Closure> } {
  const verification = implementation.verifyImplementationClosure(snapshot().value, {
    ...realRoots(),
    dsModule: dsModuleOf,
    nodeEntries: nodeEntries(),
  });
  expect(verification.ok).toBe(true);
  return { verifiedDigest: implementation.verifiedClosureDigest(verification), closures: verification.closures };
}

function base64Of(specifier: string): Uint8Array {
  return new Uint8Array(Buffer.from(specifier.slice(specifier.indexOf(",") + 1), "base64"));
}

/** An object whose keys are counted through a proxy, so materialisation is visible. */
function countingObject(keyCount: number): {
  proxy: Record<string, unknown>;
  /** `Object.keys`/`Object.values` filter enumerability: one probe per key. */
  descriptorReads(): number;
  /** Every per-key `get`, whatever the loop shape. */
  valueReads(): number;
} {
  let descriptors = 0;
  let values = 0;
  const target: Record<string, unknown> = {};
  for (let index = 0; index < keyCount; index += 1) target[`p${String(index).padStart(6, "0")}`] = { type: "boolean" };
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(object, property) {
      descriptors += 1;
      return Reflect.getOwnPropertyDescriptor(object, property);
    },
    get(object, property, receiver) {
      if (typeof property === "string" && Object.prototype.hasOwnProperty.call(object, property)) values += 1;
      return Reflect.get(object, property, receiver);
    },
  });
  return { proxy, descriptorReads: () => descriptors, valueReads: () => values };
}

// ---------------------------------------------------------------------------
// P1-G — the persistent SSR cache is gone: nothing is written, nothing is trusted
// ---------------------------------------------------------------------------

describe("P1-G — SSR rebuilds from verified inputs and keeps nothing on disk (§2.2, §10)", () => {
  it("writes no bundle and no sidecar to the cache directory", async () => {
    const cacheDir = makeTempDir("focus-r9-ssr-nodisk-");
    const isolated: FocusPaths = { ...paths(), cacheDir };
    const { verifiedDigest, closures } = verifiedClosure();

    const loaded = await dsApi.loadDs(isolated, { verifiedDigest, closures });
    expect(loaded.built).toBe(true);
    expect(loaded.bundleBytes).toBeGreaterThan(0);

    expect(readdirSync(cacheDir)).toEqual([]);
  }, 180_000);

  it("serves a second render from an in-process memo that re-verifies its inputs", async () => {
    const loadedOnce = await dsApi.loadDs(paths(), verifiedClosure());
    const loadedTwice = await dsApi.loadDs(paths(), verifiedClosure());

    expect(loadedTwice.built).toBe(false);
    expect(loadedTwice.bundleDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(loadedTwice.bundleDigest).toBe(loadedOnce.bundleDigest);
    expect(loadedTwice.module).toBe(loadedOnce.module);
    expect(loadedTwice.key).toBe(loadedOnce.key);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P1-F — the executed bytes ARE the verified bytes, and their identity is their digest
// ---------------------------------------------------------------------------

describe("P1-F — SSR executes the verified bytes through a content-addressed specifier (§2.2)", () => {
  it("imports the bundle from a data: URL whose payload hashes to the bundle digest", async () => {
    const loaded = await dsApi.loadDs(paths(), verifiedClosure());

    expect(loaded.moduleSpecifier).toMatch(/^data:text\/javascript;base64,/);
    expect(loaded.bundleDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(digestOfBytes(base64Of(loaded.moduleSpecifier as string))).toBe(loaded.bundleDigest);
    expect(loaded.module.Card).toBeDefined();
  }, 180_000);

  it("gives two different bundles two different modules", async () => {
    const { verifiedDigest, closures } = verifiedClosure();
    const all = await dsApi.loadDs(paths(), { verifiedDigest, closures });
    const fewer = await dsApi.loadDs(paths(), {
      verifiedDigest,
      closures,
      recipe: { entryModules: ["Card", "Tag", "Tile", "DataTable"] },
    });

    expect(fewer.bundleDigest).not.toBe(all.bundleDigest);
    expect(fewer.moduleSpecifier).not.toBe(all.moduleSpecifier);
    expect(fewer.module).not.toBe(all.module);
    expect((fewer.module as unknown as { Tabs?: unknown }).Tabs).toBeUndefined();
    expect(digestOfBytes(base64Of(fewer.moduleSpecifier as string))).toBe(fewer.bundleDigest);
  }, 240_000);

  it("records the consumed input digests it built from, per build", async () => {
    const loaded = await dsApi.loadDs(paths(), verifiedClosure());
    const recorded = loaded.inputs ?? [];
    expect(recorded.length).toBeGreaterThan(5);
    for (const item of recorded) expect(item.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(recorded.map((item) => item.path)).toContain("packages/components-preact/src/Card.tsx");
    expect(loaded.inputsDigest).toBe(
      digestOf({ format: "focus-ssr-ds-inputs/v1", inputs: recorded as unknown as JsonValue[] }),
    );
    expect(loaded.provenance?.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P1-H — every SSR dependency is inside the bundle, except one verified Preact
// ---------------------------------------------------------------------------

describe("P1-H — the SSR dependency instance is verified, single and external only for Preact (§2.2)", () => {
  it("resolves the Preact instance with Node execution conditions, not browser ones", () => {
    const instance = dsApi.dsPreactInstance(paths());
    const entries = instance.entry.map((file) => file.path);
    expect(entries).toContain("node_modules/preact/dist/preact.mjs");
    expect(entries).toContain("node_modules/preact/hooks/dist/hooks.mjs");
    expect(entries).toContain("node_modules/preact/jsx-runtime/dist/jsxRuntime.mjs");
    expect(entries.some((path) => path.endsWith(".module.js"))).toBe(false);
    expect(instance.version).toBe("10.29.8");
    expect(instance.files.length).toBeGreaterThanOrEqual(3);
    expect(instance.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("keeps the browser conditions of the client closure when asked for them", () => {
    expect(implApi.packageClosure).toBeTypeOf("function");
    const browser = (implApi.packageClosure as NonNullable<DsRenderR9["packageClosure"]>)(
      realRoots(),
      ["preact/hooks"],
      undefined,
      { conditions: ["browser", "import", "module", "default"] },
    );
    const node = (implApi.packageClosure as NonNullable<DsRenderR9["packageClosure"]>)(
      realRoots(),
      ["preact/hooks"],
      undefined,
      { conditions: ["node", "import", "module", "default"] },
    );
    // The record is the `preact` package resolved for the `preact/hooks` subpath.
    const hooksOf = (closure: Closure): string =>
      closure.packages.map((record) => record.path).find((path) => path.includes("/hooks/")) ?? "";
    expect(hooksOf(browser)).toBe("node_modules/preact/hooks/dist/hooks.module.js");
    expect(hooksOf(node)).toBe("node_modules/preact/hooks/dist/hooks.mjs");
  });

  it("bundles every SSR dependency except Preact, and imports only verified Preact URLs", async () => {
    const loaded = await dsApi.loadDs(paths(), verifiedClosure());
    const imports = loaded.bundleImports ?? [];
    const verifiedUrls = (loaded.preact?.entry ?? []).map((file) => file.url);

    expect(imports.length).toBe(3);
    for (const specifier of imports) {
      expect(specifier.startsWith("file://")).toBe(true);
      expect(verifiedUrls).toContain(specifier);
    }
    // `@preact/signals` and `lucide-preact` are inside the bundle, not outside it.
    const inputs = (loaded.inputs ?? []).map((item) => item.path);
    expect(inputs.some((path) => path.includes("@preact/signals-core/dist/"))).toBe(true);
    expect(inputs.some((path) => path.includes("lucide-preact/dist/esm/"))).toBe(true);
  }, 240_000);

  it("refuses when the resolved Preact release is not the pinned one", () => {
    expect(dsApi.dsPreactInstance).toBeTypeOf("function");
    expect(() => dsApi.dsPreactInstance(paths(), { pinnedVersion: "9.0.0" })).toThrow(/preact/i);
  });
});

// ---------------------------------------------------------------------------
// P2-E — the build identity binds the toolchain and the TypeScript configuration
// ---------------------------------------------------------------------------

describe("P2-E — the SSR build identity covers the esbuild version and the TypeScript configuration", () => {
  it("changes when the esbuild version changes", () => {
    const recipe = dsApi.dsRecipeOf();
    const entry = dsApi.dsEntrySource(paths(), recipe);
    const first = dsApi.dsRecipeDigest(recipe, entry, { esbuild: "0.27.7" });
    const second = dsApi.dsRecipeDigest(recipe, entry, { esbuild: "0.28.0" });
    expect(first).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(second).not.toBe(first);
  });

  it("changes when the recorded TypeScript configuration changes", () => {
    const recipe = dsApi.dsRecipeOf();
    const entry = dsApi.dsEntrySource(paths(), recipe);
    const toolchain = dsApi.dsToolchain();
    const base = dsApi.dsRecipeDigest(recipe, entry, toolchain);
    const changed = dsApi.dsRecipeDigest({ ...recipe, tsconfigRaw: '{"compilerOptions":{}}' }, entry, toolchain);
    expect(changed).not.toBe(base);
  });

  it("reports the toolchain the bundle was actually built with", async () => {
    const loaded = await dsApi.loadDs(paths(), verifiedClosure());
    const { version } = (await import("esbuild")) as unknown as { version: string };
    expect(loaded.toolchain?.esbuild).toBe(version);
    expect(loaded.preact?.version).toBe("10.29.8");
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P2-F — the component budget counts component instances
// ---------------------------------------------------------------------------

function componentSection(id: string, slots?: { [name: string]: unknown[] }): Record<string, unknown> {
  return {
    kind: "component",
    id,
    component: "Card",
    contractDigest: contract("Card").contractDigest,
    props: { values: { title: "x" } },
    ...(slots === undefined ? {} : { slots }),
  };
}

describe("P2-F — only component instances count against the component budget (§3)", () => {
  it("does not count preserved non-component sections as instances", () => {
    const sections = Array.from({ length: PROTOCOL_LIMITS.componentInstances + 1 }, (_unused, index) => ({
      kind: "prose",
      id: `preserved-${index}`,
      body: "text",
    }));
    const dossier = {
      title: "Preserved",
      contractSnapshot: { id: snapshot().value.id, version: snapshot().value.version, snapshotDigest: snapshot().value.snapshotDigest },
      sections,
    } as unknown as ContractDossier;

    const planned = countPlannedInstances(dossier, snapshot().handle);
    expect(planned.instances).toBe(0);
  });

  it("does not count slot strings as instances", () => {
    const dossier = {
      sections: [componentSection("one", { body: new Array<unknown>(2000).fill("text") })],
    } as unknown as ContractDossier;

    const planned = countPlannedInstances(dossier, snapshot().handle, 1);
    expect(planned.instances).toBe(1);
  });

  it("still refuses a dossier of genuine component instances over the ceiling", () => {
    const sections = Array.from({ length: PROTOCOL_LIMITS.componentInstances + 1 }, (_unused, index) =>
      componentSection(`inst-${index}`),
    );
    const planned = countPlannedInstances({ sections } as unknown as ContractDossier, snapshot().handle);
    expect(planned.instances).toBe(PROTOCOL_LIMITS.componentInstances + 1);
  });
});

// ---------------------------------------------------------------------------
// P2-G — no eager Object.keys/Object.values materialisation before a budget check
// ---------------------------------------------------------------------------

describe("P2-G — public admission walks bound their reads instead of materialising keys (§3)", () => {
  it("countNodes stops at the remaining budget instead of listing every key", async () => {
    const { countNodes } = await import("../src/canonical.js");
    const counted = countingObject(5000);
    expect(countNodes(counted.proxy as unknown as JsonValue, 8)).toBe(9);
    expect(counted.descriptorReads()).toBeLessThan(32);
  });

  it("depthOf stops at the remaining budget instead of reading every value", async () => {
    const { depthOf } = await import("../src/canonical.js");
    const counted = countingObject(5000);
    // `for…in` alone still lets the engine enumerate own keys; what must stay
    // bounded is the per-key VALUE read, which is what a walk that copies the
    // object pays for. On `69f19fd4f` this read all 5,000 values.
    expect(depthOf(counted.proxy as unknown as JsonValue, 2, 8)).toBeGreaterThanOrEqual(1);
    expect(counted.valueReads()).toBeLessThan(32);
  });

  it("the snapshot preflight stops at the remaining budget", () => {
    expect(snapshotApi.preflightSnapshotValue).toBeTypeOf("function");
    const counted = countingObject(5000);
    const refusals = (snapshotApi.preflightSnapshotValue as NonNullable<SnapshotR9["preflightSnapshotValue"]>)(
      counted.proxy as unknown as JsonValue,
      8,
    );
    expect(refusals.map((item) => item.code)).toContain("LIMIT_NODES");
    expect(counted.descriptorReads()).toBeLessThan(32);
  });

  it("countPlannedInstances walks slots without Object.values materialisation", () => {
    const slots: { [name: string]: unknown } = {};
    for (let index = 0; index < 5000; index += 1) {
      slots[`slot-${String(index).padStart(6, "0")}`] = [];
    }
    let slotGets = 0;
    const slotsProxy = new Proxy(slots, {
      get(object, property, receiver) {
        if (typeof property === "string" && Object.prototype.hasOwnProperty.call(object, property)) slotGets += 1;
        return Reflect.get(object, property, receiver);
      },
    });
    const dossier = { sections: [componentSection("one", slotsProxy as unknown as { [name: string]: unknown[] })] };
    const planned = countPlannedInstances(dossier as unknown as ContractDossier, snapshot().handle, 4096, 8);
    expect(planned.instances).toBe(1);
    expect(slotGets).toBeLessThan(32);
  });
});

// ---------------------------------------------------------------------------
// P2-H — schema budget exhaustion is reported explicitly
// ---------------------------------------------------------------------------

describe("P2-H — countSchema reports exhaustion when pending entries overflow the node budget (§3)", () => {
  it("counts the pending stack entries of a properties overflow", () => {
    const acc = { branches: 0, nodes: 0, properties: 0 };
    const limits = { branches: PROTOCOL_LIMITS.totalOneOfBranches, nodes: 4, properties: PROTOCOL_LIMITS.propertiesPerObject };
    snapshotMod.countSchema(
      { oneOf: [{ properties: { a: { type: "string" } } }, { type: "boolean" }, { type: "null" }] },
      acc,
      limits,
    );
    expect(acc.nodes).toBeGreaterThan(limits.nodes);
  });

  it("counts the pending stack entries of an items overflow", () => {
    const acc = { branches: 0, nodes: 0, properties: 0 };
    const limits = { branches: PROTOCOL_LIMITS.totalOneOfBranches, nodes: 4, properties: PROTOCOL_LIMITS.propertiesPerObject };
    snapshotMod.countSchema(
      { oneOf: [{ items: { type: "string" } }, { type: "boolean" }, { type: "null" }] },
      acc,
      limits,
    );
    expect(acc.nodes).toBeGreaterThan(limits.nodes);
  });
});
