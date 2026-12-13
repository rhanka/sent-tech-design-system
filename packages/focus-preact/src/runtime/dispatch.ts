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
 *  - the resolved value must satisfy the signal schema before it is written.
 *
 * Everything a document can reach is therefore an enum of kinds, a state name
 * that already exists, and a value validated by a schema that shipped with the
 * build. No property name from the document ever becomes a function call.
 */

import { validateValue } from "../json-schema.js";
import type { Action, ComponentSection, Contract, EventDeclaration, JsonValue, Permission, ValueSource } from "../types.js";

/** The state a document may write, abstracted over Signals or a plain map. */
export interface RuntimeState {
  get(name: string): JsonValue | undefined;
  set(name: string, value: JsonValue): void;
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

  state.set(action.state, resolved.value);
  return { ok: true, applied: [`${action.action} ${action.state}`] };
}

/** The signal names one instance starts from, in declaration order. */
export function initialState(contract: Contract, section: ComponentSection): { name: string; value: JsonValue }[] {
  return (contract.signals ?? []).map((signal) => ({
    name: signal.name,
    value: section.props.state?.[signal.name] ?? defaultOf(signal.schema),
  }));
}

function defaultOf(schema: { [key: string]: unknown } | object): JsonValue {
  const candidate = schema as { type?: string; minimum?: number; enum?: JsonValue[]; const?: JsonValue };
  if (candidate.const !== undefined) return candidate.const;
  if (Array.isArray(candidate.enum) && candidate.enum.length > 0) return candidate.enum[0] as JsonValue;
  if (candidate.type === "integer" || candidate.type === "number") return typeof candidate.minimum === "number" ? candidate.minimum : 0;
  if (candidate.type === "boolean") return false;
  return "";
}
