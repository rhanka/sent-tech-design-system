// Human observations for the step 1 comparison. Review these again if the pack or deployment changes.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "../src/lib/studio/manifest.json" with { type: "json" };

const dir = process.argv[2] ?? process.env.STUDIO_COMPARE_DIR;
assert(dir, "Pass the directory written by studio-compare.mjs");
const views = {
  graph: "Graph", search: "Search", reconciliation: "Reconciliation", inspector: "Inspector", citations: "Citations",
};
const gaps = [
  ["Workspace", "Opens on Knowledge graph with product chrome and a three-way switch.",
    "Opens on Reconciliation. The docs header names the dataset, marks it read only and adds a framework switch. Button labels, font weight, panel widths, padding and control order differ."],
  ["Graph data", "1,983 nodes, 3,693 edges, 122 communities and four domains.",
    "Counts and domain membership agree. The rail shows community count in its heading and omits the total type badge. No timeline appears for this graph."],
  ["Renderer", "WebGL2 unavailable. The two connected canvases each contained a single pixel value. Review labels appeared as HTML over a blank canvas.",
    "Canvas2D painted both views at both widths. The badge reports the active renderer at bottom right. No visual baseline for live node positions, edges or highlights in this browser. GPU rendering remains unverified."],
  ["Graph controls", "Reset, gear, visibility icons, chevrons, compact badges, Group all and Ungroup all.",
    "Fit and Graph settings use text buttons. Visibility is in each row menu. Reset visibility and weak links are under Options. Group controls use a toggle. Long names wrap. Category colors use DS tokens."],
  ["Search", "Full-width query, Retrieve and an explanation of the missing index and offline algorithm.",
    "Keeps the two rails. A status and a suggestion to filter by name replace the unavailable controls. Ranked retrieval needs a host index. Neither side can answer a query with this bundle."],
  ["Review queue", "31 candidates checked. Type groups collapsed. Explicit stale status and a union graph.",
    "Same 31 rows. Groups start open, with no rows checked and the Billy pair active. Select visible previews the union. A stale warning appears only for stale data."],
  ["Comparison", "Compact endpoint labels, a percentage, collapsible reasons and evidence, bulk and single decisions.",
    "Pinned pair, descriptions, decimal score, reasons and evidence identifiers in an expanded list. No accept, reject, history or write controls in this read-only step."],
  ["Entity filter", "Four Bunny matches grouped by type below the community list.",
    "Four matches in a flat alphabetical list. Communities collapse on query. The graph count stays global and the result count appears on Entities."],
  ["Inspector", "Types, communities and entities have separate sections. Bunny has two relations and one citation, both sections initially collapsed.",
    "Selection summary and chips with one focused detail. Same alias, description, file, two relations and one citation. Citations come first and both sections open by default. Metadata is inline."],
  ["Citations", "Document disclosure and Voir la source. The viewer shows the quote, a link and a 404 for the missing file.",
    "View passage opens the #480 viewer with the same file, section and quote. It highlights the excerpt and states that the original is unavailable. No broken link or remote lookup. No original PDF to qualify here."],
  ["390 px", "Menu and vertically stacked rails. The graph sits below the community list. The inspector and citation frame also require scrolling.",
    "Persistent view buttons and named drawers keep the canvas in reach. The framework toolbar takes extra height. Resizing retains zoom, so peripheral nodes can leave the viewport until Fit is used."],
  ["Dark preference", "The live viewer stays light for all five views. Its body background remains rgb(248, 250, 252).",
    "The DS follows the selected theme, including the graph, drawer and citation body. The dark comparison shows the actual response to a dark preference on each side."],
];
const modes = [[1440, "light"], [1440, "dark"], [390, "light"], [390, "dark"]];
function shot(side, view, width, mode) {
  const file = [side, view, width, mode].join("-") + ".png";
  const data = readFileSync(join(dir, file));
  const height = width === 390 ? 844 : 960;
  assert.equal(data.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(data.readUInt32BE(16), width);
  assert.equal(data.readUInt32BE(20), height);
  const title = side === "live" ? "Live Engram" : "DS · Svelte";
  return `<figure><figcaption>${title}</figcaption><a href="${file}">
    <img loading="lazy" src="${file}" alt="${title}, ${views[view]}, ${width} px, ${mode} preference"
      width="${width}" height="${height}"></a></figure>`;
}
const sections = Object.entries(views).map(([key, title]) => `
  <section id="${key}"><h2>${title} <a href="#top">↑</a></h2>
  ${modes.map(([width, mode]) => `<article data-mode="${width}-${mode}">
    <h3>${width} × ${width === 390 ? 844 : 960} · ${mode} preference</h3>
    <div class="pair">${shot("live", key, width, mode)}${shot("ds", key, width, mode)}</div></article>`).join("")}
  </section>`).join("");
writeFileSync(join(dir, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ontology Studio · Mystery Sagas comparison</title>
<style>
*{box-sizing:border-box}html{scroll-padding-top:6rem}body{margin:auto;padding:0 3vw 3rem;max-width:1960px;background:#f4f6fa;color:#152137;font:16px/1.55 system-ui,sans-serif}
header{padding:3rem 0 1rem}header p{max-width:85ch}small,figcaption,h3{font-size:.84rem;letter-spacing:.06em;text-transform:uppercase;font-weight:650;color:#40536b}
h1{font-size:clamp(2rem,4vw,4.2rem);line-height:1.1;margin:.5rem 0 1rem;letter-spacing:-.04em}
h2{font-size:1.7rem;margin:2rem 0 .5rem}h2 a{font-size:1rem}a{color:#005c96;text-underline-offset:.2em}
nav{display:flex;flex-wrap:wrap;gap:.4rem 1rem;position:sticky;top:0;align-items:center;background:#fff;padding:1rem;border-block:1px solid #c5d1de}
select{font:inherit;padding:.2rem}label{margin-left:auto}code{overflow-wrap:anywhere}.table{overflow:auto}
table{background:white;border-collapse:collapse;width:100%;min-width:48rem;text-align:left;font-size:.94rem}
th,td{padding:.8rem;vertical-align:top;border-bottom:1px solid #d6dfeb}thead{color:white;background:#173455}
tbody th{width:14%}td:first-of-type{width:36%}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
figure{margin:0}figcaption{margin-bottom:.4rem}img{display:block;width:100%;height:auto;border:1px solid #c5d1de}
article{padding:.5rem 0 1.5rem;border-top:1px solid #c5d1de}article[data-mode^="390"] .pair{max-width:796px}
@media(max-width:640px){nav{position:static}label{margin:0}.pair{gap:.4rem}}
</style>
<header id="top"><small>Design system / Studio migration · Step 1</small>
<h1>Mystery Sagas</h1>
<p>Five views, two widths and two color preferences. The 20 pairs compare the
<a href="https://mystery-saga.sent-tech.ca/studio/index.html">live Studio</a> with the Svelte showcase.
Choose a viewport below or open any image at full size.</p>
<p><b>Public pack</b> · ${manifest.tag} · <code>${manifest.revision}</code></p>
<p>Chromium via CDP 9333, one temporary tab, reduced motion. Each pair starts at desktop width and resizes to mobile.
Mobile captures scroll to the relevant panel or open its drawer. The DS routes ran in a static SvelteKit build with the docs theme and English locale.
The surrounding site navigation was outside this build. Vue and Preact were checked separately against the same pack.</p></header>
<nav><a href="#gaps">Parity table</a>
${Object.entries(views).map(([k, v]) => `<a href="#${k}">${v}</a>`).join("")}
<label>Show <select><option value="">All 20 pairs</option>
${modes.map(([w,m]) => `<option value="${w}-${m}">${w} · ${m}</option>`).join("")}</select></label></nav>
<h2 id="gaps">Parity table</h2><div class="table"><table>
<thead><tr><th>Area</th><th>Live Engram</th><th>DS observations and gaps</th></tr></thead>
<tbody>${gaps.map(([area,live,ds]) => `<tr><th scope="row">${area}</th><td>${live}</td><td>${ds}</td></tr>`).join("")}</tbody>
</table></div>${sections}
<script>document.querySelector("select").onchange=function(){
  for(const el of document.querySelectorAll("article"))el.hidden=!!this.value&&el.dataset.mode!==this.value
}</script></html>`);
