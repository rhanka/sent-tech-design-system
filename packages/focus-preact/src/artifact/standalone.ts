/**
 * The standalone builder: one dossier in, one self-contained HTML file out.
 *
 * PROPERTIES THE OUTPUT MUST HAVE
 *  - one file, no sidecar, opens from `file://` with no registry, no compiler,
 *    no DS service (owner OD3 requirement, spec §8);
 *  - readable with JavaScript disabled: the SSR markup is the whole document;
 *  - no network: nothing to fetch, and a CSP that says so;
 *  - selective: only the components the dossier uses reach the CSS and the
 *    client bundle;
 *  - deterministic: two builds of the same dossier are byte-identical, so the
 *    artifact can be pinned by digest in a review;
 *  - no cap on size (owner OD2): sizes are printed, never enforced.
 *
 * The CSP is `default-src 'none'` plus one hash per inline `<style>` and one per
 * inline `<script>`. That means the artifact cannot load an image, a font, a
 * frame or a module from anywhere — including from itself through a `blob:` URL.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { DECODER_LIMITS, base64, digestOf, parseStrictJson, sha256, utf8Encode } from "../canonical.js";
import { ADAPTER_MODULES, ADAPTERS, dsModuleOf } from "../adapters/index.js";
import { EMPTY_INVENTORY, assetDataUrl, referencedAssets, verifyAssetBytes } from "../assets.js";
import type { AssetInventory, AssetRecord } from "../assets.js";
import { createConsumedBytesPlugin, verifiedClosureDigest, verifyBundlerCoverage, verifyImplementationClosure } from "../implementation.js";
import type { ConsumedInput } from "../implementation.js";
import { admitSnapshot, admitSnapshotHandle, createSnapshotHandle, isSnapshotHandle } from "../snapshot.js";
import type { SnapshotHandle } from "../snapshot.js";
import { readSsrNodeEntries } from "../ssr-node-entries.js";
import { serializeManifest, validateDossier } from "../validate/index.js";
import { renderDossier } from "../render/ssr.js";
import { loadDs } from "../render/ds.js";
import { buildStyles } from "../render/styles.js";
import { escapeHtml } from "../render/serialize.js";
import type { FocusPaths } from "../root.js";
import type { ContractSnapshot, JsonValue, SsrNodeEntries } from "../types.js";

export interface BuildResult {
  readonly html: string;
  readonly bytes: number;
  readonly sizes: SizeReport;
  readonly components: readonly string[];
  readonly islandComponents: readonly string[];
  readonly islands: number;
  readonly anchors: readonly string[];
  readonly manifest: { contractSnapshot: { id: string; version: string; digest: string }; components: { id: string; contractDigest: string }[] };
  readonly title: string;
  /** Declared asset ids actually embedded as `data:` URLs, sorted. */
  readonly assets: readonly string[];
}

export interface SizeLine {
  readonly raw: number;
  readonly gzip: number;
}

export interface SizeReport {
  readonly ssrHtml: SizeLine;
  readonly runtimeJs: SizeLine;
  readonly css: SizeLine;
  readonly total: SizeLine;
}

function measure(text: string): SizeLine {
  const bytes = utf8Encode(text);
  return { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
}

function sizeReport(ssrHtml: string, runtimeJs: string, css: string, total: string): SizeReport {
  return { ssrHtml: measure(ssrHtml), runtimeJs: measure(runtimeJs), css: measure(css), total: measure(total) };
}

/** `sha256-…` in the CSP source-expression form. */
export function cspHash(text: string): string {
  return `sha256-${base64(sha256(utf8Encode(text)))}`;
}

/**
 * Strip every build-machine path from the artifact. The bundle is minified, so
 * this is belt and braces: a future non-minified mode must not leak a home
 * directory into a document that leaves the machine.
 */
export function sanitize(text: string, roots: readonly string[]): string {
  let out = text;
  for (const root of [...roots].sort((left, right) => right.length - left.length)) {
    if (root === "") continue;
    out = out.split(root).join("<focus-build>");
  }
  return out;
}

function toPosix(path: string): string {
  return path.split("\\").join("/");
}

/**
 * The contract projection the client needs: signals, events and checks.
 *
 * WHY NOT THE WHOLE SNAPSHOT
 * The runtime dispatches a declared event into a declared local signal, so it
 * needs the event payload schemas and the signal schemas — never the props or
 * slot schemas, never the other contracts. Shipping the full table would embed
 * every schema of every island component in a document that already carries the
 * manifest; this projection is trimmed to the components actually hydrated.
 *
 * WHY `checks` IS PART OF THE PROJECTION (review P2-A)
 * §7.2 requires the checks to be evaluated "against initial instances and
 * prospective runtime state". The dispatcher does evaluate them, but a
 * projection that drops `checks` hands it an empty list: every relational
 * guarantee of the contract silently disappears from the artifact while the
 * gate keeps enforcing it. The projection therefore carries the admitted check
 * list verbatim.
 */
export function clientContracts(handle: SnapshotHandle, components: readonly string[]): string {
  const names = [...new Set(components)].filter((component) => ADAPTERS.has(component)).sort();
  const projection = names.map((component) => {
    // The projection is read from the ADMITTED snapshot (§2.2, review P2-5),
    // never from the authoring table: what ships is what was admitted.
    const contract = handle.contracts.get(component);
    if (contract === undefined) throw new Error(`${component} is not a contract of the admitted snapshot`);
    return {
      id: contract.id,
      signals: contract.signals ?? [],
      events: contract.events ?? [],
      checks: contract.checks ?? [],
    };
  });
  return JSON.stringify(projection);
}

/**
 * The generated client entry: only the adapters and DS components in use.
 *
 * The verified asset URLs travel here too (review P1-8): after hydration a
 * re-render must produce the same `<img src>` as the SSR markup, and the
 * runtime may not read a file or resolve a document string to a URL.
 */
export function clientEntry(handle: SnapshotHandle, components: readonly string[], assets: Readonly<Record<string, string>> = {}): string {
  const names = [...components].filter((component) => ADAPTERS.has(component)).sort();
  const imports = [
    `import { start } from "./src/runtime/islands.ts";`,
    ...names.map((component) => `import { ${component} } from "../components-preact/src/${component}.tsx";`),
    ...names.map((component) => {
      const module = ADAPTER_MODULES[component];
      const symbol = `${component.charAt(0).toLowerCase()}${component.slice(1)}Adapter`;
      return `import { ${symbol} } from "./${module}";`;
    }),
  ];
  const map = names.map((component) => {
    const symbol = `${component.charAt(0).toLowerCase()}${component.slice(1)}Adapter`;
    return `  ["${component}", ${symbol}],`;
  });
  return [
    ...imports,
    "",
    `start({`,
    `  adapters: new Map([`,
    ...map,
    `  ]),`,
    `  ds: { ${names.join(", ")} },`,
    `  contracts: new Map(JSON.parse(${JSON.stringify(clientContracts(handle, names))}).map((contract) => [contract.id, contract])),`,
    `  assets: new Map(Object.entries(JSON.parse(${JSON.stringify(JSON.stringify(assets))}))),`,
    `});`,
    "",
  ].join("\n");
}

export interface BundleResult {
  readonly code: string;
  readonly bytes: number;
  /** Every file esbuild consumed, as its metafile reports it. */
  readonly inputs: readonly string[];
  /** Exact bytes esbuild consumed through the `onLoad` plugin, hashed once. */
  readonly consumed: readonly ConsumedInput[];
}

/** Bundle the client runtime with esbuild, as one IIFE, and keep its graph. */
export async function bundleClient(
  paths: FocusPaths,
  handle: SnapshotHandle,
  components: readonly string[],
  assets: Readonly<Record<string, string>> = {},
): Promise<BundleResult> {
  const { build } = await import("esbuild");
  const tracker = createConsumedBytesPlugin();
  const result = await build({
    stdin: { contents: clientEntry(handle, components, assets), resolveDir: paths.packageRoot, loader: "ts" },
    bundle: true,
    write: false,
    metafile: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    minify: true,
    jsx: "automatic",
    jsxImportSource: "preact",
    absWorkingDir: paths.packageRoot,
    legalComments: "none",
    charset: "utf8",
    logLevel: "silent",
    plugins: [tracker.plugin],
  });
  const output = result.outputFiles?.[0];
  if (output === undefined) throw new Error("esbuild produced no client bundle");
  const code = sanitize(output.text, [paths.repoRoot, paths.packageRoot]);
  const inputs = Object.keys(result.metafile?.inputs ?? {}).filter((path) => path !== "<stdin>");
  return { code, bytes: Buffer.byteLength(code, "utf8"), inputs, consumed: tracker.consumed };
}

export interface BuildOptions {
  readonly paths: FocusPaths;
  /**
   * The admitted snapshot, or the admitted handle the gate produced (§2.2). A
   * plain snapshot is admitted here; a handle is used as given, because only
   * `createSnapshotHandle` produces one.
   */
  readonly snapshot?: ContractSnapshot | SnapshotHandle;
  /**
   * The Node-entry record of that snapshot (`focus-ssr-node-entries/v1`, r12).
   *
   * Accepted only TOGETHER with the snapshot it was generated for: a record
   * declares the `snapshotDigest` it belongs to, and the pair is what gets
   * verified. Supplying a record without a snapshot is refused here, and a record
   * that declares another snapshot is refused by the closure verification — a
   * caller may bring its own approval, never half of one.
   */
  readonly nodeEntries?: SsrNodeEntries;
  /** Trusted inventory: the exporter verifies its bytes and embeds them (§7.3). */
  readonly assets?: AssetInventory;
  /** `ds` module override, for tests that do not want to bundle the DS. */
  readonly ds?: Awaited<ReturnType<typeof loadDs>>;
}

/**
 * The admitted handle of the build (spec §2.5, review P1-B).
 *
 * A `ContractSnapshot` is DATA: it arrives from a file, a caller or a test, and
 * nothing about its type says it passed admission. A `SnapshotHandle` is the
 * gate's own object, produced only by `admitSnapshotHandle`. Taking the raw shape
 * on trust — as this function used to — made the exporter the one authority that
 * could be talked out of admission: a duplicate contract, an out-of-order set or
 * a lying `contractDigest` would reach the renderer without a single refusal.
 */
function asHandle(value: ContractSnapshot | SnapshotHandle): SnapshotHandle {
  // Only the brand counts: the SHAPE of a handle is public, and a lookalike
  // carries a map nothing admitted.
  if (isSnapshotHandle(value)) return value;
  const admission = admitSnapshotHandle(value as unknown as JsonValue);
  if (!admission.ok || admission.handle === undefined) {
    throw new Error(
      `the snapshot is not admissible (${admission.refusals.length} refusal(s)):\n${admission.refusals
        .map((item) => `  ${item.code} ${item.path} — ${item.detail}`)
        .join("\n")}`,
    );
  }
  return admission.handle;
}

export function readSnapshot(paths: FocusPaths): ContractSnapshot {
  const bytes = readFileSync(join(paths.generatedDir, "snapshot.v1.json"));
  const value = parseStrictJson(bytes, { maxBytes: DECODER_LIMITS.snapshotBytes }) as unknown as ContractSnapshot;
  const admission = admitSnapshot(value as unknown as JsonValue);
  if (!admission.ok) {
    throw new Error(`generated snapshot is not admissible: ${admission.refusals.map((item) => `${item.code} ${item.path}`).join("; ")}`);
  }
  return value;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function refuseDossier(refusals: readonly { code: string; path: string; detail: string }[]): never {
  const text = refusals.map((item) => `  ${item.code} ${item.path} — ${item.detail}`).join("\n");
  throw new Error(`the dossier is refused (${refusals.length} refusal(s)):\n${text}`);
}

/**
 * Build the artifact in memory. Pure with respect to the filesystem except for
 * reading the committed snapshot, the stylesheets and the DS sources.
 */
export async function buildStandalone(dossier: JsonValue, options: BuildOptions): Promise<BuildResult> {
  const paths = options.paths;
  const handle = options.snapshot === undefined ? createSnapshotHandle(readSnapshot(paths)) : asHandle(options.snapshot);
  const snapshot = handle.snapshot;

  // r12: the Node-entry record is a separate implementation artifact, bound to
  // one snapshot. An alternate record is accepted only together with the
  // snapshot it belongs to: the record alone would let a caller pair its own
  // approvals with the committed snapshot, which is exactly the substitution the
  // binding exists to close. The pair is verified below — the closure
  // verification re-admits the record against `snapshot.snapshotDigest` and, since
  // r13, requires its entries to reproduce `snapshot.runtimeDigest`, so a
  // replacement record that merely declares the same `snapshotDigest` is refused
  // here and never reaches the renderer.
  if (options.nodeEntries !== undefined && options.snapshot === undefined) {
    throw new Error(
      "BuildOptions.nodeEntries is accepted only together with BuildOptions.snapshot: the record is bound to the snapshot it was generated for",
    );
  }
  const nodeEntries = options.nodeEntries ?? readSsrNodeEntries(paths);

  // Spec §2.2: the exporter verifies the implementation closure BEFORE it
  // renders or embeds anything. A mismatch means the bytes about to ship are
  // not the bytes the snapshot describes, and there is no safe partial build.
  const closure = verifyImplementationClosure(snapshot, {
    packageDir: paths.packageRoot,
    repoRoot: paths.repoRoot,
    dsModule: dsModuleOf,
    nodeEntries,
  });
  if (!closure.ok) {
    throw new Error(
      `the implementation closure does not match the snapshot (${closure.refusals.length} refusal(s)):\n${closure.refusals
        .map((item) => `  ${item.code} ${item.path} — ${item.detail}`)
        .join("\n")}`,
    );
  }

  const record = dossier as { [key: string]: JsonValue };
  const title = asString(record.title) ?? "Dossier Focus";
  const subtitle = asString(record.subtitle) ?? undefined;

  const inventory = options.assets ?? EMPTY_INVENTORY;
  const validation = validateDossier(dossier, { snapshot: handle, assets: inventory });
  if (!validation.valid) refuseDossier(validation.refusals);
  if (validation.manifest === null) throw new Error("validated dossier has no manifest");

  // §7.3: the gate never hashes asset bytes, the exporter does. One mismatch is
  // fatal — an artifact may not embed a picture it cannot account for.
  const verified = verifyAssetBytes(inventory);
  if (!verified.ok) {
    throw new Error(`asset bytes do not match the inventory digest: ${verified.mismatched.join(", ")}`);
  }
  const assetUrls: { [assetId: string]: string } = {};
  for (const instance of validation.plan) {
    for (const resolution of referencedAssets(instance.contract, instance.section, inventory)) {
      const asset: AssetRecord | null = inventory.get(resolution.assetId);
      if (asset !== null) assetUrls[resolution.assetId] = assetDataUrl(asset);
    }
  }

  // §2.2, review P1-D: the SSR bundle is bound to the closure this build just
  // verified. A DS source edit, a dependency bump or a different adapter set
  // changes the digest, hence the cache key, hence the bundle that is loaded.
  const ds =
    options.ds ??
    (await loadDs(paths, {
      verifiedDigest: verifiedClosureDigest(closure),
      closures: closure.closures,
    }));
  const rendered = renderDossier({
    title,
    ...(subtitle === undefined ? {} : { subtitle }),
    snapshot,
    ds: ds.module,
    plan: validation.plan,
    preserved: validation.preserved,
    anchors: validation.anchors,
    assets: assetUrls,
  });

  const styles = buildStyles(rendered.usedComponents, paths);
  const client = await bundleClient(paths, handle, rendered.islandComponents, assetUrls);

  // §2.2, review P1-A: the digests were recomputed from a static closure; this
  // is the other half of the proof. Every module esbuild actually consumed was
  // hashed ONCE inside `onLoad` from the exact bytes returned as `contents`, and
  // is verified here against the closure without a second disk read, alongside
  // metafile completeness so no input can bypass the plugin.
  const coverage = verifyBundlerCoverage(
    client.consumed,
    closure.closures,
    { packageDir: paths.packageRoot, repoRoot: paths.repoRoot },
    paths.packageRoot,
    client.inputs,
  );
  if (coverage.length > 0) {
    throw new Error(
      `the client bundle consumes bytes no closure covers (${coverage.length} refusal(s)):\n${coverage
        .map((item) => `  ${item.code} ${item.path} — ${item.detail}`)
        .join("\n")}`,
    );
  }

  const manifest = {
    contractSnapshot: { id: snapshot.id, version: snapshot.version, digest: snapshot.snapshotDigest },
    components: validation.manifest.components,
  };
  // One serializer for the gate and the exporter: the byte budget of spec §8
  // applies to the text that actually ships inside the artifact.
  const manifestJson = serializeManifest(manifest);
  // Hashes cover the exact inline text, newlines included: a hash computed on
  // the stylesheet alone would not match a `<style>\n…</style>` element.
  const styleText = `\n${styles.css}`;
  const scriptText = client.code;
  const styleHash = cspHash(styleText);
  const scriptHash = cspHash(scriptText);
  const manifestHash = cspHash(`\n${manifestJson}\n`);
  const csp = [
    "default-src 'none'",
    `style-src '${styleHash}'`,
    `script-src '${scriptHash}' '${manifestHash}'`,
    "img-src data:",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");

  const head = [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">`,
    `<meta name="focus-snapshot" content="${escapeHtml(`${snapshot.id}@${snapshot.version} ${snapshot.snapshotDigest}`)}">`,
    `<meta name="focus-artifact-digest" content="${digestOf({ components: [...rendered.usedComponents], snapshot: snapshot.snapshotDigest })}">`,
    `<title>${escapeHtml(title)}</title>`,
    `<style>${styleText}</style>`,
  ].join("\n");

  const html = [
    "<!doctype html>",
    `<html lang="fr" data-st-theme="sent-tech" data-focus-contracts="v1.0">`,
    "<head>",
    head,
    "</head>",
    "<body>",
    rendered.body,
    `<script type="application/json" id="focus-manifest">\n${manifestJson}\n</script>`,
    `<script>${scriptText}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");

  const finalHtml = sanitize(html, [paths.repoRoot, paths.packageRoot]);
  return {
    html: finalHtml,
    bytes: Buffer.byteLength(finalHtml, "utf8"),
    sizes: sizeReport(rendered.body, client.code, styles.css, finalHtml),
    components: rendered.usedComponents,
    islandComponents: rendered.islandComponents,
    islands: rendered.islands.length,
    anchors: rendered.anchors,
    manifest,
    title,
    assets: Object.keys(assetUrls).sort(),
  };
}

/** Human-readable size report: raw and gzip, split by contribution. */
export function formatSizes(result: BuildResult): string {
  const line = (label: string, value: SizeLine) =>
    `  ${label.padEnd(12)} ${String(value.raw).padStart(8)} B raw  ${String(value.gzip).padStart(7)} B gzip`;
  return [
    `artifact   ${result.bytes} B (${result.components.length} components, ${result.islands} island(s))`,
    line("ssr-html", result.sizes.ssrHtml),
    line("runtime-js", result.sizes.runtimeJs),
    line("css", result.sizes.css),
    line("total", result.sizes.total),
  ].join("\n");
}

export { toPosix };
