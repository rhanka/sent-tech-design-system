import { ARCHIMATE_CATALOGUE } from "@sentropic/diagram-core";

const profile = "archimate@2";
const entity = key => "entity:" + key;
const relation = key => "relation:" + key;
const column = index => "c" + index;
const text = value => ({ kind: "text", value });
const enumeration = value => ({ kind: "enum", value });

// A single catalogue for all six projections. An occurrence can point back
// to a shared concept when it is needed at both ends of the same journey.
const concepts = {};
const labels = {};
function define(type, kicker, names) {
  const { layer, aspect } = ARCHIMATE_CATALOGUE.find(c => c.id === type);
  labels[type] = kicker;
  for (const [key, name] of Object.entries(names)) {
    if (concepts[key]) throw Error(key);
    concepts[key] = { profile, type, attributes: {
      name: text(name), aspect: enumeration(aspect), ...(layer === "none" ? {} : { layer: enumeration(layer) }),
    } };
  }
}
define("stakeholder", "Partie prenante", { members: "Membres" });
define("requirement", "Exigence", { demand: "Emprunter un outil" });
define("outcome", "Résultat", { outcome: "Prêt clôturé" });
define("value-stream", "Flux de valeur", {
  loan: "Prêt", request: "Demander", reserve: "Réserver", collect: "Retirer", use: "Utiliser", back: "Rendre",
});
define("value", "Valeur", { certainty: "Stock garanti", ready: "Kit prêt à servir", refund: "Dépôt remboursé" });
define("goal", "Objectif", {
  find: "Trouver le bon outil", date: "Choisir une date", wait: "Attendre peu", safe: "Travailler en sécurité", proof: "Obtenir un reçu",
});
define("capability", "Capacité", {
  search: "Recherche", stock: "Gestion du stock", counter: "Service au comptoir", help: "Assistance", check: "Inspection", identity: "Identification", planning: "Planification",
});
define("grouping", "Groupement", { stages: "Étapes", goals: "Objectifs", benefits: "Bénéfices", skills: "Capacités", common: "Socle" });
define("business-actor", "Acteur métier", { member: "Camille", clerk: "Équipe du comptoir" });
define("business-role", "Rôle métier", { borrower: "Emprunteur" });
define("business-service", "Service métier", { loanDesk: "Prêt au comptoir", booking: "Réservation", delivery: "Remise du kit" });
define("business-event", "Événement métier", { need: "Demande reçue" });
define("business-process", "Processus", {
  journey: "Parcours", before: "Avant", during: "Au comptoir", after: "Après", confirm: "Confirmer la date",
  verify: "Vérifier la carte", handover: "Remettre le kit", receipt: "Émettre le reçu",
  apply: "Demander le kit", receive: "Recevoir le kit", prepare: "Préparer le kit", inspect: "Vérifier le contenu",
  pick: "Sortir du stock", record: "Enregistrer le prêt",
});
define("representation", "Document", { slip: "Bon de réservation", ticket: "Reçu de prêt" });
define("application-service", "Service applicatif", { availability: "Disponibilité", notify: "Notification" });
define("application-component", "Composant", { inventory: "Inventaire", mail: "Messagerie", loans: "Registre des prêts" });
define("application-process", "Processus applicatif", { hold: "Bloquer le stock" });
define("application-event", "Événement applicatif", { accepted: "Demande validée", held: "Outil réservé" });

function extension(namespace, payload) {
  const source = JSON.stringify(payload);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(source)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return { namespace: "sentropic:" + namespace, schemaVersion: "2", scope: { kind: "document" },
    validation: "validated", contentHash: "fnv1a64:" + hash.toString(16).padStart(16, "0"), source };
}

export const steps = ["request", "reserve", "collect", "use", "back"];
const skills = ["search", "stock", "counter", "help", "check"];
const goals = ["find", "date", "wait", "safe", "proof"];
export const stages = steps.map((id, i) => [id, goals[i], [null, "certainty", "ready"][i], skills[i]]
  .map(key => concepts[key]?.attributes.name.value ?? "—"));

function view(number, title, alt, count, author) {
  const entities = {}, relations = {}, grids = {}, identities = {};
  const presentation = { anatomy: "v2", align: "center", keepStageColumns: true, entities: {}, legend: "none" };
  function link(type, from, to, key = from + "." + to, attributes = {}) {
    const id = relation(key);
    if (relations[id]) throw Error(id);
    const roles = type === "groupingContainment" ? ["parent", "child"] : ["source", "target"];
    const endpoints = [from, to].map((item, index) => ({
      role: roles[index], target: item.startsWith("@") ? relation(item.slice(1)) : entity(item),
    }));
    relations[id] = { id, profile, type, endpoints, attributes };
  }
  function add(key) {
    const id = entity(key);
    const identity = key.split(".")[0];
    const concept = concepts[identity];
    if (!concept || entities[id]) throw Error(id);
    identities[key] = identity;
    entities[id] = { id, ...concept };
    const stage = concept.type === "value-stream" && steps.includes(key) && number !== 38;
    presentation.entities[id] = { text: { kicker: labels[concept.type], title: concept.attributes.name.value },
      ...(stage ? { stageShape: "chevron" } : {}) };
    return id;
  }
  // An item [key, first, last] spans inclusive columns. All child grids
  // inherit the stage tracks, including the empty positions of sparse rows.
  function grid(parent, ...rows) {
    const cells = {};
    const transverse_bands = rows.map((row, i) => ({
      id: "b" + i,
      items: row.flatMap((cell, index) => {
        if (!cell) return [];
        const [key, first, last] = Array.isArray(cell) ? cell : [cell, index];
        const id = add(key);
        cells[id] = { column: column(first), ...(last === undefined ? {} : { to_column: column(last) }) };
        if (parent) link("groupingContainment", parent, key, "in." + key);
        return [id];
      }),
    }));
    grids[parent ? entity(parent) : "root"] = {
      stage_columns: parent ? "inherit" : Array.from({ length: count }, (_, i) => column(i)), transverse_bands, cells,
    };
  }
  author(grid, link, key => {
    grids.root.peripheral_columns = [{ id: "segment", side: "start", items: [add(key)] }];
  });
  const hints = { vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids, fanIn: "separate", fanOut: "separate", legend: "none" };
  const id = "vp-" + number;
  const scene = { documentId: "document:" + id, schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: [profile], typeDefinitions: {}, ports: {}, resources: {}, entities, relations,
    extensions: [extension("diagram-presentation", presentation), extension("ds-layout-hints", hints)] };
  return { number, id, title, alt, scene, identities };
}

export function stream(number, sequence = ["reserve", "collect", "back"]) {
  const cross = number === 23;
  const n = sequence.length;
  const start = sequence.indexOf("reserve") + 1;
  return view(number, cross ? "Capacités et étapes" : "Flux de valeur",
    "Le stock est garanti entre la réservation et le retrait. Le dépôt est remboursé à la clôture du prêt.", n + 2, (grid, link) => {
    grid(null, [["certainty", start, start + 1], ["refund", start + 2, n + 1], ["members", 0]],
      ["demand", ["loan", 1, n], ["outcome", n + 1]],
      [...(cross ? ["planning"] : []), ["skills", 1, n]], ...(cross ? [[["common", 1, n]]] : []));
    grid("loan", sequence.map((key, i) => [key, i + 1]));
    grid("skills", sequence.map((key, i) => [skills[steps.indexOf(key)], i + 1]));
    link("association", "demand", sequence[0], "demand", { directed: { kind: "boolean", value: true } });
    link("association", "members", "demand");
    sequence.forEach((key, i) => {
      if (i) link("flow", sequence[i - 1], key);
      link("serving", skills[steps.indexOf(key)], key);
    });
    link("influence", "back", "outcome");
    link("association", "certainty", "@reserve.collect", "benefit");
    link("association", "refund", "@back.outcome", "result");
    if (cross) {
      grid("common", [["identity", 1, n]]);
      link("flow", "planning", "stock");
      link("serving", "identity", "stock");
      link("serving", "identity", "counter");
    }
  });
}

export const views = [
  stream(22), stream(23),
  view(38, "Carte du parcours", "Cinq étapes du prêt alignent objectifs, bénéfices et capacités. Deux étapes apportent un bénéfice distinct.", 5, (grid, _link, peripheral) => {
    grid(null, ...["stages", "goals", "benefits", "skills"].map(key => [[key, 0, 4]]));
    peripheral("members");
    grid("stages", steps);
    grid("goals", goals);
    grid("benefits", [null, "certainty", "ready"]);
    grid("skills", skills);
  }),
  view(39, "Parcours de Camille", "Camille confirme la date avant le retrait. Le comptoir vérifie sa carte et remet le kit. La messagerie envoie la confirmation et le reçu.", 5, (grid, link) => {
    grid(null, [null, "member", "borrower", "loanDesk"], ["need", ["journey", 1, 4]],
      [null, "notify.before", "availability", null, "notify.after"], [null, "mail", "inventory"]);
    grid("journey", [["before", 1], ["during", 2, 3], ["after", 4]]);
    grid("before", [["confirm", 1]]);
    grid("during", [["verify", 2], ["handover", 3]]);
    grid("after", [["receipt", 4]]);
    link("assignment", "member", "borrower");
    link("serving", "loanDesk", "borrower");
    link("realization", "handover", "loanDesk");
    for (const [a, b] of [["need", "confirm"], ["confirm", "verify"], ["verify", "handover"], ["handover", "receipt"]]) link("triggering", a, b);
    link("serving", "notify.before", "confirm");
    link("serving", "availability", "verify");
    link("serving", "notify.after", "receipt");
    link("realization", "mail", "notify.before");
    link("realization", "inventory", "availability");
  }),
  view(40, "Plan de service", "Le bon suit la demande du comptoir au stock. Le registre confirme le prêt, puis le comptoir remet le kit et son reçu.", 4, (grid, link) => {
    grid(null, [null, "slip", "ticket"], ["member", ["journey", 1, 2], ["clerk", 3]], [null, "booking", "delivery"],
      [null, "prepare", "inspect"], [null, "pick", "record"], [null, "inventory", "loans"]);
    grid("journey", [["apply", 1], ["receive", 2]]);
    link("assignment", "member", "apply");
    link("assignment", "clerk", "receive");
    link("access", "apply", "slip", "read", { accessMode: enumeration("read") });
    link("access", "receive", "ticket", "write", { accessMode: enumeration("write") });
    for (const [a, b] of [["apply", "booking"], ["booking", "prepare"], ["prepare", "pick"], ["pick", "inventory"],
      ["inventory", "loans"], ["loans", "record"], ["record", "inspect"], ["inspect", "delivery"], ["delivery", "receive"]]) link("flow", a, b);
  }),
  view(58, "Réservation dans l’inventaire", "Le processus interne bloque le stock, réalise le service de disponibilité et déclenche la confirmation.", 3, (grid, link) => {
    grid(null, [null, "availability"], ["accepted", "inventory", "held"]);
    grid("inventory", [["hold", 1]]);
    link("triggering", "accepted", "hold");
    link("triggering", "hold", "held");
    link("realization", "hold", "availability");
  }),
];
