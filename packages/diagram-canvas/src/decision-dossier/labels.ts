/** Interface copy, shared so that the framework wrappers read the same. */
export interface DossierLabels {
  readonly kicker: string;
  readonly questionCount: (count: number) => string;
  readonly context: string;
  readonly question: (number: number) => string;
  /** Marks the option the reader chose, in read-only mode. */
  readonly selected: string;
  readonly clearChoice: (number: number) => string;
  readonly option: (letter: string) => string;
  readonly recommended: string;
  readonly recommendation: string;
  readonly consequence: string;
  readonly comment: (number: number) => string;
  readonly commentPlaceholder: string;
  readonly generalComment: string;
  readonly annexes: string;
  readonly answer: string;
  readonly answerHint: string;
  readonly copy: string;
  readonly copied: string;
  readonly copyFailed: string;
  readonly answerText: string;
  readonly reset: string;
  readonly allRecommended: string;
  readonly offRecommendation: (count: number, total: number) => string;
  readonly unanswered: (count: number) => string;
  readonly storageFailed: string;
  readonly invalid: string;
  readonly visualFailed: (title: string) => string;
  readonly visualMissing: (name: string) => string;
  readonly foldAll: string;
  readonly unfoldAll: string;
  readonly scene: DossierSceneLabels;
}

/** Labels of the scene host controls. */
export interface DossierSceneLabels {
  readonly "navigator": string;
  readonly step: string;
  readonly scenario: string;
  readonly count: string;
  readonly node: string;
  readonly previous: string;
  readonly next: string;
  readonly allScenarios: string;
  readonly memberCount: { readonly one: string; readonly other: string };
  readonly controls: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly fit: string;
  readonly viewAll: string;
  readonly fullscreen: string;
  readonly zoomLevel: (percent: number) => string;
  readonly viewport: string;
  readonly expand: (title: string) => string;
  readonly collapse: (title: string) => string;
  readonly contains: string;
  readonly legend: string;
}

export type DossierLocale = "fr" | "en";

const FR: DossierLabels = {
  kicker: "Dossier de décision",
  questionCount: (count) => `${count} question${count > 1 ? "s" : ""}`,
  context: "Contexte",
  question: (number) => `Q${number}`,
  selected: "Option retenue",
  clearChoice: (number) => `Effacer le choix Q${number}`,
  option: (letter) => `Option ${letter}`,
  recommended: "Recommandé",
  recommendation: "Recommandation",
  consequence: "Conséquence",
  comment: (number) => `Commentaire Q${number}`,
  commentPlaceholder: "Commentaire libre, repris dans la réponse YAML",
  generalComment: "Commentaire général",
  annexes: "Annexes",
  answer: "Réponse YAML",
  answerHint: "Choix, commentaire de chaque question et commentaire général, à jour en continu.",
  copy: "Copier la réponse",
  copied: "Réponse copiée",
  copyFailed: "La copie automatique est refusée. Le texte est sélectionné : copiez-le au clavier.",
  answerText: "Texte de la réponse YAML",
  reset: "Tout sur la recommandation",
  allRecommended: "Toutes sur la recommandation",
  offRecommendation: (count, total) => `${count} hors recommandation sur ${total}`,
  unanswered: (count) => `${count} sans choix`,
  storageFailed: "Le brouillon n’est pas enregistré : copiez la réponse avant de quitter la page.",
  invalid: "La structure du dossier est invalide",
  visualFailed: (title) => `Visuel impossible à afficher : ${title}`,
  visualMissing: (name) => `Aucun composant enregistré pour « ${name} »`,
  foldAll: "Tout replier",
  unfoldAll: "Tout déplier",
  scene: {
    "navigator": "Navigation du scénario",
    step: "Étape",
    scenario: "Scénario",
    count: "{n}",
    node: "Composant",
    previous: "Étape précédente",
    next: "Étape suivante",
    allScenarios: "Tous les scénarios",
    memberCount: { one: "{n} élément", other: "{n} éléments" },
    controls: "Zoom et cadrage",
    zoomIn: "Zoom avant",
    zoomOut: "Zoom arrière",
    fit: "Ajuster",
    viewAll: "Tout voir",
    fullscreen: "Plein écran",
    zoomLevel: (percent) => `Zoom ${percent} %`,
    viewport: "Schéma",
    expand: (title) => `Déplier ${title}`,
    collapse: (title) => `Replier ${title}`,
    contains: "contient",
    legend: "Légende",
  },
};

const EN: DossierLabels = {
  kicker: "Decision dossier",
  questionCount: (count) => `${count} question${count === 1 ? "" : "s"}`,
  context: "Context",
  question: (number) => `Q${number}`,
  selected: "Selected option",
  clearChoice: (number) => `Clear the choice Q${number}`,
  option: (letter) => `Option ${letter}`,
  recommended: "Recommended",
  recommendation: "Recommendation",
  consequence: "Consequence",
  comment: (number) => `Comment Q${number}`,
  commentPlaceholder: "Free comment, included in the YAML answer",
  generalComment: "General comment",
  annexes: "Annexes",
  answer: "YAML answer",
  answerHint: "Choices, the comment of each question and the general comment, always up to date.",
  copy: "Copy the answer",
  copied: "Answer copied",
  copyFailed: "The browser refused to copy. The text is selected: copy it with the keyboard.",
  answerText: "Text of the YAML answer",
  reset: "Reset to recommended",
  allRecommended: "All on the recommendation",
  offRecommendation: (count, total) => `${count} of ${total} off the recommendation`,
  unanswered: (count) => `${count} without a choice`,
  storageFailed: "The draft is not saved: copy the answer before you leave the page.",
  invalid: "The structure of the dossier is invalid",
  visualFailed: (title) => `This visual cannot be displayed: ${title}`,
  visualMissing: (name) => `No component is registered for “${name}”`,
  foldAll: "Fold all",
  unfoldAll: "Unfold all",
  scene: {
    "navigator": "Scenario navigation",
    step: "Step",
    scenario: "Scenario",
    count: "{n}",
    node: "Component",
    previous: "Previous step",
    next: "Next step",
    allScenarios: "All scenarios",
    memberCount: { one: "{n} element", other: "{n} elements" },
    controls: "Zoom and framing",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit",
    viewAll: "View all",
    fullscreen: "Full screen",
    zoomLevel: (percent) => `Zoom ${percent}%`,
    viewport: "Diagram",
    expand: (title) => `Expand ${title}`,
    collapse: (title) => `Collapse ${title}`,
    contains: "contains",
    legend: "Legend",
  },
};

export function dossierLabels(locale: DossierLocale = "fr", overrides?: Partial<DossierLabels>): DossierLabels {
  return { ...(locale === "en" ? EN : FR), ...overrides };
}
