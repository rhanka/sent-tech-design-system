import type { SceneView } from "@sentropic/diagram-canvas/focus-bridge";
import type { EvalLineageProjection } from "../../../focus-diagrams/eval-lineage.js";

export function attachLineageNavigation(
  drawing: HTMLElement, viewport: HTMLElement, view: SceneView, lineage: EvalLineageProjection, language: string,
): void {
  if (lineage.nodeRows.length === 0) return;
  const owner = viewport.ownerDocument;
  const svg = viewport.querySelector("svg")!;
  const french = language.toLowerCase().split("-")[0] === "fr";
  const instructions = french
    ? "Parcourez la provenance avec les flèches. Entrée ou Espace épingle un nœud. Échap efface la sélection."
    : "Explore lineage with the arrow keys. Enter or Space pins a node. Escape clears it.";
  const pinnedLabel = french ? "Épinglé" : "Pinned";
  const readout = owner.createElement("p");
  readout.className = "st-dossier__lineageReadout";
  readout.setAttribute("role", "status");
  readout.setAttribute("aria-atomic", "true");
  readout.textContent = instructions;
  drawing.append(readout);
  svg.setAttribute("aria-hidden", "true");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "group");
  viewport.setAttribute("aria-label", `${lineage.label}. ${instructions}`);

  const nodeIndex = new Map(lineage.nodeRows.map((row, index) => [row.entityId, index]));
  const nodeElements = new Map(Array.from(svg.querySelectorAll("[data-scene-occurrence]"), (mark) =>
    [mark.getAttribute("data-scene-occurrence")!, mark]));
  const marks = new Map<number, Element>();
  for (const occurrence of Object.values(view.entityOccurrences)) {
    const index = nodeIndex.get(occurrence.entity);
    const mark = nodeElements.get(occurrence.id);
    if (index !== undefined && mark !== undefined) {
      mark.setAttribute("data-lineage-node", String(index));
      marks.set(index, mark);
    }
  }
  const edgeElements = new Map(Array.from(svg.querySelectorAll("[data-scene-edge]"), (mark) =>
    [mark.getAttribute("data-scene-edge")!, mark]));
  const byRelation = new Map(Object.values(view.relationOccurrences).map(({ id, relation }) => [relation, edgeElements.get(id)]));
  let active = -1;
  let pinned = false;
  let highlighted: Element[] = [];

  function show(index: number): void {
    active = index;
    for (const mark of highlighted) mark.removeAttribute("data-lineage-active");
    highlighted = [];
    const row = lineage.nodeRows[index];
    if (row === undefined) {
      readout.textContent = instructions;
      return;
    }
    const incident = lineage.edgeRows.filter(({ from, to, documentation, sceneRelationId }) =>
      (from === row.id || to === row.id) && (documentation === undefined || sceneRelationId !== null));
    const node = marks.get(index);
    if (node !== undefined) highlighted.push(node);
    for (const { sceneRelationId } of incident) {
      const path = sceneRelationId === null ? undefined : byRelation.get(sceneRelationId);
      if (path !== undefined) highlighted.push(path);
    }
    for (const mark of highlighted) mark.setAttribute("data-lineage-active", "");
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
  viewport.addEventListener("pointerover", (event) => {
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
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = lineage.nodeRows.length - 1;
    let next = active;
    switch (event.key) {
      case "ArrowLeft": case "ArrowUp": next = Math.max(0, active - 1); break;
      case "ArrowRight": case "ArrowDown": next = Math.min(last, active + 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      case "Enter": case " ": next = Math.max(0, active); break;
      case "Escape":
        if (active < 0 || drawing.hasAttribute("data-fullscreen") || owner.fullscreenElement === drawing ||
            viewport.dataset["viewAll"] === "true") return;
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
}
