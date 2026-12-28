// Standalone review page. Only the test harness depends on the bundler and the font.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const out = resolve(process.argv[2]);
mkdirSync(out, { recursive: true });
const font = readFileSync(process.env.INTER_FONT ?? require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")).toString("base64");
const css = readFileSync(resolve(import.meta.dirname, "../../../themes/css/sent-tech.css"), "utf8");
const tokens = resolve(import.meta.dirname, "../../contracts/bpmn.css");
const { outputFiles } = await require("esbuild").build({
  entryPoints: [resolve(import.meta.dirname, "gallery.mjs")], format: "iife", bundle: true, write: false, minify: true, target: "es2022",
});
writeFileSync(resolve(out, "index.html"), `<!doctype html>
<html lang="fr" data-st-theme="sent-tech" data-color-mode="light">
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Diagrammes · Sentropic</title>
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}
${css}
${existsSync(tokens) ? readFileSync(tokens,"utf8") : ""}
:root {--st-font-sans:Inter, sans-serif}
body {margin:0;background:var(--st-semantic-surface-default);color:var(--st-semantic-text-primary);font:15px var(--st-font-sans)}
header,nav {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header {padding:20px 3%;border-bottom:1px solid var(--st-semantic-border-subtle);justify-content:space-between}
h1 {font-size:20px;margin:0}
button,select {border:1px solid var(--st-semantic-border-strong);border-radius:8px;padding:9px;font:inherit;background:var(--st-semantic-surface-raised);color:inherit;cursor:pointer;max-width:100%}
main {padding:16px;display:grid;place-items:center;overflow:auto;grid-template-columns:minmax(0,1fr)}
main>svg {max-width:100%;height:auto;display:block}
main.large>svg {width:auto;max-width:none;justify-self:start}
[data-toggle],[data-call] {cursor:pointer}
[data-toggle]>rect.hit,[data-call]>rect.hit {fill:transparent;stroke:none;width:max(44px,44px / var(--st-diagram-zoom,1));height:max(44px,44px / var(--st-diagram-zoom,1));transform-box:fill-box;transform:translate(-50%,-50%)}
[data-toggle]:focus-visible,[data-call]:focus-visible {outline:3px solid var(--st-semantic-feedback-info)}
</style>
<header><h1>Diagrammes</h1><nav><select id="example" aria-label="Exemple"></select><select id="notation" aria-label="Notation"></select>
<button hidden id="arrange"></button><output aria-live="polite"></output><button id="fold">Tout replier</button><button id="large">Taille réelle</button><button id="theme">Clair / sombre</button></nav></header>
<main></main><script>${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></html>`);
