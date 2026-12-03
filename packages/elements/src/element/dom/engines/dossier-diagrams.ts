import { mount, unmount } from "svelte";
import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
import type { DiagramNode } from "@sentropic/focus";
import { canonicalJson } from "@sentropic/focus/editing";
import { prepareDossierDiagram } from "../../../focus-diagrams/diagram-layout.js";
import { DossierDiagramError, readDossierScene } from "../../../focus-diagrams/diagram-source.js";
import { diagramFallbackUrl, diagramTitle } from "../../../focus-diagrams/diagram-svg.js";

const LABELS = {
  controls: "Zoom et cadrage",
  zoomIn: "Zoom avant",
  zoomOut: "Zoom arrière",
  fit: "Ajuster",
  viewAll: "Tout voir",
  fullscreen: "Plein écran",
  zoomLevel: (percent: number) => `Zoom ${percent} %`,
  viewport: "Schéma",
  expand: (title: string) => `Déplier ${title}`,
  collapse: (title: string) => `Replier ${title}`,
  contains: "contient",
  legend: "Légende",
};

export interface DossierDiagramLive {
  readonly root: HTMLElement;
  connect(): void;
  destroy(): void;
}

/** Validate the authored scene and any companion before replacing the dossier DOM. */
export function createDossierDiagram(
  owner: Document, section: DiagramNode, derived?: { readonly scene: unknown; readonly views: Record<string, unknown> },
): DossierDiagramLive {
  const sceneInput = section.scene ?? derived?.scene;
  if (sceneInput === undefined) {
    throw new DossierDiagramError(section.id, "diagram-views-invalid", "A scene or a views companion is required");
  }
  const scene = readDossierScene(section.id, sceneInput);
  const title = diagramTitle(section);
  const { layout, expanded, folded } = prepareDossierDiagram(section.id, title, scene);
  if (derived !== undefined &&
      (canonicalJson(derived.scene) !== canonicalJson(scene) ||
        canonicalJson(derived.views) !== canonicalJson({ expanded: expanded.result.view, folded: folded.result.view }))) {
    throw new DossierDiagramError(section.id, "diagram-views-invalid", "The views companion does not match the scene");
  }

  const root = owner.createElement("div");
  root.className = "st-dossier__diagramDrawing";
  const target = owner.createElement("div");
  target.className = "st-dossier__diagramLive";
  target.setAttribute("data-st-diagram-live", section.id);

  const fallback = owner.createElement("img");
  fallback.className = "st-dossier__diagramFallback";
  fallback.setAttribute("data-st-diagram-print", section.id);
  fallback.src = diagramFallbackUrl(expanded.svg);
  fallback.alt = title;
  root.append(target, fallback);

  let instance: ReturnType<typeof DiagramSceneFigure> | undefined;
  const markControls = () => {
    for (const control of target.querySelectorAll("button, summary")) {
      control.setAttribute("data-review-passthrough", "");
    }
  };
  const controlsObserver = new MutationObserver(markControls);
  return {
    root,
    connect() {
      // Mount after attaching the dossier so the figure can measure its frame
      // and inherit theme tokens on its first layout.
      const { containers: _containers, legendTitle, ...props } = layout;
      instance = mount(DiagramSceneFigure, {
        target,
        props: { ...props, label: title, labels: { ...LABELS, legend: legendTitle ?? LABELS.legend } },
        intro: false,
      });
      markControls();
      // Folding can replace the buttons when the figure reconciles its nodes.
      controlsObserver.observe(target, { childList: true, subtree: true });
    },
    destroy() {
      controlsObserver.disconnect();
      const mounted = instance;
      instance = undefined;
      // Let the figure's queued camera measurements finish before clearing
      // its DOM bindings. The dossier removes the old root synchronously.
      if (mounted !== undefined) setTimeout(() => { void unmount(mounted); }, 0);
    },
  };
}
