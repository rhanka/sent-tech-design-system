import { mount, unmount } from "svelte";
import { DEFAULT_SCENE_TARGET_WIDTH } from "@sentropic/diagram-canvas/diagramSceneModel";
import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
import { canonicalJson } from "@sentropic/focus/editing";
import type { ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import type { DiagramNode } from "@sentropic/focus";
import { diagramFallbackUrl, diagramTitle } from "../../../focus-diagrams/diagram-svg.js";
import { prepareDossierDiagramFromViews, type DiagramCompanion } from "../../../focus-diagrams/dossier-views.js";

import { DossierDiagramError } from "../../../focus-diagrams/diagram-source.js";
import type { EvalLineageProjection } from "../../../focus-diagrams/eval-lineage.js";
import { attachLineageNavigation, lineageInstructions } from "./eval-lineage-navigation.js";

const LABELS = {
  controls: "Zoom et cadrage",
  zoomIn: "Zoom avant",
  zoomOut: "Zoom arrière",
  fit: "Ajuster",
  viewAll: "Tout voir",
  portrait: "Portrait 9:16",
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

/** Visible per-diagram error fallback when a required lazy profile painter chunk failed to load. */
export function createDegradedDossierDiagram(
  owner: Document,
  section: DiagramNode,
  missingPainters: readonly ProfilePainterKey[],
  detail?: string,
): DossierDiagramLive {
  const root = owner.createElement("div");
  root.className = "st-dossier__diagramDrawing st-dossier__diagramError";
  root.setAttribute("role", "alert");
  root.setAttribute("data-st-diagram-error", section.id);
  root.setAttribute("data-st-failed-painters", missingPainters.join(","));
  const heading = owner.createElement("p");
  heading.className = "st-dossier__diagramErrorTitle";
  const label = diagramTitle(section);
  heading.textContent = label ? `Diagram unavailable: ${label}` : "Diagram unavailable";
  const body = owner.createElement("p");
  body.className = "st-dossier__diagramErrorMessage";
  const list = missingPainters.join(", ");
  body.textContent = detail ? `Could not load painter (${list}): ${detail}` : `Could not load painter (${list}).`;
  root.append(heading, body);
  return { root, connect() {}, destroy() {} };
}

/** Validate the authored scene and any companion before replacing the dossier DOM. */
export function createDossierDiagram(
  owner: Document, section: DiagramNode, derived?: DiagramCompanion,
  lineage?: EvalLineageProjection, language = owner.documentElement.lang,
): DossierDiagramLive {
  const diagram = prepareDossierDiagramFromViews(section, derived);
  if (lineage !== undefined && canonicalJson(diagram.layout.document) !== canonicalJson(lineage.scene)) {
    throw new DossierDiagramError(section.id, "diagram-views-invalid", "The provenance does not match the scene");
  }
  const { layout, expanded, title } = diagram;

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
  // Provenance is an extra reading of the same live figure, never another drawing.
  const provenance = lineage !== undefined && lineage.nodeRows.length > 0 ? lineage : undefined;
  if (lineage !== undefined) root.dataset.stLineage = "";
  let markLineage: (() => void) | undefined;

  let instance: ReturnType<typeof DiagramSceneFigure> | undefined;
  // Scene ids identify placements. An authored concept joins occurrences,
  // including nodes recreated by a fold or a change of reading width.
  let selectedConcept: string | undefined;
  const markControls = () => {
    for (const node of target.querySelectorAll<HTMLElement>("[data-scene-occurrence]")) {
      const entry = layout.presentation.entities[node.dataset.sceneOccurrence!];
      const concept = entry?.concept;
      if (!concept) continue;
      node.dataset.archimateConcept = concept;
      node.tabIndex = 0;
      node.setAttribute("role", "button");
      node.setAttribute("aria-label", entry.text.title ?? concept);
      node.setAttribute("aria-pressed", String(selectedConcept === concept));
      const activate = () => {
        selectedConcept = selectedConcept === concept ? undefined : concept;
        markControls();
      };
      node.onclick = activate;
      node.onkeydown = event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      };
    }
    for (const control of target.querySelectorAll("button, summary")) {
      control.setAttribute("data-review-passthrough", "");
    }
    markLineage?.();
  };
  const controlsObserver = new MutationObserver(markControls);
  return {
    root,
    connect() {
      // Mount after attaching the dossier so the figure can measure its frame
      // and inherit theme tokens on its first layout.
      const { containers: _containers, legendTitle, flows, ...props } = layout;
      // DS-1: default the Portrait 9:16 mode on for a narrow viewport (<= 480 px).
      // The figure's toolbar toggle lets the user switch it either way.
      // Flow, sequence and ERD scenes size their own layout (process column
      // pin, time-space matrix, phone panel plan). ArchiMate scenes participate
      // in Portrait 9:16 just like generic card scenes.
      const profileRefs = layout.document.profileRefs;
      const selfSized = profileRefs.length === 1 && (profileRefs[0] === "process@1" || profileRefs[0] === "dataflow@1"
        || profileRefs[0] === "state@1" || profileRefs[0] === "sequence@1" || profileRefs[0] === "erd@1");
      const viewWidth = owner.defaultView?.innerWidth;
      const portraitDefault = !selfSized && viewWidth !== undefined && viewWidth <= 480 ? true : undefined;
      instance = mount(DiagramSceneFigure, {
        target,
        props: {
          // Keep the live layout at the same nominal width as the SVG fallback.
          targetWidth: DEFAULT_SCENE_TARGET_WIDTH,
          ...props,
          ...(flows === undefined ? {} : { flows }),
          ...(portraitDefault === undefined ? {} : { portrait: portraitDefault }),
          // Provenance names the same relationships live as in print. On-route
          // placement and the 18px theme size drop most labels of its short
          // segments, so they sit beside the route at the 12px flow size.
          ...(provenance === undefined ? { onRouteLabels: true } : { metrics: { edgeLabelSize: 12 } }),
          label: title,
          labels: {
            ...LABELS,
            legend: legendTitle ?? LABELS.legend,
            ...(provenance === undefined ? {} : { viewport: `${provenance.label}. ${lineageInstructions(language)}` }),
          },
        },
        intro: false,
      });
      if (provenance !== undefined) {
        markLineage = attachLineageNavigation(root, target, expanded.result.view, provenance, language);
        if (provenance.edgeRows.some(({ documentation }) => documentation)) {
          target.querySelector(".st-diagramDataFlowTable")?.setAttribute("open", "");
        }
      }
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
