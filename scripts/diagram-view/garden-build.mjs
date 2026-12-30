import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const text = path => readFileSync(path, "utf8");

export async function buildGarden(out, options) {
  mkdirSync(out, { recursive: true });
  const { outputFiles } = await build({
    stdin: { resolveDir: import.meta.dirname, contents: `
      import { gardenProject, gardenView } from "./garden.ts";
      import { planView, serializeView, sourceForView } from "@sentropic/diagram-canvas/views";
      export async function preview(locale, title, width) {
        const scene = sourceForView(gardenProject(locale), gardenView);
        const authored = { ...scene.authored, choice: { ...scene.authored.choice, editorRendering: true } };
        return serializeView(await planView({ ...scene, authored }, {
          locale, title, prefix: "preview-" + width + "-", containerWidth: width,
        }));
      }
    ` },
    bundle: true, platform: "node", format: "esm", write: false,
  });
  const { preview } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
  const result = await build({
    ...options(false), minify: true,
    stdin: { resolveDir: import.meta.dirname, contents: 'import "./garden-page.js";' },
  });
  const fontPath = process.env.INTER_FONT ?? require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
  const font = readFileSync(fontPath).toString("base64");
  const fontLicense = text(process.env.INTER_FONT_LICENSE ?? resolve(fontPath, "../../LICENSE"));
  const css = [
    `/*! ${fontLicense.replaceAll("*/", "* /")} */`,
    text("packages/themes/css/sent-tech.css"),
    text("packages/diagram-canvas/contracts/host.css").replace('@import "./bpmn.css";', text("packages/diagram-canvas/contracts/bpmn.css")),
    text("packages/diagram-canvas/contracts/controls.css"),
    text(resolve(import.meta.dirname, "editor-page.css")).replace("./inter.woff2", `data:font/woff2;base64,${font}`),
    `header { position: sticky; top: 0; z-index: 2; flex-wrap: nowrap; padding: 8px 0;
       background: var(--st-semantic-surface-default) }
     .notice { margin: 0; font-size: .875rem }
     .garden-preview { margin: 0 16px; }
     .garden-preview-title { font-size: 1rem; margin: 0 0 8px; }
     .garden-preview .st-diagramView-stage { max-height: none; }
     .garden-preview :is(.garden-preview-phone, [data-toggle]) { display: none; }
     @media (max-width: 600px) {
       body { padding-block-start: 0; }
       .garden-preview .garden-preview-phone { display: block; }
       .garden-preview .garden-preview-wide { display: none; }
     }
     @media print { header { display: flex; position: static } header button { display: none } }`,
  ].join("\n");
  const script = JSON.stringify(result.outputFiles[0].text).replaceAll("<", "\\u003c");
  for (const lang of ["fr", "en"]) {
    const fr = lang === "fr", title = fr ? "Jardin partagé" : "Shared garden";
    const notice = fr ? "Exemple : rien ici n'est réel et rien n'est envoyé" : "Example: nothing here is real and nothing is sent";
    writeFileSync(resolve(out, fr ? "index.html" : "garden-en.html"), `<!doctype html>
<html lang="${lang}" data-st-theme="sent-tech" data-color-mode="light">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="icon" href="data:,">
<style>${css}</style>
<header><p class="notice">${notice}</p></header>
<main data-title="${title}">
  <figure class="st-diagramView garden-preview">
    <figcaption class="garden-preview-title">${title}</figcaption>
    <div class="st-diagramView-stage garden-preview-phone">${await preview(lang, title, 358)}</div>
    <div class="st-diagramView-stage garden-preview-wide">${await preview(lang, title, 1280)}</div>
  </figure>
</main>
<footer>${fr ? "Les modifications restent dans cette page." : "Changes stay on this page."}</footer>
<script id="garden-editor" type="application/json">${script}</script>
<script>
  requestAnimationFrame(() => requestAnimationFrame(() => {
    performance.mark("garden-editor-script-start");
    const source = document.getElementById("garden-editor");
    const script = document.createElement("script");
    script.textContent = JSON.parse(source.textContent);
    source.replaceWith(script);
  }));
</script>
</html>`);
  }
}
