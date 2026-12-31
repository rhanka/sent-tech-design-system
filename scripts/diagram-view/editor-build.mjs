import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const text = path => readFileSync(path, "utf8");
const dir = import.meta.dirname;
const server = {
  preact: `import {h} from "preact"; import render from "preact-render-to-string";
    import {DiagramView} from "../../packages/components-preact/src/DiagramView.tsx";
    export const ssr = props => render(h(DiagramView, props));`,
  angular: `import "@angular/compiler";
    import {renderApplication,provideServerRendering} from "@angular/platform-server";
    import {bootstrap} from "./editor-angular.js";
    export async function ssr(props, kind) {
      const html = await renderApplication(ctx => bootstrap(props, [provideServerRendering()], ctx),
        {document: '<!doctype html><html><body><main data-kind="' + kind + '"><diagram-example></diagram-example></main></body></html>'});
      return html.match(/<body>([\\s\\S]*)<\\/body>/)[1];
    }`,
};

export async function buildEditor(name, out, options) {
  mkdirSync(out, { recursive: true });
  const ssrOptions = options(true);
  const alias = process.env.CANVAS_SOURCE ? {
    "@sentropic/diagram-core": resolve("packages/diagram-core/src/index.ts"),
    "@sentropic/diagram-canvas/views/host": resolve("packages/diagram-canvas/src/views/host.ts"),
    "@sentropic/diagram-canvas/editor/controller": resolve("packages/diagram-canvas/src/editor/controller.ts"),
    "@sentropic/diagram-canvas/editor/controls.css": resolve("packages/diagram-canvas/contracts/controls.css"),
  } : {};
  const nodePaths = process.env.SSR_MODULES ? [process.env.SSR_MODULES] : [];
  const serverBundle = await build({
    ...ssrOptions, alias, nodePaths,
    stdin: { resolveDir: dir, contents: (server[name] ?? ssrOptions.stdin.contents) +
      '\nexport { input } from "./editor-page.js";' },
  });
  const rendered = { exports: {} };
  new Function("module", "exports", "require", serverBundle.outputFiles[0].text)(rendered, rendered.exports, require);
  const { ssr, input } = rendered.exports;
  const client = options(false);
  // In a split esbuild consumer the partial Angular library can otherwise
  // evaluate in a shared chunk before the JIT compiler has registered.
  const mount = name === "angular"
    ? 'import "@angular/compiler"; const { mount } = await import("./editor-angular.js");'
    : `import { mount } from "./${name}.js";`;
  const result = await build({
    ...client, alias, nodePaths, format: "esm", splitting: true, minify: true, metafile: true, outdir: out, entryNames: "reader",
    stdin: { resolveDir: dir, contents: `${mount} import { example } from "./editor-page.js"; await example(mount);` },
    plugins: [...client.plugins, { name: "lazy-panel-css", setup(b) {
      b.onLoad({ filter: /contracts\/controls\.css$/ }, ({path}) => ({
        loader: "js", contents: `const style = document.createElement("style"); style.textContent = ${JSON.stringify(text(path))}; document.head.append(style);`,
      }));
    } }],
  });
  for (const file of result.outputFiles) writeFileSync(file.path, file.contents);
  const outputs = result.metafile.outputs;
  const editorChunks = Object.keys(outputs).filter(file => Object.keys(outputs[file].inputs)
    .some(source => /diagram-canvas\/(src|dist)\/editor\/|diagram-view\/Tools\.|contracts\/controls\.css/.test(source)));
  assert.ok(editorChunks.length >= 2, "expected separate lazy controller and framework tools");
  const eager = new Set();
  function visit(file) {
    if (eager.has(file)) return;
    assert(!editorChunks.includes(file), "editor module in reader graph " + file);
    eager.add(file);
    for (const spec of outputs[file].imports) {
      if (spec.kind !== "dynamic-import" || outputs[spec.path].entryPoint?.endsWith("/editor-angular.js")) visit(spec.path);
    }
  }
  visit(Object.keys(outputs).find(file => file.endsWith("/reader.js")));
  const gz = [...eager].reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0);
  writeFileSync(resolve(out, "chunks.json"), JSON.stringify({ gz, eager: [...eager].map(f => basename(f)), editor: editorChunks.map(f => basename(f)) }));
  const font = process.env.INTER_FONT ?? require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
  const fontPath = resolve(out, "inter.woff2");
  if (!existsSync(fontPath)) symlinkSync(resolve(font), fontPath);
  const css = name === "svelte" ? "" : text(`packages/components-${name}/src/styles.css`);
  writeFileSync(resolve(out, "reader.css"), [text("packages/themes/css/sent-tech.css"), css,
    text("packages/diagram-canvas/contracts/host.css").replace('@import "./bpmn.css";', text("packages/diagram-canvas/contracts/bpmn.css")),
    text(resolve(dir, "editor-page.css"))].join("\n"));
  for (const kind of ["atlas", "archimate", "archimate-links", "bpmn", "tall", "trace",
    "atlas-short", "atlas-close", "bpmn-short", "bpmn-close", "bpmn-delete"]) for (const lang of ["fr", "en"]) {
    const fixture = kind === "trace" ? JSON.parse(text("packages/diagram-canvas/tests/editor/trace-input.json")) : null;
    const html = await ssr(input(kind, lang, fixture, null), kind);
    assert(html.includes("data-card") && html.includes(lang === "fr" ? "Modifier" : "Edit") && !html.includes("st-diagramView-panel"));
    writeFileSync(resolve(out, kind + "-" + lang + ".html"), page(html, kind, name, lang, fixture));
  }
  console.log(name, "SSR × 22, reader", gz, "gzip bytes, editor", editorChunks.length, "lazy files");
}

function page(html, kind, name, lang, fixture) {
  const fr = lang === "fr";
  const select = (id, value, choices, label) => `<label>${label}<select name="${id}">${choices.map(([k, text]) =>
    `<option value="${k}"${value === k ? " selected" : ""}>${text}</option>`).join("")}</select></label>`;
  return `<!doctype html><html lang="${lang}" data-st-theme="sent-tech">
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${fr ? "Bibliothèque" : "Library"} · Sentropic</title><link rel="icon" href="data:,">
  <script>document.documentElement.dataset.colorMode = new URLSearchParams(location.search).get("theme")==="dark"?"dark":"light"</script>
  <link rel="stylesheet" href="./reader.css">
  <header><h1>${fr ? "Bibliothèque" : "Library"}</h1>
    <details open><summary>${fr ? "Affichage" : "Display"}</summary><form>
    ${select("example", kind, [["atlas","Atlas"],["archimate","ArchiMate"],["bpmn","BPMN"],["tall",fr ? "Rayons" : "Shelves"]],fr ? "Dessin" : "Drawing")}
    ${select("framework", name, ["Svelte", "React", "Preact", "Vue", "Angular"].map(x=>[x.toLowerCase(),x]), fr ? "Interface" : "Framework")}
    ${select("language", lang, [["fr","Français"],["en","English"]],fr ? "Langue" : "Language")}
    ${select("theme", "light", [["light",fr ? "Clair" : "Light"],["dark",fr ? "Sombre" : "Dark"]],fr ? "Thème" : "Theme")}
  </form></details></header>${name === "angular" ? html : `<main data-kind="${kind}">${html}</main>`}
  <footer>${fr ? "Enregistrement local dans cet onglet." : "Changes save in this tab."}</footer>
  <script type="application/json" id="fixture">${JSON.stringify(fixture)}</script>
  <script type="module" src="./reader.js"></script></html>`;
}
