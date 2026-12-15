import { parse } from "svelte/compiler";

/**
 * `{#snippet name(param: Type)}` is the one TypeScript construct Svelte accepts
 * in the template itself, and no preprocessor removes it. The packaged `dist/`
 * has to hold plain JavaScript, so `svelte-package` rewrites those signatures
 * to their JavaScript form (see `svelte.config.js`).
 *
 * Both boundaries come from a parser, never from scanning text: Svelte's own
 * parser reports the exact source span of every snippet parameter, and the
 * TypeScript AST says which part of that span is the binding and which is the
 * default value. A `)` inside a string (`label: ")")`), a commented-out
 * signature, a generic such as `NonNullable<typeof session>`, or an arrow type
 * (`cb: (a: number) => void`) therefore cannot move a boundary.
 */

/** Every `SnippetBlock` in a parsed template, in source order. */
function collectSnippetBlocks(node, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) {
    for (const child of node) collectSnippetBlocks(child, found);
    return found;
  }
  if (node.type === "SnippetBlock") found.push(node);
  for (const [key, value] of Object.entries(node)) {
    // `parent` is the AST's back-reference: following it revisits the root.
    if (key === "parent") continue;
    if (value && typeof value === "object") collectSnippetBlocks(value, found);
  }
  return found;
}

/**
 * `a: A, b = 1` -> `["a", "b = 1"]`, one entry per parameter, in source order.
 * Throws rather than returning TypeScript untouched: a signature this cannot
 * rewrite would ship TypeScript in the template.
 */
function javascriptParameters(ts, parametersText, where) {
  const source = ts.createSourceFile(
    "snippet.ts",
    `function __snippet(${parametersText}) {}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const declaration = source.statements[0];
  if (!ts.isFunctionDeclaration(declaration) || declaration.parameters === undefined) {
    throw new Error(`${where}: cannot read the snippet signature \`(${parametersText})\` as TypeScript`);
  }
  return declaration.parameters.map((parameter) => {
    const binding = parameter.dotDotDotToken
      ? `...${parameter.name.getText(source)}`
      : parameter.name.getText(source);
    return parameter.initializer ? `${binding} = ${parameter.initializer.getText(source)}` : binding;
  });
}

/** Rewrite every `{#snippet name(...)}` signature in a markup source. */
export async function stripSnippetParameterTypes(content, filename = "component.svelte") {
  let template;
  try {
    template = parse(content, { modern: true, filename }).fragment;
  } catch (error) {
    // A component Svelte cannot parse is not a component this transform can
    // rewrite; name it rather than let the packaging step fail anonymously.
    throw new Error(`${filename}: ${error.message}`, { cause: error });
  }
  const blocks = collectSnippetBlocks(template).filter(
    (block) => (block.parameters?.length ?? 0) > 0
  );
  if (blocks.length === 0) return content;

  // Loaded here, not at module scope: `svelte-check` and `vitest` read the
  // config too and never strip anything.
  const { default: ts } = await import("typescript");

  const edits = [];
  for (const block of blocks) {
    const where = `${filename}: {#snippet ${block.expression?.name ?? "?"}(...)}`;
    const parameters = block.parameters;
    const text = content.slice(parameters[0].start, parameters[parameters.length - 1].end);
    const rewritten = javascriptParameters(ts, text, where);
    if (rewritten.length !== parameters.length) {
      throw new Error(`${where}: ${parameters.length} parameter(s) in the template, ${rewritten.length} in TypeScript`);
    }
    parameters.forEach((parameter, index) => {
      if (content.slice(parameter.start, parameter.end) === rewritten[index]) return;
      edits.push({ start: parameter.start, end: parameter.end, text: rewritten[index] });
    });
  }

  // Back to front, so an earlier replacement cannot shift a later span.
  let result = content;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
}
