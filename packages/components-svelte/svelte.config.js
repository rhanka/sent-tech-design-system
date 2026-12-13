import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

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
//    template parses as plain JS.
//
// The flag is set by the package's `build` script; `tests/dist` fails if the
// built files still carry TypeScript.
const PACKAGING = process.env.SENTROPIC_SVELTE_PACKAGE === "1";

/** The `)` matching the `(` at `open`, or -1. */
function matchingParen(text, open) {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** `a: A, b = 1` -> `a, b = 1`, i.e. the same parameters without annotations. */
function stripParameterTypes(ts, parameters) {
  const source = ts.createSourceFile(
    "snippet.ts",
    `function __snippet(${parameters}) {}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const declaration = source.statements[0];
  if (!ts.isFunctionDeclaration(declaration)) return parameters;
  return declaration.parameters
    .map((parameter) => {
      const name = parameter.name.getText(source);
      return parameter.initializer
        ? `${name} = ${parameter.initializer.getText(source)}`
        : name;
    })
    .join(", ");
}

/** Rewrite every `{#snippet name(...)}` signature in a markup source. */
async function stripSnippetParameterTypes(content) {
  // Loaded here, not at module scope: `check` and `test` read this config too
  // and never strip anything.
  const { default: ts } = await import("typescript");
  let result = "";
  let cursor = 0;
  for (;;) {
    const start = content.indexOf("{#snippet", cursor);
    if (start === -1) return result + content.slice(cursor);
    const open = content.indexOf("(", start);
    if (open === -1) return result + content.slice(cursor);
    const close = matchingParen(content, open);
    if (close === -1) return result + content.slice(cursor);
    result +=
      content.slice(cursor, open + 1) +
      stripParameterTypes(ts, content.slice(open + 1, close)) +
      ")";
    cursor = close + 1;
  }
}

const distScript = vitePreprocess({ script: true }).script;

export default {
  preprocess: PACKAGING
    ? {
        markup: async ({ content }) => ({ code: await stripSnippetParameterTypes(content) }),
        script: async (options) => {
          const processed = await distScript(options);
          if (!processed || options.attributes?.lang !== "ts") return processed;
          const { lang: _lang, ...attributes } = options.attributes;
          return { ...processed, attributes };
        }
      }
    : vitePreprocess()
};
