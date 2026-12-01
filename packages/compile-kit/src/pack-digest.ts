// Build-time placeholder. `npm run build` overwrites dist/pack-digest.js with
// the real runtimePackDigest (H over the framed private pack closure, before
// any session material exists). The placeholder keeps TypeScript happy and is
// excluded from the hashed tree.
export const RUNTIME_PACK_DIGEST = "0".repeat(64);
