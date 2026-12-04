import { FOCUS_NARROW_TARGET_WIDTH, prepareDossierDiagram } from "./diagram-layout.js";
import { DossierDiagramError, isRecord, readDossierScene } from "./diagram-source.js";

/** Focus diagram section input accepted by {@link renderDossierDiagramSvg}. */
export interface DossierDiagramSvgSection {
  readonly id: string;
  readonly alt?: string;
  readonly title?: string;
  readonly scene: unknown;
}

/** Standalone SVG strings for expanded and folded container states. */
export interface DossierDiagramSvgVariant {
  readonly expandedSvg: string;
  readonly foldedSvg: string;
}

/** Result of {@link renderDossierDiagramSvg}, including narrow (< 900 px) and wide variants. */
export interface DossierDiagramSvgResult extends DossierDiagramSvgVariant {
  readonly narrow: DossierDiagramSvgVariant;
  readonly wide: DossierDiagramSvgVariant;
  readonly title: string;
}

/**
 * Render standalone expanded and folded SVGs for a Focus diagram section
 * for print, noscript and export, using the same scene input as the live Focus
 * reader. This function is DOM-free.
 */
export function renderDossierDiagramSvg(section: DossierDiagramSvgSection): DossierDiagramSvgResult {
  if (!isRecord(section) || typeof section.id !== "string" || section.id.length === 0) {
    const rawId = isRecord(section) && typeof section.id === "string" ? section.id : "";
    throw new DossierDiagramError(rawId, "diagram-source-unsupported", "Expected a diagram section with a non-empty string id");
  }
  if (section.alt !== undefined && typeof section.alt !== "string") {
    throw new DossierDiagramError(section.id, "diagram-source-unsupported", "Expected a string alt");
  }
  if (section.title !== undefined && typeof section.title !== "string") {
    throw new DossierDiagramError(section.id, "diagram-source-unsupported", "Expected a string title");
  }
  const title = diagramTitle(section);
  const scene = readDossierScene(section.id, section.scene);

  const wide = prepareDossierDiagram(section.id, title, scene);
  const narrow = prepareDossierDiagram(section.id, title, scene, { targetWidth: FOCUS_NARROW_TARGET_WIDTH });

  return {
    expandedSvg: wide.expanded.svg,
    foldedSvg: wide.folded.svg,
    narrow: {
      expandedSvg: narrow.expanded.svg,
      foldedSvg: narrow.folded.svg,
    },
    wide: {
      expandedSvg: wide.expanded.svg,
      foldedSvg: wide.folded.svg,
    },
    title,
  };
}

export function diagramTitle(section: { readonly alt?: string; readonly title?: string }): string {
  return section.alt || section.title || "";
}

/** Keep the standalone SVG's styles and IDs isolated from the live figure. */
export function diagramFallbackUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
