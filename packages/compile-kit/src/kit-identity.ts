// Host-neutral kit identity for preact-htm.v1 (L1b: private Preact pack).
// kit.json carries kit version, profile spec, filename, effective compiler
// options, adapter ABI and tool pins. The htm path performs zero
// transformations, so the parser/compiler closure stays empty; the admission
// parser closure holds acorn (from L1a) and the renderer pins name the exact
// versions shared by authored code and the real DS modules.

export const KIT_JSON = {
  adapterAbi: "htm-bind-h.1",
  compilerOptions: {},
  filename: "Island.mjs",
  format: "htm",
  kit: "0.1.0",
  profile: "preact-htm.v1",
  revision: "l1b.1",
  target: "client",
  toolPins: {
    "@preact/signals": "2.11.4",
    acorn: "8.18.0",
    htm: "3.1.1",
    preact: "10.29.8",
  },
} as const;

// Private renderer closure descriptor (L1b). The manifest uses stable
// pack-local paths only: no hashed chunk names, no credentials, no URLs and
// no outer digest. The full closure digest (runtimePackDigest) is computed at
// build time over every pack file and injected as a generated constant; this
// descriptor stays digest-free by construction.
export const PACK_JSON = {
  closure: "private-preact-pack",
  dataviz: "0.0.0-p6.0",
  ds: "0.0.0-p0.0",
  // Custom-element tags registered by the pinned Elements browser entry
  // (dist/browser/elements.js) staged as elements.js with its lazy chunks.
  elementTags: ["st-bar-chart", "st-bpmn-canvas", "st-decision-dossier", "st-time-series-chart"],
  elementChunks: {
    entry: "elements.js",
    lazy: [
      "elements-chunk-bpmn-canvas.js",
      "elements-chunk-bpmn-mount.js",
      "elements-chunk-focus-renderer.js",
      "elements-chunk-theme-entropic.js",
      "elements-chunk-theme-forge.js",
    ],
  },
  elements: "0.9.0",
  engine: "preact",
  entry: "elements.js",
  exports: {
    "@preact/signals": ["signal"],
    "@sentropic/dataviz-preact": ["ScoreCard", "createDashboardStore"],
    "@sentropic/design-system-preact": ["Badge", "Button", "DataTable", "KpiCard"],
    htm: ["default"],
    preact: ["h"],
  },
  imports: {
    "@preact/signals": "signals.js",
    "@preact/signals-core": "signals-core.js",
    "@sentropic/dataviz-preact": "dataviz-preact.js",
    "@sentropic/design-system-preact": "ds-preact.js",
    "dist/browser/elements.js": "elements.js",
    "elements-chunk-bpmn-canvas": "elements-chunk-bpmn-canvas.js",
    "elements-chunk-bpmn-mount": "elements-chunk-bpmn-mount.js",
    "elements-chunk-focus-renderer": "elements-chunk-focus-renderer.js",
    "elements-chunk-theme-entropic": "elements-chunk-theme-entropic.js",
    "elements-chunk-theme-forge": "elements-chunk-theme-forge.js",
    htm: "htm.js",
    preact: "preact.js",
    "preact/hooks": "preact-hooks.js",
    "preact/jsx-runtime": "jsx-runtime.js",
  },
  kit: "0.1.0",
  revision: "l1b.1",
  scope: "private-renderer-closure",
  styles: ["ds-styles.css", "pack.css", "theme.css"],
  toolPins: {
    "@preact/signals": "2.11.4",
    htm: "3.1.1",
    preact: "10.29.8",
  },
  visibility: "private",
} as const;
