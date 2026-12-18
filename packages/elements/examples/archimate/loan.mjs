import { ARCHIMATE_CATALOGUE } from "@sentropic/diagram-core";
import { motivationViews } from "./motivation.mjs";

const profile = "archimate@2";
const entity = key => "entity:" + key;
const relation = key => "relation:" + key;
const column = index => "c" + index;
const text = value => ({ kind: "text", value });
const enumeration = value => ({ kind: "enum", value });

// A single catalogue for all projections. An occurrence can point back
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
define("outcome", "Résultat", { outcome: "Prêt clôturé", fast: "Retrait rapide", booked: "Outil réservé" });
define("value-stream", "Flux de valeur", {
  loan: "Prêt", request: "Demander", reserve: "Réserver", collect: "Retirer", use: "Utiliser", back: "Rendre",
});
define("value", "Valeur", { certainty: "Stock garanti", ready: "Kit prêt à servir", refund: "Dépôt remboursé" });
define("goal", "Objectif", {
  find: "Trouver le bon outil", date: "Choisir une date", wait: "Attendre peu", safe: "Travailler en sécurité", proof: "Obtenir un reçu",
});
define("capability", "Capacité", {
  search: "Recherche", stock: "Gestion du stock", counter: "Service au comptoir", help: "Assistance", check: "Inspection", identity: "Identification", planning: "Planification",
  budget: "Budget", policy: "Règles de prêt", advice: "Conseil", intake: "Accueil",
  catalogue: "Catalogue", dates: "Calendrier", matching: "Choix du kit", review: "Validation",
  training: "Formation", fitting: "Réglage", packing: "Préparation", safety: "Sécurité",
  returns: "Restitution", repair: "Réparation", refunding: "Caution", logistics: "Logistique",
  risk: "Risques", privacy: "Confidentialité", finance: "Comptabilité", staff: "Personnel", supply: "Achats",
});
define("grouping", "Groupement", { stages: "Étapes", goals: "Objectifs", benefits: "Bénéfices", skills: "Capacités", common: "Socle", strategy: "Pilotage", selection: "Réservation", desk: "Retrait", closing: "Retour",
  key: "Légende", segment: "Membres actifs", evidence: "Evidence", actions: "Customer Actions", front: "Front-stage",
  backstage: "Back-stage", support: "Support Processes", systems: "Support System" });
define("business-actor", "Acteur métier", { member: "Camille", clerk: "Accueil", manager: "Responsable" });
define("business-role", "Rôle métier", { borrower: "Emprunteur" });
define("business-service", "Service métier", { loanDesk: "Prêt au comptoir", booking: "Réservation", delivery: "Remise du kit" });
define("business-event", "Événement métier", { need: "Demande reçue" });
define("business-process", "Processus", {
  journey: "Parcours", before: "1. Avant", during: "2. Au comptoir", after: "3. Après", queue: "Attendre son tour", approve: "Autoriser le prêt", send: "Envoyer le bon", confirm: "Confirmer la date",
  verify: "Vérifier la carte", handover: "Remettre le kit", receipt: "Émettre le reçu",
  apply: "Demander le kit", receive: "Recevoir le kit", prepare: "Préparer le kit", inspect: "Vérifier le contenu",
  pick: "Sortir du stock", record: "Enregistrer le prêt",
});
define("representation", "Document", { slip: "Bon de réservation", ticket: "Reçu de prêt" });
define("application-service", "Service applicatif", { availability: "Disponibilité", notify: "Notification", signUp: "Inscription", waiting: "File d’attente", file: "Dossier membre" });
define("application-component", "Composant", { inventory: "Inventaire", mail: "Portail", line: "Borne", membersDb: "Fichier membres", loans: "Registre des prêts" });
define("application-process", "Proc. applicatif", { hold: "Bloquer le stock" });
define("application-event", "Évén. applicatif", { accepted: "Demande validée", held: "Outil réservé" });

function extension(namespace, payload) {
  const source = JSON.stringify(payload);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(source)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return { namespace: "sentropic:" + namespace, schemaVersion: "2", scope: { kind: "document" },
    validation: "validated", contentHash: "fnv1a64:" + hash.toString(16).padStart(16, "0"), source };
}

export const steps = ["request", "reserve", "collect", "use", "back"];

const mapRows = [
  [steps], [[null, "find", "wait", "safe"], [null, "booked", "fast"]],
  [[null, "certainty", null, null, "refund"]], [[null, "stock", "counter", "help", "check"], [null, null, "packing"]],
];
export const stages = steps.map((_, i) => mapRows.map(rows => rows
  .map(row => concepts[row[i]]?.attributes.name.value).filter(Boolean).join(" · ") || "—"));

function view(number, title, alt, count, author) {
  const entities = {}, relations = {}, grids = {}, identities = {};
  const presentation = { anatomy: "v2", align: "center", keepStageColumns: true,
    ...([5, 23].includes(number) ? { archimateCardAspect: "4:3" } : {}), entities: {}, relations: {}, legend: "none" };
  function link(type, from, to, key = from + "." + to, label, attributes = {}, labelPlacement) {
    const id = relation(key);
    if (relations[id]) throw Error(id);
    const roles = type === "groupingContainment" ? ["parent", "child"] : ["source", "target"];
    const endpoints = [from, to].map((item, index) => ({
      role: roles[index], target: item.startsWith("@") ? relation(item.slice(1)) : entity(item),
    }));
    relations[id] = { id, profile, type, endpoints, attributes };
    if (label) presentation.relations[id] = { label, labelPlacement };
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
      ...(key !== identity ? { concept: identity } : {}),
      ...(stage ? { stageShape: "chevron" } : {}) };
    return id;
  }
  function grid(parent, ...rows) {
    const local = Array.isArray(parent);
    const tracks = local ? parent[1] : count;
    if (local) parent = parent[0];
    const cells = {};
    const transverse_bands = rows.map((row, i) => ({
      id: "b" + i,
      items: row.flatMap((cell, index) => {
        if (!cell) return [];
        const [key, first, last, toBand] = Array.isArray(cell) ? cell : [cell, index];
        const id = add(key);
        cells[id] = { column: column(first), ...(toBand === undefined ? {} : { to_band: "b" + toBand }), ...(last === undefined ? {} : { to_column: column(last) }) };
        if (parent) link("groupingContainment", parent, key, "in." + key);
        return [id];
      }),
    }));
    grids[parent ? entity(parent) : "root"] = {
      stage_columns: parent && !local ? "inherit" : Array.from({ length: tracks }, (_, i) => column(i)), transverse_bands, cells,
    };
  }
  author(grid, link, (key, options) => Object.assign(presentation.entities[entity(key)], options));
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
  const start = i => 1 + i;
  const last = start(n);
  const pos = key => sequence.indexOf(key);
  const groups = { request: "strategy", reserve: "selection", collect: "desk", back: "closing" };
  return view(number, cross ? "Capacités et étapes" : "Flux de valeur",
    "Le stock est garanti entre la réservation et le retrait. Le dépôt est remboursé à la clôture du prêt.", last + 2, (grid, link) => {
    const values = [["certainty", start(pos("reserve"))], ["ready", start(pos("collect")), start(pos("back"))], ["refund", last]];
    grid(null, [...values, ["members", last + 1]],
      ["demand", ["loan", 1, last - 1], ["outcome", last + 1]],
      [...(cross ? ["strategy"] : []), ...sequence.map((key, i) => [groups[key], start(i)])],
      ...(cross ? [[["common", 0, last - 1]]] : []));
    grid("loan", sequence.map((key, i) => [key, start(i)]));
    const rows = {
      request: [["advice"], ["intake"]],
      reserve: cross ? [["intake", "advice"], ["matching", "dates"], ["catalogue", "stock"]] : [["search"], ["stock"]],
      collect: cross ? [["counter", "packing"], ["fitting", "training"], ["safety", "help"]] : [["counter"], ["help"]],
      back: cross ? [["returns", "check"], ["repair", "refunding"]] : [["check"], ["refunding"]],
    };
    sequence.forEach((key, i) => {
      grid([groups[key], rows[key][0].length], ...rows[key]);
      if (i) link("flow", sequence[i - 1], key, undefined, "flow");
      link("serving", groups[key], key, undefined, "serving");
    });
    link("association", "demand", sequence[0], "demand", cross ? undefined : "association");
    link("association", "members", "outcome", undefined, cross ? undefined : "associate");
    link("influence", "back", "outcome", undefined, "influencing");
    link("association", "certainty", "@reserve.collect", "benefit", "associate");
    link("association", "ready", "@collect.back", "kit", "associate");
    link("association", "refund", "@back.outcome", "result", "associate");
    if (cross) {
      grid(["strategy", 1], ["planning"], ["budget"], ["policy"]);
      grid(["common", 6], ["logistics", "risk", "privacy", "finance", "staff", "supply"]);
      link("flow", "strategy", "loan", undefined, "flow");
      for (const group of ["strategy", "selection", "desk", "closing"]) link("serving", "common", group, undefined, "serving");
    }
  });
}

export const views = [
  stream(22), stream(23),
  view(38, "Carte du parcours", "Le prêt d’outils des membres. Cinq étapes alignent objectifs, résultats, valeurs et capacités.", 6, (grid, _link, decorate) => {
    const bands = ["stages", "goals", "benefits", "skills"];
    grid(null, ...bands.map((key, i) => [i ? null : "segment", [key, 1, 5]]));
    grid("segment", ["members"]);
    decorate("segment", { text: { kicker: "Segment", title: "Membres actifs", detail: "Prêt d’outils" } });
    bands.forEach((key, i) => {
      grid(key, ...mapRows[i].map(row => [null, ...row]));
      decorate(key, { bandLayer: ["application", "motivation", "motivation", "strategy"][i], ...(i ? { columnCount: 5 } : {}) });
    });
  }),
  view(39, "Parcours de Camille", "Camille confirme la date, présente sa carte, attend son tour et retire le kit. Le portail l’avertit à deux étapes.", 6, (grid, link, decorate) => {
    grid(null, [null, null, "member", "borrower", ["key", 4, 5]], [null, null, null, "loanDesk"], ["need", ["journey", 1, 5]],
      [null, "signUp", "notify.before", "waiting", "file", "notify.after"], [null, ["mail.before", 1, 2], ["line", 3], ["membersDb", 4], ["mail.after", 5]]);
    decorate("key", { form: "card", layerLegend: true, text: { title: "Légende", kicker: "Couches", body: "Métier", subtitle: "Application" } });
    grid("journey", [["before", 1], ["during", 2, 4], ["after", 5]]);
    grid("before", [["confirm", 1]]);
    grid("during", [["verify", 2], ["queue", 3], ["handover", 4]]);
    grid("after", [["receipt", 5]]);
    link("assignment", "member", "borrower", undefined, "assignment", {}, "offset");
    link("serving", "loanDesk", "borrower", undefined, "serving");
    link("realization", "journey", "loanDesk", undefined, "realization");
    link("triggering", "need", "journey", undefined, "trigger");
    for (const [a, b] of [["before", "during"], ["verify", "queue"], ["queue", "handover"], ["during", "after"]]) link("triggering", a, b);
    for (const [app, service, step] of [
      ["mail.before", "signUp", "confirm"], ["mail.before", "notify.before", "verify"], ["line", "waiting", "queue"],
      ["membersDb", "file", "handover"], ["mail.after", "notify.after", "receipt"],
    ]) {
      link("serving", service, step, undefined, service === "signUp" ? "serving" : undefined);
      link("realization", app, service, undefined, service === "signUp" ? "realization" : undefined);
    }
  }),
  view(40, "Plan de service", "Le bon de réservation descend du comptoir à l’inventaire. Le portail transmet la décision au comptoir et au membre.", 4, (grid, link, decorate) => {
    const bands = ["evidence", "actions", "front", "backstage", "support", "systems"];
    grid(null, ...bands.map(key => [[key, 0, 3]]));
    bands.forEach((key, i) => decorate(key, { bandLayer: i < 2 || i === 5 ? "application" : "business" }));
    grid("evidence", [null, "slip", null, "ticket"]);
    grid("actions", ["member", ["journey", 1, 3]]);
    grid("journey", [null, "apply", null, "receive"]);
    grid("front", [null, "booking", null, "delivery"]);
    grid("backstage", ["clerk", "prepare"]);
    grid("support", ["manager", "pick", "approve", "send"]);
    grid("systems", [null, "inventory", "loans", "mail"]);
    for (const [a,b] of [["member", "journey"], ["clerk", "prepare"], ["manager", "pick"]]) link("assignment", a, b);
    link("access", "apply", "slip", "read", undefined, { accessMode: enumeration("read") });
    link("access", "receive", "ticket", "write", undefined, { accessMode: enumeration("write") });
    for (const [a, b] of [["apply", "booking"], ["booking", "prepare"], ["prepare", "pick"], ["pick", "approve"],
      ["pick", "inventory"], ["approve", "loans"], ["send", "mail"], ["inventory", "loans"], ["mail", "loans"],
      ["send", "delivery"], ["delivery", "receive"]]) link("flow", a, b);
  }),
  view(58, "Réservation dans l’inventaire", "Le processus interne bloque le stock, réalise le service de disponibilité et déclenche la confirmation.", 2, (grid, link) => {
    grid(null, ["availability"], [["inventory", 0, undefined, 2], "held"], [null, "accepted"]);
    grid("inventory", ["hold"]);
    link("triggering", "accepted", "hold", undefined, "trigger");
    link("triggering", "hold", "held", undefined, "trigger");
    link("realization", "hold", "availability", undefined, "realization");
  }),
  ...motivationViews(define, view),
];
