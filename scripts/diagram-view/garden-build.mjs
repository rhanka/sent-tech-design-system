import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const text = path => readFileSync(path, "utf8");

export async function buildGarden(out, options) {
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
     header button { min-height: 44px; font: inherit; padding: 0 12px; white-space: nowrap;
       border: 1px solid var(--st-semantic-border-strong);
       border-radius: var(--st-radius-sm, 4px); background: var(--st-semantic-surface-default); color: inherit }
     .notice { margin: 0; font-size: .875rem }
     @media (max-width: 600px) { body { padding-block-start: 0 } }
     @media print { header { display: flex; position: static } header button { display: none } }`,
  ].join("\n");
  const script = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
  mkdirSync(out, { recursive: true });
  for (const lang of ["fr", "en"]) {
    const fr = lang === "fr", title = fr ? "Jardin partagé" : "Shared garden";
    const notice = fr ? "Exemple : rien ici n'est réel et rien n'est envoyé" : "Example: nothing here is real and nothing is sent";
    writeFileSync(resolve(out, fr ? "index.html" : "garden-en.html"), `<!doctype html>
<html lang="${lang}" data-st-theme="sent-tech" data-color-mode="light">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="icon" href="data:,">
<style>${css}</style>
<header><p class="notice">${notice}</p><button type="button" aria-pressed="false">${fr ? "Mode sombre" : "Dark mode"}</button></header>
<main data-title="${title}"></main>
<footer>${fr ? "Les modifications restent dans cette page." : "Changes stay on this page."}</footer>
<script>${script}</script>
</html>`);
  }
}
