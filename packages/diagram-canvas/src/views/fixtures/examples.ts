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
