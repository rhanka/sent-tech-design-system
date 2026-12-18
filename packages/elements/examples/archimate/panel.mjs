import { stages } from "./loan.mjs";

export const descriptions = {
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
export function renderPanel(view, result) {
  const { id, number, title, scene } = view;
  const [reference, summary, cue] = descriptions[number];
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
  return `<article id="${id}">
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
    <footer>${esc(view.alt)}</footer></figure></article>`;
}
