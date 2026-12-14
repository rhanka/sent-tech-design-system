import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

import { stripSnippetParameterTypes } from "./packaging/strip-snippet-types.js";

// The published `dist/` must hold plain JavaScript: consumers that bundle with
// esbuild (+ esbuild-svelte) compile those files without preprocessing them, so
// any TypeScript left in them is a parse error in their build, not ours
// (`Expected ")" but found "?"` on `function toggle(id: string)`).
//
// Two transforms are therefore applied while `svelte-package` runs, and only
// then — `svelte-check` reads this same file, needs the original TypeScript in
// the script blocks to type-check the components, and must keep seeing
// `lang="ts"` for its own template parsing:
//
// 1. script: vitePreprocess's script transform is off by default, so it is
//    switched on here, then the `lang="ts"` attribute is dropped — the script
//    is JavaScript by then. `svelte-package` still emits the `.d.ts` from the
//    TypeScript sources, so no declaration is lost;
// 2. markup: `{#snippet name(param: Type)}` signatures are the one TypeScript
//    construct Svelte accepts in the template itself, and no preprocessor
//    removes it. They are rewritten to their JavaScript form so the shipped
//    template parses as plain JS. The ranges come from Svelte's parser and the
//    rewrite from the TypeScript AST (`packaging/strip-snippet-types.js`), so
//    a `)` in a string, a commented-out signature, or a generic type cannot
//    move a boundary.
//
// The flag is set by the package's `build` script; `npm run test:dist`
// (`tests/packaging/`) fails if the built files still carry TypeScript.
const PACKAGING = process.env.SENTROPIC_SVELTE_PACKAGE === "1";

const distScript = vitePreprocess({ script: true }).script;

/**
 * The dist transforms, exported so `tests/packaging/snippet-transform.test.mjs`
 * can run the real pipeline over `src/` without setting the packaging flag.
 */
export const packagingPreprocess = {
  markup: async ({ content, filename }) => ({
    code: await stripSnippetParameterTypes(content, filename)
  }),
  script: async (options) => {
    const processed = await distScript(options);
    if (!processed || options.attributes?.lang !== "ts") return processed;
    const { lang: _lang, ...attributes } = options.attributes;
    return { ...processed, attributes };
  }
};

export default {
  preprocess: PACKAGING ? packagingPreprocess : vitePreprocess()
};

