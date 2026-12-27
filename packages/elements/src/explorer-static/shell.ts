import type * as explorer from "@sentropic/diagram-canvas/explorer-bridge";
import { createHash } from "node:crypto";
import { searchExplorerEntities, type ExplorerTreeNode } from "@sentropic/diagram-canvas";
import { buildLineageTree, coverageLabel, coverageStyles } from "@sentropic/diagram-canvas/diagram-render";
import type { ExplorerOptions, prepareExplorer } from "./index.js";
import { esc } from "./html.js";
import type { ExplorerManifest, Reader, Warning } from "./read.js";
import { citationViews, type CitationOptions } from "./citations.js";
import { recordViews } from "./shellRecords.js";
import { shellStyle, instanceStyle } from "./shellStyle.js";

export interface ShellOptions extends Omit<ExplorerOptions,"operator"|"format">, CitationOptions {
  /** Opaque frame baseline. No fragments or simulated card buttons. */
  control?: boolean;
  headerOnly?: boolean;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  selection?: {entityId:string};
  /** Optional build-time query. The complete index always remains available. */
  query?: string;
}

const warnings:Record<Warning["code"],string> = {
  "bad-document":"Document illisible", "unknown-contract-major":"Version non prise en charge",
  "invalid-shape":"Format incorrect", "limit-exceeded":"Limite dépassée",
  "missing-lineage":"Lignage absent", "duplicate-id":"Identifiant en double",
  "unknown-lane":"Entité sans groupe ou niveau inconnu", "unsupported-band":"Groupe non pris en charge",
  "dangling-end":"Lien non résolu", "field-dock":"Vérifier le champ du lien",
  "group-depth":"Champs imbriqués présentés à plat", "unsupported-layout":"Disposition non prise en charge",
  "bad-gap":"Écart non valide", "gap-revision":"La version des écarts ne correspond pas",
  "route-unavailable":"Tracé indisponible. Consulter les liens.", "link-blocked":"Lien bloqué. Vérifier la source.",
  "hover-invalid":"Description non valide", "hover-trimmed":"Description abrégée",
  "contract-hover-oversize":"Description trop longue", "ambiguous-hover":"Description ambiguë",
  "contract-dangling-ref":"Référence inconnue", "ownership-conflict":"Appartenance incohérente",
  "hierarchy-cycle":"Cycle dans la hiérarchie",
};

export function shell(model:Reader,scope:string,plan:ReturnType<typeof prepareExplorer>,options:ShellOptions,
  displayPath:(path:string)=>string, compact=false) {
  const {records,links,lanes,optional} = model;
  const {figure,alternate} = plan;
  const citations = citationViews(model,scope,options);
  const locale = options.locale==="fr" ? "fr" : "en";
  const t = (en:string,fr:string) => locale==="fr" ? fr : en;
  const title = model.inputSource.source.document?.title || t("Unreadable lineage","Lignage illisible");
  const mode = options.control ? "control" as const : "static" as const;
  const prefix = scope+"-";
  const canDraw = !!figure && !!lanes.length && !!records.length;
  const jump = (to:string,label:string) => {
    if (to==="levels" && (!canDraw || options.control)) return "";
    if (compact && /^e\d+$/.test(to))
      return `<span class="plain">${esc(label)}</span><button hidden data-key="${to}">${esc(label)}</button>`;
    return options.control ? esc(label) : `<a href="#${prefix}${to}">${esc(label)}</a>`;
  };
  const heading = (id:string,label:string) => `<h2 id="${prefix}${id}" tabindex="-1">${esc(label)}</h2>`;
  const { entry, name, inspector, ledger, full, back, bandNote } = recordViews(model,locale,jump,citations,figure,alternate,compact ? scope : undefined);
  const recordsHTML = full(prefix);
  const diagnostics = [...plan.diagnostics,...citations.diagnostics];
  const tree = buildLineageTree(model.inputSource.source,t("Ungrouped","Sans groupe"));
  const byId = new Map(records.map(e=>[e.id,e]));
  const query = options.query?.trim() ?? "";
  const matches = searchExplorerEntities(tree.entries,query);
  const results = query ? `<section class="results"><h2>${t("Results","Résultats")} · ${esc(query)} (${matches.entries.length}/${matches.total})</h2><ol>`+
    matches.entries.map(row=>`<li>${name(byId.get(row.entityId)!)} · ${esc(row.path.join(" / "))}</li>`).join("")+"</ol></section>" : "";
  const labels = {index:t("Entity index","Index des entités"),draw:t("Lineage","Lignage"),
    ledger:t("Link ledger","Registre des liens"),records:t("Full records","Fiches complètes")};
  const all = t("All","Tous");
  const radio = (group:string,key:string,label:string,checked=false) =>
    `<input type="radio" name="${prefix}${group}" id="${prefix}${key}"${checked ? " checked" : ""}><label for="${prefix}${key}">${esc(label)}</label>`;
  const controls = options.control ? radio("level","all",all,true)+tree.nodes.map((node,i)=>radio("level","pick-"+i,node.label)).join("") :
    `<nav aria-label="${t("Levels","Niveaux")}"><ol><li>${jump("index",all)}</li>${tree.nodes.map((node,i)=>`<li>${jump("level-"+i,node.label)}</li>`).join("")}</ol></nav>`;
  const groupName = (node:ExplorerTreeNode) => esc(node.label)+" ("+node.count+")";
  function list(nodes:readonly ExplorerTreeNode[],rail:boolean):string {
    if (!nodes.length) return "";
    return "<ol>"+nodes.map(n=>{
      if (n.entityId!==undefined) {
        const e = byId.get(n.entityId)!;
        return rail ? `<li>${name(e)}</li>` : entry(e);
      }
      const body = list(n.children ?? [],rail);
      return rail ? `<li><details><summary>${groupName(n)}</summary>${body}</details></li>` :
        `<li><strong>${groupName(n)}</strong>${bandNote(n.id)}${body}</li>`;
    }).join("")+"</ol>";
  }
  const laneDetails = model.inputSource.source.document?.lineage?.lanes.map(l=>l.detail ? "<p>"+esc(l.detail)+"</p>" : "");
  const sections = tree.nodes.map((n,i)=>`<section class="level-${i}"><h3 id="${prefix}level-${i}" tabindex="-1">${groupName(n)}</h3>`+
    (laneDetails?.[i] ?? "")+
    (list(n.children ?? [],false)+(n.count ? "" : `<p>${t("Empty level","Niveau vide")}</p>`))+(options.control ? "" : back)+"</section>").join("");
  const levels = `<fieldset id="${prefix}levels" tabindex="-1"><legend>${options.control ?
    t("Levels · filter the index below","Niveaux · filtrer l’index ci-dessous") : t("Jump to a level","Accéder à un niveau")}</legend>${controls}`+
    heading("index",labels.index)+`<div class="index"><div class="levels">${sections}</div></div>`;
  const rail = (side:string,label:string,closed:boolean|undefined,content:string)=>
    `<details class="rail ${side}"${closed ? "" : " open"}><summary>${label}</summary><div>${content}</div></details>`;
  const left = rail("left",t("Directory","Répertoire"),options.leftCollapsed,
    `<nav aria-label="${t("Directory","Répertoire")}">${list(tree.nodes,true)}</nav>`);
  const selected = options.selection ? byId.get(options.selection.entityId) : records[0];
  if (options.selection && !selected) throw new Error("Unknown selected entity");
  const panels = compact ? `<button hidden class="return">${t("Return","Retour")}</button>`+
    records.map(e=>inspector(e,true)).join("") : "";
  const right = rail("right",t("Inspector","Inspecteur"),options.rightCollapsed,
    panels+(selected ? inspector(selected) : "")+`<details><summary>${labels.records} (${records.length})</summary><ol>`+
    records.map(e=>`<li>${name(e)}</li>`).join("")+"</ol></details>");
  const legend = `<div class="legend"><span><i class="swatch near"></i>${t("Adjacent","Adjacent")}</span>`+
    `<span><i class="swatch"></i>${t("Distant or same level","Distant ou même niveau")}</span>`+
    `<span>${t("Solid · exact or unclassified","Continu · exact ou non classé")}</span>`+
    `<span><i class="swatch dotted"></i>${t("Partial, candidate or conditional","Partiel, candidat ou conditionnel")}</span>`+
    `<span><i class="swatch dashed"></i>${t("Interpreted","Interprété")}</span>`+
    `<span>${t("Attribute, concept, data model, → flow, same as","Attribut, concept, modèle de données, → flux, équivalence")}</span>`+
    `<span class="error">─┤ ${t("Gap","Écart")} ├─</span><span class="error">× ${t("Marked for removal","À supprimer")}</span>`+
    (Object.keys(coverageStyles) as (keyof typeof coverageStyles)[]).map(status=>
      `<span class="${status}">${coverageStyles[status].glyph} ${coverageLabel(status,locale)}</span>`).join("")+"</div>";
  const size = radio("scale","fit",t("Fit","Ajuster"))+radio("scale","read",t("Read","Lire"),true)+radio("scale","plus",t("Magnify","Agrandir"));
  const drawingFor = (f:NonNullable<typeof figure>)=>compact ? f.frameSvg : f.svg;
  const svg = figure ? (alternate ? `<div class="base">${drawingFor(figure)}</div><div class="extra">${drawingFor(alternate)}</div>` : drawingFor(figure)) : "";
  const toggle = alternate ? `<input id="${prefix}extra" type="checkbox"><label for="${prefix}extra">${t("Show","Afficher")} ${esc(optional.map(o=>o.label).join(", "))}</label>` : "";
  const zoom = compact ? `<span hidden class="zoom"><button class="out" aria-label="${t("Zoom out","Réduire")}">−</button> <b>100%</b> <button class="in" aria-label="${t("Zoom in","Agrandir")}">+</button></span>` : "";
  const drawing = `<fieldset class="scale"><legend>${t("Diagram size","Taille du diagramme")}</legend>${size}${zoom}`+
    `<div class="port" tabindex="0" role="region" aria-label="${t("Scrollable lineage drawing","Diagramme de lignage défilant")}">${svg}</div>${legend}</fieldset>`;
  const warningsBlock = diagnostics.length ? `<details class="warnings"><summary>${t("Warnings","Avertissements")} (${diagnostics.length})</summary><ol>`+
    diagnostics.map(w=>`<li>${esc(displayPath(w.path))} · ${esc(t(w.message,warnings[w.code]))}</li>`).join("")+"</ol></details>" : "";
  const totals = `${lanes.length} ${t("levels","niveaux")} · ${records.length} ${t("entities","entités")} · ${links.length} ${t("links","liens")} · ${figure?.counts.gaps ?? 0} ${t("coverage records","observations de couverture")}`;
  const jumps = options.control ? "" : `<nav aria-label="${t("Jump to","Accès rapide")}">`+
    Object.entries(labels).filter(([key])=>canDraw || key!=="index").map(([key,label])=>jump(key,label)).join("")+"</nav>";
  const workspace = canDraw ? levels+`<div class="workspace">${left}${right}${drawing}</div></fieldset>` :
    `<p>${t("No lineage drawing available.","Aucun diagramme de lignage disponible.")}</p>`;
  const revision = citations.sha256 ? createHash("sha256").update(plan.revision+citations.sha256).digest("hex") : plan.revision;
  const cardKeys = (state:typeof figure)=>new Set(compact ? state?.stream.wrappers.map(g=>g.record) : []);
  const base = cardKeys(figure), extra = cardKeys(alternate);
  const rows = compact ? tree.entries.map(row=>{
    const entity=byId.get(row.entityId)!;
    return {key:entity.key,label:entity.label,haystack:row.haystack,tip:!!entity.hover,base:base.has(entity.key),extra:extra.has(entity.key)};
  }) : [];
  const tools = compact && canDraw ? `<div class="tools" hidden><label>${t("Search","Recherche")} <input type="search" placeholder="Ctrl / ⌘ K"></label><span class="total"></span><div class="hits">`+
    rows.map(row=>`<button hidden data-key="${row.key}">${esc(row.label)}</button>`).join("")+"</div></div>" : "";
  const status = compact && canDraw ? `<div role="status">${t("Static only","Lecture seule")}</div>` : "";
  const body = `<section class="oe" lang="${locale}" id="${scope}" aria-labelledby="${prefix}title" data-revision="${revision}">`+
    `<header><h1 id="${prefix}title">${esc(title)}</h1><div${compact ? "" : ' role="status"'}>${totals}</div>${status}${jumps}${warningsBlock}</header>`+
    tools+results+heading("draw",labels.draw)+toggle+workspace+
    `<section class="ledger">${heading("ledger",labels.ledger+" ("+links.length+")")}${ledger}</section>`+
    `<section class="records">${heading("records",labels.records+" ("+records.length+")")}${recordsHTML}</section>`;
  const part = {html:body+"</section>",scope,locale,title,mode,ledger,svg:canDraw ? svg : "",
    css:instanceStyle(scope,tree.nodes.length,figure,alternate,!!options.control)};
  const issues:explorer.ExplorerDiagnostic[] = diagnostics;
  const manifest:ExplorerManifest = citations.sha256 ? {...plan.manifest,evidenceSha256:citations.sha256} : plan.manifest;
  return {...plan,interaction:compact ? {body,rows} : undefined,manifest,revision,diagnostics:issues,warnings:issues,tree,matches,part,render:()=>renderExplorerPage([part])};
}

interface Part {
  html:string; scope:string; locale:string; title:string; mode:"static"|"control"; ledger:string; svg:string; css:string;
}

/** Compose trusted, generated parts with a single style hash and main landmark. */
export function renderExplorerPage(parts:readonly Part[]) {
  const first = parts[0];
  if (!first || new Set(parts.map(p=>p.scope)).size!==parts.length || parts.some(p=>p.mode!==first.mode))
    throw new Error("Supply distinct explorer scopes and one delivery mode");
  const css = shellStyle+parts.map(p=>p.css).join("");
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src 'sha256-"+
    createHash("sha256").update(css).digest("base64")+"'";
  const html = `<!doctype html><html lang="${first.locale}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`+
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(first.title)}</title><style>${css}</style></head>`+
    `<body><main>${parts.map(p=>p.html).join("")}</main></body></html>`;
  return {html,css,mode:first.mode,js:"",data:"",sha256:createHash("sha256").update(html).digest("hex")};
}
