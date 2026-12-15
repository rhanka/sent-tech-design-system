import type { ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import { isRecord } from "./diagram-source.js";

/** Ordered list of lazy diagram profile painter chunk keys shipped with the Focus kit. */
export const PROFILE_PAINTER_KEYS: readonly ProfilePainterKey[] = [
  "archimate",
  "erd",
  "process",
  "sequence",
  "state",
];

/** Map a semantic diagram profile ref to the lazy painter chunk key it requires, if any. */
export function profileToPainterKey(profileId: string): ProfilePainterKey | undefined {
  switch (profileId) {
    case "archimate@2":
      return "archimate";
    case "erd@1":
      return "erd";
    case "process@1":
    case "dataflow@1":
      return "process";
    case "sequence@1":
      return "sequence";
    case "state@1":
      return "state";
    default:
      return undefined;
  }
}

function collectFromScene(scene: unknown, found: Set<ProfilePainterKey>): void {
  if (!isRecord(scene)) return;
  if (Array.isArray(scene.profileRefs)) {
    for (const ref of scene.profileRefs) {
      if (typeof ref === "string") {
        const key = profileToPainterKey(ref);
        if (key !== undefined) found.add(key);
      }
    }
  }
  for (const field of ["entities", "relations"] as const) {
    const records = scene[field];
    if (!isRecord(records)) continue;
    for (const entry of Object.values(records)) {
      if (isRecord(entry) && typeof entry.profile === "string") {
        const key = profileToPainterKey(entry.profile);
        if (key !== undefined) found.add(key);
      }
    }
  }
}

/** Collect lazy painter chunk keys required by a single diagram section and its optional companion scene. */
export function collectSectionProfilePainters(section: unknown, companion?: unknown): readonly ProfilePainterKey[] {
  const found = new Set<ProfilePainterKey>();
  if (isRecord(section) && section.scene !== undefined) collectFromScene(section.scene, found);
  if (isRecord(companion) && companion.scene !== undefined) collectFromScene(companion.scene, found);
  return PROFILE_PAINTER_KEYS.filter((key) => found.has(key));
}

/** Collect every lazy painter chunk key required by a Focus dossier document and its optional views companion. */
export function collectDossierProfilePainters(document: unknown, views?: unknown): readonly ProfilePainterKey[] {
  const found = new Set<ProfilePainterKey>();
  if (isRecord(document) && Array.isArray(document.sections)) {
    for (const section of document.sections) {
      if (isRecord(section) && section.kind === "diagram" && section.scene !== undefined) {
        collectFromScene(section.scene, found);
      }
    }
  }
  if (isRecord(views) && isRecord(views.diagrams)) {
    for (const diagram of Object.values(views.diagrams)) {
      if (isRecord(diagram) && diagram.scene !== undefined) {
        collectFromScene(diagram.scene, found);
      }
    }
  }
  return PROFILE_PAINTER_KEYS.filter((key) => found.has(key));
}
