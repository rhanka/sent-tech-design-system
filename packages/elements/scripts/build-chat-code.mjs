// Standalone ESM for vanilla chat hosts, plus the same rules as a static sheet.
// Keep this graph outside browser/ and the Focus kit, like ./login.
import assert from "node:assert/strict";
import { accessSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { parse } from "svelte/compiler";
import { build } from "vite";
import { assertNoInlineStyles } from "./assert-no-inline-styles.mjs";

const root = new URL("../", import.meta.url);
const lib = new URL("../../components-svelte/src/lib/", import.meta.url);
// Shadow DOM scopes these rules: reuse the component styles without a compiler or runtime.
const css = ["Button", "Tag", "StatusDot", "ChatSessionList", "ChatThread", "ChatMessage", "ChatToolCall",
  "ChatTerminalOutput", "ChatRequestCard", "ChatRequestActions", "ChatPermissionRequest", "ChatQuestion", "ChatComposer"].map((name) => {
  const { css } = parse(readFileSync(new URL(name + ".svelte", lib), "utf8"), { modern: true });
  return css.content.styles.replaceAll(/:global\(([^)]+)\)/g, "$1");
});
css.push(readFileSync(new URL("src/element/dom/chat-code/chat-code.css", root), "utf8"));
const styles = postcss.parse(css.join("\n"));
styles.walkComments((comment) => comment.remove());
// Compact output (no formatting whitespace) keeps the embedded sheet within the module budget.
styles.walk((node) => {
  node.raws.before = "";
  node.raws.after = "";
  if (node.type === "decl") {
    node.raws.between = ":";
    // Commas never need surrounding whitespace outside strings.
    if (!/["']/.test(node.value)) node.value = node.value.replace(/\s+/g, " ").replace(/\s*,\s*/g, ",").replace(/(^|[\s,(])0\.(\d)/g, "$1.$2");
  }
  if (node.type === "rule") {
    node.raws.between = "";
    node.raws.semicolon = false;
    node.selector = node.selector.replace(/\s*,\s*/g, ",").replace(/\s+/g, " ").replaceAll(" > ", ">");
  }
  if (node.type === "atrule") { node.raws.between = ""; node.raws.semicolon = false; }
});
styles.raws.after = "\n";
const sheet = styles.toString();

const result = await build({
  root: fileURLToPath(root),
  configFile: false,
  envDir: false,
  logLevel: "warn",
  define: { CHAT_CODE_CSS: JSON.stringify(sheet) },
  build: {
    target: "es2022",
    // Vite leaves ES library output unminified (build.minify is ignored); minify through Rolldown.
    rolldownOptions: { output: { minify: true } },
    emptyOutDir: false,
    lib: { entry: "src/element/dom/chat-code.ts", formats: ["es"], fileName: () => "chat-code.js" }
  }
});

const { exports, sideEffects } = JSON.parse(readFileSync(new URL("package.json", root)));
const entry = exports["./chat-code"];
assert.equal(entry.import, "./dist/chat-code.js");
assert.equal(entry.types, "./dist/chat-code.d.ts");
assert.equal(exports["./chat-code.css"], "./dist/chat-code.css");
assert(sideEffects.includes("dist/chat-code.js") && sideEffects.includes("**/*.css"));
writeFileSync(new URL(exports["./chat-code.css"], root), sheet);
const declaration = "./chat-code/elements/src/element/dom/chat-code.js";
accessSync(new URL("dist/" + declaration.replace(/\.js$/, ".d.ts"), root));
writeFileSync(new URL(entry.types, root), `export * from "${declaration}";\n`);

const [{ output }] = [result].flat();
assert.equal(output.length, 1, "chat-code must ship as a single JS module");
assert.deepEqual(output[0].imports, []);
assert.deepEqual(output[0].dynamicImports, []);
const modules = Object.keys(output[0].modules);
assert(modules.every((file) => !/svelte/i.test(file.replace(/components-svelte\/src\/lib\/chat-code\.ts$/, ""))),
  "chat-code must not bundle Svelte: " + modules.join(", "));
const js = readFileSync(new URL(entry.import, root), "utf8");
// Minified output drops comments and mangles locals, but keeps every global, property and string,
// so the scan below still sees any import, network call, innerHTML or Svelte mention.
assert.doesNotMatch(js, /^\/\/#(?:end)?region/m, "chat-code.js must be minified");
assert.doesNotMatch(js, /\b(?:import|fetch|XMLHttpRequest|WebSocket|EventSource|innerHTML)\b|svelte/i);
assertNoInlineStyles(js);
// About half of the module is the embedded sheet (also shipped as dist/chat-code.css).
// Owner decision 2026-12-19: minified output, budget raised from 64 kB to 96 kB for the permission flow.
assert(Buffer.byteLength(js) <= 96_000, "chat-code.js exceeds 96 kB (minified)");
