// Run after building diagram-core and diagram-canvas. No server or network
// is needed to open the resulting page, including the editor and its CSS.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "@sentropic/diagram-canvas/views";

const require = createRequire(import.meta.url);
const out = resolve(process.argv[2] ?? "tmp/diagram-gallery");
const source = path => readFileSync(path, "utf8");
const inter = require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
const font = readFileSync(inter).toString("base64");
const options = {
  bundle: true,
  write: false, format: "iife", target: "es2022", minify: true,
  jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
};
const css = [
  `@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}`,
  source("packages/themes/css/sent-tech.css"),
  source("packages/components-preact/src/styles.css"),
  source("packages/diagram-canvas/contracts/host.css").replace('@import "./bpmn.css";', source("packages/diagram-canvas/contracts/bpmn.css")),
  source("packages/diagram-canvas/contracts/controls.css"),
  source(resolve(import.meta.dirname, "gallery.css")),
].join("\n");
mkdirSync(out, { recursive: true });
async function page(file, title, entry, define = {}) {
  const { outputFiles } = await build({ ...options, entryPoints: [resolve(import.meta.dirname, entry)], define: { ...options.define, ...define } });
  writeFileSync(resolve(out, file), `<!doctype html>
<html lang="fr" data-st-theme="sent-tech" data-color-mode="light">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Bibliothèque du quartier</title>
<style>${css}</style></head>
<body><script>${outputFiles[0].text.replace(/<\/script/gi, "<\\/script")}</script></body></html>`);
}
await page("index.html", "Galerie de diagrammes", "gallery.jsx");

// An optional old canvas dist gives the actual pre-release layouts. Otherwise
// isolate the camera change by using the former unscaled intrinsic SVG size.
const previous = process.argv[3] ? await import(pathToFileURL(resolve(process.argv[3], "views/index.js")).href) : current;
const samples = [];
for (const [name, notation, layout] of [
  ["Simple", "simple", "architecture"], ["ArchiMate", "archimate", "architecture"],
  ["Flux", "simple", "workflow"], ["Atlas", "atlas", "architecture"],
]) {
  const flow = layout === "workflow", atlas = notation === "atlas";
  const cards = [
    { id: "desk", type: flow ? "user-task" : "actor", title: flow ? "Choisir" : "Bibliothèque",
      ...(!flow && { kicker: "Équipe", subtitle: "Choix des livres" }),
      ...(atlas && { pins: { anatomy: "v1" }, marker: { kind: "icon", name: "people" } }) },
    ...(!atlas ? [{ id: "partner", type: flow ? "task" : "role", title: flow ? "Réserver" : "Éditeur",
      ...(!flow && { kicker: "Partenaire", subtitle: "Envoi des titres" }) }] : []),
  ];
  const graph = { cards, links: atlas ? [] : [{ id: "order", from: "desk", to: "partner", type: "flow" }] };
  const pair = [];
  for (const renderer of [previous, current]) {
    const plan = await renderer.planView(graph, { title: name, locale: "fr", prefix: name + pair.length, layout, notation });
    if (!pair.length && previous === current) Object.assign(plan.root.attrs, { width: plan.width, height: plan.height });
    pair.push(renderer.serializeView(plan));
  }
  samples.push({ name, pair });
}
await page("tailles.html", "Taille des cartes", "comparison.jsx", { samples: JSON.stringify(samples) });
