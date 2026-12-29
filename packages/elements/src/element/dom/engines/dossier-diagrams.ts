import { mount, unmount } from "svelte";
import { DEFAULT_SCENE_TARGET_WIDTH, resolveSceneLocale } from "@sentropic/diagram-canvas/diagramSceneModel";
import DiagramSceneFigure from "@sentropic/design-system-svelte/DiagramSceneFigure.svelte";
import { canonicalJson } from "@sentropic/focus/editing";
import { getProfilePainter, type ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import type { DiagramNode } from "@sentropic/focus";
import { diagramFallbackUrl, diagramTitle } from "../../../focus-diagrams/diagram-svg.js";
import { prepareDossierDiagramFromViews, type DiagramCompanion } from "../../../focus-diagrams/dossier-views.js";

import { drawDossierDiagram, type prepareDossierDiagram } from "../../../focus-diagrams/diagram-layout.js";
import { DossierDiagramError } from "../../../focus-diagrams/diagram-source.js";
import type { EvalLineageProjection } from "../../../focus-diagrams/eval-lineage.js";
import { attachLineageNavigation } from "./eval-lineage-navigation.js";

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
  // Provenance navigation uses the occurrence IDs in the exported SVG.
  if (lineage !== undefined) {
    if (canonicalJson(diagram.layout.document) !== canonicalJson(lineage.scene)) {
      throw new DossierDiagramError(section.id, "diagram-views-invalid", "The provenance does not match the scene");
    }
    return createLineageDiagram(owner, section, diagram, lineage, language);
  }
  const { layout, expanded, title } = diagram;
  // Validate companion coordinates in their original language above. Only a
  // requested relationship key needs a localized print layout.
  const legendLocale = expanded.scene.linkLegend?.entries.some(entry => entry.key.startsWith("archimate:"))
    ? resolveSceneLocale(layout.document.profileRefs, undefined, language)
    : undefined;
  const print = legendLocale !== undefined && legendLocale !== (expanded.scene.legendLanguage ?? "en")
    ? drawDossierDiagram(section.id, title, { ...layout, locale: legendLocale }, [])
    : expanded;

  const root = owner.createElement("div");
  root.className = "st-dossier__diagramDrawing";
  const target = owner.createElement("div");
  target.className = "st-dossier__diagramLive";
  target.setAttribute("data-st-diagram-live", section.id);

  const fallback = owner.createElement("img");
  fallback.className = "st-dossier__diagramFallback";
  fallback.setAttribute("data-st-diagram-print", section.id);
  fallback.src = diagramFallbackUrl(print.svg);
  fallback.alt = title;
  root.append(target, fallback);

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
          ...(legendLocale === undefined ? {} : { locale: legendLocale }),
          ...(flows === undefined ? {} : { flows }),
          ...(portraitDefault === undefined ? {} : { portrait: portraitDefault }),
          onRouteLabels: true,
          label: title,
          labels: { ...LABELS, legend: legendTitle ?? LABELS.legend },
        },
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

let nextScene = 0;

function sceneSvg(owner: Document, source: string, prefix: string): SVGSVGElement {
  const template = owner.createElement("template");
  // Chromium checks inline style attributes while parsing SVG in a template.
  // Strip the pinned canvas renderer's inline CSS before handing it to the DOM.
  template.innerHTML = source.replace(/<style>[\s\S]*?<\/style>| style="[^"]*"/g, "");
  const svg = template.content.querySelector("svg")!;
  // The diagram renders at its natural size and is never enlarged: the SVG
  // carries explicit width/height attributes and a viewBox (renderSceneSvg
  // always emits them); restore them from the viewBox if ever missing so the
  // CSS `width: auto; max-width: 100%; height: auto` rule stays meaningful.
  const viewBox = svg.getAttribute("viewBox")?.trim().split(/\s+/).map(Number);
  if (viewBox !== undefined && viewBox.length === 4 && viewBox.every(Number.isFinite)) {
    if (!svg.hasAttribute("width")) svg.setAttribute("width", String(viewBox[2]));
    if (!svg.hasAttribute("height")) svg.setAttribute("height", String(viewBox[3]));
  }
  // The kit provides a single native fold control for the figure.
  for (const toggle of svg.querySelectorAll("[data-toggle]")) toggle.remove();
  for (const element of svg.querySelectorAll("[id]")) element.id = prefix + element.id;
  for (const element of svg.querySelectorAll("[marker-end], [mask]")) {
    for (const name of ["marker-end", "mask"]) {
      const value = element.getAttribute(name);
      if (value?.startsWith("url(#")) element.setAttribute(name, `url(#${prefix}${value.slice(5)}`);
    }
  }
  return svg;
}

/**
 * The `Tout voir` mode of the Focus static kit, with the same behaviour and
 * wording as the DiagramSceneFigure `Tout voir` mode: the diagram starts at
 * its natural size, the toggle shows the whole scene with no scroll, the
 * fullscreen control is offered while the whole-scene fit stands (when the
 * scene could read too small), pinch zoom keeps working, and leaving the mode
 * restores the natural size. Keyboard, `aria-pressed` and reduced motion
 * follow the same contract (Escape leaves fullscreen, then view-all).
 */
function attachViewAll(
  owner: Document, drawing: HTMLElement, viewport: HTMLElement, controls: HTMLElement, viewportId: string,
): void {
  const viewAllButton = owner.createElement("button");
  viewAllButton.type = "button";
  viewAllButton.textContent = "Tout voir";
  viewAllButton.setAttribute("aria-pressed", "false");
  viewAllButton.setAttribute("aria-controls", viewportId);
  viewAllButton.setAttribute("data-review-passthrough", "");
  const fullscreenButton = owner.createElement("button");
  fullscreenButton.type = "button";
  fullscreenButton.textContent = "Plein écran";
  fullscreenButton.setAttribute("aria-label", "Plein écran");
  fullscreenButton.setAttribute("aria-pressed", "false");
  fullscreenButton.setAttribute("data-review-passthrough", "");
  fullscreenButton.hidden = true;
  controls.append(viewAllButton, fullscreenButton);

  let fallbackFullscreen = false;
  const nativeFullscreen = (): boolean => owner.fullscreenElement === drawing;
  const fullscreen = (): boolean => fallbackFullscreen || nativeFullscreen();
  const syncButtons = (): void => {
    const viewAll = viewport.dataset["viewAll"] === "true";
    viewAllButton.setAttribute("aria-pressed", String(viewAll));
    fullscreenButton.setAttribute("aria-pressed", String(fullscreen()));
    fullscreenButton.hidden = !viewAll;
  };
  const exitFullscreen = (): void => {
    if (fallbackFullscreen) {
      fallbackFullscreen = false;
      drawing.removeAttribute("data-fullscreen");
    } else if (nativeFullscreen() && typeof owner.exitFullscreen === "function") {
      void owner.exitFullscreen();
    }
    syncButtons();
  };
  const enterFullscreen = (): void => {
    const request = (drawing as HTMLElement & { requestFullscreen?: unknown }).requestFullscreen;
    const enabled = typeof request === "function" && owner.fullscreenEnabled !== false;
    if (enabled) {
      const promise = (request as () => Promise<unknown>).call(drawing);
      if (promise === undefined || typeof (promise as Promise<unknown>).catch !== "function") return;
      (promise as Promise<unknown>).then(() => syncButtons()).catch(() => {
        fallbackFullscreen = true;
        drawing.dataset["fullscreen"] = "true";
        syncButtons();
      });
      return;
    }
    // No Fullscreen API (file:// artifact, headless): fixed overlay fallback.
    fallbackFullscreen = true;
    drawing.dataset["fullscreen"] = "true";
    syncButtons();
  };

  const setViewAll = (enabled: boolean): void => {
    const next = Boolean(enabled);
    const current = viewport.dataset["viewAll"] === "true";
    if (next === current) return;
    if (!next && fullscreen()) exitFullscreen();
    if (next) viewport.dataset["viewAll"] = "true";
    else viewport.removeAttribute("data-view-all");
    syncButtons();
  };

  viewAllButton.addEventListener("click", () => setViewAll(viewport.dataset["viewAll"] !== "true"));
  fullscreenButton.addEventListener("click", () => {
    if (fullscreen()) exitFullscreen();
    else enterFullscreen();
  });
  drawing.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (fallbackFullscreen) {
      exitFullscreen();
      event.preventDefault();
      return;
    }
    if (viewport.dataset["viewAll"] === "true" && !nativeFullscreen()) {
      setViewAll(false);
      event.preventDefault();
    }
  });
  // Native Escape leaves fullscreen by itself; keep the buttons in sync.
  owner.addEventListener?.("fullscreenchange", () => {
    if (fallbackFullscreen && !nativeFullscreen()) {
      fallbackFullscreen = false;
      drawing.removeAttribute("data-fullscreen");
    }
    syncButtons();
  });
}

function createLineageDiagram(
  owner: Document, section: DiagramNode, { layout, expanded }: ReturnType<typeof prepareDossierDiagram>,
  lineage: EvalLineageProjection, language: string,
): DossierDiagramLive {
  const scene = layout.document;
  const drawing = owner.createElement("div");
  drawing.className = "st-dossier__diagramDrawing";
  const viewport = owner.createElement("div");
  viewport.className = "st-dossier__diagramViewport";
  drawing.dataset.stDataflow = "";
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "group");
  viewport.setAttribute("aria-label", section.alt);
  const prefix = `st-dossier-scene-${++nextScene}-`;
  viewport.id = `${prefix}viewport`;
  viewport.append(sceneSvg(owner, expanded.svg, prefix));
  const controls = owner.createElement("div");
  controls.className = "st-dossier__diagramControls";
  drawing.append(controls, viewport);
  attachViewAll(owner, drawing, viewport, controls, viewport.id);
  attachLineageNavigation(drawing, viewport, expanded.result.view, lineage, language);
  const tableTemplate = owner.createElement("template");
  tableTemplate.innerHTML = getProfilePainter("process").renderDataFlowTable(scene);
  const table = tableTemplate.content.firstElementChild;
  if (table !== null) {
    if (lineage.edgeRows.some(({ documentation }) => documentation)) table.setAttribute("open", "");
    table.querySelector("summary")?.setAttribute("data-review-passthrough", "");
    drawing.append(table);
  }
  return { root: drawing, connect() {}, destroy() {} };
}
