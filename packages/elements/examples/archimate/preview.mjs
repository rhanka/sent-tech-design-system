// Run from the worktree with the destination directory as the only argument.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { renderDossierDiagramSvg } from "@sentropic/design-system-elements/diagram-svg";
import { views, stages } from "./loan.mjs";
import { fitCardText } from "./fit.mjs";
import { offline } from "./offline.mjs";

const dir = resolve(process.argv[2]);
await mkdir(dir, { recursive: true });
const theme = await readFile(new URL("../../../themes/css/sent-tech.css", import.meta.url), "utf8");
// Keep just the layer and connector colours used by the inline DS exports.
const colours = theme.split("@media")[1].split(":root[data-color-mode")[0];
const paint = css => [...css.matchAll(/--st-component-diagram(?:Archimate-\w+|Scene-linkStroke):[^;]+;/g)].map(m => m[0]).join("");
const css = await readFile(new URL("preview.css", import.meta.url), "utf8");
const descriptions = {
  2: ["Motivation", "Du suivi des pièces à l’équilibre financier, la trésorière relie le coût du prêt à la pérennité du parc.", "Les traits pleins expriment les associations. Les triangles creux en pointillé indiquent les réalisations."],
  3: ["Mission, valeurs et vision", "Partager les outils est la mission. Équiper chaque foyer est la vision qui en découle.", "Lire les trois objectifs sous la vision et les trois valeurs dans le cadre de droite."],
  4: ["Carte de valeur stratégique", "Les quatre perspectives rassemblent 21 valeurs. Les finances soutiennent un accès durable aux outils.", "Les influences convergent vers le rendement et la croissance du réseau."],
  5: ["Analyse des parties prenantes", "Quatre responsables suivent onze moteurs de changement. La dernière bande documente six constats.", "La trésorière et la direction surveillent toutes deux les cotisations."],
  6: ["Parties prenantes", "Six moteurs relient trois parties prenantes aux objectifs du réseau.", "Le délai de mise en rayon agit à la fois sur l’attente et sur les ressaisies."],
  7: ["Principes", "Cinq principes réalisent sept objectifs. La saisie unique limite l’attente, les ressaisies et les frais.", "Trois réalisations convergent vers la réduction des frais."],
  8: ["Risques et sécurité", "Une usurpation de compte peut conduire à un prêt frauduleux. Le portail vérifie l’identité du membre.", "Les deux spécialisations relient les mesures générales au cadre de sécurité."],
  9: ["Analyse SWOT", "Le diagnostic est une hiérarchie d’évaluations. Chaque quadrant contient deux constats.", "Replier une évaluation pour isoler les autres quadrants."],
  10: ["Objectifs", "Pour qui ? La trésorière, la direction et les membres. Pourquoi ? Les réparations coûtent plus cher, les adhésions baissent et les kits arrivent incomplets.", "Quoi ? Trois objectifs. Comment ? Par les résultats, principes, contraintes et exigences. Avec quoi ? Une capacité et trois moyens opérationnels."],
  11: ["Objectifs et résultats clés", "Sept résultats chiffrés rendent mesurables les objectifs de coût, de fidélité et de qualité.", "Masquer les libellés pour suivre les trois, deux et deux réalisations."],
  12: ["Objectifs, résultats clés et actions", "Chaque résultat clé s’appuie sur une action concrète du réseau de prêt.", "Partir de l’essai à vide pour remonter à la qualité du kit."],
  13: ["Stratégie", "La direction veut financer le parc. Deux axes déclinent cet objectif et deux autres déclinent le plan d’action.", "Quatre ressources sont affectées à deux capacités. Les losanges indiquent les agrégations."],
  22: ["Flux de valeur", "La demande ouvre une chaîne de trois étapes. La valeur se rattache au transfert entre deux étapes. Les capacités qui les soutiennent se lisent de bas en haut.", "Suivre le trait de Stock garanti jusqu’au flux qui relie Réserver à Retirer."],
  23: ["Correspondance entre flux et capacités", "Une couche de capacités propres aux étapes repose sur un socle partagé. Le pilotage alimente le flux de prêt.", "Six capacités du socle soutiennent les quatre groupes au-dessus."],
  38: ["Carte du parcours client", "Quatre bandes alignent les étapes, les objectifs, les bénéfices et les capacités. Le groupe de membres reste en marge. Les cases vides ont un sens.", "Sous Retirer, deux capacités contribuent à réduire l’attente."],
  39: ["Parcours client détaillé", "Un rôle relie le membre au service métier. Trois phases contiennent les actions. Les services applicatifs soutiennent ces actions depuis la rangée inférieure.", "Sélectionnez une notification pour retrouver les deux usages du même service."],
  40: ["Plan de service", "Les six niveaux relient les documents, le parcours, les services, les activités en coulisses, le soutien et les applications.", "Suivre les deux flux qui convergent vers le registre et la réponse qui remonte à droite."],
  58: ["Processus applicatif imbriqué", "Le composant contient le processus qui réalise le service. Un événement le déclenche et un second signale son achèvement.", "Les trois liens traversent la limite du composant Inventaire sans toucher son nom ni son icône."],
};
const esc = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const table = (heads, rows) => '<table><thead><tr>' + heads.map(h => '<th scope="col">'+esc(h)+'</th>').join("") +
  '</tr></thead><tbody>' + rows.map(row => '<tr>'+row.map((s,i) => i ? '<td>'+esc(s)+'</td>' : '<th scope="row">'+esc(s)+'</th>').join("")+'</tr>').join("")+'</tbody></table>';
const verbs = { groupingContainment: "contient", association: "est associé à", realization: "réalise", triggering: "déclenche", assignment: "est affecté à", serving: "sert", flow: "transmet à", influence: "influence", specialization: "spécialise", aggregation: "agrège" };
function alternative(v) {
  if (v.number === 38) return table(["Étape", "Objectif", "Valeur", "Capacité"], stages);
  const { entities, relations } = v.scene;
  const name = id => entities[id]?.attributes.name.value ?? ends(relations[id]).join(" → ");
  const ends = r => r.endpoints.map(e => name(e.target));
  return table(["Source", "Relation", "Destination"], Object.values(relations).map(r => {
    const [from, to] = ends(r);
    return [from, r.type === "access" ? r.attributes.accessMode.value === "read" ? "lit" : "écrit" : verbs[r.type], to];
  }));
}

const columns = {
  2: ["treasurer", "viable", "saved", "lower"],
  3: ["affordable", "vision", "durable", "solidarity", "sobriety", "equity"],
  4: ["price", "working", "available", "quick", "variety", "guidance", "reputation"],
  5: ["costs", "treasurer", "balance", "director", "trust", "leadTime", "satisfaction", "digital", "range", "outreach", "reach"],
  6: ["costs", "balance", "director", "satisfaction", "leadTime", "range", "reliability"],
  7: ["wait", "simple", "affordable", "agile", "loyal", "quality", "consistent"],
  8: ["secure", "protect", "strong"],
  9: ["donors", "expertise", "aging", "hours"],
  10: ["treasurer", "director", "members", "inventory", "working"],
  11: ["saved", "reused", "pooled", "returned", "active", "complete", "tested"],
  12: ["monitor", "fix", "pool", "contact", "recruit", "checklist", "trial"],
  13: ["website", "volunteers", "director", "depot", "scanners"],
  22: ["demand", "reserve", "collect", "back", "outcome"],
  23: ["demand", "intake", "reserve", "advice", "counter", "collect", "packing", "returns", "back", "check", "outcome"],
  38: ["members", "request", "reserve", "collect", "use", "back"],
  39: ["need", "confirm", "mail.before", "verify", "queue", "handover", "key", "receipt"],
  40: ["member", "apply", "approve", "receive"],
  58: ["hold", "held"],
};
const panels = [];
for (const view of [...views].sort((a,b) => a.number - b.number)) {
  const { id, number, title, scene } = view;
  const [reference, summary, cue] = descriptions[number];
  const result = renderDossierDiagramSvg(view);
  const count = Object.values(scene.relations).filter(r => r.type !== "groupingContainment").length;
  const variants = ["wide", "narrow"].map(size => {
    const { expandedSvg, foldedSvg } = result[size];
    if ((expandedSvg.match(/data-scene-edge=/g) ?? []).length !== count || expandedSvg.includes("…")) throw Error(id);
    return [expandedSvg, foldedSvg].map((svg, state) => {
      const key = id + "-" + size + "-" + state;
      const width = svg.match(/viewBox="[^ ]+ [^ ]+ ([\d.]+)/)[1];
      // Namespace the mask of each complete inline export.
      return '<div class="' + size + (state ? ' folded' : ' expanded') + '" style="--reading:' + Math.ceil(width * .86) + 'px">' +
        svg.replaceAll("scene-connector-mask", key + "-mask") + '</div>';
    }).join("");
  }).join("");
  const navigation = columns[number].map(key => '<option value="' + key + '">' + esc(scene.entities['entity:' + key].attributes.name.value) + '</option>').join("");
  const proofs = [1440,390,"390-all"].flatMap(w => ["light","dark"].map(mode => `<a href="${id}-${w}-${mode}.png">${w === "390-all" ? "Toutes les colonnes" : w} · ${mode === "light" ? "clair" : "sombre"}</a>`)).join(" ");
  panels.push(`<article id="${id}">
    <div class="notes"><a class="ref" href="https://blog.visual-paradigm.com/fr/archimate-examples/#thepasted-${number === 58 ? 59 : number - 1}">Visual Paradigm · ${number} ↗</a>
    <h2>${reference}</h2><p>${summary}</p><p class="cue">${cue}</p>
    <details><summary>Version texte</summary>${alternative(view)}</details>
    <details><summary>Captures</summary><div class="proofs">${proofs}</div></details></div>
    <figure><figcaption><strong>${title}</strong><span>${Object.keys(scene.entities).length} éléments · ${count} liens</span></figcaption>
    <div class="tools"><button class="zoom" aria-pressed="false">Taille de lecture</button><button class="fold" aria-pressed="false">Replier</button>
    ${Object.keys(scene.relations).some(id => scene.relations[id].type !== "groupingContainment") && result.wide.expandedSvg.includes("data-scene-label=") ? '<button class="labels" aria-pressed="true">Libellés des liens</button>' : ""}
    <span class="scroll">Défilement horizontal ↔</span></div>
    <label class="jump">Colonne <select>${navigation}</select></label>
    <div class="pan" tabindex="0" role="region" aria-label="${esc(title)}">${variants}</div>
    <footer>${esc(view.alt)}</footer></figure></article>`);
}
const page = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Le prêt d’outils · ArchiMate</title><style>:root{${paint(theme.split("@media")[0])}}@media(prefers-color-scheme:dark){:root{${paint(colours)}}}${css}</style>
<header><small>ARCHIMATE 3.2 &nbsp; / &nbsp; BIBLIOTHÈQUE D’OUTILS</small>
<h1>Le prêt d’outils</h1><nav id="vp-1" aria-label="1 · Cadre de navigation"><b>1 · Cadre de navigation</b>${[...views].sort((left,right)=>left.number-right.number).map(view => '<a href="#'+view.id+'">'+view.number+' · '+view.title+'</a>').join("")}<a href="focus.html">Dossier Focus hors ligne</a></nav>
<div class="legend"><span>Motivation</span><span>Stratégie</span><span>Métier</span><span>Application</span></div></header>
<main>${panels.join("")}</main>
<script>
for(const a of document.querySelectorAll("article")){
  const phone = matchMedia("(max-width:899px)").matches;
  const pan = a.querySelector(".pan");
  const zoom = a.querySelector(".zoom"), fold = a.querySelector(".fold");
  const labels = a.querySelector(".labels");
  if (labels) labels.onclick = () => labels.setAttribute("aria-pressed", String(!a.classList.toggle("unlabelled")));
  if (a.id === "vp-10") for (const sheet of pan.querySelectorAll(".expanded svg")) {
    const bounds = sheet.viewBox.baseVal;
    bounds.x -= 240;
    bounds.width += 240;
    sheet.removeAttribute("width");
    sheet.removeAttribute("height");
    sheet.parentElement.style.setProperty("--reading", Math.ceil(bounds.width * .86) + "px");
    const frame = key => sheet.querySelector('[data-scene-occurrence="occurrence:e.' + key + '"]');
    const top = key => frame(key).transform.baseVal.getItem(0).matrix.f;
    for (const [question, first, last] of [["Pour qui ?", "parties", "parties"], ["Pourquoi ?", "drivers", "findings"],
      ["Quoi ?", "goals", "goals"], ["Comment ?", "results", "requirements"], ["Avec quoi ?", "core", "core"]]) {
      const height = top(last) + frame(last).querySelector("rect").height.baseVal.value - top(first);
      const note = document.createElementNS(sheet.namespaceURI, "g");
      note.setAttribute("transform", "translate(-238 " + top(first) + ")");
      note.innerHTML = '<path d="M0 0H174L210 36V' + height + 'H0Z M174 0V36H210" fill="var(--panel)" stroke="var(--soft)" stroke-width="2"/>' +
        '<text x="105" y="' + (height / 2 + 9) + '" text-anchor="middle" font-size="28" font-weight="700" fill="var(--ink)">' + question + '</text>';
      sheet.append(note);
    }
  }
  if (a.id === "vp-23") {
    const sheet = pan.querySelector(".wide.expanded svg");
    const group = key => sheet.querySelector('[data-scene-occurrence="occurrence:e.' + key + '"]');
    const origin = key => group(key).transform.baseVal.getItem(0).matrix;
    const split = origin("desk").e - 24;
    const bottom = origin("strategy").f + group("strategy").getBBox().height + 6;
    const top = origin("strategy").f - 4;
    const width = origin("closing").e + group("closing").getBBox().width + 6;
    const detail = document.createElement("div");
    detail.className = "details23";
    detail.setAttribute("aria-hidden", "true");
    const common = group("common").getBBox();
    const left = origin("common").e - 6;
    for (const [name, start, end, y, height] of [["Pilotage et réservation", -6, split, top, bottom - top], ["Retrait et retour", split, width, top, bottom - top],
      ["Socle partagé", left, left + common.width + 12, origin("common").f - 6, common.height + 12]]) {
      const svg = sheet.cloneNode(true);
      svg.setAttribute("viewBox", [start, y, end - start, height].join(" "));
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.style.maxWidth = (end - start) + "px";
      const heading = document.createElement("h3");
      heading.textContent = name + " · capacités";
      detail.append(heading, svg);
    }
    pan.after(detail);
  }
  if (!phone) (${fitCardText})(pan.querySelector(".wide.expanded svg"));
  const menu = a.querySelector("select");
  menu.selectedIndex = a.id === "vp-39" ? 4 : menu.length === 2 ? 0 : 1;
  const text = a.querySelector("details");
  let open;
  addEventListener("beforeprint", () => { open = text.open; text.open = true; });
  addEventListener("afterprint", () => { text.open = open; });
  const visible = key => [...pan.querySelectorAll('[data-scene-occurrence="occurrence:e.'+key+'"]')].find(el=>el.getClientRects().length);
  function offset(key){
    const box = visible(key)?.getBoundingClientRect();
    return box ? box.left + box.width / 2 - pan.getBoundingClientRect().left - pan.clientWidth / 2 : Infinity;
  }
  function jump(){
    if(a.classList.contains("read") && !a.classList.contains("closed")) pan.scrollLeft += offset(menu.value);
  }
  menu.onchange = jump;
  pan.onscroll = () => {
    if(!a.classList.contains("read") || a.classList.contains("closed")) return;
    const distance = entry => Math.abs(offset(entry.value));
    menu.value = [...menu.options].sort((a,b)=>distance(a)-distance(b))[0].value;
  };
  function resize(read) {
    a.classList.toggle("read",read);
    zoom.setAttribute("aria-pressed",String(read));
    zoom.textContent = read ? "Vue entière" : "Taille de lecture";
    pan.scrollLeft=0;
    jump();
  }
  resize(phone);
  zoom.onclick=()=>resize(!a.classList.contains("read"));
  fold.onclick=()=>{
    const folded = a.classList.toggle("closed");
    fold.setAttribute("aria-pressed",String(folded));
    jump();
    fold.textContent = folded ? "Déplier" : "Replier";
  };
  for(const item of a.querySelectorAll('[data-scene-occurrence^="occurrence:e.notify."]')){
    item.setAttribute("role","button");
    item.setAttribute("tabindex","0");
    item.setAttribute("aria-label","Repérer les deux notifications");
    item.onclick=()=>a.classList.toggle("highlight");
    item.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();item.onclick()}};
  }
}
</script></html>`;
const file = join(dir, "index.html");
await writeFile(file, page);
await offline(dir, descriptions);
const browser = await chromium.launch();
try {
  for (const width of [1440,390,360,412]) for (const colorScheme of ["light","dark"]) {
    const page = await browser.newPage({ viewport: { width, height: 940 }, colorScheme });
    await page.goto(pathToFileURL(file).href);
    for (const { id, number } of views) {
      const article = page.locator("#" + id);
      if (width === 1440 || width === 390) await article.screenshot({style: ".jump{position:static!important}", path: join(dir, id+"-"+width+"-"+colorScheme+".png")});
      const pan = article.locator(".pan");
      if (width === 1440 || width === 390) {
        // Compare the painted roles to r7 at fit in CSS pixels, after SVG scaling.
        await pan.locator(".expanded:visible [data-archimate-card]").evaluateAll(cards => {
          if (!cards.length) throw Error("Missing expanded cards");
          for (const card of cards) {
            const size = t => Number(t.getAttribute("font-size"));
            const kicker = card.querySelector('[data-archimate-role="kicker"]');
            const titles = [...card.querySelectorAll('[data-archimate-role="title"]')];
            const scale = card.getScreenCTM().a;
            const center = Number(card.dataset.archimateCard.split("x")[1]) / 2;
            const middle = titles.reduce((sum, t) => sum + Number(t.getAttribute("y")) - .35 * size(t), 0) / titles.length;
            if (size(kicker) * scale < 12.06 || size(titles[0]) * scale < 17.54 || Math.abs(middle - center) > .1 ||
                kicker.getBoundingClientRect().right > card.querySelector("[data-archimate-icon]").getBoundingClientRect().left + .5) {
              throw Error("Check card text for " + card.parentElement.dataset.sceneOccurrence);
            }
          }
        });
      }
      if (number === 23 && width === 1440) {
        const names = await article.locator(".details23 svg").evaluateAll(rows => rows.flatMap(svg => {
          const frame = svg.getBoundingClientRect();
          return [...svg.querySelectorAll('[data-archimate-type="capability"] [data-archimate-role="title"]')].flatMap(t => {
            const b = t.getBoundingClientRect();
            if (b.right < frame.left || b.left > frame.right || b.top > frame.bottom || b.bottom < frame.top) return [];
            if (b.left < frame.left || b.right > frame.right || b.top < frame.top || b.bottom > frame.bottom || b.height < 14) throw Error("Unreadable detail " + t.textContent);
            return [t.textContent];
          });
        }));
        if (new Set(names).size < 25) throw Error("Missing capability in zoom rows");
      }
      const toggle = article.locator(".labels");
      if (await toggle.count()) {
        const labels = pan.locator("[data-scene-label]:visible");
        const count = await labels.count();
        await toggle.click();
        if (!count || await labels.count()) throw Error(id+" label toggle");
        await toggle.click();
        if (await labels.count() !== count) throw Error(id+" missing labels");
      }
      if (width < 900 && !await pan.evaluate(p => p.scrollWidth > p.clientWidth)) throw Error(id+" missing local scroll");
      if (width < 900) {
        const menu = article.locator("select");
        const options = columns[number];
        for (const [index, key] of options.entries()) {
          await menu.selectOption(key);
          const card = article.locator('[data-scene-occurrence="occurrence:e.' + key + '"]:visible');
          const [frame, box] = await Promise.all([pan.boundingBox(), card.boundingBox()]);
          if (!box || box.x < frame.x - 1 || box.x + box.width > frame.x + frame.width + 1) throw Error(id+" hidden column "+key);
          if (width === 390) await article.screenshot({ style: ".jump{position:static!important}", path: join(dir, id+"-390-c"+(index+1)+"-"+colorScheme+".png") });
        }
        if (!await pan.evaluate(p => p.scrollLeft > 0)) throw Error(id+" column navigation");
        if (width === 390) {
          // Capture the entire local scroll surface at the phone's reading scale.
          await pan.evaluate(p => { p.scrollLeft = 0; p.style.maxWidth = "none"; p.style.width = p.scrollWidth+"px"; });
          await pan.screenshot({ style: ".jump{visibility:hidden!important}", path: join(dir, id+"-390-all-"+colorScheme+".png") });
          await pan.evaluate(p => { p.style.cssText = ""; });
        }
      }
      const text = article.locator("details").first();
      await text.locator("summary").click();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error(id+" overflow");
      await text.locator("summary").click();
      if (number === 39) {
        await article.locator('[data-scene-occurrence="occurrence:e.notify.before"]:visible').press("Enter");
        if (await page.locator('.highlight [data-scene-occurrence*="notify."]:visible').count() !== 2) throw Error("notification");
      }
      await article.locator(".zoom").click();
      await article.locator(".fold").click();
      if (await article.locator(".folded svg:visible").count() !== 1) throw Error(id+" fold");
    }
    console.log(width, colorScheme, "OK");
    await page.close();
  }
  for (const width of [1440,390]) {
    const page = await browser.newPage({ viewport: { width, height: 940 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(pathToFileURL(join(dir, "focus.html")).href);
    const live = page.locator("[data-st-diagram-live]");
    const concept = live.locator('[data-archimate-concept="notify"]');
    await concept.first().waitFor({ state: "attached" });
    for (const index of [0,1]) {
      await concept.nth(index).press("Enter");
      if (await live.locator('[data-archimate-concept="notify"][aria-pressed="true"]').count() !== 2) throw Error("Focus identity");
      await concept.nth(index).press("Space");
    }
    const total = views.reduce((n,v) => n + Object.keys(v.scene.entities).length, 0);
    const cards = await live.locator("[data-archimate-type]").count();
    if (cards !== total || errors.length) throw Error("Focus replay "+cards+"/"+total+" "+errors.join());
    console.log("Focus",width,cards,"OK");
    await page.close();
  }
} finally { await browser.close(); }
