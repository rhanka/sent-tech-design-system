import { ARCHIMATE2_PROFILE_ID, notationForProfile } from "@sentropic/diagram-core";
import { archimateSparxIconPath } from "../presentation/archimate-symbols.js";
import { languageOf, resolveSceneLabels } from "../presentation/diagramSceneLabels.js";

const paths = new Map<string, string>();
for (const [name, visual] of Object.entries(notationForProfile(ARCHIMATE2_PROFILE_ID).entityTypes)) {
  const path = typeof visual.icon === "string" ? archimateSparxIconPath(visual.icon) : undefined;
  if (path) paths.set(name, name === "representation" ? path + "M1.5 5.5h13" : path);
}

/** Canonical names, ordered by ID independently of card order and locale. */
export const archimateMarkerNames: readonly string[] = Object.freeze([...paths.keys()].sort());
export const archimateMarkerPath = (name: string) => paths.get(name);

export function archimateMarkerLabel(name: string, locale?: string): string {
  const label = resolveSceneLabels(languageOf(locale)).archimateElementTypes?.[name] ?? name.replaceAll("-", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}
