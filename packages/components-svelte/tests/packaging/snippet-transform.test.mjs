/**
 * The packaging transform that strips TypeScript from `{#snippet}` signatures
 * (`packaging/strip-snippet-types.js`, wired in `svelte.config.js`).
 *
 * The transform used to find the signature by scanning raw text: the first `(`
 * after `{#snippet` and the `)` that balances it. Every case below is a place
 * where that scan and the Svelte template it is editing disagree — a
 * commented-out signature and a `{#snippet …}` written inside a JavaScript
 * string are both valid Svelte, and rewriting them changes what the component
 * renders. Ranges now come from Svelte's parser and the rewrite from the
 * TypeScript AST.
 *
 * The comments spell out what the text scan does, because the assertions are
 * written as "the source is returned untouched" — a scan fails them by
 * returning something else, not by throwing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, preprocess } from "svelte/compiler";

import { packagingPreprocess } from "../../svelte.config.js";
import { stripSnippetParameterTypes } from "../../packaging/strip-snippet-types.js";

const PACKAGE_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const LIB_DIR = join(PACKAGE_DIR, "src/lib");

/** A component body with a TypeScript script, so the template parses as TS. */
const component = (markup, script = "let rows: string[] = [];") =>
  `<script lang="ts">\n  ${script}\n</script>\n\n${markup}`;

function libFiles(dir = LIB_DIR, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) libFiles(path, found);
    else if (entry.name.endsWith(".svelte")) found.push(path);
  }
  return found.sort();
}

test("an annotated signature loses its annotations and still compiles", async () => {
  const source = component("{#snippet row(list: string[], depth: number)}<b>{depth}</b>{/snippet}");
  const code = await stripSnippetParameterTypes(source, "Row.svelte");

  assert.match(code, /\{#snippet row\(list, depth\)\}/);
  assert.ok(!code.includes("list: string[]"), "the signature kept its annotations");
  compile(code, { filename: "Row.svelte", generate: "client" });
});

test("a signature inside an HTML comment is not a signature", async () => {
  // Valid Svelte: the comment is rendered as a comment node, and its text is
  // part of the component. The text scan rewrites the annotation inside it.
  const source = component("<!-- {#snippet legacy(a: string)} -->\n<b>hi</b>");
  const code = await stripSnippetParameterTypes(source, "Commented.svelte");

  assert.equal(code, source);
  compile(code, { filename: "Commented.svelte", generate: "client" });
});

test("a signature quoted in a script or expression string is not a signature", async () => {
  const inScript = component("<b>{doc}</b>", 'const doc = "{#snippet demo(a: string)}";');
  const inMarkup = component("<b>{'{#snippet demo(a: string)}'}</b>");

  for (const [name, source, expected] of [
    ["Script.svelte", inScript, 'const doc = "{#snippet demo(a: string)}";'],
    ["Markup.svelte", inMarkup, "{'{#snippet demo(a: string)}'}"]
  ]) {
    const code = await stripSnippetParameterTypes(source, name);
    assert.equal(code, source);
    assert.ok(code.includes(expected), `${name} lost its quoted signature`);
    compile(code, { filename: name, generate: "client" });
  }
});

test("a signature Svelte itself cannot parse fails loudly", async () => {
  // `label: string = ")"` puts a `)` inside a string in the signature. The text
  // scan closes the signature there and silently emits corrupt markup
  // (`label = ") {}`), which only the compiler notices later, on a dist file.
  // Svelte's own parser rejects the file, so the transform reports it here.
  const source = component('{#snippet tag(label: string = ")")}<b>{label}</b>{/snippet}');
  await assert.rejects(
    () => stripSnippetParameterTypes(source, "Paren.svelte"),
    /Paren\.svelte/
  );
});

test("every shipped component survives the packaging pipeline", async () => {
  const files = libFiles();
  assert.ok(files.length > 200, `expected the component library, found ${files.length} files`);

  for (const file of files) {
    const name = relative(PACKAGE_DIR, file);
    const source = readFileSync(file, "utf8");
    const { code } = await preprocess(source, packagingPreprocess, { filename: name });

    assert.ok(!/<script[^>]*\slang=["']ts["']/.test(code), `${name} kept \`lang="ts"\``);
    const annotated = code.match(/\{#snippet\s+\w+\s*\([^)]*:[^)]*\)/);
    assert.equal(annotated, null, `${name} kept a typed snippet signature: ${annotated?.[0]}`);

    try {
      compile(code, { filename: name, generate: "client" });
    } catch (error) {
      assert.fail(`${name} does not compile after packaging: ${error.message.split("\n")[0]}`);
    }
  }
});
