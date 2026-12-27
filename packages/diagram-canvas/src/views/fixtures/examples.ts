import type { Card, Graph, Link } from "../model.js";

const icon = (name: string) => ({ kind: "icon" as const, name });
const link = (from: string, to: string, label?: string, type = "flow", more: Partial<Link> = {}): Link => ({ id: `${from}-${to}-${type}`, from, to, type, label, ...more });
const card = (id: string, type: string, title: string, more: Partial<Card> = {}): Card => ({ id, type, title, ...more });

export const webApp: Graph = {
  cards: [
    card("region", "zone", "Région principale", { container: true, kicker: "Hébergement", marker: icon("cloud") }),
    card("secure", "zone", "Périmètre API", { container: true, parent: "region", kicker: "Groupe de sécurité", marker: icon("shield") }),
    card("users", "actor", "Utilisateurs", { rank: 0, order: 1, pins: { cell: true }, kicker: "Externe", subtitle: "Navigateur, mobile", marker: icon("people"), tone: "category5" }),
    card("identity", "component", "Identité", { rank: 0, order: 0, pins: { cell: true }, kicker: "Sécurité", subtitle: "OAuth 2.0", marker: icon("identity"), tone: "category3" }),
    card("cdn", "component", "Diffusion", { rank: 1, order: 1, pins: { cell: true }, parent: "region", kicker: "Réseau", subtitle: "CDN", marker: icon("network"), tone: "category4" }),
    card("balancer", "component", "Répartiteur", { rank: 2, order: 1, pins: { cell: true }, parent: "secure", kicker: "Réseau", subtitle: "HTTPS :443", marker: icon("graph"), tone: "category4" }),
    card("api", "component", "API", { rank: 3, order: 1, pins: { cell: true }, parent: "secure", kicker: "Service", subtitle: "port 8000", marker: icon("api"), tone: "category1" }),
    card("cache", "store", "Cache", { rank: 4, order: 0, pins: { cell: true }, parent: "region", kicker: "Données", subtitle: "Redis", marker: icon("join"), tone: "category7" }),
    card("base", "store", "Base", { rank: 4, order: 1, pins: { cell: true }, parent: "region", kicker: "Données", subtitle: "PostgreSQL", marker: icon("postgres"), tone: "category7" }),
    card("files", "store", "Fichiers", { rank: 1, order: 2, pins: { cell: true }, parent: "region", kicker: "Données", subtitle: "S3", marker: icon("s3"), tone: "category7" }),
    card("queue", "component", "File", { rank: 3, order: 2, pins: { cell: true }, parent: "region", kicker: "Messages", subtitle: "tâches en attente", marker: icon("map"), tone: "category2" }),
    card("worker", "component", "Traitement", { rank: 4, order: 2, pins: { cell: true }, parent: "region", kicker: "Service", subtitle: "tâches de fond", marker: icon("cronjob"), tone: "category1" }),
  ],
  links: [
    link("users", "cdn", "HTTPS"), link("identity", "api", "jeton vérifié", "serves"), link("cdn", "balancer"), link("cdn", "files", "statiques", "data"), link("balancer", "api"),
    link("api", "cache", "lecture"), link("api", "base", "SQL"), link("api", "queue", "dépôt", "async"), link("queue", "worker"),
  ],
  legend: [{ tone: "category1", label: "service" }, { tone: "category7", label: "données" }, { tone: "category4", label: "réseau" }, { tone: "category3", label: "sécurité" }, { tone: "category2", label: "messages" }, { tone: "category5", label: "externe" }],
};
export const agentFlow: Graph = {
  cards: [
    card("ui", "lane", "Interface", { container: true, marker: icon("window") }),
    card("runtime", "lane", "Agent", { container: true, marker: icon("robot") }),
    card("policy", "lane", "Contrôle", { container: true, marker: icon("shield") }),
    card("tools", "lane", "Outils et traces", { container: true, marker: icon("server") }),
    card("user", "event-start", "Demande reçue", { parent: "ui", rank: 0, marker: icon("user"), kicker: "Début" }),
    card("chat", "user-task", "Fil de discussion", { parent: "ui", rank: 1, subtitle: "messages et fichiers", marker: icon("window") }),
    card("final", "event-end", "Réponse envoyée", { parent: "ui", rank: 5, marker: icon("check"), kicker: "Fin" }),
    card("planner", "service-task", "Planifier", { parent: "runtime", rank: 2, subtitle: "étape suivante", marker: icon("graph") }),
    card("router", "service-task", "Choisir l’outil", { parent: "runtime", rank: 3, marker: icon("map") }),
    card("approval", "choice", "Accord requis ?", { parent: "policy", rank: 3, marker: icon("shield"), kicker: "Décision" }),
    card("blocked", "task", "Bloquer", { parent: "policy", rank: 4, subtitle: "attendre ou refuser", marker: icon("base") }),
    card("retry", "user-task", "Reformuler", { parent: "policy", rank: 5, marker: icon("user") }),
    card("context", "store", "Contexte", { parent: "tools", rank: 1, subtitle: "dépôt et mémoire", marker: icon("document") }),
    card("trace", "store", "Journal", { parent: "tools", rank: 2, subtitle: "événements", marker: icon("postgres") }),
    card("tool", "service-task", "Appeler l’outil", { parent: "tools", rank: 4, marker: icon("api") }),
    card("external", "service-task", "Service externe", { parent: "tools", rank: 5, marker: icon("cloud") }),
  ],
  links: [
    link("user", "chat"), link("chat", "planner", "plan"), link("planner", "router"), link("router", "approval", "à contrôler"), link("approval", "blocked", "refus"), link("approval", "tool", "accord"),
    link("blocked", "retry"), link("tool", "external"), link("external", "final", "résultat"), link("tool", "trace", "trace", "data"), link("context", "trace", "mémoire", "data"),
  ],
  phases: [{ label: "Réception", from: 0, to: 1 }, { label: "Plan et choix", from: 2, to: 3 }, { label: "Exécution et réponse", from: 4, to: 5 }],
};

export const analytics: Graph = {
  cards: [
    card("s1", "stage", "Sources", { container: true, kicker: "Étape 1", marker: icon("window") }), card("s2", "stage", "Collecte", { container: true, kicker: "Étape 2", marker: icon("cloud") }),
    card("s3", "stage", "Traitement", { container: true, kicker: "Étape 3", marker: icon("cronjob") }), card("s4", "stage", "Stockage", { container: true, kicker: "Étape 4", marker: icon("postgres") }), card("s5", "stage", "Usage", { container: true, kicker: "Étape 5", marker: icon("graph") }),
    card("web", "component", "Site web", { parent: "s1", order: 0, subtitle: "navigateur", marker: icon("web") }), card("mobile", "component", "Mobile", { parent: "s1", order: 1, subtitle: "iOS, Android", marker: icon("window") }),
    card("edge", "service", "Collecteur", { parent: "s2", subtitle: "API d’entrée", marker: icon("api") }),
    card("consent", "service", "Consentement", { parent: "s3", order: 0, subtitle: "filtre des règles", marker: icon("shield") }), card("stream", "component", "Flux", { parent: "s3", order: 1, subtitle: "événements ordonnés", marker: icon("map") }),
    card("vault", "store", "Coffre", { parent: "s4", order: 0, subtitle: "données chiffrées", marker: icon("identity") }), card("warehouse", "store", "Entrepôt", { parent: "s4", order: 1, subtitle: "tables d’analyse", marker: icon("postgres") }), card("features", "store", "Variables", { parent: "s4", order: 2, subtitle: "lot du jour", marker: icon("join") }),
    card("dash", "component", "Tableaux de bord", { parent: "s5", order: 0, subtitle: "suivi produit", marker: icon("graph") }), card("model", "component", "Modèle", { parent: "s5", order: 1, subtitle: "classement", marker: icon("brain") }),
  ],
  links: [
    link("web", "edge", "clics"), link("mobile", "edge", "événements"), link("edge", "consent", "identité"), link("edge", "stream", "acceptés"), link("consent", "vault", "table d’identité"),
    link("stream", "warehouse", "faits normalisés"), link("warehouse", "features", "agrégats", "data"), link("warehouse", "dash", "mesures"), link("features", "model", "vecteurs", "data"), link("vault", "dash", "accès restreint"),
  ],
};

export const agentRun: Graph = {
  cards: [
    card("queued", "state", "En file", { rank: 0, subtitle: "demande acceptée", marker: icon("map"), pins: { mark: "initial" } }), card("planning", "state", "Planification", { rank: 1, marker: icon("graph") }),
    card("executing", "state", "Exécution", { rank: 2, subtitle: "appels d’outils", marker: icon("cronjob") }), card("reviewing", "state", "Relecture", { rank: 3, marker: icon("check") }), card("completed", "state", "Terminée", { rank: 4, subtitle: "réponse finale", marker: icon("release"), tone: "category5", pins: { mark: "final" } }),
    card("approval", "state", "À approuver", { rank: 1, order: 1, subtitle: "décision humaine", marker: icon("shield"), tone: "category6" }), card("failed", "state", "En échec", { rank: 2, order: 1, subtitle: "erreur récupérable", marker: icon("base"), tone: "category3" }), card("blocked", "state", "Bloquée", { rank: 3, order: 1, subtitle: "réponse attendue", marker: icon("user"), tone: "category6" }),
    card("cancelled", "state", "Annulée", { rank: 1, order: 2, marker: icon("document"), tone: "category3", pins: { mark: "final" } }), card("expired", "state", "Expirée", { rank: 3, order: 2, marker: icon("document"), tone: "category3", pins: { mark: "final" } }),
  ],
  links: [
    link("queued", "planning", "départ"), link("planning", "executing", "plan prêt"), link("executing", "reviewing", "étapes finies"), link("reviewing", "completed", "conforme"),
    link("executing", "approval", "action risquée"), link("approval", "executing", "approuvée"), link("executing", "failed", "erreur"), link("failed", "executing", "nouvel essai", "async"),
    link("reviewing", "blocked", "question"), link("blocked", "reviewing", "réponse"), link("approval", "cancelled", "refus"), link("blocked", "expired", "24 h sans réponse"),
  ],
  legend: [{ tone: "category6", label: "attente" }, { tone: "category3", label: "échec ou arrêt" }, { tone: "category5", label: "succès" }],
};
export const cacheMiss: Graph = {
  cards: [
    card("user", "actor", "Utilisateur", { subtitle: "navigateur", marker: icon("user") }), card("web", "component", "Site web", { subtitle: "page rendue", marker: icon("web") }), card("api", "component", "API", { subtitle: "commandes", marker: icon("api") }), card("auth", "service", "Identité", { subtitle: "jetons", marker: icon("identity") }),
    card("redis", "store", "Cache", { subtitle: "60 secondes", marker: icon("join") }), card("db", "store", "Base", { subtitle: "PostgreSQL", marker: icon("postgres") }), card("trace", "component", "Journal", { subtitle: "traces", marker: icon("document") }),
  ],
  links: [
    link("user", "web", "ouvre la page"), link("web", "api", "GET /tableau"), link("api", "auth", "vérifie le jeton"), link("auth", "api", "jeton valide", "return"), link("api", "redis", "lit le cache"), link("redis", "api", "absent", "return"),
    link("api", "db", "lit le profil"), link("db", "api", "lignes", "return"), link("api", "redis", "remplit le cache", "async"), link("api", "trace", "journalise", "async"), link("api", "web", "200 JSON", "return"), link("web", "user", "affiche", "return"),
  ],
  phases: [{ label: "Demande", from: 0, to: 3 }, { label: "Repli sur la base", from: 4, to: 7 }, { label: "Réponse", from: 8, to: 11 }],
};

export const paymentTypes: Graph = {
  cards: [
    card("service", "class", "ServiceCommande", { rank: 0, order: 0, rows: [{ name: "− passerelle", type: "PasserellePaiement", section: "a" }, { name: "+ créer(panier)", type: "Commande", section: "m" }, { name: "+ encaisser(commande)", type: "Reçu", section: "m" }] }),
    card("gateway", "class", "PasserellePaiement", { rank: 0, order: 1.5, kicker: "«interface»", tone: "category1", rows: [{ name: "+ payer(montant)", type: "Résultat", section: "m" }] }),
    card("order", "class", "Commande", { rank: 1, order: 0, rows: [{ name: "+ id", type: "IdCommande", section: "a" }, { name: "+ montant", type: "Montant", section: "a" }, { name: "+ état", type: "État", section: "a" }, { name: "+ marquerPayée()", section: "m" }] }),
    card("card", "class", "PaiementCarte", { rank: 1, order: 1, rows: [{ name: "+ payer(montant)", type: "Résultat", section: "m" }] }),
    card("wallet", "class", "PaiementCompte", { rank: 1, order: 2, rows: [{ name: "+ payer(montant)", type: "Résultat", section: "m" }] }),
  ],
  links: [link("service", "gateway", "paie par", "creates"), link("service", "order", "crée", "creates"), link("card", "gateway", undefined, "implements"), link("wallet", "gateway", undefined, "implements")],
};

const person = (id: string, name: string, role: string, parent: string, tone: string): Card => card(id, "person", name, { parent, subtitle: role, kicker: "Personne", tone, marker: { kind: "avatar", initials: name.split(" ").map((part) => part[0]).join("") } });
export const organisation: Graph = {
  cards: [
    card("platform", "org", "Plateforme de paiement", { container: true, subtitle: "6 personnes", kicker: "Direction", marker: icon("base") }),
    card("orders", "org", "Commandes", { container: true, parent: "platform", subtitle: "2 personnes", kicker: "Équipe", tone: "category1", marker: icon("people") }),
    card("payments", "org", "Paiements", { container: true, parent: "platform", subtitle: "2 personnes", kicker: "Équipe", tone: "category5", marker: icon("people") }),
    card("operations", "org", "Opérations", { container: true, parent: "platform", subtitle: "2 personnes", kicker: "Équipe", tone: "category2", marker: icon("people") }),
    person("p1", "Nadia Roche", "création", "orders", "category1"), person("p2", "Yanis Colin", "annulation", "orders", "category1"),
    person("p3", "Léa Morel", "carte bancaire", "payments", "category5"), person("p4", "Omar Diallo", "compte client", "payments", "category5"),
    person("p5", "Inès Faure", "remboursements", "operations", "category2"), person("p6", "Paul Giraud", "rapprochement", "operations", "category2"),
  ],
  links: [],
};

export const incident: Graph = {
  axis: { unit: "clock", base: 600 },
  cards: [
    card("release", "lane", "Mise en production", { container: true, marker: icon("release") }), card("monitoring", "lane", "Surveillance", { container: true, marker: icon("graph") }), card("response", "lane", "Réponse", { container: true, marker: icon("people") }),
    card("deploy", "milestone", "Version 2.4 déployée", { parent: "release", start: 0, when: "10:00", subtitle: "elle reçoit les paiements", tone: "category1", marker: icon("release") }),
    card("alert", "milestone", "Alerte paiement", { parent: "monitoring", start: 5, when: "10:05", subtitle: "taux d’erreur trop haut", tone: "category3", marker: icon("shield") }),
    card("rollback", "milestone", "Retour arrière", { parent: "response", start: 10, when: "10:10", subtitle: "l’astreinte revient à 2.3", tone: "category2", marker: icon("user") }),
    card("recovered", "milestone", "Mesures normales", { parent: "monitoring", start: 15, when: "10:15", subtitle: "les paiements repassent", tone: "category5", marker: icon("check") }),
    card("closed", "milestone", "Incident clos", { parent: "response", start: 20, when: "10:20", subtitle: "stabilité confirmée", tone: "category2", marker: icon("document") }),
  ],
  links: [],
  legend: [{ tone: "category1", label: "changement" }, { tone: "category3", label: "alerte" }, { tone: "category2", label: "action" }, { tone: "category5", label: "retour à la normale" }],
};

// ---- erd@1: a document of the engine, grouped by domain
interface Column { readonly name: string; readonly type: string; readonly key?: "pk" | "fk" | "uk"; readonly to?: string; readonly nullable?: boolean }
const tables: Record<string, readonly Column[]> = {
  client: [{ name: "id", type: "bigint", key: "pk" }, { name: "courriel", type: "varchar(255)", key: "uk" }, { name: "nom", type: "varchar(120)" }, { name: "cree_le", type: "timestamptz" }],
  commande: [{ name: "id", type: "bigint", key: "pk" }, { name: "client_id", type: "bigint", key: "fk", to: "client" }, { name: "etat", type: "varchar(32)" }, { name: "total", type: "numeric(12,2)" }, { name: "passee_le", type: "timestamptz" }],
  paiement: [{ name: "id", type: "bigint", key: "pk" }, { name: "commande_id", type: "bigint", key: "fk", to: "commande" }, { name: "moyen", type: "varchar(32)" }, { name: "montant", type: "numeric(12,2)" }, { name: "paye_le", type: "timestamptz", nullable: true }],
  stock: [{ name: "id", type: "bigint", key: "pk" }, { name: "produit_id", type: "bigint", key: "fk", to: "produit" }, { name: "entrepot", type: "varchar(16)" }, { name: "quantite", type: "int" }],
  produit: [{ name: "id", type: "bigint", key: "pk" }, { name: "reference", type: "varchar(64)", key: "uk" }, { name: "libelle", type: "varchar(160)" }, { name: "prix", type: "numeric(12,2)" }, { name: "actif", type: "boolean" }],
  ligne: [{ name: "id", type: "bigint", key: "pk" }, { name: "commande_id", type: "bigint", key: "fk", to: "commande" }, { name: "produit_id", type: "bigint", key: "fk", to: "produit" }, { name: "quantite", type: "int" }, { name: "prix_unitaire", type: "numeric(12,2)" }],
};
const relations = [["client", "commande", "passe", "1..1", "0..n"], ["commande", "paiement", "règle", "1..1", "0..n"], ["commande", "ligne", "contient", "1..1", "1..n"], ["produit", "ligne", "figure dans", "1..1", "0..n"], ["produit", "stock", "disponible", "1..1", "0..n"]] as const;
const text = (value: string) => ({ kind: "text" as const, value });
const flag = (value: boolean) => ({ kind: "boolean" as const, value });
export const erdDocument = {
  documentId: "document:orders", schemaVersion: { major: 1, minor: 1 }, revision: 0, profileRefs: ["erd@1"], typeDefinitions: {}, resources: {}, extensions: [],
  entities: Object.fromEntries(Object.keys(tables).map((name) => [`entity:${name}`, { id: `entity:${name}`, profile: "erd@1", type: "entity", attributes: { name: text(name) } }])),
  ports: Object.fromEntries(Object.entries(tables).flatMap(([owner, columns]) => columns.map((column, ordinal) => [`port:${owner}.${column.name}`, {
    id: `port:${owner}.${column.name}`, owner: `entity:${owner}`, type: "field", name: column.name, direction: "bidirectional", labels: [],
    attributes: { dataType: text(column.type), ordinal: { kind: "number", value: ordinal }, nullable: flag(column.nullable === true), ...(column.key === "pk" ? { pk: flag(true) } : {}), ...(column.key === "uk" ? { uk: flag(true) } : {}), ...(column.key === "fk" ? { fk: { kind: "reference", target: `port:${column.to}.id` } } : {}) },
  }]))),
  relations: Object.fromEntries(relations.map(([from, to, label, a, b]) => [`relation:${from}-${to}`, {
    id: `relation:${from}-${to}`, profile: "erd@1", type: "relationship", endpoints: [{ role: "from", target: `entity:${from}` }, { role: "to", target: `entity:${to}` }],
    attributes: { name: text(label), label: text(label), fromCardinality: { kind: "enum", value: a === "1..1" ? "1" : a }, toCardinality: { kind: "enum", value: b } },
  }])),
};
const table = (name: string, parent: string, rank: number, order: number): Card => card(`t-${name}`, "entity", name, { parent, rank, order, pins: { document: erdDocument, entity: `entity:${name}` } });
export const orderTables: Graph = {
  cards: [
    card("accounts", "group", "Comptes", { container: true, kicker: "Domaine", marker: icon("people"), tone: "category4" }), card("sales", "group", "Vente", { container: true, kicker: "Domaine", marker: icon("document"), tone: "category1" }), card("catalog", "group", "Catalogue", { container: true, kicker: "Domaine", marker: icon("base"), tone: "category2" }), card("lines", "group", "Lignes", { container: true, kicker: "Domaine", marker: icon("check"), tone: "category5" }),
    table("client", "accounts", 0, 0), table("commande", "sales", 1, 0), table("paiement", "sales", 2, 0), table("stock", "catalog", 0, 1), table("produit", "catalog", 1, 1), table("ligne", "lines", 2, 1),
  ],
  links: relations.map(([from, to, label, a, b]) => ({ id: `r-${from}-${to}`, from: `t-${from}`, to: `t-${to}`, type: "relationship", label, ends: [a === "1..1" ? "1" : a, b] as const })),
};
