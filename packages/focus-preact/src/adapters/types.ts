/**
 * The five F1 adapters: the only place where a declarative contract is mapped
 * onto a Preact DS component.
 *
 * WHAT AN ADAPTER MAY NOT DO
 * Read the document, resolve a URL, fetch, or accept a callback from the
 * document. The document supplies `values`, `state` and `on` descriptors; the
 * adapter receives resolved data, a `children` accessor and an `onEvent`
 * emitter that the trusted runtime binds to local Signals. Nothing here is
 * document-authored code.
 */

import type { h, VNode } from "preact";
import type { JsonValue } from "../types.js";

/**
 * The DS components the adapters need, loaded by the SSR loader or by the
 * bundle. Their prop types are erased at this seam on purpose: the contract,
 * not the TypeScript signature, decides what a document may supply, and the
 * declaration digest pins the implementation instead.
 */
export interface DsModule {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  Card: any;
  Tag: any;
  Tile: any;
  DataTable: any;
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

export type H = typeof h;

export type Values = { [key: string]: JsonValue };
export type State = { [key: string]: JsonValue };

export interface AdapterContext {
  h: H;
  ds: DsModule;
  /** Document anchor id (identity, never a DOM id on its own). */
  id: string;
  /** Component nesting depth, 1 for a top-level section. */
  depth: number;
  /** True once the runtime is attached; false for the static render. */
  interactive: boolean;
  values: Values;
  state: State;
  /** Rendered children of one declared slot, in document order. */
  children: (slot: string) => readonly unknown[] | undefined;
  /** Trusted bridge: emits a declared event with a validated payload. */
  onEvent: (event: string, payload: unknown) => void;
  accessibleName?: string;
  caption?: string;
}

export interface FocusAdapter {
  readonly component: string;
  /** True when the component needs client code at all. */
  readonly interactive: boolean;
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  render(context: AdapterContext): VNode<any>;
}

export function text(value: JsonValue | undefined): string {
  return typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
}

export function list(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

/** Heading level derived from depth, capped at h6: one outline, no skips. */
export function headingLevel(depth: number): string {
  return `h${Math.min(6, 2 + Math.max(0, depth - 1))}`;
}
