/**
 * The event log the diagram pages show under their figure.
 *
 * It keeps the last entries only: the panel is a witness of what the visitor
 * just did, not a trace recorder. The page owns the state; this module owns
 * the wording, so both pages say the same thing about the same event.
 */
import type { SceneEventEntry } from "./SceneEventLog.svelte";

/** How many entries the panel keeps. */
export const SCENE_EVENT_LOG_LIMIT = 8;

export interface SceneEventLogState {
  readonly entries: readonly SceneEventEntry[];
  readonly next: number;
}

export const emptySceneEventLog: SceneEventLogState = { entries: [], next: 1 };

function push(state: SceneEventLogState, kind: SceneEventEntry["kind"], text: string): SceneEventLogState {
  const entry: SceneEventEntry = { id: state.next, kind, text };
  return { entries: [...state.entries, entry].slice(-SCENE_EVENT_LOG_LIMIT), next: state.next + 1 };
}

/** `onFoldChange(collapsed, { occurrence, collapsed: false })`. */
export function logFold(
  state: SceneEventLogState,
  occurrence: string,
  collapsed: boolean,
  total: number
): SceneEventLogState {
  const short = occurrence.replace(/^occurrence:/, "");
  return push(
    state,
    "fold",
    `${short} → ${collapsed ? "replié" : "déplié"} · ${total} zone(s) repliée(s)`
  );
}

/** `onSelect({ entityId })`. */
export function logSelect(state: SceneEventLogState, entityId: string): SceneEventLogState {
  return push(state, "select", entityId);
}

/** `onLayout(result)` — the count of what the pass laid out. */
export function logLayout(state: SceneEventLogState, status: string, nodes: number, edges: number): SceneEventLogState {
  return push(state, "layout", `${status} · ${nodes} boîte(s), ${edges} lien(s)`);
}

/** A non-figure interaction (camera, legend, phone mode), kept for symmetry. */
export function logNote(state: SceneEventLogState, text: string): SceneEventLogState {
  return push(state, "layout", text);
}
