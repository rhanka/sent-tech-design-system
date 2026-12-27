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
