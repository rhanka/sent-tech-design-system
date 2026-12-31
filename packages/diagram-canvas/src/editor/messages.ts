import type { EditorReason } from "./core/contracts.js";

const messages: Record<string, readonly [string, string]> = {
  revoked: ["Editing permission has ended.", "L’autorisation de modifier a pris fin."],
  denied: ["You do not have permission for this action.", "Vous n’avez pas l’autorisation d’effectuer cette action."],
  coverage: ["This change requires all views of the document.", "Cette modification exige toutes les vues du document."],
  source: ["Open the matching project and view to edit this drawing.", "Ouvrez le projet et la vue correspondants pour modifier ce dessin."],
  profile: ["The editing rules do not match this document.", "Les règles de modification ne correspondent pas à ce document."],
  busy: ["Wait for the current save to finish.", "Attendez la fin de l’enregistrement."],
  contested: ["Someone else is editing this selection.", "Une autre personne modifie cette sélection."],
  conflict: ["Another version was saved. Your draft is still here.", "Une autre version a été enregistrée. Votre brouillon est conservé."],
  storage: ["Save failed. Your draft is still here. Try again.", "Échec de l’enregistrement. Votre brouillon est conservé. Réessayez."],
  load: ["Could not open the saved project. Check its version.", "Impossible d’ouvrir le projet enregistré. Vérifiez sa version."],
  invalid: ["The change would leave an invalid drawing.", "Cette modification rendrait le dessin invalide."],
  missing: ["Choose an occurrence in this view.", "Choisissez une occurrence dans cette vue."],
  unchanged: ["The drawing is already in this state.", "Le dessin est déjà dans cet état."],
  history: ["No further change to restore.", "Aucune autre modification à rétablir."],
  fold: ["Choose a group with children to fold.", "Choisissez un groupe avec des enfants à replier."],
  parent: ["Add this item to a zone or grouping.", "Ajoutez cet élément dans une zone ou un groupement."],
  populated: ["Remove the child drawings first.", "Retirez d’abord les dessins du groupe."],
  "delete-choice": ["Choose what to do with the contents.", "Choisissez ce qu’il faut faire du contenu."],
  "delete-warnings": ["Review the hidden content that will be deleted.", "Vérifiez le contenu masqué qui sera supprimé."],
  geometry: ["Keep the move within the drawing limits.", "Gardez le déplacement dans les limites du dessin."],
  unsupported: ["This type or endpoint is unavailable here.", "Ce type ou cette extrémité est indisponible ici."],
  dates: ["Dates required.", "Dates requises."],
  rows: ["Field rows required.", "Lignes de champs requises."],
  "message-order": ["Message order required.", "Ordre des messages requis."],
  "file-positions": ["File positions required.", "Positions du fichier requises."],
  "name-required": ["Enter a name.", "Saisissez un nom."],
  "label-too-long": ["Shorten the label.", "Raccourcissez le libellé."],
  "busy-gesture": ["Finish or cancel the current gesture.", "Terminez ou annulez le geste en cours."],
  "no-gesture": ["Choose a starting point first.", "Choisissez d’abord le point de départ."],
  "port-direction": ["Start at an output and finish at an input.", "Partez d’une sortie et terminez sur une entrée."],
  "duplicate-relation": ["This connection already exists.", "Ce lien existe déjà."],
  "duplicate-end": ["Choose two distinct ends.", "Choisissez deux extrémités distinctes."],
  "end-required": ["Drop the link end on an item.", "Déposez l’extrémité du lien sur un élément."],
  "reconnect-other-view": ["The new end needs one matching item in each affected view.", "La nouvelle extrémité exige un élément correspondant dans chaque vue concernée."],
  "bpmn-link-scope": ["Keep both ends in the same process or subprocess.", "Gardez les deux extrémités dans le même processus ou sous-processus."],
  "bpmn-link-direction": ["A flow cannot leave an end event or enter a start or boundary event.", "Un flux ne peut ni quitter un événement de fin ni entrer dans un événement de début ou de bordure."],
  "bpmn-default-source": ["A default flow must keep its source.", "Un flux par défaut doit garder sa source."],
  "bpmn-write": ["This edit cannot be saved in the BPMN file.", "Cette modification ne peut pas être enregistrée dans le fichier BPMN."],
  "bpmn-move-child": ["A child has no editable position in this drawing.", "Un élément enfant n’a pas de position modifiable dans ce dessin."],
  "duplicate-member": ["Use each member only once.", "Choisissez chaque membre une seule fois."],
  "already-selected": ["Choose another endpoint.", "Choisissez une autre extrémité."],
  "arity-out-of-range": ["Choose two to eight members.", "Choisissez de deux à huit membres."],
  "entity-ends-only": ["Choose two elements.", "Choisissez deux éléments."],
  "unsupported-target": ["Choose a compatible element.", "Choisissez un élément compatible."],
  "role-mismatch": ["Choose the required endpoints.", "Choisissez les extrémités requises."],
  "matrix-violation": ["This relationship is unavailable in that direction.", "Cette relation est interdite dans ce sens pour ces types."],
  "invalid-incident-edge": ["This type would invalidate an existing relationship.", "Ce type rendrait une relation existante invalide."],
  "junction-operator-required": ["Choose AND or OR for the junction.", "Choisissez ET ou OU pour la jonction."],
  "junction-incident-uniformity": ["Use one relationship type at a junction.", "Une jonction exige un seul type de relation."],
  "lossy-field-conversion": ["This conversion would lose a field.", "Cette conversion ferait perdre un champ."],
  "unmappable-attribute": ["The new type cannot preserve all fields.", "Le nouveau type ne peut pas conserver tous les champs."],
  "has-children": ["A card cannot contain children.", "Une carte ne peut pas contenir d’autres éléments."],
  "active-fold": ["Expand this group first.", "Dépliez d’abord ce groupe."],
  "incompatible-fold": ["This type cannot fold.", "Ce type ne peut pas se replier."],
  "invalid-nesting": ["This type cannot contain children.", "Ce type ne peut pas contenir d’autres éléments."],
};

const french: Record<string, string> = {
  link: "Lien", node: "Nœud", grouping: "Groupement", junction: "Jonction", assignment: "Affectation",
  realization: "Réalisation", serving: "Service", access: "Accès", triggering: "Déclenchement", flow: "Flux",
  specialization: "Spécialisation", aggregation: "Agrégation", "business-actor": "Acteur métier",
  "business-role": "Rôle métier", "business-object": "Objet métier", "application-component": "Composant applicatif",
  artifact: "Artefact", assessment: "Évaluation", capability: "Capacité", "communication-network": "Réseau de communication",
  constraint: "Contrainte", contract: "Contrat", "course-of-action": "Plan d’action", "data-object": "Objet de données",
  deliverable: "Livrable", device: "Appareil", "distribution-network": "Réseau de distribution", driver: "Facteur",
  equipment: "Équipement", facility: "Installation", gap: "Écart", goal: "Objectif", "implementation-event": "Événement de mise en œuvre",
  location: "Lieu", material: "Matériau", meaning: "Signification", outcome: "Résultat", path: "Chemin", principle: "Principe",
  product: "Produit", representation: "Représentation", requirement: "Exigence", resource: "Ressource",
  stakeholder: "Partie prenante", "system-software": "Logiciel système", value: "Valeur", "value-stream": "Chaîne de valeur",
  "work-package": "Lot de travail",
};
const concepts: Record<string, string> = { "process": "Processus", service: "Service", event: "Événement",
  interaction: "Interaction", interface: "Interface", collaboration: "Collaboration", function: "Fonction" };

export function localizedName(locale: string | undefined, profile: string, id: string, fallback: string) {
  if (!locale?.toLowerCase().startsWith("fr")) return fallback;
  if (profile === "generic@2" && id === "node") return "Carte";
  if (french[id]) return french[id];
  const [layer, key] = id.split("-");
  if (!key || !concepts[key]) return fallback;
  const suffix = layer === "technology" ? "technologique" : layer === "business" ? "métier"
    : ["collaboration", "function", "interaction", "interface"].includes(key) ? "applicative" : "applicatif";
  return concepts[key] + " " + suffix;
}

export function reason(locale: string | undefined, code: string, original?: EditorReason): EditorReason {
  const french = locale?.toLowerCase().startsWith("fr");
  // Pack diagnostics may include internal references. Keep them in refs,
  // never in the message read aloud by a host.
  const message = !french && code === "matrix-violation" && original ? original.message
    : (messages[code] ?? messages.invalid)![french ? 1 : 0];
  return { ...original, code, message };
}

export class Refusal extends Error {
  constructor(readonly code: string, readonly detail?: EditorReason) { super(code); }
}

export function refuse(code: string, detail?: EditorReason): never {
  throw new Refusal(code, detail);
}
