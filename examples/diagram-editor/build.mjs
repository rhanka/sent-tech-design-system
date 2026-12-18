// Run after building diagram-core and diagram-canvas. The output works from a local file.
import { build } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = import.meta.dirname;
const out = resolve(process.argv[2] ?? resolve(root, "dist"));
const cache = resolve(root, "../../node_modules/.vite/diagram-editor");
const config = () => ({ root, configFile: false, envDir: false, plugins: [svelte({ configFile: false })] });
await build({
  ...config(),
  build: {
    ssr: resolve(root, "reader.ts"),
    outDir: cache,
    emptyOutDir: false,
    rollupOptions: { output: { entryFileNames: "reader.mjs" } },
  },
});
const { fallback } = await import(pathToFileURL(resolve(cache, "reader.mjs")));
await mkdir(out, { recursive: true });
await build({
  ...config(),
  build: {
    outDir: out,
    emptyOutDir: false,
    lib: {
      entry: resolve(root, "main.ts"),
      formats: ["iife"],
      name: "Cooperation",
      fileName: () => "editor.js",
      cssFileName: "editor",
    },
  },
});
await writeFile(
  resolve(out, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Loan exchange · Business Actor Co-operation</title>
<link rel="stylesheet" href="./editor.css">
<style>
body { margin: 0; }
@media screen and (prefers-color-scheme:dark) {
  body {
    color-scheme:dark; background:#161d28; color:#e4ebf6;
    --st-semantic-surface-default:#192230; --st-semantic-surface-subtle:#101824;
    --st-semantic-border-subtle:#3c4a60; --st-semantic-text-primary:#e4ebf6;
    --st-semantic-text-secondary:#b2bfd3; --st-semantic-action-primary:#87afff; --st-semantic-action-primaryText:#102445;
    --st-component-diagramArchimate-businessFill:#483d18; --st-component-diagramArchimate-businessText:#fff6ce;
    --st-component-diagramArchimate-businessIcon:#f6d674; --st-component-diagramArchimate-businessBorder:#c7a341;
    --st-component-diagramScene-labelSurface:#101824;
  }
}
</style>
</head>
<body>
<div id="app">${fallback}</div>
<script defer src="./editor.js"></script>
</body></html>`,
);
