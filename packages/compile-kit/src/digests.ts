// Build-time placeholder. `npm run build` overwrites dist/digests.js with the
// real kitDigest (H over the framed kit tree, before any manifest embeds it).
// The placeholder keeps TypeScript happy and is excluded from the hashed tree.
export const KIT_DIGEST = "0".repeat(64);
