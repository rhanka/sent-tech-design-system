/**
 * The trusted bridge between a document and the DS components (owner OD1).
 *
 * A document never carries code. It carries ACTION DESCRIPTORS: `on.filter` is
 * `{action: "filter", state: "query", value: {from: "event"}}`, in the spirit
 * of A2UI / MCP-UI `ui://` payloads. This module is the only place that reads
 * such a descriptor, and it does so against the approved contract:
 *
 *  - the event must be declared by the contract;
 *  - its payload must satisfy the declared payload schema;
 *  - an action must be present for that event (missing means nothing happens —
 *    fail closed, never guess);
 *  - the action kind must be permitted by the event declaration;
 *  - `sort` may only write a signal the contract binds to sorting, `filter` to
 *    filtering, `set`/`toggle` to a declared signal;
 *  - the resolved value must satisfy the signal schema before it is written;
 *  - EVERY declared relational check must hold on the PROSPECTIVE state before
 *    it is committed (spec §6.4, §7.2: "Checks MUST be evaluated against
 *    initial instances and prospective runtime state").
 *
 * Everything a document can reach is therefore an enum of kinds, a state name
 * that already exists, and a value validated by a schema that shipped with the
 * build. No property name from the document ever becomes a function call.
 */

import { validateValue } from "../json-schema.js";
import { evaluateChecks } from "../checks.js";
import type { Refusal } from "../codes.js";
import type { Action, ComponentSection, Contract, EventDeclaration, JsonValue, Permission, ValueSource } from "../types.js";

/**
 * The state a document may write, abstracted over Signals or a plain map.
 *
 * `names()` is part of the contract on purpose: a prospective evaluation needs
 * the WHOLE state the instance holds, not only the signal being written, or a
 * relational check that reads another signal would be evaluated against a state
 * the reader does not have.
 */
export interface RuntimeState {
  get(name: string): JsonValue | undefined;
  set(name: string, value: JsonValue): void;
  names(): string[];
}

/**
 * Evidence that the export came from a reader gesture (spec §6.4).
 *
 * Only `Event.isTrusted` is read: `dispatchEvent` cannot see a browser event,
 * so it demands the flag rather than infer a gesture from timing. A synthetic
 * `dispatchEvent` has no reason to set it, which is the point.
 */
export interface GestureEvidence {
  readonly isTrusted: boolean;
}

export interface DispatchHooks {
  /** `navigateAnchor`: move focus to, and scroll, an existing anchor. */
  readonly navigate?: (anchor: string) => void;
  /** `exportComments`: the export is always an explicit reader gesture. */
  readonly exportComments?: (format: "json" | "yaml") => void;
}

export interface DispatchInput {
  readonly contract: Contract;
  readonly section: ComponentSection;
  readonly event: string;
  readonly payload: JsonValue;
  readonly state: RuntimeState;
  readonly hooks?: DispatchHooks;
  /** Present only when the call comes from a real DOM event. */
  readonly gesture?: GestureEvidence;
}

export type DispatchOutcome =
  | { readonly ok: true; readonly applied: readonly string[] }
  | { readonly ok: false; readonly code: string; readonly detail: string };

function refuse(code: string, detail: string): DispatchOutcome {
  return { ok: false, code, detail };
}

function isRecord(value: unknown): value is { [key: string]: JsonValue } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function declaredState(contract: Contract, name: string): { name: string; bind: string } | null {
  const signal = (contract.signals ?? []).find((entry) => entry.name === name);
  return signal === undefined ? null : { name: signal.name, bind: signal.bind };
}

function permitted(event: EventDeclaration, action: Action): boolean {
  return event.actions.some((permission: Permission) => {
    if (permission.action !== action.action) return false;
    switch (permission.action) {
      case "navigateAnchor":
        return true;
      case "exportComments":
        return action.action === "exportComments" && permission.format === action.format;
      default:
        return "state" in action && action.state === permission.state;
    }
  });
}

/** `{from:"event"}` reads the payload, `{from:"event", field}` one member of it. */
function resolveValue(source: ValueSource, payload: JsonValue, state: RuntimeState): { ok: true; value: JsonValue } | { ok: false; detail: string } {
  if (source.from === "literal") return { ok: true, value: source.value };
  if (source.from === "state") {
    const value = state.get(source.name);
    if (value === undefined) return { ok: false, detail: `state ${source.name} has no value` };
    return { ok: true, value };
  }
  if (source.field === undefined) return { ok: true, value: payload };
  if (!isRecord(payload)) return { ok: false, detail: `event payload is not an object, cannot read ${source.field}` };
  const value = payload[source.field];
  if (value === undefined) return { ok: false, detail: `event payload has no ${source.field}` };
  return { ok: true, value };
}

/** The bind a signal must declare for a writing action. */
const REQUIRED_BIND: { readonly [kind: string]: string } = {
  sort: "sort",
  filter: "filter",
  set: "value",
  toggle: "value",
};

/** The whole live state of one instance, as a plain object a pointer can read. */
function stateRecord(state: RuntimeState): { [key: string]: JsonValue } {
  const out: { [key: string]: JsonValue } = {};
  for (const name of state.names()) {
    const value = state.get(name);
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/**
 * The section as it WOULD be after the write: the shape `evaluateChecks` reads.
 *
 * Why a copy and not the live section: `props.state` is the validated initial
 * state, and a check must see the value the reader is about to get. Evaluating
 * the copy is also what makes the write atomic — a failed check refuses before
 * `state.set` is reached, so there is never a half-applied mutation.
 */
function prospectiveSection(section: ComponentSection, state: RuntimeState, name: string, value: JsonValue): ComponentSection {
  return {
    ...section,
    props: { ...section.props, state: { ...stateRecord(state), [name]: value } },
  } as ComponentSection;
}

/** Run every declared check against the prospective state, and refuse on any. */
function checkProspectively(input: DispatchInput, name: string, value: JsonValue): DispatchOutcome | null {
  const issues: Refusal[] = [];
  evaluateChecks(prospectiveSection(input.section, input.state, name, value), input.contract, "", issues);
  const first = issues[0];
  if (first === undefined) return null;
  return refuse(first.code, `prospective /props/state/${name}: ${first.detail}`);
}

export function dispatchEvent(input: DispatchInput): DispatchOutcome {
  const { contract, section, event, payload, state } = input;
  const hooks = input.hooks ?? {};

  const declaration = (contract.events ?? []).find((entry) => entry.name === event);
  if (declaration === undefined) return refuse("EVENT_UNKNOWN", `component ${contract.id} declares no event ${event}`);

  const payloadIssues = validateValue(declaration.payloadSchema, payload, "/payload");
  if (payloadIssues.length > 0) {
    const first = payloadIssues[0];
    return refuse("ACTION_VALUE_SOURCE_INVALID", `payload ${first.path} ${first.detail}`);
  }

  const action = section.props.on?.[event];
  if (action === undefined) return refuse("ACTION_FORBIDDEN", `this instance declares no action for ${event}`);
  if (!permitted(declaration, action)) {
    return refuse("ACTION_NOT_PERMITTED", `${action.action} is not permitted by event ${event}`);
  }

  if (action.action === "navigateAnchor") {
    if (hooks.navigate === undefined) return refuse("ACTION_TARGET_UNKNOWN", "no navigator is attached to this export");
    hooks.navigate(action.anchor);
    return { ok: true, applied: [`navigateAnchor ${action.anchor}`] };
  }

  if (action.action === "exportComments") {
    // Spec §6.4: "Require a user gesture for comment export." The evidence is
    // mandatory and never inferred: a call without it is a refusal, not an
    // export that happens to look automated.
    if (input.gesture === undefined || input.gesture.isTrusted !== true) {
      return refuse("ACTION_GESTURE_REQUIRED", `exportComments ${action.format} needs a trusted user activation`);
    }
    if (hooks.exportComments === undefined) return refuse("ACTION_TARGET_UNKNOWN", "no comment store is attached to this export");
    hooks.exportComments(action.format);
    return { ok: true, applied: [`exportComments ${action.format}`] };
  }

  const target = declaredState(contract, action.state);
  if (target === null) return refuse("ACTION_STATE_UNKNOWN", `state ${action.state} is not declared by ${contract.id}`);
  const requiredBind = REQUIRED_BIND[action.action];
  if (requiredBind !== undefined && action.action !== "set" && action.action !== "toggle" && target.bind !== requiredBind) {
    return refuse("ACTION_NOT_PERMITTED", `state ${action.state} is bound to ${target.bind}, not to ${requiredBind}`);
  }

  if (action.action === "toggle") {
    const current = state.get(action.state);
    if (typeof current !== "boolean") return refuse("STATE_INVALID", `state ${action.state} is not a boolean`);
    const refusal = checkProspectively(input, action.state, !current);
    if (refusal !== null) return refusal;
    state.set(action.state, !current);
    return { ok: true, applied: [`toggle ${action.state}`] };
  }

  const resolved = resolveValue(action.value, payload, state);
  if (!resolved.ok) return refuse("ACTION_VALUE_SOURCE_INVALID", resolved.detail);

  const signal = (contract.signals ?? []).find((entry) => entry.name === action.state);
  if (signal === undefined) return refuse("ACTION_STATE_UNKNOWN", `state ${action.state} is not declared by ${contract.id}`);
  const issues = validateValue(signal.schema, resolved.value, `/state/${action.state}`);
  if (issues.length > 0) {
    const first = issues[0];
    return refuse("STATE_INVALID", `${first.path} ${first.detail}`);
  }

  const refusal = checkProspectively(input, action.state, resolved.value);
  if (refusal !== null) return refusal;
  state.set(action.state, resolved.value);
  return { ok: true, applied: [`${action.action} ${action.state}`] };
}

export type InitialState =
  | { readonly ok: true; readonly values: readonly { name: string; value: JsonValue }[] }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/**
 * The signal values one instance starts from, exactly as the document wrote
 * them (spec §6.1).
 *
 * WHAT IS NOT HERE ANY MORE
 * A `defaultOf(schema)` fallback. It synthesised an initial value for a signal
 * the document had omitted, and `??` replaced an explicit `null` with one, so
 * the reader operated a state the gate never validated. §6.1 is explicit —
 * "Every declared signal MUST have an explicit initial value in `props.state`",
 * "Missing, additional or invalid initial states MUST be rejected" — and the
 * runtime now enforces it instead of repairing it.
 */
export function initialState(contract: Contract, section: ComponentSection): InitialState {
  const signals = contract.signals ?? [];
  const state = section.props.state;
  if (signals.length === 0) {
    if (state !== undefined) return { ok: false, code: "STATE_UNKNOWN", detail: `${contract.id} declares no signal` };
    return { ok: true, values: [] };
  }
  if (!isRecord(state)) {
    return { ok: false, code: "STATE_MISSING", detail: `${contract.id} declares ${signals.length} signal(s) and the instance carries no state` };
  }
  const declared = new Set(signals.map((signal) => signal.name));
  for (const name of Object.keys(state)) {
    if (!declared.has(name)) return { ok: false, code: "STATE_UNKNOWN", detail: `${name} is not a declared signal of ${contract.id}` };
  }
  const values: { name: string; value: JsonValue }[] = [];
  for (const signal of signals) {
    if (!Object.prototype.hasOwnProperty.call(state, signal.name)) {
      return { ok: false, code: "STATE_MISSING", detail: `signal ${signal.name} has no initial value` };
    }
    const value = state[signal.name] as JsonValue;
    const issues = validateValue(signal.schema, value, `/state/${signal.name}`);
    if (issues.length > 0) {
      const first = issues[0] as { path: string; detail: string };
      return { ok: false, code: "STATE_INVALID", detail: `${first.path} ${first.detail}` };
    }
    values.push({ name: signal.name, value });
  }
  return { ok: true, values };
}
