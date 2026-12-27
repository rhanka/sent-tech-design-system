/** Node entry only. No runtime dependencies in the exported document. */
import { controller } from "./controller.js";
import { createHash } from "node:crypto";
import { coverageStyles, prepareLineageCard, prepareLineage, prepareLineageFigure, lineageBytes,
  type LineageSelection, type PreparedLineageFigure } from "@sentropic/diagram-canvas/diagram-render";
import type * as explorer from "@sentropic/diagram-canvas/explorer-bridge";
import { readLineage } from "./read.js";
import { disclosure, esc, reading, record } from "./html.js";
import { ZOOM_STEP_RATIO } from "@sentropic/diagram-canvas/diagramSceneModel";
import { citationViews, type CitationOptions } from "./citations.js";
import type { CitationOwner } from "./evidenceShape.js";
import { delivery } from "./delivery.js";
import { shell, type ShellOptions } from "./shell.js";
export { renderExplorerPage, type ShellOptions } from "./shell.js";
import { stylesheet } from "./style.js";
export { renderHoverCard } from "./html.js";
export { validateExplorerEvidence } from "./evidence.js";
export type { CitationOwner, ExplorerEvidence } from "./evidenceShape.js";

export interface ExplorerOptions extends LineageSelection {
  scope?: string;
  gaps?: unknown;
  gapManifest?: explorer.ExplorerGapManifest;
  format?: "m1"|"m3";
  slot?:string;
  operator?: boolean;
}
// Map keys and unknown properties may contain opaque IDs or untrusted text.
function displayPath(path: string) {
  const parts = path.split("/");
  const safe = [""];
  for (const part of parts.slice(1)) {
    if (!/^(?:entities|lineage|lanes|bands|links|attributes|evidence|sources|bindings|citations|provenance|slideRefs|workbookRefs|href|hover|erd|views|gaps|items|contract|\d+)$/.test(part)) break;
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

export function renderCitationsBlock(document:unknown,owner:CitationOwner,options:CitationOptions={}) {
  const model = readLineage(document,undefined,true);
  const citations = citationViews(model,scopeOf(options.scope),options);
  const html = citations.block(owner,"block");
  return {html,diagnostics:[...model.warnings,...citations.diagnostics]};
}

export function renderEntityCard(document: unknown, entityId: string, options: ExplorerOptions & CitationOptions & { rail?: boolean } = {}) {
  const model = readLineage(document,options.gaps,true,options.gapManifest,options.format);
  const index = model.records.findIndex(e => e.id === entityId);
  const entity = model.records[index];
  if (!entity) return { html: "<p>Entity unavailable</p>", diagnostics: model.warnings };
  const scope = scopeOf(options.scope);
  const drawing = options.format==="m3" || model.manifest.format==="m3"
    ? prepareLineageCard(model.inputSource.source.inspector[index]!.entity,entity.declarations)
    : prepareLineage([{ label: entity.level, groups: [
    { label: entity.band?.label ?? "Ungrouped", cards: [entity] },
  ] }], []);
  const { rail, incidents } = reading({ ...model, records: [entity] },scope,false,false);
  const citations = citationViews(model,scope,options);
  const sources = citations.block({view:"lineage",kind:"entity",id:entityId},entity.key);
  const html = drawing.svg + record(entity,scope+"-","",disclosure(entity.hover)+incidents(entity,true),sources) +
    (options.rail ? rail : "");
  return { html, diagnostics: [...model.warnings,...citations.diagnostics] };
}

function proof(plan:PreparedLineageFigure) {
  const bytes = (s:string)=>({sha256:hash(s),raw:Buffer.byteLength(s)});
  const geometry = bytes(plan.geometry), paint = bytes(plan.paintBytes), hits = bytes(plan.hitBytes);
  const layoutKey = hash(lineageBytes({binding:plan.binding,geometry,paint,hits}));
  return {binding:plan.binding,geometry,paint,hits,layoutKey,counts:plan.counts,
    svg:bytes(plan.svg),frameSvg:bytes(plan.frameSvg)};
}

export function prepareExplorer(document: unknown, options: ExplorerOptions = {}) {
  const { plan } = prepare(document, options);
  return plan;
}

export function prepareExplorerShell(document: unknown, options: ShellOptions = {}) {
  const { plan, model, scope } = prepare(document, {...options,format:"m3"}, options);
  return shell(model,scope,plan,options,displayPath);
}

/** Fragment-free M6 exports. Serve module assets beside the page under their exact names. */
export function renderExplorerDelivery(document:unknown, mode:"preview"|"module", options:Omit<ShellOptions,"control">={}) {
  const settings = {...options,control:true,format:"m3" as const};
  const {plan,model,scope} = prepare(document,settings,settings,true);
  const page = shell(model,scope,plan,settings,displayPath,true);
  return delivery(page,mode);
}

function prepare(document: unknown, options: ExplorerOptions, page?: ShellOptions, compact=false) {
  const requested = options.format ?? (options.collapsedBands || options.collapsedEntities || options.shownLevels ? "m3" : undefined);
  const model = readLineage(document,options.gaps,false,options.gapManifest,requested);
  const {source,joined} = model.inputSource;
  const m3 = model.manifest.format==="m3";
  const scope = scopeOf(options.scope ?? (m3 ? "oe-"+hash(lineageBytes([
    "scope-1",source.document!.id,"LineageFigure",["lineage"],options.slot ?? "0",
  ])).slice(0,48) : undefined));
  const { title, columns, links, records, warnings } = model;
  // The validated join is the sole source of stored evidence. Never pass
  // unknown host option keys through to the lower-level projection API.
  const {collapsedBands,collapsedEntities,shownLevels} = options;
  function prepare(levels:readonly number[]|undefined,indexOnly=false) {
    return prepareLineageFigure(source,{
      ...(collapsedBands ? {collapsedBands} : {}),
      ...(collapsedEntities ? {collapsedEntities} : {}),
      ...(levels ? {shownLevels:levels} : {}),
      ...(joined ? {joined} : {}),
      ...(page?.headerOnly ? {headerOnly:true} : {}),
      omissions:links.map(l=>l.direct.gaps),
    },{scope,indexOnly: !compact && (indexOnly || !!page?.control),locale:page?.locale === "fr" ? "fr" : "en"});
  }
  const figure = m3 ? prepare(shownLevels) : undefined;
  const alternate = figure && model.optional.length && shownLevels===undefined
    ? prepare(model.optional.map(o=>o.level),true) : undefined;
  const drawing = figure ?? prepareLineage(columns,links.map(l => l.direct),scope);
  const manifest = figure ? {...model.manifest,...proof(figure),...(alternate ? {shown:proof(alternate)} : {})} : model.manifest;
  const omitted = figure ? figure.ledger.flatMap((row,i)=>row.disposition==="unrouted" ||
    alternate?.ledger[i]?.disposition==="unrouted" ? [i] : []) : drawing.omitted as number[];
  for (const i of omitted)
    warnings.push({ code:"route-unavailable", severity:"warning", source:"presentation", path: links[i]!.here, message: "Route unavailable. See the link ledger." });
  const { svg, geometry, width, height } = drawing;
  // Keep the checkbox before both sibling containers so the drawing and
  // ledger switch together even in scriptless previews without :has().
  const toggle = alternate ? `<input id="${scope}-extra" type="checkbox"><label for="${scope}-extra">Show ${esc(model.optional.map(o=>o.label).join(", "))}</label>` : "";
  const css = stylesheet(scope,width,height,columns.length,!!model.manifest.contract) + (alternate ? `
#${scope}-extra:not(:checked) ~ * .extra, #${scope}-extra:checked ~ * .base {display:none}
#${scope}-plus:checked ~ .port .extra svg {inline-size:${alternate.width*ZOOM_STEP_RATIO}px;block-size:${alternate.height*ZOOM_STEP_RATIO}px}
` : "");
  const coverageLegend = model.manifest.contract ? Object.entries(coverageStyles).map(([status,{glyph,label}]) =>
    `<span class="${status}">${glyph} ${label}</span>`).join("") : "";
  const revision = "layoutKey" in manifest ? String(manifest.layoutKey) : hash(scope + geometry + JSON.stringify(records.map(r => r.label)));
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
    const drawings = alternate ? '<div class="base">'+drawingSvg+'</div><div class="extra">'+
      alternate.svg+'</div>' : drawingSvg;
    const instructions = options.operator ? `<details class="instructions"><summary>Preview check · synthetic data</summary>
<p>${enhanced ? "Expect JS ready 3. Focus Inspect A, press Escape to dismiss the description, then Enter. Check JS active 1 / Item A. Close Entity records and inspect B. Check JS active 2 / Item B and an open rail. B has no description. Select a card and Return to it." : ""}
${anchors ? "Follow a card to its full record." : "Choose Level 2 and All. Without scripts expect Static only. Activating a card must leave the document in place. Use the index and full records to read details."}
Try Read, Magnify and Fit. Follow links 1, 2 and 4 and open a source. Repeat by touch.
Record the file digest, size, browser, host, date, status changes and errors locally.</p></details>` : "";
    const { levels, size, index, ledger, full } = reading(model,scope,anchors,enhanced,options.operator,figure,alternate);
    const ledgerJump = figure && anchors ? `<a href="#${scope}-ledger">Link ledger</a>` : "";
    const directory = `<h2 id="${scope}-index" tabindex="-1">Entity index</h2>${index}`;
    const diagnostics = warnings.length ? `<details class="warnings"><summary>Warnings (${warnings.length})</summary><ol>${warnings.map(w =>
      `<li>${esc(displayPath(w.path))} · ${esc(w.message)}</li>`).join("")}</ol></details>` : "";
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${enhanced ? '' : "default-src 'none'; "}${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>${css}</style></head>
<body><main id="${scope}" data-revision="${revision}">
<header><div><h1>${esc(title)}</h1><div class="small">${columns.length} levels · ${records.length} entities · ${links.length} links${figure ? " · "+figure.counts.gaps+" coverage records" : ""}</div></div><div role="status">Static only</div></header>
${instructions}
${toggle}<fieldset id="${scope}-levels" tabindex="-1"><legend>${anchors ? "Levels. Jump to an index section." : "Levels. Choose one to filter the index immediately below."}</legend>${levels}
${figure ? ledgerJump : directory}
<fieldset class="scale"><legend>Diagram size</legend>${size}
<div class="port" tabindex="0" role="region" aria-label="Scrollable lineage drawing">${drawings}</div>
<div class="legend"><span><i class="swatch near"></i>Adjacent</span><span><i class="swatch"></i>Distant or same level</span>
<span>Solid · exact or unclassified</span><span><i class="swatch dotted"></i>Partial, candidate or conditional</span>
<span><i class="swatch dashed"></i>Interpreted</span><span>→ Flow</span><span class="error">| Gap | Declared omission</span>
<span class="error">× Marked for removal</span>${coverageLegend}${figure ? "<span>Families · Attribute, concept, data-model, flow, same-as</span><span>Extra space in cards keeps link endpoints apart.</span>" : ""}</div></fieldset>${figure ? directory : ""}</fieldset>
${ledger}${full}${diagnostics}
${scripts}</main></body></html>`;
    return { html, svg: drawingSvg, css, ledger, js, data, mode, sha256: hash(html) };
  }
  return { model, scope, plan:{ render, svg, geometry, warnings, diagnostics:warnings, manifest, figure, alternate, revision, svgSha256: hash(svg), geometrySha256: hash(geometry) } };
}
