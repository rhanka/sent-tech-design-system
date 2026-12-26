import { coverageStyles } from "@sentropic/diagram-canvas/diagram-render";
import type { PreparedLineageFigure } from "@sentropic/diagram-canvas/diagram-render";
import type { ExplorerGap } from "@sentropic/diagram-canvas/explorer-bridge";
import type { HoverPayload } from "@sentropic/diagram-canvas";
import { readHover, type Reader } from "./read.js";

type RecordRow = Reader["records"][number];
type Link = Reader["links"][number];
export const esc = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");

export function properties(rows: HoverPayload["properties"]) {
  return rows.length ? `<dl>${rows.map(p => `<dt>${esc(p.label)}</dt><dd>${esc(p.value)}</dd>`).join("")}</dl>` : "";
}
export function description(h: HoverPayload, truncated = "truncated") {
  const mark = h.truncated ? '…<span class="sr"> '+esc(truncated)+'</span>' : "";
  return `<div class="hover"><strong>${esc(h.title)}${h.excerpt ? "" : mark}</strong>` +
    (h.excerpt ? `<p>${esc(h.excerpt)}${mark}</p>` : "") + properties(h.properties) +
    (h.provenance ? `<footer>${esc(h.provenance)}</footer>` : "") + "</div>";
}
export function disclosure(h?: HoverPayload) {
  return h ? `<details><summary>Description</summary>${description(h)}</details>` : "";
}
export function renderHoverCard(payload: unknown) {
  const diagnostics: string[] = [];
  const html = disclosure(readHover(payload, (_, m) => diagnostics.push(m)));
  return { html, diagnostics };
}
function sources(items: string[]) {
  return items.length ? `<details open><summary>Sources (${items.length})</summary><ol>${items.map(s =>
    `<li>${esc(s)}</li>`).join("")}</ol></details>` : "";
}
function coverage(rows: ExplorerGap[]) {
  if (!rows.length) return "";
  return '<div class="coverage"><b>Coverage ('+rows.length+')</b><ol>'+rows.map(gap => {
    const { glyph, label } = coverageStyles[gap.status];
    const levels = gap.fromLevel === gap.toLevel ? "Within level "+gap.fromLevel : "Level "+gap.fromLevel+" → "+gap.toLevel;
    const evidence = [gap.sourceRegistry,gap.sourceRef].filter(Boolean).join(" · ");
    const detail = [levels,gap.scope,gap.basis,evidence || (gap.status === "source-gap" ? "Source unspecified" : "")];
    return `<li><strong class="${gap.status}">${glyph} ${label}</strong> · ${esc(detail.filter(Boolean).join(" · "))}</li>`;
  }).join("")+"</ol></div>";
}
function facts(e: RecordRow, citations?:string) {
  return `<p>${esc([e.level,e.band?.label,e.kind,e.detail].filter(Boolean).join(" · "))}</p>` +
    properties(e.properties) + coverage(e.declarations) + (citations ?? sources(e.sources));
}

export function record(e: RecordRow, prefix: string, back: string, incidents: string, citations?:string) {
  const fields = e.fields.filter(f => !f.group);
  const rows = e.fields.map(f => f.group
    ? `<tr><th class="group" colspan="3">${esc(f.name)} (${f.count})</th></tr>`
    : `<tr><th scope="row">${esc(f.name)}${f.detail ? "<br>"+esc(f.detail) : ""}</th><td>${esc(f.type)}</td><td>${f.badges.join(" ")}</td></tr>`);
  const table = rows.length ? `<table><caption>${esc(e.label)} · ${fields.length} fields</caption>` +
    `<thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Keys</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
    : "<p>No fields</p>";
  return `<article><h3 id="${prefix}${e.key}" tabindex="-1">${esc(e.label)}</h3>${facts(e,citations)}${incidents}${table}${back}</article>`;
}

export function reading(model: Reader, scope: string, anchors: boolean, enhanced: boolean, operator = false, figure?:PreparedLineageFigure, alternate?:PreparedLineageFigure) {
  const { lanes, records, links } = model;
  const prefix = scope+"-";
  const jump = (to: string, label: string) => anchors ? `<a href="#${prefix}${to}">${label}</a>` : label;
  const endpoint = (e?: RecordRow, field = "") => e
    ? jump(e.key, esc([e.label,e.level,field].filter(Boolean).join(" · "))) : "Unresolved";
  function statement(l: Link) {
    const gaps = l.direct.gaps.map(i => `<strong class="error">Gap at ${esc(lanes[i]!.label)} · ${esc(l.omissions.get(i)!)}</strong>`);
    return [esc(l.status), l.direct.match, l.family, ...gaps,
      l.direct.remove ? '<strong class="error">× Marked for removal</strong>' : ""].filter(Boolean).join(" · ");
  }
  function summary(plan:PreparedLineageFigure,variant:string) {
    const c = plan.counts;
    const internal = plan.internal.map(n=>`<details><summary>${esc(n.label)} · ${n.links.length} internal links</summary><ol>`+
      n.links.map(id=>{
        const l = links.find(l=>l.key===id)!;
        return "<li>"+endpoint(l.from,l.fromField)+" → "+endpoint(l.to,l.toField)+" · "+statement(l)+coverage(l.declarations)+"</li>";
      }).join("")+"</ol></details>").join("");
    return `<div class="${variant}"><p>${c.drawn} links in ${c.groups} groups · ${c.internal} internal · ${c.unresolved} unresolved · ${c.unrouted} unrouted</p>`+
      `<p>${c.gaps} coverage records · Hidden with optional levels · ${c.hiddenEntities} entities, ${c.hidden} links, ${c.hiddenGaps} gaps</p>${internal}</div>`;
  }
  function disposition(plan:PreparedLineageFigure,i:number,variant:string) {
    const row = plan.ledger[i]!;
    return ` <span class="${variant}">· ${row.disposition}${row.group ? " #"+row.group : ""}</span>`;
  }
  const totals = (figure ? summary(figure,"base") : "")+(alternate ? summary(alternate,"extra") : "");
  const ledger = `<section class="ledger"${figure ? ` id="${prefix}ledger" tabindex="-1"` : ""}><h2>Links (${links.length})</h2>${totals}<ol>` +
    links.map((l,i) => `<li><span class="swatch ${l.paint.pattern} ${l.paint.distance === "adjacent" ? "near" : ""}"></span>` +
      `<b>${endpoint(l.from,l.fromField)} → ${endpoint(l.to,l.toField)}</b> ${esc(l.label)}<br>${statement(l)}${figure ? disposition(figure,i,"base") : ""}${alternate ? disposition(alternate,i,"extra") : ""}${coverage(l.declarations)}${sources(l.sources)}</li>`).join("") +
    "</ol></section>";
  function incidents(e: RecordRow, evidence: boolean) {
    return links.map((l,i) => {
      if (l.from !== e && l.to !== e) return "";
      const incoming = l.to === e;
      return `<p>${i+1}. ${incoming ? "From "+endpoint(l.from,l.fromField) : "To "+endpoint(l.to,l.toField)} · ${statement(l)}</p>` +
        coverage(l.declarations) + (evidence ? sources(l.sources) : "");
    }).join("");
  }
  const back = anchors ? jump("levels","Return to levels") : "";
  function trigger(e: RecordRow, i: number) {
    const tip = e.hover ? `<div role="tooltip" id="${prefix}tip-${e.key}" hidden>${description(e.hover)}</div>` : "";
    const name = operator ? String.fromCharCode(65 + i) : e.label;
    return `<div class="trigger"><button type="button" data-key="${e.key}" hidden>Inspect ${esc(name)}</button>${tip}</div>`;
  }
  const inspect = enhanced ? `<div class="inspect">${records.map(trigger).join("")}</div>` : "";
  function entry(e: RecordRow) {
    return `<li><b>${jump(e.key,esc(e.label))}</b> ${esc(e.band?.label ?? "Ungrouped")}${disclosure(e.hover)}` +
      `<details><summary>Connections and sources</summary>${incidents(e,true)}${sources(e.sources)}</details></li>`;
  }
  const sections = [...lanes.map(l => l.label),"Ungrouped"].map((label,i) => {
    const members = records.filter(e => (e.rank ?? lanes.length) === i);
    if (i === lanes.length && !members.length) return "";
    return `<section class="level-${i}"><h3 id="${prefix}level-${i}" tabindex="-1">${esc(label)} (${members.length})</h3>` +
      (members.length ? `<ul>${members.map(entry).join("")}</ul>` : "<p>Empty level</p>") + back + "</section>";
  }).join("");
  const rail = `<aside>${inspect}<details class="rail" open><summary>Entity records</summary><p class="choice">All records</p>` +
    records.map(e => `<div data-record="${e.key}"><b>${esc(e.label)}</b>${facts(e)}${incidents(e,false)}${e.hover ? description(e.hover) : ""}</div>`).join("") +
    (enhanced ? '<button type="button" class="return" hidden aria-label="Return to item selection">Return to item</button>' : "") + back + "</details></aside>";
  const index = `<div class="index"><div class="levels">${sections}</div>${rail}</div>`;
  const full = `<section class="records"><h2>Full records (${records.length})</h2><p>PK primary key · FK foreign key · UK unique key · NN not nullable</p>` +
    records.map(e => record(e,prefix,back,incidents(e,false))).join("") + "</section>";
  const radio = (name: string, key: string, label: string, checked = false) =>
    `<input class="${key}" type="radio" name="${prefix}${name}" id="${prefix}${key}"${checked ? " checked" : ""}><label for="${prefix}${key}">${esc(label)}</label>`;
  const levels = anchors ? `<nav aria-label="Levels">${jump("index","All")} ${lanes.map((l,i) => jump("level-"+i,esc(l.label))).join(" ")}</nav>`
    : radio("level","all","All",true)+lanes.map((l,i) => radio("level","pick-"+i,l.label)).join("");
  const size = radio("scale","fit","Fit")+radio("scale","read","Read",true)+radio("scale","plus","Magnify");
  return { ledger,index,full,levels,size,rail,incidents };
}
