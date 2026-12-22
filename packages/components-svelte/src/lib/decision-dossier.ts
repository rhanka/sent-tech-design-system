// Svelte side of the decision dossier: the renderer types and the browser draft
// storage. Validation, state and the YAML answer live in the headless module
// `@sentropic/diagram-canvas/decision-dossier`.

import type { Component } from "svelte";
import type { DossierLabels, DossierStorage, DossierVisual } from "@sentropic/diagram-canvas/decision-dossier";

/** Components by name. Each one receives the sanitized JSON props of its visual. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DossierComponentMap = Readonly<Record<string, Component<any>>>;

/** Props of a visual renderer, for the built-in kinds and for the kinds a host adds. */
export interface DossierVisualProps<V extends DossierVisual = DossierVisual> {
  visual: V;
  labels: DossierLabels;
  charts: DossierComponentMap;
  components: DossierComponentMap;
}

/**
 * Keeps the draft in this browser. A blocked or full storage throws: the
 * dossier then tells the reader that the draft is not saved.
 */
export function browserDossierStorage(): DossierStorage {
  return {
    load: (key) => window.localStorage.getItem(key),
    save: (key, value) => window.localStorage.setItem(key, value),
  };
}
