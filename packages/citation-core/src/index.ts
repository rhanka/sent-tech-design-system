/**
 * @sentropic/design-system-citation-core — public TypeScript surface.
 *
 * The framework-neutral half of the cited-source viewer and the citation
 * validator (DESIGN cited-viewer §1.1). Zero runtime dependencies, no DOM, no
 * Svelte, no PDF engine: what a host can run in Node runs here. The Svelte
 * adapter lives in @sentropic/design-system-citation-svelte.
 *
 * `types.ts`, `quoteMatch.ts` and `markdownSource.ts` are transplanted
 * byte-identical from @sentropic/cited-source-viewer (see TRANSPLANT.sha256):
 * this barrel is the only authored file in `src/`, and it deliberately re-exports
 * the same names the upstream `./types`, `./quoteMatch` and `./markdownSource`
 * subpaths carried, so lot 01b's re-export shims can forward to them unchanged.
 */

export * from "./types.js";
export * from "./quoteMatch.js";
export * from "./markdownSource.js";

// DESIGN cited-viewer §2 (lot 03). `ResolveSource` and `SourcePayload` exist in
// both seams: the bare names stay the 0.2.0 ones until the Studio cutover (§2.5),
// and the §2 ones are reached as `contract.ResolveSource`, `contract.SourcePayload`.
export type * from "./contract.js";
export type { ResolveSource, SourcePayload } from "./types.js";
export type * as contract from "./contract.js";
export * from "./legacy.js";
export * from "./contractGuards.js";

// DESIGN cited-viewer §2.6 (lots 12 and 12b): validator logic and the client-side
// bundle host. Both are pure; the ledger download helper is in the `./dom` subpath.
export * from "./validator.js";
export * from "./bundleHost.js";
