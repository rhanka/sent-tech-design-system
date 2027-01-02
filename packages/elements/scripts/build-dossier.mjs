import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import postcss from "postcss";
import { focusTheme } from "./focus-theme.mjs";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build, normalizePath } from "vite";
import { createProfilePainterBridge, profilePainterExportProblems } from "@sentropic/diagram-canvas/profile-painters";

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

const diagramCanvasEntry = realpathSync(fileURLToPath(import.meta.resolve("@sentropic/diagram-canvas")));
const diagramCanvasDistDir = normalizePath(dirname(diagramCanvasEntry));
const authoredSupportFile = normalizePath(join(diagramCanvasDistDir, "layout", "authoredSupport.js"));
const defaultProfilePaintersFile = normalizePath(join(diagramCanvasDistDir, "presentation", "defaultProfilePainters.js"));
const diagramTypeKeyFile = normalizePath(join(diagramCanvasDistDir, "views", "type-key.js"));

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

const ICONS_STUB = "export const ICONS = {};\nexport const ICON_NAMES = [];\n";
const iconsBarrelPattern = /(?:components-svelte|design-system-svelte)\/dist\/icons\.(?:js|ts)$/;

// Opening tags of a Svelte component, brace-aware so a `>` inside an
// attribute expression (e.g. `onclick={() => go()}`) does not end the tag.
function openingTags(source, tagName) {
  const tags = [];
  for (const match of source.matchAll(new RegExp(`<${tagName}\\b`, "g"))) {
    let depth = 0;
    let quote = null;
    for (let i = match.index + match[0].length; i < source.length; i++) {
      const char = source[i];
      if (quote !== null) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'" || char === "`") {
        quote = char;
      } else if (char === "{") {
        depth++;
      } else if (char === "}") {
        depth--;
      } else if (char === ">" && depth === 0) {
        tags.push(source.slice(match.index, i + 1));
        break;
      }
    }
  }
  return tags;
}

// The empty ICONS stub is sound only while nothing in the base kit renders a
// glyph by DS name: <Icon name=...> resolves through ICONS, and Button's
// `icon` prop is sugar for exactly that. Return why a file breaks that, or
// undefined. Scoped to <Icon>/<Button> tags so unrelated `icon` props (e.g.
// DiagramCard forwarding its own to the header's direct glyph) and spreads
// onto other components stay allowed; a spread onto <Icon>/<Button> fails
// because it could carry the name. Button.svelte is exempt for <Icon>: it
// is the one place the kit legitimately renders its own `icon` prop.
function namedIconUse(source, id) {
  const baseName = id.split(/[\\/]/).pop();
  const spreadsProps = /\{\s*\.\.\./;
  if (baseName !== "Button.svelte" && baseName !== "Icon.svelte") {
    for (const tag of openingTags(source, "Icon")) {
      if (/(?:^|[\s{])name(?:\s*=|[\s/>}]|$)/.test(tag) || spreadsProps.test(tag)) {
        return "renders <Icon> by name";
      }
    }
  }
  for (const tag of openingTags(source, "Button")) {
    if (/(?:^|[\s{])icon(?:\s*=|[\s/>}]|$)/.test(tag) || spreadsProps.test(tag)) {
      return "passes `icon` to <Button>";
    }
  }
  return undefined;
}

// The standalone reader comments on its own page: dossier-review.svelte gives
// CommentLayer neither `frame` nor `anchorSource`. The path of a framed page and
// its floating surfaces never run there, so the base kit settles their conditions
// before the compiler and leaves that code out. The mount build and library
// consumers keep the whole layer.
const framedPageConditions = {
  isFrameMode: "const isFrameMode = $derived(anchorSource != null);",
  showFrame: "const showFrame = $derived(anchorSource != null || frame !== undefined);",
  threadsFloat: 'const threadsFloat = $derived(isFrameMode && threadSurface === "popover");',
};

function withoutFramedPage(source) {
  for (const [name, declaration] of Object.entries(framedPageConditions)) {
    if (source.split(declaration).length !== 2) {
      throw new Error(`The focus kit cannot leave the framed page out: CommentLayer.svelte no longer declares \`${declaration}\``);
    }
    source = source.replace(declaration, "");
  }
  return source.replace(new RegExp(`\\b(?:${Object.keys(framedPageConditions).join("|")})\\b`, "g"), "false");
}

// The standalone dossier mounts a reader. Its only DiagramSceneFigure caller
// forwards a prepared diagram layout and never supplies an editing capability.
function withoutFigureEditor(source) {
  const start = source.indexOf("/* ── editing capability");
  const end = source.indexOf("/* ── fold state and layout", start);
  const conditions = ["editingOffered", 'editorPhase !== "idle"', "editorError !== undefined"];
  const template = source.slice(source.indexOf("</script>"));
  if (start < 0 || end < 0 || conditions.some(condition => template.split(`{#if ${condition}}`).length !== 2)) {
    throw new Error("The Focus kit cannot separate the diagram editor from the reader");
  }
  const reader = source.slice(0, start) + source.slice(end);
  return conditions.reduce((code, condition) => code.replace(`{#if ${condition}}`, "{#if false}"), reader);
}

async function buildDossier(input, outDir, entryFileNames, { lazyPainters = false } = {}) {
  let iconsStubbed = false;
  const buildResult = await build({
    ...dossierConfig,
    define: lazyPainters ? {
      __ST_FOCUS_AUTO_LAYOUT_ONLY__: "true",
      __ST_FOCUS_SYNC_LAYOUT_ONLY__: "true",
      __ST_FOCUS_DOSSIER__: "true",
    } : {},
    plugins: [
      ...(lazyPainters
        ? [
            {
              name: "focus-kit-lazy-painters",
              enforce: "pre",
              load(id) {
                if (normalizePath(id) === defaultProfilePaintersFile) {
                  return "export function getDefaultProfilePainter() { return undefined; }\n";
                }
                const normalizedId = normalizePath(id.split("?")[0]);
                // Focus kit only: no component this kit bundles renders <Icon>
                // by name or passes Button's `icon` prop (search proof: across
                // the bundled review + diagram components and dossier-review,
                // the only <Icon> tag is Button's own, behind that prop, and
                // zero callers set it; diagram glyphs come from direct lucide
                // imports or the diagram-icons registry). The post-build
                // namedIconUse check fails this build if that stops being true.
                // Emptying the ICONS barrel here keeps the full glyph set out
                // of the base kit; the mount build and library consumers keep
                // the real Icon.
                if (iconsBarrelPattern.test(normalizedId)) {
                  iconsStubbed = true;
                  return ICONS_STUB;
                }
              },
              generateBundle(_, output) {
                for (const chunk of Object.values(output)) {
                  if (chunk.type === "chunk" && Object.keys(chunk.modules).some(id => normalizePath(id) === diagramTypeKeyFile)) {
                    throw new Error("The Focus kit base includes the DiagramView type key");
                  }
                }
              },
            },
          ]
        : []),
      {
        name: "focus-kit-layout",
        enforce: "pre",
        load(id) {
          // The standalone reader only accepts automatic layout. Keep the
          // regular dossier mount and other canvas consumers fully featured.
          if (lazyPainters && normalizePath(id) === authoredSupportFile) {
            return 'export { supportsAuthoredGeometry } from "../presentation/diagramCardModel.js"; export const authoredLayout = undefined;\n';
          }
        },
        transform(source, id) {
          if (lazyPainters && id.endsWith("/CommentLayer.svelte")) return withoutFramedPage(source);
          if (!id.endsWith("/DiagramSceneFigure.svelte")) return;
          if (lazyPainters) {
            // The prepared dossier layout always supplies a LineMeasurer.
            // Keep the default browser font probe in the mount and library builds.
            const browserProbe = "const useBrowserMeasure = measureLines === undefined && measure === defaultCardMeasure;";
            if (source.split(browserProbe).length !== 2) throw new Error("Could not specialize the Focus kit font measurement");
            source = withoutFigureEditor(source).replace(browserProbe, "const useBrowserMeasure = false;");
          }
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
          return focusTheme(css);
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
  if (lazyPainters) {
    if (!iconsStubbed) {
      throw new Error(
        "The focus kit never stubbed the ICONS barrel (no dist/icons.js was loaded), so the full glyph set would ship in the base kit",
      );
    }
    // Check the rendered modules. A bundled component that renders <Icon>
    // by name (or spreads onto <Icon>/<Button>) would show no glyph under
    // the stub.
    for (const file of buildResult.output) {
      if (file.type !== "chunk") continue;
      for (const [id, mod] of Object.entries(file.modules)) {
        const cleanId = normalizePath(id.split("?")[0]);
        if (!cleanId.endsWith(".svelte") || mod.renderedLength === 0) continue;
        const violation = namedIconUse(readFileSync(cleanId, "utf8"), cleanId);
        if (violation !== undefined) {
          throw new Error(
            `The focus kit stubs the ICONS barrel empty, but ${cleanId} ${violation}, which would render no icon; remove the name/icon use or drop the stub`,
          );
        }
      }
    }
    // Length cannot prove the stub shipped: Rolldown's renderedLength
    // counts the `// <path>` header it prepends to each module's rendered
    // code, so even the stub renders longer than its source. The real
    // barrel renders its glyph object (`settings: Settings, ...`); the
    // stub renders no such entry. Match that content instead.
    const leakedBarrel = buildResult.output
      .filter((file) => file.type === "chunk")
      .flatMap((file) => Object.entries(file.modules))
      .filter(([id, module]) => {
        if (!iconsBarrelPattern.test(normalizePath(id.split("?")[0]))) return false;
        const rendered = (module.code ?? "").replace(/^\/\/.*\n/, "");
        return /:\s*[A-Za-z_$]/.test(rendered);
      });
    if (leakedBarrel.length > 0) {
      throw new Error(
        `The focus kit still bundles the real ICONS glyph map: ${leakedBarrel.map(([id]) => id).join(", ")}`,
      );
    }
  }
  return buildResult;
}

const { output } = await buildDossier("dossier-entry.ts", kitDir, "renderer/dossier.js", { lazyPainters: true });
const entry = output.find((file) => file.type === "chunk" && file.isEntry);
const css = output.find((file) => file.type === "asset" && file.fileName === "renderer/dossier.css");
if (output.length !== 2 || entry?.fileName !== "renderer/dossier.js" || css === undefined ||
    entry.imports.length > 0 || entry.dynamicImports.length > 0) {
  throw new Error("The dossier kit must emit one self-contained base module and one external stylesheet");
}

const reviewClosure = /[\\/](?:CommentLayer|ThreadPanel|CommentAction|CommentComposer|CommentPin|Button|Badge|CommentAuthorship|CommentThread|OrphanList|AvatarGroup|IconButton|Icon|Tooltip|Drawer|EmptyState)\.svelte$/;
// Direct `dist/lucide/*.svelte` imports by bundled components (the glyphs they
// actually render) are allowed here. The by-name `ICONS` barrel is stubbed empty
// for the base kit only (see the lazy-painters plugin above): no bundled
// component renders <Icon> by name or passes Button's `icon` prop, so the full
// glyph set was dead weight in this kit while staying intact everywhere else.
const glyphClosure = /[\\/]components-svelte[\\/]dist[\\/]lucide[\\/][^\\/]+\.svelte$/;
const inReviewClosure = (id) =>
  reviewClosure.test(id) || glyphClosure.test(id) || id.includes("dossier-review.svelte");
const diagramClosure = /[\\/](?:DiagramSceneFigure|DiagramCard|DiagramCardHeader|DiagramDrawing|DiagramFoldToggle|DiagramLinkLayer|DiagramZone|DiagramZoneHeader|Select)\.svelte$/;

const lazyPainterModulePattern =
  /[\\/]diagram-canvas[\\/]dist[\\/](?:(?:presentation[\\/](?:archimate-sparx|archimate-symbols|archimate-fragment|archimate|erd|process|sequence|lifecycle))|(?:layout[\\/](?:archimateLayers|erd|erdPlan|erdRoute|process|processWrap|sequence|lifecycle)))\.js$/;

function verifyEmittedGraph(chunk, emittedPath, label, { forbidLazyPainters = false } = {}) {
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
  if (forbidLazyPainters) {
    const editingModules = renderedModules.filter(([id]) =>
      /\/diagram-canvas\/dist\/(?:editor\/|views\/io\/bpmn-(?:project|write)\.js$)/.test(normalizePath(id)));
    if (editingModules.length > 0) {
      throw new Error(`${label} includes diagram editing: ${editingModules.map(([id]) => id).join(", ")}`);
    }
    if (renderedModules.some(([id]) => normalizePath(id).endsWith("/diagram-core/dist/profiles/bpmn3.js"))) {
      throw new Error(`${label} includes the editable BPMN profile`);
    }
    // One rendering everywhere: the kit must ship the portrait layout
    // from layout/, never the standalone views/ layout engine.
    if (renderedModules.some(([id]) => /\/diagram-canvas\/dist\/views\/layouts\/dossierPortrait\.js$/.test(normalizePath(id)))) {
      throw new Error("The Focus kit includes the standalone views dossier portrait layout");
    }
    if (!renderedModules.some(([id]) => /\/diagram-canvas\/dist\/layout\/dossierPortrait\.js$/.test(normalizePath(id)))) {
      throw new Error("The Focus kit is missing the decision dossier portrait layout");
    }
    // This read-only kit never applies a presentation. Keep the catalogue's
    // pinned adapter source out of the base while retaining it for editing.
    if (renderedModules.some(([id]) => normalizePath(id).endsWith("/presentation-pinned-adapter.js"))) {
      throw new Error("The dossier kit includes the unused presentation adapter source");
    }
    if (renderedModules.some(([id]) => normalizePath(id).endsWith("/diagramFontMeasure.js"))) {
      throw new Error("The dossier kit includes the default browser font probe");
    }
    const authoredModules = renderedModules.filter(([id]) =>
      /\/diagram-canvas\/dist\/(?:r7Scene|layout\/authored)\.js$/.test(normalizePath(id)));
    if (authoredModules.length > 0) {
      throw new Error(`${label} includes authored geometry: ${authoredModules.map(([id]) => id).join(", ")}`);
    }
    const leakedPainters = renderedModules.filter(([id]) => lazyPainterModulePattern.test(id));
    if (leakedPainters.length > 0) {
      throw new Error(
        `${label} must not statically bundle lazy profile painters: ${leakedPainters.map(([id]) => id).join(", ")}`,
      );
    }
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
  if (forbidLazyPainters && /\b(?:authoredGeometry|fixedSize)\b/.test(emittedJs)) {
    throw new Error(`${label} includes authored layout options`);
  }
  if (forbidLazyPainters && emittedJs.includes("st-diagramSceneFigure-editorSlot")) {
    throw new Error("The Focus kit includes the diagram editor mount point");
  }
  if ((emittedJs.match(/not-found/g) ?? []).length < 3) {
    throw new Error(`${label} is missing the 0.1.1 explicit-aid orphan path`);
  }
  return { renderedModules, svelteComponents };
}

const { renderedModules, svelteComponents } = verifyEmittedGraph(
  entry,
  join(kitDir, "renderer", "dossier.js"),
  "The dossier kit",
  { forbidLazyPainters: true },
);

// Build the 5 zero-static-import profile painter chunks. Each chunk receives
// shared base-chunk primitives through the bridge parameter `__b` so the exact
// same file works both over HTTP (`import("./painters/<key>.js")`) and embedded
// offline as an inline `<script type="module">` in `assembleStandaloneDossier`.
const bridgeSchema = createProfilePainterBridge();
const bridgeModules = new Map([
  ["@sentropic/diagram-core", "core"],
  [normalizePath(join(diagramCanvasDistDir, "layout", "archimateText.js")), "archimateText"],
  [normalizePath(join(diagramCanvasDistDir, "layout", "archimateGeometry.js")), "archimateGeometry"],
  [normalizePath(join(diagramCanvasDistDir, "presentation", "diagramCardModel.js")), "diagramCardModel"],
  [normalizePath(join(diagramCanvasDistDir, "presentation", "linkBridges.js")), "linkBridges"],
  [normalizePath(join(diagramCanvasDistDir, "presentation", "foldToggle.js")), "foldToggle"],
  [normalizePath(join(diagramCanvasDistDir, "geometry.js")), "geometry"],
  [normalizePath(join(diagramCanvasDistDir, "layout", "labels.js")), "labels"],
  [normalizePath(join(diagramCanvasDistDir, "layout", "measure.js")), "measure"],
  [normalizePath(join(diagramCanvasDistDir, "layout", "types.js")), "types"],
  [normalizePath(join(diagramCanvasDistDir, "scene.js")), "scene"],
  [normalizePath(join(diagramCanvasDistDir, "presentation", "xmlEscape.js")), "xmlEscape"],
]);

const painterSpecs = [
  {
    key: "archimate",
    entryCode: `
      import { archimateLayerStack } from ${JSON.stringify(join(diagramCanvasDistDir, "layout", "archimateLayers.js"))};
      import { archimateRelationOf, archimateZoneTab } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "archimate-sparx.js"))};
      import { archimateEdgeDiagnostics, archimateEdgeFragments, archimateHeadLayer, archimateNodeFragment, archimateNodeOverflow, archimateNodeTab } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "archimate-fragment.js"))};
      import { getArchimateGlyph, isArchimateGlyphName } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "archimate-symbols.js"))};
      export { archimateLayerStack, archimateZoneTab, archimateRelationOf, archimateNodeFragment, archimateNodeTab, archimateEdgeFragments, archimateHeadLayer, archimateEdgeDiagnostics, archimateNodeOverflow, getArchimateGlyph, isArchimateGlyphName };
    `,
  },
  {
    key: "erd",
    entryCode: `
      import { layoutErd } from ${JSON.stringify(join(diagramCanvasDistDir, "layout", "erd.js"))};
      import { ERD_GEOMETRY, erdText, measureErdCard, placeErdRoleLabels, renderErdCardSvg, renderErdMarkerSvg, renderErdTable, wrapErdText } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "erd.js"))};
      export { layoutErd, ERD_GEOMETRY, erdText, measureErdCard, placeErdRoleLabels, renderErdCardSvg, renderErdMarkerSvg, renderErdTable, wrapErdText };
    `,
  },
  {
    key: "process",
    entryCode: `
      import { computeProcessStepNumbers, layoutProcess } from ${JSON.stringify(join(diagramCanvasDistDir, "layout", "process.js"))};
      import { assignProcessCategorySwatches, declaredProcessCategorySwatch, measureProcessBox, PROCESS_BOX_GEOMETRY, processCategorySlotSwatch, renderDataFlowTable, renderProcessBoxSvg, renderProcessCardSvg, renderProcessTable } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "process.js"))};
      export { layoutProcess, computeProcessStepNumbers, PROCESS_BOX_GEOMETRY, measureProcessBox, renderProcessBoxSvg, renderProcessCardSvg, renderProcessTable, renderDataFlowTable, assignProcessCategorySwatches, declaredProcessCategorySwatch, processCategorySlotSwatch };
    `,
  },
  {
    key: "sequence",
    entryCode: `
      import { layoutSequence, sequenceGeometry } from ${JSON.stringify(join(diagramCanvasDistDir, "layout", "sequence.js"))};
      import { renderSequenceSvg, renderSequenceTable, sequenceSceneStyle } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "sequence.js"))};
      export { layoutSequence, sequenceGeometry, renderSequenceSvg, renderSequenceTable, sequenceSceneStyle };
    `,
  },
  {
    key: "state",
    entryCode: `
      import { layoutLifecycle } from ${JSON.stringify(join(diagramCanvasDistDir, "layout", "lifecycle.js"))};
      import { measureState, renderStateBoxSvg, renderStateTable, stateTransitionLabel } from ${JSON.stringify(join(diagramCanvasDistDir, "presentation", "lifecycle.js"))};
      export { layoutLifecycle, measureState, renderStateBoxSvg, renderStateTable, stateTransitionLabel };
    `,
  },
];

const paintersDir = join(kitDir, "renderer", "painters");
mkdirSync(paintersDir, { recursive: true });
const painterResults = [];

for (const { key, entryCode } of painterSpecs) {
  const virtualEntryId = `\0focus-painter-entry:${key}`;
  const { output: painterOutput } = await build({
    configFile: false,
    envDir: false,
    root: packageDir,
    publicDir: false,
    logLevel: "warn",
    // These chunks only paint Focus scenes. DiagramView uses the full painters.
    define: { __ST_FOCUS_DOSSIER__: "true" },
    plugins: [
      {
        name: `focus-painter-bridge-${key}`,
        enforce: "pre",
        async resolveId(source, importer) {
          if (source === virtualEntryId) return virtualEntryId;
          if (bridgeModules.has(source)) return `\0focus-bridge:${bridgeModules.get(source)}`;
          if (importer && source.startsWith(".")) {
            const resolved = await this.resolve(source, importer, { skipSelf: true });
            if (resolved && !resolved.external) {
              const normalized = normalizePath(realpathSync(resolved.id));
              if (bridgeModules.has(normalized)) {
                return `\0focus-bridge:${bridgeModules.get(normalized)}`;
              }
            }
          }
        },
        load(id) {
          if (id === virtualEntryId) return entryCode;
          if (id.startsWith("\0focus-bridge:")) {
            const group = id.slice("\0focus-bridge:".length);
            const names = Object.keys(bridgeSchema[group]);
            // The bridge contains plain data properties. Mark only these reads
            // as pure so each painter ships just the bindings it uses.
            return names.map((name) => `export const ${name} = /* @__PURE__ */ (() => __b.${group}.${name})();`).join("\n") + "\n";
          }
        },
      },
    ],
    build: {
      write: false,
      target: "es2022",
      modulePreload: false,
      rollupOptions: {
        input: virtualEntryId,
        preserveEntrySignatures: "strict",
        treeshake: true,
        output: {
          format: "iife",
          name: "__p",
          codeSplitting: false,
          entryFileNames: `${key}.js`,
        },
      },
    },
  });

  const painterChunk = painterOutput.find((file) => file.type === "chunk" && file.isEntry);
  if (painterOutput.length !== 1 || painterChunk === undefined ||
      painterChunk.imports.length > 0 || painterChunk.dynamicImports.length > 0) {
    throw new Error(`Focus kit painter "${key}" must emit one zero-import module`);
  }
  const bridgedCoreLeaks = Object.entries(painterChunk.modules)
    .filter(([id, m]) => m.renderedLength > 0 && normalizePath(id).includes("/diagram-core/"));
  if (bridgedCoreLeaks.length > 0) {
    throw new Error(`Focus kit painter "${key}" bundled diagram-core instead of using the bridge: ${bridgedCoreLeaks.map(([id]) => id).join(", ")}`);
  }

  const wrapped = `const __f=(__b)=>{${painterChunk.code.trim()};return __p;};(globalThis.__stFocusPainterFactories??=Object.create(null))[${JSON.stringify(key)}]=__f;export default __f;\n`;
  if (/\beval\s*\(|\bnew\s+Function\b/.test(wrapped)) {
    throw new Error(`Focus kit painter "${key}" must be eval-free`);
  }
  const relPath = `renderer/painters/${key}.js`;
  const absPath = join(kitDir, relPath);
  writeFileSync(absPath, wrapped, "utf8");
  const loadedMod = await import(`${pathToFileURL(absPath).href}?v=${Date.now()}`);
  const instantiated = loadedMod.default(bridgeSchema);
  // The runtime refuses a chunk whose instances do not match the contract, so
  // the build must emit exactly that shape; otherwise every dossier degrades.
  const problems = profilePainterExportProblems(key, instantiated);
  if (problems.length > 0) {
    throw new Error(`Focus kit painter "${key}" does not match the lazy painter contract: ${problems.join(", ")}`);
  }
  const raw = Buffer.byteLength(wrapped, "utf8");
  const gzip = gzipSync(Buffer.from(wrapped, "utf8"), { level: 9 }).length;
  painterResults.push({ key, path: relPath, raw, gzip, exportCount: Object.keys(instantiated).length });
}

// The package import exposes mounting without running the static page bootstrap.
const { output: mountOutput } = await buildDossier("dossier-mount.ts", join(packageDir, "dist", "dossier"), "dossier-mount.js");
const mountEntry = mountOutput.find((file) => file.type === "chunk" && file.isEntry);
const mountCss = mountOutput.find((file) => file.type === "asset" && file.fileName === "renderer/dossier.css");
if (mountEntry === undefined || mountEntry.imports.length > 0 || mountEntry.dynamicImports.length > 0) {
  throw new Error("The dossier-mount export must emit one self-contained entry chunk");
}
if (mountCss === undefined) {
  throw new Error("The dossier-mount export must emit its stylesheet (renderer/dossier.css)");
}
// The mount stylesheet must carry the Sent Tech theme tokens: a host page that
// loads only this CSS renders the dossier themed, with no unscaled fallback.
const mountCssBytes = readFileSync(join(packageDir, "dist", "dossier", "renderer", "dossier.css"), "utf8");
if (!mountCssBytes.includes("[data-st-theme=sent-tech]") && !mountCssBytes.includes('[data-st-theme="sent-tech"]')) {
  throw new Error("The dossier-mount stylesheet is missing the Sent Tech theme tokens");
}
verifyEmittedGraph(
  mountEntry,
  join(packageDir, "dist", "dossier", "dossier-mount.js"),
  "The dossier-mount export",
);

const entrypoint = "index.html";
copyFileSync(join(domDir, "dossier-shell.html"), join(kitDir, entrypoint));

// Drop unused component, foundation, terminal and typography token
// declarations in the standalone Focus kit CSS when no rule, JS module, or
// lazy profile painter references them (keeping all semantic tokens, all
// dynamic component namespaces, and transitive var() dependencies intact).
{
  const kitCssPath = join(kitDir, css.fileName);
  const kitCss = readFileSync(kitCssPath, "utf8");
  const dynamicNamespaces = new Set([
    "diagramArchimate", "diagramErd", "diagramScene", "diagramTone", "diagramZone",
  ]);
  const root = postcss.parse(kitCss);
  const usedNamespaces = new Set();
  const usedTokens = new Set();
  const isPrunable = (prop) => {
    if (prop.startsWith("--st-foundation-") || prop.startsWith("--st-terminal-") || prop.startsWith("--st-typography-")) return true;
    const match = /^--st-component-([a-zA-Z0-9]+)-/.exec(prop);
    return match !== null && !dynamicNamespaces.has(match[1]);
  };
  const noteRefs = (text, fromCss) => {
    const re = fromCss ? /var\(\s*(--st-[a-zA-Z0-9-]+)/g : /(--st-[a-zA-Z0-9-]+)/g;
    for (const m of text.matchAll(re)) {
      usedTokens.add(m[1]);
      const cm = /^--st-component-([a-zA-Z0-9]+)-/.exec(m[1]);
      if (cm) {
        usedNamespaces.add(cm[1]);
        if (m[1].endsWith("-")) dynamicNamespaces.add(cm[1]);
      }
    }
  };
  const jsSources = [
    readFileSync(join(kitDir, entry.fileName), "utf8"),
    ...painterResults.map(({ path }) => readFileSync(join(kitDir, path), "utf8")),
  ];
  for (const src of jsSources) noteRefs(src, false);
  // Seed from every non-prunable declaration value and every non-custom property value.
  root.walkDecls((decl) => {
    if (!isPrunable(decl.prop)) noteRefs(decl.value, true);
  });
  // Keep transitive var() dependencies of any used token until fixed point.
  let changed = true;
  while (changed) {
    changed = false;
    root.walkDecls((decl) => {
      if (!usedTokens.has(decl.prop)) return;
      for (const m of decl.value.matchAll(/var\(\s*(--st-[a-zA-Z0-9-]+)/g)) {
        if (!usedTokens.has(m[1])) {
          usedTokens.add(m[1]);
          const cm = /^--st-component-([a-zA-Z0-9]+)-/.exec(m[1]);
          if (cm) usedNamespaces.add(cm[1]);
          changed = true;
        }
      }
    });
  }
  root.walkDecls((decl) => {
    if (!decl.prop.startsWith("--st-")) return;
    if (decl.prop.startsWith("--st-component-")) {
      const match = /^--st-component-([a-zA-Z0-9]+)-/.exec(decl.prop);
      if (match && (!usedNamespaces.has(match[1]) || (!dynamicNamespaces.has(match[1]) && !usedTokens.has(decl.prop)))) {
        decl.remove();
      }
    } else if (isPrunable(decl.prop) && !usedTokens.has(decl.prop)) {
      decl.remove();
    }
  });
  root.walkRules((rule) => {
    if (rule.nodes.length === 0) rule.remove();
  });
  writeFileSync(kitCssPath, root.toString(), "utf8");
}

const basePaths = [entrypoint, css.fileName, entry.fileName];
const mimeTypes = {
  [entrypoint]: "text/html",
  [css.fileName]: "text/css",
  [entry.fileName]: "text/javascript",
  ...Object.fromEntries(painterResults.map(({ path }) => [path, "text/javascript"])),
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

const baseSet = new Set(basePaths);
const baseRawBytes = files.filter((f) => baseSet.has(f.path)).reduce((sum, file) => sum + file.size, 0);
const baseGzipBytes = basePaths.reduce((sum, path) => sum + gzipSync(readFileSync(join(kitDir, path)), { level: 9 }).length, 0);
const totalRawBytes = files.reduce((sum, file) => sum + file.size, 0);
const totalGzipBytes = files.reduce((sum, { path }) => sum + gzipSync(readFileSync(join(kitDir, path)), { level: 9 }).length, 0);

// Base kit budget (index.html + renderer/dossier.css + renderer/dossier.js):
// Measured after splitting the 5 profile painters out of the base chunk and
// isolating offline/HTTP painter failures per diagram:
// ~1,298 KiB raw / ~337 KiB gzip locally (down from 1,461,236 raw / 391,032 gzip).
// Each cap is ceil(measured / 1024) + 2 KiB, giving a ~2 KiB margin on raw
// and ~1.9 KiB locally on gzip (above the +1,181-byte CI zlib delta).
const baseRawBudget = 1270 * 1024;
// Raised on 2027-01-02: the kit now includes the same narrow-screen layout as pages; it measures 345,627 gzip bytes in CI.
const baseGzipBudget = 340 * 1024;
if (baseRawBytes > baseRawBudget || baseGzipBytes > baseGzipBudget) {
  throw new Error(
    `Focus kit base exceeds its budget: ${baseRawBytes}/${baseRawBudget} raw and ${baseGzipBytes}/${baseGzipBudget} gzip bytes`,
  );
}

// Per-profile painter chunk budgets (measured + 2 KiB margin each).
// Profile features grow only their own chunk and never the shared base kit.
const painterBudgets = {
  archimate: { raw: 32 * 1024, gzip: 14 * 1024 },
  erd: { raw: 58 * 1024, gzip: 22 * 1024 },
  process: { raw: 56 * 1024, gzip: 20 * 1024 },
  sequence: { raw: 14 * 1024, gzip: 7 * 1024 },
  state: { raw: 23 * 1024, gzip: 10 * 1024 },
};
for (const p of painterResults) {
  const budget = painterBudgets[p.key];
  if (budget === undefined) {
    throw new Error(`Missing budget entry for Focus kit painter "${p.key}"`);
  }
  if (p.raw > budget.raw || p.gzip > budget.gzip) {
    throw new Error(
      `Focus kit painter "${p.key}" exceeds its budget: ${p.raw}/${budget.raw} raw and ${p.gzip}/${budget.gzip} gzip bytes`,
    );
  }
}

console.log(`Focus kit base: ${baseRawBytes}/${baseRawBudget} raw and ${baseGzipBytes}/${baseGzipBudget} gzip bytes`);
for (const p of painterResults) {
  const budget = painterBudgets[p.key];
  console.log(`Focus kit painter [${p.key}]: ${p.raw}/${budget.raw} raw and ${p.gzip}/${budget.gzip} gzip bytes (${p.path})`);
}
console.log(`Focus kit total (${files.length} files): ${totalRawBytes} raw and ${totalGzipBytes} gzip bytes`);
console.log(`Focus kit digest: sha256:${createHash("sha256").update(manifestBytes).digest("hex")}`);
console.log(`Focus kit graph: ${renderedModules.length} rendered modules, ${svelteComponents.length} Svelte components`);
