import type { DiagramSceneFigureLabels } from "./diagramSceneTypes.js";
import { DEFAULT_FLOW_STRINGS } from "./flowModel.js";
import type { LegendLocale } from "./linkLegend.js";

// Published French terms from ArchiLanguagePack-fr and the French Visual
// Paradigm ArchiMate guides. The lane report records the source for each term.
const frenchArchimateElements: Readonly<Record<string, string>> = Object.freeze({
  "application-collaboration": "collaboration applicative",
  "application-component": "composant applicatif",
  "application-event": "événement d’application",
  "application-function": "fonction d’application",
  "application-interaction": "interaction applicative",
  "application-interface": "interface applicative",
  "application-process": "processus d’application",
  "application-service": "service applicatif",
  artifact: "artefact",
  assessment: "évaluation",
  "business-actor": "acteur métier",
  "business-collaboration": "collaboration métier",
  "business-event": "événement métier",
  "business-function": "fonction métier",
  "business-interaction": "interaction métier",
  "business-interface": "interface métier",
  "business-object": "objet métier",
  "business-process": "processus métier",
  "business-role": "rôle métier",
  "business-service": "service métier",
  capability: "capacité",
  "communication-network": "réseau de communication",
  constraint: "contrainte",
  contract: "contrat",
  "course-of-action": "plan d’action",
  "data-object": "objet de données",
  deliverable: "livrable",
  device: "appareil",
  "distribution-network": "réseau de distribution",
  driver: "moteur",
  equipment: "équipement",
  facility: "établissement",
  gap: "écart",
  goal: "objectif",
  grouping: "regroupement",
  "implementation-event": "événement d’implémentation",
  junction: "nœud de jonction",
  location: "localisation",
  material: "matériau",
  meaning: "signification",
  node: "nœud",
  outcome: "résultat",
  path: "chemin de communication",
  plateau: "plateau",
  principle: "principe",
  product: "produit",
  representation: "représentation",
  requirement: "exigence",
  resource: "ressource",
  stakeholder: "partie prenante",
  "system-software": "logiciel système",
  "technology-collaboration": "collaboration technologique",
  "technology-event": "événement technologique",
  "technology-function": "fonction technologique",
  "technology-interaction": "interaction technologique",
  "technology-interface": "interface technologique",
  "technology-process": "processus technologique",
  "technology-service": "service technologique",
  value: "valeur",
  "value-stream": "flux de valeur",
  "work-package": "lot de travail",
});

const frenchArchimateRelationships: Readonly<Record<string, string>> = Object.freeze({
  aggregation: "agrégation",
  association: "association",
  composition: "composition",
  flow: "flux",
  "flow-step": "étape",
  groupingContainment: "comprend",
  realization: "réalisation",
});

type OptionalDefault = "contains" | "viewAll" | "fullscreen" | "edit" | "done" | "editorError"
  | "editorEntryUnavailable" | "editorSlotUnavailable" | "unavailable" | "zoomReadout";
type ResolvedLabels = Omit<DiagramSceneFigureLabels, "portrait"> & Required<Pick<DiagramSceneFigureLabels, OptionalDefault>> & { portrait?: string };

export const DEFAULT_SCENE_LABELS: ResolvedLabels = Object.freeze({
  ...DEFAULT_FLOW_STRINGS,
  controls: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit",
  viewAll: "View all",
  fullscreen: "Fullscreen",
  edit: "Edit",
  done: "Done",
  editorError: (message: string) => `Editing unavailable: ${message}`,
  editorEntryUnavailable: "the editor entry resolved without an attach function",
  editorSlotUnavailable: "the editor slot is unavailable",
  unavailable: (code: string) => `Diagram unavailable (${code})`,
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  zoomReadout: (percent: number) => `${percent} %`,
  viewport: "Diagram",
  expand: (title: string) => `Expand ${title}`,
  collapse: (title: string) => `Collapse ${title}`,
  contains: "includes",
  legend: "Legend",
});

const FRENCH_SCENE_LABELS: ResolvedLabels = Object.freeze({
  navigator: "Navigation du parcours",
  step: "Étape",
  scenario: "Scénario",
  count: "{n}",
  node: "Composant",
  previous: "Précédent",
  next: "Suivant",
  allScenarios: "Tous les scénarios",
  controls: "Zoom",
  zoomIn: "Zoom avant",
  zoomOut: "Zoom arrière",
  fit: "Ajuster",
  viewAll: "Tout voir",
  fullscreen: "Plein écran",
  edit: "Modifier",
  done: "Terminer",
  editorError: (message: string) => `Édition indisponible : ${message}`,
  editorEntryUnavailable: "le point d’entrée de l’éditeur ne fournit aucune fonction de montage",
  editorSlotUnavailable: "la zone de montage de l’éditeur est indisponible",
  unavailable: () => "Diagramme indisponible",
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  zoomReadout: (percent: number) => `${percent} %`,
  viewport: "Diagramme",
  expand: (title: string) => `Déplier ${title}`,
  collapse: (title: string) => `Replier ${title}`,
  contains: "comprend",
  legend: "Légende",
  memberCount: { one: "{n} élément", other: "{n} éléments" },
  containerTypes: { container: "conteneur", legend: "légende" },
  relationTypes: { link: "lien", association: "association", "flow-step": "étape" },
  archimateElementTypes: frenchArchimateElements,
  archimateRelationshipTypes: frenchArchimateRelationships,
  archimateElement: "élément ArchiMate",
  archimateRelationship: "relation ArchiMate",
});

function languageOf(tag?: string): LegendLocale | undefined {
  const primary = tag?.trim().toLowerCase().split("-")[0];
  return primary === "fr" || primary === "en" ? primary : undefined;
}

/** Resolve once for the whole figure. The other diagram profiles keep their existing defaults. */
export function resolveSceneLocale(
  profileRefs: readonly string[],
  explicit?: string,
  pageLanguage?: string,
): LegendLocale | undefined {
  if (profileRefs.includes("process@1") || !profileRefs.some((profile) => profile === "generic@2" || profile === "archimate@2")) {
    return undefined;
  }
  return languageOf(explicit) ?? languageOf(pageLanguage) ?? "en";
}

export function resolveSceneLabels(locale?: LegendLocale, overrides?: Partial<DiagramSceneFigureLabels>): ResolvedLabels {
  const defaults = locale === "fr" ? FRENCH_SCENE_LABELS : DEFAULT_SCENE_LABELS;
  if (overrides === undefined) return defaults;
  const { portrait, ...custom } = overrides;
  return {
    ...defaults,
    ...Object.fromEntries(Object.entries(custom).filter(([, label]) => label !== undefined)),
    ...(portrait === undefined ? {} : { portrait: portrait === true ? "Portrait 9:16" : portrait }),
    ...(overrides.memberCount === undefined ? {} : { memberCount: {
      ...defaults.memberCount,
      ...Object.fromEntries(Object.entries(overrides.memberCount).filter(([, label]) => label !== undefined)),
    } }),
    ...(overrides.containerTypes === undefined ? {} : { containerTypes: { ...defaults.containerTypes, ...overrides.containerTypes } }),
    ...(overrides.relationTypes === undefined ? {} : { relationTypes: { ...defaults.relationTypes, ...overrides.relationTypes } }),
    ...(overrides.archimateElementTypes === undefined ? {} : { archimateElementTypes: { ...defaults.archimateElementTypes, ...overrides.archimateElementTypes } }),
    ...(overrides.archimateRelationshipTypes === undefined ? {} : { archimateRelationshipTypes: { ...defaults.archimateRelationshipTypes, ...overrides.archimateRelationshipTypes } }),
  };
}

export type ScenePresentationLabels = Pick<DiagramSceneFigureLabels,
  "memberCount" | "containerTypes" | "archimateElementTypes" | "archimateElement">;

/** Serialisable subset used both by the layout worker and the live scene painter. */
export function sceneLabelOptions(locale: LegendLocale | undefined, labels: DiagramSceneFigureLabels) {
  return {
    ...(locale === undefined ? {} : { locale }),
    ...(labels.legend === undefined ? {} : { legendTitle: labels.legend }),
    ...(labels.legendMarks === undefined ? {} : { legendMarks: labels.legendMarks }),
    ...(labels.memberCount === undefined ? {} : { memberCount: labels.memberCount }),
    ...(labels.containerTypes === undefined ? {} : { containerTypes: labels.containerTypes }),
    ...(labels.archimateElementTypes === undefined ? {} : { archimateElementTypes: labels.archimateElementTypes }),
    ...(labels.archimateElement === undefined ? {} : { archimateElement: labels.archimateElement }),
  };
}
