/** Node entry only. No runtime dependencies in the exported document. */
import { controller } from "./controller.js";
import { createHash } from "node:crypto";
import { coverageStyles, prepareLineage } from "@sentropic/diagram-canvas/diagram-render";
import type * as explorer from "@sentropic/diagram-canvas/explorer-bridge";
import { readLineage } from "./read.js";
import { disclosure, esc, reading, record } from "./html.js";
import { stylesheet } from "./style.js";
export { renderHoverCard } from "./html.js";

export interface ExplorerOptions {
  scope?: string;
  gaps?: unknown;
  gapManifest?: explorer.ExplorerGapManifest;
  format?: "m1";
  operator?: boolean;
}
// Map keys and unknown properties may contain opaque IDs or untrusted text.
function displayPath(path: string) {
  const parts = path.split("/");
  const safe = [""];
  for (const part of parts.slice(1)) {
    if (!/^(?:entities|lineage|lanes|bands|links|attributes|provenance|slideRefs|workbookRefs|href|hover|erd|views|gaps|items|contract|\d+)$/.test(part)) break;
    safe.push(part);
    if (part === "hover") break;
  }
  return safe.join("/") || "/";
}
function scopeOf(scope = "lineage") {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(scope)) throw new Error("Invalid explorer scope");
  return scope;
}
const hash = (data: string) => createHash("sha256").update(data).digest("hex");

export function renderEntityCard(document: unknown, entityId: string, options: ExplorerOptions & { rail?: boolean } = {}) {
  const model = readLineage(document,options.gaps,true,options.gapManifest);
  const entity = model.records.find(e => e.id === entityId);
  if (!entity) return { html: "<p>Entity unavailable</p>", diagnostics: model.warnings };
  const scope = scopeOf(options.scope);
  const drawing = prepareLineage([{ label: entity.level, groups: [
    { label: entity.band?.label ?? "Ungrouped", cards: [entity] },
  ] }], []);
  const { rail, incidents } = reading({ ...model, records: [entity] },scope,false,false);
  const html = drawing.svg + record(entity,scope+"-","",disclosure(entity.hover)+incidents(entity,true)) +
    (options.rail ? rail : "");
  return { html, diagnostics: model.warnings };
}

export function prepareExplorer(document: unknown, options: ExplorerOptions = {}) {
  const scope = scopeOf(options.scope);
  const model = readLineage(document,options.gaps,false,options.gapManifest);
  const { title, columns, links, records, warnings } = model;
  const drawing = prepareLineage(columns,links.map(l => l.direct),scope);
  for (const i of drawing.omitted)
    warnings.push({ code:"route-unavailable", severity:"warning", source:"presentation", path: links[i]!.here, message: "Route unavailable. See the link ledger." });
  const { svg, geometry, width, height } = drawing;
  const css = stylesheet(scope,width,height,columns.length,!!model.manifest.contract);
  const coverageLegend = model.manifest.contract ? Object.entries(coverageStyles).map(([status,{glyph,label}]) =>
    `<span class="${status}">${glyph} ${label}</span>`).join("") : "";
  const revision = hash(scope + geometry + JSON.stringify(records.map(r => r.label)));
  const policy = "connect-src 'none'; img-src 'none'; font-src 'none'; media-src 'none'; frame-src 'none'; " +
    "worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; script-src-attr 'none'; " +
    "style-src-attr 'none'; style-src 'sha256-" + createHash("sha256").update(css).digest("base64") + "'";

  function render(mode: "static" | "control" | "preview" = "static") {
    const enhanced = mode === "preview";
    const js = enhanced ? controller : "";
    const data = enhanced ? JSON.stringify({ version: "1.0", revision,
      records: records.map(({ key,label }) => ({ key,label })) })
      .replace(/[<>&\u2028\u2029]/g,c => "\\u"+c.charCodeAt(0).toString(16).padStart(4,"0")) : "";
    const scripts = enhanced ? '<script type="application/json">'+data+'</script><script>'+js+'</script>' : "";
    const anchors = mode === "static";
    const drawingSvg = anchors ? svg : drawing.frameSvg;
    const instructions = options.operator ? `<details class="instructions"><summary>Preview check · synthetic data</summary>
<p>${enhanced ? "Expect JS ready 3. Focus Inspect A, press Escape to dismiss the description, then Enter. Check JS active 1 / Item A. Close Entity records and inspect B. Check JS active 2 / Item B and an open rail. B has no description. Select a card and Return to it." : ""}
${anchors ? "Follow a card to its full record." : "Choose Level 2 and All. Without scripts expect Static only. Activating a card must leave the document in place. Use the index and full records to read details."}
Try Read, Magnify and Fit. Follow links 1, 2 and 4 and open a source. Repeat by touch.
Record the file digest, size, browser, host, date, status changes and errors locally.</p></details>` : "";
    const { levels, size, index, ledger, full } = reading(model,scope,anchors,enhanced,options.operator);
    const diagnostics = warnings.length ? `<details class="warnings"><summary>Warnings (${warnings.length})</summary><ol>${warnings.map(w =>
      `<li>${esc(displayPath(w.path))} · ${esc(w.message)}</li>`).join("")}</ol></details>` : "";
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${enhanced ? '' : "default-src 'none'; "}${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>${css}</style></head>
<body><main id="${scope}" data-revision="${revision}">
<header><div><h1>${esc(title)}</h1><div class="small">${columns.length} levels · ${records.length} entities · ${links.length} links</div></div><div role="status">Static only</div></header>
${instructions}
<fieldset id="${scope}-levels" tabindex="-1"><legend>${anchors ? "Levels. Jump to an index section." : "Levels. Choose one to filter the index immediately below."}</legend>${levels}
<h2 id="${scope}-index" tabindex="-1">Entity index</h2>${index}
<fieldset class="scale"><legend>Diagram size</legend>${size}
<div class="port" tabindex="0" role="region" aria-label="Scrollable lineage drawing">${drawingSvg}</div>
<div class="legend"><span><i class="swatch near"></i>Adjacent</span><span><i class="swatch"></i>Distant or same level</span>
<span>Solid · exact or unclassified</span><span><i class="swatch dotted"></i>Partial, candidate or conditional</span>
<span><i class="swatch dashed"></i>Interpreted</span><span>→ Flow</span><span class="error">| Gap | Declared omission</span>
<span class="error">× Marked for removal</span>${coverageLegend}</div></fieldset></fieldset>
${ledger}${full}${diagnostics}
${scripts}</main></body></html>`;
    return { html, svg: drawingSvg, css, ledger, js, data, mode, sha256: hash(html) };
  }
  return { render, svg, geometry, warnings, diagnostics:warnings, manifest:model.manifest, revision, svgSha256: hash(svg), geometrySha256: hash(geometry) };
}
