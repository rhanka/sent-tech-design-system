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

/** The parts of `StepChange` the log needs. */
export interface StepChangeSummary {
  /** The step number, as the badge shows it (`"2"`, or `"3"` next to a branch). */
  readonly step: string;
  readonly branch?: string;
  /** 0-based position in the scenario. */
  readonly ordinal: number;
  /** The scenario entity the figure reported. */
  readonly scenario: string;
  /** What the page calls that scenario. */
  readonly scenarioLabel: string;
  readonly label?: string;
}

/**
 * `onStepChange(change)` — the numbered flow step the visitor just reached, or
 * `null` when they left the flow. The line names the step by its number, its
 * scenario and its own label, so the log reads like the scene does.
 */
export function logStep(state: SceneEventLogState, change: StepChangeSummary | null): SceneEventLogState {
  if (change === null) return push(state, "step", "aucune étape active");
  const badge = `${change.step}${change.branch ?? ""}`;
  const text = `étape ${change.ordinal + 1} (${badge}) · ${change.scenarioLabel}${change.label === undefined ? "" : ` — ${change.label}`}`;
  return push(state, "step", text);
}

/**
 * `onScenarioChange(id)` — the scenario filter the figure now applies, or
 * `null` when it applies none.
 */
export function logScenario(state: SceneEventLogState, scenario: string | null, label: string): SceneEventLogState {
  return push(state, "scenario", scenario === null ? "aucun scénario" : `${label} (${scenario})`);
}
