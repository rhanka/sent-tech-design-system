/**
 * Conformance of round r8 — the ChatGPT review of `930101278`
 * (`scratchpad/rev/focus-f1-r4-chatgpt.md`), against the FROZEN spec
 * `scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.
 *
 * One block per finding (P1-A, P1-D, P2-E, P2-D). Every block holds negative
 * controls proven red on `930101278` before the fixes landed.
 *
 * New exports are reached through narrow typed views so the whole file can run
 * against `930101278` without failing at module-load time.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import * as standalone from "../src/artifact/standalone.js";
import { digestOf } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots, ReadBytes } from "../src/implementation.js";
import * as dsRender from "../src/render/ds.js";
import type { DsLoadResult } from "../src/render/ds.js";
import type { FocusPaths } from "../src/root.js";
import * as snapshotMod from "../src/snapshot.js";
import type { SnapshotHandle } from "../src/snapshot.js";
import type { ContractDossier } from "../src/types.js";
import { PROTOCOL_LIMITS } from "../src/types.js";
import { countPlannedInstances } from "../src/validate/index.js";
import { contract, paths, snapshot } from "./helpers.js";

// Narrow views of symbols introduced or extended in r8.
interface ConsumedInput {
  readonly path: string;
  readonly realpath: string | null;
  readonly digest: string;
  readonly bytes: number;
}

interface ConsumedBytesPlugin {
  readonly plugin: import("esbuild").Plugin;
  readonly consumed: readonly ConsumedInput[];
}

interface ImplementationR8 {
  createConsumedBytesPlugin(options?: { readonly read?: ReadBytes }): ConsumedBytesPlugin;
  verifyBundlerCoverage(
    inputs: readonly (string | ConsumedInput)[],
    closures: ReadonlyMap<string, Closure>,
    roots: ClosureRoots,
    base?: string,
    metafileInputs?: readonly string[],
  ): { code: string; path: string; detail: string }[];
}

interface StandaloneR8 {
  bundleClient(
    paths: FocusPaths,
    handle: SnapshotHandle,
    components: readonly string[],
    assets?: Readonly<Record<string, string>>,
  ): Promise<{
    readonly code: string;
    readonly bytes: number;
    readonly inputs: readonly string[];
    readonly consumed?: readonly ConsumedInput[];
  }>;
}

interface DsBuildRecipe {
  readonly format: "esm" | "cjs" | "iife";
  readonly platform: "neutral" | "node" | "browser";
  readonly target: string;
  readonly jsx: "automatic" | "transform" | "preserve";
  readonly jsxImportSource: string;
  readonly external: readonly string[];
  readonly legalComments: "none" | "inline" | "eof" | "linked" | "external";
  readonly entryModules: readonly string[];
}

interface DsProof {
  readonly format: string;
  readonly cacheKey: string;
  readonly recipeDigest: string;
  readonly inputsDigest: string;
  readonly inputs: readonly { readonly path: string; readonly digest: string }[];
  readonly bundleDigest: string;
  readonly proofDigest: string;
}

interface DsRenderR8 {
  dsCacheKey(
    paths: FocusPaths,
    verifiedDigest?: string,
    options?: { readonly recipe?: Partial<DsBuildRecipe>; readonly entrySource?: string },
  ): string;
  loadDs(
    paths: FocusPaths,
    options?: {
      readonly verifiedDigest?: string;
      readonly closures?: ReadonlyMap<string, Closure>;
      readonly recipe?: Partial<DsBuildRecipe>;
      readonly read?: ReadBytes;
    },
  ): Promise<DsLoadResult & { readonly consumed?: readonly ConsumedInput[]; readonly proof?: DsProof }>;
}

interface SnapshotR8 {
  countSchema(
    schema: unknown,
    acc: { branches: number; nodes: number; properties: number },
    limits?: { readonly branches: number; readonly nodes: number; readonly properties: number },
  ): void;
}

const implApi = implementation as unknown as ImplementationR8;
const standaloneApi = standalone as unknown as StandaloneR8;
const dsApi = dsRender as unknown as DsRenderR8;
const snapshotApi = snapshotMod as unknown as SnapshotR8;

function realRoots(): ClosureRoots {
  return { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
}

function countingArray<T>(length: number, fillValue: T): { proxy: T[]; indexReads(): number } {
  let reads = 0;
  const target: T[] = new Array<T>(length).fill(fillValue);
  const proxy = new Proxy(target, {
    get(object, property, receiver) {
      if (typeof property === "string" && /^[0-9]+$/.test(property)) reads += 1;
      return Reflect.get(object, property, receiver);
    },
  });
  return { proxy, indexReads: () => reads };
}

function countingObject(keyCount: number): { proxy: Record<string, unknown>; valueReads(): number } {
  let reads = 0;
  const target: Record<string, unknown> = {};
  for (let index = 0; index < keyCount; index += 1) {
    target[`p${String(index).padStart(4, "0")}`] = { type: "boolean" };
  }
  const proxy = new Proxy(target, {
    get(object, property, receiver) {
      if (typeof property === "string" && Object.prototype.hasOwnProperty.call(object, property)) reads += 1;
      return Reflect.get(object, property, receiver);
    },
  });
  return { proxy, valueReads: () => reads };
}

// ---------------------------------------------------------------------------
// Synthetic tree for P1-A TOCTOU tests
// ---------------------------------------------------------------------------

const tempRoots: string[] = [];
afterAll(() => {
  for (const dir of tempRoots) rmSync(dir, { recursive: true, force: true });
});

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

function createSyntheticBundleTree(): {
  readonly root: string;
  readonly packageDir: string;
  readonly depFile: string;
  readonly originalDep: string;
  readonly roots: ClosureRoots;
} {
  const root = makeTempDir("focus-r8-toctou-");
  const packageDir = join(root, "pkg");
  mkdirSync(join(packageDir, "src"), { recursive: true });
  mkdirSync(join(root, "local", "deep"), { recursive: true });

  const depDir = join(root, "local", "node_modules", "dep");
  mkdirSync(depDir, { recursive: true });
  writeFileSync(
    join(depDir, "package.json"),
    `${JSON.stringify({ name: "dep", version: "1.0.0", module: "index.js" }, null, 2)}\n`,
    "utf8",
  );
  const originalDep = 'export const flavour = "clean-original";\n';
  const depFile = join(depDir, "index.js");
  writeFileSync(depFile, originalDep, "utf8");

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

  writeFileSync(
    join(packageDir, "src", "entry.ts"),
    'import { label } from "../../local/deep/x.js";\nconsole.log(label);\n',
    "utf8",
  );
  writeFileSync(
    join(root, "local", "deep", "x.ts"),
    'import { flavour } from "dep";\nexport const label = `dep:${flavour}`;\n',
    "utf8",
  );

  return { root, packageDir, depFile, originalDep, roots: { packageDir, repoRoot: root } };
}

// ---------------------------------------------------------------------------
// P1-A — consumed-bytes esbuild plugin closes the TOCTOU gap (§2.2)
// ---------------------------------------------------------------------------

describe("P1-A — esbuild onLoad hashes consumed bytes once, closing TOCTOU (§2.2)", () => {
  it("detects a file tampered before bundling and restored before verification", async () => {
    expect(implApi.createConsumedBytesPlugin).toBeTypeOf("function");
    const tree = createSyntheticBundleTree();
    const cleanClosure = implementation.collectClosure(tree.roots, [{ root: "package", path: "src/entry.ts" }]);
    const closures = new Map<string, Closure>([["\u0000r8", cleanClosure]]);

    // Tamper the file on disk BEFORE esbuild runs, so esbuild compiles tampered bytes.
    writeFileSync(tree.depFile, 'export const flavour = "tampered-during-bundle";\n', "utf8");

    const { build } = await import("esbuild");
    const tracker = implApi.createConsumedBytesPlugin();
    const built = await build({
      stdin: { contents: 'import "./src/entry.ts";\n', resolveDir: tree.packageDir, loader: "ts" },
      bundle: true,
      write: false,
      metafile: true,
      format: "iife",
      platform: "browser",
      absWorkingDir: tree.packageDir,
      logLevel: "silent",
      plugins: [tracker.plugin],
    });
    const bundleCode = built.outputFiles?.[0]?.text ?? "";
    expect(bundleCode).toContain("tampered-during-bundle");

    // Restore the file on disk BEFORE verification: a post-build disk hash misses this!
    writeFileSync(tree.depFile, tree.originalDep, "utf8");

    const metafileInputs = Object.keys(built.metafile?.inputs ?? {}).filter((path) => !path.startsWith("<"));
    const refusals = implApi.verifyBundlerCoverage(tracker.consumed, closures, tree.roots, tree.packageDir, metafileInputs);
    expect(refusals.map((r) => r.code)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH"]);
    expect(refusals.map((r) => r.path)).toEqual(["/local/node_modules/dep/index.js"]);
  });

  it("is harmless by construction when a file changes after bundling and is restored", async () => {
    expect(implApi.createConsumedBytesPlugin).toBeTypeOf("function");
    const tree = createSyntheticBundleTree();
    const cleanClosure = implementation.collectClosure(tree.roots, [{ root: "package", path: "src/entry.ts" }]);
    const closures = new Map<string, Closure>([["\u0000r8", cleanClosure]]);

    // Bundle from clean files: plugin reads once, hashes exact bytes, returns them to esbuild.
    const { build } = await import("esbuild");
    const tracker = implApi.createConsumedBytesPlugin();
    const built = await build({
      stdin: { contents: 'import "./src/entry.ts";\n', resolveDir: tree.packageDir, loader: "ts" },
      bundle: true,
      write: false,
      metafile: true,
      format: "iife",
      platform: "browser",
      absWorkingDir: tree.packageDir,
      logLevel: "silent",
      plugins: [tracker.plugin],
    });
    const bundleCode = built.outputFiles?.[0]?.text ?? "";
    expect(bundleCode).toContain("clean-original");

    // Mutate disk AFTER bundling (and leave mutated during first verify, then restore):
    // because verification uses the consumed bytes and NEVER re-reads disk, the post-bundle
    // mutation cannot influence verification or corrupt the already-built bundle.
    writeFileSync(tree.depFile, 'export const flavour = "mutated-after-bundle";\n', "utf8");
    const metafileInputs = Object.keys(built.metafile?.inputs ?? {}).filter((path) => !path.startsWith("<"));
    expect(implApi.verifyBundlerCoverage(tracker.consumed, closures, tree.roots, tree.packageDir, metafileInputs)).toEqual([]);

    writeFileSync(tree.depFile, tree.originalDep, "utf8");
    expect(implApi.verifyBundlerCoverage(tracker.consumed, closures, tree.roots, tree.packageDir, metafileInputs)).toEqual([]);
  });

  it("refuses a metafile input that bypassed the consumed-bytes plugin", async () => {
    expect(implApi.createConsumedBytesPlugin).toBeTypeOf("function");
    const tree = createSyntheticBundleTree();
    const cleanClosure = implementation.collectClosure(tree.roots, [{ root: "package", path: "src/entry.ts" }]);
    const closures = new Map<string, Closure>([["\u0000r8", cleanClosure]]);

    const refusals = implApi.verifyBundlerCoverage(
      [],
      closures,
      tree.roots,
      tree.packageDir,
      ["../local/node_modules/dep/index.js"],
    );
    expect(refusals.map((r) => r.code)).toEqual(["IMPLEMENTATION_CLOSURE_INCOMPLETE"]);
  });

  it("captures consumed inputs during bundleClient and proves them without a second disk read", async () => {
    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...realRoots(),
      dsModule: dsModuleOf,
    });
    expect(verification.ok).toBe(true);
    const client = await standaloneApi.bundleClient(paths(), snapshot().handle, ["Card", "DataTable", "Tabs"]);
    expect(client.consumed).toBeDefined();
    expect(client.consumed!.length).toBeGreaterThan(0);
    for (const item of client.consumed!) {
      expect(item.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(item.bytes).toBeGreaterThan(0);
    }
    const refusals = implApi.verifyBundlerCoverage(
      client.consumed!,
      verification.closures,
      realRoots(),
      paths().packageRoot,
      client.inputs,
    );
    expect(refusals).toEqual([]);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P1-D — SSR esbuild uses consumed-bytes plugin & binds sidecar to inputs + recipe
// ---------------------------------------------------------------------------

describe("P1-D — SSR sidecar attests to consumed inputs and build recipe (§2.2, §10)", () => {
  it("writes a sidecar bound to the consumed input digests and the build recipe", async () => {
    const cacheDir = makeTempDir("focus-r8-ssr-cache-");
    const isolatedPaths: FocusPaths = { ...paths(), cacheDir };
    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...realRoots(),
      dsModule: dsModuleOf,
    });
    expect(verification.ok).toBe(true);
    const verifiedDigest = implementation.verifiedClosureDigest(verification);

    const loaded = await dsApi.loadDs(isolatedPaths, {
      verifiedDigest,
      closures: verification.closures,
    });
    expect(loaded.built).toBe(true);

    const proofPath = `${loaded.bundlePath.slice(0, -".mjs".length)}.proof.json`;
    const proof = JSON.parse(readFileSync(proofPath, "utf8")) as DsProof;
    expect(proof.format).toBe("focus-ssr-ds-proof/v2");
    expect(proof.cacheKey).toBe(loaded.cacheKey);
    expect(proof.recipeDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(proof.inputsDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(proof.bundleDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(proof.proofDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(Array.isArray(proof.inputs)).toBe(true);
    expect(proof.inputs.length).toBeGreaterThanOrEqual(5);

    const recordedPaths = proof.inputs.map((entry) => entry.path);
    for (const module of ["Card", "DataTable", "Tabs", "Tag", "Tile"]) {
      expect(recordedPaths).toContain(`packages/components-preact/src/${module}.tsx`);
    }

    // Reuse succeeds when sidecar and bundle are intact.
    const reused = await dsApi.loadDs(isolatedPaths, {
      verifiedDigest,
      closures: verification.closures,
    });
    expect(reused.built).toBe(false);
    expect(reused.bundlePath).toBe(loaded.bundlePath);
  }, 180_000);

  it("rebuilds when the sidecar recipeDigest or input digests are forged", async () => {
    const cacheDir = makeTempDir("focus-r8-ssr-forged-");
    const isolatedPaths: FocusPaths = { ...paths(), cacheDir };
    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...realRoots(),
      dsModule: dsModuleOf,
    });
    const verifiedDigest = implementation.verifiedClosureDigest(verification);

    const first = await dsApi.loadDs(isolatedPaths, { verifiedDigest, closures: verification.closures });
    const proofPath = `${first.bundlePath.slice(0, -".mjs".length)}.proof.json`;
    const originalProof = JSON.parse(readFileSync(proofPath, "utf8")) as DsProof;
    expect(originalProof.format).toBe("focus-ssr-ds-proof/v2");

    // Forgery 1: alter recipeDigest in the sidecar.
    writeFileSync(
      proofPath,
      `${JSON.stringify({ ...originalProof, recipeDigest: `sha256:${"f".repeat(64)}` })}\n`,
      "utf8",
    );
    const afterRecipeTamper = await dsApi.loadDs(isolatedPaths, { verifiedDigest, closures: verification.closures });
    expect(afterRecipeTamper.built).toBe(true);

    // Forgery 2: alter an input digest AND recompute inputsDigest + proofDigest so
    // the sidecar is self-consistent, yet disagrees with the verified closure.
    const forgedInputs = originalProof.inputs.map((entry, idx) =>
      idx === 0 ? { ...entry, digest: `sha256:${"e".repeat(64)}` } : entry,
    );
    const forgedInputsDigest = digestOf({
      format: "focus-ssr-ds-inputs/v1",
      inputs: forgedInputs as unknown as JsonValue[],
    });
    const forgedProofDigest = digestOf({
      format: "focus-ssr-ds-proof/v2",
      cacheKey: originalProof.cacheKey,
      recipeDigest: originalProof.recipeDigest,
      inputsDigest: forgedInputsDigest,
      bundleDigest: originalProof.bundleDigest,
    });
    writeFileSync(
      proofPath,
      `${JSON.stringify({
        ...originalProof,
        inputs: forgedInputs,
        inputsDigest: forgedInputsDigest,
        proofDigest: forgedProofDigest,
      })}\n`,
      "utf8",
    );
    const afterInputTamper = await dsApi.loadDs(isolatedPaths, { verifiedDigest, closures: verification.closures });
    expect(afterInputTamper.built).toBe(true);
  }, 180_000);

  it("refuses SSR bundling and writes no cache entry if consumed bytes disagree with the verified closure", async () => {
    const cacheDir = makeTempDir("focus-r8-ssr-toctou-");
    const isolatedPaths: FocusPaths = { ...paths(), cacheDir };
    const verification = implementation.verifyImplementationClosure(snapshot().value, {
      ...realRoots(),
      dsModule: dsModuleOf,
    });
    const verifiedDigest = implementation.verifiedClosureDigest(verification);
    const cardPath = join(isolatedPaths.componentsPreactSrc, "Card.tsx");

    // Simulate a TOCTOU swap: the file on disk is clean, but esbuild receives
    // tampered bytes via onLoad (equivalent to modify-during-build + restore).
    const tamperedRead: ReadBytes = (filePath) => {
      const bytes = readFileSync(filePath);
      if (filePath === cardPath) {
        return new Uint8Array([...bytes, ...Buffer.from("\n// ssr-toctou-tamper\n", "utf8")]);
      }
      return bytes;
    };

    await expect(
      dsApi.loadDs(isolatedPaths, {
        verifiedDigest,
        closures: verification.closures,
        read: tamperedRead,
      }),
    ).rejects.toThrow(/IMPLEMENTATION_DIGEST_MISMATCH/);

    // No poisoned bundle or proof may have been written to the cache directory.
    const expectedKey = dsApi.dsCacheKey(isolatedPaths, verifiedDigest);
    const bundlePath = join(cacheDir, `ds-${expectedKey.slice(7, 23)}.mjs`);
    const proofPath = join(cacheDir, `ds-${expectedKey.slice(7, 23)}.proof.json`);
    expect(existsSync(bundlePath)).toBe(false);
    expect(existsSync(proofPath)).toBe(false);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// P2-E — SSR cache key covers full build recipe and entry-source identity
// ---------------------------------------------------------------------------

describe("P2-E — SSR cache key changes when any build recipe field or entry source changes", () => {
  it("produces a distinct cache key for every recipe field and for entry-source changes", () => {
    const verified = `sha256:${"a".repeat(64)}`;
    const base = dsApi.dsCacheKey(paths(), verified);
    expect(base).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(dsApi.dsCacheKey(paths(), verified)).toBe(base);

    const mutations: { label: string; options: { recipe?: Partial<DsBuildRecipe>; entrySource?: string } }[] = [
      { label: "external (add one)", options: { recipe: { external: [...dsRender.DS_EXTERNALS, "extra-pkg"] } } },
      { label: "external (drop one)", options: { recipe: { external: dsRender.DS_EXTERNALS.slice(1) } } },
      { label: "platform (node)", options: { recipe: { platform: "node" } } },
      { label: "platform (browser)", options: { recipe: { platform: "browser" } } },
      { label: "target", options: { recipe: { target: "es2020" } } },
      { label: "jsx", options: { recipe: { jsx: "transform" } } },
      { label: "jsxImportSource", options: { recipe: { jsxImportSource: "react" } } },
      { label: "format", options: { recipe: { format: "cjs" } } },
      { label: "legalComments", options: { recipe: { legalComments: "inline" } } },
      { label: "entryModules", options: { recipe: { entryModules: ["Card", "Tag", "Tile", "DataTable"] } } },
      { label: "entrySource", options: { entrySource: "// different entry source\n" } },
    ];

    const seen = new Set<string>([base]);
    for (const item of mutations) {
      const key = dsApi.dsCacheKey(paths(), verified, item.options);
      expect(key, `expected changing ${item.label} to change the cache key`).not.toBe(base);
      expect(seen.has(key), `expected ${item.label} to produce a unique cache key`).toBe(false);
      seen.add(key);
    }
  });
});

// ---------------------------------------------------------------------------
// P2-D — preflight checks remaining budget BEFORE enqueuing or copying children
// ---------------------------------------------------------------------------

describe("P2-D — countSchema and countPlannedInstances check budget before enqueuing or copying (§3)", () => {
  it("countSchema refuses an over-budget oneOf without reading or enqueuing branches", () => {
    expect(snapshotApi.countSchema).toBeTypeOf("function");
    const branches = countingArray(10_000, { type: "boolean" });
    const acc = { branches: 0, nodes: 0, properties: 0 };
    snapshotApi.countSchema({ oneOf: branches.proxy }, acc, { branches: 8, nodes: 1_000_000, properties: 256 });
    expect(acc.branches).toBeGreaterThan(8);
    expect(branches.indexReads()).toBe(0);

    // Cumulative case: 6 branches already spent out of 8, next union has 5 branches -> 0 reads.
    const secondBranches = countingArray(5, { type: "boolean" });
    const cumulative = { branches: 6, nodes: 0, properties: 0 };
    snapshotApi.countSchema({ oneOf: secondBranches.proxy }, cumulative, { branches: 8, nodes: 1_000_000, properties: 256 });
    expect(cumulative.branches).toBeGreaterThan(8);
    expect(secondBranches.indexReads()).toBe(0);
  });

  it("countSchema refuses over-budget properties without reading or enqueuing property schemas", () => {
    expect(snapshotApi.countSchema).toBeTypeOf("function");
    const props = countingObject(PROTOCOL_LIMITS.propertiesPerObject + 50);
    const acc = { branches: 0, nodes: 0, properties: 0 };
    snapshotApi.countSchema({ type: "object", properties: props.proxy }, acc);
    expect(acc.properties).toBeGreaterThan(PROTOCOL_LIMITS.propertiesPerObject);
    expect(props.valueReads()).toBe(0);

    // Remaining node budget exceeded even when property count fits in propertiesPerObject.
    const smallProps = countingObject(20);
    const nodeAcc = { branches: 0, nodes: 0, properties: 0 };
    snapshotApi.countSchema({ type: "object", properties: smallProps.proxy }, nodeAcc, {
      branches: 16_384,
      nodes: 10,
      properties: 256,
    });
    expect(nodeAcc.nodes).toBeGreaterThan(10);
    expect(smallProps.valueReads()).toBe(0);
  });

  it("countPlannedInstances refuses an over-ceiling top-level sections array without copying or reading it", () => {
    const sections = countingArray(PROTOCOL_LIMITS.componentInstances + 1, 0);
    const planned = countPlannedInstances(
      { sections: sections.proxy } as unknown as ContractDossier,
      snapshot().handle,
    );
    expect(planned.instances).toBeGreaterThan(PROTOCOL_LIMITS.componentInstances);
    expect(sections.indexReads()).toBe(0);

    const smallCeilingSections = countingArray(10_000, 0);
    const customPlanned = countPlannedInstances(
      { sections: smallCeilingSections.proxy } as unknown as ContractDossier,
      snapshot().handle,
      8,
    );
    expect(customPlanned.instances).toBeGreaterThan(8);
    expect(smallCeilingSections.indexReads()).toBe(0);
  });

  it("countPlannedInstances traverses top-level sections incrementally without copying the whole array", () => {
    const slotChildren = countingArray(100, 0);
    const backing: unknown[] = new Array(4_000).fill(0);
    backing[0] = {
      kind: "component",
      id: "first",
      component: "Card",
      contractDigest: contract("Card").contractDigest,
      props: { values: { title: "x" } },
      slots: { body: slotChildren.proxy },
    };
    let sectionReads = 0;
    const sectionsProxy = new Proxy(backing, {
      get(object, property, receiver) {
        if (typeof property === "string" && /^[0-9]+$/.test(property)) sectionReads += 1;
        return Reflect.get(object, property, receiver);
      },
    });
    const planned = countPlannedInstances(
      { sections: sectionsProxy } as unknown as ContractDossier,
      snapshot().handle,
    );
    expect(planned.instances).toBeGreaterThan(PROTOCOL_LIMITS.componentInstances);
    // Only the first section was read before the nested slot pushed total past 4,096;
    // the remaining 3,999 sections were never copied or read, and 0 slot items were read.
    expect(sectionReads).toBe(1);
    expect(slotChildren.indexReads()).toBe(0);
  });
});
