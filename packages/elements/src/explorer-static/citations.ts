import { createHash } from "node:crypto";
import type { CitationAnchor, SourceArtifact } from "@sentropic/design-system-citation-core";
import type { CitationOwner } from "./evidenceShape.js";
import { bindEvidence, ownerKey, referenceIndex, type BoundCitation, type Reference } from "./evidence.js";
import { esc } from "./html.js";
import type { Reader, Warning } from "./read.js";

export interface CitationOptions {
  scope?:string;
  locale?:"en"|"fr";
  control?:boolean;
  evidence?:unknown;
}

function location(a:CitationAnchor) {
  const fields:string[] = [];
  if (a.kind==="pdf") {
    if (a.page) fields.push("p. "+a.page);
    if (a.bbox) fields.push("["+a.bbox.join(", ")+"]");
  }
  if ("section" in a && a.section) fields.push(a.section);
  if ("paragraphId" in a && a.paragraphId) fields.push(a.paragraphId);
  if (a.kind==="docx") {
    if (a.part) fields.push(a.part);
    if (a.paragraphOrdinal!==undefined) fields.push("¶ "+a.paragraphOrdinal);
  }
  if ("span" in a && a.span) fields.push(a.span.projection.name+" ["+a.span.start+", "+a.span.end+")");
  if (a.kind==="html" && a.jsonLd) fields.push("JSON-LD "+a.jsonLd.blockIndex+" ["+a.jsonLd.start+", "+a.jsonLd.end+")");
  return fields;
}

// Only the generator's own callouts become links. Producer fragments have
// no target namespace in an export, even when they resemble a generated ID.
function validAddress(value:string) {
  if (!/^https?:\/\/[^/@?#]+(?:[/?#].*)?$/.test(value) || /[\s\\\p{Cc}]|%(?![a-f\d]{2})/iu.test(value)) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password;
}

export function citationViews(model:Reader,scope:string,options:CitationOptions): {
  block:(owner:CitationOwner,key:string)=>string; diagnostics:Warning[]; sha256:string|undefined;
} {
  const {source} = model.inputSource;
  const refs = referenceIndex(source);
  const result = options.evidence===undefined ? undefined : bindEvidence(source,refs,options.evidence);
  const diagnostics:Warning[] = [];
  function warn(code:Warning["code"],path:string,message:string) {
    diagnostics.push({code,path,message,severity:"warning",source:"presentation"});
  }
  if (result && !result.ok) warn("invalid-shape",result.path,"Evidence omitted. "+result.message);
  const checked = new Set(model.warnings.filter(w=>w.code==="link-blocked").map(w=>w.path));
  function check(href:string|undefined|null,path:string) {
    if (href && !checked.has(path) && !validAddress(href)) {
      checked.add(path);
      warn("link-blocked",path,"Link blocked. Supply a valid source address.");
    }
  }
  if (result?.ok) result.value.sources.forEach((s,i)=>s.chain.forEach((a,j)=>
    check(a.openHref,"/evidence/sources/"+i+"/chain/"+j+"/openHref")));
  const t = (en:string,fr:string) => options.locale==="fr" ? fr : en;
  const line = (label:string,fields:(string|undefined)[]) => {
    const value = fields.filter(Boolean).join(" · ");
    return value ? `<p><b>${label}</b> · ${esc(value)}</p>` : "";
  };
  function evidence({citation:c,artifacts}:BoundCitation,aid:string) {
    const {locator:l,evidence:e} = c;
    // A bundle path, source URL or resolver key is never a display locator.
    const file = l.source_file.split(/[?#]/,1)[0]!.split(/[\\/]/).at(-1);
    const status = artifacts ? e.groundingStatus ?? e.grounding : t("Ungrounded","Sans source");
    const artifact = (label:string,a:SourceArtifact,anchor?:CitationAnchor|null) =>
      line(label,[a.displayLabel,a.available ? t("available","disponible") : t("unavailable","indisponible"),
        ...(anchor ? location(anchor) : [])]);
    const excerpt = c.citedAnchor?.quote?.exact;
    const displayed = c.displayAnchor?.quote?.exact;
    return `<div class="evidence" data-anchor-id="${aid}">`+
      line(t("Grounding","Appui"),[status,e.confidence])+
      line(t("Location","Emplacement"),[file,l.page===undefined ? undefined : "p. "+l.page,l.section,l.paragraph_id,
        l.bbox && "["+l.bbox.join(", ")+"]"])+
      (artifacts ? artifact(t("Cited","Cité"),artifacts.cited,c.citedAnchor)+
        artifact(t("Displayed","Affiché"),artifacts.display,c.displayAnchor) : "")+
      line(t("Excerpt","Extrait"),[excerpt])+
      (displayed!==excerpt ? line(t("Displayed excerpt","Extrait affiché"),[displayed]) : "")+
      (e.matches ?? []).map(m=>line(t("Match","Correspondance"),[m.matchedTerm,m.matcher])).join("")+"</div>";
  }
  function block(owner:CitationOwner,key:string) {
    const rows = refs.get(ownerKey(owner));
    if (!rows) throw Error("Unknown citation owner");
    const name = t("Sources","Sources")+" ("+rows.length+")";
    const section = `<section class="citations" aria-label="${name}"><b>${name}</b>`;
    if (!rows.length) return section+"<p>"+t("No references supplied.","Aucune référence fournie.")+"</p></section>";
    const values = (r:Reference) => result?.ok ? result.bound.get(r) ?? [] : [];
    const counts = new Map<string,number>();
    for (const row of rows) for (const {citation:c} of values(row))
      counts.set(c.citationId,(counts.get(c.citationId) ?? 0)+1);
    const calls:string[] = [];
    const entries = rows.map((row,i)=>{
      check(row.href,row.path+"/href");
      const id = scope+"-cite-"+key+"-"+i;
      const number = "["+(i+1)+"]";
      const label = esc([row.label,row.anchor,row.detail,row.locator].filter(Boolean).join(" · "));
      const items = values(row);
      const body = items.length ? items.map(item=>{
        // A repeated citation on the same owner has no durable occurrence
        // identity. Scope only that ambiguous case to the source revision.
        const cid = item.citation.citationId;
        const identity = [source.document!.id,ownerKey(owner),cid];
        if (counts.get(cid)!>1) identity.push(source.documentSha256!,row.section,String(row.index));
        return evidence(item,"cite-"+createHash("sha256").update(JSON.stringify(identity)).digest("hex"));
      }).join("") : "<p>"+t("No grounding supplied","Appui non fourni")+"</p>";
      if (options.control) return `<li><details><summary>${number} ${label}</summary>${body}</details></li>`;
      calls.push(`<a id="${id}-call" href="#${id}" aria-label="${t("Source","Source")} ${i+1} · ${esc(row.label)}">${number}</a>`);
      return `<li id="${id}" tabindex="-1">${label}${body}<a class="return" href="#${id}-call">${t("Return to","Retour à")} ${number}</a></li>`;
    });
    return section+calls.join(" ")+"<ol>"+entries.join("")+"</ol></section>";
  }
  return {block,diagnostics,sha256:result?.ok ? result.sha256 : undefined};
}
