import type { Count, Text } from "./contract.js";

const defaults = {
  studio: ["Ontologie", "Ontology"], home: ["Accueil", "Home"], search: ["Rechercher", "Search"],
  clearSearch: ["Effacer", "Clear search"],
  searchLabel: ["Rechercher un objet", "Find an object"], results: ["Résultats", "Results"],
  types: ["Types", "Types"], review: ["À regarder", "To review"], back: ["Retour", "Back"], path: ["Parcours", "Path"],
  name: ["Nom", "Name"], type: ["Type", "Type"], filter: ["Filtrer", "Filter"],
  nameFilter: ["Filtrer par nom", "Filter by name"], stateFilter: ["Filtrer par état", "Filter by state"],
  sortAscending: ["Tri croissant", "Ascending sort"], sortDescending: ["Tri décroissant", "Descending sort"],
  all: ["Tout", "All"], object: ["objet", "object"], objects: ["objets", "objects"],
  link: ["lien", "link"], links: ["liens", "links"],
  atLeast: ["au moins", "at least"], previous: ["Précédente", "Previous"],
  next: ["Suivante", "Next"], more: ["Voir 50 de plus", "Show 50 more"], empty: ["Aucun résultat", "No results"],
  record: ["Fiche", "Record"], neighbours: ["Voisins", "Neighbours"], noNeighbours: ["Aucun lien", "No links"],
  state: ["État", "State"], written: ["Écrit", "Written"], deduced: ["Déduit", "Deduced"],
  unknown: ["Inconnu", "Unknown"], contested: ["Contesté", "Contested"], replaced: ["Remplacé", "Replaced"],
  rejected: ["rejetés", "rejected"], showRejected: ["Voir rejetés", "Show rejected"], hideRejected: ["Masquer", "Hide rejected"],
  reason: ["Pourquoi ?", "Why?"], question: ["Question", "Question"], ask: ["À demander à", "Ask"],
  "not-found": ["Objet introuvable", "Object not found"], refused: ["Accès refusé", "Access refused"],
  unavailable: ["Données indisponibles", "Data unavailable"], invalid: ["Réponse illisible", "Unreadable response"],
  "version-changed": ["Les données ont changé", "The data has changed"],
  loading: ["Chargement", "Loading"], retry: ["Réessayer", "Retry"], reload: ["Relire", "Reload"],
  version: ["Version", "Version"], versions: ["Versions", "Versions"], technical: ["Technique", "Technical"],
  rawState: ["État reçu", "Raw state"], identifier: ["Identifiant", "Identifier"],
  copy: ["Copier", "Copy"], passage: ["Passage", "Passage"], source: ["Source", "Source"],
  noPlace: ["Emplacement non fourni", "Location not supplied"], withheld: ["Extrait non accessible", "Excerpt withheld"],
  missingExcerpt: ["Extrait non fourni", "Excerpt not supplied"], missingSource: ["Source manquante", "Missing source"],
  zone: ["Zone", "Region"], cell: ["Cellule", "Cell"], shape: ["Forme", "Shape"],
  paragraph: ["Paragraphe", "Paragraph"], page: ["Page", "Page"], document: ["Document", "Document"],
  precision: ["Précision", "Precision"], notFoundGap: ["Non trouvé", "Not found"],
  notSearched: ["Non recherché", "Not searched"], notSupplied: ["Non fourni", "Not supplied"],
  coverage: ["Ces passages se rapportent à l’objet.", "These passages cite the object."],
  stale: ["Périmé", "Out of date"], decision: ["Décision", "Decision"],
  confirmed: ["Confirmé", "Confirmed"], corrected: ["Corrigé", "Corrected"], rejectedDecision: ["Rejeté", "Rejected"],
  localCopy: ["Copie locale", "Local copy"], audience: ["Public", "Audience"], unknownDate: ["Date inconnue", "Date unknown"],
  yes: ["Oui", "Yes"], no: ["Non", "No"], formula: ["Formule", "Formula"], inputs: ["Entrées", "Inputs"],
  incoming: ["Entrant", "Incoming"], outgoing: ["Sortant", "Outgoing"],
} as const;

export type NavigatorWord = keyof typeof defaults;
export type NavigatorLabels = Partial<Record<NavigatorWord, Text>>;
export type NavigatorLocale = "fr" | "en";

export function navigatorWords(locale: NavigatorLocale, labels: NavigatorLabels = {}) {
  const format = new Intl.NumberFormat(locale);
  const text = (value: Text) => typeof value === "string" ? value : value[locale];
  const word = (id: NavigatorWord) => labels[id] === undefined ? defaults[id][locale === "fr" ? 0 : 1] : text(labels[id]!);
  function count(value: Count | number) {
    return typeof value === "number" ? format.format(value)
      : `${value.exact ? "" : `${word("atLeast")} `}${format.format(value.value)}`;
  }
  return { text, word, count, locale };
}
export type NavigatorWords = ReturnType<typeof navigatorWords>;
