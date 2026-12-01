# Compile kit L1b (private)

Private Preact pack on two origins: pack builder, trusted preview
controller, static frame bootstrap and an editable fixture, stacked on the
L1a worker and admission contract.

- Pack: one shared Preact `10.29.8` / `@preact/signals` `2.11.4` / `htm`
  `3.1.1` instance, the real `@sentropic/design-system-preact` build
  (Button, Badge, KpiCard, DataTable), the real
  `@sentropic/dataviz-preact` build (ScoreCard, createDashboardStore),
  the real `@sentropic/design-system-elements` browser closure (its entry
  plus every hashed chunk, mapped to stable pack-local specifiers; the
  engine chunks load lazily on first mount), the vendored DS class styles
  (`ds-styles.css`, verbatim from `components-react`), pack extras, theme
  CSS and notices. Stable logical specifiers only; trusted lazy imports from
  `dist/browser/elements.js` and its chunk closure resolve through the
  pack-local mapping. No reimplementation, no React in the graph.
- Delivery: the build emits the private pack to an access-controlled store.
  The editor reads it over its own same-origin authenticated asset route;
  every read authorizes principal, tenant and allowed digest and answers
  `Cache-Control: private, no-store` plus
  `Cross-Origin-Resource-Policy: same-origin`, with no CORS allowance.
  Anonymous, wrong-tenant, cross-origin, opaque-origin and stale reads get
  zero bytes. B serves only its public module closure (no pack or runtime
  copies, no CORS allowance anywhere).
- Origins: A embeds the controller on B (exact expected origins both ways,
  windows, fresh nonce, `MessagePort`). B owns the worker and embeds the
  static child from B with `sandbox="allow-scripts"` (opaque origin). The
  child binds its window and a fresh nonce/port before receiving private
  bytes, then installs one nonce-authorized import map over local Blob URLs
  and loads Elements once per frame. Mounts carry the real pack digest and
  the live session epoch. Session replacement drops ports, workers,
  object URLs and material.
- Not in this lot: harness rewrite (L1c), Svelte, Vue, Sucrase and any
  persistent cache.

Scripts: `npm test` (Node verifier, incl. pack/delivery/session guards),
`npm run test:browser` (worker check plus the two-origin frame checks),
`npm run sample:l1b` (per-lot S/M/L worker medians plus frame checks and
rebuild stability against the owner bounds; report in
`reports/compile-kit-l1b-sample.json`).

- Request: `compile({source, profileId})` returns a promise. The registry
  derives format, target and the virtual filename from `profileId` and
  rejects caller-supplied format, target, filenames, resolver options and
  digest overrides.
- Only `preact-htm.v1` ships. Svelte, Vapor and TSX fixtures are versioned
  now and run against the actual parsers in L2, L3 and conditional L44.
- `inputKey` holds exactly eight string fields in frozen order
  (`allowListDigest`, `format`, `kitDigest`, `profileId`,
  `runtimePackDigest`, `sourceDigest`, `target`, `typeBundleDigest`).
  Host, tenant, transport IDs, caller filenames and cache namespaces add
  no bytes.
- The general benchmark harness belongs to L1c and is not in this lot.
