// Host-neutral kit identity for preact-htm.v1 (L1a contract-only).
// kit.json carries kit version, profile spec, filename, effective compiler
// options, adapter ABI and tool pins. L1a performs zero transformations, so
// the compiler closure is empty; the admission parser closure holds the
// pinned tool below.

export const KIT_JSON = {
  adapterAbi: "htm-bind-h.1",
  compilerOptions: {},
  filename: "Island.mjs",
  format: "htm",
  kit: "0.1.0",
  profile: "preact-htm.v1",
  revision: "l1a.1",
  target: "client",
  toolPins: { acorn: "8.18.0" },
} as const;

// Synthetic L1a renderer placeholder: no renderer closure ships in L1a.
// L1b replaces this pack.json with the real private pack closure.
export const PACK_JSON = {
  closure: "worker-only",
  engine: "preact",
  kit: "0.1.0",
  revision: "l1a.1",
  scope: "no-renderer-closure",
} as const;
