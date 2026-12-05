/**
 * The interaction state every diagram family page owns.
 *
 * A family page mounts the figure with controlled fold state, a controlled
 * legend, a phone frame and the shared event log: the same runes and the same
 * four handlers, six times over. This module is that wiring, once. A page
 * creates one controller and reads its fields; the page keeps the prose, the
 * captions and the scene it mounts.
 *
 * It is a `.svelte.ts` module because the state is made of runes: the figure
 * re-renders when the controller's fields change, exactly as it did when each
 * page declared them.
 */
import type { DiagramSceneCamera } from "@sentropic/design-system-svelte";
import type { LayoutResult } from "@sentropic/diagram-canvas";
import type { OccurrenceRef } from "@sentropic/diagram-core";
import { emptySceneEventLog, logFold, logLayout, logNote, logSelect } from "./eventLog";

/** What a page passes in: the state it starts from. */
export interface SceneControlsOptions {
  /** The fold set at mount; the figure's own fold state when omitted. */
  readonly collapsed?: readonly OccurrenceRef[];
  /** The legend anchor at mount (`"none"` shows the scene alone). */
  readonly legend?: "right" | "none";
}

/**
 * The controllers a family page needs. The object is a plain record of runes:
 * mutating a field updates the figure and the panels below it.
 */
export function sceneControls(options: SceneControlsOptions = {}) {
  let collapsed = $state<readonly OccurrenceRef[]>(options.collapsed ?? []);
  let legend = $state<"right" | "none">(options.legend ?? "none");
  let log = $state(emptySceneEventLog);
  let selected = $state<string | null>(null);
  let camera = $state<DiagramSceneCamera | null>(null);
  let phone = $state(false);

  return {
    get collapsed() {
      return collapsed;
    },
    set collapsed(next: readonly OccurrenceRef[]) {
      collapsed = next;
    },
    get legend() {
      return legend;
    },
    get log() {
      return log;
    },
    get selected() {
      return selected;
    },
    get camera() {
      return camera;
    },
    get phone() {
      return phone;
    },

    /** `onFoldChange`: the figure reports the whole set and the change. */
    onFoldChange(next: readonly OccurrenceRef[], change: { occurrence: OccurrenceRef; collapsed: boolean }) {
      collapsed = next;
      log = logFold(log, change.occurrence, change.collapsed, next.length);
    },

    /** `onSelect`: the entity the visitor activated. */
    onSelect(event: { entityId: string }) {
      selected = event.entityId;
      log = logSelect(log, event.entityId);
    },

    /** `onLayout`: the counts of the pass the figure just laid out. */
    onLayout(result: LayoutResult) {
      const nodes = result.status === "laid-out" ? Object.keys(result.view.entityOccurrences).length : 0;
      const edges = result.status === "laid-out" ? Object.keys(result.view.relationOccurrences).length : 0;
      log = logLayout(log, result.status, nodes, edges);
    },

    /** `onCameraChange`: kept for the readout, not for the log. */
    onCameraChange(next: DiagramSceneCamera | null) {
      camera = next;
    },

    /** The legend prop is a two-state anchor; flipping it is a page action. */
    toggleLegend() {
      legend = legend === "right" ? "none" : "right";
      log = logNote(log, `légende des liens : ${legend === "none" ? "masquée" : "ancrée à droite"}`);
    },

    /** The narrow frame the figure switches to below 480 px. */
    togglePhone() {
      phone = !phone;
      log = logNote(log, `mode étroit ${phone ? "activé" : "désactivé"} (cadre ≤ 480 px)`);
    }
  };
}

/** What `sceneControls` returns, for a page that types its own helpers. */
export type SceneControls = ReturnType<typeof sceneControls>;
