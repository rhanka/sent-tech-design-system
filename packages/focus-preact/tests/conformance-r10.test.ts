/**
 * Conformance of round r10 — P1-D, the one finding the r6 review left open
 * (`scratchpad/rev/focus-f1-r6-chatgpt.md`, "Remaining blocker").
 *
 * WHAT WAS WRONG
 * `loadDs` compared a module of the node-conditioned walk with the
 * snapshot-verified closure only when BOTH walks recorded that path, and
 * accepted every other module silently. The node walk legitimately reaches
 * files the browser walk never names — `preact/hooks` resolves to `hooks.mjs`
 * on Node and to `hooks.module.js` under the browser conditions the client
 * closure uses — so `hooks.mjs`, `preact.mjs` and `jsxRuntime.mjs` got a digest
 * computed at load time that no approved digest was ever compared with. Editing
 * `hooks.mjs` under the same package version therefore executed.
 *
 * WHAT IS PROVEN HERE
 * (a) a Node Preact entry whose bytes the snapshot did not approve is refused;
 * (b) an SSR module absent from both approved sets is refused;
 * (c) the clean path still renders the five DS modules.
 *
 * WHY THE TAMPER RUNS ON A SCRATCH COPY OF `node_modules` (a)
 * The real tree is never touched. A scratch package root makes `hooks.mjs` a
 * *different file* from the one this process imported, so on `64cb883b6` the
 * load is already stopped — later, and for another reason: the identity probe
 * sees a second Preact instance. That is exactly why the missing approval
 * mattered: in the real tree the edited file IS the instance the process holds,
 * the probe passes, and only an approved digest can tell the bytes apart. The
 * assertion is therefore on the refusal itself — code, pointer and file — not
 * merely on "something threw".
 */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dsModuleOf } from "../src/adapters/index.js";
import { digestOfBytes } from "../src/canonical.js";
import * as implementation from "../src/implementation.js";
import type { Closure, ClosureRoots } from "../src/implementation.js";
import * as dsApi from "../src/render/ds.js";
import type { FocusPaths } from "../src/root.js";
import { nodeEntries, paths, snapshot } from "./helpers.js";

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

/** The approved Node-conditioned entries of the record, as the renderer compares them. */
function approvedNodeEntries(): { path: string; digest: string }[] {
  return nodeEntries().files.map((file) => ({ path: file.path, digest: file.digest }));
}

function byPath(left: { path: string }, right: { path: string }): number {
  return left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
}

/** The approved sets the exporter hands the renderer: both, in one map. */
function approvedClosures(): { verifiedDigest: string; closures: ReadonlyMap<string, Closure> } {
  const verification = implementation.verifyImplementationClosure(snapshot().value, {
    ...realRoots(),
    dsModule: dsModuleOf,
    nodeEntries: nodeEntries(),
  });
  expect(verification.ok).toBe(true);
  return { verifiedDigest: implementation.verifiedClosureDigest(verification), closures: verification.closures };
}

/** The refusal a load answered with, or a failure when it was not refused. */
async function refusalOf(run: Promise<unknown>): Promise<{ code?: string; path?: string; message: string }> {
  try {
    await run;
  } catch (error) {
    return error as { code?: string; path?: string; message: string };
  }
  throw new Error("the SSR load was not refused");
}

/**
 * A scratch package root: this package's manifest (the Preact pin) and a copy of
 * the installed Preact, dereferenced so the copy owns its own bytes.
 */
function scratchPackage(): FocusPaths {
  const root = makeTempDir("focus-r10-ssr-preact-");
  cpSync(join(paths().packageRoot, "package.json"), join(root, "package.json"));
  cpSync(join(paths().repoRoot, "node_modules", "preact"), join(root, "node_modules", "preact"), {
    recursive: true,
    dereference: true,
  });
  return { ...paths(), packageRoot: root };
}

describe("P1-D — every module the SSR path executes is approved by the snapshot (r10)", () => {
  it("records the files a Node resolution adds, with their digests, next to the browser closure", () => {
    const approved = approvedNodeEntries();

    // Exactly the files Node executes that no browser-conditioned closure of this
    // snapshot names, by the recorded path the renderer resolves, each digest
    // recomputed from the bytes on disk.
    expect(approved.map((file) => file.path)).toEqual([
      "node_modules/@preact/signals-core/dist/signals-core.mjs",
      "node_modules/@preact/signals/dist/signals.mjs",
      "node_modules/preact/dist/preact.mjs",
      "node_modules/preact/hooks/dist/hooks.mjs",
      "node_modules/preact/jsx-runtime/dist/jsxRuntime.mjs",
    ]);
    for (const file of approved) {
      expect(file.digest).toBe(digestOfBytes(readFileSync(implementation.absoluteOfRecorded(file.path, realRoots()))));
    }

    // …and they are NOT the files the browser-conditioned walk records, which is
    // why the approved set has to exist at all.
    const browser = implementation.ssrDependencyClosure(realRoots(), implementation.BROWSER_RESOLVE_CONDITIONS);
    const browserPaths = browser.modules.map((module) => module.path);
    expect(browserPaths).toContain("node_modules/preact/hooks/dist/hooks.module.js");
    expect(browserPaths).toContain("node_modules/@preact/signals/dist/signals.module.js");
    for (const file of approved) expect(browserPaths).not.toContain(file.path);
  });

  it("refuses a Node entry whose bytes the snapshot did not approve", async () => {
    const { verifiedDigest, closures } = approvedClosures();
    const scratch = scratchPackage();
    const hooks = join(scratch.packageRoot, "node_modules", "preact", "hooks", "dist", "hooks.mjs");
    const clean = readFileSync(hooks);
    // Same package version, same file name, different bytes: the tamper a version
    // pin cannot see.
    writeFileSync(hooks, Buffer.concat([clean, Buffer.from("\n// r10 tamper\n", "utf8")]));

    const refused = await refusalOf(dsApi.loadDs(scratch, { verifiedDigest, closures }));
    expect(refused.code).toBe("IMPLEMENTATION_DIGEST_MISMATCH");
    expect(refused.path).toBe("/node_modules/preact/hooks/dist/hooks.mjs");
    expect(refused.message).toContain("node_modules/preact/hooks/dist/hooks.mjs");
  }, 180_000);

  it("refuses an SSR module that neither the verified closure nor the Node entries record", async () => {
    const { verifiedDigest, closures } = approvedClosures();
    // One adapter closure removed: `Card.tsx` is still an SSR entry module, so the
    // node-conditioned walk reaches it while no approved set records it.
    const narrowed = new Map([...closures].filter(([key]) => key !== "Card"));
    expect(narrowed.size).toBe(closures.size - 1);

    const refused = await refusalOf(dsApi.loadDs(paths(), { verifiedDigest, closures: narrowed }));
    expect(refused.code).toBe("IMPLEMENTATION_CLOSURE_INCOMPLETE");
    expect(refused.path).toBe("/packages/components-preact/src/Card.tsx");
    expect(refused.message).toContain("neither the verified closure nor the snapshot's Node entries");
  }, 180_000);

  it("still renders the five DS modules from the approved sets", async () => {
    const { verifiedDigest, closures } = approvedClosures();
    const loaded = await dsApi.loadDs(paths(), { verifiedDigest, closures });

    expect(loaded.built).toBe(true);
    const module = loaded.module as unknown as { [key: string]: unknown };
    for (const name of dsApi.DS_MODULES) expect(typeof module[name]).toBe("function");

    // The instance the build marks as executed IS the approved set: same files,
    // same digests. Nothing ran that the snapshot did not record.
    const approvedPreact = approvedNodeEntries().filter((file) => file.path.startsWith("node_modules/preact/"));
    expect(approvedPreact.length).toBeGreaterThanOrEqual(3);
    expect([...loaded.preact.files].sort(byPath)).toEqual([...approvedPreact].sort(byPath));
  }, 240_000);
});
