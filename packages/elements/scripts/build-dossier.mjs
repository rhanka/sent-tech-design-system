import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { copyFileSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build, normalizePath } from "vite";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const kitDir = join(packageDir, "dist", "focus-kit");
const domDir = join(packageDir, "src", "element", "dom");
const themeFile = normalizePath(join(packageDir, "..", "themes", "css", "sent-tech.css"));
const reviewCore = "@sentropic/design-system-review-core";
const packageManifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
const reviewCoreEntry = import.meta.resolve(reviewCore);
const reviewCoreRealEntry = realpathSync(fileURLToPath(reviewCoreEntry));
const reviewCoreDir = normalizePath(dirname(reviewCoreRealEntry));
const installedReviewCore = JSON.parse(readFileSync(new URL("../package.json", reviewCoreEntry), "utf8"));
if (installedReviewCore.version !== packageManifest.dependencies[reviewCore]) {
  throw new Error(`Focus kit resolved ${reviewCore}@${installedReviewCore.version}`);
}

const dossierConfig = {
  configFile: false,
  envDir: false,
  root: packageDir,
  publicDir: false,
  logLevel: "warn",
  resolve: {
    // CommentLayer imports this name too. Keep both importers on the
    // exact published dependency resolved from elements, including in SSR.
    alias: [{ find: /^@sentropic\/design-system-review-core$/, replacement: fileURLToPath(reviewCoreEntry) }],
    dedupe: [reviewCore, "svelte", "@sentropic/diagram-canvas"],
  },
  ssr: { noExternal: [reviewCore] },
};

function buildDossier(input, outDir, entryFileNames) {
  return build({
    ...dossierConfig,
    plugins: [
      {
        name: "focus-kit-layout",
        enforce: "pre",
        transform(source, id) {
          if (!id.endsWith("/DiagramSceneFigure.svelte")) return;
          // Keep the kit on the synchronous layout path without a separate worker asset.
          return source
            .replace('typeof Worker !== "undefined"', "false")
            .replace(
              'new Worker(new URL("./diagramLayout.worker.js", import.meta.url), { type: "module" })',
              "undefined",
            );
        },
      },
      {
        name: "focus-kit-theme",
        enforce: "pre",
        transform(css, id) {
          if (id !== themeFile) return;
          // Move the theme declaration into the selector before Lightning CSS parses it.
          return css.replace(/(@media \(prefers-color-scheme: dark\) \{)\s*color-scheme: dark;\s*(:root:not\([^)]*\) \{)/,
            "$1\n  $2\n    color-scheme: dark;").replace(/:root(?=\[data-color-mode=|:not\()/g, '[data-st-theme="sent-tech"]');
        },
      },
      svelte({ compilerOptions: { css: "external", customElement: false } }),
    ],
    build: {
      outDir,
      emptyOutDir: true,
      target: "es2022",
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: {
        input: join(domDir, input),
        preserveEntrySignatures: "strict",
        treeshake: true,
        output: { format: "es", codeSplitting: false, entryFileNames, assetFileNames: "renderer/dossier[extname]" },
      },
    },
  });
}

const { output } = await buildDossier("dossier-entry.ts", kitDir, "renderer/dossier.js");
const entry = output.find((file) => file.type === "chunk" && file.isEntry);
const css = output.find((file) => file.type === "asset" && file.fileName === "renderer/dossier.css");
if (output.length !== 2 || entry?.fileName !== "renderer/dossier.js" || css === undefined ||
    entry.imports.length > 0 || entry.dynamicImports.length > 0) {
  throw new Error("The dossier kit must emit one self-contained module and one external stylesheet");
}
const reviewClosure = /[\\/](?:CommentLayer|ThreadPanel|CommentComposer|CommentPin|Button|Badge|CommentAuthorship|CommentThread|OrphanList|Header|AvatarGroup|IconButton|Icon|Drawer|EmptyState)\.svelte$/;
// `ICONS` maps every DS name to a generated glyph component, so Button's `icon`
// prop pulls Icon and, through the barrel, the whole DS glyph set. Those glyphs
// used to be `@lucide/svelte` components (allowed here by package path) and are
// our own `dist/lucide/*.svelte` files since the Svelte dist stopped shipping
// foreign TypeScript sources. The set is exhaustive by construction, so it
// cannot be narrowed to the glyphs a dossier happens to render.
const glyphClosure = /[\\/]components-svelte[\\/]dist[\\/]lucide[\\/][^\\/]+\.svelte$/;
const inReviewClosure = (id) =>
  reviewClosure.test(id) || glyphClosure.test(id) || id.includes("dossier-review.svelte");
const diagramClosure = /[\\/](?:DiagramSceneFigure|DiagramCard|DiagramCardHeader|DiagramZone|DiagramZoneHeader|Select)\.svelte$/;

function verifyEmittedGraph(chunk, emittedPath, label) {
  const renderedModules = Object.entries(chunk.modules).filter(([, module]) => module.renderedLength > 0);
  if (renderedModules.some(([id]) => /[\\/]dom[\\/]browser-entry\.ts$|[\\/]dom[\\/].+-element\.svelte$/.test(id))) {
    throw new Error(`${label} includes a Shadow DOM element`);
  }
  const svelteComponents = renderedModules.filter(([id]) => id.endsWith(".svelte"));
  if (!svelteComponents.some(([id]) => id.includes("dossier-review.svelte"))) {
    throw new Error(`${label} is missing the review layer (dossier-review.svelte)`);
  }
  if (!svelteComponents.some(([id]) => /[\\/]DiagramSceneFigure\.svelte$/.test(id))) {
    throw new Error(`${label} is missing DiagramSceneFigure`);
  }
  const outsideDossier = svelteComponents.filter(([id]) => !inReviewClosure(id) && !diagramClosure.test(id));
  if (outsideDossier.length > 0) {
    throw new Error(`${label} includes unrelated Svelte components: ${outsideDossier.map(([id]) => id).join(", ")}`);
  }
  // Every rendered review-core module must come from the pinned entry directory.
  const normalizedIds = renderedModules.map(([id]) => normalizePath(id));
  if (!normalizedIds.some((id) => id.startsWith(`${reviewCoreDir}/`) && id.includes("anchor-dom"))) {
    throw new Error(`${label} is missing pinned ${reviewCore}@${installedReviewCore.version} anchor-dom modules`);
  }
  const strayReviewCore = normalizedIds.filter(
    (id) => (id.includes("design-system-review-core") || id.includes("/review-core/")) && !id.startsWith(`${reviewCoreDir}/`),
  );
  if (strayReviewCore.length > 0) {
    throw new Error(`${label} includes a review-core copy outside ${reviewCoreDir}: ${strayReviewCore.join(", ")}`);
  }
  // Behavioural marker complementing the module check: 0.1.1 emits three
  // "not-found" orphan returns (0.1.0 emits two and falls through to the
  // selector slot on a missing aid).
  const emittedJs = readFileSync(emittedPath, "utf8");
  if ((emittedJs.match(/not-found/g) ?? []).length < 3) {
    throw new Error(`${label} is missing the 0.1.1 explicit-aid orphan path`);
  }
  return { renderedModules, svelteComponents };
}

const { renderedModules, svelteComponents } = verifyEmittedGraph(
  entry,
  join(kitDir, "renderer", "dossier.js"),
  "The dossier kit",
);

// The package import exposes mounting without running the static page bootstrap.
const { output: mountOutput } = await buildDossier("dossier-mount.ts", join(packageDir, "dist", "dossier"), "dossier-mount.js");
const mountEntry = mountOutput.find((file) => file.type === "chunk" && file.isEntry);
if (mountEntry === undefined || mountEntry.imports.length > 0 || mountEntry.dynamicImports.length > 0) {
  throw new Error("The dossier-mount export must emit one self-contained entry chunk");
}
verifyEmittedGraph(
  mountEntry,
  join(packageDir, "dist", "dossier", "dossier-mount.js"),
  "The dossier-mount export",
);

const entrypoint = "index.html";
copyFileSync(join(domDir, "dossier-shell.html"), join(kitDir, entrypoint));
const mimeTypes = {
  [entrypoint]: "text/html",
  [css.fileName]: "text/css",
  [entry.fileName]: "text/javascript",
};
const files = Object.keys(mimeTypes).sort().map((path) => {
  const bytes = readFileSync(join(kitDir, path));
  return {
    mimeType: mimeTypes[path],
    path,
    sha256: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    size: bytes.length,
  };
});
const { name, version } = packageManifest;
// The manifest keys are in RFC 8785 order at both levels. The manifest lives
// beside the kit payload and lists the bytes shipped to the artifact host.
const manifest = {
  capabilities: ["decision-v1", "decision-v2", "deep-links", "embedded-evidence", "focus-views/1", "report-v2"],
  entrypoint,
  files,
  name,
  version,
};
const manifestBytes = JSON.stringify(manifest);
writeFileSync(join(packageDir, "dist", "focus-kit-manifest.json"), manifestBytes);
const kitBytes = files.reduce((sum, file) => sum + file.size, 0);
const gzipBytes = files.reduce((sum, { path }) => sum + gzipSync(readFileSync(join(kitDir, path)), { level: 9 }).length, 0);
// 1,344 KiB raw / 352 KiB gzip: Elements 0.20.0 reached 1,299,634 raw /
// 339,945 gzip after state@1 and sequence@1 landed; Button's leading `icon`
// prop pulls Icon.svelte + icons.ts into the review closure (~36 KiB raw /
// ~7 KiB gzip, measured 1,336,105 raw and 347,032 gzip).
// ArchiMate 3.2 notation painter (PR #444): gzip budget 352 -> 353 KiB (measured 360,977 gzip, raw 1,375,325 unchanged under budget).
// PR #444 r5: budgets 1,344/353 -> 1,346/354 KiB after trimming the painter first
// (shared measurer/reporter helpers; measured 1,378,096 -> 1,377,734 raw locally).
// CI at 2957fb40d measured 1,376,743 raw / 361,516 gzip before the r5 head/text fixes.
// PR #444 after merging main: budgets 1,346/354 -> 1,357/358 KiB. CI measured
// 1,387,783 raw / 364,730 gzip, locally 1,387,818 raw / 363,643 gzip; these are
// the smallest whole-KiB steps leaving at least 1 KiB of headroom on the larger
// reading (1,750 and 1,862 bytes spare).
// PR #443 (Focus interim readable diagrams) merged with PR #444: main's
// 1,357/358 KiB is the base and this branch adds its own delta on top of it.
// The two features share one renderer bundle, so the delta is read off the
// merged build rather than added from the branch's pre-#444 steps: the merge
// measures 1,407,834 raw / 370,584 gzip locally, and each cap takes the
// smallest whole-KiB step that leaves at least 1 KiB of headroom, 1,376 KiB
// raw (1,190 bytes spare) and 364 KiB gzip (2,152 bytes spare). Gzip takes one
// extra KiB because CI's zlib has measured ~1.1-1.2 KiB above local on the two
// previous readings (364,730 against 363,643 for PR #444, 362,047 against
// 360,866 for this branch), which still leaves ~1 KiB spare on the CI reading.
// ERD L4/L5 deterministic routing (PR #445) brings its own painter into the
// kit (erdPlan/erdRoute in diagram-canvas, pulled in through DiagramSceneFigure):
// +36,878 raw / +12,374 gzip over the #444 base, i.e. main's 1,376/364 KiB
// plus the ERD delta. The merged build (#443 + #444 + #445) measures
// 1,445,785 raw / 383,399 gzip locally, and each cap takes the smallest
// whole-KiB step that leaves at least 1 KiB of headroom: 1,413 KiB raw
// (1,127 bytes spare) and 377 KiB gzip. Gzip keeps one KiB above its local
// step (376 KiB, 1,625 bytes spare) because CI's zlib has measured 1,087 bytes
// above local on the same build, and 376 KiB would leave only 538 bytes spare
// there; 377 KiB leaves 1,562 on that CI reading.
// PR #445 r4 (phone per-strip cards, slot-aware alternative states, manual
// zoom): the phone stack now repeats the owner's card once per strip, so
// erdPlan carries the strip comment and the panel loop, and erdRoute grows the
// extracted bucket identity. The kit measures 1,453,076 raw / 385,769 gzip
// locally, i.e. +7,291 raw / +2,370 gzip over the r3 reading of the same
// merged build. Each cap takes the smallest whole-KiB step that leaves at least
// 1 KiB of headroom: 1,421 KiB raw (2,028 bytes spare). Gzip keeps one KiB
// above its local step (378 KiB, 1,303 bytes spare) because CI's zlib has
// measured 1,087 bytes above local on this build, and 379 KiB leaves 1,240
// bytes spare on that CI reading.
// PR #446 (corridors and phone fan hub) merged with PR #443: on its own branch it
// measured 1,393,120 raw / 365,313 gzip locally (CI 1,393,085 / 366,437), but the
// two features share one renderer bundle, so its delta is read off the merged
// build rather than added to its pre-merge steps. The merge measures 1,418,552 raw
// / 373,953 gzip locally, and each cap takes the smallest whole-KiB step that
// leaves at least 1 KiB of headroom on the larger reading: 1,387 KiB raw (1,736
// bytes spare over local, the higher of the two) and 368 KiB gzip (1,698 bytes
// spare over local + 1,181, the largest CI-above-local zlib delta recorded above).
// PR #446 r3 (head clipping, shared-head groups, atomic redock): CI at 5416160bc
// measured 1,421,708 raw / 376,292 gzip, locally 1,421,743 raw / 374,952 gzip,
// both past the 1,387/368 KiB caps. Each cap takes the smallest whole-KiB step
// that leaves at least 1 KiB of headroom on the larger of the two readings:
// 1,390 KiB raw (1,617 bytes spare over local, 1,652 over CI) and 369 KiB gzip
// (1,564 over CI, 2,904 over local).
// PR #446 r4 (serialised head silhouettes, geometric fan trunks, member-frame
// corridors, painter-owned tab geometry): locally 1,423,371 raw / 375,472 gzip,
// i.e. 11 bytes past the raw cap and 2,384 bytes inside the gzip one. Only raw
// moves, and one KiB is not enough: 1,391 KiB would leave 1,013 bytes, short of
// the 1 KiB of headroom this file keeps, so raw takes 1,392 KiB (2,037 bytes
// spare over local, the higher of the two readings last round), gzip stays 369.
// PR #445 r4 (ERD) merged with main's #446 (corridors and phone fan hub): both
// features ship in the same renderer bundle, through the same
// DiagramSceneFigure, so neither branch's own figures add up. The merged build
// (#443 + #444 + #445 + #446) measures 1,470,231 raw / 391,067 gzip locally
// (326 rendered modules, 116 Svelte components). Each cap then takes the
// smallest whole-KiB step that leaves at least 1 KiB of headroom:
// 1,437 KiB raw (1,471,488, 1,257 bytes spare). Gzip takes two KiB above its
// local step of 383 KiB (392,192, 1,125 spare) because CI's zlib has measured
// up to 1,181 bytes above local on this bundle: 383 KiB leaves only 38 bytes
// over the 1,087-byte delta and is 56 bytes short on the 1,181-byte one, 384
// KiB still leaves 968 there, so 385 KiB (394,240) keeps 1,992 bytes spare on
// the worst CI reading.
//
// --- hf-narrow (PR #441) — the branch's own lot readings ---------------------
// Recorded as measured on `fix/narrow-figure-hotfix`, on the main it was
// branched from; the merge reading below supersedes them as the live budget.
// PR #441 (phone DiagramSceneFigure) merged with #443: 1,376/364 KiB is the
// base and the phone restack's own delta rides on the same renderer bundle, so
// it is read off the merged build as well. That build measures 1,411,661 raw /
// 371,724 gzip locally, +3,827 raw / +1,140 gzip over #443's reading, with the
// review-core 0.2.1 that elements pins resolved from its nested install, as in
// the lock. 1,380 KiB raw is the smallest whole-KiB step leaving at least 1 KiB
// spare (1,459 bytes). Gzip takes 366 KiB rather than the 365 KiB its own 1 KiB
// would allow (2,036 bytes spare), so that the documented CI zlib offset -
// 1,907 bytes on the #441 reading - still leaves about 1 KiB spare.
// PR #441 lots L3 and L4 merged: L3 prices the narrow profiles, typography and
// flow badges on the same renderer bundle; L4 adds the `process@1` phone
// serpent (`diagram-canvas/src/layout/processPhone.ts` plus the chain and
// measure hooks in `layout/process.ts`). Each lot was measured on its own
// branch (L3 1,426,665 raw / 376,552 gzip, L4 1,417,003 raw / 373,397 gzip);
// the merged build is re-measured rather than added up, and it reads 1,430,357
// raw / 377,651 gzip locally. Each cap keeps the larger of the two branch steps
// - 1,395 KiB raw and 370 KiB gzip - as a base, then takes the smallest whole-
// KiB step above the merged reading: 1,398 KiB raw (1,195 bytes spare) and
// 372 KiB gzip (3,277 bytes spare), the latter two steps above its own 1 KiB so
// that the documented CI zlib offset - ~1.9 KiB on the #441 reading - still
// leaves about 1.3 KiB spare.
// PR #441 lot L6a (safety floor — ArchiMate drawn width, plan refusal, narrow
// 10 px edge-label/badge repricing and phone swimlane TB): measured locally at
// 1,432,752 raw / 378,536 gzip (+2,395 raw / +885 gzip over L3+L4). Raw takes
// the smallest whole-KiB step leaving at least 1 KiB spare: 1,401 KiB
// (1,872 bytes spare). Gzip moves 372 -> 373 KiB (3,416 bytes spare locally) so
// that the documented CI zlib offset (~1.9 KiB) still leaves ~1.5 KiB spare.
// PR #441 lot L6c (text quality on the narrow path — whole-word wrapping in
// diagram-canvas/src/presentation/narrowText.ts, the pair plan paying a text
// deficit and giving up a gutter track): 1,440,153 raw / 380,926 gzip
// (+7,401 raw / +2,390 gzip over L6a). Raw: 1,408 KiB (1,639 bytes spare).
// Gzip: 375 KiB rather than 374 (1,026 bytes spare) so the documented CI zlib
// offset still leaves about 1.1 KiB spare.
//
// --- merged: hf-narrow L1–L6 x main (#444/#445/#446 + archimate corridors) ----
// The two lineages ship in the same kit, through the same DiagramSceneFigure,
// so the merged build is re-measured rather than added up: it reads 1,495,213
// raw / 401,548 gzip locally. Each cap takes the smallest whole-KiB step that
// leaves at least 1 KiB of headroom: 1,462 KiB raw (1,497,088, 1,875 bytes
// spare). Gzip takes 395 KiB (404,480) rather than the 394 KiB its own 1 KiB
// would allow (1,908 bytes spare over local), because the documented CI zlib
// offset - 1,907 bytes on the #441 reading - would leave 1 byte on 394 KiB;
// 395 KiB leaves 1,025 bytes spare on that reading.
// --- L6g: phone router gutters/cutouts + portrait legends + settling fix -----
// Local measured 1,500,738 raw / 403,381 gzip (CI ~1,500,507 raw / ~404,715 gzip).
// Raw: 1,467 KiB (1,502,208; 1,470 bytes spare). Gzip: 396 KiB (405,504;
// ~789 bytes spare on the CI zlib reading, 2,123 bytes spare locally).
const rawBudget = 1467 * 1024;
const gzipBudget = 396 * 1024;
if (kitBytes > rawBudget || gzipBytes > gzipBudget) {
  throw new Error(`Focus kit exceeds its budget: ${kitBytes}/${rawBudget} raw and ${gzipBytes}/${gzipBudget} gzip bytes`);
}
console.log(`Focus kit K: ${kitBytes}/${rawBudget} raw and ${gzipBytes}/${gzipBudget} gzip bytes`);
console.log(`Focus kit digest: sha256:${createHash("sha256").update(manifestBytes).digest("hex")}`);
console.log(`Focus kit graph: ${renderedModules.length} rendered modules, ${svelteComponents.length} Svelte components`);
