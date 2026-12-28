import type { DiagramSceneFigureLabels } from "./diagramSceneTypes.js";
import { DEFAULT_FLOW_STRINGS } from "./flowModel.js";
import type { LegendLocale } from "./linkLegend.js";

// The standalone dossier supplies only toolbar strings and the legend title.
// Regular mounts and library consumers can override the vocabulary as well.
declare const __ST_FOCUS_FIXED_LABELS__: boolean;
const fixedLabels = typeof __ST_FOCUS_FIXED_LABELS__ !== "undefined" && __ST_FOCUS_FIXED_LABELS__;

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
  access: "accès",
  aggregation: "agrégation",
  assignment: "affectation",
  association: "association",
  composition: "composition",
  flow: "flux",
  "flow-step": "étape",
  groupingContainment: "comprend",
  influence: "influence",
  realization: "réalisation",
  serving: "service",
  specialization: "spécialisation",
  triggering: "déclenchement",
});

// Both locales cover the same relationship IDs. Only these two English
// captions differ from the capitalized ID.
const englishArchimateRelationships: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.keys(frenchArchimateRelationships).map(id => [id, id[0]!.toUpperCase() + id.slice(1)])),
  "flow-step": "Step",
  groupingContainment: "Includes",
};

type OptionalDefault = "contains" | "viewAll" | "fullscreen" | "unavailable" | "zoomReadout";
type ResolvedLabels = Omit<DiagramSceneFigureLabels, "portrait"> & Required<Pick<DiagramSceneFigureLabels, OptionalDefault>> & { portrait?: string };

export const DEFAULT_SCENE_LABELS: ResolvedLabels = Object.freeze({
  ...DEFAULT_FLOW_STRINGS,
  controls: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit",
  viewAll: "View all",
  fullscreen: "Fullscreen",
  unavailable: (code: string) => `Diagram unavailable (${code})`,
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  zoomReadout: (percent: number) => `${percent} %`,
  viewport: "Diagram",
  expand: (title: string) => `Expand ${title}`,
  collapse: (title: string) => `Collapse ${title}`,
  contains: "includes",
  legend: "Legend",
});

const ENGLISH_SCENE_LABELS: ResolvedLabels = {
  ...DEFAULT_SCENE_LABELS,
  archimateRelationshipTypes: englishArchimateRelationships,
};

const FRENCH_SCENE_LABELS: ResolvedLabels = Object.freeze({
  "navigator": "Navigation du parcours",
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
  unavailable: () => "Diagramme indisponible",
  zoomLevel: DEFAULT_SCENE_LABELS.zoomLevel,
  zoomReadout: DEFAULT_SCENE_LABELS.zoomReadout,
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

export function languageOf(tag?: string): LegendLocale | undefined {
  const primary = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return primary === "fr" || primary === "en" ? primary : undefined;
}

/** Resolve once for the whole figure. The other diagram profiles keep their existing defaults. */
export function resolveSceneLocale(
  profileRefs: readonly string[],
  explicit?: string,
  pageLanguage?: string,
): LegendLocale | undefined {
  if (profileRefs.length === 0 || !profileRefs.every((profile) => profile === "generic@2" || profile === "archimate@2")) {
    return undefined;
  }
  return languageOf(explicit) ?? languageOf(pageLanguage) ?? "en";
}

type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> };

/** Omit absent options, preserving explicit false, zero and empty strings. */
export function defined<T extends object>(options: T): Defined<T> {
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as Defined<T>;
}

export function resolveSceneLabels(locale?: LegendLocale, overrides?: Partial<DiagramSceneFigureLabels>): ResolvedLabels {
  const defaults = locale === "fr" ? FRENCH_SCENE_LABELS : locale === "en" ? ENGLISH_SCENE_LABELS : DEFAULT_SCENE_LABELS;
  if (overrides === undefined) return defaults;
  // The dossier passes a complete set of flat overrides, including a string portrait caption.
  if (fixedLabels) return { ...defaults, ...overrides } as ResolvedLabels;
  const { portrait, ...custom } = overrides;
  const resolved: ResolvedLabels = {
    ...defaults,
    ...defined(custom),
    ...(portrait === undefined ? {} : { portrait: portrait === true ? "Portrait 9:16" : portrait }),
  };
  if (overrides.memberCount !== undefined) resolved.memberCount = { ...defaults.memberCount, ...defined(overrides.memberCount) };
  for (const key of ["containerTypes", "relationTypes", "archimateElementTypes", "archimateRelationshipTypes"] as const) {
    if (overrides[key] !== undefined) resolved[key] = { ...defaults[key], ...overrides[key] };
  }
  return resolved;
}

export type ScenePresentationLabels = Pick<DiagramSceneFigureLabels,
  "memberCount" | "containerTypes" | "archimateElementTypes" | "archimateElement">;

/** Serialisable subset used both by the layout worker and the live scene painter. */
export function sceneLabelOptions(
  profileRefs: readonly string[], labels: Partial<DiagramSceneFigureLabels> | undefined, locale?: string, hostLocale?: string,
) {
  const localizable = resolveSceneLocale(profileRefs) !== undefined;
  return defined({
    locale: localizable ? languageOf(locale) : undefined,
    hostLocale: localizable ? languageOf(hostLocale) : undefined,
    legendTitle: labels?.legend,
    ...(!fixedLabels && {
      legendMarks: labels?.legendMarks,
      memberCount: labels?.memberCount,
      containerTypes: labels?.containerTypes,
      archimateElementTypes: labels?.archimateElementTypes,
      archimateElement: labels?.archimateElement,
    }),
  });
}

/** Default sizing copy for an explicitly localized scene. */
export function presentationLabels(locale: LegendLocale | undefined, overrides: ScenePresentationLabels): ScenePresentationLabels {
  if (locale !== "fr") return overrides;
  const defaults = FRENCH_SCENE_LABELS;
  if (fixedLabels) return defaults;
  const archimateElement = overrides.archimateElement ?? defaults.archimateElement;
  return {
    memberCount: { ...defaults.memberCount, ...overrides.memberCount },
    containerTypes: { ...defaults.containerTypes, ...overrides.containerTypes },
    archimateElementTypes: { ...defaults.archimateElementTypes, ...overrides.archimateElementTypes },
    ...(archimateElement === undefined ? {} : { archimateElement }),
  };
}
