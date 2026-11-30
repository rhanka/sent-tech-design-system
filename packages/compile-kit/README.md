# Compile kit L1a (private)

Worker-only browser compile kit: profile registry, shared admission policy,
byte codec, module worker and the Preact htm path.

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
- Pack assembly, frame execution, controller and the general benchmark
  harness belong to L1b/L1c and are not in this PR.

Scripts: `npm test` (Node verifier), `npm run test:browser`
(installed-browser worker check), `npm run sample` (dedicated worker-only
sampler with the owner bounds).
