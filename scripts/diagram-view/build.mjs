// Run from the worktree root after building diagram-core and diagram-canvas.
import { build } from "esbuild";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse, compileScript, registerTS } from "@vue/compiler-sfc";
import { compile } from "svelte/compiler";
const require = createRequire(import.meta.url);
registerTS(() => require("typescript"));
const text = path => readFileSync(path, "utf8");
const dir = import.meta.dirname;
const [name, out, mode] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const entry = `../../packages/components-${name}/src/DiagramView.tsx`;
const server = {
  angular: `import {JSDOM} from "jsdom"; import {mount} from "./angular.js";
    const dom = new JSDOM();
    globalThis.document = dom.window.document;
    export async function ssr(props) {
      const target = document.createElement("st-diagram-view");
      await mount(target, props);
      return target.innerHTML;
    }`,
  // Same no-effects mode as components-preact/tests/diagram/ssr.test.tsx.
  preact: `import {h,options,render} from "preact"; import {JSDOM} from "jsdom";
    import {DiagramView} from "${entry}";
    export function ssr(props) {
      const dom = new JSDOM();
      options.__s = true;
      globalThis.document = dom.window.document;
      try {
        render(h(DiagramView, props), document.body);
        return document.body.innerHTML;
      } finally { delete globalThis.document; options.__s = false; dom.window.close(); }
    }`,
  vue: `import {h} from "vue"; import {renderToString} from "vue/server-renderer";
    import {DiagramView} from "../../packages/components-vue/src/DiagramView.ts";
    export const ssr = props => renderToString(h(DiagramView, props));`,
  svelte: 'import {render} from "svelte/server"; import Shell from "./Shell.svelte"; export const ssr = initial => render(Shell, {props:{ initial }}).body;',
  react: `import {createElement} from "react"; import {renderToString} from "react-dom/server";
    import {DiagramView} from "${entry}"; export const ssr = props => renderToString(createElement(DiagramView, props));`,
};
function options(ssr) {
  return {
    stdin: { resolveDir: dir, contents: ssr ? server[name] : `import { mount } from "./${name}.js"; import { suite } from "./suite.js"; suite(mount);` },
    external: ["jsdom"], bundle: true, write: false, platform: ssr ? "node" : "browser", format: ssr ? "cjs" : "iife",
    target: "es2022", jsx: "automatic", jsxImportSource: name === "preact" ? "preact" : "react",
    conditions: ssr ? ["node", "svelte"] : ["browser", "svelte"],
    define: { "process.env.NODE_ENV": '"production"' }, logOverride: { "empty-import-meta": "silent" },
    loader: { ".css": "empty" },
    plugins: [{ name: "components", setup(b) {
      b.onLoad({ filter: /\.vue$/ }, ({path}) => {
        const source = process.env.CANVAS_SOURCE ? text(path).replaceAll('"@sentropic/diagram-canvas/views/host"',
          JSON.stringify(relative(dirname(path), resolve("packages/diagram-canvas/src/views/host.ts")))) : text(path);
        const { descriptor } = parse(source, { filename: path });
        const { content } = compileScript(descriptor, { id: path, inlineTemplate: true, templateOptions: { ssr },
          fs: { fileExists: existsSync, readFile: path => existsSync(path) ? text(path) : undefined } });
        return { contents: content, loader: "ts" };
      });
      b.onLoad({ filter: /\.svelte$/ }, ({path}) => ({
        contents: compile(text(path), { filename: path, generate: ssr ? "server" : "client", css: "injected" }).js.code,
      }));
    } }],
  };
}
async function bundle(ssr) {
  const result = await build(options(ssr));
  return result.outputFiles[0].text;
}
if (mode === "garden") {
  const { buildGarden } = await import("./garden-build.mjs");
  await buildGarden(out, options);
} else if (mode === "editor") {
  const { buildEditor } = await import("./editor-build.mjs");
  await buildEditor(name, resolve(out, name), options);
} else {
const { viewFixtures } = await import("@sentropic/diagram-canvas/views/fixtures");
const { graph, layout, title, label } = viewFixtures[0];
const props = { scene: graph, layout, title, label, locale: "fr", notation: "atlas" };
const path = resolve(out, name + ".cjs");
writeFileSync(path, await bundle(true));
const { ssr } = await import(pathToFileURL(path).href).then(m => m.default);
const first = await ssr({ ...props, prefix: "one-" });
const second = await ssr({ ...props, prefix: "two-" });
if (!first.includes("data-toggle") || !first.includes("Agent")) throw Error("No server drawing");
const font = readFileSync(process.env.INTER_FONT ?? require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")).toString("base64");
const css = name === "svelte" ? "" : text(`packages/components-${name}/src/styles.css`);
writeFileSync(resolve(out, name + ".html"), `<!doctype html><html lang="fr" data-st-theme="sent-tech" data-color-mode="light">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}
${text("packages/themes/css/sent-tech.css")}
${css}
${text("packages/diagram-canvas/contracts/host.css").replace('@import "./bpmn.css";', text("packages/diagram-canvas/contracts/bpmn.css"))}
:root {--st-font-sans:Inter, sans-serif}
body{margin:0;padding:16px;background:var(--st-semantic-surface-default);color:var(--st-semantic-text-primary);font:15px var(--st-font-sans)}
header {font-weight:600;margin-bottom:16px}
</style>
<header>${name} · DiagramView</header><main>${first}</main><aside hidden>${second}</aside>
<script>${(await bundle(false)).replaceAll("</script", "<\\/script")}</script></html>`);
console.log(name, "SSR", first.length, "characters");
}
