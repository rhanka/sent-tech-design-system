// One synthetic process, used by every notation and every layout.
import type { Card, Graph, Link } from "../model.js";

const icon = (name: string) => ({ kind: "icon" as const, name });
const step = (id: string, type: string, title: string, parent: string, more: Partial<Card> = {}): Card => ({ id, type, title, parent, ...more });
const link = (from: string, to: string, label?: string, type = "flow"): Link => ({ id: `${from}-${to}`, from, to, type, label });

export const order: Graph = {
  axis: { unit: "clock", base: 540 },
  cards: [
    { id: "shop", type: "pool", title: "Boutique en ligne", kicker: "Processus", subtitle: "Traiter une commande", marker: icon("workstation"), container: true },
    { id: "sales", type: "lane", title: "Service client", kicker: "Équipe", marker: icon("people"), container: true, parent: "shop", order: 0 },
    { id: "accounts", type: "lane", title: "Comptabilité", kicker: "Équipe", marker: icon("document"), container: true, parent: "shop", order: 1 },
    { id: "stock", type: "lane", title: "Entrepôt", kicker: "Équipe", marker: icon("base"), container: true, parent: "shop", order: 2 },
    step("received", "event-start", "Commande reçue", "sales", { marker: icon("window"), kicker: "Début", when: "9:00", start: 0, end: 2 }),
    step("check", "user-task", "Vérifier la commande", "sales", { marker: icon("check"), when: "9:05", start: 5, end: 12 }),
    step("available", "choice", "Stock disponible ?", "sales", { marker: icon("graph"), kicker: "Décision" }),
    step("notify", "send-task", "Prévenir le client", "sales", { marker: icon("user"), when: "9:15", start: 15, end: 18 }),
    step("collect", "service-task", "Encaisser le paiement", "accounts", { marker: icon("api"), when: "9:15", start: 15, end: 22 }),
    step("prepare", "subprocess", "Préparer le colis", "stock", { marker: icon("base"), when: "9:30", start: 30, end: 52, container: true }),
    step("pick", "manual-task", "Prélever les articles", "prepare", { marker: icon("check") }),
    step("pack", "manual-task", "Emballer", "prepare", { marker: icon("release") }),
    step("ship", "user-task", "Expédier le colis", "stock", { marker: icon("release"), when: "10:00", start: 60, end: 70 }),
    step("delivered", "event-end", "Commande livrée", "stock", { marker: icon("check"), kicker: "Fin", when: "10:30", start: 90, end: 92 }),
  ],
  links: [
    link("received", "check"), link("check", "available"), link("available", "notify", "non"), link("available", "collect", "oui"),
    link("collect", "prepare", "paiement reçu"), link("pick", "pack"), link("prepare", "ship"), link("ship", "delivered"),
  ],
  phases: [{ label: "Réception", from: 0, to: 2 }, { label: "Traitement", from: 3, to: 4 }, { label: "Livraison", from: 5, to: 6 }],
};
