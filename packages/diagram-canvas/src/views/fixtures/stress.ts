import { order } from "./order.js";
import type { Graph } from "../model.js";
const LONG: Readonly<Record<string, string>> = {
  shop: "Boutique en ligne de la maison mère et de ses deux filiales", sales: "Relation client et service après-vente", accounts: "Comptabilité générale et recouvrement", stock: "Entrepôt régional de la vallée",
  check: "Vérifier la commande, l’adresse de livraison du client, les remises accordées et les délais annoncés sur le site", available: "Tous les articles sont-ils en stock ?", notify: "Prévenir le client du retard par courriel", collect: "Encaisser le paiement par carte ou par virement",
  prepare: "Préparer le colis et son étiquette", pick: "Prélever les articles", ship: "Confier le colis au transporteur choisi", received: "Commande reçue par le site", delivered: "Commande livrée au client",
};
export const long = (label: boolean): Graph => ({ ...order,
  cards: order.cards.map((card) => ({ ...card, title: LONG[card.id] ?? card.title, ...(card.container ? { subtitle: "Un sous-titre assez long pour prendre deux lignes dans une boîte étroite" } : {}) })),
  links: order.links.map((link) => (label && link.label ? { ...link, label: `${link.label} et rapproché du compte` } : link)) });
