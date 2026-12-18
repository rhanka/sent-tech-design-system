// Standalone ESM for vanilla hosts. Keep this graph outside browser/ and the Focus kit.
import assert from "node:assert/strict";
import { accessSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { parse } from "svelte/compiler";
import { build } from "vite";

const lib = new URL("../../components-svelte/src/lib/", import.meta.url);
const read = (file) => readFileSync(new URL(file, lib), "utf8");
// Shadow DOM scopes these rules. Reuse the actual primitive styles, including
// both focus strategies, without shipping a compiler or a component runtime.
const css = ["Button", "Link", "Divider"].map((name) => {
  const { css } = parse(read(name + ".svelte"), { modern: true });
  return css.content.styles.replaceAll(/:global\(([^)]+)\)/g, "$1");
});
css.push(read("login-screen.css"));

css.unshift(":host { display: block } [hidden] { display: none !important }");
const styles = postcss.parse(css.join("\n"));
styles.walkComments(comment => comment.remove());

const loginCss = styles.toString().replace(/\n\s+/g, "\n");
const result = await build({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  envDir: false,
  define: { LOGIN_CSS: JSON.stringify(loginCss) },
  build: {
    target: "es2022",
    emptyOutDir: false,
    lib: { entry: "src/element/dom/login.ts", formats: ["es"], fileName: () => "login.js" }
  }
});

// This entry must stay self-contained, including when a dependency could be
// bundled away and leave no import statement in the emitted JavaScript.
const root = new URL("../", import.meta.url);
const { exports, sideEffects } = JSON.parse(readFileSync(new URL("package.json", root)));
const entry = exports["./login"];
assert.equal(entry.import, "./dist/login.js");
assert.equal(entry.types, "./dist/login.d.ts");
assert(sideEffects.includes("dist/login.js"));
assert.equal(exports["./login.css"], "./dist/login.css");
writeFileSync(new URL(exports["./login.css"], root), loginCss);
const declaration = "./login/elements/src/element/dom/login.js";
accessSync(new URL("dist/" + declaration.replace(/\.js$/, ".d.ts"), root));
writeFileSync(new URL(entry.types, root), `export * from "${declaration}";\n`);

for (const { output } of [result].flat()) {
  assert.equal(output.length, 1, "login must ship as a single JS module");
  const [chunk] = output;
  assert.deepEqual(chunk.imports, []);
  assert.deepEqual(chunk.dynamicImports, []);
  assert.deepEqual(Object.keys(chunk.modules).sort(), [
    fileURLToPath(new URL("login-screen.ts", lib)),
    fileURLToPath(new URL("src/element/dom/login.ts", root))
  ].sort());
}
const js = readFileSync(new URL(entry.import, root), "utf8");
assert.doesNotMatch(js, /\b(?:import|fetch|XMLHttpRequest|PublicKeyCredential|credentials)\b|@(?:simple)?webauthn/i);
// Reject inline styles at the source, including style nodes populated via
// textContent. Other textContent writes are needed for labels and errors.
assert.doesNotMatch(js, /<style|\bstyle\s*=|["'`]style["'`]|\.style\b/i);
assert(Buffer.byteLength(js) <= 19_600, "login.js exceeds 19.6 kB");
