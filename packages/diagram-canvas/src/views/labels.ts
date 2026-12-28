import { languageOf, resolveSceneLabels } from "../presentation/diagramSceneLabels.js";
import type { BpmnDiagnostic } from "./io/bpmn-coverage.js";
import type { DiagramSceneFigureLabels } from "../presentation/diagramSceneTypes.js";

export interface ViewLabels extends Partial<DiagramSceneFigureLabels> {
  diagram?: string;
  importNotes?: string;
  importReasons?: Partial<Record<BpmnDiagnostic["code"], string>>;
  realSize?: string;
  collapseAll?: string;
  expandAll?: string;
  linkCount?: string;
  arrange?: string;
  restorePositions?: string;
  openCall?: (title: string) => string;
  fieldCount?: (n: number) => string;
  layerNames?: Readonly<Record<string, string>>;
  gatewayNames?: Readonly<Record<string, string>>;
}

const frenchTypes: Record<string, string> = {
  "business-process": "Proc. métier", "application-process": "Proc. applicatif", "business-function": "Fonct. métier", "business-event": "Évén. métier", "business-object": "Objet métier",
  "business-actor": "Acteur métier", "business-role": "Rôle métier", "business-collaboration": "Collaboration", "business-service": "Service métier", meaning: "Signification", "application-component": "Composant",
  "application-service": "Serv. applicatif", "data-object": "Donnée", node: "Nœud", grouping: "Groupement",
};
const layers = ["motivation", "strategy", "business", "application", "technology", "physical", "implementation"] as const;
const frenchLayers = ["motivation", "stratégie", "métier", "application", "technologie", "physique", "implémentation"];

export function viewLabels(locale?: string, overrides?: ViewLabels) {
  const lang = languageOf(locale), fr = lang === "fr";
  const labels = resolveSceneLabels(lang, overrides);
  const gateways: Record<string, string> = fr
    ? { parallel: "En parallèle", choice: "Choix", inclusive: "Un ou plusieurs", "event-gateway": "Selon l’événement", complex: "Choix composé" }
    : { parallel: "Parallel", choice: "Choice", inclusive: "One or more", "event-gateway": "Event-based", complex: "Complex choice" };
  return {
    ...labels,
    diagram: overrides?.diagram ?? (fr ? "Diagramme" : "Diagram"),
    importNotes: overrides?.importNotes ?? (fr ? "Données conservées hors du dessin ou représentées autrement" : "Data kept outside the drawing or shown differently"),
    importReasons: {
      preserved: fr ? "Données conservées hors du dessin" : "Data kept outside the drawing",
      extension: fr ? "Extension conservée dans le fichier" : "Extension kept in the file",
      projection: fr ? "Élément représenté autrement" : "Element shown differently",
      unresolved: fr ? "Référence introuvable" : "Reference could not be resolved",
      "missing-bounds": fr ? "Position ou dimensions manquantes" : "Missing position or dimensions",
      "short-route": fr ? "Tracé incomplet" : "Incomplete route",
      "duplicate-occurrence": fr ? "Élément placé plusieurs fois" : "Element placed more than once",
      ...overrides?.importReasons,
    },
    realSize: overrides?.realSize ?? (fr ? "Taille réelle" : "Actual size"),
    collapseAll: overrides?.collapseAll ?? (fr ? "Tout replier" : "Collapse all"),
    expandAll: overrides?.expandAll ?? (fr ? "Tout déplier" : "Expand all"),
    arrange: overrides?.arrange ?? (fr ? "Ranger" : "Arrange"),
    restorePositions: overrides?.restorePositions ?? (fr ? "Revenir au fichier" : "Restore file positions"),
    openCall: overrides?.openCall ?? ((title: string) => (fr ? "Ouvrir " : "Open ") + title),
    members(n: number) {
      const form = n === 1 ? "one" : "other";
      return (labels.memberCount?.[form] ?? (n === 1 ? "{n} element" : "{n} elements")).replace("{n}", String(n));
    },
    fieldCount: overrides?.fieldCount ?? ((n: number) => String(n) + (fr ? n === 1 ? " champ" : " champs" : n === 1 ? " field" : " fields")),
    links: (n: number) => (overrides?.linkCount ?? (fr ? "{n} liens" : "{n} links")).replace("{n}", String(n)),
    gateway: (type: string) => overrides?.gatewayNames?.[type] ?? gateways[type] ?? "",
    element: (type: string) => overrides?.archimateElementTypes?.[type] ?? (fr ? frenchTypes[type] : type.replaceAll("-", " ").replace(/^./, c => c.toUpperCase())),
    layers: layers.map((id, i) => ({ id, label: overrides?.layerNames?.[id] ?? (fr ? "couche " + frenchLayers[i] : id + " layer") })),
  };
}
