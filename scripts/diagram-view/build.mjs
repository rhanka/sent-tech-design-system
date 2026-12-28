// Run from the worktree root after building diagram-core and diagram-canvas.
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compile } from "svelte/compiler";
const require = createRequire(import.meta.url);
const text = path => readFileSync(path, "utf8");
const dir = import.meta.dirname;
const [name, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const entry = `../../packages/components-${name}/src/DiagramView.tsx`;
const server = {
  svelte: 'import {render} from "svelte/server"; import Shell from "./Shell.svelte"; export const ssr = initial => render(Shell, {props:{ initial }}).body;',
  react: `import {createElement} from "react"; import {renderToString} from "react-dom/server";
    import {DiagramView} from "${entry}"; export const ssr = props => renderToString(createElement(DiagramView, props));`,
};
async function bundle(ssr) {
  const result = await build({
    stdin: { resolveDir: dir, contents: ssr ? server[name] : `import { mount } from "./${name}.js"; import { suite } from "./suite.js"; suite(mount);` },
    bundle: true, write: false, platform: ssr ? "node" : "browser", format: ssr ? "cjs" : "iife",
    target: "es2022", jsx: "automatic", jsxImportSource: name === "preact" ? "preact" : "react",
    conditions: ssr ? ["node", "svelte"] : ["browser", "svelte"],
    define: { "process.env.NODE_ENV": '"production"' }, logOverride: { "empty-import-meta": "silent" },
    loader: { ".css": "empty" },
    plugins: [{ name: "components", setup(b) {
      b.onLoad({ filter: /\.svelte$/ }, ({path}) => ({
        contents: compile(text(path), { filename: path, generate: ssr ? "server" : "client", css: "injected" }).js.code,
      }));
    } }],
  });
  return result.outputFiles[0].text;
}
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
