import type { EntityCardLabels, OntologyExplorerLabels } from "@sentropic/design-system-svelte";

// The shell carries no `locale` prop in Lot 1: a host localises it by passing
// EVERY string through `labels`. This is that object, so the demo is French
// while the component defaults stay English.
export const EXPLORER_LABELS_FR: OntologyExplorerLabels = {
  navigation: "Arborescence de l'ontologie",
  inspector: "Inspecteur d'entité",
  main: "Graphe de l'ontologie",
  graph: { lineage: "Vue lignée", erd: "Vue entité-relation" },
  placeholder: "La figure arrive au lot suivant : ce panneau est un emplacement nommé.",
  viewSwitch: "Vue",
  lineage: "Lignée",
  erd: "ERD",
  expandLeft: "Déployer l'arborescence",
  collapseLeft: "Replier l'arborescence",
  expandRight: "Déployer l'inspecteur",
  collapseRight: "Replier l'inspecteur",
  status: "État de l'explorateur",
  diagnostics: "Diagnostics",
  noDiagnostics: "Aucun diagnostic.",
  entities: (count) => `${count} ${count === 1 ? "entité" : "entités"}`,
  ungrouped: "Sans groupe",
  keyboardHelp: "Raccourcis clavier",
  shortcuts: {
    toggleLeft: "[ — afficher ou masquer l'arbre",
    toggleRight: "] — afficher ou masquer l'inspecteur",
    search: "Ctrl/⌘ K — aller au champ de recherche",
    escape: "Échap — effacer la sélection, puis la recherche"
  },
  empty: "Ce document ne contient aucune entité.",
  tree: {
    tree: "Arborescence de l'ontologie",
    search: "Rechercher dans l'ontologie",
    searchPlaceholder: "Rechercher un libellé ou un terme",
    noResults: "Aucune entité ne correspond à cette recherche.",
    capped: (shown, total) => `Les ${shown} premiers résultats sur ${total} — affinez la recherche.`,
    kinds: { lane: "Couloir", band: "Bande", frame: "Domaine" },
    entities: (count) => `${count} ${count === 1 ? "entité" : "entités"}`,
    inGroups: (path) => `dans ${path.join(" › ")}`
  },
  inspectorLabels: {
    empty: "Sélectionnez une entité pour l'inspecter.",
    properties: "Propriétés",
    provenance: "Provenance",
    slides: "Diapositives",
    workbooks: "Classeurs",
    neighbours: "Voisins",
    close: "Fermer l'inspecteur",
    directionIn: "entrant",
    directionOut: "sortant",
    externalHint: "s'ouvre dans un nouvel onglet"
  }
};

export const CARD_LABELS_FR: Partial<EntityCardLabels> = {
  moreRows: (hiddenCount) => `+${hiddenCount} de plus`,
  expandGroup: (label) => `Développer ${label}`,
  collapseGroup: (label) => `Replier ${label}`,
  expandFold: "Déplier la carte d'entité",
  collapseFold: "Replier la carte d'entité",
  rows: "Attributs",
  badges: {
    PK: "clé primaire",
    FK: "clé étrangère",
    UK: "clé unique",
    AK: "clé alternative",
    NN: "non nul",
    "?": "facultatif"
  }
};

