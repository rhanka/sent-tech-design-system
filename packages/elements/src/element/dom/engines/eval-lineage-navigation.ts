import type { SceneView } from "@sentropic/diagram-canvas/focus-bridge";
import type { EvalLineageProjection } from "../../../focus-diagrams/eval-lineage.js";

const isFrench = (language: string) => language.toLowerCase().split("-")[0] === "fr";

export const lineageInstructions = (language: string): string => isFrench(language)
  ? "Parcourez la provenance avec les flèches. Entrée ou Espace épingle un nœud. Échap efface la sélection."
  : "Explore lineage with the arrow keys. Enter or Space pins a node. Escape clears it.";

/**
 * Add the provenance reading to a mounted DiagramSceneFigure. The figure keeps
 * the drawing, the camera and the folds. Returns the function that marks the
 * nodes again after the figure has replaced some of them.
 */
export function attachLineageNavigation(
  drawing: HTMLElement, target: HTMLElement, view: SceneView, lineage: EvalLineageProjection, language: string,
): () => void {
  const owner = drawing.ownerDocument;
  const figure = target.querySelector<HTMLElement>(".st-diagramSceneFigure")!;
  const viewport = figure.querySelector<HTMLElement>(".st-diagramSceneFigure-viewport")!;
  const instructions = lineageInstructions(language);
  const pinnedLabel = isFrench(language) ? "Épinglé" : "Pinned";
  const readout = owner.createElement("p");
  readout.className = "st-dossier__lineageReadout";
  readout.setAttribute("role", "status");
  readout.setAttribute("aria-atomic", "true");
  readout.textContent = instructions;
  drawing.append(readout);

  const nodeIndex = new Map(lineage.nodeRows.map((row, index) => [row.entityId, index]));
  const nodeOccurrences = new Map<number, string>();
  for (const { id, entity } of Object.values(view.entityOccurrences)) {
    const index = nodeIndex.get(entity);
    if (index !== undefined) nodeOccurrences.set(index, id);
  }
  const edgeOccurrences = new Map<string, string>(Object.values(view.relationOccurrences).map(({ id, relation }) => [relation, id]));
  let marks = new Map<number, Element>();
  let edges = new Map<string, Element>();
  let active = -1;
  let pinned = false;
  let highlighted: Element[] = [];

  function incidentTo(index: number) {
    const id = lineage.nodeRows[index]?.id;
    return lineage.edgeRows.filter(({ from, to, documentation, sceneRelationId }) =>
      (from === id || to === id) && (documentation === undefined || sceneRelationId !== null));
  }

  function highlight(): void {
    for (const mark of highlighted) mark.removeAttribute("data-lineage-active");
    highlighted = [marks.get(active), ...incidentTo(active).map(({ sceneRelationId }) =>
      sceneRelationId === null ? undefined : edges.get(edgeOccurrences.get(sceneRelationId)!))]
      .filter((mark) => mark !== undefined);
    for (const mark of highlighted) mark.setAttribute("data-lineage-active", "");
  }

  function mark(): void {
    const byId = (name: string) => new Map(Array.from(viewport.querySelectorAll(`[${name}]`), (element) =>
      [element.getAttribute(name)!, element]));
    const nodes = byId("data-scene-occurrence");
    edges = byId("data-scene-edge");
    marks = new Map();
    for (const [index, occurrence] of nodeOccurrences) {
      const element = nodes.get(occurrence);
      if (element === undefined) continue;
      element.setAttribute("data-lineage-node", String(index));
      marks.set(index, element);
    }
    highlight();
  }

  function show(index: number): void {
    active = index;
    highlight();
    const row = lineage.nodeRows[index];
    if (row === undefined) {
      readout.textContent = instructions;
      return;
    }
    const incident = incidentTo(index);
    const relationships = incident.map(({ fromLabel, label, toLabel }) => `${fromLabel} ${label} ${toLabel}`);
    readout.textContent = [
      `${row.label} (${row.id})`,
      row.promptSha256 === undefined ? undefined : `SHA-256 ${row.promptSha256.slice(0, 12)}…`,
      row.missingReason,
      ...relationships,
      pinned ? pinnedLabel : undefined,
    ].filter(Boolean).join(" · ");
  }

  function pointerNode(event: Event): number | undefined {
    const target = event.target as Element | null;
    const key = target?.closest("[data-lineage-node]")?.getAttribute("data-lineage-node");
    return key == null ? undefined : Number(key);
  }
  viewport.addEventListener("focus", () => { if (active < 0) show(0); });
  // Not pointerover: a layout shift under a still pointer fires it, and would
  // replace the node chosen by keyboard.
  viewport.addEventListener("pointermove", (event) => {
    const index = pointerNode(event);
    if (!pinned && index !== undefined && index !== active) show(index);
  });
  viewport.addEventListener("click", (event) => {
    const index = pointerNode(event);
    if (index === undefined) return;
    pinned = true;
    show(index);
    viewport.focus({ preventScroll: true });
  });
  viewport.addEventListener("keydown", (event) => {
    // Buttons inside the figure keep their own keys.
    if (event.target !== viewport || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = lineage.nodeRows.length - 1;
    let next = active;
    switch (event.key) {
      case "ArrowLeft": case "ArrowUp": next = Math.max(0, active - 1); break;
      case "ArrowRight": case "ArrowDown": next = Math.min(last, active + 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      case "Enter": case " ": next = Math.max(0, active); break;
      case "Escape":
        // The figure leaves fullscreen, then its whole-scene view, first.
        if (active < 0 || figure.dataset["fullscreen"] !== undefined || figure.dataset["viewAll"] === "true") return;
        next = -1;
        break;
      default: return;
    }
    event.preventDefault();
    if (event.key === "Enter" || event.key === " ") pinned = true;
    else if (next !== active) pinned = false;
    show(next);
    if (next >= 0) marks.get(next)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });
  mark();
  return mark;
}
