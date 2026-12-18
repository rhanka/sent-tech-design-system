import { coverageLabel, coverageStyles, type PreparedLineageFigure } from "@sentropic/diagram-canvas/diagram-render";
import type { citationViews } from "./citations.js";
import { description, esc, properties } from "./html.js";
import { readHover, type Reader } from "./read.js";

type Entity = Reader["records"][number];
type Link = Reader["links"][number];

const french: Record<string,string> = {
  "same level":"même niveau", adjacent:"adjacent", distant:"distant", self:"boucle",
  exact:"exact", partial:"partiel", candidate:"candidat", conditional:"conditionnel",
  interpreted:"interprété", unclassified:"non classé", attribute:"attribut", concept:"concept",
  "data-model":"modèle de données", flow:"flux", "same-as":"équivalence",
  "family unspecified":"famille non précisée", drawn:"tracé", internal:"interne",
  hidden:"masqué", unresolved:"non résolu", unrouted:"non tracé",
};

/** Use the same facts for the permanent record, reading index and inspector.
 * Only the canonical records and ledger carry these facts into print. */
export function recordViews(model:Reader, locale:"en"|"fr", jump:(key:string,label:string)=>string,
  citations:ReturnType<typeof citationViews>, figure?:PreparedLineageFigure, alternate?:PreparedLineageFigure, compactScope?:string) {
  const { records, links, lanes, inputSource } = model;
  const t = (en:string,fr:string) => locale==="fr" ? fr : en;
  const extraNotes = new Map<string,string>();
  for (const [target,payload] of Object.entries(inputSource.source.document?.hover ?? {}).sort(([a],[b])=>a<b ? -1 : a>b ? 1 : 0)) {
    if (!/^lineage:(band|attribute|link):/.test(target)) continue;
    const note = readHover(payload,(path,message)=>model.warnings.push({
      code:message.startsWith("Description exceeds") ? "hover-trimmed" : "hover-invalid",
      source:"presentation",severity:"warning",path,message,
    }),"/hover/"+target);
    if (note) extraNotes.set(target,description(note,t("truncated","tronqué")));
  }
  const bandNote = (key:string)=>key.startsWith("band-") ? extraNotes.get("lineage:band:"+key.slice(5)) ?? "" : "";
  const term = (key:string) => t(key,french[key] ?? key);
  const level = (e:Entity) => e.rank===undefined ? t("Ungrouped","Sans groupe") : e.level;
  const name = (e:Entity) => jump(e.key,e.label);
  const endpoint = (e?:Entity,field="") => e ? jump(e.key,[e.label,level(e),
    field==="Unresolved field" ? t(field,"Champ non résolu") : field].filter(Boolean).join(" · ")) : term("unresolved");
  const back = jump("levels",t("Return to levels","Retour aux niveaux"));
  const sources = (items:string[]) => items.length ? `<div class="sources"><b>Sources (${items.length})</b><ol>${items.map(s=>
    `<li>${esc(s)}</li>`).join("")}</ol></div>` : "";
  const levels = new Map(inputSource.source.document?.lineage?.lanes.map((l,i)=>[l.levelId ?? i+1,l.label]));
  const coverage = (items:Entity["declarations"]) => items.length ? `<div class="coverage"><b>${t("Coverage","Couverture")} (${items.length})</b><ol>`+
    items.map(g=>{
      const from = levels.get(g.fromLevel), to = levels.get(g.toLevel);
      const span = from===undefined || to===undefined ? g.fromLevel+" ↔ "+g.toLevel :
        g.fromLevel===g.toLevel ? t("Within ","Dans ")+from : from+" ↔ "+to;
      const evidence = [g.sourceRegistry,g.sourceRef].filter(Boolean).join(" · ");
      const facts = [span,g.scope,g.basis,evidence || (g.status==="source-gap" ? t("Source unspecified","Source non précisée") : "")];
      return `<li><strong class="${g.status}">${coverageStyles[g.status].glyph} ${coverageLabel(g.status,locale)}</strong> · ${esc(facts.filter(Boolean).join(" · "))}</li>`;
    }).join("")+"</ol></div>" : "";

  const incident = new Map<Entity,number[]>();
  const statements = links.map((l,i)=>{
    for (const e of new Set([l.from,l.to])) if (e) {
      if (!incident.has(e)) incident.set(e,[]);
      incident.get(e)!.push(i);
    }
    const d = l.from?.rank===undefined || l.to?.rank===undefined ? null : Math.abs(l.from.rank-l.to.rank);
    const distance = d===null ? term("unresolved") : l.from===l.to ? term("self") : term(l.paint.distance)+
      (d>1 ? " ("+(d-1)+t(" intervening"," intermédiaires")+")" : "");
    const gaps = l.direct.gaps.map(r=>`<strong class="error">${t("Gap at ","Écart au niveau ")}${esc(lanes[r]!.label)} · ${esc(l.omissions.get(r)!)}</strong>`);
    return [esc(distance),term(l.direct.match),term(l.family),...gaps,
      l.direct.remove ? `<strong class="error">× ${t("Marked for removal","À supprimer")}</strong>` : ""].filter(Boolean).join(" · ");
  });
  const direction = (l:Link) => endpoint(l.from,l.fromField)+" → "+endpoint(l.to,l.toField);
  function neighbours(e:Entity,withSources=false) {
    return (incident.get(e) ?? []).map(i=>{
      const l = links[i]!;
      const end = l.from===l.to ? direction(l) : l.to===e ?
        t("From ","De ")+endpoint(l.from,l.fromField) : t("To ","Vers ")+endpoint(l.to,l.toField);
      return `<p>${i+1}. ${end} · ${statements[i]}</p>`+coverage(l.declarations)+(withSources ? sources(l.sources) : "");
    }).join("");
  }
  const hover = (e:Entity) => e.hover ? description(e.hover,t("truncated","tronqué")) : "";
  function trigger(e:Entity) {
    if (!compactScope) return name(e);
    const tip = e.hover ? `<div class="tip" id="${compactScope}-tip-${e.key}" hidden>${hover(e)}</div>` : "";
    return `<span class="plain">${esc(e.label)}</span><button hidden class="inspect" data-key="${e.key}">${esc(e.label)}</button>`+tip;
  }
  function entry(e:Entity) {
    const count = incident.get(e)?.length ?? 0;
    return `<li>${compactScope ? `<div class="entry">${trigger(e)}</div>` : `<b>${name(e)}</b>`}${e.hover ? `<details><summary>Description · ${esc(e.label)}</summary>${hover(e)}</details>` : ""}`+
      (count || e.sources.length || e.declarations.length ? `<details><summary>${t("Connections and sources","Liens et sources")} (${count})</summary>${neighbours(e,true)}${coverage(e.declarations)}${sources(e.sources)}</details>` : "")+"</li>";
  }
  const facts = (e:Entity,canonical=false) => `<p>${esc([level(e),e.rank!==undefined && e.band?.label,e.kind,e.detail].filter(Boolean).join(" · "))}</p>`+
    properties(e.properties)+coverage(e.declarations)+(canonical ?
      citations.block({view:"lineage",kind:"entity",id:e.id},e.key) : sources(e.sources));
  function inspector(e:Entity, panel=false) {
    if(panel) return `<aside hidden data-panel="${e.key}" aria-label="${t("Entity details","Fiche de l’entité")}"><h3>${esc(e.label)}</h3>`+
      `<button class="full">${t("Full record","Fiche complète")}</button> `+
      (e.sources.length ? `<button class="cite">Sources (${e.sources.length})</button>` : "")+
      `${facts(e)}${hover(e)}${neighbours(e,true)}</aside>`;
    return `<aside aria-label="${t("Entity details","Fiche de l’entité")}"><h3>${name(e)}</h3>${facts(e)}${hover(e)}${neighbours(e,true)}${back}</aside>`;
  }
  function table(e:Entity) {
    const rows = e.fields.map(f=>{
      const indent = "› ".repeat(f.depth);
      const detail = [f.rawDetail,f.mandatory && t("Mandatory","Obligatoire")].filter(Boolean).join(" · ");
      const label = indent+esc(f.name)+(detail ? "<br>"+esc(detail) : "")+(extraNotes.get("lineage:attribute:"+f.id) ?? "");
      return f.group ? `<tr><th class="group" colspan="3">${label} (${f.count})</th></tr>` :
        `<tr><th scope="row">${label}</th><td>${esc(f.type)}</td><td>${f.badges.join(" ")}</td></tr>`;
    });
    const count = e.fields.filter(f=>!f.group).length;
    return rows.length ? `<table><caption>${esc(e.label)} · ${count} ${t("fields","champs")}</caption><thead><tr>`+
      `<th scope="col">${t("Field","Champ")}</th><th scope="col">Type</th><th scope="col">${t("Keys","Clés")}</th></tr></thead><tbody>${rows.join("")}</tbody></table>` :
      `<p>${t("No fields","Aucun champ")}</p>`;
  }
  function state(plan:PreparedLineageFigure|undefined,variant:string,i?:number) {
    if (!plan) return "";
    if (i!==undefined) {
      const row = plan.ledger[i]!;
      return ` <span class="${variant}">· ${term(row.disposition)}${row.group ? " #"+row.group : ""}</span>`;
    }
    const c = plan.counts;
    return `<p class="${variant}">${c.drawn} ${t("drawn in","tracés en")} ${c.groups} ${t("groups","groupes")} · ${c.internal} ${term("internal")} · ${c.unresolved} ${term("unresolved")} · ${c.unrouted} ${term("unrouted")} · ${t("Hidden","Masqués")} · ${c.hiddenEntities} ${t("entities","entités")}, ${c.hidden} ${t("links","liens")}, ${c.hiddenGaps} ${t("gaps","écarts")}</p>`;
  }
  const ledger = state(figure,"base")+state(alternate,"extra")+"<ol>"+links.map((l,i)=>
    `<li><span class="swatch ${l.paint.pattern} ${l.paint.distance==="adjacent" ? "near" : ""}"></span>`+
    `<b>${direction(l)}</b> ${esc(l.label)}<br>${statements[i]}${extraNotes.get("lineage:link:"+l.key) ?? ""}${state(figure,"base",i)}${state(alternate,"extra",i)}${coverage(l.declarations)}${citations.block({view:"lineage",kind:"link",id:l.key},"l"+i)}</li>`
  ).join("")+"</ol>"+back;
  const key = t("PK primary key · FK foreign key · UK unique key · NN not nullable",
    "PK clé primaire · FK clé étrangère · UK clé unique · NN non nul");
  const full = (prefix:string) => `<p>${key}</p>`+records.map(e=>
    `<article><h3 id="${prefix}${e.key}" tabindex="-1">${esc(e.label)}</h3>${facts(e,true)}${hover(e)}<div class="incident">${neighbours(e)}</div>${table(e)}${compactScope ? `<button hidden class="resume">${t("Back to inspector","Retour à l’inspecteur")}</button>` : back}</article>`
  ).join("");
  return { entry, name, inspector, ledger, full, back, bandNote };
}
