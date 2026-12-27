import type { DiagramSceneFigureLabels } from "./diagramSceneTypes.js";
import type { LegendLocale } from "./linkLegend.js";

const english = {
  edit: "Edit",
  done: "Done",
  editorError: (message: string) => `Editing unavailable: ${message}`,
  editorEntryUnavailable: "the editor entry resolved without an attach function",
  editorSlotUnavailable: "the editor slot is unavailable",
};
const french: typeof english = {
  edit: "Modifier",
  done: "Terminer",
  editorError: (message: string) => `Édition indisponible : ${message}`,
  editorEntryUnavailable: "le point d’entrée de l’éditeur ne fournit aucune fonction de montage",
  editorSlotUnavailable: "la zone de montage de l’éditeur est indisponible",
};

export function resolveSceneEditorLabels(locale?: LegendLocale, overrides?: Partial<DiagramSceneFigureLabels>) {
  const defaults = locale === "fr" ? french : english;
  return {
    edit: overrides?.edit ?? defaults.edit,
    done: overrides?.done ?? defaults.done,
    editorError: overrides?.editorError ?? defaults.editorError,
    editorEntryUnavailable: overrides?.editorEntryUnavailable ?? defaults.editorEntryUnavailable,
    editorSlotUnavailable: overrides?.editorSlotUnavailable ?? defaults.editorSlotUnavailable,
  };
}
