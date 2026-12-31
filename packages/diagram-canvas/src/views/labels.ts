import { languageOf, resolveSceneLabels } from "../presentation/diagramSceneLabels.js";
import { resolveSceneEditorLabels } from "../presentation/diagramSceneEditorLabels.js";
import type { BpmnDiagnostic } from "./io/bpmn-coverage.js";
import type { BpmnLockReason } from "./model.js";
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

export function bpmnReadOnly(locale?: string) {
  return languageOf(locale) === "fr"
    ? "Les diagrammes BPMN sont en lecture seule. Vous ne pouvez pas les modifier."
    : "BPMN diagrams are read-only. You cannot edit them.";
}
const layers = ["motivation", "strategy", "business", "application", "technology", "physical", "implementation"] as const;
const frenchLayers = ["motivation", "stratégie", "métier", "application", "technologie", "physique", "implémentation"];

export function viewLabels(locale?: string, overrides?: ViewLabels) {
  const lang = languageOf(locale), fr = lang === "fr";
  const labels = resolveSceneLabels(lang, overrides);
  let clock: Intl.DateTimeFormat | undefined;
  const gateways: Record<string, string> = fr
    ? { parallel: "En parallèle", choice: "Choix", inclusive: "Un ou plusieurs", "event-gateway": "Selon l’événement", complex: "Choix composé" }
    : { parallel: "Parallel", choice: "Choice", inclusive: "One or more", "event-gateway": "Event-based", complex: "Complex choice" };
  return {
    ...labels,
    legend: labels.legend ?? (fr ? "Légende" : "Legend"),
    ...resolveSceneEditorLabels(lang, overrides),
    diagram: overrides?.diagram ?? (fr ? "Diagramme" : "Diagram"),
    importNotes: overrides?.importNotes ?? (fr ? "Données conservées hors du dessin ou représentées autrement" : "Data kept outside the drawing or shown differently"),
    lockedBpmn(reason: BpmnLockReason) {
      const message = fr ? {
        unsupported: "Type BPMN non pris en charge",
        unresolved: "Référence BPMN introuvable ou incompatible",
        "drawing-only": "Élément graphique sans objet BPMN associé",
        incomplete: "Géométrie BPMN incomplète",
      } : {
        unsupported: "Unsupported BPMN type",
        unresolved: "Missing or incompatible BPMN reference",
        "drawing-only": "Drawing element without an associated BPMN object",
        incomplete: "Incomplete BPMN geometry",
      };
      return (fr ? "Verrouillé · " : "Locked · ") + message[reason];
    },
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
    realSize: overrides?.realSize ?? "100 %",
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
    time(milliseconds: number) {
      if (!clock) {
        const format = { hour: "numeric", minute: "2-digit", timeZone: "UTC" } as const;
        try {
          clock = new Intl.DateTimeFormat(locale ?? lang ?? "en", format);
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
          clock = new Intl.DateTimeFormat(lang ?? "en", format);
        }
      }
      return clock.format(milliseconds).replace(/\s/g, " ").toUpperCase();
    },
    links: (n: number) => (overrides?.linkCount ?? (fr ? "{n} liens" : "{n} links")).replace("{n}", String(n)),
    gateway: (type: string) => overrides?.gatewayNames?.[type] ?? gateways[type] ?? "",
    element: (type: string) => labels.archimateElementTypes?.[type] ?? (fr ? undefined : type.replaceAll("-", " ").replace(/^./, c => c.toUpperCase())),
    layers: layers.map((id, i) => ({ id, label: overrides?.layerNames?.[id] ?? (fr ? "couche " + frenchLayers[i] : id + " layer") })),
  };
}
